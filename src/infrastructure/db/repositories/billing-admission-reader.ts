import 'server-only'
import { sql } from 'drizzle-orm'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { BillingDemoAdmission } from '@/domain/enterprise/billing-scope-mapping'
import type { BillingOriginalRecord } from '@/domain/enterprise/billing-scope-comparison'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  parseBillingAdmission,
  billingDocumentHash,
} from '@/infrastructure/persistence/billing-scope-mapping-schema'
import {
  billingDemoFixture,
  billingDemoOriginals,
} from '@/infrastructure/enterprise/billing-demo-fixtures'
import type { PlatformDatabase } from './platform-database'
function fail(): never {
  throw new PlatformError('INTEGRITY_VIOLATION')
}
const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b)
export function billingOriginalFromRow(row: Record<string, unknown>): BillingOriginalRecord {
  return {
    recordKind: 'cost',
    periodStart: String(row.period_start),
    periodEnd: String(row.period_end),
    costKind: String(row.cost_kind),
    component: String(row.component),
    amount: String(row.amount),
    currency: String(row.currency),
    quantity: row.quantity == null ? '' : String(row.quantity),
    unit: row.unit == null ? '' : String(row.unit),
    sourceRecordId: String(row.source_record_id),
    externalProjectId: row.external_project_id as string | null,
    workspaceId: row.workspace_id as string | null,
    modelId: row.model_id as string | null,
    dimension: row.dimension as string | null,
    taxIncluded: row.tax_included as boolean | null,
    creditsIncluded: row.credits_included as boolean | null,
    finalized: row.finalized as boolean | null,
    note: row.note as string | null,
  }
}
/** 청구 원천의 strict 고정 조회를 원장 reader도 재사용한다. */
export class DrizzleBillingAdmissionReader {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly sources: Pick<EnterpriseReadPorts, 'evidence'>,
  ) {}
  async admission(scope: EnterpriseScope, id: string): Promise<BillingDemoAdmission | null> {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_billing_admissions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
      )
    ).rows[0] as Record<string, unknown> | undefined
    if (!row) return null
    const v = parseBillingAdmission(row.payload),
      fixture = billingDemoFixture(v.fixtureId, scope.organizationId)
    if (
      v.id !== row.id ||
      v.entityId !== row.entity_id ||
      v.importId !== row.import_id ||
      v.organizationId !== row.organization_id ||
      v.dataMode !== row.data_mode ||
      v.payloadHash !== row.payload_hash ||
      v.revisionNo !== row.revision_no ||
      v.schemaVersion !== row.schema_version ||
      row.parent_revision_id !== v.parentRevisionId ||
      v.createdBy !== row.created_by ||
      new Date(row.created_at as string).toISOString() !== v.createdAt ||
      v.rawBytesHash !== fixture.rawBytesHash ||
      v.parser.artifactHash !== fixture.parser.artifactHash ||
      v.parser.fieldMappingHash !== fixture.parser.fieldMappingHash ||
      v.provider !== fixture.provider ||
      v.externalAccountId !== fixture.externalAccountId ||
      v.costKind !== fixture.costKind ||
      !same(v.period, fixture.period) ||
      v.parser.normalizedHash !== billingDocumentHash(v.rows) ||
      !same(
        v.rows.map((r) => r.original),
        billingDemoOriginals(v.fixtureId),
      )
    )
      fail()
    const importRow = (
      await this.db.execute(
        sql`select i.*,run.parser_version from billing_imports i join ingestion_runs run on run.id=i.run_id and run.scope_key=i.scope_key where i.organization_id=${scope.organizationId} and i.id=${v.importId}`,
      )
    ).rows[0] as Record<string, unknown> | undefined
    if (
      !importRow ||
      importRow.file_hash !== v.rawBytesHash ||
      importRow.provider !== v.provider ||
      importRow.external_account_id !== v.externalAccountId ||
      importRow.cost_kind !== v.costKind ||
      importRow.parser_version !== v.parser.version ||
      importRow.source_kind !== 'csv' ||
      importRow.timezone !== 'UTC' ||
      `${importRow.period_start}T00:00:00.000Z` !== v.period.start ||
      `${importRow.period_end}T00:00:00.000Z` !== v.period.end
    )
      fail()
    const rows = (
      await this.db.execute(
        sql`select *,amount::text as amount,quantity::text as quantity from billing_records where organization_id=${scope.organizationId} and import_id=${v.importId} order by row_number`,
      )
    ).rows as Record<string, unknown>[]
    if (
      !same(
        rows.map((r) => ({ recordId: r.id, original: billingOriginalFromRow(r) })),
        v.rows,
      )
    )
      fail()
    if (!this.sources) fail()
    const context = { ...scope, scope: 'organization' as const },
      source = await this.sources.evidence.getSourceRevision(context, v.source.id),
      capture = await this.sources.evidence.getCapture(context, v.capture.id),
      rights = await this.sources.evidence.getRightsRevision(context, v.rights.id),
      evidence = await this.sources.evidence.getEvidence(context, v.evidence.id)
    if (
      !source ||
      !capture ||
      !rights ||
      !evidence ||
      source.payloadHash !== v.source.payloadHash ||
      capture.payloadHash !== v.capture.payloadHash ||
      rights.payloadHash !== v.rights.payloadHash ||
      evidence.payloadHash !== v.evidence.payloadHash ||
      capture.sourceRevisionId !== source.id ||
      capture.rightsRevisionId !== rights.id ||
      evidence.sourceRevisionId !== source.id ||
      evidence.captureRevisionId !== capture.id ||
      evidence.rightsRevisionId !== rights.id ||
      rights.sourceRevisionId !== source.id ||
      source.sourceKind !== 'synthetic_fixture' ||
      !evidence.provenance.syntheticDependency ||
      capture.capture.rawBytesHash !== v.rawBytesHash
    )
      fail()
    return v
  }
}
