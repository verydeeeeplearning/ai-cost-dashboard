import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { WorkloadRequirementRevision } from '@/domain/enterprise/workload-requirement'
import type {
  MeasurementDatasetRevision,
  MeasurementImport,
} from '@/domain/enterprise/measurement-dataset'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'

export interface MeasurementConfirmation {
  readonly revision: MeasurementDatasetRevision
  readonly expectedImportGeneration: number
  readonly validationHash: string
  readonly expectedRevisionId: string | null
  readonly expectedGeneration: number
  /** 확인 호출자는 현재 이용 조건 개정을 재조회합니다. 과거 저장 조건만 재사용하지 않습니다. */
  readonly currentRights: EnterpriseSourceRightsRevision
}
export interface EnterpriseMeasurementRepository {
  insertOutcomeDefinition(revision: OutcomeDefinitionRevision): Promise<void>
  getOutcomeDefinition(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<OutcomeDefinitionRevision | null>
  insertRequirement(revision: WorkloadRequirementRevision): Promise<void>
  getRequirement(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<WorkloadRequirementRevision | null>
  /** 실제 bytes에서 hash를 다시 계산하고 열람·저장 권리를 확인합니다. 중복 원문·매핑은 기존 ID를 반환합니다. */
  previewImport(
    record: MeasurementImport,
    rawBytes: Uint8Array,
  ): Promise<{ readonly importId: string; readonly created: boolean }>
  getImport(scope: EnterpriseScope, importId: string): Promise<MeasurementImport | null>
  validateImport(
    scope: EnterpriseScope,
    input: {
      readonly importId: string
      readonly expectedGeneration: number
      readonly mappingRevisionId: string
      readonly validationHash: string
    },
  ): Promise<boolean>
  rejectImport(
    scope: EnterpriseScope,
    input: { readonly importId: string; readonly expectedGeneration: number },
  ): Promise<boolean>
  confirmImport(scope: EnterpriseScope, input: MeasurementConfirmation): Promise<boolean>
  /** 같은 범위의 명시 이전 head를 대체합니다. 과거 dataset 개정·원문·평가는 변경하지 않습니다. */
  replaceDataset(scope: EnterpriseScope, input: MeasurementConfirmation): Promise<boolean>
  getDatasetRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<MeasurementDatasetRevision | null>
  currentDataset(
    scope: EnterpriseScope,
    datasetId: string,
  ): Promise<MeasurementDatasetRevision | null>
}
