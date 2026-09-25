import type { DecisionQuestionTypeDto } from '@/application/dtos/decision-summary'
import type { ScenarioInput } from '@/application/dtos/scenario-input'

export const SHARE_STATE_VERSION = 1

export type ViewMode = 'review' | 'presentation'

/** 공유 링크로 복원하는 화면 상태다. 시나리오 입력과 조합 선택을 모두 포함한다. */
export interface ShareState {
  readonly version: typeof SHARE_STATE_VERSION
  readonly scenario: ScenarioInput
  readonly viewMode?: ViewMode
  readonly questionType?: DecisionQuestionTypeDto
}

export interface ShareStateCodec {
  encode(state: ShareState): string
  /**
   * 공유 문자열을 해석한다. 손상된 문자열은 SHARE_STATE_INVALID, 버전이 다르면 SHARE_STATE_VERSION_MISMATCH
   * 오류로 거부하며, 기본값으로 대체하지 않는다.
   */
  decode(text: string): ShareState
}
