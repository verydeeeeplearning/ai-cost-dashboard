import type { RentalPricingCondition, ScenarioInput } from '@/application/dtos/scenario-input'
import type {
  OptionOverviewDto,
  ScenarioOverviewDto,
  WorkloadOverviewDto,
} from '@/application/dtos/scenario-overview'
import type { Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toEvidenceDto } from '@/application/mappers/domain-dto'
import { toThroughputDto } from '@/application/mappers/throughput-dto'
import type { DeploymentOptionTemplate } from '@/application/reference-data/reference-release'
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
import { costBoundaryOf, type DeploymentOption } from '@/domain/entities/deployment-option'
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
    requiredTier,
    defaultRequiredTier: template.requiredTier.value,
    dataRequirement: workload.dataRequirement,
    demand: model.demands
      .filter(({ workloadId }) => workloadId === workload.id)
      .map((demand) => ({
        periodId: demand.periodId,
        employees: demand.employees.toString(),
        participationRate: demand.participationRate.toString(),
        users: demand.result.users.toString(),
        monthlyInputTokens: demand.result.monthly.input.toString(),
        monthlyOutputTokens: demand.result.monthly.output.toString(),
        monthlyTotalTokens: totalTokens(demand.result.monthly).toString(),
        evidence: toEvidenceDto(demand.result.evidence),
      })),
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
  }
  if (template.kind === 'api') {
    return { ...common, kind: 'api', channel: template.channel }
  }
  return {
    ...common,
    kind: 'gpu',
    hosting: template.hosting,
    hardware: template.hardware,
    pricingCondition: template.acquisition.kind === 'rental' ? pricingCondition : 'purchase',
  }
}
