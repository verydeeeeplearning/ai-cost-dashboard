import 'server-only'
import type {
  BillingScopeProjectionReader,
  BillingScopeSelection,
  BillingScopeProjection,
} from '@/application/enterprise/ports/billing-scope-reader'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { BillingScopeMappingRepository } from '@/application/enterprise/ports/billing-scope-mapping-repository'
import type { BillingMappingRevision } from '@/domain/enterprise/billing-scope-mapping'
import type {
  BillingScopeRecord,
  BillingScopeValue,
} from '@/domain/enterprise/billing-scope-comparison'
import type { EnterpriseObservationRepository } from '@/application/enterprise/ports/observation-repository'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { Decimal } from '@/domain/value-objects/decimal'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { readBillingCounterfactual } from '@/application/enterprise/billing-counterfactual'
const equal = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b)
/** 선언된 수량/금액을 대신 계산하지 않고 같은 transaction의 고정 typed 원장을 사용한다. */
export class DrizzleBillingScopeProjectionReader implements BillingScopeProjectionReader {
  private fixed: BillingMappingRevision | null = null
  constructor(
    private readonly mappings: BillingScopeMappingRepository,
    private readonly sources: EnterpriseReadPorts,
    private readonly observations: Pick<EnterpriseObservationRepository, 'getRevision' | 'current'>,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  requiredReadReferences(selection: BillingScopeSelection) {
    return [
      {
        kind: 'organization' as const,
        organizationId: selection.organizationId,
        dataKind: 'billing' as const,
      },
    ]
  }
  async readProjection(
    selection: BillingScopeSelection,
    context?: RequestContext,
  ): Promise<BillingScopeProjection | null> {
    const v = await this.mappings.revision(selection, selection.mappingRevisionId)
    if (!v) return null
    if (v.counterfactual && !context) throw new PlatformError('FORBIDDEN')
    if (
      v.serviceId !== selection.serviceId ||
      v.provider !== selection.provider ||
      v.externalAccountId !== selection.externalAccountId ||
      v.costKind !== selection.costKind ||
      !equal(v.period, selection.period)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    await this.mappings.validateCurrentSources(v, 'process', context)
    this.fixed = v
    const ledger = await this.sources.costLedgers.getLedgerRevision(selection, v.ledger.id),
      boundary = await this.sources.costLedgers.getBoundaryRevision(selection, v.boundary.id)
    if (!ledger || !boundary) throw new PlatformError('INTEGRITY_VIOLATION')
    const replay = await readBillingCounterfactual(this.sources, v)
    const evaluated = replay ? null : evaluateCostLedger(boundary, ledger),
      chosen =
        evaluated?.rows.filter((r) => v.costLines.some((l) => l.id === r.lineRevisionId)) ?? []
    let amount = Decimal.ZERO,
      complete = chosen.length === v.costLines.length
    for (const row of chosen) {
      if (!row.includedInTotal || row.cost.status !== 'calculated') {
        complete = false
        continue
      }
      amount = amount.plus(row.cost.value.amount)
    }
    const plan = replay?.counterfactual.reproduced ?? {
      organizationId: v.organizationId,
      dataMode: v.dataMode,
      serviceId: v.serviceId,
      period: v.period,
      currency: v.currency,
      recognitionBasis:
        v.recognitionBasis === 'nominal_cash' ? ('cash' as const) : ('period_cost' as const),
      scopeKey: `billing:${v.entityId}`,
      boundaryRevisionId: v.boundary.id,
      definitionRevisionId: v.definition.id,
      components: v.components,
      amount: complete ? amount.toString() : null,
      complete,
    }
    let outcome: BillingScopeProjection['outcome'] = null
    const values: BillingScopeValue[] = []
    if (selection.join === 'cost_outcome_value') {
      if (v.outcome) {
        const dataset = await this.sources.measurements.getDatasetRevision(selection, v.outcome.id)
        if (
          !dataset ||
          dataset.payloadHash !== v.outcome.payloadHash ||
          dataset.serviceId !== v.serviceId ||
          dataset.definitionRevisionId !== v.definition.id ||
          !equal(dataset.period, v.period)
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const source = await this.sources.measurements.getImport(selection, dataset.sourceImportId)
        if (!source) throw new PlatformError('INTEGRITY_VIOLATION')
        await this.sources.evidence.requireCurrentRights(
          { ...selection, scope: 'organization' },
          source.sourceRevisionId,
          ['read', 'process', 'internal_report'],
          this.now(),
        )
        outcome = {
          ...selection,
          serviceId: v.serviceId,
          period: v.period,
          boundaryRevisionId: v.boundary.id,
          definitionRevisionId: v.definition.id,
          complete: dataset.completeness.kind === 'complete',
        }
      }
      for (const pin of v.values) {
        const value = await this.observations.getRevision(selection, 'value_claim', pin.id)
        if (!value || value.recordKind !== 'value_claim' || value.payloadHash !== pin.payloadHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
        const current = await this.observations.current(selection, 'value_claim', value.entityId)
        if (!current || current.revision.recordKind !== 'value_claim')
          throw new PlatformError('INTEGRITY_VIOLATION')
        for (const id of value.evidenceRevisionIds) {
          const ctx = { ...selection, scope: 'organization' as const },
            evidence = await this.sources.evidence.getEvidence(ctx, id)
          if (!evidence) throw new PlatformError('INTEGRITY_VIOLATION')
          await this.sources.evidence.requireCurrentRights(
            ctx,
            evidence.sourceRevisionId,
            ['read', 'process', 'internal_report'],
            this.now(),
          )
        }
        values.push({
          ...value,
          boundaryRevisionId: v.boundary.id,
          definitionRevisionId: v.definition.id,
          components: v.components,
          revisionId: value.id,
          state: current.revision.state === 'rejected' ? 'rejected' : value.state,
          syntheticDependency: true,
        })
      }
      // 고정 Economic1도 strict reader로 복원한다. 제한된 API 비용 차이를 실현 ROI로 바꾸지 않는다.
      if (v.economicEvaluation) {
        const economic = await this.observations.getRevision(
          selection,
          'economic_evaluation',
          v.economicEvaluation.id,
        )
        if (
          !economic ||
          economic.recordKind !== 'economic_evaluation' ||
          economic.payloadHash !== v.economicEvaluation.payloadHash ||
          economic.document.manifest.costLedgerRevisionId !== v.ledger.id ||
          economic.document.manifest.boundaryRevisionId !== v.boundary.id ||
          economic.document.manifest.outcomeDatasetRevisionId !== v.outcome?.id
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
    }
    const lineage = await Promise.all(
      v.admissions.map(async (ref) => {
        const a = await this.mappings.admission(v, ref.id)
        if (!a) throw new PlatformError('INTEGRITY_VIOLATION')
        return {
          admission: ref,
          importId: a.importId,
          rawBytesHash: a.rawBytesHash,
          source: a.source,
          capture: a.capture,
          rights: a.rights,
          evidence: a.evidence,
          parser: a.parser,
          applicability: v.applicability[v.admissions.indexOf(ref)]!,
        }
      }),
    )
    return {
      syntheticDependency: true,
      plan,
      outcome,
      values,
      counterfactual: replay?.counterfactual ?? null,
      lineage: {
        ...(v.counterfactual ? { counterfactual: v.counterfactual } : {}),
        mapping: { id: v.id, payloadHash: v.payloadHash },
        service: v.service,
        ledger: v.ledger,
        boundary: v.boundary,
        definition: v.definition,
        costLines: v.costLines,
        sources: lineage,
      },
    }
  }
  async mapRecord(selection: BillingScopeSelection, record: BillingScopeRecord) {
    const v =
      this.fixed?.id === selection.mappingRevisionId
        ? this.fixed
        : await this.mappings.revision(selection, selection.mappingRevisionId)
    if (!v) return null
    const admission = await this.mappings.admissionForImport(selection, record.importId)
    if (
      !admission ||
      !v.admissions.some((a) => a.id === admission.id && a.payloadHash === admission.payloadHash)
    )
      return null
    if (
      admission.rawBytesHash !== record.sourceHash ||
      admission.parser.version !== record.parserVersion ||
      !equal(admission.rows.find((r) => r.recordId === record.recordId)?.original, record.original)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.sources.evidence.requireCurrentRights(
      { ...selection, scope: 'organization' },
      admission.source.id,
      ['read', 'process', 'internal_report'],
      this.now(),
    )
    const rule = v.rowRules.find((r) => r.sourceRecordId === record.original.sourceRecordId)
    if (!rule) return null
    const taxRisk = record.original.component === 'charge' && record.original.taxIncluded !== false
    const creditRisk =
      record.original.component === 'charge' && record.original.creditsIncluded !== false
    return {
      organizationId: v.organizationId,
      dataMode: v.dataMode,
      serviceId: v.serviceId,
      recognitionBasis:
        v.recognitionBasis === 'nominal_cash' ? ('cash' as const) : ('period_cost' as const),
      scopeKey: `billing:${v.entityId}`,
      boundaryRevisionId: v.boundary.id,
      definitionRevisionId: v.definition.id,
      mappingRevisionId: v.id,
      economicEventId: rule.economicEventId,
      complete: !taxRisk && !creditRisk,
    }
  }
}
