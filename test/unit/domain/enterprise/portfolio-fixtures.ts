import type { PortfolioRevision, PortfolioChoice } from '@/domain/enterprise/portfolio'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import type { PortfolioAuthorizationRecord } from '@/domain/enterprise/portfolio-authorization'
import type { BudgetCommitmentLink } from '@/domain/enterprise/budget-commitment-link'
import {
  uid,
  metadata,
  decisionScope,
  decisionPeriod,
  makeAlternative,
  won,
} from './decision-fixtures'

const base = (id: number, amount: string, minutes: string): AlternativeRevision => {
  const alternative = makeAlternative(id, amount)
  const component = alternative.components[0]!
  return {
    ...alternative,
    caseRevisionId: uid(id + 1000),
    components: [
      {
        ...component,
        humanMinutes: minutes,
        costLines: [
          ...component.costLines,
          { ...component.costLines[0]!, id: uid(id + 10000), recognitionBasis: 'cash' },
        ],
      },
    ],
  }
}
export const portfolioAlternatives = [
  base(100, '4000000', '3600'),
  base(102, '5000000', '4800'),
  base(104, '3000000', '1800'),
  { ...base(106, '3000000', '2400'), qualityRatio: null },
]
const shared = portfolioAlternatives[3]!.components[0]!
portfolioAlternatives[1] = {
  ...portfolioAlternatives[1]!,
  components: [...portfolioAlternatives[1]!.components, shared],
}
portfolioAlternatives[2] = {
  ...portfolioAlternatives[2]!,
  components: [...portfolioAlternatives[2]!.components, shared],
}
export const portfolioChoices: PortfolioChoice[] = portfolioAlternatives.map(
  (alternative, index) => ({
    id: uid(300 + index),
    caseRevisionId: alternative.caseRevisionId,
    alternativeRevisionId: alternative.id,
    evaluationRunId: uid(400 + index),
    evaluationFingerprint: 'a'.repeat(64),
    startsAt: decisionPeriod.start,
    readyAt: decisionPeriod.start,
    scale: '1',
    laborRoleId: 'engineer',
    required: false,
    dependsOnChoiceIds: index === 1 || index === 2 ? [uid(303)] : [],
    exclusiveGroupId: null,
    resourceUsageRevisionIds: [],
  }),
)
export function portfolioFixture(selected: readonly number[]): PortfolioRevision {
  return {
    ...metadata(501, 500),
    ...decisionScope,
    name: '전사 투자 검토',
    purpose: '사용자가 선택한 조합의 제약 확인',
    period: decisionPeriod,
    currency: 'KRW',
    baselineRevisionId: null,
    choices: portfolioChoices,
    selectedChoiceIds: selected.map((index) => portfolioChoices[index]!.id),
    resourcePoolRevisionIds: [],
    constraints: [
      { id: uid(510), kind: 'cash', period: decisionPeriod, limit: won('10000000') },
      {
        id: uid(511),
        kind: 'human_minutes',
        period: decisionPeriod,
        roleId: 'engineer',
        limit: '9600',
      },
    ],
  }
}
export const authorization: PortfolioAuthorizationRecord = {
  ...decisionScope,
  id: uid(601),
  portfolioRevisionId: uid(501),
  evaluationRunId: uid(602),
  fingerprint: 'b'.repeat(64),
  period: decisionPeriod,
  budgetBasis: 'cash',
  limit: won('10000000'),
  reason: '합성 투자 한도 확인',
  conditions: [],
  approvedAt: '2026-09-01T00:00:00Z',
  approvedBy: uid(101),
  supersedesAuthorizationId: null,
}
export const reservation: BudgetCommitmentLink = {
  ...decisionScope,
  id: uid(603),
  allocationId: uid(604),
  authorizationId: authorization.id,
  portfolioRevisionId: authorization.portfolioRevisionId,
  amount: won('4000000'),
  period: decisionPeriod,
  budgetBasis: 'cash',
  status: 'reserved',
  baseline: null,
  supersedesLinkId: null,
}
export { uid, metadata, decisionScope, decisionPeriod, won }
