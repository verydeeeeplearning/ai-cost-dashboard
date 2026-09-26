import {
  DEMAND_PROFILE_FIELDS,
  type DemandProfileField,
  type ScenarioInput,
  type ScenarioWorkloadInput,
} from '@/application/dtos/scenario-input'

/** 시나리오에서 비워 둘 수 있는 항목이다. 비우면 기준정보의 기본값으로 계산한다. */
type OptionalScenarioField = 'budget' | 'throughput'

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

/**
 * 업무 하나의 수요 가정 항목을 바꾼 새 시나리오를 만든다. 값이 없으면 항목을 빼서 기준정보 값으로 계산하게 하고,
 * 남은 항목이 없으면 수요 가정 입력을 뺀다. 다른 업무와 원래 시나리오는 바꾸지 않는다.
 */
export function withDemandValue(
  scenario: ScenarioInput,
  workloadId: string,
  field: DemandProfileField,
  value: string | undefined,
): ScenarioInput {
  return {
    ...scenario,
    workloads: scenario.workloads.map((entry) =>
      entry.workloadId === workloadId ? withDemand(entry, field, value) : entry,
    ),
  }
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
  const rest = Object.fromEntries(
    Object.entries(entry).filter(([name]) => name !== 'demand'),
  ) as ScenarioWorkloadInput
  return Object.keys(demand).length === 0 ? rest : { ...rest, demand }
}
