import type { RequestContext } from '@/application/platform/request-context'
export interface PublicFixedFxReader {
  read(
    c: RequestContext,
    purpose: 'read' | 'process' | 'internal_report',
  ): Promise<{
    readonly revisionId: string
    readonly contentHash: string
    readonly rate: string
    readonly asOf: string
    readonly createdAt: string
    readonly referenceEvidence: {
      readonly id: string
      readonly payloadHash: string
      readonly normalizedHash: string
    }
  } | null>
}
