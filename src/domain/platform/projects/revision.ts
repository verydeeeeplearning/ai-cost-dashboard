/** 개정본의 입력 밖에서 관리하는 가정과 미확정 항목이다. */
export interface RevisionAssumptions {
  readonly owner: string
  readonly memo: string
  readonly openItems: readonly string[]
}

export type RevisionSource =
  'editor' | 'fork' | 'import' | 'share_link' | 'public_link_copy' | 'experiment'

/** 입력 DTO의 구조는 애플리케이션이 결정하고, 도메인은 불변 개정본의 연결 정보만 요구한다. */
export interface ScenarioRevision<TInput = unknown> {
  readonly id: string
  readonly scenarioId: string
  readonly number: number
  readonly parentRevisionId: string | null
  readonly input: TInput
  readonly inputSchemaVersion: number
  readonly inputHash: string
  readonly referenceReleaseId: string
  readonly note: string
  readonly assumptions: RevisionAssumptions
  readonly source: RevisionSource
  readonly createdBy: string
  readonly createdAt: Date
  readonly requestId: string
}
