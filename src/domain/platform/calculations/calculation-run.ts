import type { CalculationManifest } from './manifest'

export interface ComparisonBasis {
  readonly assumptionHash: string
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
