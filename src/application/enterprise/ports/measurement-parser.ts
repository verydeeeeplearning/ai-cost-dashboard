import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import type { MeasurementKind } from '@/domain/enterprise/measurement-dataset'
export interface MeasurementParseResult {
  readonly records: readonly EnterpriseMeasurement[]
  readonly errors: readonly { readonly sourceRecordKey: string; readonly code: string }[]
}
export interface MeasurementParser {
  parse(bytes: Uint8Array, kind: MeasurementKind, version: string): MeasurementParseResult
}
