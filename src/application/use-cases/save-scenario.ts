import {
  MAX_SCENARIO_NAME_LENGTH,
  type SaveScenarioRequest,
  type SavedScenarioResultDto,
} from '@/application/dtos/scenario-library'
import { ApplicationError, valueOrThrow, type FieldIssue, type Result } from '@/application/errors'
import type { Clock } from '@/application/ports/clock'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { ScenarioRepository } from '@/application/ports/scenario-repository'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'

export interface SaveScenarioDependencies extends ScenarioDependencies {
  readonly scenarios: ScenarioRepository
  readonly clock: Clock
  readonly ids: IdGenerator
}

/**
 * 현재 시나리오에 이름을 붙여 저장한다. 계산과 같은 규칙으로 시나리오를 검사하므로, 불러올 수 없는 시나리오는
 * 저장하지 않는다. 같은 이름의 시나리오가 있으면 덮어쓰기를 고른 경우에만 같은 ID로 바꾸고, 고르지 않았으면
 * SCENARIO_NAME_TAKEN 결과를 반환한다. 결과의 replaced는 같은 이름의 시나리오를 실제로 바꿨는지다.
 */
export class SaveScenario {
  constructor(private readonly dependencies: SaveScenarioDependencies) {}

  execute(request: SaveScenarioRequest): Promise<Result<SavedScenarioResultDto>> {
    return runUseCase(async () => {
      const { scenarios, clock, ids } = this.dependencies
      const name = request.name.trim()
      const issues = nameIssues(name)
      if (issues.length > 0) {
        throw new ApplicationError('INVALID_SCENARIO', '시나리오 이름이 규칙을 벗어났다.', issues)
      }
      await prepareScenario(request.scenario, this.dependencies)
      const existing = valueOrThrow(await scenarios.list()).entries.find(
        (entry) => entry.name === name,
      )
      if (existing !== undefined && request.overwrite !== true) {
        throw new ApplicationError('SCENARIO_NAME_TAKEN', `같은 이름의 시나리오가 있다: ${name}`)
      }
      const saved = valueOrThrow(
        await scenarios.save({
          id: existing?.id ?? ids.next(),
          name,
          savedAt: clock.now(),
          scenario: request.scenario,
        }),
      )
      return Object.freeze({ ...saved, replaced: existing !== undefined })
    })
  }
}

function nameIssues(name: string): FieldIssue[] {
  if (name === '') {
    return [{ path: 'name', code: 'REQUIRED', message: '시나리오 이름을 입력해야 한다' }]
  }
  if (name.length > MAX_SCENARIO_NAME_LENGTH) {
    return [
      {
        path: 'name',
        code: 'TOO_LONG',
        message: `시나리오 이름은 ${MAX_SCENARIO_NAME_LENGTH}자 이하여야 한다`,
      },
    ]
  }
  return []
}
