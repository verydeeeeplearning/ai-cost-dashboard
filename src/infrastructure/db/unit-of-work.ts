import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { DbPipelineStateStore } from './repositories/pipeline-state-store'
import { DbPublishedManifestStore } from './repositories/published-manifest-store'
import type { BillingConfirmationSignals } from '@/application/platform/ports/billing-confirmation-signals'
import { DrizzleAuditLog } from './repositories/audit-log'
import { DrizzleModelPerformancePublicationStore } from './repositories/model-performance-publication-store'
import { DbModelSourceHealthReader } from './repositories/model-source-health-reader'
import { DrizzleIdempotencyStore } from './repositories/idempotency-store'
import { DrizzleInvitationRepository } from './repositories/invitation-repository'
import { DrizzleMembershipRepository } from './repositories/membership-repository'
import { DrizzleOrganizationRepository } from './repositories/organization-repository'
import { DrizzleOrganizationUsageRepository } from './repositories/organization-usage-repository'
import { DrizzlePlatformRoleRepository } from './repositories/platform-role-repository'
import { DrizzleProjectRepository } from './repositories/project-repository'
import { DrizzleRevisionRepository } from './repositories/revision-repository'
import { DrizzleRunRepository } from './repositories/run-repository'
import { DrizzleScenarioRepository } from './repositories/scenario-repository'
import { DrizzleUserRepository } from './repositories/user-repository'
import { DrizzleWebhookEventStore } from './repositories/webhook-event-store'
import type { PlatformDatabase } from './repositories/platform-database'
import { DbReferenceDataRepository } from './repositories/db-reference-data-repository'
import { DbCatalogMetadata } from './repositories/db-catalog-metadata'
import { DrizzleActivityReader } from './repositories/activity-reader'
import { DrizzleBudgetBaselineRepository } from './repositories/budget-baseline-repository'
import { DrizzleComparisonRepository } from './repositories/comparison-repository'
import { DrizzlePublicLinkRepository } from './repositories/public-link-repository'
import { DrizzleCatalogPublicationWriter } from './repositories/catalog-publication-writer'
import { DrizzleChangeSetRepository } from './repositories/change-set-repository'
import { DbReleaseReferences } from './repositories/release-references'
import { DrizzleIngestionRepository } from './repositories/ingestion-repository'
import { DrizzleFxRevisionStore } from './repositories/fx-revision-store'
import { DrizzleFxPolicyStore } from './repositories/fx-policy-store'
import { DrizzleBillingRepository } from './repositories/billing-repository'
import { DrizzleBillingConnectionRepository } from './repositories/billing-connection-repository'
import { DrizzleActualsRepository } from './repositories/actuals-repository'
import { PublishedModelPerformanceRepository } from '@/infrastructure/reference-data/published-model-performance-repository'

/** 한 업무의 조직 변경, 감사 기록, 멱등 완료를 같은 DB 트랜잭션에 묶는다. */
export class DrizzleUnitOfWork implements UnitOfWork<BillingTransactionalPorts> {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly confirmationSignals?: (
      transaction: PlatformDatabase,
    ) => BillingConfirmationSignals,
  ) {}

  run<T>(work: (tx: BillingTransactionalPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      return work(createPlatformTransactionalPorts(db, this.confirmationSignals?.(db)))
    })
  }
}

/** 부모 transaction에 결합한다. 별도 transaction을 열지 않는다. */
export function createPlatformTransactionalPorts(
  db: PlatformDatabase,
  confirmationSignals?: BillingConfirmationSignals,
): BillingTransactionalPorts {
  return {
    pipeline: new DbPipelineStateStore(db),
    manifests: new DbPublishedManifestStore(db),
    ...(confirmationSignals ? { billingConfirmationSignals: confirmationSignals } : {}),
    webhookEvents: new DrizzleWebhookEventStore(db),
    users: new DrizzleUserRepository(db, true),
    referenceData: new DbReferenceDataRepository(db),
    catalogMetadata: new DbCatalogMetadata(db),
    modelPerformanceSnapshots: new PublishedModelPerformanceRepository(
      new DrizzleModelPerformancePublicationStore(db),
      new DrizzleMembershipRepository(db),
      new DrizzleUserRepository(db),
    ),
    releaseReferences: new DbReleaseReferences(db),
    organizations: new DrizzleOrganizationRepository(db, true),
    memberships: new DrizzleMembershipRepository(db),
    invitations: new DrizzleInvitationRepository(db),
    platformRoles: new DrizzlePlatformRoleRepository(db),
    usage: new DrizzleOrganizationUsageRepository(db, true),
    projects: new DrizzleProjectRepository(db, true),
    scenarios: new DrizzleScenarioRepository(db, true),
    revisions: new DrizzleRevisionRepository(db),
    runs: new DrizzleRunRepository(db),
    baselines: new DrizzleBudgetBaselineRepository(db),
    comparisons: new DrizzleComparisonRepository(db),
    publicLinks: new DrizzlePublicLinkRepository(db, true),
    ingestion: new DrizzleIngestionRepository(db),
    modelPerformance: new DrizzleModelPerformancePublicationStore(db),
    modelSourceHealth: new DbModelSourceHealthReader(db),
    fxRevisions: new DrizzleFxRevisionStore(db),
    fxPolicies: new DrizzleFxPolicyStore(db),
    billing: new DrizzleBillingRepository(db),
    billingConnections: new DrizzleBillingConnectionRepository(db),
    actuals: new DrizzleActualsRepository(db),
    changeSets: new DrizzleChangeSetRepository(db),
    publications: new DrizzleCatalogPublicationWriter(db),
    audit: new DrizzleAuditLog(db),
    activities: new DrizzleActivityReader(db),
    idempotency: new DrizzleIdempotencyStore(db),
  }
}
