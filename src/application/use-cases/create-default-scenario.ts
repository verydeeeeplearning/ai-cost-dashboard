import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { runUseCase } from '@/application/scenario/prepare-scenario'
import { scopedReleaseOf } from '@/application/scenario/workload-set'

/**
 * 기준정보 릴리스의 기본값으로 모든 입력을 채운 시나리오를 만든다. 릴리스를 지정하지 않으면 기본 릴리스를,
 * 업무 묶음을 지정하지 않으면 릴리스의 첫 번째 업무 묶음을 사용한다.
 */
export class CreateDefaultScenario {
  constructor(private readonly dependencies: { readonly referenceData: ReferenceDataRepository }) {}

  execute(releaseId?: string, workloadSetId?: string): Promise<Result<ScenarioInput>> {
    return runUseCase(async () => {
      const { referenceData } = this.dependencies
      const release = await referenceData.getRelease(
        releaseId ?? (await referenceData.getDefaultReleaseId()),
      )
      return createDefaultScenario(scopedReleaseOf(release, workloadSetId))
    })
  }
}
