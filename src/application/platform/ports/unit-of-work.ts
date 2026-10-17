import type { ActualsRepository } from './actuals'
import type {
  PipelineStateStore,
  PublishedManifestStore,
} from '@/application/reference-data/pipeline-ports'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import type { ModelPerformancePublicationStore } from './model-performance-publications'
import type { ModelSourceHealthReader } from './model-source-health'
import type { AuditLog, AuditReader } from './audit-log'
import type { IdempotencyStore } from './idempotency-store'
import type { WebhookEventStore } from './webhook-event-store'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type { CatalogMetadataReader } from './catalog-metadata'
import type { ReleaseReferenceSources } from './release-references'
import type { IngestionRepository } from './ingestion'
import type { FxPolicyStore, FxRevisionRepository, FxRevisionStore } from './fx-revisions'
import type { ChangeSetRepository } from './change-sets'
import type { BillingRepository } from './billing'
import type { BillingConfirmationSignals } from './billing-confirmation-signals'
import type { BillingConnectionRepository } from './billing-connections'
import type { CatalogPublicationWriter } from './catalog-publication-writer'
import type { ActivityReader } from './activity-reader'
import type { BudgetBaselineRepository } from './budget-baselines'
import type { ComparisonRepository } from './comparisons'
import type { PublicLinkRepository } from './public-links'
import type {
  ProjectRepository,
  RevisionRepository,
  RunRepository,
  ScenarioRepository,
} from './project-repositories'
import type {
  InvitationRepository,
  MembershipRepository,
  OrganizationRepository,
  OrganizationUsageRepository,
  PlatformRoleRepository,
  UserRepository,
} from './repositories'

/** 업무 변경과 성공 응답의 멱등 기록을 같은 트랜잭션에 묶는 포트다. */
export interface TransactionalPorts {
  readonly idempotency: Pick<IdempotencyStore, 'complete'>
  readonly audit: AuditLog
}

export interface IdentityTransactionalPorts extends TransactionalPorts {
  readonly activities?: ActivityReader
  readonly webhookEvents: WebhookEventStore
  readonly audit: AuditLog & AuditReader
  readonly users: UserRepository
  readonly organizations: OrganizationRepository
  readonly memberships: MembershipRepository
  readonly invitations: InvitationRepository
  readonly platformRoles: PlatformRoleRepository
  readonly usage: OrganizationUsageRepository
}

/** 단계 5의 조직 자료는 신원·감사·멱등 기록과 같은 트랜잭션에서 바꾼다. */
export interface ProjectTransactionalPorts extends IdentityTransactionalPorts {
  readonly referenceData: ReferenceDataRepository
  readonly catalogMetadata: CatalogMetadataReader
  readonly modelPerformanceSnapshots?: ModelPerformanceRepository
  /**
   * 형식 5의 공개·계약 참조를 해석하고, 해석한 범위의 기준정보를 읽는다(2C 단계 3). 없으면(시험용 가짜 저장소) 공개
   * 기준정보만 사용한다.
   */
  readonly releaseReferences?: ReleaseReferenceSources
  readonly projects: ProjectRepository
  readonly scenarios: ScenarioRepository
  readonly revisions: RevisionRepository
  readonly runs: RunRepository
  readonly baselines: BudgetBaselineRepository
  readonly comparisons: ComparisonRepository
  readonly publicLinks: PublicLinkRepository
}

/** 조직 수동 환율과 기본 환율 정책(2C 6-3)은 조직 확인·감사·멱등 기록과 같은 트랜잭션에서 바꾼다. */
export interface FxTransactionalPorts extends IdentityTransactionalPorts {
  readonly fxRevisions: FxRevisionRepository
  readonly fxPolicies: FxPolicyStore
}

/** 2C의 수집 실행, 원문 근거, 후보, 가격 검토·발행은 조직 자료·감사·멱등 기록과 같은 트랜잭션에서 바꾼다. */
export interface CatalogTransactionalPorts extends ProjectTransactionalPorts, FxTransactionalPorts {
  readonly pipeline?: PipelineStateStore
  readonly manifests?: PublishedManifestStore
  readonly modelSourceHealth: ModelSourceHealthReader
  readonly modelPerformance: ModelPerformancePublicationStore
  readonly ingestion: IngestionRepository
  readonly fxRevisions: FxRevisionRepository
  readonly changeSets: ChangeSetRepository
  readonly publications: CatalogPublicationWriter
}

/** 수집 실행(UC17)은 실행·근거·후보, 검증한 참고 fx 개정(UC28), 감사 기록만 같은 트랜잭션에서 바꾼다. */
/** 조직 실적의 가져오기·확정·매핑·예산 대비 실적이 사용하는 트랜잭션 포트다(2C 7-2). */
export interface BillingTransactionalPorts extends CatalogTransactionalPorts {
  readonly billing: BillingRepository
  /** 전사 scope reader가 등록한 확정·정정 신호를 원천과 같은 transaction에 기록한다. */
  readonly billingConfirmationSignals?: BillingConfirmationSignals
  readonly billingConnections: BillingConnectionRepository
  readonly actuals: ActualsRepository
}

export interface IngestionTransactionalPorts extends TransactionalPorts {
  readonly ingestion: IngestionRepository
  readonly fxRevisions: FxRevisionStore
}

export interface UnitOfWork<TPorts extends TransactionalPorts = TransactionalPorts> {
  run<T>(work: (tx: TPorts) => Promise<T>): Promise<T>
}
