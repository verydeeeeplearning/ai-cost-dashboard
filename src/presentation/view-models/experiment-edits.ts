import {
  EXPERIMENT_SETTING_KEYS,
  type ExperimentKind,
  type ExperimentSettingsInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'

// 실험 설정을 바꾼 새 시나리오를 만든다. 원래 시나리오는 바꾸지 않는다. 실험 값의 기본값은 만들지 않으므로, 처음 켜는
// 실험의 입력 칸은 비워 둔다.

type SettingsOf = {
  readonly [K in ExperimentKind]: NonNullable<
    ExperimentSettingsInput[(typeof EXPERIMENT_SETTING_KEYS)[K]]
  >
}
type AnySettings = SettingsOf[ExperimentKind]

/** 업무를 골라 적용하는 실험이다. */
export const WORKLOAD_EXPERIMENT_KINDS: readonly ExperimentKind[] = [
  'model_routing',
  'context_reduction',
  'prompt_caching',
  'batch_processing',
]

/**
 * 실험을 켜거나 끈다. 처음 켜는 실험은 입력 칸을 비운 설정을 만들고, 업무를 고르는 실험은 적용할 수 있는 업무를 모두
 * 고른다. 끈 실험은 입력한 값과 업무 범위를 유지하므로 다시 켜면 같은 값으로 계산한다.
 */
export function withExperimentEnabled(
  scenario: ScenarioInput,
  kind: ExperimentKind,
  enabled: boolean,
  applicableWorkloadIds: readonly string[],
): ScenarioInput {
  return withSettings(scenario, kind, (current) => ({
    ...(current ?? emptySettings(kind, applicableWorkloadIds)),
    enabled,
  }))
}

/** 실험 설정의 입력 칸 하나를 바꾼다. 설정이 없는 실험은 끈 상태로 값만 기록한다. */
export function withExperimentValue(
  scenario: ScenarioInput,
  kind: ExperimentKind,
  field: string,
  value: string,
): ScenarioInput {
  return withSettings(scenario, kind, (current) => ({
    ...(current ?? { ...emptySettings(kind, []), enabled: false }),
    [field]: value,
  }))
}

/** 실험을 적용할 업무를 고르거나 뺀다. 고른 업무는 업무 순서로 정렬하고 한 번씩만 기록한다. */
export function withExperimentWorkload(
  scenario: ScenarioInput,
  kind: ExperimentKind,
  workloadId: string,
  checked: boolean,
  workloadOrder: readonly string[],
): ScenarioInput {
  return withSettings(scenario, kind, (current) => {
    const settings = current ?? { ...emptySettings(kind, []), enabled: false }
    if (!('workloadIds' in settings)) {
      return settings
    }
    const chosen = new Set(settings.workloadIds)
    if (checked) {
      chosen.add(workloadId)
    } else {
      chosen.delete(workloadId)
    }
    return {
      ...settings,
      workloadIds: [
        ...workloadOrder.filter((id) => chosen.has(id)),
        ...[...chosen].filter((id) => !workloadOrder.includes(id)),
      ],
    }
  })
}

/** 입력 칸을 비운 켠 실험 설정이다. */
function emptySettings(kind: ExperimentKind, workloadIds: readonly string[]): AnySettings {
  const scoped = { enabled: true, workloadIds: [...workloadIds] }
  switch (kind) {
    case 'model_routing':
      return { ...scoped, topShare: '', routedOptionId: '' }
    case 'context_reduction':
      return { ...scoped, reduction: '' }
    case 'prompt_caching':
      return { ...scoped, readShare: '', writeShare: '' }
    case 'batch_processing':
      return { ...scoped, share: '' }
    case 'commitment':
      return { enabled: true, pricingCondition: '' }
    case 'gpu_operations':
      return { enabled: true, utilization: '', headroomFactor: '' }
  }
}

/**
 * 실험 하나의 설정을 바꾼 새 시나리오를 만든다. 설정 항목의 이름은 실험 종류로 정하므로, 바꾼 설정은 같은 종류의
 * 설정이어야 한다.
 */
function withSettings(
  scenario: ScenarioInput,
  kind: ExperimentKind,
  update: (current: AnySettings | undefined) => AnySettings,
): ScenarioInput {
  const key = EXPERIMENT_SETTING_KEYS[kind]
  const experiments = scenario.experiments ?? {}
  const next = { ...experiments, [key]: update(experiments[key]) } as ExperimentSettingsInput
  return { ...scenario, experiments: next }
}
