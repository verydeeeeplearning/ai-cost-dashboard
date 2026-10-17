import { createHash } from 'node:crypto'

export const PERFORMANCE_QUERY_SIGNATURE_LIMIT = 512
export const PERFORMANCE_QUERY_PREVIEW_LIMIT = 1024
export interface PerformanceQuerySignature {
  readonly digest: string
  readonly preview: string
  readonly previewTruncated: boolean
  readonly count: number
}
export interface PerformanceQueryCounterSnapshot {
  readonly measurement: 'drizzle_logger_callback_count'
  /** 마지막 reset 이후 callback 수입니다. PostgreSQL wire SQL 전체 건수가 아닙니다. */
  readonly total: number
  readonly lifetimeTotal: number
  readonly retainedTotal: number
  readonly overflowStatementCount: number
  readonly retainedSignatureCount: number
  readonly retainedPreviewChars: number
  readonly topIncomplete: boolean
  readonly signatures: readonly PerformanceQuerySignature[]
}
export interface PerformanceQueryCounter {
  /** reset 이후에도 후퇴하지 않는 전체 logger callback 수입니다. */
  readonly total: number
  record(sql: string, parameters?: readonly unknown[]): void
  snapshot(): PerformanceQueryCounterSnapshot
  resetWindow(): void
  topSignatures(limit?: number): {
    readonly entries: readonly PerformanceQuerySignature[]
    readonly incomplete: boolean
    readonly overflowStatementCount: number
  }
}

/** 성능 시험 전용입니다. statement를 계수하며 금액·권리·실제 wire SQL을 판정하지 않습니다. */
export function createPerformanceQueryCounter(): PerformanceQueryCounter {
  const retained = new Map<string, PerformanceQuerySignature>()
  let total = 0,
    windowStart = 0,
    overflow = 0,
    previewChars = 0
  const signatures = () =>
    [...retained.values()]
      .map((value) => ({ ...value }))
      .sort((a, b) => b.count - a.count || (a.digest < b.digest ? -1 : a.digest > b.digest ? 1 : 0))
  return {
    get total() {
      return total
    },
    record(sql, _parameters) {
      if (total === Number.MAX_SAFE_INTEGER)
        throw new RangeError('계측 callback 수의 정밀도 상한을 초과했습니다.')
      total++
      const normalized = sql
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/\$\d+\b/g, '$?'),
        digest = createHash('sha256').update(normalized).digest('hex'),
        existing = retained.get(digest)
      if (existing) {
        retained.set(digest, { ...existing, count: existing.count + 1 })
      } else if (retained.size < PERFORMANCE_QUERY_SIGNATURE_LIMIT) {
        const preview = normalized.slice(0, PERFORMANCE_QUERY_PREVIEW_LIMIT)
        retained.set(digest, {
          digest,
          preview,
          previewTruncated: normalized.length > preview.length,
          count: 1,
        })
        previewChars += preview.length
      } else overflow++
    },
    snapshot() {
      const entries = signatures()
      return {
        measurement: 'drizzle_logger_callback_count',
        total: total - windowStart,
        lifetimeTotal: total,
        retainedTotal: entries.reduce((sum, entry) => sum + entry.count, 0),
        overflowStatementCount: overflow,
        retainedSignatureCount: retained.size,
        retainedPreviewChars: previewChars,
        topIncomplete: overflow > 0,
        signatures: entries,
      }
    },
    resetWindow() {
      windowStart = total
      retained.clear()
      overflow = 0
      previewChars = 0
    },
    topSignatures(limit = 20) {
      if (!Number.isInteger(limit) || limit < 1 || limit > PERFORMANCE_QUERY_SIGNATURE_LIMIT)
        throw new RangeError('top signature 한도는 1~512 정수여야 합니다.')
      return {
        entries: signatures().slice(0, limit),
        incomplete: overflow > 0,
        overflowStatementCount: overflow,
      }
    },
  }
}
