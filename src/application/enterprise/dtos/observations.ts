import type { ObservationKind, ObservationRevision } from '@/domain/enterprise/observation-record'
import type {
  MeasurementImport,
  MeasurementDatasetRevision,
} from '@/domain/enterprise/measurement-dataset'
export type ObservationFields = ObservationRevision extends infer R
  ? R extends ObservationRevision
    ? Omit<
        R,
        | 'id'
        | 'entityId'
        | 'revisionNo'
        | 'parentRevisionId'
        | 'schemaVersion'
        | 'payloadHash'
        | 'createdAt'
        | 'createdBy'
        | 'organizationId'
        | 'dataMode'
      >
    : never
  : never
export interface ObservationViewDto {
  readonly recordKind: ObservationKind
  readonly revision: ObservationRevision
  readonly generation: number
  readonly sourceMode: 'synthetic' | 'customer_input'
}
export interface MeasurementImportViewDto {
  readonly import: MeasurementImport
  readonly outcomeConfirmed: boolean
  readonly syntheticDependency: boolean
}
export interface MeasurementDatasetViewDto {
  readonly revision: MeasurementDatasetRevision
  readonly generation: number
  readonly syntheticDependency: boolean
}
