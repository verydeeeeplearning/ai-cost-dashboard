import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import {
  reconcileValueClaims,
  roiOf,
  type ValueClaimRevision,
} from '@/domain/enterprise/realized-value'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import type {
  EconomicEvaluationResult1,
  EconomicEvaluationRevision,
} from '@/domain/enterprise/economic-evaluation'
import { assertEnterpriseWriterEnabled } from '../capabilities'
import { enterpriseRevisionHash } from '../revision-hash'
import type { ObservationDependencies } from './observations'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import { requireTcaEvidenceAccess } from '@/application/tca/evidence-access'
export interface EconomicEvaluationInput {
  readonly scope: EnterpriseScope
  readonly serviceId: string
  readonly costLedgerRevisionId: string
  readonly outcomeDatasetRevisionId: string
  readonly valueRevisionIds: readonly string[]
  readonly investmentAssumption: string | null
}
export class EvaluateEconomicValue {
  constructor(private readonly dependencies: ObservationDependencies) {}

  /** Replays check current access to fixed inputs without recalculating or changing saved results. */
  async authorizeReplay(
    c: RequestContext,
    input: EconomicEvaluationInput,
    transaction: ObservationTransactionalPorts,
  ): Promise<void> {
    await this.authorizedInputs(c, input, transaction)
  }

  private async authorizedInputs(
    c: RequestContext,
    input: EconomicEvaluationInput,
    tx: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'values')
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'economic_evaluation.run',
      references: ['billing', 'measurement', 'value'].map((dataKind) => ({
        kind: 'organization' as const,
        organizationId: input.scope.organizationId,
        dataKind: dataKind as 'billing' | 'measurement' | 'value',
      })),
    })
    const ledger = await tx.costLedgers.getLedgerRevision(input.scope, input.costLedgerRevisionId),
      dataset = await tx.measurements.getDatasetRevision(
        input.scope,
        input.outcomeDatasetRevisionId,
      )
    if (!ledger || !dataset) throw new PlatformError('NOT_FOUND')
    const source = await tx.measurements.getImport(input.scope, dataset.sourceImportId)
    if (!source) throw new PlatformError('INTEGRITY_VIOLATION')
    const rights = await tx.observationRights.current(input.scope, source.sourceRevisionId)
    if (
      !['read', 'process', 'internal_report'].every(
        (use) => decideEnterpriseSourceUse(rights, use as 'read', c.now.toISOString()).allowed,
      )
    )
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    const boundary = await tx.costLedgers.getBoundaryRevision(
        input.scope,
        ledger.boundaryRevisionId,
      ),
      definition = await tx.measurements.getOutcomeDefinition(
        input.scope,
        dataset.definitionRevisionId,
      )
    if (!boundary || !definition) throw new PlatformError('INTEGRITY_VIOLATION')
    await requireTcaEvidenceAccess(tx, c, boundary, ledger.lines, 'process')
    assertSameEnterpriseScope(input.scope, boundary)
    assertSameEnterpriseScope(input.scope, dataset)
    if (
      boundary.target.type !== 'service' ||
      boundary.target.serviceId !== input.serviceId ||
      dataset.serviceId !== input.serviceId ||
      boundary.period.start !== dataset.period.start ||
      boundary.period.end !== dataset.period.end ||
      boundary.period.timeZone !== dataset.period.timeZone
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const unique = new Set(input.valueRevisionIds)
    if (unique.size !== input.valueRevisionIds.length || unique.size > 100)
      throw new PlatformError('VALIDATION_FAILED')
    const claims: ValueClaimRevision[] = []
    let currentValueRejected = false
    for (const id of [...unique].sort()) {
      const value = await tx.observations.getRevision(input.scope, 'value_claim', id)
      if (!value || value.recordKind !== 'value_claim' || value.serviceId !== input.serviceId)
        throw new PlatformError('NOT_FOUND')
      const head = await tx.observations.current(input.scope, 'value_claim', value.entityId)
      if (!head || head.revision.recordKind !== 'value_claim')
        throw new PlatformError('INTEGRITY_VIOLATION')
      currentValueRejected ||= head.revision.state === 'rejected'
      for (const evidenceId of value.evidenceRevisionIds)
        await tx.observationReferences.require(
          input.scope,
          input.serviceId,
          'value_evidence',
          evidenceId,
          c,
        )
      claims.push(value)
    }
    return { actor, ledger, dataset, boundary, definition, claims, currentValueRejected }
  }

  async execute(
    c: RequestContext,
    input: EconomicEvaluationInput,
    transaction?: ObservationTransactionalPorts | null,
  ): Promise<EconomicEvaluationRevision> {
    const work = async (tx: ObservationTransactionalPorts) => {
      const { actor, ledger, dataset, boundary, definition, claims, currentValueRejected } =
        await this.authorizedInputs(c, input, tx)
      const costs = evaluateCostLedger(boundary, ledger),
        outcome = summarizeOutcomeMeasurements(dataset, definition)
      const basis = {
        ...input.scope,
        serviceId: input.serviceId,
        period: boundary.period,
        currency: boundary.reportingCurrency,
        recognitionBasis:
          boundary.recognitionBasis === 'nominal_cash'
            ? ('cash' as const)
            : ('period_cost' as const),
        scopeKey: 'tca',
      }
      const value = currentValueRejected
        ? { status: 'unknown' as const, reasonCode: 'VALUE_REJECTED' }
        : costs.total.status === 'calculated'
          ? reconcileValueClaims(claims, {
              ...basis,
              amount: costs.total.value.amount.toString(),
              complete: costs.completeness.status === 'complete',
              lines: costs.rows
                .filter((row) => row.includedInTotal && row.cost.status === 'calculated')
                .map((row) => ({
                  ...basis,
                  lineId: row.lineRevisionId,
                  economicEventId: row.economicEventId,
                  amount: row.cost.status === 'calculated' ? row.cost.value.amount.toString() : '0',
                })),
            })
          : { status: 'unknown' as const, reasonCode: 'COST_INCOMPLETE' }
      const roi =
        value.status === 'calculated' && outcome.status === 'calculated'
          ? roiOf(value.netBenefit, input.investmentAssumption)
          : { status: 'unknown' as const, reasonCode: 'VALUE_UNKNOWN' }
      const manifest = {
        costLedgerRevisionId: ledger.id,
        costLedgerHash: ledger.payloadHash,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        outcomeDatasetRevisionId: dataset.id,
        outcomeDatasetHash: dataset.payloadHash,
        definitionRevisionId: definition.id,
        definitionHash: definition.payloadHash,
        valueRevisions: claims.map((v) => ({ id: v.id, payloadHash: v.payloadHash })),
        investmentAssumption: input.investmentAssumption,
      }
      const document: EconomicEvaluationResult1 = {
        format: 'ai-cost-dashboard/economic-evaluation',
        version: 1,
        engineVersion: 'enterprise-economic-1.0.0',
        policyVersion: 'scope-value-1',
        ...input.scope,
        serviceId: input.serviceId,
        period: boundary.period,
        currency: boundary.reportingCurrency,
        syntheticDependency:
          input.scope.dataMode === 'demo' ||
          costs.syntheticDependency ||
          dataset.provenance.syntheticDependency ||
          claims.some((v) => v.syntheticDependency),
        inputHash: await this.dependencies.hasher.sha256Hex(canonicalJson(manifest)),
        resultHash: '0'.repeat(64),
        manifest,
        cost: {
          status: costs.total.status,
          amount: costs.total.status === 'calculated' ? costs.total.value.amount.toString() : null,
          knownPartial:
            costs.total.status === 'unknown'
              ? (costs.total.knownPartial?.amount.toString() ?? null)
              : null,
          reasonCode: costs.total.status === 'calculated' ? null : costs.total.reasonCode,
          missingFields: costs.total.status === 'unknown' ? costs.total.missingFields : [],
        },
        outcome: {
          status: outcome.status,
          value: outcome.status === 'calculated' ? outcome.value : null,
          reasonCode: outcome.status === 'calculated' ? null : outcome.reasonCode,
        },
        value: {
          status: value.status,
          netBenefit: value.status === 'calculated' ? value.netBenefit : null,
          reasonCode: value.status === 'calculated' ? null : value.reasonCode,
          basis:
            value.status === 'calculated'
              ? costs.syntheticDependency ||
                dataset.provenance.syntheticDependency ||
                input.scope.dataMode === 'demo'
                ? 'assumed'
                : value.basis
              : null,
        },
        roi: {
          status: roi.status,
          ratio: roi.status === 'calculated' ? roi.ratio : null,
          basis: roi.status === 'calculated' ? 'investment_assumption' : null,
          reasonCode: roi.status === 'calculated' ? null : roi.reasonCode,
        },
        restrictionCodes: [
          ...(outcome.status === 'unknown' ? [outcome.reasonCode] : []),
          ...(value.status === 'unknown' ? [value.reasonCode] : []),
          'ROI_INVESTMENT_ASSUMPTION',
        ],
      }
      const { resultHash: _hash, ...body } = document
      void _hash
      const fixedDocument = {
        ...document,
        resultHash: await this.dependencies.hasher.sha256Hex(canonicalJson(body)),
      }
      const revision: EconomicEvaluationRevision = {
        ...input.scope,
        recordKind: 'economic_evaluation',
        id: this.dependencies.ids.next(),
        entityId: this.dependencies.ids.next(),
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdBy: actor.userId,
        createdAt: c.now.toISOString(),
        serviceId: input.serviceId,
        document: fixedDocument,
      }
      const fixed = {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.dependencies.hasher),
      }
      if (!(await tx.observations.save(fixed, { revisionId: null, generation: 0 })))
        throw new PlatformError('REVISION_CONFLICT')
      try {
        await this.dependencies.recordObservationAudit(
          tx,
          { ...c, actor },
          {
            organizationId: input.scope.organizationId,
            action: 'observation.evaluated',
            targetId: fixed.entityId,
            revisionId: fixed.id,
            previousRevisionId: null,
            generation: 1,
            recordKind: 'economic_evaluation',
            sourceHash: fixed.document.inputHash,
          },
        )
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      return fixed
    }
    return transaction ? work(transaction) : this.dependencies.unitOfWork.writeSnapshot(work)
  }
}
