export interface EnterpriseDocumentExtractionRequest {
  readonly bytes: Uint8Array
  readonly mimeType: string
  readonly expectedColumns: readonly string[]
  readonly mappingVersion: string
  readonly coverage: { readonly capturedPages: number; readonly totalPages: number | null }
}
export interface EnterpriseDocumentExtraction {
  readonly status: 'extracted' | 'manual_review_required'
  readonly rawBytesHash: string
  readonly normalizationHash: string | null
  readonly parserVersion: string
  readonly mappingVersion: string
  readonly columns: readonly string[]
  readonly rows: readonly Readonly<Record<string, string>>[]
  readonly completeness: 'complete' | 'partial' | 'unknown'
  readonly rejectedRows: readonly { readonly row: number; readonly reasonCode: string }[]
  readonly reasonCode: string | null
}
export interface EnterpriseDocumentExtractor {
  extract(input: EnterpriseDocumentExtractionRequest): Promise<EnterpriseDocumentExtraction>
}
