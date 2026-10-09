import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { DrizzleBillingAdmissionReader } from './billing-admission-reader'
import { DrizzleEnterpriseObservationRepository } from './enterprise-observation-repository'
import 'server-only'
import { sql } from 'drizzle-orm'
import type { BillingScopeMappingRepository } from '@/application/enterprise/ports/billing-scope-mapping-repository'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  BillingDemoAdmission,
  BillingMappingRevision,
} from '@/domain/enterprise/billing-scope-mapping'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  parseBillingAdmission,
  parseBillingMappingRevision,
} from '@/infrastructure/persistence/billing-scope-mapping-schema'
import type { PlatformDatabase } from './platform-database'
import type { RequestContext } from '@/application/platform/request-context'
import { readBillingCounterfactual } from '@/application/enterprise/billing-counterfactual'
function fail(): never {
  throw new PlatformError('INTEGRITY_VIOLATION')
}
const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b)
export { billingOriginalFromRow } from './billing-admission-reader'
/** strict reader는 과거 고정 자료를 대사한다. 현재 이용권 확인은 별도 메서드로 수행한다. */
export class DrizzleBillingScopeMappingRepository implements BillingScopeMappingRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
    private readonly sources?: EnterpriseReadPorts,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  async admission(scope: EnterpriseScope, id: string): Promise<BillingDemoAdmission | null> {
    if (!this.sources) fail()
    return new DrizzleBillingAdmissionReader(this.db, this.sources).admission(scope, id)
  }
  async admissionForImport(scope: EnterpriseScope, importId: string) {
    const r = (
      await this.db.execute(
        sql`select id from enterprise_billing_admissions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and import_id=${importId}`,
      )
    ).rows[0]
    return r ? this.admission(scope, String(r.id)) : null
  }
  async insertAdmission(v: BillingDemoAdmission) {
    if (!this.writable) fail()
    parseBillingAdmission(v)
    await this.db.execute(
      sql`insert into enterprise_billing_admissions(organization_id,data_mode,id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by,import_id) values(${v.organizationId},${v.dataMode},${v.id},${v.entityId},${v.revisionNo},${v.parentRevisionId},${v.schemaVersion},${v.payloadHash},${JSON.stringify(v)}::jsonb,${v.createdAt},${v.createdBy},${v.importId})`,
    )
    if (!(await this.admission(v, v.id))) fail()
  }
  async revision(scope: EnterpriseScope, id: string): Promise<BillingMappingRevision | null> {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_billing_mapping_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
      )
    ).rows[0] as Record<string, unknown> | undefined
    if (!row) return null
    const v = parseBillingMappingRevision(row.payload)
    if (
      v.id !== row.id ||
      v.entityId !== row.entity_id ||
      v.organizationId !== row.organization_id ||
      v.dataMode !== row.data_mode ||
      v.serviceId !== row.service_id ||
      v.service.id !== row.service_revision_id ||
      v.payloadHash !== row.payload_hash ||
      v.revisionNo !== row.revision_no ||
      v.schemaVersion !== row.schema_version ||
      v.parentRevisionId !== row.parent_revision_id ||
      v.createdBy !== row.created_by ||
      new Date(row.created_at as string).toISOString() !== v.createdAt
    )
      fail()
    if (!this.sources) fail()
    const [service, ledger, boundary, definition] = await Promise.all([
      this.sources.services.getRevision(scope, v.service.id),
      this.sources.costLedgers.getLedgerRevision(scope, v.ledger.id),
      this.sources.costLedgers.getBoundaryRevision(scope, v.boundary.id),
      this.sources.measurements.getOutcomeDefinition(scope, v.definition.id),
    ])
    if (
      !service ||
      service.entityId !== v.serviceId ||
      service.payloadHash !== v.service.payloadHash ||
      !ledger ||
      ledger.payloadHash !== v.ledger.payloadHash ||
      ledger.boundaryRevisionId !== v.boundary.id ||
      !boundary ||
      boundary.payloadHash !== v.boundary.payloadHash ||
      boundary.target.type !== 'service' ||
      boundary.target.serviceId !== v.serviceId ||
      boundary.target.serviceRevisionId !== v.service.id ||
      !definition ||
      definition.payloadHash !== v.definition.payloadHash ||
      definition.serviceId !== v.serviceId ||
      !same(boundary.period, v.period) ||
      !same(definition.period, v.period) ||
      boundary.reportingCurrency !== v.currency ||
      boundary.recognitionBasis !== v.recognitionBasis
    )
      fail()
    for (const ref of v.costLines) {
      const line = ledger.lines.find((l) => l.id === ref.id)
      if (!line || line.payloadHash !== ref.payloadHash) fail()
    }
    for (let i = 0; i < v.admissions.length; i++) {
      const ref = v.admissions[i]!,
        admission = await this.admission(scope, ref.id)
      if (
        !admission ||
        admission.payloadHash !== ref.payloadHash ||
        admission.provider !== v.provider ||
        admission.externalAccountId !== v.externalAccountId ||
        admission.costKind !== v.costKind ||
        admission.period.timeZone !== v.period.timeZone ||
        Date.parse(admission.period.start) < Date.parse(v.period.start) ||
        Date.parse(admission.period.end) > Date.parse(v.period.end)
      )
        fail()
      const app = v.applicability[i]
      if (!app) fail()
      const binding = await this.sources.evidence.readFixedEvidenceBinding(
        { ...scope, scope: 'organization' },
        admission.evidence.id,
        app.id,
        v.service.id,
      )
      if (
        !binding ||
        binding.applicability.payloadHash !== app.payloadHash ||
        binding.applicability.target.type !== 'business_service' ||
        binding.applicability.target.entityId !== v.serviceId
      )
        fail()
    }
    if (v.applicability.length !== v.admissions.length) fail()

    if (v.outcome) {
      const dataset = await this.sources.measurements.getDatasetRevision(scope, v.outcome.id)
      if (
        !dataset ||
        dataset.payloadHash !== v.outcome.payloadHash ||
        dataset.serviceId !== v.serviceId ||
        dataset.definitionRevisionId !== v.definition.id ||
        !same(dataset.period, v.period)
      )
        fail()
    }
    const observations = new DrizzleEnterpriseObservationRepository(this.db, false)
    for (const pin of v.values) {
      const value = await observations.getRevision(scope, 'value_claim', pin.id)
      if (
        !value ||
        value.recordKind !== 'value_claim' ||
        value.payloadHash !== pin.payloadHash ||
        value.serviceId !== v.serviceId ||
        !same(value.period, v.period) ||
        value.currency !== v.currency ||
        value.recognitionBasis !== (v.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost')
      )
        fail()
    }
    if (v.economicEvaluation) {
      const economic = await observations.getRevision(
        scope,
        'economic_evaluation',
        v.economicEvaluation.id,
      )
      if (
        !economic ||
        economic.recordKind !== 'economic_evaluation' ||
        economic.payloadHash !== v.economicEvaluation.payloadHash ||
        economic.serviceId !== v.serviceId ||
        economic.document.manifest.costLedgerRevisionId !== v.ledger.id ||
        economic.document.manifest.boundaryRevisionId !== v.boundary.id ||
        economic.document.manifest.definitionRevisionId !== v.definition.id ||
        economic.document.manifest.outcomeDatasetRevisionId !== v.outcome?.id ||
        !same(economic.document.manifest.valueRevisions, v.values)
      )
        fail()
    }
    if (v.counterfactual) {
      try {
        await readBillingCounterfactual(this.sources, v)
      } catch (error) {
        if (error instanceof PlatformError && error.code === 'ENGINE_VERSION_UNAVAILABLE')
          throw error
        fail()
      }
    }
    return v
  }
  async current(scope: EnterpriseScope, id: string) {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_billing_mappings where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id} ${this.writable ? sql`for update` : sql``}`,
      )
    ).rows[0]
    if (!row) return null
    if (!row.current_revision_id) fail()
    const revision = await this.revision(scope, String(row.current_revision_id))
    if (
      !revision ||
      revision.entityId !== id ||
      revision.serviceId !== row.service_id ||
      revision.revisionNo !== row.generation
    )
      fail()
    return { revision, generation: Number(row.generation) }
  }
  async save(
    v: BillingMappingRevision,
    expected: { revisionId: string | null; generation: number },
  ) {
    if (!this.writable) fail()
    parseBillingMappingRevision(v)
    if (v.revisionNo !== expected.generation + 1 || v.parentRevisionId !== expected.revisionId)
      fail()
    if (expected.generation === 0)
      await this.db.execute(
        sql`insert into enterprise_billing_mappings(organization_id,data_mode,id,service_id,current_revision_id,generation,created_at,updated_at,created_by)values(${v.organizationId},${v.dataMode},${v.entityId},${v.serviceId},null,0,${v.createdAt},${v.createdAt},${v.createdBy})`,
      )
    const head = (
      await this.db.execute(
        sql`select * from enterprise_billing_mappings where organization_id=${v.organizationId} and data_mode=${v.dataMode} and id=${v.entityId} for update`,
      )
    ).rows[0]
    if (
      !head ||
      head.current_revision_id !== expected.revisionId ||
      Number(head.generation) !== expected.generation
    )
      return false
    if (head.service_id !== v.serviceId) fail()
    await this.db.execute(
      sql`insert into enterprise_billing_mapping_revisions(organization_id,data_mode,id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by,service_id,service_revision_id)values(${v.organizationId},${v.dataMode},${v.id},${v.entityId},${v.revisionNo},${v.parentRevisionId},${v.schemaVersion},${v.payloadHash},${JSON.stringify(v)}::jsonb,${v.createdAt},${v.createdBy},${v.serviceId},${v.service.id})`,
    )
    await this.db.execute(
      sql`update enterprise_billing_mappings set current_revision_id=${v.id},generation=${v.revisionNo},updated_at=${v.createdAt} where organization_id=${v.organizationId} and data_mode=${v.dataMode} and id=${v.entityId}`,
    )
    if (!(await this.revision(v, v.id))) fail()
    await this.validateCurrentSources(v, 'process')
    return true
  }
  async validateCurrentSources(
    v: BillingMappingRevision,
    purpose: 'read' | 'process',
    context?: RequestContext,
  ) {
    if (!this.sources) fail()
    for (const ref of v.admissions) {
      const a = await this.admission(v, ref.id)
      if (!a) fail()
      await this.sources.evidence.requireCurrentRights(
        { ...v, scope: 'organization' },
        a.source.id,
        purpose === 'read' ? ['read'] : ['read', 'process', 'internal_report'],
        this.now(),
      )
    }
    await readBillingCounterfactual(this.sources, v, {
      hasher: new NodeSha256Hasher(),
      purpose,
      context,
      now: this.now(),
    })
  }
  async affected(
    organizationId: string,
    provider: string,
    account: string,
    importIds: readonly string[],
  ) {
    if (!importIds.length) return []
    const result: BillingMappingRevision[] = []
    const rows = (
      await this.db.execute(
        sql`select current_revision_id from enterprise_billing_mappings where organization_id=${organizationId} and data_mode='demo' order by id`,
      )
    ).rows
    for (const r of rows) {
      const v = await this.revision(
        { organizationId, dataMode: 'demo' },
        String(r.current_revision_id),
      )
      if (!v || v.provider !== provider || v.externalAccountId !== account) continue
      for (const ref of v.admissions) {
        const a = await this.admission(v, ref.id)
        if (a && importIds.includes(a.importId)) {
          result.push(v)
          break
        }
      }
    }
    return result
  }
}
