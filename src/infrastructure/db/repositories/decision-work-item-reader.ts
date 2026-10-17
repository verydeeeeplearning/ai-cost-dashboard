import 'server-only'
import { sql } from 'drizzle-orm'
import type { DecisionWorkItemStore } from '@/application/enterprise/ports/decision-work-items'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { LegacyDecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import { ORGANIZATION_ROLES, type OrganizationRole } from '@/domain/platform/access/roles'
import { PlatformError } from '@/application/platform/platform-errors'
import { DrizzleDecisionWorkflowRepository } from './decision-workflow-repository'
import type { PlatformDatabase } from './platform-database'
import { prepareReadonlyDecisionGraph } from '../readonly-decision-graph'
import {
  hasReadonlyEvidenceSourceBatch,
  prepareReadonlyEvidenceSourceBatch,
  type ReadonlyEvidenceSourceReference,
} from '../readonly-evidence-source-batch'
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
    return new DrizzleDecisionWorkflowRepository(this.db).currentWorkItems(scope)
  }
  async prepareListReferences(
    scope: EnterpriseScope,
    revisions: readonly Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }>[],
  ) {
    if (!hasReadonlyEvidenceSourceBatch(this.db)) return
    await prepareReadonlyDecisionGraph(this.db, scope, revisions)
    const caseIds = [
      ...new Set(revisions.flatMap((row) => (row.caseRevisionId ? [row.caseRevisionId] : []))),
    ]
    const refs = new Map<string, ReadonlyEvidenceSourceReference>()
    const uuid = (value: unknown): value is string =>
      typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    const add = (scopeKey: string, source: unknown, rights?: unknown, state?: unknown) => {
      if (!uuid(source)) return
      const ref: ReadonlyEvidenceSourceReference = {
        scopeKey,
        sourceRevisionId: source,
        ...(uuid(rights) ? { rightsRevisionId: rights } : {}),
        ...(uuid(state) ? { sourceStateRevisionId: state } : {}),
      }
      refs.set(
        JSON.stringify([
          scopeKey,
          source.toLowerCase(),
          ref.rightsRevisionId?.toLowerCase(),
          ref.sourceStateRevisionId?.toLowerCase(),
        ]),
        ref,
      )
    }
    for (let start = 0; start < caseIds.length; start += 128) {
      const chunk = caseIds.slice(start, start + 128)
      const result = await this.db.execute(
        sql`select a.payload->'workloadResultBindings' as bindings from enterprise_decision_alternative_revisions a join enterprise_decision_case_alternatives r on r.alternative_revision_id=a.id and r.case_revision_id=a.case_revision_id and r.organization_id=a.organization_id and r.data_mode=a.data_mode where a.organization_id=${scope.organizationId} and a.data_mode=${scope.dataMode} and a.case_revision_id in (${sql.join(
          chunk.map((id) => sql`${id}::uuid`),
          sql`,`,
        )})`,
      )
      for (const row of result.rows) {
        // 힌트가 손상됐으면 미리 해석하지 않고 기존 소비 지점의 검증에 맡깁니다.
        if (!Array.isArray(row.bindings) || row.bindings.length > 100) continue
        for (const binding of row.bindings) {
          if (!binding || typeof binding !== 'object' || !uuid(binding.sourceRevisionId)) continue
          const context = binding.sourceContext
          if (!context || typeof context !== 'object') continue
          const scopeKey =
            context.scope === 'public'
              ? 'public'
              : context.scope === 'organization' &&
                  typeof context.organizationId === 'string' &&
                  context.organizationId.toLowerCase() === scope.organizationId.toLowerCase() &&
                  context.dataMode === scope.dataMode
                ? enterpriseEvidenceScopeKey({ scope: 'organization', ...scope })
                : null
          if (scopeKey === null) continue
          add(
            scopeKey,
            binding.sourceRevisionId,
            binding.rightsRevisionId,
            binding.sourceStateRevisionId,
          )
        }
      }
    }
    const evaluationIds = [
      ...new Set(revisions.flatMap((row) => (row.evaluationRunId ? [row.evaluationRunId] : []))),
    ]
    const scenarioIds = new Set<string>()
    for (let start = 0; start < evaluationIds.length; start += 128) {
      const chunk = evaluationIds.slice(start, start + 128)
      const result = await this.db.execute(
        sql`select payload#>'{inputManifest,input,scenarioIds}' as scenarios from enterprise_decision_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and format='ai-cost-dashboard/token-supply-chain-evaluation' and id in (${sql.join(
          chunk.map((id) => sql`${id}::uuid`),
          sql`,`,
        )})`,
      )
      for (const row of result.rows) {
        if (!Array.isArray(row.scenarios) || row.scenarios.length > 16) continue
        for (const id of row.scenarios) if (uuid(id)) scenarioIds.add(id.toLowerCase())
      }
    }
    // scenario ID는 evidence 개정입니다. 원천 ID로 바꾸는 조회만 공유합니다.
    const evidenceIds = [...scenarioIds]
    const organizationKey = enterpriseEvidenceScopeKey({ scope: 'organization', ...scope })
    for (let start = 0; start < evidenceIds.length; start += 128) {
      const chunk = evidenceIds.slice(start, start + 128)
      const result = await this.db.execute(
        sql`select source_revision_id,rights_revision_id from enterprise_evidence_revisions where scope_key=${organizationKey} and id in (${sql.join(
          chunk.map((id) => sql`${id}::uuid`),
          sql`,`,
        )})`,
      )
      for (const row of result.rows)
        add(organizationKey, row.source_revision_id, row.rights_revision_id)
    }
    await prepareReadonlyEvidenceSourceBatch(this.db, [...refs.values()])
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
