import type { ScenarioInput } from '@/application/dtos/scenario-input'

export const SHARE_STATE_VERSION = 1

export type ViewMode = 'review' | 'presentation'

/**
 * 공유 링크로 복원하는 화면 상태다. 시나리오 입력과 조합 선택을 모두 포함한다. 2C-H 이전 주소의 결정 질문 값
 * (questionType)은 요약 화면이 탭 없이 결론 1개를 표시하므로, 읽기만 하고, 폐기한다.
 */
export interface ShareState {
  readonly version: typeof SHARE_STATE_VERSION
  readonly scenario: ScenarioInput
  readonly viewMode?: ViewMode
}

export interface ShareStateCodec {
  /**
   * 공유 문자열을 만든다. 다시 해석할 수 없는 상태는 SHARE_STATE_INVALID, 길이 한도를 넘는 상태는
   * SHARE_STATE_TOO_LONG 오류로 거부한다.
   */
  encode(state: ShareState): string
  /**
   * 공유 문자열을 해석한다. 손상된 문자열은 SHARE_STATE_INVALID, 버전이 다르면 SHARE_STATE_VERSION_MISMATCH
   * 오류로 거부하며, 기본값으로 대체하지 않는다.
   */
  decode(text: string): ShareState
  /** 고정 성능 자료의 실제 공개 범위를 조회한 뒤 공유 문자열을 만든다. */
  encodePublic(state: ShareState): Promise<string>
  /** 공개 주소의 성능 참조를 현재 권한과 실제 발행 범위로 검증한다. */
  decodePublic(text: string): Promise<ShareState>
}
