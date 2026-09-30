import { DomainError } from '@/domain/errors/domain-error'
import {
  priceRevisionOf,
  type PriceRevision,
  type ReferenceScope,
} from '@/domain/platform/catalog/price-revision'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import {
  DEFAULT_CHANGE_DETECTION_POLICY,
  type PriceSnapshot,
} from '@/domain/policies/change-classification'
import { Decimal } from '@/domain/value-objects/decimal'

/** 검증 규칙의 버전이다. 규칙이 바뀌면 올려서, 저장한 검증 결과가 어떤 규칙의 결과인지 구분한다. */
export const PRICE_VALIDATION_RULES_VERSION = 'price-validation/2'
/**
 * 하드웨어 ID를 모델 ID 자리에 기록하는 과금 항목이다(GPU 임대·구매). 모델 목록으로 확인하지 않는다(2D 7-3, 규칙
 * 버전 2).
 */
const HARDWARE_DIMENSIONS: ReadonlySet<string> = new Set(['gpu_hour', 'gpu_month', 'purchase'])
/** 변경 개정 1개에 담을 수 있는 최대 변경 수다(DB 제약과 같다). */
export const MAX_PRICE_CHANGES = 1_000
/** 가격 급변 경고의 기준(기존 금액 대비 30%)이다. 변경 등급 정책의 급변 기준과 같은 값을 사용한다. */
export const DEFAULT_PRICE_JUMP_THRESHOLD = Decimal.parse(DEFAULT_CHANGE_DETECTION_POLICY.jumpMin)

/** 변경할 가격 값이다. ID, 범위, 논리 키, 내용 해시는 발행할 때 정한다. */
export type PriceChangeValue = Omit<PriceRevision, 'id' | 'scope' | 'logicalKey' | 'contentHash'>

/** 후보 또는 수동 보정으로 가격을 추가하거나 바꾼다. 수동 보정도 후보의 원문 근거를 유지한다. */
export interface PriceUpsert {
  readonly action: 'upsert'
  readonly logicalKey: string
  readonly candidateId: string | null
  readonly reason: string | null
  readonly price: PriceChangeValue
}
/** 기존 가격 항목을 다음 버전에서 제외한다. 과거 버전의 항목은 그대로 남는다. */
export interface PriceRemoval {
  readonly action: 'remove'
  readonly logicalKey: string
  readonly reason: string
}
export type PriceChange = PriceUpsert | PriceRemoval

export interface ValidationIssue {
  readonly code: string
  readonly severity: 'blocking' | 'warning'
  readonly logicalKey: string | null
  readonly detail?: string
}
export interface PriceAmount {
  readonly rate: string
  readonly unitQuantity: string
  readonly currency: string
  readonly dimension: string
}
export interface PriceChangeItem {
  readonly logicalKey: string
  readonly action: 'added' | 'changed' | 'removed' | 'unchanged'
  readonly before: PriceAmount | null
  readonly after: PriceAmount | null
  /** 기존 금액 대비 변경률이다. 기존 금액이 0이거나 비교할 수 없으면 null이다. */
  readonly changeRate: string | null
}
export interface PriceValidation {
  readonly rulesVersion: string
  readonly issues: readonly ValidationIssue[]
  readonly items: readonly PriceChangeItem[]
  readonly counts: {
    readonly added: number
    readonly changed: number
    readonly removed: number
    readonly unchanged: number
  }
}
export interface PriceValidationInput {
  readonly scope: ReferenceScope
  readonly base: readonly PriceRevision[]
  readonly changes: readonly PriceChange[]
  readonly knownModelIds: ReadonlySet<string>
  /** 검증 기준일(YYYY-MM-DD)이다. 적용 종료일이 이 날짜 이전이면 이미 지난 가격이다. */
  readonly valuationDate: string
  readonly jumpThreshold?: Decimal
}

/** 적용 결과의 항목이다. kept는 바꾸지 않은 기존 항목이다. */
export interface AppliedPriceItem {
  readonly logicalKey: string
  readonly kind: 'kept' | 'changed' | 'added'
  readonly value: PriceChangeValue
  readonly baseRevisionId: string | null
  readonly candidateId: string | null
}

/** 속성 순서와 관계없이 같은 값이면 같은 문자열을 만든다. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value !== null && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`)
      .join(',')}}`
  return JSON.stringify(value)
}

/** 가격 개정에서 변경할 수 있는 값만 꺼낸다. */
export function priceChangeValueOf(revision: PriceRevision): PriceChangeValue {
  return {
    modelId: revision.modelId,
    optionId: revision.optionId,
    provider: revision.provider,
    channel: revision.channel,
    region: revision.region,
    dimension: revision.dimension,
    unitQuantity: revision.unitQuantity,
    rate: revision.rate,
    currency: revision.currency,
    conditions: revision.conditions,
    effectiveFrom: revision.effectiveFrom,
    effectiveUntil: revision.effectiveUntil,
    effectiveDateStatus: revision.effectiveDateStatus,
    evidenceIds: revision.evidenceIds,
    conversionFxRevisionId: revision.conversionFxRevisionId,
  }
}
/**
 * 변경 등급 분류에 사용하는 가격 요약이다. 내용 키는 원문 근거 ID를 제외한 정규 문자열이므로, 같은 가격을 새 원문에서
 * 다시 확인한 후보는 변경 없음으로 분류한다. 단위 키는 과금 항목, 단위 수량, 통화, 과금 조건을 합친다.
 */
export function priceSnapshotOf(value: PriceChangeValue): PriceSnapshot {
  return {
    contentHash: stableJson({ ...value, evidenceIds: undefined }),
    rate: value.rate,
    unitKey: stableJson([
      value.dimension,
      decimalOrNull(value.unitQuantity)?.toString() ?? value.unitQuantity,
      value.currency,
      value.conditions,
    ]),
  }
}
function amountOf(value: PriceChangeValue): PriceAmount {
  return {
    rate: value.rate,
    unitQuantity: value.unitQuantity,
    currency: value.currency,
    dimension: value.dimension,
  }
}
/** 같은 대안·과금 항목·리전·조건·적용 시작일의 가격은 논리 키가 달라도 같은 가격 조건이다. */
function conditionIdentity(value: PriceChangeValue): string {
  return stableJson([
    value.optionId,
    value.dimension,
    value.region,
    value.conditions,
    value.effectiveFrom,
  ])
}
function decimalOrNull(text: string): Decimal | null {
  try {
    return Decimal.parse(text)
  } catch {
    return null
  }
}

/** 기존 항목에 변경을 적용한 다음 버전의 항목 목록이다. 기존 순서를 유지하고, 새 항목은 뒤에 추가한다. */
export function applyPriceChanges(
  base: readonly PriceRevision[],
  changes: readonly PriceChange[],
): AppliedPriceItem[] {
  const byKey = new Map(changes.map((change) => [change.logicalKey, change]))
  const result: AppliedPriceItem[] = []
  for (const revision of base) {
    const change = byKey.get(revision.logicalKey)
    if (change?.action === 'remove') continue
    result.push(
      change === undefined
        ? {
            logicalKey: revision.logicalKey,
            kind: 'kept',
            value: priceChangeValueOf(revision),
            baseRevisionId: revision.id,
            candidateId: null,
          }
        : {
            logicalKey: revision.logicalKey,
            kind: 'changed',
            value: change.price,
            baseRevisionId: revision.id,
            candidateId: change.candidateId,
          },
    )
  }
  const baseKeys = new Set(base.map((revision) => revision.logicalKey))
  for (const change of byKey.values())
    if (change.action === 'upsert' && !baseKeys.has(change.logicalKey))
      result.push({
        logicalKey: change.logicalKey,
        kind: 'added',
        value: change.price,
        baseRevisionId: null,
        candidateId: change.candidateId,
      })
  return result
}

/**
 * 가격 변경을 검증한다. 단위·통화·모델·근거·값 오류, 중복 조건, 지난 적용일은 발행을 막고(blocking), 가격 급변,
 * 무료에서 유료 전환, 0원 가격, 새 항목, 삭제, 미래·미확인 적용일은 승인할 때 확인할 경고(warning)로 기록한다.
 */
export function validatePriceChanges(input: PriceValidationInput): PriceValidation {
  const issues: ValidationIssue[] = []
  const items: PriceChangeItem[] = []
  const block = (code: string, logicalKey: string | null, detail?: string) =>
    issues.push({ code, severity: 'blocking', logicalKey, ...(detail ? { detail } : {}) })
  const warn = (code: string, logicalKey: string | null) =>
    issues.push({ code, severity: 'warning', logicalKey })
  const counts = { added: 0, changed: 0, removed: 0, unchanged: 0 }
  if (input.changes.length > MAX_PRICE_CHANGES) {
    block('TOO_MANY_CHANGES', null)
    return { rulesVersion: PRICE_VALIDATION_RULES_VERSION, issues, items, counts }
  }
  const threshold = input.jumpThreshold ?? DEFAULT_PRICE_JUMP_THRESHOLD
  const baseByKey = new Map(input.base.map((revision) => [revision.logicalKey, revision]))
  const seen = new Set<string>()

  for (const change of input.changes) {
    const key = change.logicalKey
    if (seen.has(key)) {
      block('CHANGE_DUPLICATE', key)
      continue
    }
    seen.add(key)
    const before = baseByKey.get(key)
    if (change.action === 'remove') {
      if (before === undefined) {
        block('REMOVE_TARGET_MISSING', key)
        continue
      }
      warn('PRICE_REMOVED', key)
      counts.removed += 1
      items.push({
        logicalKey: key,
        action: 'removed',
        before: amountOf(priceChangeValueOf(before)),
        after: null,
        changeRate: null,
      })
      continue
    }
    const value = change.price
    if (before !== undefined && stableJson(priceChangeValueOf(before)) === stableJson(value)) {
      counts.unchanged += 1
      items.push({
        logicalKey: key,
        action: 'unchanged',
        before: amountOf(value),
        after: amountOf(value),
        changeRate: '0',
      })
      continue
    }
    const valid = checkValue(input, change, block)
    if (
      value.modelId !== null &&
      !HARDWARE_DIMENSIONS.has(value.dimension) &&
      !input.knownModelIds.has(value.modelId)
    )
      block('MODEL_UNKNOWN', key)
    if (value.effectiveUntil !== null && value.effectiveUntil <= input.valuationDate)
      block('PRICE_EXPIRED', key)
    else if (value.effectiveFrom !== null && value.effectiveFrom > input.valuationDate)
      warn('FUTURE_EFFECTIVE_DATE', key)
    if (value.effectiveDateStatus === 'unknown') warn('EFFECTIVE_DATE_UNKNOWN', key)

    const rate = valid ? decimalOrNull(value.rate) : null
    if (rate?.isZero()) warn('ZERO_PRICE', key)
    let changeRate: string | null = null
    if (before === undefined) {
      warn('NEW_PRICE_ITEM', key)
      counts.added += 1
    } else {
      counts.changed += 1
      if (
        before.currency !== value.currency ||
        before.dimension !== value.dimension ||
        decimalOrNull(before.unitQuantity)?.equals(
          decimalOrNull(value.unitQuantity) ?? Decimal.ZERO,
        ) !== true
      ) {
        block('UNIT_CHANGED', key)
      } else if (rate !== null) {
        const previous = Decimal.parse(before.rate)
        if (previous.isZero()) {
          if (!rate.isZero()) warn('PAID_FROM_ZERO', key)
        } else {
          const ratio = rate.minus(previous).dividedBy(previous)
          changeRate = ratio.toString()
          const magnitude = ratio.isNegative() ? Decimal.ZERO.minus(ratio) : ratio
          if (magnitude.compare(threshold) >= 0) warn('PRICE_JUMP', key)
        }
      }
    }
    items.push({
      logicalKey: key,
      action: before === undefined ? 'added' : 'changed',
      before: before === undefined ? null : amountOf(priceChangeValueOf(before)),
      after: amountOf(value),
      changeRate,
    })
  }

  checkConditionDuplicates(input, block)
  if (
    counts.added + counts.changed + counts.removed === 0 &&
    !issues.some((issue) => issue.severity === 'blocking')
  )
    block('NO_CHANGES', null)
  return { rulesVersion: PRICE_VALIDATION_RULES_VERSION, issues, items, counts }
}

/** 근거와 가격 값을 도메인 가격 개정 규칙으로 확인한다. 값이 유효하면 true다. */
function checkValue(
  input: PriceValidationInput,
  change: PriceUpsert,
  block: (code: string, logicalKey: string | null, detail?: string) => void,
): boolean {
  const evidenceMissing = change.price.evidenceIds.length === 0
  if (evidenceMissing) block('EVIDENCE_MISSING', change.logicalKey)
  try {
    priceRevisionOf({
      ...change.price,
      evidenceIds: evidenceMissing ? ['evidence-check'] : change.price.evidenceIds,
      id: 'validation-check',
      scope: input.scope,
      logicalKey: change.logicalKey,
      contentHash: '0'.repeat(64),
    })
    return true
  } catch (error) {
    if (!(error instanceof DomainError) && !(error instanceof PlatformDomainError)) throw error
    block('PRICE_INVALID', change.logicalKey, error.message)
    return false
  }
}

/** 다음 버전에서 같은 가격 조건이 다른 논리 키로 두 번 이상 나타나면 계산 가격을 특정할 수 없다. */
function checkConditionDuplicates(
  input: PriceValidationInput,
  block: (code: string, logicalKey: string | null) => void,
): void {
  const unique = new Map<string, PriceChange>()
  for (const change of input.changes)
    if (!unique.has(change.logicalKey)) unique.set(change.logicalKey, change)
  const owners = new Map<string, string>()
  for (const item of applyPriceChanges(input.base, [...unique.values()])) {
    const identity = conditionIdentity(item.value)
    const owner = owners.get(identity)
    if (owner === undefined) owners.set(identity, item.logicalKey)
    else if (item.kind !== 'kept') block('CONDITION_DUPLICATE', item.logicalKey)
    else block('CONDITION_DUPLICATE', owner)
  }
}
