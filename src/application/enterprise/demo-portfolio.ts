import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import type { PortfolioChoice, PortfolioRevision } from '@/domain/enterprise/portfolio'
import { evaluatePortfolio } from '@/domain/enterprise/portfolio-evaluation'
import type { EvaluatePortfolioDomainInput } from '@/domain/enterprise/portfolio-evaluation'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type {
  DemoPortfolioCode,
  PortfolioScreenDto,
  PortfolioScreenSummaryDto,
} from './dtos/portfolio-screen'

const uid = (value: number) => `22222222-2222-4222-8222-${String(value).padStart(12, '0')}`
const scope = { organizationId: uid(1), dataMode: 'demo' as const }
const period = { start: '2026-10-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' }
const won = (amount: string) => Money.of(Decimal.parse(amount), 'KRW')
// 합성 원천의 로컬 식별자입니다. 브라우저 저장 시 실제 원문 해시를 계산하며 서버 자료로 보내지 않습니다.
const metadata = (id: number) => ({
  id: uid(id),
  entityId: uid(id + 1000),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: '2026-10-07T00:00:00Z',
  createdBy: uid(2),
})
const sources = [
  {
    code: 'A',
    name: '상담 초안 실증',
    description: '고객 상담 초안 생성을 위한 소규모 파일럿',
    amount: '4000000',
    minutes: '3600',
    evidenceCount: 2,
  },
  {
    code: 'B',
    name: '사내 문서 검색',
    description: '사내 문서 기반 질의응답 검색 기능 실증',
    amount: '5000000',
    minutes: '4800',
    evidenceCount: 3,
  },
  {
    code: 'C',
    name: '개발 업무 지원',
    description: '개발자 생산성 향상을 위한 코드·문서 지원 실증',
    amount: '3000000',
    minutes: '1800',
    evidenceCount: 1,
  },
  {
    code: 'S',
    name: '공통 평가 기반',
    description: '모델 평가, 보안, 모니터링 등 공통 인프라 구축',
    amount: '3000000',
    minutes: '2400',
    evidenceCount: 3,
  },
] as const

function directAlternative(index: number): AlternativeRevision {
  const source = sources[index]!
  return {
    ...scope,
    ...metadata(100 + index),
    caseRevisionId: uid(200 + index),
    name: source.name,
    changeType: 'human',
    period,
    currency: 'KRW',
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costCoverage: 'direct_only',
    missingCostFields: [],
    qualityRatio: null,
    outcome: { status: 'unknown', reasonCode: 'DEMO_OUTCOME_UNCONFIRMED' },
    components: [
      {
        id: uid(300 + index),
        target: null,
        execution: null,
        period,
        humanMinutes: source.minutes,
        appliedEffectRefs: [],
        costLines: [
          {
            id: uid(400 + index),
            economicEventId: uid(500 + index),
            sourceLineKey: `demo-${source.code}`,
            recognitionBasis: 'cash',
            period,
            inclusion: 'included',
            exclusionReason: null,
            includedInEconomicEventId: null,
            cost: calculatedCost(won(source.amount)),
            provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
          },
        ],
      },
    ],
    assumptions: [{ field: 'costCoverage', statement: '합성 시연에 정의된 비용 원천의 전체 범위' }],
    evidence: [
      {
        scope: 'public',
        dataType: 'synthetic_fixture',
        revisionId: `s08-${source.code}-v1`,
        applicabilityRevisionId: 's08-demo-v1',
      },
    ],
    syntheticDependency: true,
  }
}
function choices(
  alternatives: readonly AlternativeRevision[],
  dependencies: boolean,
): PortfolioChoice[] {
  return alternatives.map((alternative, index) => ({
    id: uid(600 + index),
    caseRevisionId: alternative.caseRevisionId,
    alternativeRevisionId: alternative.id,
    evaluationRunId: uid(700 + index),
    evaluationFingerprint: '0'.repeat(64),
    startsAt: period.start,
    readyAt: period.start,
    scale: '1',
    laborRoleId: 'engineer',
    required: false,
    dependsOnChoiceIds: dependencies && (index === 1 || index === 2) ? [uid(603)] : [],
    exclusiveGroupId: null,
    resourceUsageRevisionIds: [],
  }))
}
function portfolioInput(
  alternatives: readonly AlternativeRevision[],
  codes: readonly DemoPortfolioCode[],
  dependencies = true,
): EvaluatePortfolioDomainInput {
  const fixedChoices = choices(alternatives, dependencies)
  const portfolio: PortfolioRevision = {
    ...scope,
    ...metadata(800),
    name: '초기 실증 투자 묶음',
    purpose: '합성 후보 선택 조합의 제약 검토',
    period,
    currency: 'KRW',
    baselineRevisionId: null,
    choices: fixedChoices,
    selectedChoiceIds: fixedChoices
      .filter((_, index) => codes.includes(sources[index]!.code))
      .map((choice) => choice.id),
    resourcePoolRevisionIds: [],
    constraints: [
      { id: uid(810), kind: 'cash', period, limit: won('10000000'), costScope: 'direct_only' },
      { id: uid(811), kind: 'human_minutes', period, roleId: 'engineer', limit: '9600' },
      ...fixedChoices.map((choice, index) => ({
        id: uid(820 + index),
        kind: 'quality' as const,
        choiceId: choice.id,
        minimumRatio: '0.9',
      })),
    ],
  }
  return { portfolio, alternatives, resources: [], usages: [] }
}
function evaluate(
  alternatives: readonly AlternativeRevision[],
  codes: readonly DemoPortfolioCode[],
  dependencies = true,
) {
  return evaluatePortfolio(portfolioInput(alternatives, codes, dependencies))
}
export function createDemoPortfolioInput(
  selected: readonly DemoPortfolioCode[],
): EvaluatePortfolioDomainInput {
  const direct = sources.map((_, index) => directAlternative(index)),
    shared = direct[3]!.components[0]!
  const alternatives = direct.map((alternative, index) =>
    index === 1 || index === 2
      ? { ...alternative, components: [...alternative.components, shared] }
      : alternative,
  )
  return portfolioInput(alternatives, selected)
}
function summary(
  alternatives: readonly AlternativeRevision[],
  codes: readonly DemoPortfolioCode[],
): PortfolioScreenSummaryDto {
  const result = evaluate(alternatives, codes)
  const cash = result.costs.cash
  if (cash.status !== 'calculated') throw new Error('합성 현금 원천은 계산 가능해야 합니다.')
  const qualities = result.constraints.filter(
    (constraint) => constraint.reasonCode === 'QUALITY_UNCONFIRMED',
  )
  const hours = (result.humanMinutesByRole.engineer ?? Decimal.ZERO).dividedBy(
    Decimal.fromInteger(60),
  )
  const limit = result.inputManifest.constraints.find((item) => item.kind === 'cash')!
  const laborLimit = result.inputManifest.constraints.find((item) => item.kind === 'human_minutes')!
  if (
    limit.kind !== 'cash' ||
    limit.limit === null ||
    laborLimit.kind !== 'human_minutes' ||
    laborLimit.limit === null
  )
    throw new Error('합성 제약 한도가 필요합니다.')
  const budget = Decimal.parse(limit.limit.amount)
  const difference = cash.value.amount.minus(budget)
  const budgetScale = budget.times(Decimal.parse('1.5'))
  const ratio = (value: Decimal, denominator: Decimal) =>
    value.dividedBy(denominator).times(Decimal.fromInteger(100))
  const laborHoursLimit = Decimal.parse(laborLimit.limit).dividedBy(Decimal.fromInteger(60))
  return {
    codes: sources.filter((source) => codes.includes(source.code)).map((source) => source.code),
    cash: { amount: cash.value.amount.toString(), currency: cash.value.currency },
    humanHours: hours.toString(),
    budgetStatus: result.constraints.find((constraint) => constraint.id === uid(810))!.status,
    qualityStatus: qualities.length > 0 ? 'unknown' : 'feasible',
    approvalStatus: 'not_granted',
    missingDependencyCodes: sources
      .filter((_, index) => result.missingDependencyChoiceIds.includes(uid(600 + index)))
      .map((source) => source.code),
    sourceEconomicEventIds: result.sourceEconomicEventIds,
    sharedSourceCount: result.sourceEconomicEventIds.includes(
      alternatives[3]!.components[0]!.costLines[0]!.economicEventId,
    )
      ? 1
      : 0,
    budgetExceeded: difference.isPositive(),
    budgetDifference: { amount: difference.toString(), currency: cash.value.currency },
    budgetUsagePercent: ratio(cash.value.amount, budget).toFixed(0),
    budgetBarFillPercent: ratio(cash.value.amount, budgetScale).toString(),
    budgetBarLimitPercent: ratio(budget, budgetScale).toString(),
    humanUsagePercent: ratio(hours, laborHoursLimit).toFixed(0),
    humanBarFillPercent: ratio(hours, laborHoursLimit).toString(),
  }
}

/** 공개 시연은 순수 평가만 호출합니다. 조직 API와 저장·승인 사건을 만들지 않습니다. */
export function createDemoPortfolioScreen(
  selected: readonly DemoPortfolioCode[] = ['B', 'C', 'S'],
): PortfolioScreenDto {
  const direct = sources.map((_, index) => directAlternative(index))
  const shared = direct[3]!.components[0]!
  const alternatives = direct.map((alternative, index) =>
    index === 1 || index === 2
      ? { ...alternative, components: [...alternative.components, shared] }
      : alternative,
  )
  const manifest = evaluate(alternatives, selected).inputManifest
  const budget = manifest.constraints.find((constraint) => constraint.kind === 'cash')!
  const labor = manifest.constraints.find((constraint) => constraint.kind === 'human_minutes')!
  if (
    budget.kind !== 'cash' ||
    budget.limit === null ||
    labor.kind !== 'human_minutes' ||
    labor.limit === null
  )
    throw new Error('합성 제약 한도가 필요합니다.')
  const reason = '서버 저장·승인 기능이 연결되지 않았습니다.'
  return {
    dataMode: 'demo',
    status: 'ready',
    title: 'AI 투자 배분 검토',
    periodLabel: '초기 실증 투자 묶음 · 2026년 4분기',
    budgetLimit: budget.limit,
    humanHoursLimit: Decimal.parse(labor.limit).dividedBy(Decimal.fromInteger(60)).toString(),
    rows: sources.map((source, index) => {
      const result = evaluate(direct, [source.code], false)
      const cash = result.costs.cash
      if (cash.status !== 'calculated') throw new Error('합성 후보 원천은 계산 가능해야 합니다.')
      return {
        code: source.code,
        name: source.name,
        description: source.description,
        cash: { amount: cash.value.amount.toString(), currency: cash.value.currency },
        humanHours: result.humanMinutesByRole
          .engineer!.dividedBy(Decimal.fromInteger(60))
          .toString(),
        selected: selected.includes(source.code),
        dependencyCodes: index === 1 || index === 2 ? ['S'] : [],
        evidenceCount: source.evidenceCount,
      }
    }),
    current: summary(alternatives, selected),
    comparison: summary(alternatives, ['A', 'C', 'S']),
    evidence: [
      {
        code: 'B',
        name: '견적서_문서검색_01',
        type: '견적서',
        date: '2026-09-10',
        detail: '개발 및 인프라 비용 견적',
        state: 'confirmed',
      },
      {
        code: 'B',
        name: '계약서(초안)_문서검색',
        type: '계약서',
        date: '2026-09-15',
        detail: '파일럿 범위 및 조건',
        state: 'confirmed',
      },
      {
        code: 'B',
        name: '기술검토서_문서검색_01',
        type: '내부 자료',
        date: '2026-09-18',
        detail: '모델 구성 및 보안검토',
        state: 'missing',
      },
    ],
    actions: { save: { available: false, reason }, freeze: { available: false, reason } },
  }
}
