import { createSyntheticCompanyRolePhaseReadPorts } from '@/infrastructure/enterprise/synthetic-company-role-phase-read-ports'
import { createDecisionCostScopeReadPorts } from '@/infrastructure/enterprise/decision-cost-scope-read-ports'
import type { FixedDecisionRolePhaseBinding } from '@/application/enterprise/dtos/decision-role-phase-binding'
import type { EnterprisePeriod, EnterpriseScope } from '@/domain/enterprise/context'
import type { RequestContext } from '@/application/platform/request-context'
import { createReadonlyQuerySnapshot, type ReadonlyQueryPlan } from './readonly-query-snapshot'
import { DrizzleContractRecognitionPolicyRepository } from './repositories/contract-recognition-policy-repository'
import { DrizzlePaymentClassificationRepository } from './repositories/payment-classification-repository'
import { DrizzleLegacyPlanReplayReader } from './repositories/legacy-plan-replay-reader'
import { DrizzleLegacyPlanProjectionRepository } from './repositories/legacy-plan-projection-repository'
import 'server-only'
import { DrizzleProviderOfferingRepository } from './repositories/provider-offering-repository'
import { sql } from 'drizzle-orm'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { DrizzleAuditLog } from './repositories/audit-log'
import { DrizzleIdempotencyStore } from './repositories/idempotency-store'
import { DrizzleEnterpriseCurrentAccessReader } from './repositories/enterprise-current-access-reader'
import type { PlatformDatabase } from './repositories/platform-database'
import { DrizzleBusinessServiceRepository } from './repositories/business-service-repository'
import { DrizzleDecisionCaseRepository } from './repositories/decision-case-repository'
import { DrizzleEnterpriseEvaluationRepository } from './repositories/enterprise-evaluation-repository'
import { DrizzleEnterpriseFixedReferenceReader } from './repositories/enterprise-fixed-reference-reader'
import { DrizzleEnterpriseMeasurementRepository } from './repositories/enterprise-measurement-repository'
import { DrizzleCostLedgerRepository } from './repositories/tca-ledger-repository'
import { DrizzleEnterpriseResourceRepository } from './repositories/enterprise-resource-repository'
import { DrizzleEnterpriseCommercialContractRepository } from './repositories/enterprise-commercial-contract-repository'
import { DrizzleEnterprisePortfolioRepository } from './repositories/enterprise-portfolio-repository'
import { DrizzleEnterpriseBudgetLinkRepository } from './repositories/enterprise-budget-link-repository'
import { DrizzleEnterpriseEvidenceRepository } from './repositories/enterprise-evidence-repository'
import { DrizzleEnterpriseEvidenceAccessReader } from './repositories/enterprise-evidence-access-reader'
import { DrizzleEnterpriseInvestmentPlanRepository } from './repositories/enterprise-investment-plan-repository'
import { DrizzleTcaEvaluationRepository } from './repositories/tca-evaluation-repository'
import { DrizzleDecisionTargetReader } from './repositories/decision-target-reader'
import { DrizzleSupportChargeRepository } from './repositories/support-charge-repository'
import { classifyDatabaseError } from './errors'
import { DrizzleDecisionWorkflowRepository } from './repositories/decision-workflow-repository'
import { DrizzleDecisionFactRepository } from './repositories/decision-fact-repository'
import { DrizzleDecisionFactImpactReader } from './repositories/decision-fact-impact-reader'
import { DrizzleDecisionServiceInputSnapshotRepository } from './repositories/decision-service-input-snapshots'
import { DrizzleDecisionFeedMappingRepository } from './repositories/decision-feed-mapping-repository'
import { DrizzleDecisionFeedSyncRunRepository } from './repositories/decision-feed-sync-run-repository'
import { DrizzleDecisionAnalysisJobRepository } from './repositories/decision-analysis-job-repository'
import { DrizzleDecisionAnalysisModelRepository } from './repositories/decision-analysis-model-repository'
import { DrizzleDecisionServiceQualityBindingRepository } from './repositories/decision-service-quality-binding-repository'
import { DrizzleEnterpriseOperatingRepository } from './repositories/enterprise-operating-repository'
import { DrizzlePublishedPublicEconomicBindingReader } from './repositories/published-public-economic-binding-reader'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { ManifestPublicEconomicRegistry } from './repositories/manifest-public-economic-registry'
import { DecisionModelCostAccess } from '@/infrastructure/enterprise/decision-model-cost-access'
import { HydrateDecisionSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-sensitivity'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { PublishedDecisionAnalysisLaborInputs } from '@/infrastructure/enterprise/published-decision-analysis-labor-inputs'
import { PublishedDecisionAnalysisPublicInputs } from '@/infrastructure/enterprise/published-decision-analysis-public-inputs'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { createPublicElectricityCostAccess } from '@/infrastructure/enterprise/public-electricity-cost-access'
import { createPublicSourceProfileReadPorts } from './public-source-profile-read-ports'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createPublicFixedFxReadPorts } from './public-fixed-fx-read-ports'
import { createPublicGpuCostAccess } from '@/infrastructure/enterprise/public-gpu-cost-access'
import { createRegisteredPublicSelectionReadPorts } from './registered-public-selection-read-ports'
import { DrizzleOrganizationalUnitReferenceRepository } from './repositories/organizational-unit-reference-repository'

function withDecisionModelAccess<T extends EnterpriseReadPorts>(
  ports: T,
  unitOfWork: EnterpriseUnitOfWork,
): T {
  const deps = { unitOfWork, hasher: new NodeSha256Hasher(), ids: new CryptoIdGenerator() }
  const combined: T = {
    ...ports,
    decisionModelCostAccess: new DecisionModelCostAccess({
      ports: () => combined,
      hydrator: new HydrateDecisionSensitivity({
        ...deps,
        decisions: new EnterpriseDecisions({
          ...deps,
          capabilities: enterpriseCapabilities({}),
          publicObservations: new FixedEnterprisePublicObservationReader(),
        }),
        publicReferences: new PublishedDecisionAnalysisPublicInputs(unitOfWork),
        publicLaborReferences: new PublishedDecisionAnalysisLaborInputs(unitOfWork),
      }),
    }),
  }
  return combined
}

export interface EnterpriseRolePhaseReadExtensions {
  readonly readRolePhaseBindingInSnapshot: (
    context: RequestContext,
    pin: EnterpriseScope & {
      serviceId: string
      period: EnterprisePeriod
      operatingRevisionId: string
      operatingHash: string
    },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ) => Promise<FixedDecisionRolePhaseBinding | null>
}
function withRolePhaseBindings<T extends EnterpriseReadPorts>(
  ports: T,
  extension?: EnterpriseRolePhaseReadExtensions,
  db?: PlatformDatabase,
): T {
  const publicFixedFx = db ? createPublicFixedFxReadPorts(ports, db) : ports.publicFixedFx
  const combined: T = {
    ...ports,
    ...(publicFixedFx ? { publicFixedFx } : {}),
    publicGpuCostAccess: createPublicGpuCostAccess({
      ...ports,
      ...(publicFixedFx ? { publicFixedFx } : {}),
    }),
    publicElectricityCostAccess: createPublicElectricityCostAccess(ports),
    costScopeBindings: createDecisionCostScopeReadPorts(ports, new NodeSha256Hasher()),
    rolePhaseBindings: extension
      ? {
          read: (context, scope, input, purpose) =>
            extension.readRolePhaseBindingInSnapshot(
              context,
              { ...scope, ...input },
              ports,
              purpose,
            ),
        }
      : createSyntheticCompanyRolePhaseReadPorts(ports, new NodeSha256Hasher()),
  }
  return combined
}
/** 호출자가 연 transaction에 포트를 결합한다. 이 함수는 새 transaction을 열지 않는다. */
export function createEnterpriseReadPorts(
  db: PlatformDatabase,
  now?: () => string,
  unitOfWork?: EnterpriseUnitOfWork,
  rolePhaseExtension?: EnterpriseRolePhaseReadExtensions,
): EnterpriseReadPorts {
  const analysisModels = new DrizzleDecisionAnalysisModelRepository(db)
  const analysisJobs = new DrizzleDecisionAnalysisJobRepository(db)
  const feedSyncRuns = new DrizzleDecisionFeedSyncRunRepository(db)
  const feedMappings = new DrizzleDecisionFeedMappingRepository(db)
  const facts = new DrizzleDecisionFactRepository(db)
  const workflow = new DrizzleDecisionWorkflowRepository(db)
  const supportCharges = new DrizzleSupportChargeRepository(db)
  const legacyPlanProjections = new DrizzleLegacyPlanProjectionRepository(db)
  const access = new DrizzleEnterpriseCurrentAccessReader(db)
  const services = new DrizzleBusinessServiceRepository(db)
  const cases = new DrizzleDecisionCaseRepository(db)
  const evaluations = new DrizzleEnterpriseEvaluationRepository(db)
  const measurements = new DrizzleEnterpriseMeasurementRepository(db)
  const costLedgers = new DrizzleCostLedgerRepository(db, false, supportCharges)
  const tcaEvaluations = new DrizzleTcaEvaluationRepository(db)
  const resources = new DrizzleEnterpriseResourceRepository(db)
  const portfolios = new DrizzleEnterprisePortfolioRepository(db)
  const evidence = new DrizzleEnterpriseEvidenceRepository(db)
  const commercialContracts = new DrizzleEnterpriseCommercialContractRepository(db, false, evidence)
  const investmentPlans = new DrizzleEnterpriseInvestmentPlanRepository(db, false, evidence)
  const budgetLinks = new DrizzleEnterpriseBudgetLinkRepository(db, false, evidence)
  const recognition = new DrizzleContractRecognitionPolicyRepository(db)
  const paymentClassifications = new DrizzlePaymentClassificationRepository(db)
  const providers = new DrizzleProviderOfferingRepository(db)
  const common: EnterpriseReadPorts = {
    organizationalUnits: new DrizzleOrganizationalUnitReferenceRepository(db),
    registeredPublicSelections: createRegisteredPublicSelectionReadPorts(db),
    publicSourceProfiles: createPublicSourceProfileReadPorts(db),
    qualityBindings: new DrizzleDecisionServiceQualityBindingRepository(db),
    publicEconomicInputs: new ManifestPublicEconomicRegistry(
      db,
      new PublishedPublicEconomicRegistry(new DrizzlePublishedPublicEconomicBindingReader(db)),
    ),
    analysisModels: {
      getByEvaluation: analysisModels.getByEvaluation.bind(analysisModels),
      getByManifestHash: analysisModels.getByManifestHash.bind(analysisModels),
    },
    analysisJobs: {
      getResult: analysisJobs.getResult.bind(analysisJobs),
      latest: analysisJobs.latest.bind(analysisJobs),
      listRunnable: analysisJobs.listRunnable.bind(analysisJobs),
    },
    factImpacts: new DrizzleDecisionFactImpactReader(db),
    inputSnapshots: new DrizzleDecisionServiceInputSnapshotRepository(db),
    feedSyncRuns: {
      get: feedSyncRuns.get.bind(feedSyncRuns),
      findCommand: feedSyncRuns.findCommand.bind(feedSyncRuns),
      latest: feedSyncRuns.latest.bind(feedSyncRuns),
    },
    feedMappings: {
      listCurrentForService: feedMappings.listCurrentForService.bind(feedMappings),
      current: feedMappings.current.bind(feedMappings),
      getRevision: feedMappings.getRevision.bind(feedMappings),
      findCommand: feedMappings.findCommand.bind(feedMappings),
    },
    facts: {
      listServiceCandidates: facts.listServiceCandidates.bind(facts),
      readLineage: facts.readLineage.bind(facts),
      getCheckpoint: facts.getCheckpoint.bind(facts),
      getReceipt: facts.getReceipt.bind(facts),
      listKindActivity: facts.listKindActivity.bind(facts),
      getFact: facts.getFact.bind(facts),
      listReceipts: facts.listReceipts.bind(facts),
    },
    workflow: {
      getById: workflow.getById.bind(workflow),
      findByNaturalKey: workflow.findByNaturalKey.bind(workflow),
      getRevision: workflow.getRevision.bind(workflow),
      list: workflow.list.bind(workflow),
    },
    providerOfferings: {
      listPrices: providers.listPrices.bind(providers),
      list: providers.list.bind(providers),
      getOffering: providers.getOffering.bind(providers),
      getRevision: providers.getRevision.bind(providers),
      getPrice: providers.getPrice.bind(providers),
      getApplicationHead: providers.getApplicationHead.bind(providers),
      getApplication: providers.getApplication.bind(providers),
      getFrozenInput: providers.getFrozenInput.bind(providers),
    },
    contractRecognitionPolicies: { getRevision: recognition.getRevision.bind(recognition) },
    paymentClassifications: {
      getById: paymentClassifications.getById.bind(paymentClassifications),
      list: paymentClassifications.list.bind(paymentClassifications),
    },
    supportCharges: {
      getPolicy: supportCharges.getPolicy.bind(supportCharges),
      getPolicyRevision: supportCharges.getPolicyRevision.bind(supportCharges),
      getCalculation: supportCharges.getCalculation.bind(supportCharges),
      findByOutputLine: supportCharges.findByOutputLine.bind(supportCharges),
    },
    legacyPlanReplay: new DrizzleLegacyPlanReplayReader(db),
    legacyPlanProjections: {
      getById: legacyPlanProjections.getById.bind(legacyPlanProjections),
      requiredAccessReferences:
        legacyPlanProjections.requiredAccessReferences.bind(legacyPlanProjections),
      requireCurrentProcessing:
        legacyPlanProjections.requireCurrentProcessing.bind(legacyPlanProjections),
      requireCurrentReporting:
        legacyPlanProjections.requireCurrentReporting.bind(legacyPlanProjections),
    },
    decisionTargets: new DrizzleDecisionTargetReader(db),
    tcaEvaluations: {
      getById: tcaEvaluations.getById.bind(tcaEvaluations),
      findByInputHash: tcaEvaluations.findByInputHash.bind(tcaEvaluations),
    },
    investmentPlans: {
      getCapitalPlan: investmentPlans.getCapitalPlan.bind(investmentPlans),
      getConsumption: investmentPlans.getConsumption.bind(investmentPlans),
      getCapitalRevision: investmentPlans.getCapitalRevision.bind(investmentPlans),
      getCapitalRevisionForProcessing:
        investmentPlans.getCapitalRevisionForProcessing.bind(investmentPlans),
      getConsumptionRevision: investmentPlans.getConsumptionRevision.bind(investmentPlans),
    },
    resources: {
      getById: resources.getById.bind(resources),
      getRevision: resources.getRevision.bind(resources),
      getUsageRevision: resources.getUsageRevision.bind(resources),
      getUsageSource: resources.getUsageSource.bind(resources),
      getContractRevision: resources.getContractRevision.bind(resources),
    },
    allocations: { getAllocationRevision: resources.getAllocationRevision.bind(resources) },
    commercialContracts: {
      getById: commercialContracts.getById.bind(commercialContracts),
      getRevision: commercialContracts.getRevision.bind(commercialContracts),
    },
    portfolios: {
      getById: portfolios.getById.bind(portfolios),
      getRevision: portfolios.getRevision.bind(portfolios),
      getEvaluation: portfolios.getEvaluation.bind(portfolios),
      listEvaluations: portfolios.listEvaluations.bind(portfolios),
      getCurrentDecision: portfolios.getCurrentDecision.bind(portfolios),
      getDecision: portfolios.getDecision.bind(portfolios),
      getAuthorization: portfolios.getAuthorization.bind(portfolios),
      getCurrentAuthorization: portfolios.getCurrentAuthorization.bind(portfolios),
    },
    budgetLinks: {
      listCurrentProjectBaselines: budgetLinks.listCurrentProjectBaselines.bind(budgetLinks),
      listAllocationPayments: budgetLinks.listAllocationPayments.bind(budgetLinks),
      readFixedApprovedBaseline: budgetLinks.readFixedApprovedBaseline.bind(budgetLinks),
      listAuthorizationLinks: budgetLinks.listAuthorizationLinks.bind(budgetLinks),
    },
    baselineMappings: {
      getMappingRevision: budgetLinks.getMappingRevision.bind(budgetLinks),
      readMappingEvidenceTargets: budgetLinks.readMappingEvidenceTargets.bind(budgetLinks),
    },
    evidence: {
      getSource: evidence.getSource.bind(evidence),
      getSourceRevision: evidence.getSourceRevision.bind(evidence),
      getSourceControl: evidence.getSourceControl.bind(evidence),
      getSourceState: evidence.getSourceState.bind(evidence),
      getRightsRevision: evidence.getRightsRevision.bind(evidence),
      getCapture: evidence.getCapture.bind(evidence),
      getEvidence: evidence.getEvidence.bind(evidence),
      readFixedEvidenceBinding: evidence.readFixedEvidenceBinding.bind(evidence),
      readCaptureBytes: evidence.readCaptureBytes.bind(evidence),
      requireCurrentRights: evidence.requireCurrentRights.bind(evidence),
    },
    costLedgers: {
      validateEconomicEvents: costLedgers.validateEconomicEvents.bind(costLedgers),
      readFxReference: costLedgers.readFxReference.bind(costLedgers),
      readPriceReference: costLedgers.readPriceReference.bind(costLedgers),
      readChargeConversion: costLedgers.readChargeConversion.bind(costLedgers),
      validateProviderInputs: costLedgers.validateProviderInputs.bind(costLedgers),
      validateDecisionFactInputs: costLedgers.validateDecisionFactInputs.bind(costLedgers),
      validateLegacyServiceMappings: costLedgers.validateLegacyServiceMappings.bind(costLedgers),
      getLedger: costLedgers.getLedger.bind(costLedgers),
      getBoundaryRevision: costLedgers.getBoundaryRevision.bind(costLedgers),
      getCostLineRevision: costLedgers.getCostLineRevision.bind(costLedgers),
      getLedgerRevision: costLedgers.getLedgerRevision.bind(costLedgers),
    },
    fixedReferences: new DrizzleEnterpriseFixedReferenceReader(db),
    measurements: {
      getOutcomeDefinition: measurements.getOutcomeDefinition.bind(measurements),
      getRequirement: measurements.getRequirement.bind(measurements),
      getImport: measurements.getImport.bind(measurements),
      getDatasetRevision: measurements.getDatasetRevision.bind(measurements),
      currentDataset: measurements.currentDataset.bind(measurements),
    },
    cases: {
      list: cases.list.bind(cases),
      getById: cases.getById.bind(cases),
      getRevision: cases.getRevision.bind(cases),
      listRevisions: cases.listRevisions.bind(cases),
      getAlternativeRevision: cases.getAlternativeRevision.bind(cases),
      listAlternativeRevisions: cases.listAlternativeRevisions.bind(cases),
    },
    evaluations: {
      getById: evaluations.getById.bind(evaluations),
      getWorkflowById: evaluations.getWorkflowById.bind(evaluations),
      listWorkflowByCase: evaluations.listWorkflowByCase.bind(evaluations),
      getSupplyChainById: evaluations.getSupplyChainById.bind(evaluations),
      listSupplyChainByCase: evaluations.listSupplyChainByCase.bind(evaluations),
      listByCaseRevision: evaluations.listByCaseRevision.bind(evaluations),
      listDecisionEvaluationOptions: evaluations.listDecisionEvaluationOptions.bind(evaluations),
      getDecisionRecord: evaluations.getDecisionRecord.bind(evaluations),
      getCurrentDecisionRecord: evaluations.getCurrentDecisionRecord.bind(evaluations),
    },
    currentAccess: { requireReadAccess: (request) => access.requireReadAccess(request) },
    services: {
      getById: services.getById.bind(services),
      list: services.list.bind(services),
      getRevision: services.getRevision.bind(services),
      listRevisions: services.listRevisions.bind(services),
      getProjectWorkload: services.getProjectWorkload.bind(services),
      getWorkloadBindings: services.getWorkloadBindings.bind(services),
      getWorkloadBindingRevision: services.getWorkloadBindingRevision.bind(services),
      listWorkloadBindingRevisions: services.listWorkloadBindingRevisions.bind(services),
    },
  }
  const operations = new DrizzleEnterpriseOperatingRepository(db, false, common, now)
  return withDecisionModelAccess(
    withRolePhaseBindings(
      {
        ...common,
        operations: {
          getById: operations.getById.bind(operations),
          getRevision: operations.getRevision.bind(operations),
          list: operations.list.bind(operations),
          listRevisions: operations.listRevisions.bind(operations),
          validateSources: operations.validateSources.bind(operations),
        },
      },
      rolePhaseExtension,
      db,
    ),
    unitOfWork ?? new DrizzleEnterpriseUnitOfWork(db, now),
  )
}

export function createEnterpriseTransactionalPorts(
  db: PlatformDatabase,
  now?: () => string,
  unitOfWork?: EnterpriseUnitOfWork,
  rolePhaseExtension?: EnterpriseRolePhaseReadExtensions,
): EnterpriseTransactionalPorts {
  const resources = new DrizzleEnterpriseResourceRepository(db, true)
  const evidence = new DrizzleEnterpriseEvidenceRepository(db, true)
  const budgetLinks = new DrizzleEnterpriseBudgetLinkRepository(db, true, evidence)
  const supportCharges = new DrizzleSupportChargeRepository(db, true)
  const common: EnterpriseTransactionalPorts = {
    organizationalUnits: new DrizzleOrganizationalUnitReferenceRepository(db, true),
    registeredPublicSelections: createRegisteredPublicSelectionReadPorts(db, true),
    publicSourceProfiles: createPublicSourceProfileReadPorts(db),
    qualityBindings: new DrizzleDecisionServiceQualityBindingRepository(db, true),
    publicEconomicInputs: new ManifestPublicEconomicRegistry(
      db,
      new PublishedPublicEconomicRegistry(new DrizzlePublishedPublicEconomicBindingReader(db)),
    ),
    analysisModels: new DrizzleDecisionAnalysisModelRepository(db, true),
    analysisJobs: new DrizzleDecisionAnalysisJobRepository(db, true),
    inputSnapshots: new DrizzleDecisionServiceInputSnapshotRepository(db, true),
    feedMappings: new DrizzleDecisionFeedMappingRepository(db, true),
    feedSyncRuns: new DrizzleDecisionFeedSyncRunRepository(db, true),
    facts: new DrizzleDecisionFactRepository(db, true),
    workflow: new DrizzleDecisionWorkflowRepository(db, true),
    contractRecognitionPolicies: new DrizzleContractRecognitionPolicyRepository(db, true),
    paymentClassifications: new DrizzlePaymentClassificationRepository(db, true),
    supportCharges,
    legacyPlanReplay: new DrizzleLegacyPlanReplayReader(db),
    legacyPlanProjections: new DrizzleLegacyPlanProjectionRepository(db, true),
    decisionTargets: new DrizzleDecisionTargetReader(db),
    tcaEvaluations: new DrizzleTcaEvaluationRepository(db, true),
    providerOfferings: new DrizzleProviderOfferingRepository(db, true),
    investmentPlans: new DrizzleEnterpriseInvestmentPlanRepository(db, true, evidence),
    resources,
    allocations: resources,
    commercialContracts: new DrizzleEnterpriseCommercialContractRepository(db, true, evidence),
    portfolios: new DrizzleEnterprisePortfolioRepository(db, true),
    budgetLinks,
    baselineMappings: budgetLinks,
    evidence,
    evidenceAccess: new DrizzleEnterpriseEvidenceAccessReader(db, true),
    costLedgers: new DrizzleCostLedgerRepository(db, true, supportCharges),
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(db, true),
    services: new DrizzleBusinessServiceRepository(db, true),
    cases: new DrizzleDecisionCaseRepository(db, true),
    fixedReferences: new DrizzleEnterpriseFixedReferenceReader(db),
    measurements: new DrizzleEnterpriseMeasurementRepository(db, true),
    evaluations: new DrizzleEnterpriseEvaluationRepository(db, true),
    audit: new DrizzleAuditLog(db),
    idempotency: new DrizzleIdempotencyStore(db),
  }
  return withDecisionModelAccess(
    withRolePhaseBindings(
      { ...common, operations: new DrizzleEnterpriseOperatingRepository(db, true, common, now) },
      rolePhaseExtension,
      db,
    ),
    unitOfWork ?? new DrizzleEnterpriseUnitOfWork(db, now),
  )
}

/** 평가 입력·결과·감사·멱등 완료를 같은 쓰기 snapshot에서 처리한다. */
export class DrizzleEnterpriseUnitOfWork implements EnterpriseUnitOfWork {
  private readonly queryPlans = new Map<string, ReadonlyQueryPlan>()
  constructor(
    private readonly database: PlatformDatabase,
    private readonly now?: () => string,
    private readonly rolePhaseExtension?: EnterpriseRolePhaseReadExtensions,
    private readonly queryPlanOptions?: { readonly enabled: true },
  ) {}

  /** 모든 묶음은 새 snapshot을 엽니다. 선택한 조회 계획도 현재 행을 다시 읽어 검증합니다. */
  readGroup<T>(
    work: (unitOfWork: EnterpriseUnitOfWork) => Promise<T>,
    options?: { readonly queryPlanKey: string },
  ): Promise<T> {
    const planKey =
      !this.rolePhaseExtension && this.queryPlanOptions?.enabled && options?.queryPlanKey
    if (planKey && !/^[a-f0-9]{64}$/.test(planKey))
      throw new Error('읽기 계획의 범위 키가 다릅니다.')
    return this.retryTransaction(() =>
      this.database.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read only`)
        const snapshot = createReadonlyQuerySnapshot(db, { trackQueries: !!planKey })
        const previous = planKey ? this.queryPlans.get(planKey) : undefined
        if (previous) await snapshot.warm(previous)
        const rejectWrite = async (): Promise<never> => {
          throw new Error('읽기 묶음에서 저장할 수 없습니다.')
        }
        const group: EnterpriseUnitOfWork = {
          readSnapshot: (callback) => callback(ports),
          run: rejectWrite,
          writeSnapshot: rejectWrite,
        }
        const ports = createEnterpriseReadPorts(
          snapshot.database,
          this.now,
          group,
          this.rolePhaseExtension,
        )
        try {
          const value = await work(group)
          if (planKey) {
            const plan = await snapshot.capturePlan()
            this.queryPlans.delete(planKey)
            if (plan) {
              if (this.queryPlans.size >= 8)
                this.queryPlans.delete(this.queryPlans.keys().next().value!)
              this.queryPlans.set(planKey, plan)
            }
          }
          return value
        } finally {
          snapshot.close()
        }
      }),
    )
  }

  readSnapshot<T>(work: (tx: EnterpriseReadPorts) => Promise<T>): Promise<T> {
    return this.retryTransaction(() =>
      this.database.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read only`)
        const snapshot = createReadonlyQuerySnapshot(db)
        try {
          return await work(
            createEnterpriseReadPorts(snapshot.database, this.now, this, this.rolePhaseExtension),
          )
        } finally {
          snapshot.close()
        }
      }),
    )
  }

  writeSnapshot<T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T> {
    return this.retryTransaction(() =>
      this.database.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read write`)
        return work(createEnterpriseTransactionalPorts(db, this.now, this, this.rolePhaseExtension))
      }),
    )
  }

  run<T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T> {
    return this.writeSnapshot(work)
  }

  /** rollback이 끝난 뒤 전체 callback을 새 snapshot에서 최대 3회 실행한다. */
  private async retryTransaction<T>(work: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await work()
      } catch (error) {
        const failure = classifyDatabaseError(error)
        if (
          attempt >= 2 ||
          failure.kind !== 'retryable_conflict' ||
          !['40001', '40P01'].includes(failure.code)
        )
          throw error
      }
    }
  }
}
