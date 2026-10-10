import {
  reconcileDecisionCosts,
  type DecisionCostReconciliationRow,
} from '@/domain/enterprise/decision-cost-reconciliation'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { Decimal } from '@/domain/value-objects/decimal'
import type { ReadDecisionServiceInputs } from './use-cases/read-decision-service-inputs'

type Inputs = Awaited<ReturnType<ReadDecisionServiceInputs['execute']>>
/** HTTP 대사와 native 비용 투영은 같은 고정 usage·서비스 배부를 확인합니다. */
export function reconcileDecisionServiceInputs(
  inputs: Pick<Inputs, 'entries' | 'dependencies' | 'service'>,
  includePartial = false,
) {
  const unverifiedCoverage = new Set<string>()
  const rows: DecisionCostReconciliationRow[] = inputs.entries.flatMap((entry) => {
    const fact = entry.fact
    if (
      entry.state !== 'current' ||
      !fact ||
      fact.kind !== 'billing' ||
      !entry.capturedId ||
      (entry.issues.length > 0 && !includePartial) ||
      !entry.allocation ||
      !['mapped', 'partially_mapped'].includes(entry.allocation.status)
    )
      return []
    const target = entry.allocation.allocations.find(
      (a) => a.serviceId === inputs.service.id && a.serviceRevisionId === inputs.service.revisionId,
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
  return { rows, result, unverifiedCoverage }
}
