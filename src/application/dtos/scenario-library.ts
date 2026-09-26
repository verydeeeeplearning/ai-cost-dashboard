import type { ScenarioInput } from './scenario-input'

/** 시나리오 이름의 최대 글자 수다. 앞뒤 공백을 지운 뒤의 길이로 검사한다. */
export const MAX_SCENARIO_NAME_LENGTH = 100

export interface SavedScenarioSummaryDto {
  readonly id: string
  readonly name: string
  /** 저장 시각의 ISO 8601 문자열이다. */
  readonly savedAt: string
}

/**
 * 시나리오를 저장한 결과다. replaced는 같은 이름의 시나리오를 바꿨는지다. 덮어쓰기를 골랐어도 같은 이름의 시나리오가
 * 없으면(예를 들어 다른 탭에서 삭제) 새로 저장하므로 false다.
 */
export interface SavedScenarioResultDto extends SavedScenarioSummaryDto {
  readonly replaced: boolean
}

/** 저장한 시나리오 목록이다. 읽을 수 없는 저장 항목은 목록에서 빼고 개수만 알린다. */
export interface ScenarioLibraryDto {
  /** 최근에 저장한 순서다. */
  readonly entries: readonly SavedScenarioSummaryDto[]
  readonly corruptCount: number
}

export interface SaveScenarioRequest {
  readonly name: string
  readonly scenario: ScenarioInput
  /** true이면 같은 이름의 시나리오를 바꾼다. false이거나 없으면 같은 이름이 있을 때 저장하지 않는다. */
  readonly overwrite?: boolean
}

export interface LoadedScenarioDto extends SavedScenarioSummaryDto {
  readonly scenario: ScenarioInput
}
