import { createProviderInputConsumerRoutes } from './provider-input-consumers-api'
import { createCustomerReviewMaterialRoutes } from './enterprise-customer-review-materials-api'
import { DrizzleCustomerReviewMaterialUnitOfWork } from '@/infrastructure/db/customer-review-material-unit-of-work'
import type { CustomerReviewMaterialUnitOfWork } from '@/application/enterprise/ports/customer-review-material-unit-of-work'
import { createBillingProductionRoutes } from './enterprise-billing-scope-api'
import { DrizzleBillingProductionUnitOfWork } from '@/infrastructure/db/billing-production-unit-of-work'
import {
  billingDemoFixture,
  BILLING_DEMO_FIXTURE_IDS,
} from '@/infrastructure/enterprise/billing-demo-fixtures'
import { ArchivedBillingCsvParser1 } from '@/infrastructure/import/archives/billing-csv-1/billing-csv-parser'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { createLegacyPlanLedgerRoutes } from './enterprise-legacy-plan-ledgers-api'
import { createSharedResourceLedgerRoutes } from './tca-shared-resource-ledgers-api'
import { createEnterpriseCustomerReviewRoutes } from './enterprise-customer-reviews-api'
import { DrizzleCustomerReviewUnitOfWork } from '@/infrastructure/db/customer-review-unit-of-work'
import type { EnterpriseCustomerReviewUnitOfWork } from '@/application/enterprise/ports/customer-review-unit-of-work'
import { randomBytes } from 'node:crypto'
import type { EnterpriseReviewUnitOfWork } from '@/application/enterprise/ports/enterprise-review-reader'
import { DrizzleEnterpriseReviewUnitOfWork } from '@/infrastructure/db/enterprise-review-unit-of-work'
import { HmacEnterpriseReviewCursor } from '@/infrastructure/enterprise/enterprise-review-cursor'
import { ChromiumEnterpriseReviewPdfRenderer } from '@/infrastructure/enterprise/enterprise-review-pdf'
import { createEnterpriseReviewRoutes } from './enterprise-reviews-api'
import { createEnterpriseReviewPdfRoutes } from './enterprise-review-pdf-api'
import { createEnterpriseReviewExportRoutes } from './enterprise-review-exports-api'
import { createEnterpriseReviewShareRoutes } from './enterprise-review-shares-api'
import type { EnterpriseReviewExportUnitOfWork } from '@/application/enterprise/ports/enterprise-review-export'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import 'server-only'
import { createWorkloadMappingRoutes } from './enterprise-workload-mapping-api'
import { recordWorkloadMappingAudit } from '@/application/enterprise/use-cases/workload-mappings'
import type { WorkloadMappingUnitOfWork } from '@/application/enterprise/ports/workload-mapping-unit-of-work'
import { DrizzleWorkloadMappingUnitOfWork } from '@/infrastructure/db/enterprise-workload-mapping-unit-of-work'
import { createEnterpriseServiceOutcomeRoutes } from './enterprise-service-outcomes-api'
import type { OperatingUnitOfWork } from '@/application/enterprise/ports/operating-unit-of-work'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { recordEnterpriseOperatingAudit } from '@/infrastructure/enterprise/operating-audit-recorder'
import { createEnterpriseOperationsRoutes } from './enterprise-operations-api'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import {
  getEnterpriseCapabilities,
  getServerContainer,
} from '@/infrastructure/config/server-container'
import { getDatabase } from '@/infrastructure/db/client'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { CryptoIdGenerator, SystemClock } from '@/infrastructure/system/system-services'
import type { NextRouteHandler } from '../route'
import { createEnterpriseServiceRoutes } from './enterprise-services-api'
import { createEnterpriseDecisionRoutes } from './enterprise-decisions-api'
import { createDecisionFeedSyncRoutes } from './enterprise-decision-feed-sync-api'
import { SyntheticDecisionFeedSyncRunner } from '@/infrastructure/enterprise/synthetic-decision-feed-sync-runner'
import { createPublicEconomicReferenceRoutes } from './enterprise-public-economic-references-api'
import { BundledPublicEconomicRegistry } from '@/infrastructure/enterprise/bundled-public-economic-registry'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { createEnterpriseEvidenceRoutes } from './enterprise-evidence-api'
import { createEnterpriseObservationRoutes } from './enterprise-observations-api'
import { createDecisionWorkSignalRoutes } from './enterprise-decision-work-signals-api'
import { createDecisionWorkItemRoutes } from './enterprise-decision-work-items-api'
import { createDecisionHomeRoute } from './enterprise-decision-home-api'
import { createDecisionReviewRoutes } from './enterprise-decision-review-api'
import { createDecisionPortfolioRoute } from './enterprise-decision-portfolio-api'
import { createDecisionReviewViewRoute } from './enterprise-decision-review-view-api'
import { createDecisionExecutionRoutes } from './enterprise-decision-execution-api'
import { createEnterpriseInvestmentRoutes } from './enterprise-investments-api'
import { createEnterpriseInvestmentStateRoutes } from './enterprise-investment-state-api'
import { createEnterpriseInvestmentPlanRoutes } from './enterprise-investment-plans-api'
import { createEnterpriseInvestmentComparisonRoutes } from './enterprise-investment-comparisons-api'
import { createContractRecognitionPolicyRoutes } from './enterprise-contract-recognition-api'
import { ContractRecognitionPolicies } from '@/application/enterprise/use-cases/contract-recognition-policies'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'
import { createEnterpriseTcaRoutes } from './enterprise-tca-api'
import { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import { createDecisionFactImpactRoutes } from './enterprise-decision-fact-impacts-api'
import { createDecisionCostReconciliationRoutes } from './enterprise-decision-cost-reconciliation-api'
import { createDecisionComparisonGraphRoutes } from './enterprise-decision-comparison-graphs-api'
import { createAutomaticDecisionWorkflowRoutes } from './enterprise-automatic-decision-workflow-api'
import { createEnterpriseDecisionViewRoutes } from './enterprise-decision-views-api'
import { createDecisionAnalysisJobRoutes } from './enterprise-decision-analysis-jobs-api'
import { createDecisionServiceInputSnapshotRoutes } from './enterprise-decision-input-snapshots-api'
import { createEnterpriseTcaLedgerRoutes } from './enterprise-tca-ledgers-api'
import { createEnterpriseSupportChargeRoutes } from './enterprise-support-charges-api'
import { createEvidenceRetentionRoutes } from './enterprise-evidence-retention-api'
import { DrizzleEvidenceRetentionUnitOfWork } from '@/infrastructure/db/evidence-retention-unit-of-work'
import type { EvidenceRetentionUnitOfWork } from '@/application/enterprise/ports/evidence-retention'
import { createProviderOfferingRoutes } from './provider-offerings-api'
import { DrizzleProviderOfferingUnitOfWork } from '@/infrastructure/db/provider-offering-unit-of-work'
import type { ProviderOfferingUnitOfWork } from '@/application/providers/ports/provider-offering-repository'
import { recordProviderAudit } from '@/application/providers/provider-audit-recorder'

export function providerOfferingDependencies() {
  const common = enterpriseDependencies()
  const database = getDatabase(getServerContainer().config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const unitOfWork: ProviderOfferingUnitOfWork = database.ok
    ? new DrizzleProviderOfferingUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable, writeSnapshot: unavailable }
  return {
    ...common,
    unitOfWork,
    writerEnabled: common.capabilities.provider_offerings,
    recordProviderAudit,
    idempotency: database.ok
      ? { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher: common.hasher }
      : undefined,
  }
}
let providerRoutes: ReturnType<typeof createProviderOfferingRoutes> | null = null
export function enterpriseProviderOfferingRoute(
  id: keyof ReturnType<typeof createProviderOfferingRoutes>,
): NextRouteHandler {
  return (request, context) => {
    providerRoutes ??= createProviderOfferingRoutes(providerOfferingDependencies())
    return providerRoutes[id](request, context)
  }
}

export function enterpriseDependencies() {
  const container = getServerContainer()
  const database = getDatabase(container.config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const unitOfWork: EnterpriseUnitOfWork = database.ok
    ? new DrizzleEnterpriseUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable, writeSnapshot: unavailable }
  const identityWork: UnitOfWork<IdentityTransactionalPorts> = database.ok
    ? new DrizzleUnitOfWork(database.db)
    : { run: unavailable }
  const hasher = new NodeSha256Hasher()
  return {
    ...container.routes,
    ...container.identity(identityWork),
    requestNow: () => new Date(),
    unitOfWork,
    hasher,
    ids: new CryptoIdGenerator(),
    clock: new SystemClock(),
    currentAccess: database.ok
      ? new DrizzleEnterpriseCurrentAccessReader(database.db)
      : { requireReadAccess: unavailable },
    publicObservations: new FixedEnterprisePublicObservationReader(),
    ...(container.catalog
      ? { createDefaultScenario: new CreateDefaultScenario(container.catalog) }
      : {}),
    capabilities: getEnterpriseCapabilities(),
    ...(database.ok
      ? { idempotency: { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher } }
      : {}),
  }
}

let decisionFeedSyncRoutes: ReturnType<typeof createDecisionFeedSyncRoutes> | null = null
let publicEconomicReferenceRoutes: ReturnType<typeof createPublicEconomicReferenceRoutes> | null =
  null
export function enterprisePublicEconomicReferenceRoute(
  id: keyof ReturnType<typeof createPublicEconomicReferenceRoutes>,
): NextRouteHandler {
  return (request, context) => {
    if (!publicEconomicReferenceRoutes) {
      const common = enterpriseDependencies()
      const database = getDatabase(getServerContainer().config)
      publicEconomicReferenceRoutes = createPublicEconomicReferenceRoutes({
        ...common,
        reader: database.ok
          ? new PublishedPublicEconomicRegistry(
              new DrizzlePublishedPublicEconomicBindingReader(database.db),
            )
          : new BundledPublicEconomicRegistry(),
        access: new ReadPublicEconomicAccess(common.unitOfWork),
      })
    }
    return publicEconomicReferenceRoutes[id](request, context)
  }
}
export function enterpriseDecisionFeedSyncRoute(
  id: keyof ReturnType<typeof createDecisionFeedSyncRoutes>,
): NextRouteHandler {
  return (request, context) => {
    if (!decisionFeedSyncRoutes) {
      const common = enterpriseDependencies()
      decisionFeedSyncRoutes = createDecisionFeedSyncRoutes({
        ...common,
        runner: new SyntheticDecisionFeedSyncRunner(common),
        writerEnabled: process.env.ENTERPRISE_SYNTHETIC_FEED_WRITES_ENABLED === 'true',
      })
    }
    return decisionFeedSyncRoutes[id](request, context)
  }
}

export function enterpriseEvidenceDependencies() {
  const common = enterpriseDependencies()
  return {
    ...common,
    evidenceUow: common.unitOfWork,
    evidenceReadUow: common.unitOfWork,
    evidenceWriterEnabled: process.env.ENTERPRISE_EVIDENCE_WRITES_ENABLED === 'true',
    publicEvidence: new BundledEnterprisePublicEvidenceReader(),
    recordEvidenceAudit: recordAuditEvent,
  }
}
function evidenceRetentionDependencies() {
  const common = enterpriseDependencies(),
    database = getDatabase(getServerContainer().config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const unitOfWork: EvidenceRetentionUnitOfWork = database.ok
    ? new DrizzleEvidenceRetentionUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable }
  return {
    ...common,
    unitOfWork,
    retentionWriterEnabled: process.env.ENTERPRISE_EVIDENCE_RETENTION_WRITES_ENABLED === 'true',
    idempotency: database.ok
      ? { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher: common.hasher }
      : undefined,
  }
}
let retentionRoutes: ReturnType<typeof createEvidenceRetentionRoutes> | null = null
export function enterpriseEvidenceRetentionRoute(
  id: keyof ReturnType<typeof createEvidenceRetentionRoutes>,
): NextRouteHandler {
  return (request, context) => {
    retentionRoutes ??= createEvidenceRetentionRoutes(evidenceRetentionDependencies())
    return retentionRoutes[id](request, context)
  }
}
export function enterpriseObservationDependencies() {
  const common = enterpriseDependencies()
  const database = getDatabase(getServerContainer().config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const unitOfWork: EnterpriseObservationUnitOfWork = database.ok
    ? new DrizzleEnterpriseObservationUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable, writeSnapshot: unavailable }
  return {
    ...common,
    unitOfWork,
    measurementParser: new EnterpriseMeasurementParser(),
    revenueParser: new EnterpriseRevenueParser(),
    recordObservationAudit: recordEnterpriseObservationAudit,
    idempotency: database.ok
      ? { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher: common.hasher }
      : undefined,
  }
}
let observationRoutes: ReturnType<typeof createEnterpriseObservationRoutes> | null = null
let tcaRoutes: ReturnType<typeof createEnterpriseTcaRoutes> | null = null
let tcaLedgerRoutes: ReturnType<typeof createEnterpriseTcaLedgerRoutes> | null = null
let sharedResourceRoutes: ReturnType<typeof createSharedResourceLedgerRoutes> | null = null
export function enterpriseSharedResourceLedgerRoute(
  id: keyof ReturnType<typeof createSharedResourceLedgerRoutes>,
): NextRouteHandler {
  return (request, context) => {
    sharedResourceRoutes ??= createSharedResourceLedgerRoutes(enterpriseDependencies())
    return sharedResourceRoutes[id](request, context)
  }
}
let supportChargeRoutes: ReturnType<typeof createEnterpriseSupportChargeRoutes> | null = null
export function enterpriseSupportChargeRoute(
  id: keyof ReturnType<typeof createEnterpriseSupportChargeRoutes>,
): NextRouteHandler {
  return (request, context) => {
    supportChargeRoutes ??= createEnterpriseSupportChargeRoutes(enterpriseDependencies())
    return supportChargeRoutes[id](request, context)
  }
}
export function enterpriseTcaLedgerRoute(
  id: keyof ReturnType<typeof createEnterpriseTcaLedgerRoutes>,
): NextRouteHandler {
  return (request, context) => {
    tcaLedgerRoutes ??= createEnterpriseTcaLedgerRoutes(enterpriseDependencies())
    return tcaLedgerRoutes[id](request, context)
  }
}
export function enterpriseTcaRoute(
  id: keyof ReturnType<typeof createEnterpriseTcaRoutes>,
): NextRouteHandler {
  return (request, context) => {
    tcaRoutes ??= createEnterpriseTcaRoutes(enterpriseDependencies())
    return tcaRoutes[id](request, context)
  }
}
export function enterpriseObservationRoute(
  id: keyof ReturnType<typeof createEnterpriseObservationRoutes>,
): NextRouteHandler {
  return (request, context) => {
    observationRoutes ??= createEnterpriseObservationRoutes(enterpriseObservationDependencies())
    return observationRoutes[id](request, context)
  }
}
let decisionWorkSignalRoutes: ReturnType<typeof createDecisionWorkSignalRoutes> | null = null
let decisionWorkItemRoutes: ReturnType<typeof createDecisionWorkItemRoutes> | null = null
export function enterpriseDecisionWorkItemRoute(
  id: keyof ReturnType<typeof createDecisionWorkItemRoutes>,
): NextRouteHandler {
  return (request, context) => {
    decisionWorkItemRoutes ??= createDecisionWorkItemRoutes(enterpriseObservationDependencies())
    return decisionWorkItemRoutes[id](request, context)
  }
}
let decisionHomeRoute: ReturnType<typeof createDecisionHomeRoute> | null = null
let decisionReviewRoutes: ReturnType<typeof createDecisionReviewRoutes> | null = null
let decisionReviewViewRoute: ReturnType<typeof createDecisionReviewViewRoute> | null = null
export const enterpriseDecisionReviewViewRoute: NextRouteHandler = (request, context) => {
  decisionReviewViewRoute ??= createDecisionReviewViewRoute(enterpriseObservationDependencies())
  return decisionReviewViewRoute(request, context)
}
let decisionExecutionRoutes: ReturnType<typeof createDecisionExecutionRoutes> | null = null
export function enterpriseDecisionExecutionRoute(
  id: keyof ReturnType<typeof createDecisionExecutionRoutes>,
): NextRouteHandler {
  return (request, context) => {
    decisionExecutionRoutes ??= createDecisionExecutionRoutes(enterpriseObservationDependencies())
    return decisionExecutionRoutes[id](request, context)
  }
}
export function enterpriseDecisionReviewRoute(
  id: keyof ReturnType<typeof createDecisionReviewRoutes>,
): NextRouteHandler {
  return (request, context) => {
    decisionReviewRoutes ??= createDecisionReviewRoutes(enterpriseObservationDependencies())
    return decisionReviewRoutes[id](request, context)
  }
}
let decisionPortfolioRoute: ReturnType<typeof createDecisionPortfolioRoute> | null = null
export const enterpriseDecisionPortfolioRoute: NextRouteHandler = (request, context) => {
  decisionPortfolioRoute ??= createDecisionPortfolioRoute(enterpriseDependencies())
  return decisionPortfolioRoute(request, context)
}
export const enterpriseDecisionHomeRoute: NextRouteHandler = (request, context) => {
  decisionHomeRoute ??= createDecisionHomeRoute(enterpriseObservationDependencies())
  return decisionHomeRoute(request, context)
}
export function enterpriseDecisionWorkSignalRoute(
  id: keyof ReturnType<typeof createDecisionWorkSignalRoutes>,
): NextRouteHandler {
  return (request, context) => {
    decisionWorkSignalRoutes ??= createDecisionWorkSignalRoutes(enterpriseObservationDependencies())
    return decisionWorkSignalRoutes[id](request, context)
  }
}
let investmentRoutes: ReturnType<typeof createEnterpriseInvestmentRoutes> | null = null
let investmentStateRoutes: ReturnType<typeof createEnterpriseInvestmentStateRoutes> | null = null
export function enterpriseInvestmentStateRoute(
  id: keyof ReturnType<typeof createEnterpriseInvestmentStateRoutes>,
): NextRouteHandler {
  return (request, context) => {
    investmentStateRoutes ??= createEnterpriseInvestmentStateRoutes(enterpriseDependencies())
    return investmentStateRoutes[id](request, context)
  }
}
export function enterpriseInvestmentRoute(
  id: keyof ReturnType<typeof createEnterpriseInvestmentRoutes>,
): NextRouteHandler {
  return (request, context) => {
    investmentRoutes ??= createEnterpriseInvestmentRoutes(enterpriseDependencies())
    return investmentRoutes[id](request, context)
  }
}
let investmentPlanRoutes: ReturnType<typeof createEnterpriseInvestmentPlanRoutes> | null = null
export function enterpriseInvestmentPlanRoute(
  id: keyof ReturnType<typeof createEnterpriseInvestmentPlanRoutes>,
): NextRouteHandler {
  return (request, context) => {
    investmentPlanRoutes ??= createEnterpriseInvestmentPlanRoutes(enterpriseDependencies())
    return investmentPlanRoutes[id](request, context)
  }
}
let investmentComparisonRoutes: ReturnType<
  typeof createEnterpriseInvestmentComparisonRoutes
> | null = null
export function enterpriseInvestmentComparisonRoute(
  id: keyof ReturnType<typeof createEnterpriseInvestmentComparisonRoutes>,
): NextRouteHandler {
  return (request, context) => {
    if (!investmentComparisonRoutes) {
      const deps = enterpriseDependencies()
      investmentComparisonRoutes = createEnterpriseInvestmentComparisonRoutes({
        ...deps,
        contractTransitionRecognitionReader: new ContractRecognitionPolicies(deps),
      })
    }
    return investmentComparisonRoutes[id](request, context)
  }
}

let contractRecognitionRoutes: ReturnType<typeof createContractRecognitionPolicyRoutes> | null =
  null
export function enterpriseContractRecognitionRoute(
  id: keyof ReturnType<typeof createContractRecognitionPolicyRoutes>,
): NextRouteHandler {
  return (request, context) => {
    contractRecognitionRoutes ??= createContractRecognitionPolicyRoutes(enterpriseDependencies())
    return contractRecognitionRoutes[id](request, context)
  }
}

let evidenceRoutes: ReturnType<typeof createEnterpriseEvidenceRoutes> | null = null
export function enterpriseEvidenceRoute(
  id: keyof ReturnType<typeof createEnterpriseEvidenceRoutes>,
): NextRouteHandler {
  return (request, context) => {
    evidenceRoutes ??= createEnterpriseEvidenceRoutes(enterpriseEvidenceDependencies())
    return evidenceRoutes[id](request, context)
  }
}

let serviceRoutes: ReturnType<typeof createEnterpriseServiceRoutes> | null = null
export function enterpriseServiceRoute(
  id: keyof ReturnType<typeof createEnterpriseServiceRoutes>,
): NextRouteHandler {
  return (request, context) => {
    serviceRoutes ??= createEnterpriseServiceRoutes(enterpriseDependencies())
    return serviceRoutes[id](request, context)
  }
}

let decisionRoutes: ReturnType<typeof createEnterpriseDecisionRoutes> | null = null
let decisionViewRoutes: ReturnType<typeof createEnterpriseDecisionViewRoutes> | null = null
let analysisJobRoutes: ReturnType<typeof createDecisionAnalysisJobRoutes> | null = null
export function enterpriseDecisionAnalysisJobRoute(
  id: keyof ReturnType<typeof createDecisionAnalysisJobRoutes>,
): NextRouteHandler {
  return (request, context) => {
    analysisJobRoutes ??= createDecisionAnalysisJobRoutes(enterpriseDependencies())
    return analysisJobRoutes[id](request, context)
  }
}
let inputSnapshotRoutes: ReturnType<typeof createDecisionServiceInputSnapshotRoutes> | null = null
export function decisionServiceInputSnapshotRoute(
  id: keyof ReturnType<typeof createDecisionServiceInputSnapshotRoutes>,
): NextRouteHandler {
  return (request, context) => {
    inputSnapshotRoutes ??= createDecisionServiceInputSnapshotRoutes(enterpriseDependencies())
    return inputSnapshotRoutes[id](request, context)
  }
}

export function enterpriseDecisionViewRoute(
  id: keyof ReturnType<typeof createEnterpriseDecisionViewRoutes>,
): NextRouteHandler {
  return (request, context) => {
    decisionViewRoutes ??= createEnterpriseDecisionViewRoutes(enterpriseDependencies())
    return decisionViewRoutes[id](request, context)
  }
}

let factImpactRoutes: ReturnType<typeof createDecisionFactImpactRoutes> | null = null
let costReconciliationRoutes: ReturnType<typeof createDecisionCostReconciliationRoutes> | null =
  null
export function decisionCostReconciliationRoute(
  id: keyof ReturnType<typeof createDecisionCostReconciliationRoutes>,
): NextRouteHandler {
  return (request, context) => {
    costReconciliationRoutes ??= createDecisionCostReconciliationRoutes(enterpriseDependencies())
    return costReconciliationRoutes[id](request, context)
  }
}

export function decisionFactImpactRoute(
  id: keyof ReturnType<typeof createDecisionFactImpactRoutes>,
): NextRouteHandler {
  return (request, context) => {
    factImpactRoutes ??= createDecisionFactImpactRoutes(enterpriseDependencies())
    return factImpactRoutes[id](request, context)
  }
}

let comparisonGraphRoutes: ReturnType<typeof createDecisionComparisonGraphRoutes> | null = null
let automaticWorkflowRoutes: ReturnType<typeof createAutomaticDecisionWorkflowRoutes> | null = null
export function enterpriseAutomaticDecisionWorkflowRoute(
  id: keyof ReturnType<typeof createAutomaticDecisionWorkflowRoutes>,
): NextRouteHandler {
  return (request, context) => {
    automaticWorkflowRoutes ??= createAutomaticDecisionWorkflowRoutes(enterpriseDependencies())
    return automaticWorkflowRoutes[id](request, context)
  }
}

export function enterpriseDecisionComparisonGraphRoute(
  id: keyof ReturnType<typeof createDecisionComparisonGraphRoutes>,
): NextRouteHandler {
  return (request, context) => {
    comparisonGraphRoutes ??= createDecisionComparisonGraphRoutes(enterpriseDependencies())
    return comparisonGraphRoutes[id](request, context)
  }
}

export function enterpriseDecisionRoute(
  id: keyof ReturnType<typeof createEnterpriseDecisionRoutes>,
): NextRouteHandler {
  return (request, context) => {
    decisionRoutes ??= createEnterpriseDecisionRoutes(enterpriseDependencies())
    return decisionRoutes[id](request, context)
  }
}

export function enterpriseOperatingDependencies() {
  const common = enterpriseDependencies()
  const database = getDatabase(getServerContainer().config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const unitOfWork: OperatingUnitOfWork = database.ok
    ? new DrizzleEnterpriseOperatingUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable, writeSnapshot: unavailable }
  return {
    ...common,
    unitOfWork,
    audit: recordEnterpriseOperatingAudit,
    idempotency: database.ok
      ? { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher: common.hasher }
      : undefined,
  }
}
let operatingRoutes: ReturnType<typeof createEnterpriseOperationsRoutes> | null = null
export function enterpriseOperatingRoute(
  id: keyof ReturnType<typeof createEnterpriseOperationsRoutes>,
): NextRouteHandler {
  return (request, context) => {
    operatingRoutes ??= createEnterpriseOperationsRoutes(enterpriseOperatingDependencies())
    return operatingRoutes[id](request, context)
  }
}

let serviceOutcomeRoutes: ReturnType<typeof createEnterpriseServiceOutcomeRoutes> | null = null
export function enterpriseServiceOutcomeRoute(
  id: keyof ReturnType<typeof createEnterpriseServiceOutcomeRoutes>,
): NextRouteHandler {
  return (request, context) => {
    serviceOutcomeRoutes ??= createEnterpriseServiceOutcomeRoutes(enterpriseDependencies())
    return serviceOutcomeRoutes[id](request, context)
  }
}

export function enterpriseWorkloadMappingDependencies() {
  const common = enterpriseDependencies()
  const database = getDatabase(getServerContainer().config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const unitOfWork: WorkloadMappingUnitOfWork = database.ok
    ? new DrizzleWorkloadMappingUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable, writeSnapshot: unavailable }
  return {
    ...common,
    unitOfWork,
    audit: recordWorkloadMappingAudit,
    idempotency: database.ok
      ? { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher: common.hasher }
      : undefined,
  }
}
let workloadMappingRoutes: ReturnType<typeof createWorkloadMappingRoutes> | null = null
export function enterpriseWorkloadMappingRoute(
  id: keyof ReturnType<typeof createWorkloadMappingRoutes>,
): NextRouteHandler {
  return (request, context) => {
    workloadMappingRoutes ??= createWorkloadMappingRoutes(enterpriseWorkloadMappingDependencies())
    return workloadMappingRoutes[id](request, context)
  }
}

let reviewCursorSigner: HmacEnterpriseReviewCursor | null = null
export function enterpriseReviewDependencies() {
  const common = enterpriseDependencies()
  const database = getDatabase(getServerContainer().config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const unitOfWork: EnterpriseReviewUnitOfWork = database.ok
    ? new DrizzleEnterpriseReviewUnitOfWork(database.db)
    : { readSnapshot: unavailable }
  // 로컬 프로세스의 요청 무결성 키다. 새 자격 증명·지속 접근은 만들지 않는다.
  reviewCursorSigner ??= new HmacEnterpriseReviewCursor(randomBytes(32), 'process-v1')
  return {
    ...common,
    unitOfWork,
    cursorSigner: reviewCursorSigner,
    authorizationNow: () => new Date(),
    pdfRenderer: new ChromiumEnterpriseReviewPdfRenderer(),
  }
}
let reviewRoutes: ReturnType<typeof createEnterpriseReviewRoutes> | null = null
let reviewPdfRoutes: ReturnType<typeof createEnterpriseReviewPdfRoutes> | null = null
export function enterpriseReviewRoute(
  id: keyof ReturnType<typeof createEnterpriseReviewRoutes> | 'pdf',
): NextRouteHandler {
  return (request, context) => {
    if (id === 'pdf') {
      reviewPdfRoutes ??= createEnterpriseReviewPdfRoutes(enterpriseReviewDependencies())
      return reviewPdfRoutes.pdf(request, context)
    }
    reviewRoutes ??= createEnterpriseReviewRoutes(enterpriseReviewDependencies())
    return reviewRoutes[id](request, context)
  }
}

export function enterpriseReviewExportDependencies() {
  const common = enterpriseReviewDependencies()
  const database = getDatabase(getServerContainer().config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const unitOfWork: EnterpriseReviewExportUnitOfWork = database.ok
    ? new DrizzleEnterpriseReviewExportUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable, writeSnapshot: unavailable }
  return {
    ...common,
    unitOfWork,
    exportWriterEnabled: process.env.ENTERPRISE_REVIEW_EXPORT_WRITES_ENABLED === 'true',
    artifactHasher: { sha256Bytes: common.hasher.sha256HexOfBytes.bind(common.hasher) },
    idempotency: database.ok
      ? { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher: common.hasher }
      : undefined,
  }
}
let reviewExportRoutes: ReturnType<typeof createEnterpriseReviewExportRoutes> | null = null
let reviewShareRoutes: ReturnType<typeof createEnterpriseReviewShareRoutes> | null = null
export function enterpriseReviewShareRoute(
  id: keyof ReturnType<typeof createEnterpriseReviewShareRoutes>,
): NextRouteHandler {
  return (request, context) => {
    reviewShareRoutes ??= createEnterpriseReviewShareRoutes(enterpriseReviewExportDependencies())
    return reviewShareRoutes[id](request, context)
  }
}
export function enterpriseReviewExportRoute(
  id: keyof ReturnType<typeof createEnterpriseReviewExportRoutes>,
): NextRouteHandler {
  return (request, context) => {
    reviewExportRoutes ??= createEnterpriseReviewExportRoutes(enterpriseReviewExportDependencies())
    return reviewExportRoutes[id](request, context)
  }
}

let legacyPlanRoutes: ReturnType<typeof createLegacyPlanLedgerRoutes> | null = null
export function enterpriseLegacyPlanLedgerRoute(
  id: keyof ReturnType<typeof createLegacyPlanLedgerRoutes>,
): NextRouteHandler {
  return (request, context) => {
    legacyPlanRoutes ??= createLegacyPlanLedgerRoutes(enterpriseDependencies())
    return legacyPlanRoutes[id](request, context)
  }
}
export function enterpriseCustomerReviewDependencies() {
  const common = enterpriseDependencies(),
    database = getDatabase(getServerContainer().config)
  const unavailable = async (): Promise<never> => {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  const customerReviewUnitOfWork: EnterpriseCustomerReviewUnitOfWork = database.ok
    ? new DrizzleCustomerReviewUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable }
  return {
    ...common,
    customerReviewUnitOfWork,
    customerReviewWriterEnabled: process.env.ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED === 'true',
  }
}
let customerReviewRoutes: ReturnType<typeof createEnterpriseCustomerReviewRoutes> | null = null
export function enterpriseCustomerReviewRoute(
  id: keyof ReturnType<typeof createEnterpriseCustomerReviewRoutes>,
): NextRouteHandler {
  return (request, context) => {
    customerReviewRoutes ??= createEnterpriseCustomerReviewRoutes(
      enterpriseCustomerReviewDependencies(),
    )
    return customerReviewRoutes[id](request, context)
  }
}

export function enterpriseBillingProductionDependencies() {
  const common = enterpriseDependencies(),
    database = getDatabase(getServerContainer().config),
    hasher = new Sha256Hasher(),
    unavailable = async (): Promise<never> => {
      throw new PlatformError('PLATFORM_NOT_CONFIGURED')
    }
  const unitOfWork = database.ok
    ? new DrizzleBillingProductionUnitOfWork(database.db)
    : { run: unavailable, readSnapshot: unavailable, revalidateReadAccess: unavailable }
  return {
    ...common,
    unitOfWork,
    hasher,
    parser: new ArchivedBillingCsvParser1(),
    fixtureReader: {
      get: billingDemoFixture,
      list: () =>
        BILLING_DEMO_FIXTURE_IDS.map((id) => {
          const { bytes, ...metadata } = billingDemoFixture(id)
          if (bytes.length === 0) throw new Error('Empty bundled billing fixture')
          return metadata
        }),
    },
    idempotency: database.ok
      ? { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher }
      : undefined,
  }
}
let enterpriseBillingProductionRoutes: ReturnType<typeof createBillingProductionRoutes> | null =
  null
export function enterpriseBillingProductionRoute(
  id: keyof ReturnType<typeof createBillingProductionRoutes>,
): NextRouteHandler {
  return (request, context) => {
    enterpriseBillingProductionRoutes ??= createBillingProductionRoutes(
      enterpriseBillingProductionDependencies(),
    )
    return enterpriseBillingProductionRoutes[id](request, context)
  }
}

export function customerReviewMaterialDependencies() {
  const common = enterpriseDependencies(),
    database = getDatabase(getServerContainer().config),
    unavailable = async (): Promise<never> => {
      throw new PlatformError('PLATFORM_NOT_CONFIGURED')
    }
  const unitOfWork: CustomerReviewMaterialUnitOfWork = database.ok
    ? new DrizzleCustomerReviewMaterialUnitOfWork(database.db, getEnterpriseCapabilities())
    : { run: unavailable, readSnapshot: unavailable }
  return {
    ...common,
    unitOfWork,
    customerReviewWriterEnabled: process.env.ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED === 'true',
  }
}
let customerReviewMaterialRoutes: ReturnType<typeof createCustomerReviewMaterialRoutes> | null =
  null
export function customerReviewMaterialRoute(
  id: keyof ReturnType<typeof createCustomerReviewMaterialRoutes>,
): NextRouteHandler {
  return (request, context) => {
    customerReviewMaterialRoutes ??= createCustomerReviewMaterialRoutes(
      customerReviewMaterialDependencies(),
    )
    return customerReviewMaterialRoutes[id](request, context)
  }
}

let providerInputConsumerRoutes: ReturnType<typeof createProviderInputConsumerRoutes> | null = null
export function enterpriseProviderInputConsumerRoute(
  id: keyof ReturnType<typeof createProviderInputConsumerRoutes>,
): NextRouteHandler {
  return (request, context) => {
    providerInputConsumerRoutes ??= createProviderInputConsumerRoutes(
      enterpriseObservationDependencies(),
    )
    return providerInputConsumerRoutes[id](request, context)
  }
}
