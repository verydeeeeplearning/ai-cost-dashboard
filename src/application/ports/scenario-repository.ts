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

/** 저장한 시나리오 목록이다. 읽을 수 없는 저장 항목은 목록에서 빼고 개수만 알린다. */
export interface SavedScenarioList {
  /** 최근에 저장한 순서다. */
  readonly entries: readonly SavedScenarioSummary[]
  readonly corruptCount: number
}

/**
 * 시나리오를 저장한다. 저장소에 접근할 수 없으면 예외를 던지지 않고 STORAGE_UNAVAILABLE 결과를 반환하므로,
 * 저장에 실패해도 계산과 화면은 계속 동작한다. 없는 시나리오를 조회하거나 삭제하면 SCENARIO_NOT_FOUND 결과를
 * 반환한다.
 */
export interface ScenarioRepository {
  save(entry: SavedScenario): Promise<Result<SavedScenarioSummary>>
  get(id: string): Promise<Result<SavedScenario>>
  list(): Promise<Result<SavedScenarioList>>
  delete(id: string): Promise<Result<{ readonly id: string }>>
}
