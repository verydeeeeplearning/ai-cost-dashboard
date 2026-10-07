import type { RevenueRow } from '@/domain/enterprise/revenue-dataset'
export interface RevenueParser {
  parse(
    bytes: Uint8Array,
    version: string,
  ): {
    readonly records: readonly RevenueRow[]
    readonly errors: readonly { readonly sourceRecordKey: string; readonly code: string }[]
  }
}
