import type { CalculationManifest } from './manifest'

export interface ComparisonBasis {
  /** 생략한 과거 근거는 형식 1이다. 형식 2는 원본 수요·선택·가격·가정을 분리한다. */
  readonly basisVersion?: 1 | 2
  readonly selectionHash?: string
  readonly priceHash?: string
  /** 비가격 fingerprint다. 엔진 버전과 공개·계약 가격 버전 ID를 뺀 정규 계산 가정의 해시다. */
  readonly assumptionHash: string
  /**
   * 수요 fingerprint다. 비가격 fingerprint에서 선택 조합과 기준안을 뺀 해시다. 이 값이 같고 비가격 fingerprint가
   * 다르면 선택 조합만 바뀐 것이다. 2C 3-4 이전의 실행에는 없다.
   */
  readonly demandHash?: string
  readonly calculationCurrency: string
  readonly displayCurrency: string
  readonly workloadSetId: string
  readonly periods: readonly {
    readonly periodId: string
    readonly label: string
    readonly months: number
  }[]
  readonly workloadIds: readonly string[]
  readonly pricingCondition: string
  readonly selection: Readonly<Record<string, string>>
  readonly costScope: Readonly<
    Record<string, Readonly<Record<string, 'calculated' | 'bundled' | 'excluded'>>>
  >
}

/** 저장 입력에서 공통으로 확인한 사실이다. 다른 정의의 해시를 직접 비교하지 않는다. */
export interface ComparisonSemantics {
  readonly demand: string
  readonly selection: string
  readonly price: string
  readonly assumption: string
}

/** 실행의 결과 문서와 요약 타입은 애플리케이션의 읽기 모델로 채운다. */
export interface CalculationRun<TResult = unknown, TSummary = unknown> {
  readonly id: string
  readonly revisionId: string
  readonly calculationKey: string | null
  readonly calculationKind: 'report'
  readonly status: 'queued' | 'running' | 'completed' | 'failed'
  readonly completeness: 'complete' | 'incomplete' | null
  readonly manifest: CalculationManifest
  readonly resultDocument: TResult | null
  readonly resultSchemaVersion: number | null
  readonly resultHash: string | null
  readonly resultSummary: TSummary | null
  readonly comparisonBasis: ComparisonBasis | null
  readonly failureCode: string | null
  readonly durationMs: number
  readonly requestedBy: string
  readonly createdAt: Date
  readonly requestId: string
}
