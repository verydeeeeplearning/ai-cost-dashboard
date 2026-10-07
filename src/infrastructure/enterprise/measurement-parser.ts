import 'server-only'
import type {
  MeasurementParser,
  MeasurementParseResult,
} from '@/application/enterprise/ports/measurement-parser'
import type { MeasurementKind } from '@/domain/enterprise/measurement-dataset'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseMeasurementSchema } from '@/infrastructure/persistence/enterprise-measurement-schema'
export const MEASUREMENT_JSON_VERSION = 'enterprise-measurement-json/1'
export const MEASUREMENT_CSV_VERSION = 'enterprise-measurement-csv/1'
/** RFC4180에 따라 따옴표·쉼표·줄바꿈을 처리하며 수식·압축·추가 열을 실행하지 않습니다. */
export function strictCsv(bytes: Uint8Array): string[][] {
  if (
    bytes.byteLength > 5 * 1024 * 1024 ||
    (bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes[0] === 0x1f && bytes[1] === 0x8b)
  )
    throw new PlatformError('INVALID_IMPORT')
  let source: string
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '')
  } catch {
    throw new PlatformError('INVALID_IMPORT')
  }
  if (source.includes('\0')) throw new PlatformError('INVALID_IMPORT')
  const rows: string[][] = []
  let row: string[] = [],
    cell = '',
    quoted = false,
    closed = false
  const push = () => {
    if (cell.length > 10000) throw new PlatformError('INVALID_IMPORT')
    row.push(cell)
    cell = ''
    closed = false
  }
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!
    if (quoted) {
      if (c === '"') {
        if (source[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          quoted = false
          closed = true
        }
      } else cell += c
      continue
    }
    if (c === '"') {
      if (cell || closed) throw new PlatformError('INVALID_IMPORT')
      quoted = true
    } else if (c === ',') push()
    else if (c === '\r' || c === '\n') {
      push()
      rows.push(row)
      row = []
      if (c === '\r' && source[i + 1] === '\n') i++
      if (rows.length > 10001) throw new PlatformError('INVALID_IMPORT')
    } else {
      if (closed) throw new PlatformError('INVALID_IMPORT')
      cell += c
    }
    if (cell.length > 10000) throw new PlatformError('INVALID_IMPORT')
  }
  if (quoted) throw new PlatformError('INVALID_IMPORT')
  if (cell || row.length || closed) {
    push()
    rows.push(row)
  }
  if (rows.length > 10001) throw new PlatformError('INVALID_IMPORT')
  return rows
}
const common = [
  'sourceRecordKey',
  'serviceId',
  'definitionRevisionId',
  'populationId',
  'periodStart',
  'periodEnd',
  'timeZone',
  'occurredAt',
]
const columns: Record<MeasurementKind, string[]> = {
  labor: [
    ...common,
    'phase',
    'roleId',
    'economicEventId',
    'valueStatus',
    'quantity',
    'unit',
    'reasonCode',
  ],
  outcome: [
    ...common,
    'evaluationStage',
    'outcomeId',
    'attemptNo',
    'status',
    'qualityPassed',
    'sloPassed',
    'jointBasis',
    'acceptedDraft',
  ],
  quality: [
    ...common,
    'evaluationStage',
    'populationCount',
    'eligibleCount',
    'missingCount',
    'qualityPassedCount',
    'sloPassedCount',
    'jointPassedCount',
    'jointBasis',
    'sampleMethod',
  ],
}
const boolean = (v: string | undefined) =>
  v === '' ? null : v === 'true' ? true : v === 'false' ? false : v
export class EnterpriseMeasurementParser implements MeasurementParser {
  parse(bytes: Uint8Array, kind: MeasurementKind, version: string): MeasurementParseResult {
    if (bytes.byteLength > 5 * 1024 * 1024) throw new PlatformError('INVALID_IMPORT')
    if (version === MEASUREMENT_JSON_VERSION) {
      let source: unknown
      try {
        source = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      } catch {
        throw new PlatformError('INVALID_IMPORT')
      }
      if (!Array.isArray(source) || source.length > 10000) throw new PlatformError('INVALID_IMPORT')
      const parsed = enterpriseMeasurementSchema.array().max(10000).safeParse(source)
      if (!parsed.success || parsed.data.some((row) => row.kind !== kind))
        throw new PlatformError('INVALID_IMPORT')
      return { records: parsed.data, errors: [] }
    }
    if (version !== MEASUREMENT_CSV_VERSION) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const csv = strictCsv(bytes),
      header = csv.shift()
    if (
      !header ||
      header.length !== columns[kind].length ||
      new Set(header).size !== header.length ||
      columns[kind].some((c) => !header.includes(c))
    )
      throw new PlatformError('INVALID_IMPORT')
    const records: MeasurementParseResult['records'][number][] = [],
      errors: MeasurementParseResult['errors'][number][] = []
    for (const [index, cells] of csv.entries()) {
      const key = `row:${index + 2}`
      if (cells.length !== header.length) {
        errors.push({ sourceRecordKey: key, code: 'COLUMN_COUNT' })
        continue
      }
      if (cells.some((c) => /^[\s]*[=+@]/.test(c) || /^[\s]*-[^0-9]/.test(c))) {
        errors.push({ sourceRecordKey: key, code: 'FORMULA_CELL' })
        continue
      }
      const c = Object.fromEntries(header.map((h, i) => [h, cells[i]!]))
      const { periodStart, periodEnd, timeZone, ...rest } = c
      const base: Record<string, unknown> = {
        ...rest,
        kind,
        period: { start: periodStart, end: periodEnd, timeZone },
      }
      let value: unknown = base
      if (kind === 'labor') {
        const { valueStatus, quantity, unit, reasonCode, ...fields } = base
        value = {
          ...fields,
          value:
            valueStatus === 'known'
              ? { status: 'known', quantity, unit }
              : { status: valueStatus, reasonCode },
        }
      } else if (kind === 'outcome')
        value = {
          ...base,
          attemptNo: Number(c.attemptNo),
          qualityPassed: boolean(c.qualityPassed),
          sloPassed: boolean(c.sloPassed),
          acceptedDraft: boolean(c.acceptedDraft),
        }
      else
        value = {
          ...base,
          qualityPassedCount: c.qualityPassedCount || null,
          sloPassedCount: c.sloPassedCount || null,
          jointPassedCount: c.jointPassedCount || null,
        }
      const parsed = enterpriseMeasurementSchema.safeParse(value)
      if (!parsed.success) {
        errors.push({ sourceRecordKey: key, code: 'INVALID_ROW' })
        continue
      }
      records.push(parsed.data)
    }
    return { records, errors }
  }
}
