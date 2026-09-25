import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'

export interface SavedScenario {
  readonly id: string
  readonly name: string
  /** 저장 시각의 ISO 8601 문자열이다. */
  readonly savedAt: string
  readonly scenario: ScenarioInput
}

export type SavedScenarioSummary = Omit<SavedScenario, 'scenario'>

/**
 * 시나리오를 저장한다. 저장소에 접근할 수 없으면 예외를 던지지 않고 STORAGE_UNAVAILABLE 결과를 반환하므로,
 * 저장에 실패해도 계산과 화면은 계속 동작한다.
 */
export interface ScenarioRepository {
  save(entry: SavedScenario): Promise<Result<SavedScenarioSummary>>
  get(id: string): Promise<Result<SavedScenario>>
  list(): Promise<Result<readonly SavedScenarioSummary[]>>
}
