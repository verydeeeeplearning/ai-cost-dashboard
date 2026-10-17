import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  check,
  foreignKey,
  primaryKey,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { observationRevisions } from './enterprise-observations'
import { enterpriseDecisionFollowupComparisons } from './decision-followup'
import { decisionWorkSignalRevisions } from './enterprise-work-signals'
export const enterpriseDecisionMonitors = pgTable(
  'enterprise_decision_monitors',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    conditionRevisionId: uuid('condition_revision_id').notNull(),
    policyHash: text('policy_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    specification: jsonb('specification').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by').notNull(),
  },
  (t) => [
    uniqueIndex('ux_decision_monitor_fixed_policy').on(
      t.organizationId,
      t.dataMode,
      t.conditionRevisionId,
      t.policyHash,
    ),
    foreignKey({
      name: 'fk_decision_monitor_condition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.conditionRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_decision_monitor',
      sql`${t.dataMode} in ('demo','customer') and ${t.policyHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.specification})='object'`,
    ),
  ],
)
export const enterpriseDecisionMonitorSamples = pgTable(
  'enterprise_decision_monitor_samples',
  {
    monitorId: uuid('monitor_id').notNull(),
    policyHash: text('policy_hash').notNull(),
    economicSampleKey: text('economic_sample_key').notNull(),
    workflowRevisionId: uuid('workflow_revision_id').notNull(),
    comparisonId: uuid('comparison_id').notNull(),
    metric: text('metric').notNull(),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({
      name: 'pk_decision_monitor_sample',
      columns: [t.monitorId, t.policyHash, t.economicSampleKey],
    }),
    foreignKey({
      name: 'fk_decision_monitor_sample_monitor',
      columns: [t.monitorId],
      foreignColumns: [enterpriseDecisionMonitors.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_decision_monitor_sample_workflow',
      columns: [t.workflowRevisionId],
      foreignColumns: [decisionWorkSignalRevisions.workflowRevisionId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_decision_monitor_sample_comparison',
      columns: [t.comparisonId],
      foreignColumns: [enterpriseDecisionFollowupComparisons.id],
    }).onDelete('restrict'),
    check(
      'ck_decision_monitor_sample',
      sql`${t.policyHash} ~ '^[a-f0-9]{64}$' and ${t.economicSampleKey} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
