import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'

export const uid = (value: number) => `11111111-1111-4111-8111-${String(value).padStart(12, '0')}`
export const decisionScope = { organizationId: uid(100), dataMode: 'demo' as const }
export const decisionPeriod = {
  start: '2026-09-01T00:00:00Z',
  end: '2026-10-01T00:00:00Z',
  timeZone: 'UTC',
}
export const metadata = (id: number, entityId: number): EnterpriseRevision => ({
  id: uid(id),
  entityId: uid(entityId),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: '2026-10-07T00:00:00Z',
  createdBy: uid(101),
})
export const won = (value: string) => Money.of(Decimal.parse(value), 'KRW')
export const serviceRevision: BusinessServiceRevision = {
  ...metadata(2, 1),
  ...decisionScope,
  name: '문의 처리',
  purpose: '고객 문의 완료',
  ownerRole: '상담 운영 책임자',
  organizationalUnitId: null,
  consumerScope: '고객지원',
  lifecycleState: 'active',
  effectivePeriod: decisionPeriod,
  outcomeDefinitionRevisionIds: [uid(20)],
  operatingModelRevisionId: null,
  requirementRevisionId: uid(21),
}
export const caseRevision: DecisionCaseRevision = {
  ...metadata(4, 3),
  ...decisionScope,
  name: '문의 처리 방식',
  purpose: '대안 비교',
  decisionType: 'operating_model',
  ownerRole: '상담 운영 책임자',
  state: 'reviewing',
  targets: [{ type: 'service', ...decisionScope, serviceId: uid(1), serviceRevisionId: uid(2) }],
  baselineAlternativeRevisionId: uid(6),
  alternativeRevisionIds: [uid(6), uid(8)],
  period: decisionPeriod,
  currency: 'KRW',
  costBasis: 'period_cost',
  outcomeDefinitionRevisionId: uid(20),
  requirementRevisionId: uid(21),
  costBoundaryRevisionId: uid(22),
  deadline: null,
  reviewPolicyRevisionId: null,
  constraints: [],
}
export const makeAlternative = (
  id: number,
  amount = '10000000',
): AlternativeRevision & {
  readonly outcome: Extract<AlternativeRevision['outcome'], { readonly status: 'calculated' }>
} => ({
  ...metadata(id, id - 1),
  ...decisionScope,
  caseRevisionId: uid(4),
  name: `대안 ${id}`,
  changeType: 'human',
  period: decisionPeriod,
  currency: 'KRW',
  outcomeDefinitionRevisionId: uid(20),
  requirementRevisionId: uid(21),
  costCoverage: 'full_tca',
  missingCostFields: [],
  qualityRatio: '1',
  outcome: {
    status: 'calculated',
    quantity: {
      value: '10000',
      unit: 'item',
      period: decisionPeriod,
      populationId: 'completed-inquiries',
    },
    definitionRevisionId: uid(20),
    cohortComplete: true,
    measurementKind: 'joint_quality_slo',
    confidence: 'assumed',
  },
  components: [
    {
      id: uid(id + 30),
      target: caseRevision.targets[0]!,
      execution: null,
      period: decisionPeriod,
      humanMinutes: '7200',
      appliedEffectRefs: [],
      costLines: [
        {
          id: uid(id + 40),
          economicEventId: uid(id + 50),
          sourceLineKey: `service-cost-${id}`,
          recognitionBasis: 'period_cost',
          period: decisionPeriod,
          inclusion: 'included',
          exclusionReason: null,
          includedInEconomicEventId: null,
          cost: calculatedCost(won(amount)),
          provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
        },
      ],
    },
  ],
  assumptions: [{ field: 'quality', statement: '합성 품질 가정' }],
  evidence: [
    {
      scope: 'public',
      dataType: 'synthetic_fixture',
      revisionId: 'demo-cost-v1',
      applicabilityRevisionId: 'demo-case-v1',
    },
  ],
  syntheticDependency: true,
})
