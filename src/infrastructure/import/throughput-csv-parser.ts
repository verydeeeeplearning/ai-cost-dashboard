import { z } from 'zod'
import { ApplicationError, type FieldIssue } from '@/application/errors'
import {
  MEASUREMENT_FIELDS,
  type MeasurementField,
  type MeasurementRowError,
  type ParsedThroughputMeasurements,
  type ThroughputMeasurementParser,
  type ThroughputMeasurementRecord,
} from '@/application/ports/throughput-measurement-parser'

/** 읽을 수 있는 최대 글자 수(약 1MB)다. */
const MAX_FILE_LENGTH = 1_000_000
const MAX_DATA_ROWS = 1_000

/** 머리글 이름별 열이다. 앞뒤 공백을 지우고 소문자로 바꿔 찾는다. 목록에 없는 열은 무시한다. */
const HEADER_ALIASES: ReadonlyMap<string, MeasurementField> = new Map([
  ['model', 'model'],
  ['모델', 'model'],
  ['hardware', 'hardware'],
  ['하드웨어', 'hardware'],
  ['interactivity', 'interactivity'],
  ['응답 속도', 'interactivity'],
  ['tokens_per_second_per_gpu', 'tokensPerSecondPerGpu'],
  ['gpu당 처리량', 'tokensPerSecondPerGpu'],
  ['source', 'source'],
  ['출처', 'source'],
  ['measured_at', 'measuredAt'],
  ['측정일', 'measuredAt'],
])

const ROW_MESSAGES: Readonly<Record<string, string>> = {
  EMPTY: '값이 비어 있다',
  INVALID_DECIMAL: '0 이상의 10진 숫자가 아니다. 천 단위 쉼표 없이 입력한다',
  INVALID_DATE: 'YYYY-MM-DD 형식의 날짜가 아니다',
}

// 이슈 메시지에 오류 코드를 넣고, 행 오류로 바꿀 때 코드별 문구로 바꾼다.
const requiredText = z.string().min(1, 'EMPTY')
const decimalText = requiredText.regex(/^\d+(\.\d+)?$/, 'INVALID_DECIMAL')
const dateText = requiredText.regex(/^\d{4}-\d{2}-\d{2}$/, 'INVALID_DATE')

const rowSchema = z.object({
  model: requiredText,
  hardware: requiredText,
  interactivity: decimalText,
  tokensPerSecondPerGpu: decimalText,
  source: requiredText,
  measuredAt: dateText,
})

/**
 * 처리량 측정값 CSV 파일을 읽는다(RFC 4180). 머리글은 영문(model, hardware, interactivity,
 * tokens_per_second_per_gpu, source, measured_at)이나 한국어(모델, 하드웨어, 응답 속도, GPU당 처리량, 출처,
 * 측정일)로 쓴다. 행 번호는 머리글을 1행으로 센 CSV 행 번호이며, 빈 행도 센다.
 */
export class ThroughputCsvParser implements ThroughputMeasurementParser {
  parse(text: string): ParsedThroughputMeasurements {
    if (text.length > MAX_FILE_LENGTH) {
      throw fileError([issue('file', 'FILE_TOO_LARGE', '1MB 이하의 파일만 읽는다')])
    }
    const rows = tokenize(text.replace(/^﻿/, ''))
    const headerIndex = rows.findIndex((cells) => !isBlank(cells))
    const header = rows[headerIndex]
    if (header === undefined) {
      throw fileError([issue('file', 'EMPTY_FILE', '머리글과 측정값이 없다')])
    }
    const columns = columnsOf(header)
    const dataRows = rows
      .map((cells, index) => ({ cells, rowNumber: index + 1 }))
      .slice(headerIndex + 1)
      .filter(({ cells }) => !isBlank(cells))
    if (dataRows.length > MAX_DATA_ROWS) {
      throw fileError([issue('file', 'TOO_MANY_ROWS', `측정값은 ${MAX_DATA_ROWS}행까지 읽는다`)])
    }
    const records: ThroughputMeasurementRecord[] = []
    const errors: MeasurementRowError[] = []
    for (const { cells, rowNumber } of dataRows) {
      if (cells.length !== header.length) {
        errors.push({
          rowNumber,
          code: 'COLUMN_COUNT',
          message: `열 개수(${cells.length})가 머리글(${header.length})과 다르다`,
        })
        continue
      }
      const parsed = rowSchema.safeParse(
        Object.fromEntries(
          MEASUREMENT_FIELDS.map((field) => [field, (cells[columns[field]] ?? '').trim()]),
        ),
      )
      if (parsed.success) {
        records.push({ rowNumber, ...parsed.data })
      } else {
        errors.push(...rowErrorsOf(parsed.error, rowNumber))
      }
    }
    return { records, errors }
  }
}

/** 열 이름을 측정값 필드의 열 위치로 바꾼다. 필수 열이 없거나 같은 열이 두 번 있으면 파일 오류다. */
function columnsOf(header: readonly string[]): Readonly<Record<MeasurementField, number>> {
  const positions = new Map<MeasurementField, number[]>()
  header.forEach((name, index) => {
    const field = HEADER_ALIASES.get(name.trim().toLowerCase())
    if (field !== undefined) {
      positions.set(field, [...(positions.get(field) ?? []), index])
    }
  })
  const issues = MEASUREMENT_FIELDS.flatMap((field) => {
    const found = positions.get(field) ?? []
    if (found.length === 0) {
      return [issue(field, 'MISSING_COLUMN', `${field} 열이 없다`)]
    }
    return found.length > 1
      ? [issue(field, 'DUPLICATE_COLUMN', `${field} 열이 두 번 이상 있다`)]
      : []
  })
  if (issues.length > 0) {
    throw fileError(issues)
  }
  return Object.fromEntries(
    MEASUREMENT_FIELDS.map((field) => [field, positions.get(field)?.[0] ?? -1]),
  ) as Record<MeasurementField, number>
}

/** 열마다 첫 오류 하나만 행 오류로 바꾼다. 빈 값은 형식 오류를 함께 내지 않는다. */
function rowErrorsOf(error: z.ZodError, rowNumber: number): MeasurementRowError[] {
  const reported = new Set<MeasurementField>()
  return error.issues.flatMap((item) => {
    const field = MEASUREMENT_FIELDS.find((name) => name === item.path[0])
    if (field === undefined || reported.has(field)) {
      return []
    }
    reported.add(field)
    return [{ rowNumber, field, code: item.message, message: ROW_MESSAGES[item.message] ?? '' }]
  })
}

/**
 * CSV 문자열을 행과 칸으로 나눈다. 따옴표로 감싼 칸은 쉼표, 줄바꿈, 이중 따옴표("")를 값으로 읽는다.
 * 닫히지 않은 따옴표가 있으면 이후 행을 구분할 수 없으므로 파일 오류다.
 */
function tokenize(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let index = 0
  while (index < text.length) {
    const char = text.charAt(index)
    if (quoted) {
      if (char === '"' && text.charAt(index + 1) === '"') {
        cell += '"'
        index += 2
        continue
      }
      if (char === '"') {
        quoted = false
      } else {
        cell += char
      }
      index += 1
      continue
    }
    if (char === '"' && cell === '') {
      quoted = true
    } else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\r' || char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      if (char === '\r' && text.charAt(index + 1) === '\n') {
        index += 1
      }
    } else {
      cell += char
    }
    index += 1
  }
  if (quoted) {
    throw fileError([
      issue(`row.${rows.length + 1}`, 'UNTERMINATED_QUOTE', '닫히지 않은 따옴표가 있다'),
    ])
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

function isBlank(cells: readonly string[]): boolean {
  return cells.every((cell) => cell.trim() === '')
}

function issue(path: string, code: string, message: string): FieldIssue {
  return { path, code, message }
}

function fileError(issues: readonly FieldIssue[]): ApplicationError {
  return new ApplicationError(
    'INVALID_MEASUREMENT_FILE',
    '처리량 측정값 파일을 읽을 수 없다.',
    issues,
  )
}
