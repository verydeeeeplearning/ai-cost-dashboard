import { sql } from 'drizzle-orm'
import { pgTable, uuid, text, timestamp, primaryKey, foreignKey, check } from 'drizzle-orm/pg-core'
import { enterpriseWorkflowRevisions } from './enterprise-decision-workflow'
import { users } from './identity'
export const decisionWorkItemCommands = pgTable(
  'enterprise_work_item_commands',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    workItemId: uuid('work_item_id').notNull(),
    commandId: uuid('command_id').notNull(),
    commandHash: text('command_hash').notNull(),
    workflowRevisionId: uuid('workflow_revision_id').notNull(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workItemId, t.commandId] }),
    foreignKey({
      name: 'fk_work_item_command_revision',
      columns: [t.organizationId, t.dataMode, t.workItemId, t.workflowRevisionId],
      foreignColumns: [
        enterpriseWorkflowRevisions.organizationId,
        enterpriseWorkflowRevisions.dataMode,
        enterpriseWorkflowRevisions.entityId,
        enterpriseWorkflowRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_work_item_command',
      sql`${t.dataMode} in ('demo','customer') and ${t.commandHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
