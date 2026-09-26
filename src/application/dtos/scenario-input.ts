import type { RentalPricingCondition, ThroughputSource } from '@/domain/entities/deployment-option'
import type { DataRequirement, DemandProfileField } from '@/domain/entities/workload'
import type { QualityTier } from '@/domain/value-objects/quality-tier'

export type {
  DataRequirement,
  DemandProfileField,
  QualityTier,
  RentalPricingCondition,
  ThroughputSource,
}

// 화면이 선택지를 만들 때 사용하는 허용 값 목록이다. 화면은 Domain 계층을 직접 가져오지 않는다.
export { RENTAL_PRICING_CONDITIONS, THROUGHPUT_SOURCES } from '@/domain/entities/deployment-option'
export { DATA_REQUIREMENTS, DEMAND_PROFILE_FIELDS } from '@/domain/entities/workload'
export { QUALITY_TIERS } from '@/domain/value-objects/quality-tier'

export const SCENARIO_SCHEMA_VERSION = 3

/** 예산 입력 방식이다. total은 전체 기간의 누적 예산, periods는 기간별 예산이다. */
export const BUDGET_MODES = ['total', 'periods'] as const
export type BudgetMode = (typeof BUDGET_MODES)[number]

/** 10진 문자열 입력의 최대 길이다. 저장소와 공유 링크도 같은 길이까지만 받는다. */
export const MAX_DECIMAL_TEXT_LENGTH = 40

/** 처리량 곡선의 최대 측정점 수다. 저장소와 공유 링크도 같은 개수까지만 받는다. */
export const MAX_THROUGHPUT_CURVE_POINTS = 64

export interface ScenarioPeriodInput {
  readonly periodId: string
  /** 10진 문자열이다. */
  readonly employees: string
}

export interface ScenarioWorkloadInput {
  readonly workloadId: string
  /** 요구 품질 등급이다. null이면 품질 조건을 설정하지 않은 상태이며, 결론을 표시하지 않는다. */
  readonly requiredTier: QualityTier | null
  readonly dataRequirement: DataRequirement
  /**
   * 기간 ID별 참여율이다. 0 이상 1 이하의 10진 문자열이다. 사용자 수를 직원 수 × 참여율로 계산하는 업무에만
   * 입력한다.
   */
  readonly participationRates?: Readonly<Record<string, string>>
  /** 기간 ID별 사용자 수다. 0 이상의 10진 문자열이다. 업무별 사용자 수를 정한 업무에만 입력한다. */
  readonly users?: Readonly<Record<string, string>>
  /** 수요 가정을 바꾼 값이다. 지정하지 않은 항목은 기준정보 값을 사용한다. */
  readonly demand?: WorkloadDemandInput
  /** 응답 속도 목표다. 없으면 응답 속도 조건을 확인하지 않는다. */
  readonly responseTarget?: ResponseTargetInput
}

/** 응답 1건의 출력 토큰 수와 완료 시간(초)이다. 값은 10진 문자열이며, 빈 문자열은 입력하지 않은 값이다. */
export interface ResponseTargetInput {
  readonly outputTokens: string
  readonly completionSeconds: string
}

/** 업무 수요 가정을 바꾸는 값이다. 값은 10진 문자열이다. */
export type WorkloadDemandInput = Readonly<Partial<Record<DemandProfileField, string>>>

/**
 * 기준정보의 GPU 처리량 가정을 바꾸는 값이다. 측정값이면 출처와 측정일을 기록한다.
 * tokensPerGpuPerMonth는 응답 속도 목표가 없는 업무에 적용하고, 곡선은 응답 속도 목표가 있는 업무에 적용한다.
 */
export interface ThroughputInput {
  readonly tokensPerGpuPerMonth: string
  readonly source: ThroughputSource
  readonly sourceRef?: string
  readonly measuredAt?: string
  /** 응답 속도별 GPU당 월 처리량이다. 순서는 계산에 영향을 주지 않는다. */
  readonly curve?: readonly ThroughputCurvePointInput[]
}

/** 처리량 곡선의 측정점이다. 응답 속도는 사용자당 초당 토큰이고, 처리량은 가동률을 반영한 GPU당 월 토큰이다. */
export interface ThroughputCurvePointInput {
  readonly interactivity: string
  readonly tokensPerGpuPerMonth: string
}

/**
 * 비용 전망과 비교할 예산이다. 금액은 10진 문자열이며 통화는 기준정보 릴리스의 통화와 같아야 한다.
 * 기간별 예산은 기준정보의 모든 기간을 입력한다.
 */
export type BudgetInput =
  | { readonly mode: 'total'; readonly currency: string; readonly total: string }
  | {
      readonly mode: 'periods'
      readonly currency: string
      readonly periods: Readonly<Record<string, string>>
    }

/**
 * 사용자가 편집하는 시나리오 입력이다. JSON으로 저장하고 공유하므로 수치는 10진 문자열로 보관한다.
 * 기준정보 릴리스의 기본값으로 모든 항목을 채운 뒤 사용자가 바꾼다.
 */
export interface ScenarioInput {
  readonly schemaVersion: typeof SCENARIO_SCHEMA_VERSION
  readonly releaseId: string
  /** 업무 묶음(견적 방식) ID다. 기간과 업무는 이 묶음의 값을 사용한다. */
  readonly workloadSetId: string
  /**
   * 모든 GPU 임대 대안에 같게 적용하는 단가 조건이다. 좌석형 구독의 결제 방식도 정한다. 1년 예약과 3년 약정이면
   * 연 결제, 온디맨드와 1개월 예약이면 월 결제다.
   */
  readonly pricingCondition: RentalPricingCondition
  readonly periods: readonly ScenarioPeriodInput[]
  readonly workloads: readonly ScenarioWorkloadInput[]
  /** 업무 ID별로 선택한 배포 방식 ID다. */
  readonly selection: Readonly<Record<string, string>>
  /** 비교 기준으로 삼는 조합이다. */
  readonly baselineSelection: Readonly<Record<string, string>>
  readonly throughput?: ThroughputInput
  /** 예산이다. 없으면 예산 대비 차이를 계산하지 않는다. */
  readonly budget?: BudgetInput
  /**
   * 결과 금액의 표시 통화다. 기준정보 통화이거나 기준정보에 환율을 기록한 통화여야 한다. 없으면 기준정보 통화로
   * 표시한다. 금액은 기준정보 통화로 계산하고, 결과를 만들 때 표시 통화로 환산한다.
   */
  readonly displayCurrency?: string
  /** 사용자가 입력한 환율(기준정보 통화 1단위당 표시 통화 금액)이다. 없으면 기준정보 환율을 적용한다. */
  readonly exchangeRate?: string
}
