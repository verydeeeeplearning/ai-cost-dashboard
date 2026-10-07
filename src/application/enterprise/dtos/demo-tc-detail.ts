import type { EnterpriseCostValueDto } from './context'
export interface DemoTcFields {
  readonly basis: 'period_cost' | 'nominal_cash'
  readonly labor: string
  readonly training: string
  readonly requests: string
  readonly jointPercent: string
  readonly retryPercent: string
}
export interface DemoTcPreview {
  readonly fixtureId: 'DEMO-TC-DETAIL-r1'
  readonly fields: DemoTcFields
  readonly total: EnterpriseCostValueDto
  readonly unitCost: EnterpriseCostValueDto
  readonly uniqueResults: string
  readonly calls: string
  readonly missing: readonly string[]
  readonly rows: readonly {
    readonly key: string
    readonly name: string
    readonly cost: EnterpriseCostValueDto
    readonly included: boolean
    readonly recognition: string
  }[]
}
export interface DemoTechnicalEvidence {
  readonly snapshotId: string
  readonly contentHash: string
  readonly sourceName: string
  readonly retrievedAt: string
  readonly sourceUrl: string
  readonly curves: readonly {
    readonly id: string
    readonly model: string
    readonly hardware: string
    readonly framework: string
    readonly precision: string
    readonly date: string
    readonly inputLength: number | null
    readonly outputLength: number | null
    readonly benchmarkType: string
    readonly specDecoding: string
    readonly disaggregated: boolean
    readonly image: string | null
    readonly points: readonly {
      readonly response: string
      readonly throughput: string
      readonly concurrency: number
      readonly runUrl: string | null
    }[]
  }[]
}
