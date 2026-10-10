import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  reconcileDecisionCosts,
  type DecisionCostReconciliationRow,
} from '@/domain/enterprise/decision-cost-reconciliation'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import { ReadDecisionServiceInputs } from './read-decision-service-inputs'
import { decisionFactDataReferences } from '../decision-fact-access'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { Decimal } from '@/domain/value-objects/decimal'

/** 고정 usage와 배부를 확인합니다. 수량 좌표는 원천 모집단을 그대로 유지합니다. */
export class ReadDecisionCostReconciliation {
  constructor(
    private readonly deps: { readonly unitOfWork: EnterpriseUnitOfWork; readonly hasher: Hasher },
  ) {}
  async execute(
    context: RequestContext,
    input: Parameters<ReadDecisionServiceInputs['execute']>[1],
  ) {
    const selected = {
      ...structuredClone(input),
      scope: { ...input.scope, organizationId: input.scope.organizationId.toLowerCase() },
      serviceId: input.serviceId.toLowerCase(),
    }
    const inputs = await new ReadDecisionServiceInputs(this.deps).execute(context, selected)
    const unverifiedCoverage = new Set<string>()
    const rows: DecisionCostReconciliationRow[] = inputs.entries.flatMap((entry) => {
      const fact = entry.fact
      if (
        entry.state !== 'current' ||
        !fact ||
        fact.kind !== 'billing' ||
        !entry.capturedId ||
        entry.issues.length ||
        !entry.allocation ||
        !['mapped', 'partially_mapped'].includes(entry.allocation.status)
      )
        return []
      const target = entry.allocation.allocations.find(
        (a) =>
          a.serviceId === inputs.service.id && a.serviceRevisionId === inputs.service.revisionId,
      )
      if (!target || target.value === null) return []
      const explicit = fact.data.coverage
      let coverage = explicit ?? null
      if (explicit) {
        const ref = explicit.usage
        const usage = inputs.dependencies.find(
          ({ fact: dependency }) =>
            dependency.sourceId === ref.sourceId &&
            dependency.sourceRecordKey === ref.sourceRecordKey &&
            dependency.sourceRevision === ref.sourceRevision,
        )?.fact
        if (
          !usage ||
          usage.kind !== 'usage' ||
          usage.operation === 'cancel' ||
          usage.payloadHash !== ref.payloadHash ||
          usage.serviceKey !== fact.serviceKey ||
          !sameEnterprisePeriod(usage.effectivePeriod, fact.effectivePeriod) ||
          usage.data.unit !== explicit.unit ||
          Decimal.parse(explicit.end).compare(Decimal.parse(usage.data.quantity)) > 0
        ) {
          coverage = null
          unverifiedCoverage.add(entry.capturedId)
        }
      }
      return [
        {
          id: entry.capturedId,
          organizationId: fact.organizationId,
          dataMode: fact.dataMode,
          sourceId: fact.sourceId,
          sourceRevision: fact.sourceRevision,
          sourceHash: fact.payloadHash,
          serviceKey: fact.serviceKey,
          economicEventKey: fact.data.economicEventKey,
          period: fact.effectivePeriod,
          amount: target.value,
          currency: fact.data.currency,
          recognitionBasis: fact.data.recognitionBasis,
          chargeType: fact.data.chargeType,
          estimated: fact.data.estimated,
          coverage,
        },
      ]
    })
    const reconciled = reconcileDecisionCosts(rows)
    const result = {
      ...reconciled,
      groups: reconciled.groups.map((group) => {
        const costs = group.rows.filter((row) => !['credit', 'refund'].includes(row.chargeType))
        if (costs.length && costs.every((row) => row.coverage)) return group
        return {
          ...group,
          knownAmount: null,
          remainingEstimateAmount: null,
          replacedEstimateAmount: null,
          confirmedAmount: null,
          ambiguous: true,
          reasons: [
            ...new Set([
              ...group.reasons,
              group.rows.some((row) => unverifiedCoverage.has(row.id))
                ? 'COVERAGE_USAGE_UNVERIFIED'
                : 'EXPLICIT_QUANTITY_COVERAGE_NOT_STORED',
            ]),
          ],
        }
      }),
    }
    const inputHash = await this.deps.hasher.sha256Hex(
      canonicalJson({
        policyVersion: result.policyVersion,
        inputManifestHash: inputs.inputManifestHash,
        rows,
      }),
    )
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: selected.scope.organizationId,
        action: 'enterprise.read',
        references: decisionFactDataReferences(selected.scope, [
          ...inputs.entries.flatMap((e) => e.kinds),
          ...inputs.dependencies.map((d) => d.fact.kind),
        ]),
      })
      const service = await tx.services.getById(selected.scope, selected.serviceId)
      if (service?.currentRevisionId !== inputs.service.revisionId)
        throw new PlatformError('STALE_REVISION')
    })
    return {
      format: 'ai-cost-dashboard/decision-cost-reconciliation' as const,
      version: 1 as const,
      ...selected.scope,
      service: inputs.service,
      period: inputs.period,
      syntheticDependency: inputs.syntheticDependency,
      persisted: false as const,
      amountScope: 'selected_service_allocation' as const,
      quantityScope: 'source_usage_population' as const,
      inputHash,
      inputManifestHash: inputs.inputManifestHash,
      ...result,
      sourceAllocations: inputs.entries
        .filter((e) => rows.some((r) => r.id === e.capturedId))
        .map((e) => ({
          capturedId: e.capturedId,
          sourceAmount: e.fact?.kind === 'billing' ? e.fact.data.amount : null,
          mapping: e.mapping,
          allocation: e.allocation,
        })),
      unresolvedInputs: inputs.entries
        .filter((e) => e.state !== 'current' || e.issues.length > 0)
        .map((e) => ({ capturedId: e.capturedId, state: e.state, issues: e.issues })),
      warnings: [
        ...inputs.warnings,
        ...(result.groups.some((g) => g.reasons.includes('EXPLICIT_QUANTITY_COVERAGE_NOT_STORED'))
          ? ['EXPLICIT_QUANTITY_COVERAGE_NOT_STORED']
          : []),
        ...(unverifiedCoverage.size ? ['COVERAGE_USAGE_UNVERIFIED'] : []),
      ],
    }
  }
}
