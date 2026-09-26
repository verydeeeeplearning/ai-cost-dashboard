import type { RentalPricingCondition, ScenarioInput } from '@/application/dtos/scenario-input'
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
import { toThroughputDto } from '@/application/mappers/throughput-dto'
import {
  userBasisOf,
  type DeploymentOptionTemplate,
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
import {
  isPriced,
  type ScenarioModel,
  type ScenarioWorkload,
} from '@/application/scenario/scenario-model'
import {
  costBoundaryOf,
  maxResponseSpeedOf,
  readinessOf,
  type DeploymentOption,
  type ReadinessField,
  type SeatDeploymentOption,
} from '@/domain/entities/deployment-option'
import type { DemandProfileField, Workload } from '@/domain/entities/workload'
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

function toScenarioOverview({ release, model, record }: PreparedScenario): ScenarioOverviewDto {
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
    options: release.options.flatMap((template) =>
      model.options
        .filter(({ id }) => id === template.id)
        .map((option) => optionOverview(template, option, pricingCondition)),
    ),
    throughput: toThroughputDto(model.throughput),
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

/** 대안의 표시 정보는 기준정보에서, 단가 확인 여부와 비용 포함 범위는 계산용 대안에서 가져온다. */
function optionOverview(
  template: DeploymentOptionTemplate,
  option: DeploymentOption,
  pricingCondition: RentalPricingCondition,
): OptionOverviewDto {
  const common = {
    optionId: template.id,
    name: template.name,
    model: template.model,
    qualityTier: template.qualityTier,
    dataEnvironment: template.dataEnvironment,
    priced: isPriced(option),
    boundary: costBoundaryOf(option),
    readiness: readinessOverview(template, option),
    responseSpeed: responseSpeedOverview(template, option),
  }
  if (template.kind === 'api') {
    return { ...common, kind: 'api', channel: template.channel }
  }
  if (template.kind === 'seat' && option.kind === 'seat') {
    return { ...common, kind: 'seat', subscription: subscriptionOverview(template, option) }
  }
  if (template.kind === 'seat') {
    throw new Error(`기준정보와 계산용 대안의 종류가 다르다: '${template.id}'`)
  }
  return {
    ...common,
    kind: 'gpu',
    hosting: template.hosting,
    hardware: template.hardware,
    pricingCondition: template.acquisition.kind === 'rental' ? pricingCondition : 'purchase',
  }
}

/** 적용한 결제 방식은 계산용 대안에서, 결제 방식별 단가와 최소 좌석 수는 기준정보에서 가져온다. */
function subscriptionOverview(
  template: SeatOptionTemplate,
  option: SeatDeploymentOption,
): SeatSubscriptionDto {
  const { minimumSeats } = template
  return {
    billing: option.subscription.billing,
    prices: template.prices.map((price) => ({
      billing: price.billing,
      pricePerSeatPerMonth: {
        amount: price.pricePerSeatPerMonth.toString(),
        currency: option.currency,
      },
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
function responseSpeedOverview(
  template: DeploymentOptionTemplate,
  option: DeploymentOption,
): ReadinessDto {
  const reference = template.kind === 'api' ? template.responseSpeed : undefined
  const described = reference?.note === undefined ? {} : { note: reference.note }
  const speed = maxResponseSpeedOf(option)
  if (speed === undefined) {
    const related = reference?.sourceRef === undefined ? {} : { sourceRef: reference.sourceRef }
    return { status: 'unknown', ...related, ...described }
  }
  const sourceRef =
    option.kind === 'api'
      ? option.responseSpeed?.sourceRef
      : option.kind === 'gpu'
        ? option.capacity.throughput?.sourceRef
        : undefined
  return {
    status: 'known',
    value: speed.toString(),
    ...(sourceRef === undefined ? {} : { sourceRef }),
    ...described,
  }
}

/**
 * 운영 준비 조건의 상태는 계산용 대안에서, 설명은 기준정보에서 가져온다. 미확인 항목은 기준정보에 기록한
 * 관련 자료의 원본 위치를 함께 반환한다.
 */
function readinessOverview(
  template: DeploymentOptionTemplate,
  option: DeploymentOption,
): Readonly<Record<ReadinessField, ReadinessDto>> {
  const statuses = readinessOf(option)
  const item = (field: ReadinessField): ReadinessDto => {
    const status = statuses[field]
    const reference = template.readiness?.[field]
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
