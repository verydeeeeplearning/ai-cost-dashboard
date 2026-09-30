import { z } from 'zod'
import type { FieldIssue } from '@/application/errors'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  PRICE_FILE_FIELDS,
  REQUIRED_PRICE_FILE_FIELDS,
  type ParsedPriceFile,
  type PriceFileField,
  type PriceFileRowError,
  type RawPriceRow,
  type ReferenceFileParser,
} from '@/application/platform/ports/reference-file-parser'
import { CsvSyntaxError, isBlankRow, stripBom, tokenizeCsv } from './csv-tokenizer'

/** 수동 가격 파일의 최대 크기(2MiB)다. */
export const MAX_PRICE_FILE_BYTES = 2 * 1024 * 1024
/** 수동 가격 파일의 최대 자료 행 수다. */
export const MAX_PRICE_FILE_ROWS = 5_000

/** 이메일, API 키, 비밀 값, 토큰, 비밀번호, 인증 머리글, 쿠키로 보이는 열은 입력하지 않는다(S17). */
const FORBIDDEN_COLUMN =
  /e-?mail|api[_ -]?key|apikey|secret|token|password|passwd|authorization|cookie|credential/i

const snakeCase = (field: string) => field.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase())
const CSV_COLUMNS: ReadonlyMap<string, PriceFileField> = new Map(
  PRICE_FILE_FIELDS.map((field) => [snakeCase(field), field]),
)

const text = z.string().max(2_000)
const conditionsSchema = z
  .object({
    batch: z.boolean().optional(),
    contextFrom: z.string().max(40).optional(),
    contextUntil: z.string().max(40).optional(),
    commitmentMonths: z.string().max(40).optional(),
    billingPeriod: z.string().max(40).optional(),
  })
  .strict()
const jsonPriceSchema = z
  .object({
    provider: text,
    channel: text,
    modelId: text,
    optionId: text.optional(),
    region: text.optional(),
    dimension: text,
    unitQuantity: text,
    rate: text,
    currency: text,
    effectiveFrom: text.optional(),
    effectiveUntil: text.optional(),
    sourceRef: text.optional(),
    conditions: conditionsSchema.optional(),
  })
  .strict()
const jsonDocumentSchema = z
  .object({
    formatVersion: z.literal(1),
    prices: z.array(z.unknown()).max(MAX_PRICE_FILE_ROWS),
  })
  .strict()

function fileError(issues: readonly FieldIssue[]): PlatformError {
  return new PlatformError('INVALID_IMPORT', '가격 파일을 읽을 수 없다.', { fieldErrors: issues })
}
const issue = (path: string, code: string, message: string): FieldIssue => ({ path, code, message })

function decode(bytes: Uint8Array): string {
  if (bytes.byteLength > MAX_PRICE_FILE_BYTES)
    throw fileError([issue('file', 'FILE_TOO_LARGE', '2MiB 이하의 파일만 입력한다.')])
  try {
    return stripBom(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw fileError([issue('file', 'INVALID_ENCODING', 'UTF-8로 저장한 파일만 입력한다.')])
  }
}

const emptyValues = (): Record<PriceFileField, string> =>
  Object.fromEntries(PRICE_FILE_FIELDS.map((field) => [field, ''])) as Record<
    PriceFileField,
    string
  >

/**
 * 수동 가격 파일의 엄격한 파서다. CSV는 snake_case 머리글(provider, channel, model_id 등)을 사용하고, 알 수 없는 열과
 * 금지 열이 있으면 파일 전체를 거부한다. JSON은 formatVersion 1의 prices 배열이며, 알 수 없는 필드와 숫자 형식의 값을
 * 거부한다. 오류 정보에는 열 이름과 위치만 넣고, 원문 값은 넣지 않는다.
 */
export class ReferencePriceFileParser implements ReferenceFileParser {
  parse(input: { readonly format: 'csv' | 'json'; readonly bytes: Uint8Array }): ParsedPriceFile {
    const content = decode(input.bytes)
    return input.format === 'csv' ? parseCsv(content) : parseJson(content)
  }
}

function parseCsv(content: string): ParsedPriceFile {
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
    throw fileError([issue('file', 'EMPTY_FILE', '머리글과 가격 행이 없다.')])
  const columns = columnsOf(header.cells)
  const dataRows = records.slice(headerIndex + 1).filter((record) => !isBlankRow(record.cells))
  if (dataRows.length > MAX_PRICE_FILE_ROWS)
    throw fileError([
      issue('file', 'TOO_MANY_ROWS', `가격은 ${MAX_PRICE_FILE_ROWS}행까지 입력한다.`),
    ])
  const rows: RawPriceRow[] = []
  const rowErrors: PriceFileRowError[] = []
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

/** 머리글을 필드 순서로 바꾼다. 금지·알 수 없는·중복·누락 열은 파일 오류다. */
function columnsOf(header: readonly string[]): PriceFileField[] {
  const issues: FieldIssue[] = []
  const seen = new Set<PriceFileField>()
  const columns: PriceFileField[] = []
  header.forEach((raw, index) => {
    const name = raw.trim().toLowerCase()
    const field = CSV_COLUMNS.get(name)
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
      issues.push(issue(field, 'DUPLICATE_COLUMN', '같은 열이 두 번 이상 있다.'))
    } else {
      seen.add(field)
    }
    if (field !== undefined) columns.push(field)
  })
  for (const field of REQUIRED_PRICE_FILE_FIELDS)
    if (!seen.has(field)) issues.push(issue(field, 'MISSING_COLUMN', '필수 열이 없다.'))
  if (issues.length > 0) throw fileError(issues)
  return columns
}

function parseJson(content: string): ParsedPriceFile {
  let value: unknown
  try {
    value = JSON.parse(content)
  } catch {
    throw fileError([issue('file', 'INVALID_JSON', 'JSON 형식이 아니다.')])
  }
  const document = jsonDocumentSchema.safeParse(value)
  if (!document.success)
    throw fileError([
      issue('file', 'UNSUPPORTED_FORMAT', 'formatVersion 1의 prices 배열만 입력한다.'),
    ])
  const issues: FieldIssue[] = []
  const rows: RawPriceRow[] = []
  document.data.prices.forEach((entry, index) => {
    const keys =
      entry !== null && typeof entry === 'object' ? Object.keys(entry as object) : ([] as string[])
    if (keys.some((key) => FORBIDDEN_COLUMN.test(key))) {
      issues.push(
        issue(
          `prices.${index + 1}`,
          'FORBIDDEN_COLUMN',
          '개인정보나 비밀 값 필드는 입력하지 않는다.',
        ),
      )
      return
    }
    const parsed = jsonPriceSchema.safeParse(entry)
    if (!parsed.success) {
      issues.push(issue(`prices.${index + 1}`, 'INVALID_ENTRY', '알 수 없는 필드나 형식이 있다.'))
      return
    }
    const { conditions, ...fields } = parsed.data
    const values = emptyValues()
    for (const [key, raw] of Object.entries(fields)) values[key as PriceFileField] = raw.trim()
    if (conditions !== undefined) {
      if (conditions.batch !== undefined) values.batch = String(conditions.batch)
      for (const key of [
        'contextFrom',
        'contextUntil',
        'commitmentMonths',
        'billingPeriod',
      ] as const)
        if (conditions[key] !== undefined) values[key] = conditions[key].trim()
    }
    rows.push({ rowNumber: index + 1, values })
  })
  if (issues.length > 0) throw fileError(issues)
  return { rows, rowErrors: [] }
}
