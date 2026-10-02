import {
  scenarioSchemaVersionOf,
  type ExperimentSettingsInput,
  type HardwareOptionInput,
  type ReferenceSelectionInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import { compareText } from '@/application/mappers/canonical-json'
import { Decimal } from '@/domain/value-objects/decimal'

/**
 * 2A 계산 키와 개정본 입력 해시가 공유하는 시나리오 입력의 정규 형태다. 하드웨어 대안이 없으면, 형식 3과 같은 형태이므로,
 * 하드웨어 대안이 없는 형식 4는 형식 3과 같은 계산 키를 만든다. 하드웨어 대안은 입력 순서를 유지한다. 화면의 대안
 * 순서가 입력 순서를 따르기 때문이다. 형식 5는 참조 선택을 포함하므로, 공개·계약 가격, 평가일, 환율, 성능 선택 중
 * 하나라도 다르면 계산 키가 다르다.
 */
export function normalizeScenarioBase(input: ScenarioInput) {
  const hardwareOptions = input.hardwareOptions ?? []
  const schemaVersion = scenarioSchemaVersionOf(input)
  const adoptedImprovements = normalizeAdoptedImprovements(input.adoptedImprovements)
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
    ...(input.references === undefined
      ? {}
      : { references: normalizeReferences(input.references) }),
    ...((input.apiOptions?.length ?? 0) === 0
      ? {}
      : {
          apiOptions: input
            .apiOptions!.map(({ id, modelId, sourceOptionId }) => ({ id, modelId, sourceOptionId }))
            .toSorted((left, right) => compareKey(left.id, right.id)),
        }),
    ...(adoptedImprovements === undefined ? {} : { adoptedImprovements }),
  }
}

/**
 * 성능 선택을 대안·업무 순서로 정렬하고 가동률을 정규 문자열로 바꾼다. 가동률이 10진수가 아니면 예외가 발생하고,
 * 저장 절차는 입력 검사를 실행해 필드 오류로 반환한다.
 */
function normalizeReferences(references: ReferenceSelectionInput): ReferenceSelectionInput {
  return {
    publicReleaseId: references.publicReleaseId,
    contractReleaseId: references.contractReleaseId,
    contractPolicy: references.contractPolicy,
    valuationDate: references.valuationDate,
    exchangeRateRevisionId: references.exchangeRateRevisionId,
    ...(references.exchangeRate === undefined
      ? {}
      : {
          exchangeRate: {
            rate: normalizeDecimal(references.exchangeRate.rate),
            asOf: references.exchangeRate.asOf,
            provider: references.exchangeRate.provider,
          },
        }),
    throughputSelections: references.throughputSelections
      .map((selection) => ({
        optionId: selection.optionId,
        workloadId: selection.workloadId,
        revisionId: selection.revisionId,
        utilization: normalizeDecimal(selection.utilization),
      }))
      .toSorted(
        (left, right) =>
          compareKey(left.optionId, right.optionId) ||
          compareKey(left.workloadId, right.workloadId) ||
          compareKey(left.revisionId, right.revisionId),
      ),
    // 공급업체 가격 선택은 입력한 경우에만 포함하므로, 선택이 없는 기존 입력의 계산 키는 바뀌지 않는다(2D 7-5).
    ...(references.vendorPriceSelections === undefined
      ? {}
      : {
          vendorPriceSelections: references.vendorPriceSelections
            .map(({ optionId, priceRevisionId }) => ({ optionId, priceRevisionId }))
            .toSorted(
              (left, right) =>
                compareKey(left.optionId, right.optionId) ||
                compareKey(left.priceRevisionId, right.priceRevisionId),
            ),
        }),
    ...((references.modelPerformanceSelections?.length ?? 0) === 0
      ? {}
      : {
          modelPerformanceSelections: references
            .modelPerformanceSelections!.map((row) => ({
              ...row,
              metricIds: row.metricIds.toSorted(compareKey),
            }))
            .toSorted(
              (left, right) =>
                compareKey(left.modelId, right.modelId) ||
                compareKey(left.snapshotId, right.snapshotId),
            ),
        }),
  }
}

/** 같은 값이면 0을 반환하는 문자열 비교다. 여러 키로 정렬할 때 앞 키가 같으면 다음 키를 비교한다. */
function compareKey(left: string, right: string): number {
  return left === right ? 0 : compareText(left, right)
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

/** 비활성 규칙은 채택하지 않는다. 같은 규칙·업무·수치의 표기 순서는 의미를 바꾸지 않는다. */
export function normalizeAdoptedImprovements(
  settings: ExperimentSettingsInput | undefined,
): ExperimentSettingsInput | undefined {
  const active = Object.fromEntries(
    Object.entries(settings ?? {}).filter(([, rule]) => rule?.enabled === true),
  )
  if (Object.keys(active).length === 0) return undefined
  const normalized = normalizeExperiments(active)!
  return Object.fromEntries(
    Object.entries(normalized).map(([key, rule]) => [
      key,
      'workloadIds' in rule
        ? { ...rule, workloadIds: rule.workloadIds.toSorted(compareKey) }
        : rule,
    ]),
  )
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
