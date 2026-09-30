import {
  isThroughputKey,
  validateThroughputChanges,
  type ThroughputChange,
  type ThroughputChangeItem,
  type ThroughputRevision,
  type ThroughputUpsert,
} from '@/domain/platform/benchmarks/throughput-revision'
import {
  MAX_PRICE_CHANGES,
  PRICE_VALIDATION_RULES_VERSION,
  validatePriceChanges,
  type PriceChange,
  type PriceValidation,
  type PriceValidationInput,
  type ValidationIssue,
} from './price-changes'

/** 변경 세트의 변경이다. 가격 변경과 성능 곡선 변경을 한 개정에 함께 담는다(2C 5-5). */
export type CatalogChange = PriceChange | ThroughputUpsert

/** 가격 항목의 변경이다. 성능 논리 키의 제외는 포함하지 않는다. */
export function priceChangesOf(changes: readonly CatalogChange[]): PriceChange[] {
  return changes.filter(
    (change): change is PriceChange =>
      change.action !== 'upsert_throughput' && !isThroughputKey(change.logicalKey),
  )
}

/** 성능 곡선의 변경이다. 성능 논리 키의 제외를 포함한다. */
export function throughputChangesOf(changes: readonly CatalogChange[]): ThroughputChange[] {
  return changes.filter(
    (change): change is ThroughputChange =>
      change.action === 'upsert_throughput' || isThroughputKey(change.logicalKey),
  )
}

export interface CatalogValidation extends PriceValidation {
  /** 성능 곡선 변경의 요약이다. 성능 변경이 없으면 빈 목록이다. */
  readonly throughputItems: readonly ThroughputChangeItem[]
}

/**
 * 가격 변경과 성능 곡선 변경을 함께 검증한다. 각 규칙은 자기 종류의 변경만 검사하고, 변경 수 한도와 '변경 없음'은
 * 두 종류를 합쳐 판단한다. 따라서 성능 곡선만 바꾸는 변경 세트도 검증할 수 있다.
 */
export function validateCatalogChanges(
  input: Omit<PriceValidationInput, 'changes'> & {
    readonly changes: readonly CatalogChange[]
    readonly throughputBase: readonly ThroughputRevision[]
  },
): CatalogValidation {
  const priceChanges = priceChangesOf(input.changes)
  if (input.changes.length > MAX_PRICE_CHANGES)
    return {
      rulesVersion: PRICE_VALIDATION_RULES_VERSION,
      issues: [{ code: 'TOO_MANY_CHANGES', severity: 'blocking', logicalKey: null }],
      items: [],
      counts: { added: 0, changed: 0, removed: 0, unchanged: 0 },
      throughputItems: [],
    }
  const price = validatePriceChanges({ ...input, changes: priceChanges })
  const throughput = validateThroughputChanges({
    base: input.throughputBase,
    changes: throughputChangesOf(input.changes),
  })
  const issues: ValidationIssue[] = [
    ...price.issues.filter((issue) => issue.code !== 'NO_CHANGES'),
    ...throughput.issues,
  ]
  const counts = {
    added: price.counts.added + throughput.counts.added,
    changed: price.counts.changed + throughput.counts.changed,
    removed: price.counts.removed + throughput.counts.removed,
    unchanged: price.counts.unchanged + throughput.counts.unchanged,
  }
  if (
    counts.added + counts.changed + counts.removed === 0 &&
    !issues.some((issue) => issue.severity === 'blocking')
  )
    issues.push({ code: 'NO_CHANGES', severity: 'blocking', logicalKey: null })
  return {
    rulesVersion: price.rulesVersion,
    issues,
    items: price.items,
    counts,
    throughputItems: throughput.items,
  }
}
