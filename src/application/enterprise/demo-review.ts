import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { assertEnterpriseTimestamp, assertEnterpriseUuid } from '@/domain/enterprise/context'
import { alternativeToDto, enterpriseCostFromDto } from './mappers/alternative'
import { enterpriseRevisionHash } from './revision-hash'
import { evaluateDecision } from './use-cases/evaluate-decision'
import { evaluatePortfolioReview } from './use-cases/evaluate-portfolio'
import { createDemoPortfolioInput, createDemoPortfolioScreen } from './demo-portfolio'
import type { DemoPortfolioCode } from './dtos/portfolio-screen'
import type {
  DemoReviewDocument,
  DemoReviewInputSnapshot,
  DemoReviewScope,
  DemoReviewState,
  DemoSelectionRecord,
} from './ports/demo-review-repository'
import { DemoStoreError } from './ports/demo-review-repository'

const datasets = ['PF-Q4', 'B-CASH', 'OPS-MONTH', 'P-PRODUCT']
export function assertDemoReviewScope(scope: DemoReviewScope): void {
  if (scope?.dataMode !== 'demo' || !datasets.includes(scope.dataset))
    throw new DemoStoreError('UNSUPPORTED_SCOPE', '합성 시연 자료 범위만 사용할 수 있습니다.')
}
function sameScope(a: DemoReviewScope, b: DemoReviewScope) {
  return a.dataMode === b.dataMode && a.dataset === b.dataset
}
export function emptyDemoReviewState(scope: DemoReviewScope): DemoReviewState {
  assertDemoReviewScope(scope)
  return {
    format: 'ai-cost-dashboard/browser-demo-store',
    version: 1,
    scope: structuredClone(scope),
    generation: 0,
    draft: null,
    reviews: [],
    selections: [],
  }
}
function codes(values: readonly DemoPortfolioCode[]): void {
  if (
    !Array.isArray(values) ||
    values.some((code) => !['A', 'B', 'C', 'S'].includes(code)) ||
    new Set(values).size !== values.length
  )
    throw new DemoStoreError('CORRUPT_FORMAT', '시연 선택 자료의 형식이 올바르지 않습니다.')
}
function portfolioDto(portfolio: PortfolioRevision): DemoReviewInputSnapshot['portfolio'] {
  return {
    ...portfolio,
    constraints: portfolio.constraints.map((item) =>
      'limit' in item && item.limit instanceof Money
        ? {
            ...item,
            limit: { amount: item.limit.amount.toString(), currency: item.limit.currency },
          }
        : item,
    ) as DemoReviewInputSnapshot['portfolio']['constraints'],
  }
}
function fromSnapshot(input: DemoReviewInputSnapshot) {
  const portfolio: PortfolioRevision = {
    ...input.portfolio,
    constraints: input.portfolio.constraints.map((item) =>
      'limit' in item && typeof item.limit === 'object' && item.limit !== null
        ? { ...item, limit: Money.of(Decimal.parse(item.limit.amount), item.limit.currency) }
        : item,
    ) as PortfolioRevision['constraints'],
  }
  const alternatives: AlternativeRevision[] = input.alternatives.map((alternative) => ({
    ...alternative,
    components: alternative.components.map((component) => ({
      ...component,
      costLines: component.costLines.map((line) => ({
        ...line,
        cost: enterpriseCostFromDto(line.cost),
      })),
    })),
  }))
  return {
    portfolio,
    alternatives,
    resources: [],
    usages: [],
    decisionDocuments: input.decisionDocuments,
  }
}
async function documentHash(
  value: { readonly documentHash: string },
  hasher: Hasher,
): Promise<string> {
  const body = Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'documentHash'))
  return hasher.sha256Hex(canonicalJson(body))
}
function caseFor(
  alternative: AlternativeRevision,
  portfolio: PortfolioRevision,
  index: number,
): DecisionCaseRevision {
  return {
    organizationId: alternative.organizationId,
    dataMode: 'demo',
    id: alternative.caseRevisionId,
    entityId: `22222222-2222-4222-8222-${String(1900 + index).padStart(12, '0')}`,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: alternative.createdAt,
    createdBy: alternative.createdBy,
    name: alternative.name,
    purpose: '초기 실증의 추가 현금 계획',
    decisionType: 'investment',
    ownerRole: '시연 검토 역할',
    state: 'draft',
    targets: [
      {
        type: 'portfolio',
        organizationId: portfolio.organizationId,
        dataMode: 'demo',
        portfolioId: portfolio.entityId,
        portfolioRevisionId: portfolio.id,
      },
    ],
    baselineAlternativeRevisionId: alternative.id,
    alternativeRevisionIds: [alternative.id],
    period: alternative.period,
    currency: alternative.currency,
    costBasis: 'cash',
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
    deadline: null,
    reviewPolicyRevisionId: null,
    constraints: [],
  }
}

export async function createDemoReviewDocument(
  input: {
    readonly scope: DemoReviewScope
    readonly selected: readonly DemoPortfolioCode[]
    readonly id: string
    readonly operationId: string
    readonly savedAt: string
  },
  hasher: Hasher,
): Promise<DemoReviewDocument> {
  assertDemoReviewScope(input.scope)
  codes(input.selected)
  assertEnterpriseUuid(input.id)
  assertEnterpriseUuid(input.operationId)
  assertEnterpriseTimestamp(input.savedAt, 'savedAt')
  if (input.scope.dataset !== 'PF-Q4')
    throw new DemoStoreError(
      'UNSUPPORTED_SCOPE',
      '이 투자 검토안은 PF-Q4 범위에만 저장할 수 있습니다.',
    )
  const raw = createDemoPortfolioInput(input.selected)
  const alternatives = await Promise.all(
    raw.alternatives.map(async (alternative) => ({
      ...alternative,
      payloadHash: await enterpriseRevisionHash(alternativeToDto(alternative), hasher),
    })),
  )
  const decisionDocuments = await Promise.all(
    alternatives.map(async (alternative, index) => {
      const initial = caseFor(alternative, raw.portfolio, index),
        caseRevision = { ...initial, payloadHash: await enterpriseRevisionHash(initial, hasher) }
      return {
        evaluationRunId: raw.portfolio.choices[index]!.evaluationRunId,
        document: await evaluateDecision({ caseRevision, alternatives: [alternative] }, hasher),
      }
    }),
  )
  const initialPortfolio = {
    ...raw.portfolio,
    choices: raw.portfolio.choices.map((choice, index) => ({
      ...choice,
      evaluationFingerprint: decisionDocuments[index]!.document.fingerprint,
    })),
  }
  const portfolio = {
    ...initialPortfolio,
    payloadHash: await enterpriseRevisionHash(portfolioDto(initialPortfolio), hasher),
  }
  const evaluation = await evaluatePortfolioReview(
    { portfolio, alternatives, resources: [], usages: [], decisionDocuments },
    hasher,
  )
  const snapshot: DemoReviewInputSnapshot = {
    fixtureVersion: 'PF-Q4-r1',
    selectedCodes: [...input.selected],
    portfolio: portfolioDto(portfolio),
    alternatives: alternatives.map(alternativeToDto),
    decisionDocuments,
  }
  const screen = createDemoPortfolioScreen(input.selected)
  const fingerprint = await hasher.sha256Hex(
    canonicalJson({ scope: input.scope, input: snapshot, evaluation, screen }),
  )
  const base: DemoReviewDocument = {
    format: 'ai-cost-dashboard/browser-demo-review',
    version: 1,
    scope: structuredClone(input.scope),
    id: input.id,
    operationId: input.operationId,
    savedAt: input.savedAt,
    input: snapshot,
    evaluation,
    screen,
    fingerprint,
    documentHash: '',
  }
  return deepFreeze({ ...base, documentHash: await documentHash(base, hasher) })
}
export async function createDemoSelectionRecord(
  input: {
    readonly scope: DemoReviewScope
    readonly id: string
    readonly operationId: string
    readonly review: DemoReviewDocument
    readonly reason: string
    readonly reconsiderConditions: readonly string[]
    readonly recordedAt: string
  },
  hasher: Hasher,
): Promise<DemoSelectionRecord> {
  assertDemoReviewScope(input.scope)
  assertEnterpriseUuid(input.id)
  assertEnterpriseUuid(input.operationId)
  assertEnterpriseTimestamp(input.recordedAt, 'recordedAt')
  if (
    !sameScope(input.scope, input.review.scope) ||
    !input.reason.trim() ||
    input.reason.length > 1000 ||
    input.reconsiderConditions.length > 20 ||
    input.reconsiderConditions.some(
      (item) => typeof item !== 'string' || !item.trim() || item.length > 300,
    )
  )
    throw new DemoStoreError(
      'CORRUPT_FORMAT',
      '선택 이유와 같은 범위의 재검토 조건을 확인해 주세요.',
    )
  const body = {
    scope: input.scope,
    reviewId: input.review.id,
    reviewFingerprint: input.review.fingerprint,
    reason: input.reason,
    reconsiderConditions: [...input.reconsiderConditions],
  }
  const base: DemoSelectionRecord = {
    format: 'ai-cost-dashboard/browser-demo-selection',
    version: 1,
    id: input.id,
    operationId: input.operationId,
    recordedAt: input.recordedAt,
    ...body,
    fingerprint: await hasher.sha256Hex(canonicalJson(body)),
    documentHash: '',
  }
  return deepFreeze({ ...base, documentHash: await documentHash(base, hasher) })
}
export async function validateDemoReviewState(
  raw: unknown,
  scope: DemoReviewScope,
  hasher: Hasher,
): Promise<DemoReviewState> {
  assertDemoReviewScope(scope)
  try {
    const state = raw as DemoReviewState
    if (
      state.format !== 'ai-cost-dashboard/browser-demo-store' ||
      state.version !== 1 ||
      !sameScope(state.scope, scope) ||
      !Number.isSafeInteger(state.generation) ||
      state.generation < 0 ||
      !isStoredArray(state.reviews) ||
      !isStoredArray(state.selections) ||
      state.reviews.length > 50 ||
      state.selections.length > 100 ||
      state.generation !== state.reviews.length + state.selections.length
    )
      throw new Error('format')
    if (state.draft !== null) {
      codes(state.draft.selectedCodes)
      if (typeof state.draft.query !== 'string' || state.draft.query.length > 200)
        throw new Error('draft')
    }
    const ids = new Set<string>(),
      operations = new Set<string>()
    for (const review of state.reviews) {
      if (
        review.format !== 'ai-cost-dashboard/browser-demo-review' ||
        review.version !== 1 ||
        !sameScope(review.scope, scope) ||
        scope.dataset !== 'PF-Q4' ||
        review.input.fixtureVersion !== 'PF-Q4-r1' ||
        !isStoredArray(review.input.alternatives) ||
        !isStoredArray(review.input.decisionDocuments)
      )
        throw new Error('review')
      assertEnterpriseUuid(review.id)
      assertEnterpriseUuid(review.operationId)
      assertEnterpriseTimestamp(review.savedAt, 'savedAt')
      codes(review.input.selectedCodes)
      if (
        ids.has(review.id) ||
        operations.has(review.operationId) ||
        review.input.portfolio.dataMode !== 'demo' ||
        review.input.alternatives.some(
          (alternative) => alternative.dataMode !== 'demo' || !alternative.syntheticDependency,
        )
      )
        throw new Error('identity')
      ids.add(review.id)
      operations.add(review.operationId)
      if (
        (await documentHash(review, hasher)) !== review.documentHash ||
        (await hasher.sha256Hex(
          canonicalJson({
            scope: review.scope,
            input: review.input,
            evaluation: review.evaluation,
            screen: review.screen,
          }),
        )) !== review.fingerprint
      )
        throw new Error('hash')
      const source = fromSnapshot(review.input)
      if (
        (await enterpriseRevisionHash(review.input.portfolio, hasher)) !==
        source.portfolio.payloadHash
      )
        throw new Error('portfolioHash')
      for (const alternative of review.input.alternatives)
        if ((await enterpriseRevisionHash(alternative, hasher)) !== alternative.payloadHash)
          throw new Error('alternativeHash')
      const evaluated = await evaluatePortfolioReview(source, hasher)
      if (
        canonicalJson(evaluated) !== canonicalJson(review.evaluation) ||
        canonicalJson(createDemoPortfolioScreen(review.input.selectedCodes)) !==
          canonicalJson(review.screen) ||
        review.screen.dataMode !== 'demo' ||
        review.screen.status !== 'ready' ||
        !Array.isArray(review.screen.rows) ||
        review.screen.rows.length !== 4
      )
        throw new Error('evaluation')
      const cash = evaluated.result.costs.cash
      if (
        cash.status !== 'calculated' ||
        cash.value.amount !== review.screen.current.cash.amount ||
        Decimal.parse(evaluated.result.humanMinutesByRole.engineer ?? '0')
          .dividedBy(Decimal.fromInteger(60))
          .toString() !== review.screen.current.humanHours
      )
        throw new Error('screen')
      codes(review.screen.current.codes)
      for (const row of review.screen.rows) {
        if (
          typeof row.name !== 'string' ||
          typeof row.description !== 'string' ||
          typeof row.selected !== 'boolean' ||
          !Array.isArray(row.dependencyCodes)
        )
          throw new Error('row')
        Decimal.parse(row.cash.amount)
        Decimal.parse(row.humanHours)
      }
    }
    for (const selection of state.selections) {
      const review = state.reviews.find((candidate) => candidate.id === selection.reviewId)
      if (
        selection.format !== 'ai-cost-dashboard/browser-demo-selection' ||
        selection.version !== 1 ||
        !sameScope(selection.scope, scope) ||
        !review ||
        selection.reviewFingerprint !== review.fingerprint
      )
        throw new Error('selection')
      assertEnterpriseUuid(selection.id)
      assertEnterpriseUuid(selection.operationId)
      assertEnterpriseTimestamp(selection.recordedAt, 'recordedAt')
      if (
        ids.has(selection.id) ||
        operations.has(selection.operationId) ||
        typeof selection.reason !== 'string' ||
        !selection.reason.trim() ||
        !isStoredArray(selection.reconsiderConditions) ||
        selection.reason.length > 1000 ||
        selection.reconsiderConditions.length > 20 ||
        selection.reconsiderConditions.some(
          (item) => typeof item !== 'string' || !item.trim() || item.length > 300,
        )
      )
        throw new Error('selectionBody')
      ids.add(selection.id)
      operations.add(selection.operationId)
      const body = {
        scope: selection.scope,
        reviewId: selection.reviewId,
        reviewFingerprint: selection.reviewFingerprint,
        reason: selection.reason,
        reconsiderConditions: selection.reconsiderConditions,
      }
      if (
        (await documentHash(selection, hasher)) !== selection.documentHash ||
        (await hasher.sha256Hex(canonicalJson(body))) !== selection.fingerprint
      )
        throw new Error('selectionHash')
    }
    return deepFreeze(structuredClone(state))
  } catch (caught) {
    if (caught instanceof DemoStoreError && caught.code === 'STORAGE_UNAVAILABLE') throw caught
    throw new DemoStoreError(
      'CORRUPT_FORMAT',
      '브라우저 시연 자료의 형식·범위·고정 결과를 확인할 수 없습니다. 입력을 보존한 뒤 오류 자료를 별도 보관해 복구할 수 있습니다.',
    )
  }
}
/** 배열 여부를 검사하되 Array.isArray의 any[] 좁힘으로 DTO 원소 타입을 지우지 않습니다. */
function isStoredArray(value: unknown): boolean {
  return Array.isArray(value)
}
