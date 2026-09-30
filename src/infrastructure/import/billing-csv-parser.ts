import type { FieldIssue } from '@/application/errors'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  BILLING_FILE_FIELDS,
  REQUIRED_BILLING_FILE_FIELDS,
  type BillingColumnMap,
  type BillingFileField,
  type BillingFileParser,
  type ParsedBillingFile,
  type RawBillingRow,
} from '@/application/platform/ports/billing-file-parser'
import { CsvSyntaxError, isBlankRow, stripBom, tokenizeCsv } from './csv-tokenizer'

/** 실적 파일의 최대 크기(2MiB)다. 더 큰 자료는 파일을 나누어 입력한다. */
export const MAX_BILLING_FILE_BYTES = 2 * 1024 * 1024
/** 실적 파일의 최대 자료 행 수다. */
export const MAX_BILLING_FILE_ROWS = 5_000

/** 이메일, API 키, 비밀 값, 토큰, 비밀번호, 인증 머리글, 쿠키로 보이는 열은 입력하지 않는다(Task 7.9). */
const FORBIDDEN_COLUMN =
  /e-?mail|api[_ -]?key|apikey|secret|token|password|passwd|authorization|cookie|credential/i

const snakeCase = (field: string) => field.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase())
const COMMON_COLUMNS: ReadonlyMap<string, BillingFileField> = new Map(
  BILLING_FILE_FIELDS.map((field) => [snakeCase(field), field]),
)

const issue = (path: string, code: string, message: string): FieldIssue => ({ path, code, message })
function fileError(issues: readonly FieldIssue[]): PlatformError {
  return new PlatformError('INVALID_IMPORT', '실적 파일을 읽을 수 없다.', { fieldErrors: issues })
}

function decode(bytes: Uint8Array): string {
  if (bytes.byteLength > MAX_BILLING_FILE_BYTES)
    throw fileError([
      issue(
        'file',
        'FILE_TOO_LARGE',
        '2MiB 이하의 파일만 입력한다. 큰 자료는 기간을 나누어 입력한다.',
      ),
    ])
  try {
    return stripBom(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw fileError([issue('file', 'INVALID_ENCODING', 'UTF-8로 저장한 파일만 입력한다.')])
  }
}

const emptyValues = (): Record<BillingFileField, string> =>
  Object.fromEntries(BILLING_FILE_FIELDS.map((field) => [field, ''])) as Record<
    BillingFileField,
    string
  >

/**
 * 공통 실적 CSV의 엄격한 파서다(2C 7-1). UTF-8(BOM 허용)과 RFC 4180의 쉼표·따옴표·줄바꿈을 읽고, 실제 파일 줄 번호를
 * 유지한다. 공급업체 CSV는 열 대응(columnMap)으로 머리글을 공통 필드로 바꾼다. 개인정보·비밀 값으로 보이는 열은 대응과
 * 관계없이 파일 전체를 거부하고, 오류 정보에는 열 위치와 코드만 넣고 원문 값은 넣지 않는다.
 */
export class BillingCsvParser implements BillingFileParser {
  parse(input: {
    readonly bytes: Uint8Array
    readonly columnMap?: BillingColumnMap
  }): ParsedBillingFile {
    const content = decode(input.bytes)
    let records
    try {
      records = tokenizeCsv(content)
    } catch (error) {
      if (error instanceof CsvSyntaxError)
        throw fileError([issue(`row.${error.line}`, error.code, '닫히지 않은 따옴표가 있다.')])
      throw error
    }
    const headerIndex = records.findIndex((record) => !isBlankRow(record.cells))
    const header = records[headerIndex]
    if (header === undefined)
      throw fileError([issue('file', 'EMPTY_FILE', '머리글과 실적 행이 없다.')])
    const columns = columnsOf(header.cells, input.columnMap ?? {})
    const dataRows = records.slice(headerIndex + 1).filter((record) => !isBlankRow(record.cells))
    if (dataRows.length === 0)
      throw fileError([issue('file', 'EMPTY_FILE', '실적 행을 1개 이상 입력한다.')])
    if (dataRows.length > MAX_BILLING_FILE_ROWS)
      throw fileError([
        issue('file', 'TOO_MANY_ROWS', `실적은 ${MAX_BILLING_FILE_ROWS}행까지 입력한다.`),
      ])
    const rows: RawBillingRow[] = []
    const rowErrors: { rowNumber: number; code: 'COLUMN_COUNT' }[] = []
    for (const record of dataRows) {
      if (record.cells.length !== header.cells.length) {
        rowErrors.push({ rowNumber: record.line, code: 'COLUMN_COUNT' })
        continue
      }
      const values = emptyValues()
      columns.forEach((field, index) => {
        values[field] = (record.cells[index] ?? '').trim()
      })
      rows.push({ rowNumber: record.line, values })
    }
    return { rows, rowErrors }
  }
}

/** 머리글을 필드 순서로 바꾼다. 금지·알 수 없는·중복·누락 열은 파일 오류다. */
function columnsOf(header: readonly string[], columnMap: BillingColumnMap): BillingFileField[] {
  const mapping = new Map(
    Object.entries(columnMap).map(([source, field]) => [source.trim().toLowerCase(), field]),
  )
  const issues: FieldIssue[] = []
  const seen = new Set<BillingFileField>()
  const columns: BillingFileField[] = []
  header.forEach((raw, index) => {
    const name = raw.trim().toLowerCase()
    const mapped = mapping.get(name)
    const field =
      mapped !== undefined && (BILLING_FILE_FIELDS as readonly string[]).includes(mapped)
        ? mapped
        : COMMON_COLUMNS.get(name)
    if (FORBIDDEN_COLUMN.test(name)) {
      issues.push(
        issue(
          `column.${index + 1}`,
          'FORBIDDEN_COLUMN',
          '개인정보나 비밀 값 열은 입력하지 않는다.',
        ),
      )
    } else if (field === undefined) {
      issues.push(issue(`column.${index + 1}`, 'UNKNOWN_COLUMN', '알 수 없는 열이다.'))
    } else if (seen.has(field)) {
      issues.push(issue(snakeCase(field), 'DUPLICATE_COLUMN', '같은 열이 두 번 이상 있다.'))
    } else {
      seen.add(field)
      columns[index] = field
    }
  })
  for (const field of REQUIRED_BILLING_FILE_FIELDS)
    if (!seen.has(field)) issues.push(issue(snakeCase(field), 'MISSING_COLUMN', '필수 열이 없다.'))
  if (issues.length > 0) throw fileError(issues)
  return columns
}
