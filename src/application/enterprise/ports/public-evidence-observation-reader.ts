import type { EnterprisePublicBenchmarkObservation } from '@/domain/enterprise/public-evidence-observation'
export interface EnterpriseFixedPublicObservations {
  readonly revisionId: string
  readonly sourceKind: 'public_benchmark'
  /** 실제 번들 reader는 false다. 별도 합성 adapter는 의존을 true로 표시해야 한다. */
  readonly syntheticDependency: boolean
  readonly rights: 'unconfirmed'
  readonly normalizedHash: string
  readonly rawBytesHash: null
  readonly retrievedAt: string
  readonly sourceLocation: string
  readonly rows: readonly EnterprisePublicBenchmarkObservation[]
  readonly reliabilitySample: {
    readonly hardware: string
    readonly date: string
    readonly n_success: number
    readonly total: number
  }
  readonly auditReference: {
    readonly sourceLocation: string
    readonly generatedAt: string
    readonly maxAgeDays: number
    readonly retrievedAt: string
  }
}
export interface EnterprisePublicObservationReader {
  readFixed(revisionId: string): Promise<EnterpriseFixedPublicObservations | null>
}
