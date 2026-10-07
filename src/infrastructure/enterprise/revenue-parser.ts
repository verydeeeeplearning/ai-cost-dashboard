import 'server-only'
import type { RevenueParser } from '@/application/enterprise/ports/revenue-parser'
import { PlatformError } from '@/application/platform/platform-errors'
import { revenueRowSchema } from '@/infrastructure/persistence/enterprise-observation-schema'
import { strictCsv } from './measurement-parser'
const columns = [
  'transactionKey',
  'transactionAt',
  'periodStart',
  'periodEnd',
  'timeZone',
  'currency',
  'gross',
  'discount',
  'refund',
  'recognized',
  'recognitionPolicy',
  'unit',
  'quantity',
]
export class EnterpriseRevenueParser implements RevenueParser {
  parse(bytes: Uint8Array, version: string): ReturnType<RevenueParser['parse']> {
    if (bytes.byteLength > 5 * 1024 * 1024) throw new PlatformError('INVALID_IMPORT')
    if (version === 'enterprise-revenue-json/1') {
      let rows: unknown
      try {
        rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      } catch {
        throw new PlatformError('INVALID_IMPORT')
      }
      if (!Array.isArray(rows) || rows.length > 10000) throw new PlatformError('INVALID_IMPORT')
      const parsed = revenueRowSchema.array().max(10000).safeParse(rows)
      if (!parsed.success) throw new PlatformError('INVALID_IMPORT')
      return { records: parsed.data, errors: [] }
    }
    if (version !== 'enterprise-revenue-csv/1')
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const csv = strictCsv(bytes),
      headers = csv.shift()
    if (
      !headers ||
      headers.length !== columns.length ||
      new Set(headers).size !== columns.length ||
      columns.some((c) => !headers.includes(c))
    )
      throw new PlatformError('INVALID_IMPORT')
    const records: ReturnType<RevenueParser['parse']>['records'][number][] = [],
      errors: ReturnType<RevenueParser['parse']>['errors'][number][] = []
    for (const [i, cells] of csv.entries()) {
      if (cells.length !== columns.length || cells.some((c) => /^[\s]*[=+@]/.test(c))) {
        errors.push({ sourceRecordKey: `row:${i + 2}`, code: 'INVALID_ROW' })
        continue
      }
      const { periodStart, periodEnd, timeZone, ...v } = Object.fromEntries(
        headers.map((h, j) => [h, cells[j]!]),
      )
      const parsed = revenueRowSchema.safeParse({
        ...v,
        servicePeriod: { start: periodStart, end: periodEnd, timeZone },
      })
      if (!parsed.success) {
        errors.push({ sourceRecordKey: `row:${i + 2}`, code: 'INVALID_ROW' })
        continue
      }
      records.push(parsed.data)
    }
    return { records, errors }
  }
}
