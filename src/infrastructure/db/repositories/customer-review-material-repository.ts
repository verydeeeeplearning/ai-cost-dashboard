import 'server-only'
import { sql } from 'drizzle-orm'
import type { PlatformDatabase } from './platform-database'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  CustomerReviewMaterialRepository,
  CustomerReviewMaterialCommand,
} from '@/application/enterprise/ports/customer-review-material-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewMaterialHead,
  CustomerReviewEvaluationLink,
} from '@/domain/enterprise/customer-review-materials'
import {
  parseCustomerReviewMaterial,
  parseCustomerReviewMaterialLink,
} from '@/infrastructure/persistence/customer-review-material-schema'
import { DrizzleCustomerReviewRepository } from './customer-review-repository'
import type { DrizzleCustomerReviewMaterialResolver } from './customer-review-material-resolver'
const iso = (v: unknown) => new Date(v as string | Date).toISOString()
const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b)
const fail = (): never => {
  throw new PlatformError('INTEGRITY_VIOLATION')
}
export class DrizzleCustomerReviewMaterialRepository implements CustomerReviewMaterialRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
    private readonly resolver?: DrizzleCustomerReviewMaterialResolver,
  ) {}
  private write() {
    if (!this.writable) fail()
  }
  async lockCommand(s: EnterpriseScope, actor: string, key: string) {
    this.write()
    await this.db.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${s.organizationId + ':customer-material:' + actor + ':' + key},0))`,
    )
    await this.db.execute(
      sql`update organizations set updated_at=updated_at where id=${s.organizationId}`,
    )
  }
  async lockHead(s: EnterpriseScope, id: string) {
    this.write()
    await this.db.execute(
      sql`select id from enterprise_customer_review_creations where organization_id=${s.organizationId} and data_mode=${s.dataMode} and id=${id} for update`,
    )
    await this.db.execute(
      sql`insert into customer_review_material_heads(organization_id,data_mode,review_id,revision_id,generation) values(${s.organizationId},${s.dataMode},${id},null,0) on conflict do nothing`,
    )
    await this.db.execute(
      sql`select review_id from customer_review_material_heads where organization_id=${s.organizationId} and data_mode=${s.dataMode} and review_id=${id} for update`,
    )
  }
  async findCommand(
    s: EnterpriseScope,
    actor: string,
    key: string,
  ): Promise<CustomerReviewMaterialCommand | null> {
    const r = await this.db.execute(
        sql`select * from customer_review_material_commands where organization_id=${s.organizationId} and data_mode=${s.dataMode} and actor_user_id=${actor} and logical_command_id=${key}`,
      ),
      v = r.rows[0]
    if (!v) return null
    if (
      !['revision', 'evaluation'].includes(String(v.kind)) ||
      !/^[a-f0-9]{64}$/.test(String(v.request_hash)) ||
      (v.kind === 'revision'
        ? v.revision_result_id !== v.result_id || v.link_result_id !== null
        : v.link_result_id !== v.result_id || v.revision_result_id !== null)
    )
      fail()
    return {
      ...s,
      actorUserId: String(v.actor_user_id),
      logicalCommandId: String(v.logical_command_id),
      reviewId: String(v.review_id),
      kind: v.kind as 'revision' | 'evaluation',
      requestHash: String(v.request_hash),
      resultId: String(v.result_id),
    }
  }
  async insertCommand(v: CustomerReviewMaterialCommand) {
    this.write()
    for (const id of [v.actorUserId, v.logicalCommandId, v.reviewId, v.resultId])
      assertEnterpriseUuid(id)
    await this.db.execute(
      sql`insert into customer_review_material_commands(organization_id,data_mode,actor_user_id,logical_command_id,review_id,kind,request_hash,result_id,revision_result_id,link_result_id) values(${v.organizationId},${v.dataMode},${v.actorUserId},${v.logicalCommandId},${v.reviewId},${v.kind},${v.requestHash},${v.resultId},${v.kind === 'revision' ? v.resultId : null},${v.kind === 'evaluation' ? v.resultId : null})`,
    )
  }
  async getHead(s: EnterpriseScope, id: string): Promise<CustomerReviewMaterialHead> {
    const r = await this.db.execute(
        sql`select * from customer_review_material_heads where organization_id=${s.organizationId} and data_mode=${s.dataMode} and review_id=${id}`,
      ),
      v = r.rows[0]
    if (!v) return { revisionId: null, generation: 0 }
    const generation = Number(v.generation),
      revisionId = v.revision_id === null ? null : String(v.revision_id)
    if ((generation === 0) !== (revisionId === null) || generation < 0) fail()
    if (revisionId) {
      const rev = await this.getRevision(s, revisionId)
      if (!rev || rev.reviewId !== id || rev.generation !== generation) fail()
    }
    return { revisionId, generation }
  }
  private async verify(v: CustomerReviewMaterialRevision) {
    const initial = await new DrizzleCustomerReviewRepository(this.db).getById(v, v.reviewId)
    if (
      !initial ||
      initial.revisionId !== v.reviewRevisionId ||
      !same(initial.derivedFrom, v.derivedFrom) ||
      !same(initial.publicReferences, v.publicReferences) ||
      !same(
        initial.requirements.map((n) => ({
          key: n.key,
          disposition: n.disposition,
          requiredFields: n.requiredFields,
        })),
        v.requirements.map((n) => ({
          key: n.key,
          disposition: n.disposition,
          requiredFields: n.requiredFields,
        })),
      )
    )
      fail()
    if (!this.resolver) fail()
    for (const n of v.requirements)
      for (const m of n.materials)
        if (!same(await this.resolver!.resolveFixed(v, m.reference, m.fixedSources), m)) fail()
    if (v.parentRevisionId) {
      const p = await this.db.execute(
          sql`select payload from customer_review_material_revisions where organization_id=${v.organizationId} and data_mode=${v.dataMode} and id=${v.parentRevisionId}`,
        ),
        parent = p.rows[0] ? parseCustomerReviewMaterial(p.rows[0].payload) : null
      if (
        !parent ||
        parent.generation + 1 !== v.generation ||
        parent.reviewId !== v.reviewId ||
        parent.reviewRevisionId !== v.reviewRevisionId ||
        parent.serviceId !== v.serviceId ||
        !same(parent.period, v.period)
      )
        fail()
    }
    return v
  }
  async getRevision(
    s: EnterpriseScope,
    id: string,
  ): Promise<CustomerReviewMaterialRevision | null> {
    const r = await this.db.execute(
        sql`select * from customer_review_material_revisions where organization_id=${s.organizationId} and data_mode=${s.dataMode} and id=${id}`,
      ),
      row = r.rows[0]
    if (!row) return null
    const v = parseCustomerReviewMaterial(row.payload)
    if (
      v.id !== row.id ||
      v.organizationId !== row.organization_id ||
      v.dataMode !== row.data_mode ||
      v.reviewId !== row.review_id ||
      v.reviewRevisionId !== row.review_revision_id ||
      v.parentRevisionId !== row.parent_revision_id ||
      v.serviceId !== row.service_id ||
      v.generation !== row.generation ||
      v.payloadHash !== row.payload_hash ||
      v.createdBy !== row.created_by ||
      v.createdAt !== iso(row.created_at) ||
      v.period.start !== iso(row.period_start) ||
      v.period.end !== iso(row.period_end) ||
      v.period.timeZone !== row.time_zone
    )
      fail()
    return this.verify(v)
  }
  async insertRevision(raw: CustomerReviewMaterialRevision) {
    this.write()
    const v = await this.verify(parseCustomerReviewMaterial(raw))
    await this.db.execute(
      sql`insert into customer_review_material_revisions(organization_id,data_mode,id,review_id,review_revision_id,parent_revision_id,generation,service_id,period_start,period_end,time_zone,created_by,created_at,payload_hash,payload) values(${v.organizationId},${v.dataMode},${v.id},${v.reviewId},${v.reviewRevisionId},${v.parentRevisionId},${v.generation},${v.serviceId},${new Date(v.period.start)},${new Date(v.period.end)},${v.period.timeZone},${v.createdBy},${new Date(v.createdAt)},${v.payloadHash},${JSON.stringify(v)}::jsonb)`,
    )
  }
  async compareAndSwapHead(
    s: EnterpriseScope,
    id: string,
    expected: CustomerReviewMaterialHead,
    next: CustomerReviewMaterialHead,
  ) {
    this.write()
    if (next.generation !== expected.generation + 1 || !next.revisionId) fail()
    const r = await this.db.execute(
      sql`update customer_review_material_heads set revision_id=${next.revisionId},generation=${next.generation} where organization_id=${s.organizationId} and data_mode=${s.dataMode} and review_id=${id} and generation=${expected.generation} and revision_id is not distinct from ${expected.revisionId}::uuid returning review_id`,
    )
    return r.rows.length === 1
  }
  async getEvaluationLink(
    s: EnterpriseScope,
    id: string,
  ): Promise<CustomerReviewEvaluationLink | null> {
    const r = await this.db.execute(
        sql`select * from customer_review_evaluation_links where organization_id=${s.organizationId} and data_mode=${s.dataMode} and id=${id}`,
      ),
      row = r.rows[0]
    if (!row) return null
    const material = await this.getRevision(s, String(row.material_revision_id))
    if (!material) fail()
    const v = parseCustomerReviewMaterialLink(row.payload, material!)
    if (
      v.id !== row.id ||
      v.reviewId !== row.review_id ||
      v.reviewRevisionId !== row.review_revision_id ||
      v.materialRevisionId !== row.material_revision_id ||
      v.run.runId !== row.run_id ||
      v.payloadHash !== row.payload_hash ||
      v.createdBy !== row.created_by ||
      v.createdAt !== iso(row.created_at)
    )
      fail()
    return v
  }
  async insertEvaluationLink(raw: CustomerReviewEvaluationLink) {
    this.write()
    const material = await this.getRevision(raw, raw.materialRevisionId)
    if (!material) fail()
    const v = parseCustomerReviewMaterialLink(raw, material!)
    await this.db.execute(
      sql`insert into customer_review_evaluation_links(organization_id,data_mode,id,review_id,review_revision_id,material_revision_id,run_id,created_by,created_at,payload_hash,payload) values(${v.organizationId},${v.dataMode},${v.id},${v.reviewId},${v.reviewRevisionId},${v.materialRevisionId},${v.run.runId},${v.createdBy},${new Date(v.createdAt)},${v.payloadHash},${JSON.stringify(v)}::jsonb)`,
    )
  }
}
