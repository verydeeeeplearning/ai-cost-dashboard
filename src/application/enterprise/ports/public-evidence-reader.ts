import type { EnterpriseSourceKind } from '@/domain/enterprise/context'
export type EnterprisePublicReferenceRequest =
  | { readonly kind: 'gpu_price'; readonly revisionId: string; readonly entryId: string }
  | { readonly kind: 'benchmark'; readonly revisionId: string; readonly curveId: string }
  | { readonly kind: 'exchange_rate'; readonly revisionId: string; readonly currency: string }
export interface EnterprisePublicReference {
  readonly kind: EnterprisePublicReferenceRequest['kind']
  readonly revisionId: string
  readonly itemId: string
  readonly sourceKind: EnterpriseSourceKind
  readonly sourceLocation: string
  readonly asOf: string
  readonly timestamps: {
    readonly retrievedAt: string | null
    readonly measuredAt: string | null
    readonly effectiveAt: string | null
    readonly publishedAt: string | null
  }
  readonly normalizedHash: string
  readonly parserVersion: string
  readonly rawBytesHash: null
  readonly syntheticDependency: false
  readonly rights: 'unconfirmed'
  readonly coverage: 'partial'
  readonly missingScope: string
  readonly conditions: Readonly<Record<string, string | number>>
  readonly values: Readonly<Record<string, string | readonly (readonly (string | number)[])[]>>
}
export interface EnterprisePublicEvidenceReader {
  readFixed(request: EnterprisePublicReferenceRequest): Promise<EnterprisePublicReference | null>
}
