import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseDocumentExtractor,
  EnterpriseDocumentExtractionRequest,
  EnterpriseDocumentExtraction,
} from '@/application/enterprise/ports/document-extraction'
import { tokenizeCsv, isBlankRow, stripBom } from '@/infrastructure/import/csv-tokenizer'
/** CSV의 실제 원문과 열 순서를 검증합니다. PDF/DOCX 배치를 추정하여 자동 확정하지 않습니다. */
export class EnterpriseDocumentExtractionAdapter implements EnterpriseDocumentExtractor {
  async extract(input: EnterpriseDocumentExtractionRequest): Promise<EnterpriseDocumentExtraction> {
    if (
      input.bytes.byteLength > 5242880 ||
      input.expectedColumns.length === 0 ||
      input.expectedColumns.length > 100 ||
      new Set(input.expectedColumns).size !== input.expectedColumns.length ||
      !input.mappingVersion ||
      !Number.isSafeInteger(input.coverage.capturedPages) ||
      input.coverage.capturedPages < 1 ||
      (input.coverage.totalPages !== null &&
        (!Number.isSafeInteger(input.coverage.totalPages) ||
          input.coverage.totalPages < input.coverage.capturedPages))
    )
      throw new PlatformError('VALIDATION_FAILED')
    const rawBytesHash = createHash('sha256').update(input.bytes).digest('hex')
    const base = {
      rawBytesHash,
      parserVersion: 'enterprise-csv/1',
      mappingVersion: input.mappingVersion,
      columns: [],
      rows: [],
      normalizationHash: null,
      completeness: 'unknown' as const,
      rejectedRows: [],
    }
    if (!['text/csv', 'text/plain'].includes(input.mimeType))
      return {
        ...base,
        status: 'manual_review_required',
        parserVersion: 'enterprise-document/manual-1',
        reasonCode: 'DOCUMENT_LAYOUT_REVIEW_REQUIRED',
      }
    let records: ReturnType<typeof tokenizeCsv>
    try {
      records = tokenizeCsv(stripBom(new TextDecoder('utf-8', { fatal: true }).decode(input.bytes)))
    } catch {
      return { ...base, status: 'manual_review_required', reasonCode: 'DOCUMENT_PARSE_FAILED' }
    }
    const header = records[0]?.cells ?? []
    if (
      header.length !== input.expectedColumns.length ||
      header.some((value, index) => value !== input.expectedColumns[index])
    )
      return {
        ...base,
        columns: header,
        status: 'manual_review_required',
        reasonCode: 'COLUMN_ORDER_CHANGED',
      }
    const rows: Readonly<Record<string, string>>[] = [],
      rejectedRows: { row: number; reasonCode: string }[] = []
    for (const record of records.slice(1)) {
      if (isBlankRow(record.cells)) continue
      if (record.cells.length !== header.length || record.cells.some((value) => !value.trim())) {
        rejectedRows.push({ row: record.line, reasonCode: 'ROW_FIELDS_INCOMPLETE' })
        continue
      }
      rows.push(Object.fromEntries(header.map((column, index) => [column, record.cells[index]!])))
    }
    const completeness: EnterpriseDocumentExtraction['completeness'] =
      rows.length === 0
        ? 'unknown'
        : rejectedRows.length > 0 ||
            input.coverage.totalPages === null ||
            input.coverage.totalPages !== input.coverage.capturedPages
          ? 'partial'
          : 'complete'
    const document = {
      columns: header,
      rows,
      mappingVersion: input.mappingVersion,
      completeness,
      rejectedRows,
    }
    return {
      ...base,
      ...document,
      status: 'extracted',
      normalizationHash: createHash('sha256').update(canonicalJson(document)).digest('hex'),
      reasonCode:
        rows.length === 0
          ? 'EMPTY_RESPONSE_NOT_MEASURED'
          : completeness === 'partial'
            ? 'PARTIAL_COVERAGE'
            : null,
    }
  }
}
