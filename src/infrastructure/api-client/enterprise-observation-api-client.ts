import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  MeasurementImportViewDto,
  MeasurementDatasetViewDto,
  ObservationViewDto,
} from '@/application/enterprise/dtos/observations'
import type {
  Observations,
  MeasurementPreviewFields,
} from '@/application/enterprise/use-cases/observations'
import type { EvaluateEconomicValue } from '@/application/enterprise/use-cases/evaluate-economic-value'
import { enterpriseId, enterpriseCancellation } from './enterprise-path'
import { enterpriseLeafPath } from './enterprise-tca-api-client'
import { PlatformApiClient } from './platform-api-client'
import type { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'
export type MeasurementDatasetReadView = MeasurementDatasetViewDto & {
  readonly outcome: ReturnType<typeof summarizeOutcomeMeasurements>
}
type Confirm = Omit<Parameters<Observations['confirmMeasurement']>[1], 'scope' | 'importId'>
export class EnterpriseObservationApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  previewMeasurement(
    scope: EnterpriseScopeDto,
    input: {
      readonly fields: MeasurementPreviewFields
      readonly sourceText: string
      readonly sourceLocation: string
    },
    key: string,
    signal?: AbortSignal,
  ): Promise<MeasurementImportViewDto> {
    return this.api.request(enterpriseLeafPath(scope, 'measurement-imports'), {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey: key,
      ...enterpriseCancellation(signal),
    })
  }
  readImport(
    scope: EnterpriseScopeDto,
    importId: string,
    signal?: AbortSignal,
  ): Promise<MeasurementImportViewDto> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'measurement-imports')}/${enterpriseId(importId)}?dataMode=${scope.dataMode}`,
      enterpriseCancellation(signal),
    )
  }
  validateMeasurement(
    scope: EnterpriseScopeDto,
    importId: string,
    input: { readonly expectedGeneration: number; readonly mappingRevisionId: string },
    key: string,
    signal?: AbortSignal,
  ): Promise<Awaited<ReturnType<Observations['validateMeasurement']>>> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'measurement-imports')}/${enterpriseId(importId)}/validate`,
      {
        method: 'POST',
        body: { ...input, dataMode: scope.dataMode },
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
      },
    )
  }
  confirmMeasurement(
    scope: EnterpriseScopeDto,
    importId: string,
    input: Confirm,
    key: string,
    signal?: AbortSignal,
  ): Promise<MeasurementDatasetViewDto> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'measurement-imports')}/${enterpriseId(importId)}/confirm`,
      {
        method: 'POST',
        body: { ...input, dataMode: scope.dataMode },
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
      },
    )
  }
  rejectMeasurement(
    scope: EnterpriseScopeDto,
    importId: string,
    expectedGeneration: number,
    key: string,
    signal?: AbortSignal,
  ): Promise<Awaited<ReturnType<Observations['rejectMeasurement']>>> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'measurement-imports')}/${enterpriseId(importId)}/reject`,
      {
        method: 'POST',
        body: { expectedGeneration, dataMode: scope.dataMode },
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
      },
    )
  }
  async readDataset(
    scope: EnterpriseScopeDto,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<MeasurementDatasetReadView> {
    const view = await this.api.request<Omit<MeasurementDatasetReadView, 'generation'>>(
      `${enterpriseLeafPath(scope, 'measurement-datasets')}/${enterpriseId(revisionId)}?dataMode=${scope.dataMode}`,
      enterpriseCancellation(signal),
    )
    // GET는 고정 개정 번호를 반환합니다. 그 번호를 다음 정정 CAS generation으로 사용합니다.
    return { ...view, generation: view.revision.revisionNo }
  }
  async readDatasetHead(
    scope: EnterpriseScopeDto,
    datasetId: string,
    signal?: AbortSignal,
  ): Promise<MeasurementDatasetReadView> {
    const view = await this.api.request<Omit<MeasurementDatasetReadView, 'generation'>>(
      `${enterpriseLeafPath(scope, 'measurement-dataset-heads')}/${enterpriseId(datasetId)}?dataMode=${scope.dataMode}`,
      enterpriseCancellation(signal),
    )
    return { ...view, generation: view.revision.revisionNo }
  }
  evaluateEconomic(
    scope: EnterpriseScopeDto,
    input: Omit<Parameters<EvaluateEconomicValue['execute']>[1], 'scope'>,
    key: string,
    signal?: AbortSignal,
  ): Promise<Awaited<ReturnType<EvaluateEconomicValue['execute']>>> {
    return this.api.request(enterpriseLeafPath(scope, 'economic-evaluations'), {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey: key,
      ...enterpriseCancellation(signal),
    })
  }
  readEconomic(
    scope: EnterpriseScopeDto,
    runId: string,
    signal?: AbortSignal,
  ): Promise<ObservationViewDto> {
    return this.api.request(
      `${enterpriseLeafPath(scope, 'economic-evaluations')}/${enterpriseId(runId)}?dataMode=${scope.dataMode}`,
      enterpriseCancellation(signal),
    )
  }
}
