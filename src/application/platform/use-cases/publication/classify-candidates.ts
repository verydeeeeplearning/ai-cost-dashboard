import type { CandidateClassification } from '@/application/platform/ports/change-sets'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import {
  priceChangeValueOf,
  priceSnapshotOf,
  type PriceChange,
  type PriceChangeValue,
  type PriceValidation,
} from '@/domain/platform/publication/price-changes'
import {
  classifyPriceChange,
  DEFAULT_CHANGE_DETECTION_POLICY,
  escalateBulkAutomatic,
  type ChangeDetectionPolicy,
  type ChangeGrade,
} from '@/domain/policies/change-classification'
import { Decimal } from '@/domain/value-objects/decimal'
import type { ThroughputChangeItem } from '@/domain/platform/benchmarks/throughput-revision'

export interface ClassifyCandidatesInput {
  readonly throughputItems?: readonly ThroughputChangeItem[]
  readonly throughputBaseKeys?: readonly string[]
  readonly base: readonly PriceRevision[]
  readonly changes: readonly PriceChange[]
  readonly validation: PriceValidation
  readonly policy?: ChangeDetectionPolicy
}

function decimalOrNull(text: string): Decimal | null {
  try {
    return Decimal.parse(text)
  } catch {
    return null
  }
}

/** 같은 모델·과금 항목·단위·통화이면서 리전이나 판매 경로가 다른 기존 가격의 중앙값이다. 비교할 가격이 없으면 null이다. */
function peerMedianRate(
  logicalKey: string,
  value: PriceChangeValue,
  base: readonly PriceRevision[],
): string | null {
  const unit = decimalOrNull(value.unitQuantity)
  if (value.modelId === null || unit === null) return null
  const rates = base
    .filter(
      (peer) =>
        peer.logicalKey !== logicalKey &&
        peer.modelId === value.modelId &&
        peer.dimension === value.dimension &&
        peer.currency === value.currency &&
        decimalOrNull(peer.unitQuantity)?.equals(unit) === true &&
        (peer.region !== value.region || peer.channel !== value.channel),
    )
    .map((peer) => decimalOrNull(peer.rate))
    .filter((rate): rate is Decimal => rate !== null)
    .sort((left, right) => left.compare(right))
  if (rates.length === 0) return null
  const middle = Math.floor(rates.length / 2)
  return rates.length % 2 === 1
    ? rates[middle]!.toString()
    : rates[middle - 1]!.plus(rates[middle]!).dividedBy(Decimal.fromInteger(2)).toString()
}

/**
 * 검증한 변경 세트의 항목을 변경 등급으로 분류한다(2D 단계 5). 수동 보정(사유가 있는 변경)과 근거 누락·차단 문제가
 * 있는 항목은 원문 파서 결과로 보지 않으므로 A로 분류하지 않는다. 대량 변경 규칙은 기존 버전과 변경의 논리 키
 * 합집합을 전체 항목으로 계산한다.
 */
export function classifyCandidates(input: ClassifyCandidatesInput): CandidateClassification {
  const policy = input.policy ?? DEFAULT_CHANGE_DETECTION_POLICY
  const baseByKey = new Map(input.base.map((revision) => [revision.logicalKey, revision]))
  const changeByKey = new Map(input.changes.map((change) => [change.logicalKey, change]))
  const blockingKeys = new Set(
    input.validation.issues
      .filter((issue) => issue.severity === 'blocking' && issue.logicalKey !== null)
      .map((issue) => issue.logicalKey),
  )
  const unmappedKeys = new Set(
    input.validation.issues
      .filter((issue) => issue.code === 'MODEL_UNKNOWN')
      .map((issue) => issue.logicalKey),
  )
  const classified = input.validation.items.map((item) => {
    const before = baseByKey.get(item.logicalKey)
    const change = changeByKey.get(item.logicalKey)
    const next = change?.action === 'upsert' ? change.price : null
    const classification = classifyPriceChange(
      {
        previous: before === undefined ? null : priceSnapshotOf(priceChangeValueOf(before)),
        next: next === null ? null : priceSnapshotOf(next),
        evidenceOk:
          next !== null &&
          next.evidenceIds.length > 0 &&
          change?.action === 'upsert' &&
          change.reason === null &&
          !blockingKeys.has(item.logicalKey),
        modelMapped: !unmappedKeys.has(item.logicalKey),
        peerMedianRate: next === null ? null : peerMedianRate(item.logicalKey, next, input.base),
      },
      policy,
    )
    return Object.freeze({ logicalKey: item.logicalKey, ...classification })
  })
  for (const item of input.throughputItems ?? []) {
    const blocked = input.validation.issues.some(
      (issue) => issue.logicalKey === null || issue.logicalKey === item.logicalKey,
    )
    classified.push({
      logicalKey: item.logicalKey,
      kind:
        item.action === 'added'
          ? 'measurement_added'
          : item.action === 'unchanged'
            ? 'unchanged'
            : 'outlier',
      grade:
        item.action === 'unchanged' ? 'record' : item.action === 'added' && !blocked ? 'A' : 'C',
      overridable: item.action === 'added',
      stopCandidate: false,
    })
  }
  const totalCount = new Set([
    ...baseByKey.keys(),
    ...changeByKey.keys(),
    ...(input.throughputBaseKeys ?? []),
    ...(input.throughputItems ?? []).map((item) => item.logicalKey),
  ]).size
  const items = escalateBulkAutomatic(classified, totalCount, policy)
  const counts: Record<ChangeGrade, number> = { record: 0, A: 0, B: 0, C: 0, hold: 0 }
  for (const item of items) counts[item.grade] += 1
  const changed = items.filter((item) => item.grade !== 'record')
  return {
    policy,
    items,
    counts,
    automatic:
      !input.validation.issues.some((issue) => issue.severity === 'blocking') &&
      changed.length > 0 &&
      changed.every((item) => item.grade === 'A'),
  }
}
