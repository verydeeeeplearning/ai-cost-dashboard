import { Decimal } from '@/domain/value-objects/decimal'

/**
 * 변경 등급이다. A는 허용한 출처에서 자동 발행할 수 있고, B는 사람의 승인, C는 사유를 남긴 검토가 필요하다.
 * hold는 모델 대응이 없어 보류하고, record는 변경이 없어 기록만 한다.
 */
export type ChangeGrade = 'record' | 'A' | 'B' | 'C' | 'hold'
export type ChangeKind =
  | 'unchanged'
  | 'small_price'
  | 'measurement_added'
  | 'fx_new_day'
  | 'medium_price'
  | 'new_item'
  | 'jump'
  | 'unit_or_condition'
  | 'disappeared'
  | 'outlier'

export interface ChangeClassification {
  readonly kind: ChangeKind
  readonly grade: ChangeGrade
  /** false이면 검토자가 등급을 낮추거나 우회할 수 없다. */
  readonly overridable: boolean
  /** 사라짐이 연속 기준 횟수에 이르러, 판매 중단 후보로 검토해야 한다. */
  readonly stopCandidate: boolean
}

/** 변경 등급의 경계값이다. 비율은 10진 문자열로 보관한다. */
export interface ChangeDetectionPolicy {
  /** 이 비율 이하의 가격 변경은 소폭 변경이다. */
  readonly smallChangeMax: string
  /** 이 비율 이상의 가격 변경은 급변이다. */
  readonly jumpMin: string
  /** 한 실행에서 A 변경이 이 비율을 넘으면 모두 B로 올린다. */
  readonly autoShareMax: string
  /** 연속으로 사라진 횟수가 이 값에 이르면 판매 중단 후보다. */
  readonly disappearanceStreak: number
  /** 같은 출처의 다른 리전·채널 중앙값 대비 이 배수 이상 또는 역수 이하이면 이상치다. */
  readonly outlierFactor: string
  /** 이전 실행 대비 행 수가 이 비율 이상 줄면 구조 이상이다. */
  readonly rowDropMin: string
}

export const DEFAULT_CHANGE_DETECTION_POLICY: ChangeDetectionPolicy = Object.freeze({
  smallChangeMax: '0.05',
  jumpMin: '0.3',
  autoShareMax: '0.2',
  disappearanceStreak: 3,
  outlierFactor: '3',
  rowDropMin: '0.5',
})

/** 비교할 가격의 요약이다. unitKey는 과금 항목·단위 수량·통화·조건을 합친 문자열이다. */
export interface PriceSnapshot {
  readonly contentHash: string
  readonly rate: string
  readonly unitKey: string
}

export interface PriceChangeContext {
  readonly previous: PriceSnapshot | null
  readonly next: PriceSnapshot | null
  /** 근거 원문과 파서 버전이 정상이다. */
  readonly evidenceOk: boolean
  /** 모델 대응이 정확하다. */
  readonly modelMapped: boolean
  /** 같은 출처의 다른 리전·채널 가격의 중앙값이다. 비교할 값이 없으면 생략한다. */
  readonly peerMedianRate?: string | null
  /** 이번 실행을 포함해 연속으로 사라진 횟수다. */
  readonly missingStreak?: number
}

const result = (
  kind: ChangeKind,
  grade: ChangeGrade,
  options: { readonly overridable?: boolean; readonly stopCandidate?: boolean } = {},
): ChangeClassification =>
  Object.freeze({
    kind,
    grade,
    overridable: options.overridable ?? true,
    stopCandidate: options.stopCandidate ?? false,
  })

function isOutlier(rate: Decimal, peerMedian: string | null | undefined, factor: Decimal): boolean {
  if (peerMedian === null || peerMedian === undefined) return false
  const median = Decimal.parse(peerMedian)
  if (!median.isPositive()) return false
  return rate.compare(median.times(factor)) >= 0 || rate.times(factor).compare(median) <= 0
}

/** 가격 1개의 이전·새 값을 비교해 변경 종류와 등급을 정한다. 판정 순서는 도메인 규칙 표의 우선순위를 따른다. */
export function classifyPriceChange(
  context: PriceChangeContext,
  policy: ChangeDetectionPolicy = DEFAULT_CHANGE_DETECTION_POLICY,
): ChangeClassification {
  const { previous, next } = context
  if (next === null) {
    if (previous === null) return result('unchanged', 'record')
    return result('disappeared', 'C', {
      overridable: false,
      stopCandidate: (context.missingStreak ?? 1) >= policy.disappearanceStreak,
    })
  }
  const rate = Decimal.parse(next.rate)
  if (rate.isNegative()) return result('outlier', 'C')
  if (previous === null) return result('new_item', context.modelMapped ? 'B' : 'hold')
  if (previous.contentHash === next.contentHash) return result('unchanged', 'record')
  if (previous.unitKey !== next.unitKey)
    return result('unit_or_condition', 'C', { overridable: false })
  if (isOutlier(rate, context.peerMedianRate, Decimal.parse(policy.outlierFactor)))
    return result('outlier', 'C')
  const before = Decimal.parse(previous.rate)
  if (before.isZero() !== rate.isZero()) return result('jump', 'C')
  if (before.isZero()) return result('small_price', context.evidenceOk ? 'A' : 'B')
  const difference = rate.minus(before)
  const ratio = (difference.isNegative() ? Decimal.ZERO.minus(difference) : difference).dividedBy(
    before,
  )
  if (ratio.compare(Decimal.parse(policy.jumpMin)) >= 0) return result('jump', 'C')
  if (ratio.compare(Decimal.parse(policy.smallChangeMax)) > 0) return result('medium_price', 'B')
  return result('small_price', context.evidenceOk ? 'A' : 'B')
}

/** 새 측정일의 곡선 추가는 기존 곡선을 유지할 때만 A다. 기존 곡선이 바뀌면 검토가 필요하다. */
export function classifyMeasurementChange(input: {
  readonly existingCurvesKept: boolean
}): ChangeClassification {
  return input.existingCurvesKept ? result('measurement_added', 'A') : result('outlier', 'C')
}

/** 환율의 새 영업일 값은 같은 제공자와 기준일 규칙일 때만 A다. */
export function classifyFxChange(input: {
  readonly sameProvider: boolean
  readonly sameDateRule: boolean
}): ChangeClassification {
  return result('fx_new_day', input.sameProvider && input.sameDateRule ? 'A' : 'B')
}

export type StructureFailure = 'SCHEMA_INVALID' | 'EMPTY_RESPONSE' | 'ROW_DROP'
export type RunClassification =
  | { readonly status: 'ok'; readonly items: readonly ChangeClassification[] }
  | { readonly status: 'failed'; readonly kind: 'structure'; readonly reason: StructureFailure }

/**
 * 실행 전체를 판정한다. 구조 이상은 실행 실패이며 후보를 만들지 않고 현재 포인터를 유지한다. 정상 실행에서 A 변경이
 * 전체 항목의 기준 비율을 넘으면, 대량 자동 발행을 막기 위해 A를 모두 B로 올린다.
 */
export function classifyRun(
  input: {
    readonly schemaValid: boolean
    readonly previousRowCount: number
    readonly currentRowCount: number
    readonly items: readonly ChangeClassification[]
  },
  policy: ChangeDetectionPolicy = DEFAULT_CHANGE_DETECTION_POLICY,
): RunClassification {
  if (!input.schemaValid) return { status: 'failed', kind: 'structure', reason: 'SCHEMA_INVALID' }
  if (input.currentRowCount === 0)
    return { status: 'failed', kind: 'structure', reason: 'EMPTY_RESPONSE' }
  if (input.previousRowCount > 0) {
    const dropped = Decimal.fromInteger(input.previousRowCount - input.currentRowCount).dividedBy(
      Decimal.fromInteger(input.previousRowCount),
    )
    if (dropped.compare(Decimal.parse(policy.rowDropMin)) >= 0)
      return { status: 'failed', kind: 'structure', reason: 'ROW_DROP' }
  }
  return { status: 'ok', items: escalateBulkAutomatic(input.items, input.items.length, policy) }
}

/**
 * A 변경이 전체 항목 수(totalCount)의 기준 비율을 넘으면 A를 모두 B로 올린다. 전체 항목 수에는 바뀌지 않은 항목도
 * 포함하므로, 변경 세트는 기존 버전과 변경의 논리 키 합집합 크기를 전달한다.
 */
export function escalateBulkAutomatic<T extends ChangeClassification>(
  items: readonly T[],
  totalCount: number,
  policy: ChangeDetectionPolicy = DEFAULT_CHANGE_DETECTION_POLICY,
): T[] {
  const automatic = items.filter((item) => item.grade === 'A').length
  const share =
    totalCount <= 0
      ? Decimal.ZERO
      : Decimal.fromInteger(automatic).dividedBy(Decimal.fromInteger(totalCount))
  if (share.compare(Decimal.parse(policy.autoShareMax)) <= 0) return [...items]
  return items.map((item) => (item.grade === 'A' ? Object.freeze({ ...item, grade: 'B' }) : item))
}
