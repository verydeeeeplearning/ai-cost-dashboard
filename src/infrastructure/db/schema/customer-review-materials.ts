import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  primaryKey,
  uniqueIndex,
  foreignKey,
  check,
} from 'drizzle-orm/pg-core'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewEvaluationRun,
  CustomerReviewEvaluationLink,
} from '@/domain/enterprise/customer-review-materials'
import { organizations, users } from './identity'
import { enterpriseCustomerReviewCreations } from './enterprise-customer-reviews'
import { businessServices } from './enterprise-context'
import { tcaEvaluations } from './tca-evaluations'
import { observationRevisions } from './enterprise-observations'
const scope = () => ({
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'restrict' }),
  dataMode: text('data_mode').notNull(),
})
export const customerReviewMaterialRevisions = pgTable(
  'customer_review_material_revisions',
  {
    ...scope(),
    id: uuid('id').notNull(),
    reviewId: uuid('review_id').notNull(),
    reviewRevisionId: uuid('review_revision_id').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    generation: integer('generation').notNull(),
    serviceId: uuid('service_id').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    timeZone: text('time_zone').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<CustomerReviewMaterialRevision>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.id] }),
    uniqueIndex('ux_customer_material_review_generation').on(
      t.organizationId,
      t.dataMode,
      t.reviewId,
      t.generation,
    ),
    uniqueIndex('ux_customer_material_owner').on(t.organizationId, t.dataMode, t.reviewId, t.id),
    foreignKey({
      name: 'fk_customer_material_initial',
      columns: [t.organizationId, t.dataMode, t.reviewId],
      foreignColumns: [
        enterpriseCustomerReviewCreations.organizationId,
        enterpriseCustomerReviewCreations.dataMode,
        enterpriseCustomerReviewCreations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_customer_material_service',
      columns: [t.organizationId, t.serviceId, t.dataMode],
      foreignColumns: [
        businessServices.organizationId,
        businessServices.id,
        businessServices.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_customer_material_parent',
      columns: [t.organizationId, t.dataMode, t.reviewId, t.parentRevisionId],
      foreignColumns: [t.organizationId, t.dataMode, t.reviewId, t.id],
    }).onDelete('restrict'),
    check(
      'ck_customer_material_revision',
      sql`${t.dataMode}='customer' and ${t.generation}>0 and (${t.generation}=1)=(${t.parentRevisionId} is null) and ${t.periodEnd}>${t.periodStart} and ${t.payloadHash}~'^[a-f0-9]{64}$'`,
    ),
  ],
)
export const customerReviewMaterialHeads = pgTable(
  'customer_review_material_heads',
  {
    ...scope(),
    reviewId: uuid('review_id').notNull(),
    revisionId: uuid('revision_id'),
    generation: integer('generation').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.reviewId] }),
    foreignKey({
      name: 'fk_customer_material_head_initial',
      columns: [t.organizationId, t.dataMode, t.reviewId],
      foreignColumns: [
        enterpriseCustomerReviewCreations.organizationId,
        enterpriseCustomerReviewCreations.dataMode,
        enterpriseCustomerReviewCreations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_customer_material_head_revision',
      columns: [t.organizationId, t.dataMode, t.reviewId, t.revisionId],
      foreignColumns: [
        customerReviewMaterialRevisions.organizationId,
        customerReviewMaterialRevisions.dataMode,
        customerReviewMaterialRevisions.reviewId,
        customerReviewMaterialRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_customer_material_head',
      sql`${t.dataMode}='customer' and ${t.generation}>=0 and (${t.generation}=0)=(${t.revisionId} is null)`,
    ),
  ],
)
export const customerReviewNativeRuns = pgTable(
  'customer_review_native_runs',
  {
    ...scope(),
    id: uuid('id').notNull(),
    materialRevisionId: uuid('material_revision_id').notNull(),
    serviceId: uuid('service_id').notNull(),
    evaluationKind: text('evaluation_kind').notNull(),
    tcaRunId: uuid('tca_run_id'),
    economicRevisionId: uuid('economic_revision_id'),
    economicRecordKind: text('economic_record_kind'),
    inputHash: text('input_hash').notNull(),
    resultHash: text('result_hash').notNull(),
    materialManifestHash: text('material_manifest_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<CustomerReviewEvaluationRun>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.id] }),
    foreignKey({
      name: 'fk_customer_native_material',
      columns: [t.organizationId, t.dataMode, t.materialRevisionId],
      foreignColumns: [
        customerReviewMaterialRevisions.organizationId,
        customerReviewMaterialRevisions.dataMode,
        customerReviewMaterialRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_customer_native_tca',
      columns: [t.organizationId, t.dataMode, t.tcaRunId],
      foreignColumns: [tcaEvaluations.organizationId, tcaEvaluations.dataMode, tcaEvaluations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_customer_native_economic',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.economicRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_customer_native_kind',
      sql`${t.dataMode}='customer' and ((${t.evaluationKind}='tca' and ${t.tcaRunId}=${t.id} and ${t.economicRevisionId} is null and ${t.economicRecordKind} is null) or (${t.evaluationKind}='economic' and ${t.economicRevisionId}=${t.id} and ${t.economicRecordKind}='economic_evaluation' and ${t.tcaRunId} is null)) and ${t.payloadHash}~'^[a-f0-9]{64}$'`,
    ),
  ],
)
export const customerReviewEvaluationLinks = pgTable(
  'customer_review_evaluation_links',
  {
    ...scope(),
    id: uuid('id').notNull(),
    reviewId: uuid('review_id').notNull(),
    reviewRevisionId: uuid('review_revision_id').notNull(),
    materialRevisionId: uuid('material_revision_id').notNull(),
    runId: uuid('run_id').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<CustomerReviewEvaluationLink>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.id] }),
    uniqueIndex('ux_customer_evaluation_run').on(t.organizationId, t.dataMode, t.runId),
    foreignKey({
      name: 'fk_customer_evaluation_material',
      columns: [t.organizationId, t.dataMode, t.reviewId, t.materialRevisionId],
      foreignColumns: [
        customerReviewMaterialRevisions.organizationId,
        customerReviewMaterialRevisions.dataMode,
        customerReviewMaterialRevisions.reviewId,
        customerReviewMaterialRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_customer_evaluation_native',
      columns: [t.organizationId, t.dataMode, t.runId],
      foreignColumns: [
        customerReviewNativeRuns.organizationId,
        customerReviewNativeRuns.dataMode,
        customerReviewNativeRuns.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_customer_evaluation',
      sql`${t.dataMode}='customer' and ${t.payloadHash}~'^[a-f0-9]{64}$'`,
    ),
  ],
)
export const customerReviewMaterialCommands = pgTable(
  'customer_review_material_commands',
  {
    ...scope(),
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    logicalCommandId: uuid('logical_command_id').notNull(),
    reviewId: uuid('review_id').notNull(),
    kind: text('kind').notNull(),
    requestHash: text('request_hash').notNull(),
    resultId: uuid('result_id').notNull(),
    revisionResultId: uuid('revision_result_id'),
    linkResultId: uuid('link_result_id'),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.actorUserId, t.logicalCommandId] }),
    foreignKey({
      name: 'fk_customer_command_material',
      columns: [t.organizationId, t.dataMode, t.reviewId, t.revisionResultId],
      foreignColumns: [
        customerReviewMaterialRevisions.organizationId,
        customerReviewMaterialRevisions.dataMode,
        customerReviewMaterialRevisions.reviewId,
        customerReviewMaterialRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_customer_command_link',
      columns: [t.organizationId, t.dataMode, t.linkResultId],
      foreignColumns: [
        customerReviewEvaluationLinks.organizationId,
        customerReviewEvaluationLinks.dataMode,
        customerReviewEvaluationLinks.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_customer_material_command',
      sql`${t.dataMode}='customer' and ${t.requestHash}~'^[a-f0-9]{64}$' and ((${t.kind}='revision' and ${t.resultId}=${t.revisionResultId} and ${t.linkResultId} is null) or (${t.kind}='evaluation' and ${t.resultId}=${t.linkResultId} and ${t.revisionResultId} is null))`,
    ),
  ],
)
