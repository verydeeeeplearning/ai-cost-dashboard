import type {
  CalculationRecordDto,
  CostValueDto,
  EvidenceDto,
  RatioDto,
} from '@/application/dtos/common'
import type { MixTotalsDto } from '@/application/dtos/mix-view'
import type { ExperimentKind, QualityTier } from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import type { EXPERIMENT_IMPACT_CODES } from '@/domain/shared/reason-codes'

/**
 * 실험의 계산 상태다. disabled는 끈 실험, needs_input은 입력하지 않은 값이 있는 실험, invalid는 입력 오류가 있는
 * 실험, ready는 계산할 수 있는 실험이다.
 */
export type ExperimentStatus = 'disabled' | 'needs_input' | 'invalid' | 'ready'

/**
 * 기간별 합계와 누적 금액이다. 조합 화면의 선택 조합 합계와 같은 형식이므로, 기간마다 선택한 대안의 금액과 계산 근거,
 * 누적 금액의 근거를 함께 가진다. 화면은 이 근거로 금액의 근거 보기를 만든다.
 */
export type ExperimentTotalsDto = MixTotalsDto

/** 실험을 적용하거나 적용하지 않은 업무다. */
export interface ExperimentWorkloadRefDto {
  /** 시나리오의 업무 ID다. */
  readonly workloadId: string
  /** 모델 구성 실험으로 나눠 하위 대안으로 처리하는 요청이면 true다. */
  readonly routed: boolean
}

export interface ExperimentSkipDto {
  readonly reason: string
  /** 하위 대안이 충족하지 않는 업무 조건이다. 모델 구성 실험에만 값이 있다. */
  readonly violations: readonly string[]
}

export interface SkippedExperimentWorkloadDto extends ExperimentWorkloadRefDto, ExperimentSkipDto {}

/** 실험이 비용 외에 영향을 주는 조건이다. 비율과 수치는 10진 문자열이다. */
export type ExperimentImpactDto =
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.qualityTierBelowRequired
      readonly workloadId: string
      readonly share: string
      readonly required: QualityTier
      readonly offered: QualityTier
    }
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.responseSpeedUnconfirmed
      readonly workloadId: string
    }
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.commitmentMonths
      readonly optionId: string
      readonly months: string
    }
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.utilizationIncreased
      readonly from: string
      readonly to: string
    }
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.headroomReduced
      readonly optionId: string
      readonly from: string
      readonly to: string
    }

/** 실험 하나의 적용 범위다. 업무 순서를 따른다. */
export interface ExperimentScopeDto {
  readonly kind: ExperimentKind
  readonly applied: readonly ExperimentWorkloadRefDto[]
  readonly skipped: readonly SkippedExperimentWorkloadDto[]
  readonly impacts: readonly ExperimentImpactDto[]
}

/** 실험을 적용한 복사본의 계산 결과다. */
export interface ExperimentOutcomeDto extends ExperimentTotalsDto {
  /** 실험 결과 − 기준 시나리오다. 음수이면 비용이 줄었다. */
  readonly difference: CostValueDto
  readonly changeRate: RatioDto
  /** 적용한 실험별 적용 범위다. 적용 순서를 따른다. */
  readonly scopes: readonly ExperimentScopeDto[]
}

/** 업무 하나에 실험을 적용할 수 있는지다. 실험 범위와 입력 값과 관계없이 판단한다. */
export interface ExperimentApplicabilityDto {
  readonly workloadId: string
  /** 원래 요청에 적용할 수 없는 사유다. */
  readonly skip?: ExperimentSkipDto
  /**
   * 원래 요청에는 적용할 수 없지만 모델 구성 실험으로 나눈 요청에는 적용할 수 있으면 true다. 화면은 이 업무를 고를 수
   * 있게 하고, 결합 결과에서 나눈 요청에만 적용한다.
   */
  readonly routedOnly?: true
}

export interface ExperimentResultDto {
  readonly kind: ExperimentKind
  readonly status: ExperimentStatus
  /** 입력해야 하는 값의 경로다. 예를 들어 'experiments.promptCaching.readShare'다. */
  readonly missing: readonly string[]
  readonly issues: readonly FieldIssue[]
  /** 업무별 적용 가능 여부다. 업무 순서를 따른다. */
  readonly applicability: readonly ExperimentApplicabilityDto[]
  /** 계산 결과다. 상태가 ready일 때만 있다. */
  readonly outcome?: ExperimentOutcomeDto
}

/** 계산할 수 있는 실험을 모두 한 복사본에 적용한 결과다. */
export interface CombinedExperimentDto extends ExperimentOutcomeDto {
  /** 함께 적용한 실험이다. 적용 순서를 따른다. */
  readonly kinds: readonly ExperimentKind[]
  /** 실험별 차이의 합이다. 결합 결과가 아니다. */
  readonly sumOfIndividual: CostValueDto
  /**
   * 실험 간 중복 효과 = 결합 차이 − 실험별 차이의 합이다. 양수이면 실험별 절감액을 더한 값이 결합 절감액보다 크다.
   */
  readonly overlap: CostValueDto
}

/**
 * 업무별 금액 근거의 배분 기준 값이다. 모델 구성 실험으로 요청을 모두 나눠 토큰이 없는 업무가 대안을 선택한 유일한
 * 업무이면, 토큰 비중으로 배분할 수 없으므로 대안 비용 전체를 그 업무의 금액으로 사용한다. 이때 배분 근거의 배분
 * 기준(ALLOCATION_BASIS)을 이 값으로 기록한다.
 */
export const SOLE_WORKLOAD_ALLOCATION = 'sole_workload'

/**
 * 대안 비용 전체를 업무 금액으로 사용한 배분 근거의 산식 ID다. 토큰 비중 배분의 산식으로 계산하면 0 ÷ 0이 되므로,
 * 배분 근거의 산식 ID를 이 값으로 바꿔 규칙을 산식 설명에서도 확인할 수 있게 한다.
 */
export const SOLE_WORKLOAD_ALLOCATION_FORMULA = 'shared.sole_workload_allocation'

/**
 * 좌석형 대안의 배분 근거에 기록하는 배분 기준 값이다. 사용자 수가 0명인 업무가 좌석형 대안을 선택한 유일한 업무이면,
 * 사용자 수 비중으로 배분할 수 없으므로 대안 비용 전체(예를 들어 반복 비용)를 그 업무의 금액으로 사용한다.
 */
export const SOLE_SEAT_WORKLOAD_ALLOCATION = 'sole_workload_without_users'

/**
 * 좌석형 대안에서 대안 비용 전체를 업무 금액으로 사용한 배분 근거의 산식 ID다. 사용자 수 비중 배분의 산식으로 계산하면
 * 0 ÷ 0이 되므로, 토큰 비중 배분의 규칙(SOLE_WORKLOAD_ALLOCATION_FORMULA)과 구분해 기록한다.
 */
export const SOLE_SEAT_WORKLOAD_ALLOCATION_FORMULA = 'shared.sole_workload_seat_allocation'

/**
 * 업무 하나가 한 기간에 대안 하나에서 사용한 금액과 계산 근거다. 근거는 업무별 직접 비용(API 토큰 비용), GPU 수, 공유
 * 비용의 요소별 금액, 공유 비용의 업무별 배분 순서다. 실험은 수요를 바꿀 수 있으므로 기준 시나리오의 수요 근거는 넣지
 * 않고, 토큰 수는 토큰 비용과 GPU 수의 근거에서 확인한다.
 */
export interface ExperimentWorkloadPeriodDto {
  readonly periodId: string
  readonly optionId: string
  /** 모델 구성 실험으로 나눠 하위 대안으로 처리한 요청의 금액이면 true다. */
  readonly routed: boolean
  readonly cost: CostValueDto
  readonly evidence: readonly EvidenceDto[]
}

export interface ExperimentWorkloadCostDto {
  readonly kind: ExperimentKind
  /** 이 업무에 배분된 누적 금액이다. 모델 구성 실험으로 나눈 요청의 금액을 포함한다. */
  readonly cumulative: CostValueDto
  /** 실험 결과 − 기준 시나리오다. */
  readonly difference: CostValueDto
  /** 누적 금액을 구성하는 기간별 금액과 근거다. 기간 순서를 따르고, 기간 안에서는 원래 요청, 나눈 요청 순서다. */
  readonly periods: readonly ExperimentWorkloadPeriodDto[]
}

/** 업무 하나의 기준 금액과 실험별 금액이다. */
export interface ExperimentWorkloadDto {
  readonly workloadId: string
  readonly base: CostValueDto
  /** 기준 금액을 구성하는 기간별 금액과 근거다. */
  readonly basePeriods: readonly ExperimentWorkloadPeriodDto[]
  /** 계산한 실험별 금액이다. 실험 순서를 따른다. */
  readonly experiments: readonly ExperimentWorkloadCostDto[]
  /** 결합 결과의 금액이다. 계산한 실험이 없으면 없다. */
  readonly combined?: Omit<ExperimentWorkloadCostDto, 'kind'>
}

/** GPU 운영 조건 실험의 기준값이다. 기준정보의 처리량 가정과 여유율이다. */
export interface GpuOperationsBaseDto {
  readonly utilization: { readonly value: string; readonly sourceRef?: string }
  readonly headroomFactor: { readonly value: string; readonly sourceRef?: string }
}

/**
 * 최적화 실험 화면의 데이터다. 기준 시나리오는 현재 선택 조합이며, 실험은 기준 시나리오의 복사본에 적용해 다시
 * 계산한다.
 */
export interface ExperimentsViewDto {
  readonly record: CalculationRecordDto
  readonly base: ExperimentTotalsDto
  /** 실험 6종의 상태와 결과다. 적용 순서를 따른다. */
  readonly experiments: readonly ExperimentResultDto[]
  /** 계산할 수 있는 실험이 하나 이상이면 모두 함께 적용한 결과다. */
  readonly combined?: CombinedExperimentDto
  /** 업무별 금액이다. 업무 순서를 따른다. */
  readonly workloads: readonly ExperimentWorkloadDto[]
  readonly gpuBase: GpuOperationsBaseDto
}
