import { sql } from 'drizzle-orm'
import {
  pgTable,
  text,
  uuid,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  foreignKey,
  check,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import {
  enterpriseEvidenceCaptureRevisions,
  enterpriseEvidenceRawBlobs,
} from './enterprise-evidence'
import type {
  EvidenceRetentionPolicy,
  EvidenceRawExpiry,
} from '@/domain/enterprise/evidence-retention'

const scope = () => ({
  scopeKey: text('scope_key').notNull(),
  organizationId: uuid('organization_id').notNull(),
  dataMode: text('data_mode').notNull(),
})
export const evidenceRetentionPolicyRevisions = pgTable(
  'enterprise_evidence_retention_policy_revisions',
  {
    ...scope(),
    id: uuid('id').primaryKey(),
    captureRevisionId: uuid('capture_revision_id').notNull(),
    blobId: uuid('blob_id').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    hold: boolean('hold').notNull(),
    payload: jsonb('payload').$type<EvidenceRetentionPolicy>().notNull(),
    payloadHash: text('payload_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_retention_policy_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_retention_policy_actor',
      columns: [t.createdBy],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_retention_policy_capture',
      columns: [t.scopeKey, t.captureRevisionId],
      foreignColumns: [
        enterpriseEvidenceCaptureRevisions.scopeKey,
        enterpriseEvidenceCaptureRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_retention_policy_blob',
      columns: [t.scopeKey, t.blobId],
      foreignColumns: [enterpriseEvidenceRawBlobs.scopeKey, enterpriseEvidenceRawBlobs.id],
    }).onDelete('restrict'),
    uniqueIndex('ux_retention_policy_scope').on(t.scopeKey, t.id),
    uniqueIndex('ux_retention_policy_capture').on(t.scopeKey, t.captureRevisionId, t.id),
    uniqueIndex('ux_retention_policy_number').on(t.scopeKey, t.captureRevisionId, t.revisionNo),
    check(
      'ck_retention_policy_scope',
      sql`${t.dataMode}='demo' and ${t.scopeKey}='org:'||${t.organizationId}::text||':'||${t.dataMode}`,
    ),
    check(
      'ck_retention_policy_revision',
      sql`${t.revisionNo}>0 and (${t.revisionNo}=1)=(${t.parentRevisionId} is null)`,
    ),
  ],
)
export const evidenceRetentionHeads = pgTable(
  'enterprise_evidence_retention_heads',
  {
    ...scope(),
    captureRevisionId: uuid('capture_revision_id').primaryKey(),
    currentRevisionId: uuid('current_revision_id').notNull(),
    generation: integer('generation').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_retention_head_policy',
      columns: [t.scopeKey, t.captureRevisionId, t.currentRevisionId],
      foreignColumns: [
        evidenceRetentionPolicyRevisions.scopeKey,
        evidenceRetentionPolicyRevisions.captureRevisionId,
        evidenceRetentionPolicyRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_retention_head_scope',
      sql`${t.dataMode}='demo' and ${t.scopeKey}='org:'||${t.organizationId}::text||':'||${t.dataMode}`,
    ),
    check('ck_retention_head_generation', sql`${t.generation}>0`),
  ],
)
export const evidenceRawExpiryEvents = pgTable(
  'enterprise_evidence_raw_expiry_events',
  {
    ...scope(),
    id: uuid('id').primaryKey(),
    blobId: uuid('blob_id').notNull(),
    rawBytesHash: text('raw_bytes_hash').notNull(),
    byteLength: integer('byte_length').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by').notNull(),
    payload: jsonb('payload').$type<EvidenceRawExpiry>().notNull(),
    payloadHash: text('payload_hash').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_raw_expiry_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_raw_expiry_actor',
      columns: [t.createdBy],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_raw_expiry_blob',
      columns: [t.scopeKey, t.blobId],
      foreignColumns: [enterpriseEvidenceRawBlobs.scopeKey, enterpriseEvidenceRawBlobs.id],
    }).onDelete('restrict'),
    uniqueIndex('ux_raw_expiry_blob').on(t.scopeKey, t.blobId),
    check(
      'ck_raw_expiry_scope',
      sql`${t.dataMode}='demo' and ${t.scopeKey}='org:'||${t.organizationId}::text||':'||${t.dataMode}`,
    ),
    check(
      'ck_raw_expiry_hash',
      sql`${t.rawBytesHash} ~ '^[a-f0-9]{64}$' and ${t.byteLength} between 0 and 5242880`,
    ),
  ],
)
