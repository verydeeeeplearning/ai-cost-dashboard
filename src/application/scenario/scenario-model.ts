import { USER_INPUT_SOURCE } from '@/application/dtos/common'
import type {
  ScenarioInput,
  ScenarioWorkloadInput,
  ThroughputSource,
} from '@/application/dtos/scenario-input'
import type {
  ApiOptionTemplate,
  AssumptionAdjustment,
  DeploymentOptionTemplate,
  GpuOptionTemplate,
  ReleasePeriod,
  ScopedRelease,
  SeatOptionTemplate,
  SourcedValue,
  WorkloadTemplate,
} from '@/application/reference-data/reference-release'
import {
  createApiOption,
  createGpuOption,
  createSeatOption,
  READINESS_FIELDS,
  seatBillingOf,
  type DeploymentOption,
  type GpuPurchase,
  type GpuRental,
  type OperationalReadiness,
  type RentalPricingCondition,
  type ResponseSpeed,
  type SeatSubscription,
} from '@/domain/entities/deployment-option'
import {
  createWorkload,
  type DemandProfileField,
  type Workload,
  type WorkloadDemandProfile,
} from '@/domain/entities/workload'
import { calculateDemand, type DemandField, type DemandResult } from '@/domain/services/demand'
import { Decimal } from '@/domain/value-objects/decimal'
import { QUALITY_TIERS, type QualityTier } from '@/domain/value-objects/quality-tier'
import { createResponseTarget } from '@/domain/value-objects/response-target'
import {
  createThroughputCurve,
  type ThroughputPoint,
} from '@/domain/value-objects/throughput-curve'
import { required } from './required'
import { resolvePrice } from '@/domain/platform/catalog/resolve-price'
import { hasUnsupportedApiConditions } from '@/domain/services/api-cost'

export interface ScenarioPeriod {
  readonly periodId: string
  readonly label: string
  readonly months: Decimal
  readonly employees: Decimal
}

export interface ScenarioDemand {
  readonly workloadId: string
  readonly periodId: string
  readonly employees: Decimal
  /** 참여율이다. 업무별 사용자 수를 정한 업무에는 없다. */
  readonly participationRate?: Decimal
  readonly result: DemandResult
}

export interface ScenarioThroughput {
  /** 응답 속도 목표가 없는 업무에 적용하는 GPU당 월 처리량이다. */
  readonly tokensPerGpuPerMonth: Decimal
  readonly source: ThroughputSource
  readonly sourceRef?: string
  readonly measuredAt?: string
  /** 응답 속도별 GPU당 월 처리량이다. 응답 속도가 낮은 순서다. 없으면 응답 속도를 확인할 수 없다. */
  readonly curve?: readonly ThroughputPoint[]
}

/** 업무 하나의 기준정보, 계산용 엔터티, 시나리오의 요구 등급이다. */
export interface ScenarioWorkload {
  readonly template: WorkloadTemplate
  readonly workload: Workload
  /** null이면 품질 조건을 설정하지 않았다. 이때 계산용 엔터티는 가장 낮은 등급을 요구해 모든 대안을 비교한다. */
  readonly requiredTier: QualityTier | null
}

export interface ModelOptions {
  /** 민감도 분석에서 바꾸는 가정 하나다. */
  readonly adjustment?: AssumptionAdjustment
  /** GPU당 월 처리량을 이 값으로 바꾼다. 사용자가 조작한 값이므로 추정값으로 표시한다. */
  readonly throughput?: Decimal
}

/**
 * 시나리오 입력과 기준정보 릴리스를 계산 엔진의 입력 형식으로 해석한 결과다.
 * 업무, 기간, 배포 방식의 순서는 기준정보 릴리스의 순서를 따른다.
 */
export interface ScenarioModel {
  readonly release: ScopedRelease
  readonly input: ScenarioInput
  readonly periods: readonly ScenarioPeriod[]
  readonly workloadEntries: readonly ScenarioWorkload[]
  readonly workloads: readonly Workload[]
  readonly workloadsWithoutQualityCondition: readonly string[]
  readonly demands: readonly ScenarioDemand[]
  readonly throughput: ScenarioThroughput
  readonly options: readonly DeploymentOption[]
}

const LOWEST_TIER = QUALITY_TIERS[0]

/**
 * 계산 모델을 만든다. 입력은 형식 검사(validateScenarioFields)를 통과해야 한다.
 * 모든 GPU 대안에 같은 처리량, 여유율, 단가 조건을 적용하고, 선택한 단가 조건의 단가가 없으면
 * 단가를 비워 두어 계산 엔진이 미산정으로 처리하게 한다.
 */
export function buildScenarioModel(
  input: ScenarioInput,
  release: ScopedRelease,
  options: ModelOptions = {},
): ScenarioModel {
  const { adjustment } = options
  const periods = release.periods.map((reference) => {
    const entered = Decimal.parse(
      required(
        input.periods.find(({ periodId }) => periodId === reference.periodId),
        `periods.${reference.periodId}`,
      ).employees,
    )
    const period: ScenarioPeriod = {
      periodId: reference.periodId,
      label: reference.label,
      months: reference.months.value,
      employees:
        adjustment?.kind === 'employees_multiplier' ? entered.times(adjustment.factor) : entered,
    }
    return { reference, period: Object.freeze(period) }
  })
  const workloads = release.workloads.map((template) => {
    const entry = required(
      input.workloads.find(({ workloadId }) => workloadId === template.id),
      `workloads.${template.id}`,
    )
    const profile = profileOf(template, entry, adjustment)
    const { responseTarget } = entry
    const workload = createWorkload({
      id: template.id,
      name: template.name,
      requiredTier: entry.requiredTier ?? LOWEST_TIER,
      dataRequirement: entry.dataRequirement,
      usageMode: template.usageMode.value,
      demandProfile: profile,
      ...(responseTarget === undefined
        ? {}
        : {
            responseTarget: createResponseTarget({
              outputTokens: Decimal.parse(responseTarget.outputTokens),
              completionSeconds: Decimal.parse(responseTarget.completionSeconds),
            }),
          }),
    })
    return { template, entry, profile, workload }
  })
  const throughput = throughputOf(input, release, options)
  const model: ScenarioModel = {
    release,
    input,
    periods: Object.freeze(periods.map(({ period }) => period)),
    workloadEntries: Object.freeze(
      workloads.map(({ template, entry, workload }) =>
        Object.freeze({ template, workload, requiredTier: entry.requiredTier }),
      ),
    ),
    workloads: Object.freeze(workloads.map(({ workload }) => workload)),
    workloadsWithoutQualityCondition: Object.freeze(
      workloads
        .filter(({ entry }) => entry.requiredTier === null)
        .map(({ template }) => template.id),
    ),
    demands: Object.freeze(
      workloads.flatMap(({ template, entry, profile }) =>
        periods.map(({ reference, period }) => {
          const audience = audienceOf(template, entry, period, adjustment)
          const demand: ScenarioDemand = {
            workloadId: template.id,
            periodId: period.periodId,
            employees: period.employees,
            ...('participationRate' in audience
              ? { participationRate: audience.participationRate }
              : {}),
            result: calculateDemand({
              ...profile,
              ...audience,
              months: period.months,
              sourceRefs: demandSources(template, profile, reference, period, audience),
            }),
          }
          return Object.freeze(demand)
        }),
      ),
    ),
    throughput,
    options: Object.freeze(
      release.options.map((template) =>
        optionOf(template, release, input.pricingCondition, throughput),
      ),
    ),
  }
  return Object.freeze(model)
}

/**
 * 업무 수요 가정이다. 시나리오에서 바꾼 항목은 입력값을, 나머지는 기준정보 값을 사용한다.
 * 민감도 분석의 토큰 가정은 입력값보다 우선한다.
 */
function profileOf(
  template: WorkloadTemplate,
  entry: ScenarioWorkloadInput,
  adjustment: AssumptionAdjustment | undefined,
): WorkloadDemandProfile {
  const valueOf = (field: DemandProfileField) => {
    const entered = entry.demand?.[field]
    return entered === undefined ? template.demandProfile[field].value : Decimal.parse(entered)
  }
  const tokens =
    adjustment?.kind === 'workload_tokens' && adjustment.workloadId === template.id
      ? adjustment
      : {
          inputTokensPerRequest: valueOf('inputTokensPerRequest'),
          outputTokensPerRequest: valueOf('outputTokensPerRequest'),
        }
  return Object.freeze({
    requestsPerUserPerDay: valueOf('requestsPerUserPerDay'),
    inputTokensPerRequest: tokens.inputTokensPerRequest,
    outputTokensPerRequest: tokens.outputTokensPerRequest,
    multiplier: valueOf('multiplier'),
    workingDaysPerMonth: valueOf('workingDaysPerMonth'),
  })
}

/** 기간 하나의 사용자 수 입력이다. 직원 수 × 참여율이거나 업무별 사용자 수다. */
type Audience =
  { readonly employees: Decimal; readonly participationRate: Decimal } | { readonly users: Decimal }

/**
 * 기간 하나의 사용자 수 입력을 정한다. 참여율 배수를 적용해도 참여율은 1을 넘지 않고, 사용자 수 배수를 적용해도
 * 사용자 수는 기간 직원 수를 넘지 않는다. 배수는 해당 기준의 업무에만 적용한다.
 */
function audienceOf(
  template: WorkloadTemplate,
  entry: ScenarioWorkloadInput,
  period: ScenarioPeriod,
  adjustment: AssumptionAdjustment | undefined,
): Audience {
  const path = `${entry.workloadId}.${period.periodId}`
  if ('users' in template) {
    const users = Decimal.parse(required(entry.users?.[period.periodId], path))
    if (adjustment?.kind !== 'users_multiplier') {
      return { users }
    }
    return { users: capped(users.times(adjustment.factor), period.employees) }
  }
  const rate = Decimal.parse(required(entry.participationRates?.[period.periodId], path))
  const participationRate =
    adjustment?.kind === 'participation_multiplier'
      ? capped(rate.times(adjustment.factor), Decimal.ONE)
      : rate
  return { employees: period.employees, participationRate }
}

function capped(value: Decimal, limit: Decimal): Decimal {
  return value.compare(limit) > 0 ? limit : value
}

/** 근거에 기록할 원본 위치다. 기준정보 값과 다른 값은 사용자 입력으로 표시한다. */
function demandSources(
  template: WorkloadTemplate,
  profile: WorkloadDemandProfile,
  reference: ReleasePeriod,
  period: ScenarioPeriod,
  audience: Audience,
): Partial<Record<DemandField, string>> {
  const defaults = template.demandProfile
  const entries: [DemandField, string | undefined][] = [
    ...audienceSources(template, reference, period, audience),
    [
      'requestsPerUserPerDay',
      sourceOf(profile.requestsPerUserPerDay, defaults.requestsPerUserPerDay),
    ],
    [
      'inputTokensPerRequest',
      sourceOf(profile.inputTokensPerRequest, defaults.inputTokensPerRequest),
    ],
    [
      'outputTokensPerRequest',
      sourceOf(profile.outputTokensPerRequest, defaults.outputTokensPerRequest),
    ],
    ['multiplier', sourceOf(profile.multiplier, defaults.multiplier)],
    ['workingDaysPerMonth', sourceOf(profile.workingDaysPerMonth, defaults.workingDaysPerMonth)],
    ['months', sourceOf(period.months, reference.months)],
  ]
  return Object.fromEntries(entries.filter(([, sourceRef]) => sourceRef !== undefined))
}

function audienceSources(
  template: WorkloadTemplate,
  reference: ReleasePeriod,
  period: ScenarioPeriod,
  audience: Audience,
): [DemandField, string | undefined][] {
  const path = `${template.id}.${period.periodId}`
  if ('users' in audience) {
    const users = 'users' in template ? template.users[period.periodId] : undefined
    return [['users', sourceOf(audience.users, required(users, `${path}.users`))]]
  }
  const rate =
    'participationRates' in template ? template.participationRates[period.periodId] : undefined
  return [
    ['employees', sourceOf(period.employees, reference.employees)],
    [
      'participationRate',
      sourceOf(audience.participationRate, required(rate, `${path}.participationRates`)),
    ],
  ]
}

/** 입력한 값이 기준정보 값과 같으면 기준정보의 원본 위치이고, 다르면 사용자 입력 표시다. */
export function sourceOf(value: Decimal, reference: SourcedValue<Decimal>): string | undefined {
  return value.equals(reference.value) ? reference.sourceRef : USER_INPUT_SOURCE
}

function throughputOf(
  input: ScenarioInput,
  release: ScopedRelease,
  options: ModelOptions,
): ScenarioThroughput {
  const base = baseThroughputOf(input, release, options.throughput)
  const { adjustment } = options
  if (adjustment?.kind !== 'throughput_multiplier') {
    return Object.freeze(base)
  }
  // 처리량 배수는 기본 처리량과 곡선의 처리량에 모두 적용한다.
  const scale = (value: Decimal) => value.times(adjustment.factor)
  return Object.freeze({
    ...base,
    tokensPerGpuPerMonth: scale(base.tokensPerGpuPerMonth),
    ...(base.curve === undefined
      ? {}
      : {
          curve: base.curve.map((point) => ({ ...point, throughput: scale(point.throughput) })),
        }),
  })
}

function baseThroughputOf(
  input: ScenarioInput,
  release: ScopedRelease,
  override: Decimal | undefined,
): ScenarioThroughput {
  if (override !== undefined) {
    return { tokensPerGpuPerMonth: override, source: 'estimated' }
  }
  if (input.throughput !== undefined) {
    const { tokensPerGpuPerMonth, source, sourceRef, measuredAt, curve } = input.throughput
    return {
      tokensPerGpuPerMonth: Decimal.parse(tokensPerGpuPerMonth),
      source,
      ...(sourceRef === undefined ? {} : { sourceRef }),
      ...(measuredAt === undefined ? {} : { measuredAt }),
      ...(curve === undefined
        ? {}
        : {
            curve: createThroughputCurve(
              curve.map((point) => ({
                interactivity: Decimal.parse(point.interactivity),
                throughput: Decimal.parse(point.tokensPerGpuPerMonth),
              })),
            ).points,
          }),
    }
  }
  const { value, source, sourceRef } = release.gpuSizing.throughput
  return { tokensPerGpuPerMonth: value, source, ...(sourceRef === undefined ? {} : { sourceRef }) }
}

function optionOf(
  template: DeploymentOptionTemplate,
  release: ScopedRelease,
  pricingCondition: RentalPricingCondition,
  throughput: ScenarioThroughput,
): DeploymentOption {
  const base = {
    id: template.id,
    name: template.name,
    qualityTier: template.qualityTier,
    dataEnvironment: template.dataEnvironment,
    currency: release.currency,
    recurringCosts: template.recurringCosts.map(({ component, basis, amount, sourceRef }) => ({
      component,
      basis,
      amount,
      sourceRef,
    })),
    bundledComponents: template.bundledComponents,
    readiness: readinessOf(template),
  }
  if (template.kind === 'api') {
    const { inputPerMillion, outputPerMillion, sourceRef, cache, batch } = template.pricing
    const responseSpeed = responseSpeedOf(template.responseSpeed)
    return createApiOption({
      ...base,
      channel: template.channel,
      ...(template.priceSelection === undefined ? {} : { priceSelection: template.priceSelection }),
      pricing: {
        inputPerMillion,
        outputPerMillion,
        sourceRef,
        ...(cache === undefined
          ? {}
          : {
              cache: {
                readPerMillion: cache.readPerMillion,
                writePerMillion: cache.writePerMillion,
                ...(cache.sourceRef === undefined ? {} : { sourceRef: cache.sourceRef }),
              },
            }),
        ...(batch === undefined
          ? {}
          : {
              batch: { ...batch },
            }),
      },
      ...(responseSpeed === undefined ? {} : { responseSpeed }),
    })
  }
  if (template.kind === 'seat') {
    return createSeatOption({
      ...base,
      subscription: subscriptionOf(template, pricingCondition),
      ...(template.priceSelection === undefined ? {} : { priceSelection: template.priceSelection }),
    })
  }
  const { curve } = throughput
  return createGpuOption({
    ...base,
    hosting: template.hosting,
    ...(template.priceSelection === undefined ? {} : { priceSelection: template.priceSelection }),
    capacity: {
      headroomFactor: release.gpuSizing.headroomFactor.value,
      ...(release.gpuSizing.headroomFactor.sourceRef === undefined
        ? {}
        : { headroomFactorSourceRef: release.gpuSizing.headroomFactor.sourceRef }),
      gpusPerUnit: template.gpusPerUnit.value,
      ...(template.gpusPerUnit.sourceRef === undefined
        ? {}
        : { gpusPerUnitSourceRef: template.gpusPerUnit.sourceRef }),
      throughput: {
        tokensPerGpuPerMonth: throughput.tokensPerGpuPerMonth,
        source: throughput.source,
        sourceRef: throughput.sourceRef,
        ...(curve === undefined ? {} : { curve: createThroughputCurve(curve) }),
      },
    },
    acquisition: acquisitionOf(template, pricingCondition),
  })
}

/** 기준정보의 API 응답 속도다. 값이 없으면 응답 속도를 확인할 수 없으므로 비워 둔다. */
function responseSpeedOf(reference: ApiOptionTemplate['responseSpeed']): ResponseSpeed | undefined {
  if (reference?.value === undefined) {
    return undefined
  }
  return {
    interactivity: reference.value,
    ...(reference.sourceRef === undefined ? {} : { sourceRef: reference.sourceRef }),
  }
}

/** 기준정보의 운영 준비 조건 중 값이 있는 항목만 계산용 대안에 넘긴다. 값이 없는 항목은 미확인이다. */
function readinessOf(template: DeploymentOptionTemplate): OperationalReadiness {
  return Object.fromEntries(
    READINESS_FIELDS.flatMap((field) => {
      const item = template.readiness?.[field]
      return item?.value === undefined
        ? []
        : [
            [
              field,
              {
                value: item.value,
                ...(item.sourceRef === undefined ? {} : { sourceRef: item.sourceRef }),
              },
            ],
          ]
    }),
  )
}

/** 임대 대안은 시나리오의 단가 조건에 해당하는 단가만 사용한다. 단가가 없으면 단가를 비워 둔다. */
function acquisitionOf(
  template: GpuOptionTemplate,
  pricingCondition: RentalPricingCondition,
): GpuRental | GpuPurchase {
  const { acquisition } = template
  if (acquisition.kind === 'purchase') {
    const { pricePerGpu, pricePerUnit, sourceRef } = acquisition
    return { kind: 'purchase', pricePerGpu, pricePerUnit, sourceRef }
  }
  const price = acquisition.prices.find((item) => item.pricingCondition === pricingCondition)
  return {
    kind: 'rental',
    pricingCondition,
    billingUnit: acquisition.billingUnit,
    pricePerGpu: price?.pricePerGpu,
    pricePerUnit: price?.pricePerUnit,
    ...(price?.commitmentMonths === undefined ? {} : { commitmentMonths: price.commitmentMonths }),
    ...(price?.upfrontPerUnit === undefined ? {} : { upfrontPerUnit: price.upfrontPerUnit }),
    ...(price?.billedHoursPerMonth === undefined
      ? {}
      : { billedHoursPerMonth: price.billedHoursPerMonth }),
    sourceRef: price?.sourceRef,
  }
}

/**
 * 좌석형 대안은 단가 조건으로 정한 결제 방식의 단가만 사용한다. 단가가 없으면 단가를 비워 두고, 원본 위치는
 * 최소 좌석 수의 원본 위치를 사용한다.
 */
function subscriptionOf(
  template: SeatOptionTemplate,
  pricingCondition: RentalPricingCondition,
): SeatSubscription {
  const billing = seatBillingOf(pricingCondition)
  const price = template.prices.find((item) => item.billing === billing)
  const sourceRef = price?.sourceRef ?? template.minimumSeats?.sourceRef
  return {
    billing,
    ...(price === undefined ? {} : { pricePerSeatPerMonth: price.pricePerSeatPerMonth }),
    ...(template.minimumSeats === undefined ? {} : { minimumSeats: template.minimumSeats.value }),
    ...(sourceRef === undefined ? {} : { sourceRef }),
  }
}

/** 계산에 필요한 단가가 있는지 확인한다. API 대안은 입력·출력 단가가 모두 있어야 한다. */
export function isPriced(option: DeploymentOption, workloads: readonly Workload[] = []): boolean {
  switch (option.kind) {
    case 'api':
      if (option.priceSelection !== undefined) {
        const contexts =
          workloads.length === 0
            ? [undefined]
            : workloads.map(({ demandProfile }) => demandProfile.inputTokensPerRequest)
        return contexts.some((context) =>
          (['input_token', 'output_token'] as const).every((dimension) => {
            const tokens = context?.isInteger() ? Number(context.toString()) : undefined
            const price = resolvePrice(
              {
                ...option.priceSelection!.query,
                dimension,
                ...(tokens === undefined || !Number.isSafeInteger(tokens)
                  ? {}
                  : { contextTokens: tokens }),
              },
              option.priceSelection!.revisions,
            )
            return price.status === 'resolved' && !hasUnsupportedApiConditions(price.price)
          }),
        )
      }
      return (
        option.pricing.inputPerMillion !== undefined &&
        option.pricing.outputPerMillion !== undefined
      )
    case 'gpu':
      return (
        option.acquisition.pricePerGpu !== undefined ||
        option.acquisition.pricePerUnit !== undefined
      )
    case 'seat':
      return option.subscription.pricePerSeatPerMonth !== undefined
  }
}
