import 'server-only'
import { sql } from 'drizzle-orm'
import type { DecisionApplicationCoverageRepository } from '@/application/enterprise/ports/decision-application-coverages'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionApplicationCoverageDocument } from '@/domain/enterprise/decision-application-coverage'
import { PlatformError } from '@/application/platform/platform-errors'
import { parseDecisionApplicationCoverage } from '@/infrastructure/persistence/decision-application-coverage-schema'
import type { PlatformDatabase } from './platform-database'

export class DrizzleDecisionApplicationCoverageRepository implements DecisionApplicationCoverageRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private parse(row: Record<string, unknown>) {
    const p = parseDecisionApplicationCoverage(row.payload)
    if (
      p.id !== row.id ||
      p.organizationId !== row.organization_id ||
      p.dataMode !== row.data_mode ||
      p.serviceId !== row.service_id ||
      p.caseId !== row.case_id ||
      p.decisionRecordId !== row.decision_record_id ||
      p.executionPlanRevisionId !== row.execution_plan_revision_id ||
      p.executionObservationRevisionId !== row.execution_observation_revision_id ||
      p.producerEventKey !== row.producer_event_key ||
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
        sql`select * from enterprise_decision_application_coverages where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
      )
    ).rows[0]
    return row ? this.parse(row) : null
  }
  async findProducerEvent(scope: EnterpriseScope, caseId: string, producerEventKey: string) {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_decision_application_coverages where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and case_id=${caseId} and producer_event_key=${producerEventKey}`,
      )
    ).rows[0]
    return row ? this.parse(row) : null
  }
  async insert(document: DecisionApplicationCoverageDocument) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const p = parseDecisionApplicationCoverage(document)
    await this.db.execute(
      sql`insert into enterprise_decision_application_coverages(id,organization_id,data_mode,service_id,case_id,decision_record_id,execution_plan_revision_id,execution_observation_revision_id,producer_event_key,payload_hash,payload,created_at,created_by) values(${p.id},${p.organizationId},${p.dataMode},${p.serviceId},${p.caseId},${p.decisionRecordId},${p.executionPlanRevisionId},${p.executionObservationRevisionId},${p.producerEventKey},${p.payloadHash},${JSON.stringify(p)}::jsonb,${p.createdAt},${p.createdBy})`,
    )
  }
}
