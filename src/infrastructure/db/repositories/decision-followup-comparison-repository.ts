import 'server-only'
import { sql } from 'drizzle-orm'
import type { DecisionFollowupComparisonRepository } from '@/application/enterprise/ports/decision-followup-comparisons'
import type { DecisionFollowupComparisonDocument } from '@/application/enterprise/dtos/decision-followup-comparison'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { parseDecisionFollowupComparison } from '@/infrastructure/persistence/decision-followup-schema'
import type { PlatformDatabase } from './platform-database'

export class DrizzleDecisionFollowupComparisonRepository implements DecisionFollowupComparisonRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private parse(row: Record<string, unknown>) {
    const p = parseDecisionFollowupComparison(row.payload)
    if (
      p.id !== row.id ||
      p.organizationId !== row.organization_id ||
      p.dataMode !== row.data_mode ||
      p.result.basis.serviceId !== row.service_id ||
      p.caseId !== row.case_id ||
      p.caseRevisionId !== row.case_revision_id ||
      p.decisionRecordId !== row.decision_record_id ||
      p.evaluationRunId !== row.evaluation_run_id ||
      p.evaluationFingerprint !== row.evaluation_fingerprint ||
      p.parentComparisonId !== row.parent_comparison_id ||
      p.selection.logicalCommandId !== row.logical_command_id ||
      p.commandHash !== row.command_hash ||
      p.payloadHash !== row.payload_hash ||
      p.createdBy !== row.created_by ||
      p.createdAt !== new Date(row.created_at as Date).toISOString()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return p
  }
  async getById(scope: EnterpriseScope, id: string) {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_decision_followup_comparisons where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
      )
    ).rows[0]
    return row ? this.parse(row) : null
  }
  async findCommand(
    scope: EnterpriseScope,
    caseId: string,
    actorId: string,
    logicalCommandId: string,
  ) {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_decision_followup_comparisons where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and case_id=${caseId} and created_by=${actorId} and logical_command_id=${logicalCommandId}`,
      )
    ).rows[0]
    return row ? this.parse(row) : null
  }
  async list(
    scope: EnterpriseScope,
    input: { caseId: string; decisionRecordId: string; limit: number },
  ) {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100)
      throw new PlatformError('MALFORMED_REQUEST')
    const rows = (
      await this.db.execute(
        sql`select * from enterprise_decision_followup_comparisons where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and case_id=${input.caseId} and decision_record_id=${input.decisionRecordId} order by created_at desc,id desc limit ${input.limit}`,
      )
    ).rows
    return rows.map((row) => this.parse(row))
  }
  async insert(document: DecisionFollowupComparisonDocument) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const p = parseDecisionFollowupComparison(document)
    await this.db.execute(
      sql`insert into enterprise_decision_followup_comparisons(id,organization_id,data_mode,service_id,case_id,case_revision_id,decision_record_id,evaluation_run_id,evaluation_fingerprint,parent_comparison_id,logical_command_id,command_hash,payload_hash,payload,created_at,created_by) values(${p.id},${p.organizationId},${p.dataMode},${p.result.basis.serviceId},${p.caseId},${p.caseRevisionId},${p.decisionRecordId},${p.evaluationRunId},${p.evaluationFingerprint},${p.parentComparisonId},${p.selection.logicalCommandId},${p.commandHash},${p.payloadHash},${JSON.stringify(p)}::jsonb,${p.createdAt},${p.createdBy})`,
    )
  }
}
