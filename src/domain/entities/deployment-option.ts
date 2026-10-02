import { InvalidInputError } from '@/domain/errors/domain-error'
import { resolveGpuAcquisition } from '@/domain/platform/catalog/resolve-gpu-price'
import {
  priceSelectionOf,
  resolvePrice,
  validatePriceSelectionOwner,
  type PriceSelection,
  type PriceResolution,
} from '@/domain/platform/catalog/resolve-price'
import {
  requireAtLeast,
  requireBetween,
  requireIdentifier,
  requireNonNegative,
  requireOneOf,
  requirePositive,
  requirePositiveInteger,
  requireText,
} from '@/domain/shared/input-guards'
import {
  buildCostBoundary,
  type CostBoundary,
  type CostComponent,
} from '@/domain/value-objects/cost-boundary'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  GPU_PRICE_SOURCES,
  type GpuPurchase,
  type GpuRental,
} from '@/domain/value-objects/gpu-acquisition'
import { normalizeHardwareKey } from '@/domain/value-objects/gpu-hardware'
export type {
  GpuBillingUnit,
  GpuPriceSource,
  GpuRental,
  GpuPurchase,
} from '@/domain/value-objects/gpu-acquisition'
import { isCurrencyCode } from '@/domain/value-objects/money'
import type { PricingCondition } from '@/domain/value-objects/pricing-condition'
import { parseQualityTier, type QualityTier } from '@/domain/value-objects/quality-tier'
import {
  createThroughputCurve,
  maxInteractivityOf,
  validateThroughputCurve,
  type ThroughputCurve,
} from '@/domain/value-objects/throughput-curve'

/** provider_managed는 공급업체 환경에서 처리하고, self_managed는 자체 관리 GPU 환경에서 처리한다. */
export const DATA_ENVIRONMENTS = Object.freeze(['provider_managed', 'self_managed'] as const)
export type DataEnvironment = (typeof DATA_ENVIRONMENTS)[number]

export const API_CHANNELS = Object.freeze(['closed', 'open'] as const)
export type ApiChannel = (typeof API_CHANNELS)[number]

export const GPU_HOSTINGS = Object.freeze(['hyperscaler', 'neocloud', 'on_premise'] as const)
export type GpuHosting = (typeof GPU_HOSTINGS)[number]

/** compute를 제외한 반복 비용 요소다. compute는 토큰 비용 또는 GPU 비용으로 산정한다. */
export const RECURRING_COMPONENTS = Object.freeze([
  'personnel',
  'software',
  'facility',
  'maintenance',
] as const)
export type RecurringComponent = (typeof RECURRING_COMPONENTS)[number]

export const RECURRING_COST_BASES = Object.freeze([
  'per_month',
  'per_year',
  'per_gpu_month',
] as const)
export type RecurringCostBasis = (typeof RECURRING_COST_BASES)[number]

export interface RecurringCost {
  readonly component: RecurringComponent
  readonly basis: RecurringCostBasis
  readonly amount: Decimal
  readonly sourceRef?: string
}

/** 프롬프트 캐시의 백만 토큰당 읽기 단가와 쓰기 단가다. 두 단가를 모두 확인한 경우에만 기록한다. */
export interface PromptCachePricing {
  readonly readPerMillion: Decimal
  readonly writePerMillion: Decimal
  readonly sourceRef?: string
}

/** 배치 가격은 기존 공통 할인율 또는 확인한 입력·출력·캐시 항목별 단가다. */
export type BatchPricing =
  | { readonly kind?: 'discount'; readonly discountRate: Decimal; readonly sourceRef?: string }
  | {
      readonly kind: 'prices'
      readonly discountRate?: never
      readonly inputPerMillion?: Decimal
      readonly outputPerMillion?: Decimal
      readonly cache?: PromptCachePricing
      readonly sourceRef?: string
    }

/** 백만 토큰당 단가다. 확인하지 못한 단가는 비워 둔다. */
export interface TokenPricing {
  readonly inputPerMillion?: Decimal
  readonly outputPerMillion?: Decimal
  readonly sourceRef?: string
  /** 프롬프트 캐시 단가다. 없으면 캐시 비용을 산정할 수 없다. */
  readonly cache?: PromptCachePricing
  /** 배치 처리 할인이다. 없으면 배치 처리 비용을 산정할 수 없다. */
  readonly batch?: BatchPricing
}

export const THROUGHPUT_SOURCES = Object.freeze(['estimated', 'measured'] as const)
export type ThroughputSource = (typeof THROUGHPUT_SOURCES)[number]

/**
 * 처리량을 다른 가동률로 환산한 과정이다. 환산한 처리량 = 환산 전 처리량 × 목표 가동률 ÷ 기준 가동률이다. 환산한
 * 처리량은 원본 값이 아니므로, 원본 위치는 환산 전 처리량과 두 가동률에 기록한다.
 */
export interface ThroughputScaling {
  readonly baseTokensPerGpuPerMonth: Decimal
  readonly baseSourceRef?: string
  /** 환산 전 처리량 곡선이다. 응답 속도 목표가 있는 업무의 환산 전 처리량을 근거에 기록할 때 사용한다. */
  readonly baseCurve?: ThroughputCurve
  readonly baseUtilization: Decimal
  readonly baseUtilizationSourceRef?: string
  readonly targetUtilization: Decimal
  readonly targetSourceRef?: string
}

export interface GpuThroughput {
  /**
   * 가동률을 반영한 GPU당 월 처리 토큰 수다. 응답 속도 목표가 없는 업무에 사용한다.
   * 계산에서 가동률을 다시 차감하지 않는다.
   */
  readonly tokensPerGpuPerMonth: Decimal
  readonly source: ThroughputSource
  readonly sourceRef?: string
  /**
   * 응답 속도별 GPU당 월 처리 토큰 수의 곡선이다. 가동률을 반영한 값이다.
   * 응답 속도 목표가 있는 업무는 목표 응답 속도의 처리량을 사용한다.
   */
  readonly curve?: ThroughputCurve
  /** 처리량을 다른 가동률로 환산했으면 환산 과정이다. GPU 수의 근거에 기록한다. */
  readonly scaling?: ThroughputScaling
}

/**
 * 업무 1개에 적용하는 공개 벤치마크의 측정 곡선이다. 곡선은 응답 속도별 GPU 1개의 초당 토큰이며, 가동률을 반영하지
 * 않은 측정값이다. operatingPoint는 응답 속도 목표가 없는 업무의 운영점(사용자당 초당 토큰)이다. approximated는 업무
 * 길이와 측정 길이가 달라 가장 가까운 측정 길이의 곡선을 사용했다는 뜻이다(D2).
 */
export interface WorkloadCurve {
  readonly curve: ThroughputCurve
  readonly operatingPoint: Decimal
  readonly approximated: boolean
  readonly sourceRef?: string
}

/**
 * 하드웨어 대안의 업무별 측정 처리량이다. 업무의 GPU당 월 처리량 = 버림(운영점의 초당 토큰 × 3,600초 × 월 730시간 ×
 * 가동률)이며, 하드웨어 비교 화면과 같은 산식이다. 곡선이 없는 업무는 처리량 근거가 없다.
 */
export interface MeasuredCapacity {
  /** 업무 ID별 측정 곡선이다. */
  readonly workloads: Readonly<Record<string, WorkloadCurve>>
  /** 월 평균 가동률이다. 0보다 크고 1 이하다. */
  readonly utilization: Decimal
  readonly utilizationSourceRef?: string
}

export interface GpuCapacity {
  /** 수요 대비 여유 용량 배수다. 1 이상이어야 한다. */
  readonly headroomFactor: Decimal
  /** 여유율의 원본 위치다. GPU 수의 근거에 기록한다. */
  readonly headroomFactorSourceRef?: string
  /** 한 번에 임대하거나 구매하는 GPU 수다. 예를 들어 8-GPU 인스턴스는 8이다. */
  readonly gpusPerUnit: Decimal
  /** 단위당 GPU 수의 원본 위치다. GPU 수의 근거에 기록한다. */
  readonly gpusPerUnitSourceRef?: string
  /** 처리량 근거가 없으면 비워 두고, GPU 수를 미산정으로 처리한다. */
  readonly throughput?: GpuThroughput
  /**
   * 하드웨어 비교에서 추가한 대안의 업무별 측정 곡선이다. 있으면, 업무마다 자기 곡선의 처리량으로 GPU 수를 산정하므로,
   * 공통 처리량(throughput)과 함께 지정할 수 없다.
   */
  readonly measured?: MeasuredCapacity
}

export const RENTAL_PRICING_CONDITIONS = Object.freeze([
  'on_demand',
  'reserved_1_month',
  'reserved_1_year',
  'reserved_3_year',
] as const satisfies readonly PricingCondition[])
export type RentalPricingCondition = (typeof RENTAL_PRICING_CONDITIONS)[number]

export const GPU_BILLING_UNITS = Object.freeze(['gpu_hour', 'gpu_month'] as const)

/** 임대 단가 조건별 최소 약정 기간(개월)이다. 온디맨드는 약정이 없다. */
const COMMITMENT_MONTHS: Readonly<Record<RentalPricingCondition, number>> = Object.freeze({
  on_demand: 0,
  reserved_1_month: 1,
  reserved_1_year: 12,
  reserved_3_year: 36,
})

/** 임대 단가 조건이 요구하는 최소 약정 기간(개월)이다. */
export function commitmentMonthsOf(condition: RentalPricingCondition): Decimal {
  return Decimal.fromInteger(COMMITMENT_MONTHS[condition])
}

/** 좌석형 구독의 결제 방식이다. monthly는 월 결제, annual은 연 결제다. */
export const SEAT_BILLINGS = Object.freeze(['monthly', 'annual'] as const)
export type SeatBilling = (typeof SEAT_BILLINGS)[number]

/** 결제 방식별 약정 기간(개월)이다. 연 결제는 12개월을 약정하고, 월 결제는 약정이 없다. */
const SEAT_COMMITMENT_MONTHS: Readonly<Record<SeatBilling, number>> = Object.freeze({
  monthly: 0,
  annual: 12,
})

/** 연 결제 단가를 적용하는 최소 약정 기간(개월)이다. */
const ANNUAL_BILLING_MIN_MONTHS = 12

/** 좌석형 구독에 적용하는 결제 방식이다. 단가 조건이 1년 이상 약정이면 연 결제, 그 밖에는 월 결제다. */
export function seatBillingOf(condition: RentalPricingCondition): SeatBilling {
  return COMMITMENT_MONTHS[condition] >= ANNUAL_BILLING_MIN_MONTHS ? 'annual' : 'monthly'
}

/** 운영 준비 조건의 항목이다. 필요 인력(FTE), 도입 기간(주), 약정 기간(개월)이다. */
export const READINESS_FIELDS = Object.freeze([
  'staffFte',
  'leadTimeWeeks',
  'commitmentMonths',
] as const)
export type ReadinessField = (typeof READINESS_FIELDS)[number]

/** 운영 준비 조건 값 하나와 원본 위치다. */
export interface ReadinessValue {
  readonly value: Decimal
  readonly sourceRef?: string
}

/** 도입과 운영에 필요한 조건이다. 확인하지 못한 항목은 비워 두고 미확인으로 표시한다. */
export type OperationalReadiness = Readonly<Partial<Record<ReadinessField, ReadinessValue>>>

/** 운영 준비 조건 항목의 상태다. 값이 없으면 미확인(unknown)이다. */
export type ReadinessStatus =
  | { readonly status: 'known'; readonly value: Decimal; readonly sourceRef?: string }
  | { readonly status: 'unknown' }
interface DeploymentOptionBase {
  readonly id: string
  readonly name: string
  readonly qualityTier: QualityTier
  readonly dataEnvironment: DataEnvironment
  readonly currency: string
  readonly recurringCosts: readonly RecurringCost[]
  /** 다른 단가에 이미 포함되어 별도로 산정하지 않는 비용 요소다. */
  readonly bundledComponents: readonly CostComponent[]
  /** 운영 준비 조건이다. 없으면 모든 항목이 미확인이다. */
  readonly readiness?: OperationalReadiness
}

/** API 대안이 제공하는 응답 속도(사용자당 초당 토큰)와 원본 위치다. */
export interface ResponseSpeed {
  readonly interactivity: Decimal
  readonly sourceRef?: string
}

export interface ApiDeploymentOption extends DeploymentOptionBase {
  readonly kind: 'api'
  /** 구체 API 대안의 고정 모델과 가격 원본 소유자다. 구형 대안에는 없다. */
  readonly modelId?: string
  readonly sourceOptionId?: string
  /** 조건별 개정이 있으면 기존 정적 단가 대신 그 개정만 계산에 사용한다. */
  readonly priceSelection?: PriceSelection
  readonly channel: ApiChannel
  readonly pricing: TokenPricing
  /** 응답 속도다. 확인하지 못했으면 비워 두고, 응답 속도 목표가 있는 업무에서 확인 필요로 표시한다. */
  readonly responseSpeed?: ResponseSpeed
}

export interface GpuDeploymentOption extends DeploymentOptionBase {
  readonly kind: 'gpu'
  readonly priceSelection?: PriceSelection
  /**
   * GPU 하드웨어의 기본 키다(예를 들어 h100, b200, mi355x). 하드웨어 비교에서 추가한 대안에만 있고, 기준정보의
   * 기존 대안은 값이 없어도, 같은 방식으로 계산한다.
   */
  readonly hardwareId?: string
  readonly hosting: GpuHosting
  readonly capacity: GpuCapacity
  readonly acquisition: GpuRental | GpuPurchase
}

/** 좌석형 구독 조건이다. 단가는 결제 방식의 좌석당 월 단가다. */
export interface SeatSubscription {
  readonly billing: SeatBilling
  /** 좌석당 월 단가다. 확인하지 못했으면 비워 두고, 좌석 비용을 미산정으로 처리한다. */
  readonly pricePerSeatPerMonth?: Decimal
  /** 최소 좌석 수다. 없으면 최소 좌석 수를 적용하지 않는다. */
  readonly minimumSeats?: Decimal
  readonly sourceRef?: string
  readonly priceResolution?: PriceResolution
}

/**
 * 좌석형 구독 대안이다. 사용자 수에 따라 비용이 정해지며, 요금제의 사용량 한도를 넘는 사용량은 비용에 포함하지
 * 않는다.
 */
export interface SeatDeploymentOption extends DeploymentOptionBase {
  readonly kind: 'seat'
  readonly priceSelection?: PriceSelection
  readonly subscription: SeatSubscription
}

export type DeploymentOption = ApiDeploymentOption | GpuDeploymentOption | SeatDeploymentOption
export type ApiOptionProps = Omit<ApiDeploymentOption, 'kind'>
export type GpuOptionProps = Omit<GpuDeploymentOption, 'kind'>
export type SeatOptionProps = Omit<SeatDeploymentOption, 'kind'>

export function createApiOption(props: ApiOptionProps): ApiDeploymentOption {
  const base = validateBase(props, { allowsGpuBasis: false })
  requireOneOf(props.channel, API_CHANNELS, 'channel')
  validateTokenPricing(props.pricing)
  if (props.sourceOptionId !== undefined || props.modelId !== undefined) {
    requireIdentifier(props.sourceOptionId ?? '', 'sourceOptionId')
    requireIdentifier(props.modelId ?? '', 'modelId')
  }
  if (props.priceSelection !== undefined)
    validatePriceSelectionOwner(
      props.priceSelection,
      props.sourceOptionId ?? props.id,
      props.modelId,
    )
  if (props.priceSelection !== undefined && props.currency !== 'USD')
    throw new InvalidInputError('currency', '가격 개정의 계산 통화는 USD여야 한다.')
  const { responseSpeed } = props
  if (responseSpeed !== undefined) {
    requirePositive(responseSpeed.interactivity, 'responseSpeed')
  }
  const { cache, batch } = props.pricing
  const option: ApiDeploymentOption = {
    ...props,
    ...base,
    kind: 'api',
    ...(props.priceSelection === undefined
      ? {}
      : { priceSelection: priceSelectionOf(props.priceSelection) }),
    pricing: Object.freeze({
      ...props.pricing,
      ...(cache === undefined ? {} : { cache: Object.freeze({ ...cache }) }),
      ...(batch === undefined
        ? {}
        : {
            batch: Object.freeze({
              ...batch,
              ...(batch.kind !== 'prices' || batch.cache === undefined
                ? {}
                : { cache: Object.freeze({ ...batch.cache }) }),
            }),
          }),
    }),
    ...(responseSpeed === undefined ? {} : { responseSpeed: Object.freeze({ ...responseSpeed }) }),
  }
  return Object.freeze(option)
}

export function createGpuOption(props: GpuOptionProps): GpuDeploymentOption {
  const base = validateBase(props, { allowsGpuBasis: true })
  requireOneOf(props.hosting, GPU_HOSTINGS, 'hosting')
  validateGpuCapacity(props.capacity)
  validateAcquisition(props.acquisition)
  let acquisition = props.acquisition
  const priceSelection =
    props.priceSelection === undefined ? undefined : priceSelectionOf(props.priceSelection)
  if (priceSelection !== undefined) {
    validatePriceSelectionOwner(priceSelection, props.id)
    if (props.currency !== 'USD')
      throw new InvalidInputError('currency', '가격 개정의 계산 통화는 USD여야 한다.')
    acquisition = resolveGpuAcquisition(
      acquisition,
      props.capacity.gpusPerUnit,
      priceSelection,
      acquisition.kind === 'purchase'
        ? Decimal.ZERO
        : (acquisition.commitmentMonths ?? commitmentMonthsOf(acquisition.pricingCondition)),
    )
    validateAcquisition(acquisition)
  }
  if (props.acquisition.kind === 'rental' && props.readiness?.commitmentMonths !== undefined) {
    throw new InvalidInputError(
      'readiness.commitmentMonths',
      '임대 대안의 약정 기간은 단가 조건으로 정한다.',
    )
  }
  const { throughput, measured } = props.capacity
  const option: GpuDeploymentOption = {
    ...props,
    ...base,
    kind: 'gpu',
    ...(props.hardwareId === undefined
      ? {}
      : { hardwareId: normalizeHardwareKey(props.hardwareId) }),
    ...(priceSelection === undefined ? {} : { priceSelection }),
    capacity: Object.freeze({
      ...props.capacity,
      ...(throughput === undefined ? {} : { throughput: freezeThroughput(throughput) }),
      ...(measured === undefined ? {} : { measured: freezeMeasured(measured) }),
    }),
    acquisition: Object.freeze({ ...acquisition }),
  }
  return Object.freeze(option)
}

export function createSeatOption(props: SeatOptionProps): SeatDeploymentOption {
  const base = validateBase(props, { allowsGpuBasis: false })
  validateSeatSubscription(props.subscription)
  const selection =
    props.priceSelection === undefined ? undefined : priceSelectionOf(props.priceSelection)
  let subscription = props.subscription
  if (selection !== undefined) {
    validatePriceSelectionOwner(selection, props.id)
    if (props.currency !== 'USD')
      throw new InvalidInputError('currency', '가격 개정의 계산 통화는 USD여야 한다.')
    let resolution = resolvePrice(
      {
        ...selection.query,
        dimension: 'seat_month',
        billingPeriod: subscription.billing === 'annual' ? 'year' : 'month',
        commitmentMonths: subscription.billing === 'annual' ? 12 : 1,
      },
      selection.revisions,
    )
    if (
      resolution.status === 'resolved' &&
      (resolution.price.conditions.upfrontAmount !== undefined ||
        (subscription.billing === 'annual' &&
          resolution.price.conditions.billingPeriod !== 'year' &&
          resolution.price.conditions.commitmentMonths !== 12))
    ) {
      resolution = Object.freeze({
        status: 'incomplete',
        code: 'PRICE_CONDITION_UNSUPPORTED',
        candidateIds: Object.freeze([resolution.price.id]),
      })
    }
    const minimumSeats =
      resolution.status === 'resolved' && resolution.price.conditions.minimumSeats !== undefined
        ? Decimal.fromInteger(resolution.price.conditions.minimumSeats)
        : subscription.minimumSeats
    subscription = {
      billing: subscription.billing,
      priceResolution: resolution,
      ...(minimumSeats === undefined ? {} : { minimumSeats }),
      ...(resolution.status === 'resolved'
        ? { pricePerSeatPerMonth: resolution.rateUsd, sourceRef: resolution.price.id }
        : {}),
    }
    validateSeatSubscription(subscription)
  }
  if (props.readiness?.commitmentMonths !== undefined) {
    throw new InvalidInputError(
      'readiness.commitmentMonths',
      '좌석형 대안의 약정 기간은 결제 방식으로 정한다.',
    )
  }
  const option: SeatDeploymentOption = {
    ...props,
    ...base,
    kind: 'seat',
    ...(selection === undefined ? {} : { priceSelection: selection }),
    subscription: Object.freeze({ ...subscription }),
  }
  return Object.freeze(option)
}

function validateSeatSubscription(subscription: SeatSubscription): void {
  requireOneOf(subscription.billing, SEAT_BILLINGS, 'billing')
  if (subscription.pricePerSeatPerMonth !== undefined) {
    requireNonNegative(subscription.pricePerSeatPerMonth, 'pricePerSeat')
  }
  if (subscription.minimumSeats !== undefined) {
    requirePositiveInteger(subscription.minimumSeats, 'minimumSeats')
  }
}

function freezeThroughput(throughput: GpuThroughput): GpuThroughput {
  const { curve, scaling } = throughput
  return Object.freeze({
    ...throughput,
    ...(curve === undefined ? {} : { curve: createThroughputCurve(curve.points) }),
    ...(scaling === undefined ? {} : { scaling: freezeScaling(scaling) }),
  })
}

function freezeMeasured(measured: MeasuredCapacity): MeasuredCapacity {
  return Object.freeze({
    ...measured,
    workloads: Object.freeze(
      Object.fromEntries(
        Object.entries(measured.workloads).map(([workloadId, item]) => [
          workloadId,
          Object.freeze({ ...item, curve: createThroughputCurve(item.curve.points) }),
        ]),
      ),
    ),
  })
}

function freezeScaling(scaling: ThroughputScaling): ThroughputScaling {
  const { baseCurve } = scaling
  return Object.freeze({
    ...scaling,
    ...(baseCurve === undefined ? {} : { baseCurve: createThroughputCurve(baseCurve.points) }),
  })
}

/**
 * 대안이 업무에 제공할 수 있는 최대 응답 속도(사용자당 초당 토큰)다. API 대안은 기준정보의 응답 속도이고,
 * GPU 대안은 처리량 곡선에서 가장 빠른 측정점의 응답 속도다. 업무별 측정 곡선이 있는 하드웨어 대안은 해당 업무 곡선의
 * 가장 빠른 측정점이며, 업무를 지정하지 않았거나 업무 곡선이 없으면, 값이 없다. 좌석형 대안과 근거가 없는 대안도 값이
 * 없다.
 */
export function maxResponseSpeedOf(
  option: DeploymentOption,
  workloadId?: string,
): Decimal | undefined {
  switch (option.kind) {
    case 'api':
      return option.responseSpeed?.interactivity
    case 'gpu': {
      const { measured, throughput } = option.capacity
      const curve =
        measured === undefined
          ? throughput?.curve
          : workloadId === undefined
            ? undefined
            : workloadCurveOf(measured, workloadId)?.curve
      return curve === undefined ? undefined : maxInteractivityOf(curve)
    }
    case 'seat':
      return undefined
  }
}

/** 업무의 측정 곡선이다. 업무 ID가 'constructor' 같은 이름이어도, 프로토타입 속성을 곡선으로 읽지 않는다. */
export function workloadCurveOf(
  measured: MeasuredCapacity,
  workloadId: string,
): WorkloadCurve | undefined {
  return Object.hasOwn(measured.workloads, workloadId) ? measured.workloads[workloadId] : undefined
}

/**
 * 하드웨어 비교에서 추가한 대안이다. 가격은 입력한 단가 조건 1개의 가격이고, 처리량은 업무별 측정 곡선이다. 기준정보의
 * GPU 대안은 하드웨어 키가 없다.
 */
export function isHardwareOption(option: DeploymentOption): boolean {
  return option.kind === 'gpu' && option.hardwareId !== undefined
}

/**
 * 운영 준비 조건의 항목별 상태다. GPU 임대 대안의 약정 기간은 단가 조건으로, 좌석형 대안의 약정 기간은 결제
 * 방식으로 정하고 단가의 원본 위치를 기록한다. 값이 없는 항목은 미확인이다.
 */
export function readinessOf(
  option: DeploymentOption,
): Readonly<Record<ReadinessField, ReadinessStatus>> {
  const readiness = option.readiness ?? {}
  return Object.freeze({
    staffFte: statusOf(readiness.staffFte),
    leadTimeWeeks: statusOf(readiness.leadTimeWeeks),
    commitmentMonths: statusOf(pricedCommitmentOf(option) ?? readiness.commitmentMonths),
  })
}

/** 단가 조건이나 결제 방식으로 정하는 약정 기간이다. 해당하지 않는 대안은 값이 없다. */
function pricedCommitmentOf(option: DeploymentOption): ReadinessValue | undefined {
  const priced = (value: Decimal, sourceRef: string | undefined): ReadinessValue => ({
    value,
    ...(sourceRef === undefined ? {} : { sourceRef }),
  })
  if (option.kind === 'seat') {
    const { billing, sourceRef } = option.subscription
    return priced(Decimal.fromInteger(SEAT_COMMITMENT_MONTHS[billing]), sourceRef)
  }
  if (option.kind === 'gpu' && option.acquisition.kind === 'rental') {
    const { pricingCondition, sourceRef, commitmentMonths } = option.acquisition
    return priced(commitmentMonths ?? commitmentMonthsOf(pricingCondition), sourceRef)
  }
  return undefined
}

function statusOf(value: ReadinessValue | undefined): ReadinessStatus {
  if (value === undefined) {
    return Object.freeze({ status: 'unknown' })
  }
  return Object.freeze({
    status: 'known',
    value: value.value,
    ...(value.sourceRef === undefined ? {} : { sourceRef: value.sourceRef }),
  })
}

/**
 * 배포 방식의 비용 포함 범위다. compute(토큰 비용, GPU 비용 또는 좌석 비용)와 반복 비용 요소는 산정 요소이고,
 * 가격 포함 요소는 bundled이며, 나머지 요소는 범위 밖이다.
 */
export function costBoundaryOf(option: DeploymentOption): CostBoundary {
  return buildCostBoundary(
    ['compute', ...option.recurringCosts.map((item) => item.component)],
    option.bundledComponents,
  )
}

export function validateTokenPricing(pricing: TokenPricing): void {
  if (pricing.inputPerMillion !== undefined) {
    requireNonNegative(pricing.inputPerMillion, 'inputPrice')
  }
  if (pricing.outputPerMillion !== undefined) {
    requireNonNegative(pricing.outputPerMillion, 'outputPrice')
  }
  if (pricing.cache !== undefined) {
    requireNonNegative(pricing.cache.readPerMillion, 'cacheReadPrice')
    requireNonNegative(pricing.cache.writePerMillion, 'cacheWritePrice')
  }
  if (pricing.batch !== undefined) {
    if (pricing.batch.kind === 'prices') {
      const { inputPerMillion, outputPerMillion, cache } = pricing.batch
      if (inputPerMillion !== undefined) requireNonNegative(inputPerMillion, 'batchInputPrice')
      if (outputPerMillion !== undefined) requireNonNegative(outputPerMillion, 'batchOutputPrice')
      if (cache !== undefined) {
        requireNonNegative(cache.readPerMillion, 'batchCacheReadPrice')
        requireNonNegative(cache.writePerMillion, 'batchCacheWritePrice')
      }
    } else
      requireBetween(pricing.batch.discountRate, Decimal.ZERO, Decimal.ONE, 'batchDiscountRate')
  }
}

export function validateGpuCapacity(capacity: GpuCapacity): void {
  requireAtLeast(capacity.headroomFactor, Decimal.ONE, 'headroomFactor')
  requirePositiveInteger(capacity.gpusPerUnit, 'gpusPerUnit')
  if (capacity.throughput !== undefined) {
    requirePositive(capacity.throughput.tokensPerGpuPerMonth, 'throughputPerGpu')
    requireOneOf(capacity.throughput.source, THROUGHPUT_SOURCES, 'throughputSource')
    if (capacity.throughput.curve !== undefined) {
      validateThroughputCurve(capacity.throughput.curve)
    }
  }
  if (capacity.measured !== undefined) {
    if (capacity.throughput !== undefined) {
      throw new InvalidInputError(
        'measured',
        '업무별 측정 곡선과 공통 처리량을 함께 지정할 수 없다.',
      )
    }
    validateMeasuredCapacity(capacity.measured)
  }
}

/** 가동률은 0보다 크고 1 이하이며, 업무 곡선은 곡선 규칙을 따르고, 운영점은 0보다 커야 한다. */
function validateMeasuredCapacity(measured: MeasuredCapacity): void {
  requirePositive(measured.utilization, 'utilization')
  requireBetween(measured.utilization, Decimal.ZERO, Decimal.ONE, 'utilization')
  for (const [workloadId, item] of Object.entries(measured.workloads)) {
    requireIdentifier(workloadId, 'measured')
    validateThroughputCurve(item.curve)
    requirePositive(item.operatingPoint, 'operatingPoint')
  }
}

function validateAcquisition(acquisition: GpuRental | GpuPurchase): void {
  requireOneOf(acquisition.kind, ['rental', 'purchase'], 'acquisition')
  if (acquisition.pricePerGpu !== undefined) {
    requireNonNegative(acquisition.pricePerGpu, 'pricePerGpu')
  }
  if (acquisition.pricePerUnit !== undefined) {
    requireNonNegative(acquisition.pricePerUnit, 'pricePerUnit')
    if (acquisition.pricePerGpu !== undefined) {
      throw new InvalidInputError('pricePerUnit', 'GPU 단가와 단위 단가를 함께 지정할 수 없다.')
    }
  }
  if (acquisition.kind === 'rental') {
    requireOneOf(acquisition.pricingCondition, RENTAL_PRICING_CONDITIONS, 'pricingCondition')
    requireOneOf(acquisition.billingUnit, GPU_BILLING_UNITS, 'billingUnit')
    if (acquisition.priceSource !== undefined) {
      requireOneOf(acquisition.priceSource, GPU_PRICE_SOURCES, 'priceSource')
    }
    validateRentalTerms(acquisition)
  }
}

/** 릴리스 입력과 계산용 대안이 같은 약정·선납·과금 시간 규칙을 사용한다. */
export function validateRentalTerms(
  terms: Pick<GpuRental, 'commitmentMonths' | 'upfrontPerUnit' | 'billedHoursPerMonth'>,
): void {
  if (terms.commitmentMonths !== undefined)
    requirePositiveInteger(terms.commitmentMonths, 'commitmentMonths')
  if (terms.upfrontPerUnit !== undefined) {
    requireNonNegative(terms.upfrontPerUnit, 'upfrontPerUnit')
    if (terms.commitmentMonths === undefined)
      throw new InvalidInputError('commitmentMonths', '선납액은 실제 약정 기간이 필요하다.')
  }
  if (terms.billedHoursPerMonth !== undefined) {
    requirePositive(terms.billedHoursPerMonth, 'billedHoursPerMonth')
    requireBetween(
      terms.billedHoursPerMonth,
      Decimal.ZERO,
      Decimal.fromInteger(744),
      'billedHoursPerMonth',
    )
  }
}

type FrozenBase = Pick<
  DeploymentOptionBase,
  'qualityTier' | 'recurringCosts' | 'bundledComponents' | 'readiness'
>

function validateBase(
  props: DeploymentOptionBase,
  rules: { readonly allowsGpuBasis: boolean },
): FrozenBase {
  requireIdentifier(props.id, 'id')
  requireText(props.name, 'name')
  const qualityTier = parseQualityTier(props.qualityTier)
  requireOneOf(props.dataEnvironment, DATA_ENVIRONMENTS, 'dataEnvironment')
  if (!isCurrencyCode(props.currency)) {
    throw new InvalidInputError('currency', `ISO 4217 형식이 아닌 통화 코드다: '${props.currency}'`)
  }
  validateRecurringCosts(props.recurringCosts, rules.allowsGpuBasis)
  validateBundledComponents(props.bundledComponents, props.recurringCosts)
  const { readiness } = props
  if (readiness !== undefined) {
    validateReadiness(readiness)
  }
  return {
    qualityTier,
    recurringCosts: Object.freeze(props.recurringCosts.map((item) => Object.freeze({ ...item }))),
    bundledComponents: Object.freeze([...props.bundledComponents]),
    ...(readiness === undefined ? {} : { readiness: freezeReadiness(readiness) }),
  }
}

function validateReadiness(readiness: OperationalReadiness): void {
  for (const field of READINESS_FIELDS) {
    const item = readiness[field]
    if (item !== undefined) {
      requireNonNegative(item.value, `readiness.${field}`)
    }
  }
}

function freezeReadiness(readiness: OperationalReadiness): OperationalReadiness {
  return Object.freeze(
    Object.fromEntries(
      READINESS_FIELDS.flatMap((field) => {
        const item = readiness[field]
        return item === undefined ? [] : [[field, Object.freeze({ ...item })]]
      }),
    ),
  )
}

function validateRecurringCosts(items: readonly RecurringCost[], allowsGpuBasis: boolean): void {
  const seen = new Set<string>()
  for (const item of items) {
    requireOneOf(item.component, RECURRING_COMPONENTS, 'recurringCosts')
    requireOneOf(item.basis, RECURRING_COST_BASES, 'recurringCosts')
    requireNonNegative(item.amount, 'recurringCosts')
    if (!allowsGpuBasis && item.basis === 'per_gpu_month') {
      throw new InvalidInputError(
        'recurringCosts',
        'API 대안은 GPU 수 기준 반복 비용을 사용할 수 없다.',
      )
    }
    if (seen.has(item.component)) {
      throw new InvalidInputError(
        'recurringCosts',
        `같은 비용 요소의 반복 비용을 두 번 지정할 수 없다: ${item.component}`,
      )
    }
    seen.add(item.component)
  }
}

function validateBundledComponents(
  bundled: readonly CostComponent[],
  recurringCosts: readonly RecurringCost[],
): void {
  for (const component of bundled) {
    requireOneOf(component, RECURRING_COMPONENTS, 'bundledComponents')
    if (recurringCosts.some((item) => item.component === component)) {
      throw new InvalidInputError(
        'bundledComponents',
        `반복 비용으로 산정하는 요소를 가격 포함 요소로 지정할 수 없다: ${component}`,
      )
    }
  }
}
