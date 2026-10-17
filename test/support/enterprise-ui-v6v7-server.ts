import {
  enterpriseUiHostname,
  enterpriseUiOrigin,
  enterpriseUiPort,
  enterpriseUiOutputRoot,
} from './enterprise-ui-runtime-paths'
import { seedCounterShared, seedSharedBoundary } from './enterprise-ui-counter-shared-seed'
import { seedJ07Observations } from './enterprise-ui-j07-observations'
import { seedJ08Materials } from './enterprise-ui-j08-materials'
import { seedJ07Billing } from './enterprise-ui-j07-billing'
import { seedJ01PublicCandidates, J01_RELEASE_ID } from './enterprise-ui-j01-public-candidates'
import { fixedEvidenceRevision } from './enterprise-evidence'
import { installUiNextHttpRuntime, readUiNextHttpRuntime } from './enterprise-ui-next-http-runtime'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { seedUiBudgetLinkJourney } from './enterprise-ui-journey-seed'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { seedUiLegacy } from './enterprise-ui-v6v7-legacy-seed'
import { seedCanonicalBridgeMapping } from './enterprise-canonical-bridge-seed'
import { providerProductionEnvironment } from './provider-offering-production'
import { createLegacyPlanLedgerRoutes } from '@/infrastructure/http/routes/enterprise-legacy-plan-ledgers-api'
import { seedRepairApproval, seedRepairPortfolioChoices } from './enterprise-ui-v6v7-repair-seed'
import { seedUiExportPortfolio } from './enterprise-ui-export-portfolio'
import { DrizzleEnterpriseReviewUnitOfWork } from '@/infrastructure/db/enterprise-review-unit-of-work'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import { HmacEnterpriseReviewCursor } from '@/infrastructure/enterprise/enterprise-review-cursor'
import { ChromiumEnterpriseReviewPdfRenderer } from '@/infrastructure/enterprise/enterprise-review-pdf'
import { createEnterpriseReviewRoutes } from '@/infrastructure/http/routes/enterprise-reviews-api'
import {
  createEnterpriseReviewExportRoutes,
  type EnterpriseReviewExportApiDependencies,
} from '@/infrastructure/http/routes/enterprise-review-exports-api'
import { createEnterpriseReviewShareRoutes } from '@/infrastructure/http/routes/enterprise-review-shares-api'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { seedUiFinal } from './enterprise-ui-final-seed'
import { createEnterpriseOperationsRoutes } from '@/infrastructure/http/routes/enterprise-operations-api'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { createEnterpriseServiceOutcomeRoutes } from '@/infrastructure/http/routes/enterprise-service-outcomes-api'
import { createWorkloadMappingRoutes } from '@/infrastructure/http/routes/enterprise-workload-mapping-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createDecisionEvaluationOptionsRoute } from '@/infrastructure/http/routes/enterprise-decision-evaluation-options-api'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { DrizzleWorkloadMappingUnitOfWork } from '@/infrastructure/db/enterprise-workload-mapping-unit-of-work'
import { recordOperatingAudit } from '@/application/enterprise/use-cases/enterprise-operations'
import { recordWorkloadMappingAudit } from '@/application/enterprise/use-cases/workload-mappings'
import { createServer } from 'node:http'
import { randomUUID, createHash } from 'node:crypto'
import { writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createUiV6V7Fixture, crossContext, crossScope } from './enterprise-ui-v6v7-fixture'
import { syntheticScenario } from './application'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createEnterpriseInvestmentStateRoutes } from '@/infrastructure/http/routes/enterprise-investment-state-api'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import type { RouteHandler } from '@/infrastructure/http/route'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import { USER_ID, ORG_ID } from './platform-db'
async function main() {
  const port = enterpriseUiPort(3192)
  const hostname = enterpriseUiHostname(),
    origin = enterpriseUiOrigin(port)
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('합성 서버 포트 범위가 유효하지 않습니다.')
  process.env.NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT = String(port)
  const fixture = await createUiV6V7Fixture(),
    cost = await fixture.seedLedger()
  const unitOfWork = new DrizzleEnterpriseUnitOfWork(fixture.database.db),
    currentAccess = new DrizzleEnterpriseCurrentAccessReader(fixture.database.db)
  const parsed = parsePlatformConfig({
    DATABASE_URL: `postgresql://postgres@localhost:${port}/postgres?sslmode=disable`,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!parsed.ok) throw new Error('합성 config 오류')
  const logs: string[] = []
  const deps = {
    ...fixture.dependencies,
    config: parsed.config,
    requestId: randomUUID,
    now: () => 0,
    requestNow: () => crossContext.now,
    currentActor: { current: async () => crossContext.actor },
    log: (event: string) => {
      logs.push(event)
      if (JSON.parse(event).status >= 500) console.error(event)
    },
    unitOfWork,
    currentAccess,
    capabilities: enterpriseCapabilities({
      billing_scope: process.env.ENTERPRISE_BILLING_SCOPE_WRITES_ENABLED === 'true',
      operations: true,
      workload_mappings: true,
      provider_offerings: process.env.ENTERPRISE_UI_PROVIDER_INPUTS === 'true',
      tca: true,
      services: true,
      decisions: true,
      decision_evaluations: true,
      resources: true,
      commercial_contracts: true,
      portfolios: true,
      measurements: true,
      values: true,
      revenue: true,
    }),
    idempotency: {
      unitOfWork,
      store: new DrizzleIdempotencyStore(fixture.database.db),
      hasher: fixture.dependencies.hasher,
    },
  }
  const operatingUow = new DrizzleEnterpriseOperatingUnitOfWork(fixture.database.db, () =>
      crossContext.now.toISOString(),
    ),
    mappingUow = new DrizzleWorkloadMappingUnitOfWork(fixture.database.db, () =>
      crossContext.now.toISOString(),
    )
  const operatingRoutes = createEnterpriseOperationsRoutes({
    ...deps,
    unitOfWork: operatingUow,
    idempotency: { ...deps.idempotency, unitOfWork: operatingUow },
    audit: recordOperatingAudit,
  })
  const mappingRoutes = createWorkloadMappingRoutes({
    ...deps,
    unitOfWork: mappingUow,
    idempotency: { ...deps.idempotency, unitOfWork: mappingUow },
    audit: recordWorkloadMappingAudit,
  })
  let rendererDisabled = false,
    rendererCalls = 0
  const nativeRenderer = new ChromiumEnterpriseReviewPdfRenderer()
  const reviewDeps = {
    ...deps,
    unitOfWork: new DrizzleEnterpriseReviewUnitOfWork(fixture.database.db),
    cursorSigner: new HmacEnterpriseReviewCursor(new Uint8Array(32).fill(101)),
    authorizationNow: () => crossContext.now,
  }
  const exportUow = new DrizzleEnterpriseReviewExportUnitOfWork(fixture.database.db)
  const exportDeps: EnterpriseReviewExportApiDependencies = {
    ...reviewDeps,
    unitOfWork: exportUow,
    idempotency: { ...deps.idempotency, unitOfWork: exportUow },
    ids: { next: randomUUID },
    artifactHasher: {
      sha256Bytes: async (bytes) => createHash('sha256').update(bytes).digest('hex'),
    },
    exportWriterEnabled: true,
    pdfRenderer: {
      render: async (report) => {
        rendererCalls++
        if (rendererDisabled) throw new Error('synthetic renderer disabled')
        return nativeRenderer.render(report)
      },
    },
  }
  const exportRoutes = createEnterpriseReviewExportRoutes(exportDeps)
  const shareRoutes = createEnterpriseReviewShareRoutes(exportDeps)
  const reviewRoutes = createEnterpriseReviewRoutes(reviewDeps)
  const routes = {
    ...createLegacyPlanLedgerRoutes(deps),
    reviewReportRead: reviewRoutes.readReport,
    reviewExportCreate: exportRoutes.create,
    reviewReceiptRead: exportRoutes.receiptRead,
    reviewArtifactDownload: exportRoutes.download,
    reviewShareCreate: shareRoutes.create,
    reviewShareRead: shareRoutes.read,
    reviewShareDownload: shareRoutes.download,
    reviewShareRevoke: shareRoutes.revoke,
    ...createEnterpriseServiceRoutes(deps),
    ...createEnterpriseServiceOutcomeRoutes(deps),
    ...createEnterpriseDecisionRoutes(deps),
    decisionEvaluationOptionsRead: createDecisionEvaluationOptionsRoute(deps),
    ...operatingRoutes,
    operatingList: operatingRoutes.list,
    ...mappingRoutes,
    mappingList: mappingRoutes.list,
    ...createEnterpriseTcaRoutes(deps),
    ...createEnterpriseTcaLedgerRoutes(deps),
    ...createEnterpriseInvestmentRoutes(deps),
    ...createEnterpriseInvestmentStateRoutes(deps),
    ...createEnterpriseInvestmentComparisonRoutes(deps),
    ...createEnterpriseObservationRoutes({
      ...deps,
      unitOfWork: fixture.unitOfWork,
      idempotency: { ...deps.idempotency, unitOfWork: fixture.unitOfWork },
    }),
  }
  const projectUow = new DrizzleUnitOfWork(fixture.database.db)
  const budgetRoutes = createBudgetApiRoutes({
    ...deps,
    unitOfWork: projectUow,
    idempotency: { ...deps.idempotency, unitOfWork: projectUow },
    parser: new ScenarioInputParserAdapter(),
    timer: { nowMs: () => 0 },
  })
  const scenario = parseTcaScenarioInput({
    ...syntheticScenario(),
    schemaVersion: 7,
    tca: {
      ...crossScope,
      boundaryRevisionId: cost.boundary.id,
      boundaryHash: cost.boundary.payloadHash,
      ledgerRevisionId: cost.ledger.id,
      ledgerHash: cost.ledger.payloadHash,
      policyVersion: 'tca-recognition/1',
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'SYNTHETIC_PLANNING' },
    },
  })
  const preview = await new TcaEvaluations(deps).preview(crossContext, scenario)
  const initialTca = await unitOfWork.writeSnapshot((tx) =>
    new TcaEvaluations(deps).freeze(
      crossContext,
      { scenario, previewFingerprint: preview.fingerprint },
      tx,
    ),
  )
  const value = await new Observations(fixture.dependencies).revise(crossContext, {
    scope: crossScope,
    fields: fixture.valueFields(),
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
  const reviewSeed = await seedUiExportPortfolio(fixture, deps)
  const reviewTarget = {
    scope: reviewSeed.scope,
    kind: 'portfolio',
    runId: reviewSeed.fixed.id,
    expectedFingerprint: reviewSeed.fixed.document.fingerprint,
    returnPath: '/enterprise/synthetic-server/screens/reviews',
    returnPeriod: reviewSeed.period,
  }
  const repairPortfolioFields = await seedRepairPortfolioChoices(reviewSeed, deps)
  const repairSeed = await seedRepairApproval(fixture, deps)
  const finalSeed = await seedUiFinal(fixture, deps, cost)
  const legacySeed = await seedUiLegacy(fixture, deps, finalSeed)
  const providerFixture =
    process.env.ENTERPRISE_UI_PROVIDER_INPUTS === 'true'
      ? providerProductionEnvironment(
          { database: fixture.database, deps },
          { ...crossContext, now: new Date() },
        )
      : null
  const bridgeMapping =
    process.env.ENTERPRISE_UI_CANONICAL_BRIDGE === 'true'
      ? await mappingUow
          .readSnapshot(async (tx) => {
            const source = await tx.workloadMappings.readScenarioSource(crossScope, {
              projectId: finalSeed.projectId,
              scenarioRevisionId: finalSeed.scenarioRevisionId,
            })
            const workload = source?.registeredWorkloads[0]
            if (!workload) throw new Error('등록한 합성 작업량이 필요합니다.')
            return tx.workloadMappings.getRegistration(
              crossScope,
              workload.projectWorkloadId,
              finalSeed.scenarioRevisionId,
            )
          })
          .then(async (registration) => {
            if (!registration) throw new Error('고정 작업량 개정이 필요합니다.')
            const seeded = await seedCanonicalBridgeMapping({
              unitOfWork,
              context: { ...crossContext, now: new Date() },
              scope: crossScope,
              quantity: registration.quantity,
            })
            return {
              serviceId: seeded.serviceId,
              serviceRevisionId: seeded.serviceRevisionId,
              evidence: seeded.evidence,
              syntheticDependency: true,
            }
          })
      : null
  const budgetLinkJourney = await seedUiBudgetLinkJourney(fixture, deps)
  const j01 =
    process.env.ENTERPRISE_UI_J01 === 'true'
      ? await seedJ01PublicCandidates({
          database: fixture.database,
          uow: unitOfWork,
          applicability: fixture.applicability,
        })
      : null
  const j07 =
    process.env.ENTERPRISE_UI_J07 === 'true'
      ? await seedJ07Billing(fixture.database, crossContext)
      : null
  if (j07)
    await new Observations(fixture.dependencies).revise(crossContext, {
      scope: crossScope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'review_condition',
        serviceId: j07.service.service.id,
        targetRevisionId: j07.service.revision.id,
        condition: { kind: 'evidence_event', event: 'corrected' },
      },
    })
  const j08 =
    process.env.ENTERPRISE_UI_J08_MATERIALS === 'true'
      ? await seedJ08Materials(fixture.database, crossContext, crossScope.organizationId, {
          includeCommercial: process.env.ENTERPRISE_UI_J08_FULL_FOLLOWUP === 'true',
        })
      : null
  const counterShared =
    process.env.ENTERPRISE_UI_COUNTER_SHARED === 'true' && j07
      ? await seedCounterShared(deps, scenario, j07, finalSeed.resourceFields.period)
      : null
  const j01Rights = new Map(j01?.bindings.map((b) => [b.source.id, b.rights]) ?? [])
  const bootstrap: ServerWorkspaceBootstrap = {
    ...finalSeed,
    ...(j08
      ? {
          customerPublicReferences: j08.publicReferences,
          customerMaterials: {
            serviceId: j08.serviceId,
            period: j08.period,
            candidates: j08.candidates,
          },
        }
      : {}),
    ...(j07
      ? {
          billing: j07.fields,
          ...(process.env.ENTERPRISE_UI_J07_NATIVE === 'true'
            ? {
                billingObservation: await seedJ07Observations(
                  fixture.database,
                  crossContext,
                  j07.service,
                  j07.definition,
                ),
              }
            : {}),
        }
      : {}),
    ...(j01
      ? {
          publicApi: {
            releaseId: J01_RELEASE_ID,
            bindings: j01.bindings.map((b) => ({
              priceRevisionId: b.price.id,
              priceHash: b.price.contentHash,
              ref: b.ref,
            })),
          },
        }
      : {}),
    portfolioFields: repairPortfolioFields,
    scenario,
    serviceId: fixture.service.entityId,
    costLedgerRevisionId: cost.ledger.id,
    valueRevisionIds: [value.revision.id],
    measurement: {
      fields: fixture.measurementFields(),
      sourceText: fixture.measurementText(),
      sourceLocation: 'upload:ui-server-synthetic',
    },
  }
  const entries: readonly [string, string, keyof typeof routes, string[]][] = [
    ['GET', 'reviews/([^/]+)/([^/]+)', 'reviewReportRead', ['reportKind', 'runId']],
    ['POST', 'review-exports', 'reviewExportCreate', []],
    ['GET', 'review-exports/([^/]+)', 'reviewReceiptRead', ['exportId']],
    ['GET', 'review-exports/([^/]+)/download', 'reviewArtifactDownload', ['exportId']],
    ['POST', 'review-shares', 'reviewShareCreate', []],
    ['GET', 'review-shares/([^/]+)', 'reviewShareRead', ['shareId']],
    ['GET', 'review-shares/([^/]+)/download', 'reviewShareDownload', ['shareId']],
    ['POST', 'review-shares/([^/]+)/revoke', 'reviewShareRevoke', ['shareId']],
    ['POST', 'services', 'servicesCreate', []],
    ['GET', 'services', 'servicesList', []],
    ['GET', 'services/([^/]+)', 'serviceRead', ['serviceId']],
    ['POST', 'services/([^/]+)/revisions', 'serviceRevise', ['serviceId']],
    ['POST', 'services/([^/]+)/outcomes', 'serviceOutcomeSave', ['serviceId']],
    ['GET', 'services/([^/]+)/outcomes/([^/]+)', 'serviceOutcomeRead', ['serviceId', 'revisionId']],
    ['POST', 'operating-models/sensitivity', 'sensitivity', []],
    ['POST', 'operating-models', 'modelCreate', []],
    ['POST', 'operating-models/([^/]+)/revisions', 'modelRevise', ['recordId']],
    ['GET', 'operating-models/([^/]+)', 'modelRead', ['recordId']],
    ['POST', 'demand-policies', 'demandCreate', []],
    ['POST', 'demand-policies/([^/]+)/revisions', 'demandRevise', ['recordId']],
    ['GET', 'demand-policies/([^/]+)', 'demandRead', ['recordId']],
    ['POST', 'redeployment-plans', 'redeploymentCreate', []],
    ['GET', 'redeployment-plans/([^/]+)', 'redeploymentRead', ['recordId']],
    ['POST', 'redeployment-plans/([^/]+)/events', 'eventAppend', ['recordId']],
    ['GET', 'services/([^/]+)/operations', 'operatingList', ['serviceId']],
    ['POST', 'project-workloads', 'register', []],
    ['GET', 'project-workloads/([^/]+)', 'registration', ['projectWorkloadId']],
    [
      'GET',
      'projects/([^/]+)/scenario-revisions/([^/]+)/workload-source',
      'source',
      ['projectId', 'scenarioRevisionId'],
    ],
    ['GET', 'project-workloads/([^/]+)/workload-bindings', 'mappingList', ['projectWorkloadId']],
    ['POST', 'workload-bindings', 'createBinding', []],
    ['POST', 'workload-bindings/([^/]+)/revisions', 'reviseBinding', ['recordId']],
    ['GET', 'workload-bindings/([^/]+)', 'readBinding', ['recordId']],
    ['POST', 'workload-split-policies', 'createSplitPolicy', []],
    ['POST', 'workload-split-policies/([^/]+)/revisions', 'reviseSplitPolicy', ['recordId']],
    ['GET', 'workload-split-policies/([^/]+)', 'readSplitPolicy', ['recordId']],
    ['POST', 'decision-cases', 'casesCreate', []],
    ['GET', 'decision-cases', 'casesList', []],
    ['GET', 'decision-cases/([^/]+)', 'caseRead', ['caseId']],
    [
      'GET',
      'decision-cases/([^/]+)/evaluation-options',
      'decisionEvaluationOptionsRead',
      ['caseId'],
    ],
    ['POST', 'decision-cases/([^/]+)/revisions', 'caseRevise', ['caseId']],
    ['POST', 'decision-cases/([^/]+)/evaluations/preview', 'decisionPreview', ['caseId']],
    ['POST', 'decision-cases/([^/]+)/evaluations', 'decisionFreeze', ['caseId']],
    [
      'GET',
      'decision-cases/([^/]+)/evaluations/([^/]+)',
      'decisionEvaluationRead',
      ['caseId', 'evaluationRunId'],
    ],
    ['POST', 'decision-cases/([^/]+)/decisions', 'decisionRecord', ['caseId']],
    [
      'GET',
      'decision-cases/([^/]+)/decisions/([^/]+)',
      'decisionRecordRead',
      ['caseId', 'recordId'],
    ],
    ['POST', 'baseline-mappings', 'baselineMappingCreate', []],
    ['GET', 'baseline-mapping-revisions/([^/]+)', 'baselineMappingRead', ['revisionId']],
    ['POST', 'portfolios', 'portfolioCreate', []],
    ['GET', 'portfolios/([^/]+)', 'portfolioRead', ['portfolioId']],
    ['POST', 'portfolios/([^/]+)/revisions', 'portfolioRevise', ['portfolioId']],
    ['POST', 'portfolios/([^/]+)/previews', 'portfolioPreview', ['portfolioId']],
    ['POST', 'portfolios/([^/]+)/evaluations', 'portfolioFreeze', ['portfolioId']],
    [
      'GET',
      'portfolios/([^/]+)/evaluations/([^/]+)',
      'portfolioEvaluationRead',
      ['portfolioId', 'evaluationRunId'],
    ],
    [
      'POST',
      'portfolios/([^/]+)/evaluations/([^/]+)/export',
      'portfolioExport',
      ['portfolioId', 'evaluationRunId'],
    ],
    ['POST', 'portfolios/([^/]+)/decisions', 'portfolioDecide', ['portfolioId']],
    ['POST', 'legacy-plan-ledgers/preview', 'legacyPlanPreview', []],
    ['POST', 'legacy-plan-ledgers', 'legacyPlanCreate', []],
    ['GET', 'legacy-plan-projections/([^/]+)', 'legacyPlanRead', ['projectionId']],
    ['POST', 'tca-ledgers', 'tcaLedgerCreate', []],
    ['POST', 'tca-ledgers/([^/]+)/revisions', 'tcaLedgerRevise', ['ledgerId']],
    ['GET', 'tca-ledgers/([^/]+)', 'tcaLedgerRead', ['ledgerId']],
    ['GET', 'tca-ledger-revisions/([^/]+)', 'tcaLedgerReadFixed', ['revisionId']],
    ['POST', 'tca-evaluations/preview', 'tcaPreview', []],
    ['POST', 'tca-evaluations', 'tcaFreeze', []],
    ['GET', 'tca-evaluations/([^/]+)', 'tcaRead', ['runId']],
    ['POST', 'tca-evaluations/([^/]+)/export', 'tcaExport', ['runId']],
    ['POST', 'observations', 'observationRevise', []],
    ['GET', 'observations/([^/]+)/([^/]+)', 'observationRead', ['recordKind', 'entityId']],
    ['GET', 'commercial-plans/([^/]+)/preview', 'commercialPreview', ['revisionId']],
    ['POST', 'revenue-imports', 'revenuePreview', []],
    ['GET', 'revenue-imports/([^/]+)', 'revenueRead', ['importId']],
    ['POST', 'revenue-imports/([^/]+)/validate', 'revenueValidate', ['importId']],
    ['POST', 'revenue-imports/([^/]+)/confirm', 'revenueConfirm', ['importId']],
    ['POST', 'revenue-imports/([^/]+)/reject', 'revenueReject', ['importId']],
    ['POST', 'measurement-imports', 'measurementPreview', []],
    ['GET', 'measurement-imports/([^/]+)', 'measurementRead', ['importId']],
    ['POST', 'measurement-imports/([^/]+)/validate', 'measurementValidate', ['importId']],
    ['POST', 'measurement-imports/([^/]+)/confirm', 'measurementConfirm', ['importId']],
    ['POST', 'measurement-imports/([^/]+)/reject', 'measurementReject', ['importId']],
    ['GET', 'measurement-datasets/([^/]+)', 'datasetRead', ['revisionId']],
    ['POST', 'economic-evaluations', 'economicEvaluate', []],
    ['GET', 'economic-evaluations/([^/]+)', 'economicRead', ['runId']],
    ['POST', 'resource-allocations', 'resourceAllocationCreate', []],
    [
      'POST',
      'resource-allocations/([^/]+)/revisions',
      'resourceAllocationRevise',
      ['allocationId'],
    ],
    ['GET', 'resource-allocation-revisions/([^/]+)', 'resourceAllocationRead', ['revisionId']],
    [
      'POST',
      'portfolios/([^/]+)/dependency-previews',
      'portfolioDependenciesPreview',
      ['portfolioId'],
    ],
    [
      'POST',
      'portfolios/([^/]+)/dependency-inclusions',
      'portfolioDependenciesInclude',
      ['portfolioId'],
    ],
    ['GET', 'portfolios/([^/]+)/current-decision', 'portfolioCurrentDecision', ['portfolioId']],
    ['GET', 'portfolios/([^/]+)/authorizations', 'portfolioCurrentAuthorization', ['portfolioId']],
    ['GET', 'portfolios/([^/]+)/budget-links', 'portfolioBudgetLinksRead', ['portfolioId']],
    ['POST', 'portfolios/([^/]+)/authorizations', 'portfolioAuthorize', ['portfolioId']],
    ['POST', 'portfolios/([^/]+)/budget-links', 'portfolioBudget', ['portfolioId']],
    ['POST', 'resource-pools', 'resourceCreate', []],
    ['GET', 'resource-pools/([^/]+)', 'resourceRead', ['resourceId']],
    ['POST', 'resource-pools/([^/]+)/revisions', 'resourceRevise', ['resourceId']],
    ['POST', 'commercial-contracts', 'contractCreate', []],
    ['GET', 'commercial-contracts/([^/]+)', 'contractRead', ['contractId']],
    ['POST', 'commercial-contracts/([^/]+)/revisions', 'contractRevise', ['contractId']],
    ['POST', 'resource-change-previews', 'resourceChangePreview', []],
    ['POST', 'contract-transition-previews', 'contractTransitionPreview', []],
    ['POST', 'investment-cash-flow-previews', 'investmentCashFlowPreview', []],
  ]
  const nextHttp = process.env.ENTERPRISE_UI_NEXT_HTTP === 'true'
  if (nextHttp) {
    await import('next/dist/server/node-environment')
    const { createServerContainer } = await import('@/infrastructure/config/server-container')
    const container = createServerContainer(
      {
        DATABASE_URL: `postgresql://postgres@localhost:${port}/isolated_fixture?sslmode=disable`,
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: fixture.database.db as unknown as PlatformDatabase, log: () => {} },
    )
    installUiNextHttpRuntime({
      database: fixture.database.db as unknown as PlatformDatabase,
      capabilities: deps.capabilities,
      containerReads: 0,
      databaseReads: 0,
      actor: crossContext.actor,
      container: {
        ...container,
        identity: () => ({
          currentActor: {
            current: async () => {
              const actor = readUiNextHttpRuntime().actor
              if (!actor) throw new PlatformError('UNAUTHENTICATED')
              return actor
            },
          },
          identityProvider: {
            verifiedProfile: async () => {
              throw new Error('실제 고객 인증은 보류')
            },
          },
        }),
      },
    })
  }
  const nextRoot = fileURLToPath(new URL('../../', import.meta.url))
  const { default: next } = await import('next')
  const application = next({
    dev: true,
    hostname,
    port,
    dir: nextRoot,
    ...(nextHttp ? { webpack: true } : {}),
  })
  await application.prepare()
  const handle = application.getRequestHandler()
  let failure = false
  const journal: Array<{ transport?: string; [key: string]: unknown }> = []
  const stats = async () =>
    (
      await fixture.database.client.query(
        `select (select count(*)::int from billing_ledger_materializations) billing_native_ledgers,(select count(*)::int from billing_dataset_heads) billing_heads,(select count(*)::int from billing_imports) billing_imports,(select count(*)::int from enterprise_billing_admissions) billing_admissions,(select count(*)::int from enterprise_billing_mapping_revisions) billing_mapping_revisions,(select count(*)::int from observation_revisions where record_kind='review_signal') review_signals,(select count(*)::int from customer_review_material_revisions) customer_materials,(select count(*)::int from customer_review_evaluation_links) customer_evaluations,(select count(*)::int from customer_review_material_commands) customer_material_commands,(select count(*)::int from enterprise_customer_review_creations) customer_reviews,(select count(*)::int from enterprise_review_export_receipts) receipts,(select count(*)::int from enterprise_review_export_artifacts) artifacts,(select count(*)::int from enterprise_review_shares) shares,(select count(*)::int from enterprise_review_share_events) share_events,(select count(*)::int from tca_evaluations) tca,(select count(*)::int from measurement_imports) imports,(select count(*)::int from measurement_dataset_revisions) datasets,(select count(*)::int from observation_revisions where record_kind='economic_evaluation') economic,(select count(*)::int from observation_revenue_imports) revenue_imports,(select count(*)::int from observation_revisions where record_kind='revenue_dataset') revenue_datasets,(select count(*)::int from budget_baselines) baselines,(select count(*)::int from audit_events) audit,(select count(*)::int from idempotency_keys where status='completed') completed_keys`,
      )
    ).rows[0]
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url!, origin)
      if (url.pathname === '/__ui-fixture/next-http-status') {
        res.setHeader('Content-Type', 'application/json')
        res.end(
          JSON.stringify(
            nextHttp
              ? {
                  enabled: true,
                  hostname,
                  origin,
                  injection:
                    'test-only DB resolver and synthetic actor; production route/composition/factory unchanged',
                  containerReads: readUiNextHttpRuntime().containerReads,
                  databaseReads: readUiNextHttpRuntime().databaseReads,
                  actualNextRequests: journal.filter(
                    (x) => x.transport === 'actual-next-http-webpack',
                  ).length,
                }
              : { enabled: false },
          ),
        )
        return
      }
      if (url.pathname === '/__ui-fixture/legacy-seed') {
        res.setHeader('Cache-Control', 'private, no-store')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(legacySeed))
        return
      }
      if (url.pathname === '/__ui-fixture/budget-link-journey') {
        res.setHeader('Cache-Control', 'private, no-store')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(budgetLinkJourney))
        return
      }
      if (url.pathname === '/__ui-fixture/repair-portfolio') {
        res.setHeader('Cache-Control', 'private, no-store')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(repairSeed))
        return
      }
      if (url.pathname === '/__ui-fixture/review-target') {
        res.setHeader('Cache-Control', 'private, no-store')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(reviewTarget))
        return
      }
      if (url.pathname === '/__ui-fixture/counter-shared-seed') {
        res.setHeader('Cache-Control', 'private, no-store')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ ...counterShared, wrongRunId: initialTca.id }))
        return
      }
      if (url.pathname === '/__ui-fixture/bootstrap') {
        res.setHeader('Cache-Control', 'private, no-store')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ ...bootstrap, initialRunId: initialTca.id }))
        return
      }
      if (
        url.pathname === '/__ui-fixture/legacy-stats' &&
        req.headers.authorization === 'Bearer synthetic-session'
      ) {
        const result = await fixture.database.client.query(
          `select (select count(*)::int from tca_legacy_plan_projections) proofs,(select count(*)::int from tca_ledger_revisions) ledgers,(select count(*)::int from tca_evaluations) tca,(select count(*)::int from audit_events) audit`,
        )
        const original = await fixture.database.client.query(
          'select input::text,input_hash from scenario_revisions where id=$1',
          [finalSeed.scenarioRevisionId],
        )
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ counts: result.rows[0], original: original.rows }))
        return
      }
      if (url.pathname.startsWith('/__ui-fixture/')) {
        if (req.headers.authorization !== 'Bearer synthetic-session') {
          res.statusCode = 401
          res.end()
          return
        }
        if (url.pathname === '/__ui-fixture/canonical-mapping' && bridgeMapping) {
          res.setHeader('Cache-Control', 'private, no-store')
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(bridgeMapping))
          return
        }
        if (
          url.pathname === '/__ui-fixture/provider-evidence' &&
          providerFixture &&
          req.method === 'POST'
        ) {
          let body = ''
          for await (const chunk of req) body += String(chunk)
          const { offeringId } = JSON.parse(body) as { offeringId: string }
          const view = await providerFixture.service.read(
            providerFixture.context,
            crossScope,
            offeringId,
          )
          const proof = await providerFixture.capture(view)
          res.setHeader('Cache-Control', 'private, no-store')
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ link: proof.link, syntheticDependency: true }))
          return
        }
        if (url.pathname === '/__ui-fixture/stats') {
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              counts: await stats(),
              rendererCalls,
              reviewTarget,
              journal,
              logs,
              initialRunId: initialTca.id,
              bootstrap,
              dataDirectory: fixture.dataDirectory,
            }),
          )
          return
        }
        if (url.pathname === '/__ui-fixture/shutdown' && req.method === 'POST') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ closing: true }))
          setTimeout(() => void close(), 100)
          return
        }
        let text = ''
        for await (const chunk of req) text += String(chunk)
        const input = JSON.parse(text || '{}')
        if (url.pathname === '/__ui-fixture/shared-boundary' && counterShared) {
          if (typeof input.allocationRevisionId !== 'string' || Object.keys(input).length !== 1)
            throw new Error('배부 고정 ID만 허용')
          const fixed = await seedSharedBoundary(deps, input.allocationRevisionId)
          res.setHeader('Cache-Control', 'private, no-store')
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(fixed))
          return
        }
        if (url.pathname === '/__ui-fixture/billing-control' && j07) {
          if (!['allowed', 'denied'].includes(input.process) || typeof input.sourceId !== 'string')
            throw new Error('합성 source/processing 값 필요')
          const context = { ...crossScope, scope: 'organization' as const }
          const updated = await unitOfWork.writeSnapshot(async (tx) => {
            const rights = await tx.evidence.requireCurrentRights(
              context,
              input.sourceId,
              ['read'],
              new Date().toISOString(),
            )
            const next = fixedEvidenceRevision({
              ...rights,
              id: randomUUID(),
              parentRevisionId: rights.id,
              revisionNo: rights.revisionNo + 1,
              createdAt: new Date().toISOString(),
              permissions: { ...rights.permissions, process: input.process },
            })
            if (
              !(await tx.evidence.saveRightsRevision(context, {
                revision: next,
                expectedRevisionId: rights.id,
                expectedGeneration: rights.revisionNo,
              }))
            )
              throw new Error('합성 청구 권리 CAS 충돌')
            return next.id
          })
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ syntheticRights: true, rightsRevisionId: updated }))
          return
        }
        if (url.pathname === '/__ui-fixture/customer-material-control' && j08) {
          if (
            !['allowed', 'denied'].includes(input.permission) ||
            typeof input.sourceId !== 'string'
          )
            throw new Error('합성 source/processing 값 필요')
          const context = {
            ...crossScope,
            dataMode: 'customer' as const,
            scope: 'organization' as const,
          }
          const updated = await unitOfWork.writeSnapshot(async (tx) => {
            const control = await tx.evidence.getSourceControl(context, input.sourceId)
            const rights = control?.currentRightsRevisionId
              ? await tx.evidence.getRightsRevision(context, control.currentRightsRevisionId)
              : null
            if (!rights) throw new Error('합성 고정 권리 필요')
            const next = fixedEvidenceRevision({
              ...rights,
              id: randomUUID(),
              parentRevisionId: rights.id,
              revisionNo: rights.revisionNo + 1,
              createdAt: new Date().toISOString(),
              permissions: {
                ...rights.permissions,
                [input.purpose === 'read' ? 'read' : 'process']: input.permission,
              },
            })
            if (
              !(await tx.evidence.saveRightsRevision(context, {
                revision: next,
                expectedRevisionId: rights.id,
                expectedGeneration: rights.revisionNo,
              }))
            )
              throw new Error('합성 고객 자료 권리 CAS 충돌')
            return next.id
          })
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ syntheticRights: true, rightsRevisionId: updated }))
          return
        }
        if (url.pathname === '/__ui-fixture/j01-control' && j01) {
          for (const b of j01.bindings) {
            const rights = j01Rights.get(b.source.id)!
            const next = fixedEvidenceRevision({
              ...rights,
              id: randomUUID(),
              parentRevisionId: rights.id,
              revisionNo: rights.revisionNo + 1,
              permissions: { ...rights.permissions, ...input.permissions },
            })
            const saved = await unitOfWork.writeSnapshot((tx) =>
              tx.evidence.saveRightsRevision(
                { scope: 'public' },
                {
                  revision: next,
                  expectedRevisionId: rights.id,
                  expectedGeneration: rights.revisionNo,
                },
              ),
            )
            if (!saved) throw new Error('J01 합성 권리 CAS 충돌')
            j01Rights.set(b.source.id, next)
          }
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ syntheticRights: true, sources: j01Rights.size }))
          return
        }
        if (url.pathname === '/__ui-fixture/control') {
          if (nextHttp && Object.hasOwn(input, 'nextActor'))
            readUiNextHttpRuntime().actor = input.nextActor === 'none' ? null : crossContext.actor
          if (input.permissions) await fixture.reviseRights(input.permissions)
          if (input.state)
            await fixture.reviseState({ state: input.state, reasonCode: 'UI_SYNTHETIC_STATE' })
          if (input.role)
            await fixture.database.client.query(
              'update memberships set roles=$1::text[] where organization_id=$2 and user_id=$3',
              [[input.role], ORG_ID, USER_ID],
            )
          if (input.memberStatus)
            await fixture.database.client.query(
              "update memberships set status=$1,removed_at=case when $1='removed' then now() else null end where organization_id=$2 and user_id=$3",
              [input.memberStatus, ORG_ID, USER_ID],
            )
          if (input.failure !== undefined) failure = input.failure
          if (input.rendererDisabled !== undefined) rendererDisabled = input.rendererDisabled
          if (input.auditFailure === true)
            await fixture.database.client.exec(
              `create function ui_reject_audit() returns trigger language plpgsql as $$ begin raise exception 'synthetic audit failure'; end $$; create trigger ui_reject_audit before insert on audit_events for each row execute function ui_reject_audit()`,
            )
          if (input.auditFailure === false)
            await fixture.database.client.exec(
              'drop trigger if exists ui_reject_audit on audit_events; drop function if exists ui_reject_audit()',
            )
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(await stats()))
          return
        }
        res.statusCode = 404
        res.end()
        return
      }
      if (nextHttp && req.headers['x-ui-next-http'] === '1' && url.pathname.startsWith('/api/')) {
        const start = Date.now()
        res.setHeader('X-UI-Test-Transport', 'actual-next-http-webpack')
        await handle(req, res)
        const { getRequestMeta } = await import('next/dist/server/request-meta')
        const nextInitUrl = getRequestMeta(req, 'initURL')
        process.stdout.write(
          JSON.stringify({ uiNextOrigin: req.headers.origin, nextInitUrl }) + '\n',
        )
        journal.push({
          transport: 'actual-next-http-webpack',
          requestOrigin: req.headers.origin ?? null,
          nextInitUrl,
          method: req.method,
          path: url.pathname,
          query: url.search,
          status: res.statusCode,
          durationMs: Date.now() - start,
        })
        return
      }
      const budgetMatch = url.pathname.match(/^\/api\/projects\/([^/]+)\/budget-baselines$/)
      if (budgetMatch && (req.method === 'GET' || req.method === 'POST')) {
        if (req.headers.authorization !== 'Bearer synthetic-session') {
          res.statusCode = 401
          res.end()
          return
        }
        let body = ''
        for await (const chunk of req) body += String(chunk)
        const headers = new Headers()
        for (const [key, value] of Object.entries(req.headers))
          if (typeof value === 'string') headers.set(key, value)
        const response = await budgetRoutes[req.method === 'GET' ? 'F1' : 'F2'](
          new Request(url, { method: req.method, headers, ...(body ? { body } : {}) }),
          { params: Promise.resolve({ projectId: budgetMatch[1]! }) },
        )
        const bytes = Buffer.from(await response.arrayBuffer())
        journal.push({
          method: req.method,
          path: url.pathname,
          query: url.search,
          status: response.status,
          key: req.headers['idempotency-key'] ?? null,
          bodyHash: await deps.hasher.sha256Hex(body),
          responseHash: createHash('sha256').update(bytes).digest('hex'),
          headers: Object.fromEntries(response.headers),
        })
        res.statusCode = response.status
        response.headers.forEach((value, key) => res.setHeader(key, value))
        res.end(bytes)
        return
      }
      const match = url.pathname.match(/^\/api\/organizations\/([^/]+)\/enterprise\/(.+)$/)
      if (match) {
        if (req.headers.authorization !== 'Bearer synthetic-session') {
          res.statusCode = 401
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ code: 'UNAUTHENTICATED' }))
          return
        }
        const entry = entries.find(
          ([method, path]) => method === req.method && new RegExp(`^${path}$`).test(match[2]!),
        )
        if (!entry) {
          res.statusCode = 404
          res.end()
          return
        }
        const found = match[2]!.match(new RegExp(`^${entry[1]}$`))!,
          params: Record<string, string> = { organizationId: match[1]! }
        entry[3].forEach((key, index) => (params[key] = found[index + 1]!))
        let body = ''
        for await (const chunk of req) body += String(chunk)
        if (failure) {
          res.statusCode = 503
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ code: 'SYNTHETIC_SERVER_FAILURE', retryable: true }))
          return
        }
        const headers = new Headers()
        for (const [key, value] of Object.entries(req.headers))
          if (typeof value === 'string') headers.set(key, value)
        const request = new Request(url, {
            method: req.method,
            headers,
            ...(body ? { body } : {}),
          }),
          response = await (routes[entry[2]] as RouteHandler)(request, {
            params: Promise.resolve(params),
          })
        const responseBody = Buffer.from(await response.arrayBuffer())
        journal.push({
          method: req.method,
          path: url.pathname,
          query: url.search,
          status: response.status,
          key: req.headers['idempotency-key'] ?? null,
          bodyHash: await deps.hasher.sha256Hex(body),
          responseHash: createHash('sha256').update(responseBody).digest('hex'),
          headers: Object.fromEntries(response.headers),
        })
        res.statusCode = response.status
        response.headers.forEach((value, key) => res.setHeader(key, value))
        res.end(responseBody)
        return
      }
      await handle(req, res)
    } catch (error) {
      console.error(error)
      res.statusCode = 500
      res.end('SYNTHETIC_FIXTURE_FAILURE')
    }
  })
  // 계측 API와 브라우저가 같은 localhost HTTP 서버의 연결을 재사용한다.
  server.keepAliveTimeout = 60_000
  server.headersTimeout = 65_000
  server.listen(port, hostname, () => console.log(`UI V6/V7 synthetic HTTP/DB server ${origin}`))
  const close = async () => {
    const output = enterpriseUiOutputRoot(
      'output/enterprise-ui-v6v7',
      'ENTERPRISE_UI_OUTPUT_DIRECTORY',
    )
    await mkdir(output, { recursive: true })
    await writeFile(
      `${output}/server-journal.json`,
      JSON.stringify(
        { journal, counts: await stats(), dataDirectory: fixture.dataDirectory },
        null,
        2,
      ),
    )
    server.close()
    await fixture.close()
    await application.close()
    process.exit(0)
  }
  process.on('SIGINT', () => void close())
  process.on('SIGTERM', () => void close())
}
void main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
