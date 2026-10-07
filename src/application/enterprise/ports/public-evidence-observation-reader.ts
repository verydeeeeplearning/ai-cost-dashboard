import type { EnterprisePublicBenchmarkObservation } from '@/domain/enterprise/public-evidence-observation'
export interface EnterpriseFixedPublicObservations {
  readonly revisionId: string
  readonly sourceKind: 'public_benchmark'
  readonly syntheticDependency: false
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
