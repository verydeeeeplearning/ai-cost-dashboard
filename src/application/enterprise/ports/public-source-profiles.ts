import type { EnterpriseScope } from '@/domain/enterprise/context'
export interface PublicSourceProfileContext extends EnterpriseScope {
  readonly caseId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly alternativeRevisionId: string
  readonly serviceId: string
}
export interface PublicSourceProfileReader {
  listFixed(
    input: PublicSourceProfileContext,
    method: 'synthetic-company-cloud-gpu/1' | 'synthetic-company-macro-discount/1',
  ): Promise<{
    readonly candidates: readonly {
      readonly id: string
      readonly payloadHash: string
      readonly createdAt: string
    }[]
    readonly limitReached: boolean
  }>
}
