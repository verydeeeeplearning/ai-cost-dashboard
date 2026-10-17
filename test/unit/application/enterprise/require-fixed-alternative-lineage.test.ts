import { expect, it } from 'vitest'
import { requireFixedAlternativeLineage } from '@/application/enterprise/require-fixed-alternative-lineage'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'

const scope = { organizationId: 'org', dataMode: 'demo' as const }
const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timezone: 'UTC' }
function fixture(changed = false, included = false) {
  const oldCase = {
    id: 'old',
    entityId: 'case',
    currency: 'KRW',
    costBasis: 'annual',
    period,
    targets: [],
    parentRevisionId: null,
  }
  const currentCase = { ...oldCase, id: 'current', parentRevisionId: 'old' }
  const alternative = {
    id: 'old-alt',
    entityId: 'alt',
    caseRevisionId: 'old',
    name: '설비',
    changeType: 'self_hosted',
    period,
    costCoverage: 'direct_only',
    missingCostFields: [],
    qualityRatio: null,
    outcome: { status: 'unknown', reasonCode: 'UNKNOWN' },
    evidence: [],
    assumptions: [],
    components: [
      {
        id: 'component',
        target: null,
        execution: null,
        period,
        humanMinutes: null,
        appliedEffectRefs: [],
        costLines: [
          {
            id: 'line',
            economicEventId: 'event-old',
            sourceLineKey: 'fixed-source',
            recognitionBasis: 'expense',
            period,
            inclusion: 'included',
            exclusionReason: null,
            includedInEconomicEventId: null,
            cost: calculatedCost(Money.of(Decimal.parse('100'), 'KRW')),
            provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
          },
        ],
      },
    ],
  }
  const current = {
    ...alternative,
    components: alternative.components.map((c) => ({
      ...c,
      costLines: c.costLines.map((l) => ({ ...l })),
    })),
  }
  current.id = 'current-alt'
  current.caseRevisionId = 'current'
  current.components[0]!.costLines[0]!.economicEventId = 'event-current'
  if (changed)
    current.components[0]!.costLines[0]!.cost = calculatedCost(
      Money.of(Decimal.parse('101'), 'KRW'),
    )
  if (included)
    Object.assign(current.components[0]!.costLines[0]!, {
      includedInEconomicEventId: 'event-current',
    })
  const tx = {
    cases: {
      getRevision: async (_scope: unknown, id: string) => (id === 'old' ? oldCase : currentCase),
      getAlternativeRevision: async (_scope: unknown, id: string) =>
        id === 'old-alt' ? alternative : current,
    },
  } as unknown as EnterpriseReadPorts
  return requireFixedAlternativeLineage(tx, scope, {
    caseId: 'case',
    currentCaseRevisionId: 'current',
    originalCaseRevisionId: 'old',
    currentAlternativeRevisionId: 'current-alt',
    originalAlternativeRevisionId: 'old-alt',
  })
}
it('정상 개정에서 사건 UUID가 다시 고정되어도 같은 비용과 원천 관계를 보존합니다', async () => {
  await expect(fixture()).resolves.toBeUndefined()
})
it('같은 대안의 금액이 바뀌면 원래 전력 설정을 재사용하지 않습니다', async () => {
  await expect(fixture(true)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})
it('사건 포함 관계가 바뀌면 원래 전력 설정을 재사용하지 않습니다', async () => {
  await expect(fixture(false, true)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})
