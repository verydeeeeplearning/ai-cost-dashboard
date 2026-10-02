import type { ActualConversionPolicy, UnmappedDimension } from '../ports/actuals'
import type {
  ActualCostScope,
  ActualPeriod,
  BudgetActualsResult,
} from '@/domain/platform/billing/budget-actuals'
import type { ActualCostKind } from '@/domain/platform/billing/actual-record'
import type { MappingDimensionType } from '@/domain/platform/billing/project-mapping'

/** 화면이 사용하는 실적 도메인 형식이다. 표현 계층은 도메인을 직접 가져오지 않고 이 DTO 형식을 사용한다. */
export type { ActualComponent, ActualCostKind } from '@/domain/platform/billing/actual-record'
export type { PeriodActuals as PeriodActualsDto } from '@/domain/platform/billing/budget-actuals'

export interface ProjectMappingDto {
  readonly id: string
  readonly provider: string
  readonly externalAccountId: string
  readonly dimensionType: MappingDimensionType
  readonly dimensionId: string
  readonly projectId: string
  readonly validFrom: string
  readonly validUntil: string | null
  readonly version: number
  readonly createdBy: string
  readonly createdAt: string
}

/** M9 응답이다. version은 다음 매핑 요청의 expectedMappingVersion이다. */
export interface BillingMappingListDto {
  readonly items: readonly ProjectMappingDto[]
  readonly unmapped: readonly UnmappedDimension[]
  readonly version: number
}

/** M10 응답이다. closedMappingId는 새 매핑의 시작일에 종료한 이전 매핑이다. */
export interface BillingMappingResultDto {
  readonly mapping: ProjectMappingDto
  readonly closedMappingId: string | null
  readonly version: number
}

export interface ActualPeriodMappingDto {
  readonly id: string
  readonly projectId: string
  readonly baselineId: string
  readonly periods: readonly ActualPeriod[]
  readonly costScope: ActualCostScope
  readonly conversionPolicy: ActualConversionPolicy
  readonly budgetCurrency: string
  readonly contentHash: string
  readonly createdBy: string
  readonly createdAt: string
}

export interface ActualPeriodMappingListDto {
  readonly items: readonly ActualPeriodMappingDto[]
}

/** M12 응답이다. 기간별 결과와 합계는 도메인 비교 결과를 그대로 사용한다. */
export interface ActualsSummaryDto extends BudgetActualsResult {
  /** 같은 읽기 스냅숏의 배치·매핑·기간·예산·환산 정책·결과를 확인하는 서버 지문이다. */
  readonly dataFingerprint: string
  readonly projectId: string
  readonly baselineId: string
  readonly periodMappingId: string
  readonly costKind: ActualCostKind
  readonly budgetCurrency: string
  readonly costScope: ActualCostScope
  readonly conversionPolicy: ActualConversionPolicy
  /** 비교 기준일(UTC)이다. 이 날짜부터의 자료는 아직 들어오지 않은 것으로 본다. */
  readonly asOf: string
}
