import type {
  HardwareOptionInput,
  RentalPricingCondition,
  ScenarioInput,
} from '@/application/dtos/scenario-input'
import type {
  DemandAssumptionDto,
  OptionOverviewDto,
  ReadinessDto,
  ScenarioOverviewDto,
  SeatSubscriptionDto,
  WorkloadOverviewDto,
} from '@/application/dtos/scenario-overview'
import type { Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toEvidenceDto } from '@/application/mappers/domain-dto'
import { toHardwareOptionDto } from '@/application/mappers/hardware-option-dto'
import { SOURCE_CURRENCY_DISPLAY } from '@/application/mappers/money-display'
import { toThroughputDto } from '@/application/mappers/throughput-dto'
import {
  userBasisOf,
  type ApiOptionTemplate,
  type DeploymentOptionTemplate,
  type GpuOptionTemplate,
  type SeatOptionTemplate,
  type SourcedValue,
  type WorkloadTemplate,
} from '@/application/reference-data/reference-release'
import {
  prepareScenario,
  runUseCase,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { required } from '@/application/scenario/required'
import {
  hardwareSourceOf,
  isPriced,
  rentalTemplateOf,
  type ScenarioModel,
  type ScenarioWorkload,
} from '@/application/scenario/scenario-model'
import {
  costBoundaryOf,
  maxResponseSpeedOf,
  readinessOf,
  type ApiDeploymentOption,
  type DeploymentOption,
  type GpuDeploymentOption,
  type ReadinessField,
  type SeatDeploymentOption,
} from '@/domain/entities/deployment-option'
import type { DemandProfileField, Workload } from '@/domain/entities/workload'
import { Money } from '@/domain/value-objects/money'
import { totalTokens } from '@/domain/value-objects/token-volume'

/** 시나리오 입력을 검사하고 업무별 수요, 대안별 단가 조건, 처리량 가정을 반환한다. */
export class CalculateScenario {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  execute(input: ScenarioInput): Promise<Result<ScenarioOverviewDto>> {
    return runUseCase(async () =>
      toScenarioOverview(await prepareScenario(input, this.dependencies)),
    )
  }
}

/** 준비한 시나리오의 개요를 만든다. 보고서도 이 함수로 개요를 만든다. */
export function toScenarioOverview({
  release,
  model,
  record,
}: PreparedScenario): ScenarioOverviewDto {
  const { pricingCondition } = model.input
  return deepFreeze({
    record,
    currency: release.currency,
    sourceNote: release.sourceNote,
    workloadSet: release.workloadSet,
    workloadSets: release.workloadSets,
    pricingCondition,
    periods: model.periods.map((period) => ({
      periodId: period.periodId,
      label: period.label,
      months: period.months.toString(),
      employees: period.employees.toString(),
    })),
    workloads: model.workloadEntries.map((entry) => workloadOverview(model, entry)),
    options: [
      ...release.options.flatMap((template) =>
        model.options
          .filter(({ id }) => id === template.id)
          .map((option) =>
            optionOverview(template, option, pricingCondition, pricedIn(model, option)),
          ),
      ),
      ...(model.input.apiOptions ?? []).map((item) => {
        const template = required(
          release.options.find(({ id }) => id === item.sourceOptionId),
          `apiOptions.${item.id}.sourceOptionId`,
        )
        const option = required(
          model.options.find(({ id }) => id === item.id),
          `apiOptions.${item.id}`,
        )
        return optionOverview(
          { ...template, id: option.id, name: option.name, model: item.modelId },
          option,
          pricingCondition,
          pricedIn(model, option),
        )
      }),
      ...(model.input.hardwareOptions ?? []).map((item) => hardwareOptionOverview(model, item)),
    ],
    throughput: toThroughputDto(model.throughput),
    exchangeRates: release.exchangeRates.map((rate) => ({
      currency: rate.currency,
      rate: rate.rate.toString(),
      asOf: rate.asOf,
      sourceRef: rate.sourceRef,
      ...(rate.note === undefined ? {} : { note: rate.note }),
    })),
    knownIssues: release.knownIssues.map((issue) => ({ ...issue, refs: [...issue.refs] })),
  })
}

function workloadOverview(
  model: ScenarioModel,
  { template, workload, requiredTier }: ScenarioWorkload,
): WorkloadOverviewDto {
  return {
    workloadId: workload.id,
    name: template.name,
    description: template.description,
    userBasis: userBasisOf(template),
    requiredTier,
    defaultRequiredTier: template.requiredTier.value,
    dataRequirement: workload.dataRequirement,
    usageMode: sourcedText(template.usageMode),
    demandProfile: {
      requestsPerUserPerDay: demandAssumption(template, workload, 'requestsPerUserPerDay'),
      inputTokensPerRequest: demandAssumption(template, workload, 'inputTokensPerRequest'),
      outputTokensPerRequest: demandAssumption(template, workload, 'outputTokensPerRequest'),
      multiplier: demandAssumption(template, workload, 'multiplier'),
      workingDaysPerMonth: demandAssumption(template, workload, 'workingDaysPerMonth'),
    },
    ...(workload.responseTarget === undefined
      ? {}
      : {
          responseTarget: {
            outputTokens: workload.responseTarget.outputTokens.toString(),
            completionSeconds: workload.responseTarget.completionSeconds.toString(),
            interactivity: workload.responseTarget.interactivity.toString(),
          },
        }),
    demand: model.demands
      .filter(({ workloadId }) => workloadId === workload.id)
      .map((demand) => ({
        periodId: demand.periodId,
        employees: demand.employees.toString(),
        ...(demand.participationRate === undefined
          ? {}
          : { participationRate: demand.participationRate.toString() }),
        users: demand.result.users.toString(),
        monthlyInputTokens: demand.result.monthly.input.toString(),
        monthlyOutputTokens: demand.result.monthly.output.toString(),
        monthlyTotalTokens: totalTokens(demand.result.monthly).toString(),
        evidence: toEvidenceDto(demand.result.evidence),
      })),
  }
}

/** 대안을 선택한 업무가 있으면, 해당 업무 모두의 단가가, 없으면, 어느 업무의 단가든 있으면, 단가를 확인한 대안이다. */
function pricedIn(model: ScenarioModel, option: DeploymentOption): boolean {
  const selected = model.workloads.filter(({ id }) => model.input.selection[id] === option.id)
  return selected.length === 0
    ? isPriced(option, model.workloads)
    : selected.every((workload) => isPriced(option, [workload]))
}

/**
 * 하드웨어 대안의 표시 정보다. 이름, 품질 등급, 비용 포함 범위는 계산용 대안에서, 모델 이름과 하드웨어 이름은 벤치마크
 * 자료에서 가져온다. 단가 조건은 입력한 가격의 조건이고, 운영 준비 조건의 설명은 호스팅이 같은 기준정보 임대 대안의
 * 설명이다. 최대 응답 속도는 업무마다 곡선이 다르므로, 미확인으로 두고, 업무별 측정 범위를 hardwareOption에 기록한다.
 */
function hardwareOptionOverview(
  model: ScenarioModel,
  item: HardwareOptionInput,
): OptionOverviewDto {
  const option = required(
    model.options.find(
      (candidate): candidate is GpuDeploymentOption =>
        candidate.kind === 'gpu' && candidate.id === item.optionId,
    ),
    `options.${item.optionId}`,
  )
  const { candidate, device } = hardwareSourceOf(item, model.hardware)
  return {
    optionId: option.id,
    name: option.name,
    model: candidate.benchmarkModelName,
    kind: 'gpu',
    hosting: item.hosting,
    hardware: device.name,
    qualityTier: option.qualityTier,
    dataEnvironment: option.dataEnvironment,
    pricingCondition: item.price.pricingCondition,
    priced: pricedIn(model, option),
    boundary: costBoundaryOf(option),
    readiness: readinessOverview(rentalTemplateOf(model.release, item.hosting)?.readiness, option),
    responseSpeed: { status: 'unknown' },
    hardwareOption: toHardwareOptionDto(model, item, option),
  }
}

/** 기준정보 값을 값, 원본 위치, 설명으로 반환한다. */
function sourcedText<T extends string>(
  sourced: SourcedValue<T>,
): { readonly value: T; readonly sourceRef?: string; readonly note?: string } {
  return {
    value: sourced.value,
    ...(sourced.sourceRef === undefined ? {} : { sourceRef: sourced.sourceRef }),
    ...(sourced.note === undefined ? {} : { note: sourced.note }),
  }
}

/** 계산에 사용한 수요 가정과 기준정보 값을 함께 반환한다. 두 값이 다르면 사용자 입력이다. */
function demandAssumption(
  template: WorkloadTemplate,
  workload: Workload,
  field: DemandProfileField,
): DemandAssumptionDto {
  const reference = template.demandProfile[field]
  const value = workload.demandProfile[field]
  return {
    value: value.toString(),
    defaultValue: reference.value.toString(),
    ...(reference.sourceRef === undefined ? {} : { sourceRef: reference.sourceRef }),
    userInput: !value.equals(reference.value),
  }
}

/** 같은 종류의 기준정보 대안과 계산용 대안이다. 대안 종류별 표시 정보를 한 번의 분기로 만들기 위해 짝으로 묶는다. */
type OptionPair =
  | {
      readonly kind: 'api'
      readonly template: ApiOptionTemplate
      readonly option: ApiDeploymentOption
    }
  | {
      readonly kind: 'gpu'
      readonly template: GpuOptionTemplate
      readonly option: GpuDeploymentOption
    }
  | {
      readonly kind: 'seat'
      readonly template: SeatOptionTemplate
      readonly option: SeatDeploymentOption
    }

/** 기준정보 대안과 그 대안으로 만든 계산용 대안을 짝으로 묶는다. 종류가 다르면 계산 모델의 결함이다. */
function pairOf(template: DeploymentOptionTemplate, option: DeploymentOption): OptionPair {
  if (template.kind === 'api' && option.kind === 'api') {
    return { kind: 'api', template, option }
  }
  if (template.kind === 'gpu' && option.kind === 'gpu') {
    return { kind: 'gpu', template, option }
  }
  if (template.kind === 'seat' && option.kind === 'seat') {
    return { kind: 'seat', template, option }
  }
  throw new Error(`기준정보와 계산용 대안의 종류가 다르다: '${template.id}'`)
}

/** 대안의 표시 정보는 기준정보에서, 단가 확인 여부와 비용 포함 범위는 계산용 대안에서 가져온다. */
function optionOverview(
  template: DeploymentOptionTemplate,
  option: DeploymentOption,
  pricingCondition: RentalPricingCondition,
  priced: boolean,
): OptionOverviewDto {
  const pair = pairOf(template, option)
  const common = {
    optionId: template.id,
    name: template.name,
    model: template.model,
    qualityTier: template.qualityTier,
    dataEnvironment: template.dataEnvironment,
    priced,
    boundary: costBoundaryOf(option),
    readiness: readinessOverview(template.readiness, option),
    responseSpeed: responseSpeedOverview(pair),
  }
  switch (pair.kind) {
    case 'api':
      return {
        ...common,
        kind: 'api',
        channel: pair.template.channel,
        fixedCostAllocation: pair.option.recurringCosts.some((cost) => !cost.amount.isZero()),
      }
    case 'gpu':
      return {
        ...common,
        kind: 'gpu',
        hosting: pair.template.hosting,
        hardware: pair.template.hardware,
        pricingCondition:
          pair.template.acquisition.kind === 'rental' ? pricingCondition : 'purchase',
      }
    case 'seat':
      return {
        ...common,
        kind: 'seat',
        subscription: subscriptionOverview(pair.template, pair.option, pricingCondition),
      }
  }
}

/**
 * 적용한 결제 방식은 계산용 대안에서, 결제 방식별 단가와 최소 좌석 수는 기준정보에서 가져온다. 결제 방식을 정한
 * 단가 조건도 함께 반환한다. 기준정보 단가는 입력값이므로 표시 통화와 관계없이 기준정보 통화로 반환한다.
 */
function subscriptionOverview(
  template: SeatOptionTemplate,
  option: SeatDeploymentOption,
  pricingCondition: RentalPricingCondition,
): SeatSubscriptionDto {
  const { minimumSeats } = template
  return {
    billing: option.subscription.billing,
    pricingCondition,
    prices: template.prices.map((price) => ({
      billing: price.billing,
      pricePerSeatPerMonth: SOURCE_CURRENCY_DISPLAY.money(
        Money.of(price.pricePerSeatPerMonth, option.currency),
      ),
      ...(price.sourceRef === undefined ? {} : { sourceRef: price.sourceRef }),
      ...(price.note === undefined ? {} : { note: price.note }),
    })),
    ...(minimumSeats === undefined
      ? {}
      : {
          minimumSeats: sourcedText({
            value: minimumSeats.value.toString(),
            sourceRef: minimumSeats.sourceRef,
            note: minimumSeats.note,
          }),
        }),
  }
}

/**
 * 최대 응답 속도는 계산용 대안에서, 설명은 기준정보에서 가져온다. API 대안의 원본 위치는 기준정보 값의
 * 위치이고, GPU 대안의 원본 위치는 처리량 측정값의 출처다.
 */
function responseSpeedOverview(pair: OptionPair): ReadinessDto {
  const reference = pair.kind === 'api' ? pair.template.responseSpeed : undefined
  const described = reference?.note === undefined ? {} : { note: reference.note }
  const speed = maxResponseSpeedOf(pair.option)
  if (speed === undefined) {
    const related = reference?.sourceRef === undefined ? {} : { sourceRef: reference.sourceRef }
    return { status: 'unknown', ...related, ...described }
  }
  const sourceRef = responseSpeedSourceOf(pair)
  return {
    status: 'known',
    value: speed.toString(),
    ...(sourceRef === undefined ? {} : { sourceRef }),
    ...described,
  }
}

/** 응답 속도의 원본 위치다. API 대안은 기준정보 값의 위치이고, GPU 대안은 처리량 측정값의 출처다. */
function responseSpeedSourceOf(pair: OptionPair): string | undefined {
  switch (pair.kind) {
    case 'api':
      return pair.option.responseSpeed?.sourceRef
    case 'gpu':
      return pair.option.capacity.throughput?.sourceRef
    case 'seat':
      return undefined
  }
}

/**
 * 운영 준비 조건의 상태는 계산용 대안에서, 설명은 기준정보에서 가져온다. 미확인 항목은 기준정보에 기록한
 * 관련 자료의 원본 위치를 함께 반환한다.
 */
function readinessOverview(
  references: DeploymentOptionTemplate['readiness'],
  option: DeploymentOption,
): Readonly<Record<ReadinessField, ReadinessDto>> {
  const statuses = readinessOf(option)
  const item = (field: ReadinessField): ReadinessDto => {
    const status = statuses[field]
    const reference = references?.[field]
    const described = reference?.note === undefined ? {} : { note: reference.note }
    if (status.status === 'unknown') {
      const related = reference?.sourceRef === undefined ? {} : { sourceRef: reference.sourceRef }
      return { status: 'unknown', ...related, ...described }
    }
    return {
      status: 'known',
      value: status.value.toString(),
      ...(status.sourceRef === undefined ? {} : { sourceRef: status.sourceRef }),
      ...described,
    }
  }
  return {
    staffFte: item('staffFte'),
    leadTimeWeeks: item('leadTimeWeeks'),
    commitmentMonths: item('commitmentMonths'),
  }
}
