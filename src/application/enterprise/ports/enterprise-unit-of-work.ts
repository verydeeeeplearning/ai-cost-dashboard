import type { DecisionRolePhaseBindingReader } from './decision-role-phase-bindings'
import type { RegisteredPublicSelectionReader } from './registered-public-selection-reader'
import type { DecisionCostScopeBindingReader } from './decision-cost-scope-bindings'
import type { ContractRecognitionPolicyRepository } from './contract-recognition-policy-repository'
import type { PaymentClassificationRepository } from './payment-classification-repository'
import type { DecisionModelCostAccessReader } from '@/application/tca/ports/decision-model-cost-access'
import type {
  DecisionServiceQualityBindingReader,
  DecisionServiceQualityBindingRepository,
} from './decision-service-quality-bindings'
import type {
  DecisionAnalysisModelReader,
  DecisionAnalysisModelRepository,
} from './decision-analysis-models'
import type { OperatingRepository } from './operating-repository'
import type { PublicEconomicInputReader } from './public-economic-references'
import type { PublicElectricityCostAccess } from './public-electricity-cost-access'
import type { PublicFixedFxReader } from './public-fixed-fx'
import type { PublicGpuCostAccess } from './public-gpu-cost-access'
import type { PublicSourceProfileReader } from './public-source-profiles'
import type {
  DecisionAnalysisJobReader,
  DecisionAnalysisJobRepository,
} from './decision-analysis-jobs'
import type {
  ProviderOfferingReader,
  ProviderOfferingRepository,
} from '@/application/providers/ports/provider-offering-repository'
import type { LegacyPlanReplayReader } from '@/application/tca/ports/legacy-plan-replay-reader'
import type { LegacyPlanProjectionRepository } from '@/application/tca/ports/legacy-plan-projection-repository'
import type { TransactionalPorts, UnitOfWork } from '@/application/platform/ports/unit-of-work'
import type {
  EnterpriseCurrentReadAccessReader,
  EnterpriseCurrentWriteAccessReader,
} from './current-access-reader'
import type { BusinessServiceRepository } from './business-service-repository'
import type { OrganizationalUnitReferenceRepository } from './organizational-unit-references'
import type { DecisionCaseRepository } from './decision-case-repository'
import type { EnterpriseEvaluationRepository } from './enterprise-evaluation-repository'
import type { EnterpriseFixedReferenceReader } from './fixed-reference-reader'
import type { EnterpriseMeasurementRepository } from './measurement-repository'
import type { CostLedgerRepository } from '@/application/tca/ports/cost-ledger-repository'
import type { TcaEvaluationRepository } from '@/application/tca/ports/tca-evaluation-repository'
import type {
  EnterpriseInvestmentReadPorts,
  EnterpriseInvestmentWritePorts,
} from './investment-unit-of-work'
import type { EnterpriseEvidenceRepository } from './evidence-repository'
import type { EnterpriseEvidenceWriteContext } from './evidence-unit-of-work'
import type { DecisionTargetReader } from './decision-target-reader'
import type { SupportChargeRepository } from '@/application/tca/ports/support-charge-repository'
import type {
  DecisionWorkflowReader,
  DecisionWorkflowRepository,
} from './decision-workflow-repository'
import type { DecisionFactReader, DecisionFactRepository } from './decision-fact-repository'
import type { DecisionFactImpactReader } from './decision-fact-impact-reader'
import type {
  DecisionServiceInputSnapshotReader,
  DecisionServiceInputSnapshotRepository,
} from './decision-service-input-snapshots'
import type {
  DecisionFeedMappingReader,
  DecisionFeedMappingRepository,
} from './decision-feed-mapping-repository'
import type {
  DecisionFeedSyncRunReader,
  DecisionFeedSyncRunRepository,
} from './decision-feed-sync-runs'

/** 읽기 snapshot에는 감사·멱등 완료·개정 저장 포트를 제공하지 않는다. */
export interface EnterpriseReadPorts extends EnterpriseInvestmentReadPorts {
  readonly organizationalUnits?: Pick<OrganizationalUnitReferenceRepository, 'getById'>
  readonly registeredPublicSelections?: RegisteredPublicSelectionReader
  readonly rolePhaseBindings?: DecisionRolePhaseBindingReader
  readonly paymentClassifications?: Pick<PaymentClassificationRepository, 'getById' | 'list'>
  readonly decisionModelCostAccess?: DecisionModelCostAccessReader
  readonly qualityBindings?: DecisionServiceQualityBindingReader
  readonly publicEconomicInputs?: PublicEconomicInputReader
  readonly publicElectricityCostAccess?: PublicElectricityCostAccess
  readonly publicFixedFx?: PublicFixedFxReader
  readonly publicGpuCostAccess?: PublicGpuCostAccess
  readonly publicSourceProfiles?: PublicSourceProfileReader
  readonly costScopeBindings?: DecisionCostScopeBindingReader
  readonly analysisModels?: DecisionAnalysisModelReader
  readonly operations?: Pick<
    OperatingRepository,
    'getById' | 'getRevision' | 'list' | 'listRevisions' | 'validateSources'
  >
  readonly analysisJobs?: DecisionAnalysisJobReader
  readonly inputSnapshots?: DecisionServiceInputSnapshotReader
  readonly factImpacts?: DecisionFactImpactReader
  readonly feedSyncRuns?: DecisionFeedSyncRunReader
  readonly feedMappings?: DecisionFeedMappingReader
  readonly facts?: DecisionFactReader
  readonly workflow?: DecisionWorkflowReader
  readonly providerOfferings?: ProviderOfferingReader
  readonly contractRecognitionPolicies?: Pick<ContractRecognitionPolicyRepository, 'getRevision'>
  readonly supportCharges?: Pick<
    SupportChargeRepository,
    'getPolicy' | 'getPolicyRevision' | 'getCalculation' | 'findByOutputLine'
  >
  readonly legacyPlanReplay?: LegacyPlanReplayReader
  readonly legacyPlanProjections?: Pick<
    LegacyPlanProjectionRepository,
    'getById' | 'requireCurrentProcessing' | 'requireCurrentReporting' | 'requiredAccessReferences'
  >
  readonly decisionTargets?: DecisionTargetReader
  readonly tcaEvaluations: Pick<TcaEvaluationRepository, 'getById' | 'findByInputHash'>
  readonly evidence: Pick<
    EnterpriseEvidenceRepository,
    | 'getSource'
    | 'getSourceRevision'
    | 'getSourceControl'
    | 'getSourceState'
    | 'getRightsRevision'
    | 'getCapture'
    | 'getEvidence'
    | 'readFixedEvidenceBinding'
    | 'readCaptureBytes'
    | 'requireCurrentRights'
  >
  readonly costLedgers: Pick<
    CostLedgerRepository,
    | 'getLedger'
    | 'getBoundaryRevision'
    | 'getCostLineRevision'
    | 'getLedgerRevision'
    | 'readFxReference'
    | 'readPriceReference'
    | 'readChargeConversion'
    | 'validateProviderInputs'
    | 'validateDecisionFactInputs'
    | 'validateLegacyServiceMappings'
    | 'validateEconomicEvents'
  >
  readonly fixedReferences: EnterpriseFixedReferenceReader
  readonly measurements: Pick<
    EnterpriseMeasurementRepository,
    | 'getOutcomeDefinition'
    | 'getRequirement'
    | 'getImport'
    | 'getDatasetRevision'
    | 'currentDataset'
  >
  readonly cases: Pick<
    DecisionCaseRepository,
    | 'list'
    | 'getById'
    | 'getRevision'
    | 'listRevisions'
    | 'getAlternativeRevision'
    | 'listAlternativeRevisions'
  >
  readonly evaluations: Pick<
    EnterpriseEvaluationRepository,
    | 'getById'
    | 'getWorkflowById'
    | 'getSupplyChainById'
    | 'listSupplyChainByCase'
    | 'listWorkflowByCase'
    | 'listByCaseRevision'
    | 'listDecisionEvaluationOptions'
    | 'getDecisionRecord'
    | 'getCurrentDecisionRecord'
  >
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly services: Pick<
    BusinessServiceRepository,
    | 'getById'
    | 'list'
    | 'getRevision'
    | 'listRevisions'
    | 'getProjectWorkload'
    | 'getWorkloadBindings'
    | 'getWorkloadBindingRevision'
    | 'listWorkloadBindingRevisions'
  >
}

export interface EnterpriseTransactionalPorts
  extends TransactionalPorts, EnterpriseInvestmentWritePorts, EnterpriseEvidenceWriteContext {
  readonly organizationalUnits?: OrganizationalUnitReferenceRepository
  readonly registeredPublicSelections?: RegisteredPublicSelectionReader
  readonly paymentClassifications?: PaymentClassificationRepository
  readonly decisionModelCostAccess?: DecisionModelCostAccessReader
  readonly qualityBindings?: DecisionServiceQualityBindingRepository
  readonly publicEconomicInputs?: PublicEconomicInputReader
  readonly publicElectricityCostAccess?: PublicElectricityCostAccess
  readonly publicFixedFx?: PublicFixedFxReader
  readonly publicGpuCostAccess?: PublicGpuCostAccess
  readonly publicSourceProfiles?: PublicSourceProfileReader
  readonly costScopeBindings?: DecisionCostScopeBindingReader
  readonly analysisModels?: DecisionAnalysisModelRepository
  readonly operations?: OperatingRepository
  readonly analysisJobs?: DecisionAnalysisJobRepository
  readonly inputSnapshots?: DecisionServiceInputSnapshotRepository
  readonly feedSyncRuns?: DecisionFeedSyncRunRepository
  readonly feedMappings?: DecisionFeedMappingRepository
  readonly facts?: DecisionFactRepository
  readonly workflow?: DecisionWorkflowRepository
  readonly providerOfferings?: ProviderOfferingRepository
  readonly contractRecognitionPolicies?: ContractRecognitionPolicyRepository
  readonly supportCharges?: SupportChargeRepository
  readonly legacyPlanReplay?: LegacyPlanReplayReader
  readonly legacyPlanProjections?: LegacyPlanProjectionRepository
  readonly decisionTargets?: DecisionTargetReader
  readonly tcaEvaluations: TcaEvaluationRepository
  readonly costLedgers: CostLedgerRepository
  readonly fixedReferences: EnterpriseFixedReferenceReader
  readonly measurements: EnterpriseMeasurementRepository
  readonly cases: DecisionCaseRepository
  readonly evaluations: EnterpriseEvaluationRepository
  readonly currentAccess: EnterpriseCurrentWriteAccessReader
  readonly services: BusinessServiceRepository
}

export interface EnterpriseUnitOfWork extends UnitOfWork<EnterpriseTransactionalPorts> {
  readGroup?<T>(
    work: (unitOfWork: EnterpriseUnitOfWork) => Promise<T>,
    options?: { readonly queryPlanKey: string },
  ): Promise<T>
  readSnapshot<T>(work: (tx: EnterpriseReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T>
}
