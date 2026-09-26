import type { ScenarioInput } from '@/application/dtos/scenario-input'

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
