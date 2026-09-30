import type {
  ChangeDimension,
  ComparisonIssue,
  StoredComparisonKind,
} from '@/domain/platform/comparisons/comparison'
import type { SaveResultDto } from './projects'

/**
 * 가격 갱신 복제의 비교 결과다. 원본 실행의 엔진이 현재 엔진과 다르면 원본 조건의 현재 엔진 실행(engineBaselineRunId)을
 * 만들고, 새 가격 실행은 그 실행과 비교한다. 따라서 baselineRunId는 engineBaselineRunId가 있으면 그 값이고, 없으면
 * sourceRunId다.
 */
export interface PriceRefreshComparisonDto {
  /** 비교 기준 실행과 새 가격 실행 사이의 변경 종류다. 바뀐 항목이 없으면 null이다. */
  readonly kind: StoredComparisonKind | null
  readonly dimensions: readonly ChangeDimension[]
  readonly sourceRunId: string | null
  readonly engineBaselineRunId: string | null
  readonly baselineRunId: string | null
  readonly targetRunId: string
  /** 비교 차단 사유와 가격 외 변경(NON_PRICE_CHANGE)이다. 비어 있으면 가격 효과만 비교할 수 있다. */
  readonly issues: readonly ComparisonIssue[]
}

export type PriceRefreshResultDto = SaveResultDto & {
  readonly comparison: PriceRefreshComparisonDto
}
