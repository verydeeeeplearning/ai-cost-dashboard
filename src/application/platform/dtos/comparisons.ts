import type { RatioDto } from '@/application/dtos/common'
import type { ResultCostDto } from '@/application/dtos/result-document'
import type {
  ChangeDimension,
  ComparisonIssue,
  StoredComparisonKind,
  WorkloadComparisonStatus,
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
  readonly baselineRunId: string
  readonly targetRunId: string
  /** 비교 차단 사유와 가격 외 변경(NON_PRICE_CHANGE)이다. 비어 있으면 가격 효과만 비교할 수 있다. */
  readonly issues: readonly ComparisonIssue[]
}

export type PriceRefreshResultDto = SaveResultDto & {
  readonly comparison: PriceRefreshComparisonDto
}

/** 기준 실행과 비교한 금액 차이다. 금액은 계산 통화이며, 기준 금액이 0이면 증감률은 적용 불가다. */
export interface ComparisonAmountDto {
  readonly baseline: ResultCostDto
  readonly target: ResultCostDto
  readonly difference: ResultCostDto
  readonly changeRate: RatioDto
}

export interface ComparisonTargetDto {
  readonly runId: string
  readonly dimensions: readonly ChangeDimension[]
  readonly periods: readonly (ComparisonAmountDto & {
    readonly periodId: string
    readonly label: string
  })[]
  readonly cumulative: ComparisonAmountDto
  readonly workloads: readonly {
    readonly workloadId: string
    readonly baselineOptionId: string | null
    readonly targetOptionId: string | null
    readonly status: WorkloadComparisonStatus
    readonly difference: ResultCostDto | null
  }[]
}

/** 저장한 비교 결과다. 저장 뒤에는 바뀌지 않으며, resultHash는 이 문서의 정규 JSON 해시다. */
export interface ComparisonResultDto {
  readonly currency: string
  readonly targets: readonly ComparisonTargetDto[]
}

/** 실행별 참조 fingerprint다. 가격·비가격·엔진 참조를 저장 시점의 값으로 고정한다. */
export interface ComparisonFingerprintDto {
  readonly basisVersion?: 2
  readonly selectionHash?: string | null
  readonly priceHash?: string | null
  readonly runId: string
  readonly calculationKey: string | null
  readonly engineVersion: string
  readonly catalogReleaseId: string
  readonly publicReleaseId: string
  readonly contractReleaseId: string | null
  readonly assumptionHash: string | null
  readonly demandHash: string | null
  readonly resultHash: string | null
}

export interface ComparisonRunDto {
  readonly runId: string
  readonly position: number
  readonly isBaseline: boolean
  readonly scenarioId: string
  readonly scenarioName: string
  readonly revisionId: string
  readonly revisionNumber: number
}

export interface ComparisonSummaryDto {
  readonly id: string
  readonly projectId: string
  readonly kind: StoredComparisonKind
  readonly title: string | null
  readonly baselineRunId: string
  readonly runCount: number
  readonly createdAt: string
}

export interface ComparisonDetailDto extends Omit<ComparisonSummaryDto, 'runCount'> {
  readonly runs: readonly ComparisonRunDto[]
  readonly referenceFingerprints: readonly ComparisonFingerprintDto[]
  readonly result: ComparisonResultDto
  readonly resultHash: string
}

/** 개정본별 가격 변경 알림이다. 선택 조합·기준안 대안의 가격과 중단, 가격 외 변경을 구분한다. */
export interface PriceUpdateItemDto {
  readonly scenarioId: string
  readonly scenarioName: string
  readonly revisionId: string
  readonly revisionNumber: number
  readonly releaseId: string
  readonly changedOptionIds: readonly string[]
  readonly discontinuedOptionIds: readonly string[]
  readonly otherChanges: readonly 'exchange_rate'[]
  /** 중단한 대안이 없어 같은 입력으로 가격 갱신 복제를 만들 수 있는지 여부다. */
  readonly canRefresh: boolean
}

export interface PriceUpdatesDto {
  readonly currentReleaseId: string
  readonly items: readonly PriceUpdateItemDto[]
}
