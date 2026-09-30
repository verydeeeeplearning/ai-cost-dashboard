import {
  BASE_SCENARIO_SCHEMA_VERSION,
  type ScenarioInput,
  type ScenarioWorkloadInput,
} from '@/application/dtos/scenario-input'
import type {
  ScopedRelease,
  SourcedValue,
  WorkloadTemplate,
} from '@/application/reference-data/reference-release'
import type { Decimal } from '@/domain/value-objects/decimal'

/** 업무 묶음 하나를 적용한 기준정보의 기본값으로 모든 항목을 채운 시나리오를 만든다. */
export function createDefaultScenario(release: ScopedRelease): ScenarioInput {
  return {
    schemaVersion: BASE_SCENARIO_SCHEMA_VERSION,
    releaseId: release.releaseId,
    workloadSetId: release.workloadSet.id,
    pricingCondition: release.defaults.pricingCondition,
    periods: release.periods.map((period) => ({
      periodId: period.periodId,
      employees: period.employees.value.toString(),
    })),
    workloads: release.workloads.map((workload) => ({
      workloadId: workload.id,
      requiredTier: workload.requiredTier.value,
      dataRequirement: workload.dataRequirement.value,
      ...audienceOf(workload),
    })),
    selection: { ...release.defaults.selection },
    baselineSelection: { ...release.defaults.baselineSelection },
  }
}

/** 업무의 기간별 사용자 수 기준값이다. 업무별 사용자 수 또는 참여율 중 기준정보에 있는 값을 사용한다. */
function audienceOf(
  workload: WorkloadTemplate,
): Pick<ScenarioWorkloadInput, 'participationRates' | 'users'> {
  return 'users' in workload
    ? { users: textsOf(workload.users) }
    : { participationRates: textsOf(workload.participationRates) }
}

function textsOf(values: Readonly<Record<string, SourcedValue<Decimal>>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).map(([periodId, { value }]) => [periodId, value.toString()]),
  )
}
