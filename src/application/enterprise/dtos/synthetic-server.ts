import type { ScenarioInput7 } from '@/application/tca/documents'
import type { MeasurementPreviewFields } from '@/application/enterprise/use-cases/observations'
export interface SyntheticServerBootstrap {
  readonly scenario: ScenarioInput7
  readonly measurement: {
    readonly fields: MeasurementPreviewFields
    readonly sourceText: string
    readonly sourceLocation: string
  }
  readonly serviceId: string
  readonly costLedgerRevisionId: string
  readonly valueRevisionIds: readonly string[]
}
