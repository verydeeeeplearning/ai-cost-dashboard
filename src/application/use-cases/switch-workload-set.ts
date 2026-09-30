import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { experimentsForWorkloadSet } from '@/application/scenario/experiment-settings'
import { runUseCase } from '@/application/scenario/prepare-scenario'
import { scopedReleaseOf } from '@/application/scenario/workload-set'

/**
 * 시나리오의 업무 묶음(견적 방식)을 바꾼다. 업무 조건, 기간별 직원 수, 선택 조합, 기준안은 새 묶음의 기본값으로
 * 바꾸고, 업무와 관계없는 단가 조건, 처리량 가정, 표시 통화와 환율은 유지한다. 예산은 기간 구성이 다른 묶음에
 * 적용할 수 없으므로, 제거한다. 또한 하드웨어 대안은 이전 묶음의 업무별 곡선이므로, 제거하고, 필요하면, 새 묶음의
 * 업무에 다시 적용한다. 실험 설정은 유지하되, 실험을 적용할 업무는 새 묶음에 있는 업무로 제한한다.
 */
export class SwitchWorkloadSet {
  constructor(private readonly dependencies: { readonly referenceData: ReferenceDataRepository }) {}

  execute(scenario: ScenarioInput, workloadSetId: string): Promise<Result<ScenarioInput>> {
    return runUseCase(async () => {
      const release = await this.dependencies.referenceData.getRelease(scenario.releaseId)
      const scoped = scopedReleaseOf(release, workloadSetId)
      const switched = createDefaultScenario(scoped)
      return {
        ...switched,
        pricingCondition: scenario.pricingCondition,
        ...(scenario.throughput === undefined ? {} : { throughput: scenario.throughput }),
        ...(scenario.displayCurrency === undefined
          ? {}
          : { displayCurrency: scenario.displayCurrency }),
        ...(scenario.exchangeRate === undefined ? {} : { exchangeRate: scenario.exchangeRate }),
        ...(scenario.experiments === undefined
          ? {}
          : {
              experiments: experimentsForWorkloadSet(
                scenario.experiments,
                scoped.workloads.map(({ id }) => id),
              ),
            }),
      }
    })
  }
}
