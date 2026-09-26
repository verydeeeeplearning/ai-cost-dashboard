import type { LoadedScenarioDto } from '@/application/dtos/scenario-library'
import { valueOrThrow, type Result } from '@/application/errors'
import type { ScenarioRepository } from '@/application/ports/scenario-repository'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'

export interface LoadScenarioDependencies extends ScenarioDependencies {
  readonly scenarios: ScenarioRepository
}

/**
 * 저장한 시나리오를 불러온다. 저장한 뒤 기준정보나 계산 규칙이 바뀌었을 수 있으므로, 계산과 같은 규칙으로 검사를
 * 통과한 시나리오만 반환한다. 따라서 불러올 수 없는 시나리오가 현재 화면의 시나리오를 바꾸지 않는다.
 */
export class LoadScenario {
  constructor(private readonly dependencies: LoadScenarioDependencies) {}

  execute(id: string): Promise<Result<LoadedScenarioDto>> {
    return runUseCase(async () => {
      const saved = valueOrThrow(await this.dependencies.scenarios.get(id))
      await prepareScenario(saved.scenario, this.dependencies)
      return saved
    })
  }
}
