/** 계산에 사용한 고정 참조와 엔진 버전을 기록한다. */
export interface CalculationManifest {
  readonly scenarioRevisionId: string
  readonly catalogReleaseId: string
  readonly contractReleaseId: null
  readonly resolvedReferenceRevisionIds: readonly string[]
  readonly engineVersion: string
  readonly engineArtifactHash: string
  readonly exchangeRateRevisionId: string | null
  readonly valuationDate: string
  readonly projectionPolicy: 'constant_at_valuation'
  readonly inputHash: string | null
}
