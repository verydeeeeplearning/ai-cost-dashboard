import { SCENARIO_SCHEMA_VERSION, type ScenarioInput } from '@/application/dtos/scenario-input'
import type { ReferenceRelease } from '@/application/reference-data/reference-release'

/** 기준정보 릴리스의 기본값으로 모든 항목을 채운 시나리오를 만든다. */
export function createDefaultScenario(release: ReferenceRelease): ScenarioInput {
  return {
    schemaVersion: SCENARIO_SCHEMA_VERSION,
    releaseId: release.releaseId,
    pricingCondition: release.defaults.pricingCondition,
    periods: release.periods.map((period) => ({
      periodId: period.periodId,
      employees: period.employees.value.toString(),
    })),
    workloads: release.workloads.map((workload) => ({
      workloadId: workload.id,
      requiredTier: workload.requiredTier.value,
      dataRequirement: workload.dataRequirement.value,
      participationRates: Object.fromEntries(
        Object.entries(workload.participationRates).map(([periodId, rate]) => [
          periodId,
          rate.value.toString(),
        ]),
      ),
    })),
    selection: { ...release.defaults.selection },
    baselineSelection: { ...release.defaults.baselineSelection },
  }
}
