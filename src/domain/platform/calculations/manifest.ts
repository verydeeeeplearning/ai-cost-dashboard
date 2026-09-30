/** 계산에 사용한 고정 참조와 엔진 버전을 기록한다. */
export interface CalculationManifest {
  readonly scenarioRevisionId: string
  /** 실제 계산 스냅숏 ID다. 계약 선택이면 계약 버전이다. */
  readonly catalogReleaseId: string
  /** 공개 기반 버전이다(2C 단계 3). 이 필드가 없는 구형 manifest는 catalogReleaseId를 공개 버전으로 읽는다. */
  readonly publicReleaseId?: string
  readonly contractReleaseId: string | null
  readonly resolvedReferenceRevisionIds: readonly string[]
  readonly engineVersion: string
  readonly engineArtifactHash: string
  readonly exchangeRateRevisionId: string | null
  readonly valuationDate: string
  readonly projectionPolicy: 'constant_at_valuation'
  readonly inputHash: string | null
}
