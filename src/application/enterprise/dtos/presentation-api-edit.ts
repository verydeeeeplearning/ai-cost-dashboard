export interface PresentationApiEdit {
  readonly baselineModel: 'claude-haiku-4-5' | 'claude-sonnet-4-6'
  readonly comparisonModel: 'claude-haiku-4-5' | 'claude-sonnet-4-6'
  readonly requests: string
  readonly baselineInputTokens: string
  readonly comparisonInputTokens: string
  readonly outputTokens: string
  readonly cache: boolean
  readonly batch: boolean
}
export interface PresentationApiEditResult {
  readonly caseId: string
  readonly evaluationRunId: string
  readonly fingerprint: string
  readonly inputs: PresentationApiEdit
}
