import type { ResultDocumentDto } from '@/application/dtos/result-document'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { FixedEvaluationRunRef } from '@/domain/enterprise/alternative'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { CalculationManifest } from '@/domain/platform/calculations/manifest'

export type CalculationRunReference = Extract<
  FixedEvaluationRunRef,
  { readonly kind: 'calculation_run' }
>
export interface EnterpriseFixedCalculationReference {
  readonly ref: CalculationRunReference
  readonly document: ResultDocumentDto
  readonly manifest: CalculationManifest
  readonly dataReferences: readonly EnterpriseDataReference[]
  readonly classification:
    | {
        readonly status: 'classified'
        readonly dataMode: EnterpriseScope['dataMode']
        readonly syntheticDependency: boolean
        readonly reviewedBindingRevisionIds: readonly string[]
      }
    | { readonly status: 'unclassified'; readonly reasonCode: 'LEGACY_RUN_CLASSIFICATION_REQUIRED' }
}

/** 실제 저장 행·고정 manifest에서 범위와 보호 자료를 해석한다. 호출자 라벨은 권한 근거가 아니다. */
export interface EnterpriseFixedReferenceReader {
  readCalculationRun(
    scope: EnterpriseScope,
    ref: CalculationRunReference,
  ): Promise<EnterpriseFixedCalculationReference>
}
