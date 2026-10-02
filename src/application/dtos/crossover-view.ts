import type {
  CalculationRecordDto,
  CostValueDto,
  EvidenceDto,
  MoneyDto,
} from '@/application/dtos/common'
import type { SearchResultDto } from '@/application/dtos/decision-summary'
import type { QualityTier } from '@/application/dtos/scenario-input'
import type { MeasuredThroughputDto, ThroughputDto } from '@/application/dtos/scenario-overview'

/** 전환 지점 화면의 조작 값이다. 값을 비우면 기준정보와 시나리오의 기본값을 사용한다. */
export interface CrossoverSettings {
  readonly workloadId?: string
  readonly apiOptionId?: string
  readonly selfHostOptionId?: string
  /** GPU당 월 처리량(토큰)이다. 지정하면 추정값으로 계산한다. */
  readonly tokensPerGpuPerMonth?: string
  /** 자체 운영의 월 운영 고정비다. 지정하지 않으면 기준정보의 운영 고정비를 사용한다. */
  readonly operatingCostPerMonth?: string
  /** 비교할 월 토큰 사용량이다. 지정하지 않으면 마지막 기간의 사용량이다. */
  readonly monthlyTokens?: string
}

export interface CrossoverSeriesDto {
  readonly optionId: string
  readonly kind: 'api' | 'gpu'
  readonly points: readonly { readonly monthlyTokens: string; readonly cost: CostValueDto }[]
}

/** 선택한 사용량에서 대안 하나의 월 비용이다. */
export interface CostAtUsageDto {
  readonly optionId: string
  readonly cost: CostValueDto
  /** GPU 대안이면 이 사용량에서 산정한 GPU 수다. */
  readonly provisionedGpus?: string
  /** 계산 순서대로 나열한 근거다. */
  readonly evidence: readonly EvidenceDto[]
}

/** 선택한 사용량의 월 비용 순위다. 순위와 금액 차이는 계산 엔진으로 구한다. */
export interface UsageRankingDto {
  /** 산정한 월 비용을 낮은 순으로 정렬했다. 금액이 같으면 순위도 같다. */
  readonly ranked: readonly {
    readonly optionId: string
    readonly rank: number
    readonly amount: MoneyDto
  }[]
  /** 미산정이거나 적용 불가인 대안이다. 순위에서 제외한다. */
  readonly excluded: readonly { readonly optionId: string; readonly cost: CostValueDto }[]
  /** 가장 낮은 월 비용과 두 번째로 낮은 월 비용의 차이다. 산정한 대안이 2개 미만이면 없다. */
  readonly gapToRunnerUp?: MoneyDto
}

export interface UsagePresetDto {
  readonly periodId: string
  readonly label: string
  readonly monthlyTokens: string
}

/** 사용량별 전환 지점 화면(시안 B)의 표시 데이터다. */
export interface CrossoverViewDto {
  readonly record: CalculationRecordDto
  readonly tier: QualityTier
  readonly selfHostOptionId: string
  /**
   * 전환 지점을 분석할 수 있는 자체 운영 대안이다. GPU 임대 대안(하드웨어 대안 포함)이고, 같은 등급의 API 대안이 있다.
   * 기준정보 대안 뒤에 하드웨어 대안을 둔다.
   */
  readonly selfHostCandidates: readonly string[]
  readonly apiOptionIds: readonly string[]
  /** 자체 운영 대안과 같은 등급의 API 대안의 조건을 모두 충족하는 업무다. 사용량은 이 업무들의 토큰 합이다. */
  readonly workloadIds: readonly string[]
  /**
   * 사용량에 포함한 업무 중 응답 속도 목표가 있는 업무다. 처리량 곡선이 있으면 이 업무의 사용량은 목표 응답 속도의
   * 처리량으로 GPU 수를 산정한다.
   */
  readonly responseTargets: readonly {
    readonly workloadId: string
    readonly interactivity: string
  }[]
  readonly usagePresets: readonly UsagePresetDto[]
  readonly monthlyTokens: string
  readonly inputShare: string
  readonly range: { readonly minMonthlyTokens: string; readonly maxMonthlyTokens: string }
  readonly throughput: ThroughputDto
  /**
   * 자체 운영 대안이 하드웨어 대안이면, 측정 곡선의 GPU당 월 처리량이다. 처리량 임계값은 측정 처리량과 비교하고, 처리량
   * 조작 값(tokensPerGpuPerMonth)은 하드웨어 대안에 적용하지 않는다. 처리량을 산정할 수 없으면, 없다.
   */
  readonly measured?: MeasuredThroughputDto
  readonly operatingCostPerMonth: CostValueDto
  readonly series: readonly CrossoverSeriesDto[]
  readonly costsAtUsage: readonly CostAtUsageDto[]
  readonly ranking: UsageRankingDto
  readonly crossovers: readonly {
    readonly apiOptionId: string
    readonly result: SearchResultDto<{
      readonly monthlyTokens: string
      readonly selfHostCost: MoneyDto
      readonly apiCost: MoneyDto
    }>
  }[]
  readonly threshold: {
    readonly apiOptionId: string
    readonly result: SearchResultDto<{
      readonly tokensPerGpuPerMonth: string
      readonly selfHostCost: MoneyDto
      readonly apiCost: MoneyDto
    }>
  }
}
