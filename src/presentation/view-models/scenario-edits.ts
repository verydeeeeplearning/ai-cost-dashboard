import {
  DEMAND_PROFILE_FIELDS,
  type DemandProfileField,
  type ResponseTargetInput,
  type ScenarioInput,
  type ScenarioWorkloadInput,
} from '@/application/dtos/scenario-input'

/** 시나리오에서 비워 둘 수 있는 항목이다. 비우면 기준정보의 기본값으로 계산한다. */
type OptionalScenarioField = 'budget' | 'throughput' | 'displayCurrency' | 'exchangeRate'

/**
 * 시나리오의 선택 항목 하나를 바꾼 새 시나리오를 만든다. 값이 없으면 항목을 빼서 기본값으로 계산하게 한다.
 * 원래 시나리오는 바꾸지 않는다.
 */
export function withScenarioField<K extends OptionalScenarioField>(
  scenario: ScenarioInput,
  key: K,
  value: ScenarioInput[K] | undefined,
): ScenarioInput {
  const rest = Object.fromEntries(
    Object.entries(scenario).filter(([name]) => name !== key),
  ) as ScenarioInput
  return value === undefined ? rest : { ...rest, [key]: value }
}

/** 형식 5의 환율 개정 선택을 지운다(2C 6-4). 참조 선택의 다른 항목은 유지하고, 선택이 없으면 그대로 반환한다. */
export function withoutFxRevision(scenario: ScenarioInput): ScenarioInput {
  const references = scenario.references
  if (references === undefined) return scenario
  if (references.exchangeRateRevisionId === null && references.exchangeRate === undefined)
    return scenario
  const rest = Object.fromEntries(
    Object.entries(references).filter(([name]) => name !== 'exchangeRate'),
  ) as typeof references
  return { ...scenario, references: { ...rest, exchangeRateRevisionId: null } }
}

/**
 * 표시 통화를 바꾼 새 시나리오를 만든다. 기준정보 통화를 고르면 표시 통화 항목을 빼서 환산하지 않게 한다. 사용자 입력
 * 환율과 환율 개정 선택은 표시 통화마다 다르므로 표시 통화를 바꾸면 뺀다.
 */
export function withDisplayCurrency(
  scenario: ScenarioInput,
  currency: string,
  sourceCurrency: string,
): ScenarioInput {
  const withoutRate = withoutFxRevision(withScenarioField(scenario, 'exchangeRate', undefined))
  return withScenarioField(
    withoutRate,
    'displayCurrency',
    currency === sourceCurrency ? undefined : currency,
  )
}

/**
 * 표시 통화와 환율만 바꾼 새 시나리오를 만든다. 화면이 복사한 시나리오를 문맥 막대에서 바꾼 표시 설정과 맞출 때
 * 사용하며, 다른 입력은 화면의 값을 유지한다. 표시 설정이 같으면 원래 시나리오를 그대로 반환한다.
 */
export function withDisplaySettings(
  scenario: ScenarioInput,
  displayCurrency: string | undefined,
  exchangeRate: string | undefined,
): ScenarioInput {
  if (scenario.displayCurrency === displayCurrency && scenario.exchangeRate === exchangeRate) {
    return scenario
  }
  return withScenarioField(
    withScenarioField(scenario, 'displayCurrency', displayCurrency),
    'exchangeRate',
    exchangeRate,
  )
}

/**
 * 업무 하나의 수요 가정 항목을 바꾼 새 시나리오를 만든다. 값이 없으면 항목을 빼서 기준정보 값으로 계산하게 하고,
 * 남은 항목이 없으면 수요 가정 입력을 뺀다. 다른 업무와 원래 시나리오는 바꾸지 않는다.
 */
export function withDemandValue<T extends Pick<ScenarioInput, 'workloads'>>(
  scenario: T,
  workloadId: string,
  field: DemandProfileField,
  value: string | undefined,
): T {
  return withWorkloadEntry(scenario, workloadId, (entry) => withDemand(entry, field, value))
}

/**
 * 업무 하나의 응답 속도 목표 항목을 바꾼 새 시나리오를 만든다. 입력하지 않은 항목은 빈 값으로 두고,
 * 두 항목이 모두 비면 응답 속도 목표를 뺀다. 다른 업무와 원래 시나리오는 바꾸지 않는다.
 */
export function withResponseTarget<T extends Pick<ScenarioInput, 'workloads'>>(
  scenario: T,
  workloadId: string,
  field: keyof ResponseTargetInput,
  value: string,
): T {
  return withWorkloadEntry(scenario, workloadId, (entry) => {
    const target: ResponseTargetInput = {
      outputTokens: entry.responseTarget?.outputTokens ?? '',
      completionSeconds: entry.responseTarget?.completionSeconds ?? '',
      [field]: value,
    }
    const rest = withoutProperty(entry, 'responseTarget')
    return target.outputTokens === '' && target.completionSeconds === ''
      ? rest
      : { ...rest, responseTarget: target }
  })
}

function withWorkloadEntry<T extends Pick<ScenarioInput, 'workloads'>>(
  scenario: T,
  workloadId: string,
  change: (entry: ScenarioWorkloadInput) => ScenarioWorkloadInput,
): T {
  return {
    ...scenario,
    workloads: scenario.workloads.map((entry) =>
      entry.workloadId === workloadId ? change(entry) : entry,
    ),
  }
}

function withoutProperty(
  entry: ScenarioWorkloadInput,
  key: keyof ScenarioWorkloadInput,
): ScenarioWorkloadInput {
  return Object.fromEntries(
    Object.entries(entry).filter(([name]) => name !== key),
  ) as ScenarioWorkloadInput
}

function withDemand(
  entry: ScenarioWorkloadInput,
  field: DemandProfileField,
  value: string | undefined,
): ScenarioWorkloadInput {
  const demand = Object.fromEntries(
    DEMAND_PROFILE_FIELDS.flatMap((key) => {
      const text = key === field ? value : entry.demand?.[key]
      return text === undefined ? [] : [[key, text]]
    }),
  )
  const rest = withoutProperty(entry, 'demand')
  return Object.keys(demand).length === 0 ? rest : { ...rest, demand }
}
