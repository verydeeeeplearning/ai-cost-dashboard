import 'server-only'
import { sql } from 'drizzle-orm'
import type { PaymentClassificationRepository } from '@/application/enterprise/ports/payment-classification-repository'
import type { PaymentClassificationDocument } from '@/domain/enterprise/payment-classification'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { parsePaymentClassification } from '@/infrastructure/persistence/payment-classification-schema'
import type { PlatformDatabase } from './platform-database'
export class DrizzlePaymentClassificationRepository implements PaymentClassificationRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private parse(row: Record<string, unknown>) {
    const value = parsePaymentClassification(row.payload)
    if (
      value.id !== row.id ||
      value.organizationId !== row.organization_id ||
      value.dataMode !== row.data_mode ||
      value.caseRevisionId !== row.case_revision_id ||
      value.evaluationRunId !== row.evaluation_run_id ||
      value.evaluationFingerprint !== row.evaluation_fingerprint ||
      value.parentClassificationId !== row.parent_classification_id ||
      value.schemaVersion !== row.schema_version ||
      value.payloadHash !== row.payload_hash ||
      value.createdBy !== row.created_by ||
      value.createdAt !== new Date(row.created_at as Date).toISOString()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  async getById(scope: EnterpriseScope, id: string) {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_payment_classifications where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
      )
    ).rows[0]
    return row ? this.parse(row) : null
  }
  async list(
    scope: EnterpriseScope,
    input: {
      caseRevisionId: string
      evaluationRunId: string
      evaluationFingerprint: string
      limit: number
    },
  ) {
    const rows = (
      await this.db.execute(
        sql`select * from enterprise_payment_classifications where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and case_revision_id=${input.caseRevisionId} and evaluation_run_id=${input.evaluationRunId} and evaluation_fingerprint=${input.evaluationFingerprint} order by created_at desc,id desc limit ${input.limit}`,
      )
    ).rows
    return rows.map((row) => this.parse(row))
  }
  async insert(document: PaymentClassificationDocument) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const p = parsePaymentClassification(document)
    await this.db.execute(
      sql`insert into enterprise_payment_classifications(id,organization_id,data_mode,case_revision_id,evaluation_run_id,evaluation_fingerprint,parent_classification_id,schema_version,payload_hash,payload,created_at,created_by) values(${p.id},${p.organizationId},${p.dataMode},${p.caseRevisionId},${p.evaluationRunId},${p.evaluationFingerprint},${p.parentClassificationId},${p.schemaVersion},${p.payloadHash},${JSON.stringify(p)}::jsonb,${p.createdAt},${p.createdBy})`,
    )
  }
}
