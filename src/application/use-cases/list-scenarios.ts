import type { ScenarioLibraryDto } from '@/application/dtos/scenario-library'
import { valueOrThrow, type Result } from '@/application/errors'
import type { ScenarioRepository } from '@/application/ports/scenario-repository'
import { runUseCase } from '@/application/scenario/prepare-scenario'

/** 저장한 시나리오를 최근에 저장한 순서로 반환한다. 읽을 수 없는 저장 항목은 개수만 알린다. */
export class ListScenarios {
  constructor(private readonly dependencies: { readonly scenarios: ScenarioRepository }) {}

  execute(): Promise<Result<ScenarioLibraryDto>> {
    return runUseCase(async () => {
      const { entries, corruptCount } = valueOrThrow(await this.dependencies.scenarios.list())
      return {
        entries: entries.map(({ id, name, savedAt }) => ({ id, name, savedAt })),
        corruptCount,
      }
    })
  }
}
