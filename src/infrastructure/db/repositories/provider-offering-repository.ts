import 'server-only'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { z } from 'zod'
import type { ProviderOfferingRepository } from '@/application/providers/ports/provider-offering-repository'
import { readProviderBinding, providerPayload } from '@/application/providers/provider-offerings'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type {
  ProviderOffering,
  ProviderOfferingRevision,
  ProviderPriceRevision,
  ProviderFrozenInput,
  ProviderEvidenceBindingManifest,
} from '@/domain/providers/provider-offering'
import { providerPriceSubtotal } from '@/domain/providers/provider-offering'
import type {
  ProviderApplicationRevision,
  ProviderEvidenceChannel,
} from '@/domain/providers/provider-evidence-applicability'
import {
  providerOfferingRevisionSchema,
  providerPriceRevisionSchema,
  providerApplicationRevisionSchema,
  providerFrozenInputSchema,
  providerOfferingIdentitySchema,
  providerApplicationHeadSchema,
} from '@/infrastructure/persistence/provider-offering-schema'
import type { PlatformDatabase } from './platform-database'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
type Row = Record<string, unknown>
type Table =
  | 'provider_offering_revisions'
  | 'provider_price_revisions'
  | 'provider_application_revisions'
  | 'provider_frozen_inputs'
const digest = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
const timestamp = (v: unknown) => {
  try {
    return new Date(v as Date | string).toISOString()
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
const same = (a: unknown, b: unknown) =>
  a === b || (typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase())
export function decodeProviderRevision<T extends EnterpriseRevision & EnterpriseScope>(
  row: Row,
  schema: z.ZodType<T>,
  scope: EnterpriseScope,
): T {
  const parsed = schema.safeParse(row.payload)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const v = parsed.data
  if (
    !same(v.organizationId, scope.organizationId) ||
    v.dataMode !== scope.dataMode ||
    !same(row.organization_id, v.organizationId) ||
    row.data_mode !== v.dataMode ||
    !same(row.id, v.id) ||
    !same(row.entity_id, v.entityId) ||
    row.revision_no !== v.revisionNo ||
    !same(row.parent_revision_id, v.parentRevisionId) ||
    row.schema_version !== v.schemaVersion ||
    row.payload_hash !== v.payloadHash ||
    !same(row.created_by, v.createdBy) ||
    timestamp(row.created_at) !== v.createdAt ||
    digest(providerPayload(v)) !== v.payloadHash ||
    canonicalJson(row.payload) !== canonicalJson(v)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (
    'offeringId' in v &&
    (!same(row.offering_id, v.offeringId) ||
      !('offeringRevisionId' in v) ||
      !same(row.offering_revision_id, v.offeringRevisionId))
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  if ('channel' in v && row.channel !== v.channel) throw new PlatformError('INTEGRITY_VIOLATION')
  if ('inputManifest' in v) {
    const f = v as unknown as ProviderFrozenInput
    if (
      !same(row.price_revision_id, f.inputManifest.price.id) ||
      !same(row.public_assessment_revision_id, f.inputManifest.publicAssessment?.id ?? null) ||
      !same(row.technical_measurement_revision_id, f.inputManifest.technicalMeasurement?.id ?? null)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  return v
}
const core = (b: ProviderEvidenceBindingManifest) => {
  const { processingRights: _rights, ...v } = b
  void _rights
  return v
}
/** Common composition supplies the same actual read/write transaction. No implicit transaction is opened here. */
export class DrizzleProviderOfferingRepository implements ProviderOfferingRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
  ) {}
  private write() {
    if (!this.inWriteTransaction) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
  private async rows(query: ReturnType<typeof sql>) {
    const result = await this.database.execute(query)
    return result.rows as Row[]
  }
  private async get<T extends EnterpriseRevision & EnterpriseScope>(
    table: Table,
    scope: EnterpriseScope,
    id: string,
    schema: z.ZodType<T>,
  ) {
    const rows = await this.rows(
      sql`select * from ${sql.identifier(table)} where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and id=${id}::uuid`,
    )
    const row = rows[0]
    return row
      ? memoReadonlyFixedProof(
          this.database,
          'provider',
          { table, organizationId: scope.organizationId, dataMode: scope.dataMode, row },
          async () => decodeProviderRevision(row, schema, scope),
        )
      : null
  }
  private identity(row: Row): ProviderOffering {
    const v = providerOfferingIdentitySchema.safeParse({
      id: row.id,
      organizationId: row.organization_id,
      dataMode: row.data_mode,
      currentRevisionId: row.current_revision_id,
      generation: row.generation,
      createdAt: timestamp(row.created_at),
      createdBy: row.created_by,
    })
    if (!v.success) throw new PlatformError('INTEGRITY_VIOLATION')
    return v.data
  }
  async list(scope: EnterpriseScope, limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw new PlatformError('VALIDATION_FAILED')
    return (
      await this.rows(
        sql`select * from provider_offerings where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} order by created_at,id limit ${limit}`,
      )
    ).map((r) => this.identity(r))
  }
  async getOffering(scope: EnterpriseScope, id: string) {
    const rows = await this.rows(
      sql`select * from provider_offerings where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and id=${id}::uuid ${this.inWriteTransaction ? sql`for update` : sql``}`,
    )
    if (!rows[0]) return null
    const owner = this.identity(rows[0])
    const current = await this.getRevision(scope, owner.currentRevisionId)
    if (!current || current.entityId !== owner.id || current.revisionNo !== owner.generation)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return owner
  }
  async getRevision(scope: EnterpriseScope, id: string) {
    const value = await this.get(
      'provider_offering_revisions',
      scope,
      id,
      providerOfferingRevisionSchema,
    )
    if (!value) return null
    await this.parent(value, (id) =>
      this.get('provider_offering_revisions', scope, id, providerOfferingRevisionSchema),
    )
    return value
  }
  async getPrice(scope: EnterpriseScope, id: string) {
    const value = await this.get('provider_price_revisions', scope, id, providerPriceRevisionSchema)
    if (!value) return null
    await this.owner(scope, value.offeringId, value.offeringRevisionId)
    await this.parent(value, (id) =>
      this.get('provider_price_revisions', scope, id, providerPriceRevisionSchema),
    )
    await this.proof(scope, value.offeringId, value.offeringRevisionId, value.binding, false)
    return value
  }
  async listPrices(scope: EnterpriseScope, offeringRevisionId: string) {
    const rows = await this.rows(
      sql`select * from provider_price_revisions where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and offering_revision_id=${offeringRevisionId}::uuid order by created_at,id`,
    )
    return Promise.all(
      rows.map(async (row) => {
        const value = await this.getPrice(scope, String(row.id))
        if (!value) throw new PlatformError('INTEGRITY_VIOLATION')
        return value
      }),
    )
  }
  async getApplicationHead(
    scope: EnterpriseScope,
    revisionId: string,
    channel: ProviderEvidenceChannel,
  ) {
    const rows = await this.rows(
      sql`select * from provider_application_heads where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and offering_revision_id=${revisionId}::uuid and channel=${channel} ${this.inWriteTransaction ? sql`for update` : sql``}`,
    )
    const r = rows[0]
    if (!r) return null
    const v = providerApplicationHeadSchema.safeParse({
      entityId: r.entity_id,
      organizationId: r.organization_id,
      dataMode: r.data_mode,
      offeringId: r.offering_id,
      offeringRevisionId: r.offering_revision_id,
      channel: r.channel,
      currentRevisionId: r.current_revision_id,
      generation: r.generation,
    })
    if (!v.success) throw new PlatformError('INTEGRITY_VIOLATION')
    if (
      !same(v.data.organizationId, scope.organizationId) ||
      v.data.dataMode !== scope.dataMode ||
      v.data.offeringRevisionId !== revisionId ||
      v.data.channel !== channel
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const current = await this.getApplication(scope, v.data.currentRevisionId)
    if (
      !current ||
      current.entityId !== v.data.entityId ||
      current.channel !== channel ||
      current.offeringRevisionId !== revisionId ||
      current.offeringId !== v.data.offeringId ||
      current.revisionNo !== v.data.generation
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return v.data
  }
  async getApplication(scope: EnterpriseScope, id: string) {
    const value = await this.get(
      'provider_application_revisions',
      scope,
      id,
      providerApplicationRevisionSchema,
    )
    if (!value) return null
    await this.owner(scope, value.offeringId, value.offeringRevisionId)
    await this.parent(value, (id) =>
      this.get('provider_application_revisions', scope, id, providerApplicationRevisionSchema),
    )
    if (value.binding)
      await this.proof(scope, value.offeringId, value.offeringRevisionId, value.binding, false)
    return value
  }
  async getFrozenInput(scope: EnterpriseScope, id: string) {
    const v = await this.get('provider_frozen_inputs', scope, id, providerFrozenInputSchema)
    if (!v) return null
    await this.fixed(v, false)
    return v
  }
  private check<T extends EnterpriseRevision & EnterpriseScope>(v: T, schema: z.ZodType<T>) {
    if (!schema.safeParse(v).success || digest(providerPayload(v)) !== v.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private async owner(scope: EnterpriseScope, offeringId: string, revisionId: string) {
    const owner = await this.getOffering(scope, offeringId),
      revision = await this.getRevision(scope, revisionId)
    if (!owner || !revision || revision.entityId !== offeringId)
      throw new PlatformError('NOT_FOUND')
    return revision
  }
  private async parent<T extends EnterpriseRevision>(
    value: T,
    load: (id: string) => Promise<T | null>,
  ) {
    if (!value.parentRevisionId) return
    const old = await load(value.parentRevisionId)
    if (
      !old ||
      old.entityId !== value.entityId ||
      old.revisionNo + 1 !== value.revisionNo ||
      new Date(old.createdAt).getTime() > new Date(value.createdAt).getTime()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private async insert(
    table: Table,
    v: EnterpriseRevision & EnterpriseScope,
    extra: Record<string, string | null> = {},
  ) {
    const entries = Object.entries(extra)
    const columns = [
      sql.identifier('organization_id'),
      sql.identifier('data_mode'),
      sql.identifier('id'),
      sql.identifier('entity_id'),
      sql.identifier('revision_no'),
      sql.identifier('parent_revision_id'),
      sql.identifier('schema_version'),
      sql.identifier('payload_hash'),
      sql.identifier('payload'),
      sql.identifier('created_at'),
      sql.identifier('created_by'),
      ...entries.map(([k]) => sql.identifier(k)),
    ]
    const values = [
      sql`${v.organizationId}::uuid`,
      sql`${v.dataMode}`,
      sql`${v.id}::uuid`,
      sql`${v.entityId}::uuid`,
      sql`${v.revisionNo}`,
      sql`${v.parentRevisionId}::uuid`,
      sql`${v.schemaVersion}`,
      sql`${v.payloadHash}`,
      sql`${canonicalJson(v)}::jsonb`,
      sql`${v.createdAt}::timestamptz`,
      sql`${v.createdBy}::uuid`,
      ...entries.map(([k, value]) => (k === 'channel' ? sql`${value}` : sql`${value}::uuid`)),
    ]
    await this.database.execute(
      sql`insert into ${sql.identifier(table)}(${sql.join(columns, sql`,`)}) values(${sql.join(values, sql`,`)})`,
    )
  }
  private async proof(
    scope: EnterpriseScope,
    offeringId: string,
    revisionId: string,
    binding: ProviderEvidenceBindingManifest,
    writing: boolean,
  ) {
    const evidence = new DrizzleEnterpriseEvidenceRepository(this.database, this.inWriteTransaction)
    if (writing) {
      const ctx = {
        actor: { kind: 'anonymous' as const },
        requestId: 'provider-repository',
        now: new Date(),
      }
      const actual = await readProviderBinding(
        { evidence },
        ctx,
        scope,
        offeringId,
        revisionId,
        binding,
        binding.role,
        'process',
      )
      if (canonicalJson(actual.manifest) !== canonicalJson(binding))
        throw new PlatformError('INTEGRITY_VIOLATION')
      return
    }
    // Historical reconciliation uses pinned rights. Current rights are enforced by the read use case.
    const actual = await evidence.readFixedEvidenceBinding(
      { scope: 'organization', ...scope },
      binding.evidenceRevisionId,
      binding.applicabilityRevisionId,
      revisionId,
    )
    if (
      !actual ||
      (actual.applicability.target.type as string) !== 'provider_offering' ||
      !('entityId' in actual.applicability.target) ||
      actual.applicability.target.entityId !== offeringId ||
      actual.source.payloadHash !== binding.source.hash ||
      actual.source.id !== binding.source.id ||
      actual.capture.id !== binding.capture.id ||
      actual.capture.payloadHash !== binding.capture.hash ||
      actual.capture.capture.mode !== binding.capture.mode ||
      actual.capture.capture.rawBytesHash !== binding.capture.rawBytesHash ||
      actual.evidence.payloadHash !== binding.evidence.hash ||
      actual.rights.id !== binding.captureRights.id ||
      actual.rights.payloadHash !== binding.captureRights.hash ||
      actual.applicability.payloadHash !== binding.applicability.hash ||
      actual.evidence.provenance.syntheticDependency !== binding.syntheticDependency
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const old = await evidence.getRightsRevision(binding.context, binding.processingRights.id)
    if (
      !old ||
      old.sourceRevisionId !== binding.source.id ||
      old.payloadHash !== binding.processingRights.hash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async insertOffering(o: ProviderOffering, r: ProviderOfferingRevision) {
    this.write()
    this.check(r, providerOfferingRevisionSchema)
    if (
      !providerOfferingIdentitySchema.safeParse(o).success ||
      r.entityId !== o.id ||
      r.id !== o.currentRevisionId ||
      r.revisionNo !== 1 ||
      o.generation !== 1 ||
      o.organizationId !== r.organizationId ||
      o.dataMode !== r.dataMode ||
      o.createdAt !== r.createdAt ||
      o.createdBy !== r.createdBy
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.database.execute(
      sql`insert into provider_offerings(id,organization_id,data_mode,current_revision_id,generation,created_at,created_by) values(${o.id}::uuid,${o.organizationId}::uuid,${o.dataMode},${o.currentRevisionId}::uuid,1,${o.createdAt}::timestamptz,${o.createdBy}::uuid)`,
    )
    await this.insert('provider_offering_revisions', r)
  }
  async appendRevision(r: ProviderOfferingRevision, expected: string, generation: number) {
    this.write()
    this.check(r, providerOfferingRevisionSchema)
    await this.parent(r, (id) => this.getRevision(r, id))
    if (r.parentRevisionId !== expected || r.revisionNo !== generation + 1)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const rows = await this.rows(
      sql`update provider_offerings set current_revision_id=${r.id}::uuid,generation=generation+1 where organization_id=${r.organizationId}::uuid and data_mode=${r.dataMode} and id=${r.entityId}::uuid and current_revision_id=${expected}::uuid and generation=${generation} returning id`,
    )
    if (!rows.length) return false
    await this.insert('provider_offering_revisions', r)
    return true
  }
  async insertPrice(r: ProviderPriceRevision) {
    this.write()
    this.check(r, providerPriceRevisionSchema)
    await this.owner(r, r.offeringId, r.offeringRevisionId)
    await this.parent(r, (id) => this.getPrice(r, id))
    if (r.parentRevisionId) {
      const p = await this.getPrice(r, r.parentRevisionId)
      if (p?.offeringId !== r.offeringId) throw new PlatformError('INTEGRITY_VIOLATION')
    }
    await this.proof(r, r.offeringId, r.offeringRevisionId, r.binding, true)
    await this.insert('provider_price_revisions', r, {
      offering_id: r.offeringId,
      offering_revision_id: r.offeringRevisionId,
    })
  }
  async appendApplication(
    r: ProviderApplicationRevision,
    expected: string | null,
    generation: number,
  ) {
    this.write()
    this.check(r, providerApplicationRevisionSchema)
    await this.owner(r, r.offeringId, r.offeringRevisionId)
    await this.parent(r, (id) => this.getApplication(r, id))
    if (r.parentRevisionId !== expected || r.revisionNo !== generation + 1)
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (r.binding) await this.proof(r, r.offeringId, r.offeringRevisionId, r.binding, true)
    if (expected === null) {
      const rows = await this.rows(
        sql`insert into provider_application_heads(entity_id,organization_id,data_mode,offering_id,offering_revision_id,channel,current_revision_id,generation) values(${r.entityId}::uuid,${r.organizationId}::uuid,${r.dataMode},${r.offeringId}::uuid,${r.offeringRevisionId}::uuid,${r.channel},${r.id}::uuid,1) on conflict(organization_id,data_mode,offering_revision_id,channel) do nothing returning entity_id`,
      )
      if (!rows.length) return false
    } else {
      const rows = await this.rows(
        sql`update provider_application_heads set current_revision_id=${r.id}::uuid,generation=generation+1 where organization_id=${r.organizationId}::uuid and data_mode=${r.dataMode} and entity_id=${r.entityId}::uuid and offering_id=${r.offeringId}::uuid and offering_revision_id=${r.offeringRevisionId}::uuid and channel=${r.channel} and current_revision_id=${expected}::uuid and generation=${generation} returning entity_id`,
      )
      if (!rows.length) return false
    }
    await this.insert('provider_application_revisions', r, {
      offering_id: r.offeringId,
      offering_revision_id: r.offeringRevisionId,
      channel: r.channel,
    })
    return true
  }
  private async fixed(v: ProviderFrozenInput, writing: boolean) {
    const offering = await this.owner(v, v.offeringId, v.offeringRevisionId),
      price = await this.getPrice(v, v.inputManifest.price.id)
    if (
      !price ||
      price.offeringId !== v.offeringId ||
      price.offeringRevisionId !== v.offeringRevisionId ||
      price.payloadHash !== v.inputManifest.price.hash ||
      offering.payloadHash !== v.inputManifest.offering.hash ||
      price.unitPrice.unit !== v.unit ||
      price.unitPrice.currency !== v.priceSubtotal.currency ||
      providerPriceSubtotal(price.unitPrice.amount, v.quantity) !== v.priceSubtotal.amount ||
      digest(v.inputManifest) !== v.inputManifestHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const expected = [price.binding]
    for (const [ref, channel] of [
      [v.inputManifest.publicAssessment, 'public_assessment'],
      [v.inputManifest.technicalMeasurement, 'technical_measurement'],
    ] as const) {
      if (!ref) continue
      const app = await this.getApplication(v, ref.id)
      if (
        !app ||
        app.offeringId !== v.offeringId ||
        app.offeringRevisionId !== v.offeringRevisionId ||
        app.channel !== channel ||
        app.payloadHash !== ref.hash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (app.binding) expected.push(app.binding)
    }
    if (
      expected.length !== v.inputManifest.evidenceBindings.length ||
      v.syntheticDependency !==
        (offering.provenance.syntheticDependency || expected.some((b) => b.syntheticDependency))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const old of expected) {
      const selected = v.inputManifest.evidenceBindings.filter((b) => b.role === old.role)
      if (selected.length !== 1 || canonicalJson(core(selected[0]!)) !== canonicalJson(core(old)))
        throw new PlatformError('INTEGRITY_VIOLATION')
      await this.proof(v, v.offeringId, v.offeringRevisionId, selected[0]!, writing)
    }
  }
  async insertFrozenInput(v: ProviderFrozenInput) {
    this.write()
    this.check(v, providerFrozenInputSchema)
    await this.fixed(v, true)
    await this.insert('provider_frozen_inputs', v, {
      offering_id: v.offeringId,
      offering_revision_id: v.offeringRevisionId,
      price_revision_id: v.inputManifest.price.id,
      public_assessment_revision_id: v.inputManifest.publicAssessment?.id ?? null,
      technical_measurement_revision_id: v.inputManifest.technicalMeasurement?.id ?? null,
    })
  }
}
