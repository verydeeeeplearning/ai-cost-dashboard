import type { SyntheticServerBootstrap } from '@/application/enterprise/dtos/synthetic-server'
import type { BusinessServiceViewDto } from '@/application/enterprise/dtos/services'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
} from '@/application/enterprise/dtos/decisions'
import type { OperatingEditFields } from '@/application/enterprise/use-cases/enterprise-operations'
import type { OutcomeDefinitionFields } from '@/application/enterprise/use-cases/service-outcomes'
import type {
  ContractFields,
  ResourceFields,
  PortfolioFields,
} from '@/application/enterprise/use-cases/investments'
import type { EnterpriseWire } from '@/infrastructure/api-client/enterprise-wire'
import type { WorkloadServerSource } from '@/infrastructure/api-client/enterprise-workload-mapping-api-client'
export interface ServerWorkspaceBootstrap extends SyntheticServerBootstrap {
  readonly billingObservation?: {
    readonly definition: import('@/domain/enterprise/outcome-definition').OutcomeDefinitionRevision
    readonly measurement: SyntheticServerBootstrap['measurement']
    readonly examples: Readonly<
      Record<import('@/domain/enterprise/measurement-dataset').MeasurementKind, string>
    >
    readonly valueFields: Extract<
      import('@/application/enterprise/dtos/observations').ObservationFields,
      { recordKind: 'value_claim' }
    >
  }

  readonly customerPublicReferences?: readonly {
    readonly reference: import('@/domain/enterprise/customer-review').CustomerReviewPublicReference
    readonly fixed: import('@/application/enterprise/ports/public-evidence-reader').EnterprisePublicReference
  }[]
  readonly customerMaterials?: {
    readonly serviceId: string
    readonly period: import('@/domain/enterprise/context').EnterprisePeriod
    readonly candidates: readonly {
      readonly label: string
      readonly reference: import('@/domain/enterprise/customer-review-materials').CustomerReviewMaterialReference
    }[]
  }

  readonly billing?: Omit<
    import('@/domain/enterprise/billing-scope-mapping').BillingMappingFields,
    'admissionIds' | 'rowRules'
  >

  readonly publicApi?: {
    readonly releaseId: string
    readonly bindings: readonly import('@/infrastructure/api-client/enterprise-public-price-api-client').PublicApiEvidenceBinding[]
  }
  readonly ledgerDraft: import('@/infrastructure/api-client/enterprise-tca-ledger-api-client').TcaServerLedgerDraft
  readonly operatingService: BusinessServiceViewDto
  readonly operatingFields: EnterpriseWire<
    Extract<OperatingEditFields, { kind: 'operating_model' }>
  >
  readonly operatingPriceReference: {
    readonly releaseId: string
    readonly asOf: string
    readonly sourceRef: string
    readonly verification: string
  }
  readonly definitionFields: OutcomeDefinitionFields
  readonly decisionFields: DecisionCaseFieldsDto
  readonly decision: DecisionCaseViewDto
  readonly projectId: string
  readonly scenarioRevisionId: string
  readonly mappingEvidence: import('@/application/enterprise/dtos/workload-mapping').WorkloadBindingFields['evidence']
  readonly workloadSource: WorkloadServerSource
  readonly resourceFields: EnterpriseWire<ResourceFields>
  readonly contractFields: EnterpriseWire<ContractFields>
  readonly portfolioFields: EnterpriseWire<PortfolioFields>
}
export {
  serverScreenNames,
  type ServerScreenId,
} from '@/presentation/enterprise/server-screen-definitions'
