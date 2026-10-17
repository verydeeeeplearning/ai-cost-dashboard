import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import type { DecisionFollowupComparisonDocument } from '@/application/enterprise/dtos/decision-followup-comparison'
import type { StoredDecisionValueAttribution } from '@/application/enterprise/dtos/decision-value-attribution'
import type { DecisionApplicationCoverageDocument } from '@/domain/enterprise/decision-application-coverage'

export const enterpriseDecisionApplicationCoverages = pgTable(
  'enterprise_decision_application_coverages',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    caseId: uuid('case_id').notNull(),
    decisionRecordId: uuid('decision_record_id').notNull(),
    executionPlanRevisionId: uuid('execution_plan_revision_id').notNull(),
    executionObservationRevisionId: uuid('execution_observation_revision_id').notNull(),
    producerEventKey: text('producer_event_key').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<DecisionApplicationCoverageDocument>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    uniqueIndex('ux_decision_application_coverage_scope').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.id,
    ),
    uniqueIndex('ux_decision_application_coverage_event').on(
      t.organizationId,
      t.dataMode,
      t.caseId,
      t.producerEventKey,
    ),
    check(
      'ck_decision_application_coverage_envelope',
      sql`${t.dataMode} in ('demo','customer') and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)

export const enterpriseDecisionFollowupComparisons = pgTable(
  'enterprise_decision_followup_comparisons',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    caseId: uuid('case_id').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    decisionRecordId: uuid('decision_record_id').notNull(),
    evaluationRunId: uuid('evaluation_run_id').notNull(),
    evaluationFingerprint: text('evaluation_fingerprint').notNull(),
    parentComparisonId: uuid('parent_comparison_id'),
    logicalCommandId: text('logical_command_id').notNull(),
    commandHash: text('command_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<DecisionFollowupComparisonDocument>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    uniqueIndex('ux_decision_followup_comparison_scope').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.id,
    ),
    uniqueIndex('ux_decision_followup_comparison_command').on(
      t.organizationId,
      t.dataMode,
      t.caseId,
      t.createdBy,
      t.logicalCommandId,
    ),
    index('ix_decision_followup_comparison_candidates').on(
      t.organizationId,
      t.dataMode,
      t.caseId,
      t.decisionRecordId,
      t.createdAt,
    ),
    check(
      'ck_decision_followup_comparison_envelope',
      sql`${t.dataMode} in ('demo','customer') and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and ${t.commandHash} ~ '^[a-f0-9]{64}$' and ${t.evaluationFingerprint} ~ '^[a-f0-9]{64}$' and (${t.parentComparisonId} is null or ${t.parentComparisonId}<>${t.id})`,
    ),
  ],
)

/** 동일 경제 효과의 대표 귀속은 안건이 달라도 하나만 예약합니다. */
export const enterpriseDecisionValueEffectOwners = pgTable(
  'enterprise_decision_value_effect_owners',
  {
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    effectKey: text('effect_key').notNull(),
    caseId: uuid('case_id').notNull(),
    valueEntityId: uuid('value_entity_id').notNull(),
  },
  (t) => [
    uniqueIndex('ux_decision_value_effect_owner').on(t.organizationId, t.dataMode, t.effectKey),
    check(
      'ck_decision_value_effect_owner_mode',
      sql`${t.dataMode} in ('demo','customer') and ${t.effectKey} ~ '^effect:[a-f0-9]{64}$'`,
    ),
  ],
)

export const enterpriseDecisionValueAttributions = pgTable(
  'enterprise_decision_value_attributions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    caseId: uuid('case_id').notNull(),
    comparisonId: uuid('comparison_id').notNull(),
    valueClaimRevisionId: uuid('value_claim_revision_id').notNull(),
    effectKey: text('effect_key').notNull(),
    logicalCommandId: text('logical_command_id').notNull(),
    commandHash: text('command_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<StoredDecisionValueAttribution>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    uniqueIndex('ux_decision_value_attribution_scope').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.id,
    ),
    uniqueIndex('ux_decision_value_attribution_command').on(
      t.organizationId,
      t.dataMode,
      t.caseId,
      t.createdBy,
      t.logicalCommandId,
    ),
    check(
      'ck_decision_value_attribution_envelope',
      sql`${t.dataMode} in ('demo','customer') and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and ${t.commandHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
