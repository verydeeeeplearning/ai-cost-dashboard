import { sql } from 'drizzle-orm'
import type { DecisionAnalysisModelRepository } from '@/application/enterprise/ports/decision-analysis-models'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { operatingToJson } from '@/application/enterprise/dtos/operating-records'
import { parseDecisionAnalysisModel } from '@/infrastructure/persistence/decision-analysis-model-schema'
import type { PlatformDatabase } from './platform-database'
export class DrizzleDecisionAnalysisModelRepository implements DecisionAnalysisModelRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private parse(scope: EnterpriseScope, row: Record<string, unknown> | undefined) {
    if (!row) return null
    const v = parseDecisionAnalysisModel(row.document)
    if (
      v.organizationId !== scope.organizationId ||
      v.dataMode !== scope.dataMode ||
      v.id !== row.id ||
      v.selection.caseRevisionId !== row.case_revision_id ||
      v.selection.evaluationRunId !== row.evaluation_run_id ||
      v.sourceManifestHash !== row.source_manifest_hash ||
      v.payloadHash !== row.payload_hash ||
      v.createdBy !== row.created_by ||
      v.createdAt !== new Date(row.created_at as string | Date).toISOString()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return v
  }
  async getByEvaluation(scope: EnterpriseScope, evaluationRunId: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(evaluationRunId)
    const rows = await this.database.execute(
      sql`select * from enterprise_analysis_models where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and evaluation_run_id=${evaluationRunId}::uuid`,
    )
    return this.parse(scope, rows.rows[0])
  }
  async getByManifestHash(scope: EnterpriseScope, sourceManifestHash: string) {
    assertEnterpriseScope(scope)
    if (!/^[a-f0-9]{64}$/.test(sourceManifestHash)) throw new PlatformError('MALFORMED_REQUEST')
    const rows = await this.database.execute(
      sql`select * from enterprise_analysis_models where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and source_manifest_hash=${sourceManifestHash}`,
    )
    return this.parse(scope, rows.rows[0])
  }
  async saveFixed(raw: DecisionAnalysisModel) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const v = parseDecisionAnalysisModel(raw)
    await this.database.execute(
      sql`insert into enterprise_analysis_models(id,organization_id,data_mode,case_revision_id,evaluation_run_id,source_manifest_hash,payload_hash,document,created_by,created_at) values(${v.id}::uuid,${v.organizationId}::uuid,${v.dataMode},${v.selection.caseRevisionId}::uuid,${v.selection.evaluationRunId}::uuid,${v.sourceManifestHash},${v.payloadHash},${JSON.stringify(operatingToJson(v))}::jsonb,${v.createdBy}::uuid,${new Date(v.createdAt)})`,
    )
  }
}
