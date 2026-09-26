import type { Result } from '@/application/errors'
import type { ScenarioRepository } from '@/application/ports/scenario-repository'

/** 저장한 시나리오를 삭제한다. 없는 시나리오는 SCENARIO_NOT_FOUND 결과를 반환한다. */
export class DeleteScenario {
  constructor(private readonly dependencies: { readonly scenarios: ScenarioRepository }) {}

  execute(id: string): Promise<Result<{ readonly id: string }>> {
    return this.dependencies.scenarios.delete(id)
  }
}
