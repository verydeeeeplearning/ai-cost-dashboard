import type { PresentationCaseContext } from './presentation-cases'

/** 로컬 화면 진입에 필요한 참조입니다. 금액·본문·권한 결과는 API에서 다시 읽습니다. */
export interface LocalPresentationBootstrap extends PresentationCaseContext {
  readonly dataMode: 'demo'
  readonly organizationName: string
  readonly caseId: string
  readonly evaluationRunId: string | null
  readonly expectedFingerprint?: string
}
