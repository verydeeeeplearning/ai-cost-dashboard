import {
  BASE_SCENARIO_SCHEMA_VERSION,
  SCENARIO_SCHEMA_VERSION,
  type HardwareOptionInput,
  type ScenarioInput,
  type ScenarioSchemaVersion,
} from '@/application/dtos/scenario-input'
import { compareText } from '@/application/mappers/canonical-json'
import { Decimal } from '@/domain/value-objects/decimal'

/**
 * 2A 계산 키와 개정본 입력 해시가 공유하는 시나리오 입력의 정규 형태다. 하드웨어 대안이 없으면, 형식 3과 같은 형태이므로,
 * 하드웨어 대안이 없는 형식 4는 형식 3과 같은 계산 키를 만든다. 하드웨어 대안은 입력 순서를 유지한다. 화면의 대안
 * 순서가 입력 순서를 따르기 때문이다.
 */
export function normalizeScenarioBase(input: ScenarioInput) {
  const hardwareOptions = input.hardwareOptions ?? []
  const schemaVersion: ScenarioSchemaVersion =
    hardwareOptions.length === 0 ? BASE_SCENARIO_SCHEMA_VERSION : SCENARIO_SCHEMA_VERSION
  return {
    schemaVersion,
    releaseId: input.releaseId,
    workloadSetId: input.workloadSetId,
    pricingCondition: input.pricingCondition,
    periods: input.periods
      .map((period) => ({
        periodId: period.periodId,
        employees: normalizeDecimal(period.employees),
      }))
      .toSorted((left, right) => compareText(left.periodId, right.periodId)),
    workloads: input.workloads
      .map((workload) => ({
        workloadId: workload.workloadId,
        requiredTier: workload.requiredTier,
        dataRequirement: workload.dataRequirement,
        ...normalizePeriodValues('participationRates', workload.participationRates),
        ...normalizePeriodValues('users', workload.users),
        ...normalizeDemand(workload.demand),
        ...normalizeResponseTarget(workload.responseTarget),
      }))
      .toSorted((left, right) => compareText(left.workloadId, right.workloadId)),
    selection: input.selection,
    baselineSelection: input.baselineSelection,
    throughput:
      input.throughput === undefined
        ? null
        : {
            ...input.throughput,
            tokensPerGpuPerMonth: normalizeDecimal(input.throughput.tokensPerGpuPerMonth),
            ...normalizeCurve(input.throughput.curve),
          },
    budget: normalizeBudget(input.budget),
    ...(hardwareOptions.length === 0
      ? {}
      : { hardwareOptions: hardwareOptions.map(normalizeHardwareOption) }),
  }
}

/** 하드웨어 대안의 수치를 정규 문자열로 바꾼다. 곡선 ID와 가격 출처는 그대로 둔다. */
function normalizeHardwareOption(option: HardwareOptionInput): HardwareOptionInput {
  return {
    ...option,
    gpusPerUnit: normalizeDecimal(option.gpusPerUnit),
    price: { ...option.price, hourlyPerGpu: normalizeDecimal(option.price.hourlyPerGpu) },
    workloads: Object.fromEntries(
      Object.entries(option.workloads).map(([workloadId, curve]) => [
        workloadId,
        { curveId: curve.curveId, operatingPoint: normalizeDecimal(curve.operatingPoint) },
      ]),
    ),
  }
}

/** 개정본의 화면 입력은 실험 설정과 표시 통화도 해시에 포함한다. */
export function normalizeRevisionInput(input: ScenarioInput) {
  return {
    ...normalizeScenarioBase(input),
    displayCurrency: input.displayCurrency ?? null,
    exchangeRate: input.exchangeRate === undefined ? null : normalizeDecimal(input.exchangeRate),
    experiments: normalizeExperiments(input.experiments),
  }
}

/** 저장할 입력은 해시용 null 자리를 제외하고, 현재 입력 구조를 유지한다. */
export function normalizeStoredScenarioInput(input: ScenarioInput): ScenarioInput {
  const { throughput, budget, displayCurrency, exchangeRate, experiments, ...base } =
    normalizeRevisionInput(input)
  return {
    ...base,
    ...(throughput === null ? {} : { throughput }),
    ...(budget === null ? {} : { budget }),
    ...(displayCurrency === null ? {} : { displayCurrency }),
    ...(exchangeRate === null ? {} : { exchangeRate }),
    ...(experiments === null ? {} : { experiments }),
  }
}

function normalizeExperiments(experiments: ScenarioInput['experiments']) {
  if (experiments === undefined) return null
  return {
    ...(experiments.modelRouting === undefined
      ? {}
      : {
          modelRouting: {
            ...experiments.modelRouting,
            topShare: normalizeOptionalDecimal(experiments.modelRouting.topShare),
          },
        }),
    ...(experiments.contextReduction === undefined
      ? {}
      : {
          contextReduction: {
            ...experiments.contextReduction,
            reduction: normalizeOptionalDecimal(experiments.contextReduction.reduction),
          },
        }),
    ...(experiments.promptCaching === undefined
      ? {}
      : {
          promptCaching: {
            ...experiments.promptCaching,
            readShare: normalizeOptionalDecimal(experiments.promptCaching.readShare),
            writeShare: normalizeOptionalDecimal(experiments.promptCaching.writeShare),
          },
        }),
    ...(experiments.batchProcessing === undefined
      ? {}
      : {
          batchProcessing: {
            ...experiments.batchProcessing,
            share: normalizeOptionalDecimal(experiments.batchProcessing.share),
          },
        }),
    ...(experiments.commitment === undefined ? {} : { commitment: experiments.commitment }),
    ...(experiments.gpuOperations === undefined
      ? {}
      : {
          gpuOperations: {
            ...experiments.gpuOperations,
            utilization: normalizeOptionalDecimal(experiments.gpuOperations.utilization),
            headroomFactor: normalizeOptionalDecimal(experiments.gpuOperations.headroomFactor),
          },
        }),
  }
}

function normalizeOptionalDecimal(text: string): string {
  return text === '' ? text : normalizeDecimal(text)
}

function normalizePeriodValues(
  key: 'participationRates' | 'users',
  values: Readonly<Record<string, string>> | undefined,
) {
  return values === undefined
    ? {}
    : {
        [key]: Object.fromEntries(
          Object.entries(values).map(([periodId, value]) => [periodId, normalizeDecimal(value)]),
        ),
      }
}

function normalizeDemand(demand: ScenarioInput['workloads'][number]['demand']) {
  const entries = Object.entries(demand ?? {}).flatMap(([field, text]) =>
    text === undefined ? [] : [[field, normalizeDecimal(text)] as const],
  )
  return entries.length === 0 ? {} : { demand: Object.fromEntries(entries) }
}

function normalizeResponseTarget(target: ScenarioInput['workloads'][number]['responseTarget']) {
  return target === undefined
    ? {}
    : {
        responseTarget: {
          outputTokens: normalizeDecimal(target.outputTokens),
          completionSeconds: normalizeDecimal(target.completionSeconds),
        },
      }
}

function normalizeCurve(curve: NonNullable<ScenarioInput['throughput']>['curve']) {
  if (curve === undefined) return {}
  return {
    curve: curve
      .map((point) => ({
        interactivity: Decimal.parse(point.interactivity),
        tokensPerGpuPerMonth: normalizeDecimal(point.tokensPerGpuPerMonth),
      }))
      .toSorted((left, right) => left.interactivity.compare(right.interactivity))
      .map((point) => ({ ...point, interactivity: point.interactivity.toString() })),
  }
}

function normalizeBudget(budget: ScenarioInput['budget']) {
  if (budget === undefined) return null
  return budget.mode === 'total'
    ? { ...budget, total: normalizeDecimal(budget.total) }
    : {
        ...budget,
        periods: Object.fromEntries(
          Object.entries(budget.periods).map(([periodId, amount]) => [
            periodId,
            normalizeDecimal(amount),
          ]),
        ),
      }
}

/** 10진 문자열을 정규 문자열로 바꾼다. 예를 들어 '0.50'은 '0.5'가 된다. */
export function normalizeDecimal(text: string): string {
  return Decimal.parse(text).toString()
}
