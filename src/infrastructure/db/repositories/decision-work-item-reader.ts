import 'server-only'
import { sql } from 'drizzle-orm'
import type { DecisionWorkItemStore } from '@/application/enterprise/ports/decision-work-items'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { ORGANIZATION_ROLES, type OrganizationRole } from '@/domain/platform/access/roles'
import { PlatformError } from '@/application/platform/platform-errors'
import { DrizzleDecisionWorkflowRepository } from './decision-workflow-repository'
import type { PlatformDatabase } from './platform-database'
export class DrizzleDecisionWorkItemReader implements DecisionWorkItemStore {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  async lockAssignmentUsers(scope: EnterpriseScope, userIds: readonly string[]) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const ids = [...new Set(userIds)].sort()
    if (!ids.length) return
    await this.db.execute(
      sql`select u.id from users u join memberships m on m.user_id=u.id where m.organization_id=${scope.organizationId}::uuid and m.status='active' and u.id in (${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`,`,
      )}) order by u.id for no key update of u`,
    )
  }
  async getCommand(scope: EnterpriseScope, workItemId: string, commandId: string) {
    const rows = await this.db.execute(
      sql`select command_hash,workflow_revision_id from enterprise_work_item_commands where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and work_item_id=${workItemId}::uuid and command_id=${commandId}::uuid`,
    )
    return rows.rows[0]
      ? {
          commandHash: String(rows.rows[0].command_hash),
          workflowRevisionId: String(rows.rows[0].workflow_revision_id),
        }
      : null
  }
  async saveCommand(
    scope: EnterpriseScope,
    v: {
      workItemId: string
      commandId: string
      commandHash: string
      workflowRevisionId: string
      actorId: string
      createdAt: string
    },
  ) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    await this.db.execute(
      sql`insert into enterprise_work_item_commands(organization_id,data_mode,work_item_id,command_id,command_hash,workflow_revision_id,actor_id,created_at) values(${scope.organizationId}::uuid,${scope.dataMode},${v.workItemId}::uuid,${v.commandId}::uuid,${v.commandHash},${v.workflowRevisionId}::uuid,${v.actorId}::uuid,${new Date(v.createdAt)})`,
    )
  }
  async scan(scope: EnterpriseScope) {
    const rows = await this.db.execute(
      sql`select id from enterprise_workflow_records where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and kind='work_item' and current_revision_id is not null order by id limit 501`,
    )
    if (rows.rows.length > 500)
      throw new PlatformError('VALIDATION_REQUIRED', 'WORK_ITEM_LIST_LIMIT')
    const workflow = new DrizzleDecisionWorkflowRepository(this.db)
    return Promise.all(
      rows.rows.map(async (row) => {
        const identity = await workflow.getById(scope, String(row.id))
        const revision = identity?.currentRevisionId
          ? await workflow.getRevision(scope, identity.currentRevisionId)
          : null
        if (!identity || !revision || revision.kind !== 'work_item' || revision.schemaVersion !== 1)
          throw new PlatformError('INTEGRITY_VIOLATION')
        return { identity, revision }
      }),
    )
  }
  async assignees(scope: EnterpriseScope) {
    const rows = await this.db.execute(
      sql`select u.id,u.display_name,m.roles from users u join memberships m on m.user_id=u.id where m.organization_id=${scope.organizationId}::uuid and m.status='active' and u.deleted_at is null order by u.display_name nulls last,u.id limit 201`,
    )
    if (rows.rows.length > 200)
      throw new PlatformError('VALIDATION_REQUIRED', 'ASSIGNEE_OPTIONS_LIMIT')
    const users = rows.rows.map((row) => {
      const roles = row.roles
      if (
        !Array.isArray(roles) ||
        roles.some((role) => !ORGANIZATION_ROLES.includes(role as OrganizationRole))
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      return {
        userId: String(row.id),
        displayName: typeof row.display_name === 'string' ? row.display_name : '이름 미등록 구성원',
        roles: roles as OrganizationRole[],
      }
    })
    return { users, roles: [...ORGANIZATION_ROLES, 'enterprise-review'] }
  }
  async requireActiveAssignee(scope: EnterpriseScope, userId: string, ownerRole?: string) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const rows = await this.db.execute(
      sql`select u.id,m.roles from users u join memberships m on m.user_id=u.id where u.id=${userId}::uuid and m.organization_id=${scope.organizationId}::uuid and m.status='active' and u.deleted_at is null for share of u,m`,
    )
    const row = rows.rows[0]
    if (
      !row ||
      !Array.isArray(row.roles) ||
      (ownerRole && ownerRole !== 'enterprise-review' && !row.roles.includes(ownerRole))
    )
      throw new PlatformError('VALIDATION_REQUIRED', 'ASSIGNEE_NOT_ACTIVE_IN_ROLE')
  }
}
