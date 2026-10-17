import type { EnterprisePeriod } from '@/domain/enterprise/context'
export interface PublicMacroReferencePolicy {
  readonly fixed: {
    readonly revisionId: string
    readonly itemId: string
    readonly normalizedHash: string
  }
  readonly sourceMarker: string
  readonly rawBytesHash: string
  readonly sourceLocation: string
  readonly reportedValue: string
  readonly sourcePeriod: EnterprisePeriod
  readonly observationDate: '2024-11-28'
  readonly publicationDate: '2024-11-28'
}
export const PUBLIC_MACRO_METHOD = 'ecos-base-rate/1'
export const COMPANY_MACRO_METHOD = 'synthetic-company-macro-discount/1'
