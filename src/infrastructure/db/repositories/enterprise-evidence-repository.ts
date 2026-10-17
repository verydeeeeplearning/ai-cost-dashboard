import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseTimestamp } from '@/domain/enterprise/context'
import {
  enterpriseEvidenceScopeKey,
  assertSameEvidenceContext,
  type EnterpriseEvidenceContext,
  type EnterpriseSourceIdentity,
  type EnterpriseEvidenceSourceRevision,
  type EnterpriseEvidenceCaptureRevision,
  type EnterpriseEvidenceRevision,
  type EnterpriseApplicabilityRevision,
  type EnterpriseSourceStateRevision,
  type EnterpriseSourceControl,
  type EnterpriseFixedEvidenceBinding,
} from '@/domain/enterprise/evidence-source'
import {
  assertEnterpriseSourceCapture,
  decideEnterpriseSourceUse,
  type EnterpriseSourceRightsRevision,
  type EnterpriseSourceUse,
} from '@/domain/enterprise/source-rights'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import {
  enterpriseEvidenceSourceIdentitySchema,
  enterpriseEvidenceSourceSchema,
  enterpriseEvidenceRightsSchema,
  enterpriseEvidenceCaptureRevisionSchema,
  enterpriseEvidenceRevisionSchema,
  enterpriseApplicabilityRevisionSchema,
  enterpriseSourceStateSchema,
  enterpriseEvidenceRevisionHash,
} from '@/infrastructure/persistence/enterprise-evidence-schema'
import type { PlatformDatabase } from './platform-database'
import { DbEvidenceStore } from './db-evidence-store'
import { readEvidenceRawExpiry } from './evidence-retention-repository'
import { readReadonlyEvidenceSourceRow } from '../readonly-evidence-source-batch'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
type Row = Record<string, unknown>
type Parser<T> = { safeParse(input: unknown): { success: true; data: T } | { success: false } }
const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase()
const nullable = (a: unknown, b: unknown) => (a === null || b === null ? a === b : same(a, b))
const time = (value: unknown) => new Date(value as Date | string).getTime()
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const legacyKinds = {
  official_price: ['price'],
  public_benchmark: ['throughput', 'model_performance'],
  public_statistics: ['fx'],
} as const

/** 권한을 전달받은 라벨로 부여하지 않는다. 서버가 먼저 현재 actor를 검사한 transaction에서 사용한다. */
export class DrizzleEnterpriseEvidenceRepository implements EnterpriseEvidenceRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
  ) {}
  private write() {
    if (!this.inWriteTransaction)
      throw new Error('근거 쓰기는 쓰기 트랜잭션에서만 사용할 수 있습니다.')
  }
  private scope(context: EnterpriseEvidenceContext) {
    return {
      key: enterpriseEvidenceScopeKey(context),
      organizationId: context.scope === 'organization' ? context.organizationId : null,
      dataMode: context.scope === 'organization' ? context.dataMode : null,
    }
  }
  private verify<T extends EnterpriseRevision>(
    row: Row,
    value: T,
    context: EnterpriseEvidenceContext,
  ) {
    const scope = this.scope(context)
    if (
      !same(row.id, value.id) ||
      !same(row.entity_id, value.entityId) ||
      row.scope_key !== scope.key ||
      !nullable(row.organization_id, scope.organizationId) ||
      row.data_mode !== scope.dataMode ||
      row.revision_no !== value.revisionNo ||
      !nullable(row.parent_revision_id, value.parentRevisionId) ||
      row.schema_version !== 1 ||
      row.payload_hash !== value.payloadHash ||
      time(row.created_at) !== Date.parse(value.createdAt) ||
      !same(row.created_by, value.createdBy) ||
      enterpriseEvidenceRevisionHash(value) !== value.payloadHash ||
      canonicalJson(row.payload) !== canonicalJson(value)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if ('context' in value)
      assertSameEvidenceContext(context, value.context as EnterpriseEvidenceContext)
  }
  private async get<T extends EnterpriseRevision>(
    table: string,
    context: EnterpriseEvidenceContext,
    id: string,
    schema: Parser<T>,
  ): Promise<{ value: T; row: Row } | null> {
    const scopeKey = enterpriseEvidenceScopeKey(context)
    const prepared = readReadonlyEvidenceSourceRow(this.database, table, scopeKey, id)
    const row =
      prepared === undefined
        ? (
            await this.database.execute(
              sql`select * from ${sql.identifier(table)} where id=${id} and scope_key=${scopeKey}`,
            )
          ).rows[0]
        : prepared
    if (row == null) return null
    const decode = async () => {
      const parsed = schema.safeParse(row.payload)
      if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
      this.verify(row, parsed.data, context)
      return { value: parsed.data, row }
    }
    return prepared === undefined
      ? decode()
      : memoReadonlyFixedProof(this.database, 'evidence', { table, scopeKey, row }, decode)
  }
  private checkHash(value: EnterpriseRevision) {
    if (enterpriseEvidenceRevisionHash(value) !== value.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private async parent(
    table: string,
    context: EnterpriseEvidenceContext,
    value: EnterpriseRevision,
  ) {
    if (value.parentRevisionId === null) return
    const result = await this.database.execute(
        sql`select revision_no,created_at from ${sql.identifier(table)} where id=${value.parentRevisionId} and entity_id=${value.entityId} and scope_key=${enterpriseEvidenceScopeKey(context)}`,
      ),
      prior = result.rows[0]
    if (
      prior === undefined ||
      prior.revision_no !== value.revisionNo - 1 ||
      time(prior.created_at) > Date.parse(value.createdAt)
    )
      throw new PlatformError('VALIDATION_FAILED')
  }
  private async insert(
    table: string,
    context: EnterpriseEvidenceContext,
    value: EnterpriseRevision,
    columns: readonly string[] = [],
    values: readonly unknown[] = [],
  ) {
    this.checkHash(value)
    await this.parent(table, context, value)
    const scope = this.scope(context)
    const names = [
      'scope_key',
      'organization_id',
      'data_mode',
      'id',
      'entity_id',
      'revision_no',
      'parent_revision_id',
      'schema_version',
      'payload_hash',
      'payload',
      'created_by',
      'created_at',
      ...columns,
    ]
    const params = [
      scope.key,
      scope.organizationId,
      scope.dataMode,
      value.id,
      value.entityId,
      value.revisionNo,
      value.parentRevisionId,
      1,
      value.payloadHash,
      JSON.stringify(value),
      value.createdBy,
      new Date(value.createdAt),
      ...values,
    ]
    await this.database.execute(
      sql`insert into ${sql.identifier(table)} (${sql.join(
        names.map((name) => sql.identifier(name)),
        sql`,`,
      )}) values (${sql.join(
        params.map((value, index) => (index === 9 ? sql`${value}::jsonb` : sql`${value}`)),
        sql`,`,
      )})`,
    )
  }
  async insertSource(source: EnterpriseSourceIdentity): Promise<void> {
    this.write()
    const value = enterpriseEvidenceSourceIdentitySchema.parse(source),
      scope = this.scope(value.context)
    if (value.generation !== 0 || value.currentRevisionId !== null)
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`insert into enterprise_evidence_sources(scope_key,organization_id,data_mode,id,current_revision_id,generation,created_at,updated_at,created_by) values(${scope.key},${scope.organizationId},${scope.dataMode},${value.id},null,0,${new Date(value.createdAt)},${new Date(value.updatedAt)},${value.createdBy})`,
    )
  }
  async getSource(
    context: EnterpriseEvidenceContext,
    sourceId: string,
  ): Promise<EnterpriseSourceIdentity | null> {
    const result = await this.database.execute(
        sql`select * from enterprise_evidence_sources where scope_key=${enterpriseEvidenceScopeKey(context)} and id=${sourceId}`,
      ),
      row = result.rows[0]
    if (row === undefined) return null
    const parsed = enterpriseEvidenceSourceIdentitySchema.safeParse({
      context,
      id: row.id,
      currentRevisionId: row.current_revision_id,
      generation: row.generation,
      createdAt: new Date(row.created_at as Date).toISOString(),
      updatedAt: new Date(row.updated_at as Date).toISOString(),
      createdBy: row.created_by,
    })
    if (
      !parsed.success ||
      !nullable(row.organization_id, this.scope(context).organizationId) ||
      row.data_mode !== this.scope(context).dataMode
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (parsed.data.currentRevisionId !== null) {
      const source = await this.getSourceRevision(context, parsed.data.currentRevisionId)
      if (
        source === null ||
        source.revisionNo !== parsed.data.generation ||
        !same(source.entityId, sourceId)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return parsed.data
  }
  private async legacySource(value: EnterpriseEvidenceSourceRevision) {
    if (value.catalogSourceId === null) return
    const result = await this.database.execute(
        sql`select kind from catalog_sources where id=${value.catalogSourceId} and scope_key='public'`,
      ),
      allowed: readonly string[] | undefined =
        legacyKinds[value.sourceKind as keyof typeof legacyKinds]
    if (
      result.rows.length !== 1 ||
      allowed === undefined ||
      !allowed.includes(String(result.rows[0]!.kind))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async getSourceRevision(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseEvidenceSourceRevision | null> {
    const result = await this.get(
      'enterprise_evidence_source_revisions',
      context,
      revisionId,
      enterpriseEvidenceSourceSchema,
    )
    if (result === null) return null
    if (
      result.row.source_kind !== result.value.sourceKind ||
      !nullable(result.row.catalog_source_id, result.value.catalogSourceId) ||
      result.row.catalog_scope_key !== (result.value.catalogSourceId === null ? null : 'public')
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.legacySource(result.value)
    return result.value
  }
  async saveSourceRevision(
    context: EnterpriseEvidenceContext,
    input: Parameters<EnterpriseEvidenceRepository['saveSourceRevision']>[1],
  ): Promise<boolean> {
    this.write()
    const result = await this.database.execute(
        sql`select * from enterprise_evidence_sources where scope_key=${enterpriseEvidenceScopeKey(context)} and id=${input.revision.entityId} for update`,
      ),
      row = result.rows[0]
    if (row === undefined) throw new PlatformError('NOT_FOUND')
    if (
      row.generation !== input.expectedGeneration ||
      !nullable(row.current_revision_id, input.expectedRevisionId)
    )
      return false
    const value = enterpriseEvidenceSourceSchema.parse(input.revision)
    assertSameEvidenceContext(context, value.context)
    if (
      value.revisionNo !== input.expectedGeneration + 1 ||
      !nullable(value.parentRevisionId, input.expectedRevisionId) ||
      Date.parse(value.createdAt) < time(row.updated_at)
    )
      throw new PlatformError('VALIDATION_FAILED')
    await this.legacySource(value)
    await this.insert(
      'enterprise_evidence_source_revisions',
      context,
      value,
      ['source_kind', 'catalog_source_id', 'catalog_scope_key'],
      [value.sourceKind, value.catalogSourceId, value.catalogSourceId === null ? null : 'public'],
    )
    const scope = this.scope(context)
    await this.database.execute(
      sql`insert into enterprise_evidence_source_controls(scope_key,organization_id,data_mode,source_revision_id,current_rights_revision_id,rights_generation,current_state_revision_id,state_generation,state) values(${scope.key},${scope.organizationId},${scope.dataMode},${value.id},null,0,null,0,'unconfirmed')`,
    )
    await this.database.execute(
      sql`update enterprise_evidence_sources set current_revision_id=${value.id},generation=${value.revisionNo},updated_at=${new Date(value.createdAt)} where scope_key=${scope.key} and id=${value.entityId}`,
    )
    return true
  }
  async getRightsRevision(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseSourceRightsRevision | null> {
    const result = await this.get(
      'enterprise_evidence_rights_revisions',
      context,
      revisionId,
      enterpriseEvidenceRightsSchema,
    )
    if (result === null) return null
    const source = await this.getSourceRevision(context, result.value.sourceRevisionId)
    if (
      source === null ||
      result.row.source_kind !== source.sourceKind ||
      result.value.sourceKind !== source.sourceKind ||
      !same(result.row.source_revision_id, source.id)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return result.value
  }
  private async control(
    context: EnterpriseEvidenceContext,
    sourceRevisionId: string,
    lock = false,
  ): Promise<EnterpriseSourceControl | null> {
    const scopeKey = enterpriseEvidenceScopeKey(context)
    const prepared = lock
      ? undefined
      : readReadonlyEvidenceSourceRow(
          this.database,
          'enterprise_evidence_source_controls',
          scopeKey,
          sourceRevisionId,
        )
    const row =
      prepared === undefined
        ? (
            await this.database.execute(
              sql`select * from enterprise_evidence_source_controls where scope_key=${scopeKey} and source_revision_id=${sourceRevisionId} ${lock ? sql`for update` : sql``}`,
            )
          ).rows[0]
        : prepared
    if (row == null) return null
    const rights =
      row.current_rights_revision_id === null
        ? null
        : await this.getRightsRevision(context, String(row.current_rights_revision_id))
    const state =
      row.current_state_revision_id === null
        ? null
        : await this.get(
            'enterprise_evidence_source_states',
            context,
            String(row.current_state_revision_id),
            enterpriseSourceStateSchema,
          )
    if (
      !nullable(row.organization_id, this.scope(context).organizationId) ||
      row.data_mode !== this.scope(context).dataMode ||
      (rights === null
        ? row.rights_generation !== 0 || row.current_rights_revision_id !== null
        : rights.revisionNo !== row.rights_generation ||
          !same(rights.sourceRevisionId, sourceRevisionId)) ||
      (state === null
        ? row.state_generation !== 0 ||
          row.current_state_revision_id !== null ||
          row.state !== 'unconfirmed'
        : state.value.revisionNo !== row.state_generation ||
          state.value.state !== row.state ||
          !same(state.value.sourceRevisionId, sourceRevisionId) ||
          !same(state.row.source_revision_id, sourceRevisionId) ||
          state.row.state !== state.value.state ||
          !nullable(state.row.replacement_revision_id, state.value.replacementRevisionId))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      context,
      sourceRevisionId,
      currentRightsRevisionId: row.current_rights_revision_id as string | null,
      rightsGeneration: row.rights_generation as number,
      currentStateRevisionId: row.current_state_revision_id as string | null,
      stateGeneration: row.state_generation as number,
      state: row.state as EnterpriseSourceStateRevision['state'],
    }
  }
  getSourceControl(
    context: EnterpriseEvidenceContext,
    sourceRevisionId: string,
  ): Promise<EnterpriseSourceControl | null> {
    // A source head is the same lock target used by rights/state updates.
    // A head changed after a repeatable-read snapshot raises 40001 instead of accepting stale rights.
    return this.control(context, sourceRevisionId, this.inWriteTransaction)
  }
  async saveRightsRevision(
    context: EnterpriseEvidenceContext,
    input: Parameters<EnterpriseEvidenceRepository['saveRightsRevision']>[1],
  ): Promise<boolean> {
    this.write()
    const control = await this.control(context, input.revision.sourceRevisionId, true)
    if (control === null) throw new PlatformError('NOT_FOUND')
    if (
      control.rightsGeneration !== input.expectedGeneration ||
      !nullable(control.currentRightsRevisionId, input.expectedRevisionId)
    )
      return false
    const value = enterpriseEvidenceRightsSchema.parse(input.revision),
      source = await this.getSourceRevision(context, value.sourceRevisionId)
    if (
      source === null ||
      source.sourceKind !== value.sourceKind ||
      value.revisionNo !== input.expectedGeneration + 1 ||
      !nullable(value.parentRevisionId, input.expectedRevisionId)
    )
      throw new PlatformError('VALIDATION_FAILED')
    await this.insert(
      'enterprise_evidence_rights_revisions',
      context,
      value,
      ['source_revision_id', 'source_kind'],
      [value.sourceRevisionId, value.sourceKind],
    )
    await this.database.execute(
      sql`update enterprise_evidence_source_controls set current_rights_revision_id=${value.id},rights_generation=${value.revisionNo} where source_revision_id=${value.sourceRevisionId} and scope_key=${enterpriseEvidenceScopeKey(context)}`,
    )
    return true
  }
  async getSourceState(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseSourceStateRevision | null> {
    const result = await this.get(
      'enterprise_evidence_source_states',
      context,
      revisionId,
      enterpriseSourceStateSchema,
    )
    if (result === null) return null
    if (
      !same(result.row.source_revision_id, result.value.sourceRevisionId) ||
      result.row.state !== result.value.state ||
      !nullable(result.row.replacement_revision_id, result.value.replacementRevisionId)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return result.value
  }
  async saveSourceState(
    context: EnterpriseEvidenceContext,
    input: Parameters<EnterpriseEvidenceRepository['saveSourceState']>[1],
  ): Promise<boolean> {
    this.write()
    const control = await this.control(context, input.revision.sourceRevisionId, true)
    if (control === null) throw new PlatformError('NOT_FOUND')
    if (
      control.stateGeneration !== input.expectedGeneration ||
      !nullable(control.currentStateRevisionId, input.expectedRevisionId)
    )
      return false
    const value = enterpriseSourceStateSchema.parse(input.revision)
    assertSameEvidenceContext(context, value.context)
    if (
      value.revisionNo !== input.expectedGeneration + 1 ||
      !nullable(value.parentRevisionId, input.expectedRevisionId) ||
      (['withdrawn', 'superseded'].includes(control.state) &&
        ['available', 'unconfirmed'].includes(value.state))
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (value.replacementRevisionId !== null) {
      const original = await this.getSourceRevision(context, value.sourceRevisionId),
        replacement = await this.getSourceRevision(context, value.replacementRevisionId)
      if (
        original === null ||
        replacement === null ||
        !same(original.entityId, replacement.entityId) ||
        replacement.revisionNo <= original.revisionNo
      )
        throw new PlatformError('VALIDATION_FAILED')
    }
    await this.insert(
      'enterprise_evidence_source_states',
      context,
      value,
      ['source_revision_id', 'state', 'replacement_revision_id'],
      [value.sourceRevisionId, value.state, value.replacementRevisionId],
    )
    await this.database.execute(
      sql`update enterprise_evidence_source_controls set current_state_revision_id=${value.id},state_generation=${value.revisionNo},state=${value.state} where source_revision_id=${value.sourceRevisionId} and scope_key=${enterpriseEvidenceScopeKey(context)}`,
    )
    return true
  }
  private async rightsForUse(
    context: EnterpriseEvidenceContext,
    sourceRevisionId: string,
    uses: readonly EnterpriseSourceUse[],
    at: string,
    allowDraft = false,
  ) {
    assertEnterpriseTimestamp(at, 'at')
    if (uses.length === 0) throw new PlatformError('VALIDATION_FAILED')
    const control = await this.control(context, sourceRevisionId, this.inWriteTransaction)
    if (control === null) throw new PlatformError('NOT_FOUND')
    if (control.state !== 'available' && !(allowDraft && control.state === 'unconfirmed'))
      throw new PlatformError(
        control.state === 'unconfirmed' ? 'VALIDATION_REQUIRED' : 'VALIDATION_BLOCKED',
      )
    if (control.currentRightsRevisionId === null) throw new PlatformError('VALIDATION_REQUIRED')
    const rights = await this.getRightsRevision(context, control.currentRightsRevisionId)
    if (rights === null) throw new PlatformError('INTEGRITY_VIOLATION')
    for (const use of new Set<EnterpriseSourceUse>(['read', ...uses]))
      if (!decideEnterpriseSourceUse(rights, use, at).allowed)
        throw new PlatformError('VALIDATION_BLOCKED')
    return rights
  }
  requireCurrentRights(
    context: EnterpriseEvidenceContext,
    sourceRevisionId: string,
    uses: readonly EnterpriseSourceUse[],
    at: string,
  ): Promise<EnterpriseSourceRightsRevision> {
    return this.rightsForUse(context, sourceRevisionId, uses, at)
  }
  async insertCapture(
    revision: EnterpriseEvidenceCaptureRevision,
    rawBytes: Uint8Array | null,
  ): Promise<void> {
    this.write()
    const value = enterpriseEvidenceCaptureRevisionSchema.parse(revision),
      source = await this.getSourceRevision(value.context, value.sourceRevisionId),
      rights = await this.getRightsRevision(value.context, value.rightsRevisionId)
    this.checkHash(value)
    if (
      source === null ||
      rights === null ||
      !same(rights.sourceRevisionId, source.id) ||
      value.capture.sourceLocation !== source.sourceLocation
    )
      throw new PlatformError('NOT_FOUND')
    const control = await this.control(value.context, source.id, true)
    if (
      control === null ||
      !same(control.currentRightsRevisionId, rights.id) ||
      ['withdrawn', 'superseded', 'access_restricted'].includes(control.state)
    )
      throw new PlatformError('VALIDATION_BLOCKED')
    let blobId: string | null = null,
      catalogId: string | null = null,
      observed: { hash: string; byteLength: number } | null = null
    if (value.capture.mode === 'stored') {
      const current = await this.rightsForUse(
        value.context,
        source.id,
        ['read', 'store'],
        value.createdAt,
        true,
      )
      if (!same(current.id, rights.id)) throw new PlatformError('VALIDATION_BLOCKED')
      if (value.storage.kind === 'native') {
        if (
          rawBytes === null ||
          rawBytes.byteLength > 5242880 ||
          value.capture.storageLocation !== `native:${hash(rawBytes)}`
        )
          throw new PlatformError('VALIDATION_FAILED')
        observed = { hash: hash(rawBytes), byteLength: rawBytes.byteLength }
        assertEnterpriseSourceCapture(rights, value.capture, value.createdAt, observed)
        const scope = this.scope(value.context)
        const inserted = await this.database.execute(
          sql`insert into enterprise_evidence_raw_blobs(scope_key,organization_id,data_mode,id,raw_bytes_hash,byte_length,raw_bytes,created_at) values(${scope.key},${scope.organizationId},${scope.dataMode},${value.id},${observed.hash},${observed.byteLength},${Buffer.from(rawBytes)},${new Date(value.createdAt)}) on conflict(scope_key,raw_bytes_hash) where raw_bytes is not null do nothing returning id`,
        )
        const existing =
          inserted.rows[0] ??
          (
            await this.database.execute(
              sql`select id from enterprise_evidence_raw_blobs where scope_key=${scope.key} and raw_bytes_hash=${observed.hash} and raw_bytes is not null`,
            )
          ).rows[0]
        if (existing === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
        blobId = String(existing.id)
      } else if (value.storage.kind === 'catalog') {
        if (
          rawBytes !== null ||
          source.catalogSourceId === null ||
          value.context.scope !== 'public' ||
          value.capture.storageLocation !== `catalog:${value.storage.evidenceId}`
        )
          throw new PlatformError('VALIDATION_FAILED')
        const file = await new DbEvidenceStore(this.database).readFile(value.storage.evidenceId, [
          { kind: 'public' },
        ])
        if (
          file === null ||
          !same(file.evidence.sourceId, source.catalogSourceId) ||
          file.evidence.sourceUrl !== source.sourceLocation ||
          file.evidence.contentType !== value.capture.mimeType ||
          file.evidence.observedAt.getTime() !== Date.parse(value.capture.capturedAt)
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        observed = { hash: hash(file.bytes), byteLength: file.bytes.byteLength }
        catalogId = value.storage.evidenceId
      } else throw new PlatformError('VALIDATION_FAILED')
    } else if (rawBytes !== null) throw new PlatformError('VALIDATION_FAILED')
    assertEnterpriseSourceCapture(rights, value.capture, value.createdAt, observed)
    await this.insert(
      'enterprise_evidence_capture_revisions',
      value.context,
      value,
      [
        'source_revision_id',
        'rights_revision_id',
        'capture_mode',
        'storage_kind',
        'blob_id',
        'catalog_evidence_id',
        'catalog_scope_key',
        'raw_bytes_hash',
        'byte_length',
      ],
      [
        source.id,
        rights.id,
        value.capture.mode,
        value.storage.kind,
        blobId,
        catalogId,
        catalogId === null ? null : 'public',
        value.capture.rawBytesHash,
        value.capture.mode === 'stored' ? value.capture.byteLength : null,
      ],
    )
  }
  async getCapture(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseEvidenceCaptureRevision | null> {
    const result = await this.get(
      'enterprise_evidence_capture_revisions',
      context,
      revisionId,
      enterpriseEvidenceCaptureRevisionSchema,
    )
    if (result === null) return null
    const { value, row } = result,
      source = await this.getSourceRevision(context, value.sourceRevisionId),
      rights = await this.getRightsRevision(context, value.rightsRevisionId)
    if (
      source === null ||
      rights === null ||
      !same(rights.sourceRevisionId, source.id) ||
      !same(row.source_revision_id, source.id) ||
      !same(row.rights_revision_id, rights.id) ||
      row.capture_mode !== value.capture.mode ||
      row.storage_kind !== value.storage.kind ||
      row.raw_bytes_hash !== value.capture.rawBytesHash ||
      row.byte_length !== (value.capture.mode === 'stored' ? value.capture.byteLength : null) ||
      value.capture.sourceLocation !== source.sourceLocation
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (value.capture.mode === 'stored') {
      const body = await this.captureBody(row, value)
      if (
        (body === null && value.storage.kind !== 'native') ||
        (body !== null &&
          (hash(body) !== value.capture.rawBytesHash ||
            body.byteLength !== value.capture.byteLength))
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    } else if (
      row.blob_id !== null ||
      row.catalog_evidence_id !== null ||
      row.catalog_scope_key !== null
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  private async captureBody(
    row: Row,
    value: EnterpriseEvidenceCaptureRevision,
  ): Promise<Uint8Array | null> {
    if (value.storage.kind === 'none') return null
    if (value.storage.kind === 'catalog') {
      if (
        value.context.scope !== 'public' ||
        !same(row.catalog_evidence_id, value.storage.evidenceId) ||
        row.catalog_scope_key !== 'public' ||
        row.blob_id !== null
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const file = await new DbEvidenceStore(this.database).readFile(value.storage.evidenceId, [
        { kind: 'public' },
      ])
      const source = await this.getSourceRevision(value.context, value.sourceRevisionId)
      if (file === null) return null
      if (
        source === null ||
        value.capture.mode !== 'stored' ||
        !same(file.evidence.sourceId, source.catalogSourceId) ||
        file.evidence.sourceUrl !== source.sourceLocation ||
        file.evidence.contentType !== value.capture.mimeType ||
        file.evidence.observedAt.getTime() !== Date.parse(value.capture.capturedAt) ||
        value.capture.storageLocation !== `catalog:${value.storage.evidenceId}`
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      return file.bytes
    }
    if (row.catalog_evidence_id !== null || row.catalog_scope_key !== null)
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (
      value.capture.mode !== 'stored' ||
      value.capture.storageLocation !== `native:${value.capture.rawBytesHash}`
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const found = await this.database.execute(
        sql`select raw_bytes,raw_bytes_hash,byte_length from enterprise_evidence_raw_blobs where scope_key=${enterpriseEvidenceScopeKey(value.context)} and id=${row.blob_id}`,
      ),
      body = found.rows[0]
    if (body === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
    if (body.raw_bytes === null) {
      if (value.context.scope !== 'organization') throw new PlatformError('INTEGRITY_VIOLATION')
      const event = await readEvidenceRawExpiry(this.database, value.context, String(row.blob_id))
      if (
        event === null ||
        event.rawBytesHash !== value.capture.rawBytesHash ||
        event.byteLength !== value.capture.byteLength
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      return null
    }
    const bytes = new Uint8Array(body.raw_bytes as Uint8Array)
    if (body.raw_bytes_hash !== hash(bytes) || body.byte_length !== bytes.byteLength)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return bytes
  }
  async readCaptureBytes(
    context: EnterpriseEvidenceContext,
    captureRevisionId: string,
    at: string,
  ): Promise<Uint8Array | null> {
    const result = await this.get(
      'enterprise_evidence_capture_revisions',
      context,
      captureRevisionId,
      enterpriseEvidenceCaptureRevisionSchema,
    )
    if (result === null) return null
    await this.requireCurrentRights(context, result.value.sourceRevisionId, ['read'], at)
    await this.getCapture(context, captureRevisionId)
    return this.captureBody(result.row, result.value)
  }
  private async evidenceDependencies(value: EnterpriseEvidenceRevision) {
    const source = await this.getSourceRevision(value.context, value.sourceRevisionId),
      capture = await this.getCapture(value.context, value.captureRevisionId),
      rights = await this.getRightsRevision(value.context, value.rightsRevisionId)
    if (
      source === null ||
      capture === null ||
      rights === null ||
      !same(capture.sourceRevisionId, source.id) ||
      !same(capture.rightsRevisionId, rights.id) ||
      source.sourceKind !== value.provenance.sourceKind
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (value.referenceRevisionId !== null) {
      if (capture.storage.kind !== 'catalog' || value.context.scope !== 'public')
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const result = await this.database.execute(
          sql`select r.kind,r.payload,r.content_hash from reference_revisions r join reference_revision_evidence l on l.revision_id=r.id and l.scope_key=r.scope_key where r.id=${value.referenceRevisionId} and r.scope_key='public' and l.evidence_id=${capture.storage.evidenceId}`,
        ),
        row = result.rows[0],
        allowed: readonly string[] | undefined =
          legacyKinds[source.sourceKind as keyof typeof legacyKinds]
      if (
        row === undefined ||
        allowed === undefined ||
        !allowed.includes(String(row.kind)) ||
        row.content_hash !== createHash('sha256').update(canonicalJson(row.payload)).digest('hex')
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return { source, capture, rights }
  }
  async insertEvidence(revision: EnterpriseEvidenceRevision): Promise<void> {
    this.write()
    const value = enterpriseEvidenceRevisionSchema.parse(revision)
    const dependencies = await this.evidenceDependencies(value)
    if (value.captureRevisionId === value.id) throw new PlatformError('VALIDATION_FAILED')
    if (dependencies.capture.capture.mode === 'link_only') {
      if (
        value.obtainedBy !== 'unknown' ||
        value.completeness !== 'unknown' ||
        [
          value.method,
          value.population,
          value.measurementBoundary,
          value.originalUnit,
          value.missingScope,
          value.referenceRevisionId,
        ].some((field) => field !== null)
      )
        throw new PlatformError('VALIDATION_FAILED')
    } else
      await this.rightsForUse(
        value.context,
        value.sourceRevisionId,
        ['read', 'process'],
        value.createdAt,
        true,
      )
    await this.insert(
      'enterprise_evidence_revisions',
      value.context,
      value,
      [
        'source_revision_id',
        'capture_revision_id',
        'rights_revision_id',
        'source_kind',
        'synthetic_dependency',
        'reference_revision_id',
        'reference_scope_key',
      ],
      [
        value.sourceRevisionId,
        value.captureRevisionId,
        value.rightsRevisionId,
        value.provenance.sourceKind,
        value.provenance.syntheticDependency,
        value.referenceRevisionId,
        value.referenceRevisionId === null ? null : 'public',
      ],
    )
  }
  async getEvidence(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseEvidenceRevision | null> {
    const result = await this.get(
      'enterprise_evidence_revisions',
      context,
      revisionId,
      enterpriseEvidenceRevisionSchema,
    )
    if (result === null) return null
    const { value, row } = result
    if (
      !same(row.source_revision_id, value.sourceRevisionId) ||
      !same(row.capture_revision_id, value.captureRevisionId) ||
      !same(row.rights_revision_id, value.rightsRevisionId) ||
      row.source_kind !== value.provenance.sourceKind ||
      row.synthetic_dependency !== value.provenance.syntheticDependency ||
      !nullable(row.reference_revision_id, value.referenceRevisionId) ||
      row.reference_scope_key !== (value.referenceRevisionId === null ? null : 'public')
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.evidenceDependencies(value)
    return value
  }
  private async target(value: EnterpriseApplicabilityRevision) {
    const context = value.context,
      target = value.target
    if (target.type === 'catalog_reference') {
      if (context.scope !== 'public') throw new PlatformError('VALIDATION_FAILED')
      const found = await this.database.execute(
        sql`select id from reference_revisions where scope_key='public' and id=${target.revisionId}`,
      )
      if (found.rows.length !== 1) throw new PlatformError('NOT_FOUND')
    } else {
      if (context.scope !== 'organization') throw new PlatformError('VALIDATION_FAILED')
      const table =
          target.type === 'business_service'
            ? 'business_service_revisions'
            : target.type === 'provider_offering'
              ? 'provider_offering_revisions'
              : target.type === 'commercial_contract'
                ? 'enterprise_commercial_contract_revisions'
                : 'enterprise_resource_pool_revisions',
        entity = target.type === 'business_service' ? 'service_id' : 'entity_id'
      const found = await this.database.execute(
        sql`select id from ${sql.identifier(table)} where id=${target.revisionId} and ${sql.identifier(entity)}=${target.entityId} and organization_id=${context.organizationId} and data_mode=${context.dataMode}`,
      )
      if (
        found.rows.length !== 1 &&
        !(this.inWriteTransaction && ['commercial_contract', 'resource_pool'].includes(target.type))
      )
        throw new PlatformError('NOT_FOUND')
    }
  }
  private async applicabilityDependencies(value: EnterpriseApplicabilityRevision) {
    const evidence = await this.getEvidence(value.evidenceContext, value.evidenceRevisionId)
    if (evidence === null) throw new PlatformError('NOT_FOUND')
    const dependencies = await this.evidenceDependencies(evidence)
    if (value.reviewedAs !== 'general_reference') {
      const expected =
        value.reviewedAs === 'executed_customer_contract' ? 'commercial_contract' : 'telemetry'
      if (
        evidence.context.scope !== 'organization' ||
        evidence.context.dataMode !== 'customer' ||
        evidence.provenance.sourceKind !== expected ||
        dependencies.capture.capture.mode !== 'stored' ||
        dependencies.capture.capture.byteLength === 0 ||
        evidence.provenance.syntheticDependency
      )
        throw new PlatformError('VALIDATION_FAILED')
    }
    await this.target(value)
    return { evidence, ...dependencies }
  }
  async insertApplicability(revision: EnterpriseApplicabilityRevision): Promise<void> {
    this.write()
    const value = enterpriseApplicabilityRevisionSchema.parse(revision)
    if (
      !same(value.reviewerId, value.createdBy) ||
      Date.parse(value.reviewedAt) !== Date.parse(value.createdAt)
    )
      throw new PlatformError('VALIDATION_FAILED')
    const dependencies = await this.applicabilityDependencies(value)
    if (
      dependencies.capture.capture.mode === 'link_only' &&
      value.reviewedAs === 'general_reference' &&
      ['unknown', 'not_applicable'].includes(value.status)
    ) {
      const control = await this.control(dependencies.source.context, dependencies.source.id, true)
      if (
        control === null ||
        ['withdrawn', 'superseded', 'access_restricted'].includes(control.state)
      )
        throw new PlatformError('VALIDATION_BLOCKED')
    } else
      await this.requireCurrentRights(
        dependencies.source.context,
        dependencies.source.id,
        ['read', 'process'],
        value.createdAt,
      )
    const target = value.target
    await this.insert(
      'enterprise_applicability_revisions',
      value.context,
      value,
      [
        'evidence_scope_key',
        'evidence_revision_id',
        'target_type',
        'target_entity_id',
        'target_revision_id',
        'status',
        'reviewed_as',
        'reviewer_id',
        'reviewed_at',
        'service_entity_id',
        'service_revision_id',
        'catalog_target_revision_id',
        'catalog_target_scope_key',
      ],
      [
        enterpriseEvidenceScopeKey(value.evidenceContext),
        value.evidenceRevisionId,
        target.type,
        target.type === 'catalog_reference' ? null : target.entityId,
        target.revisionId,
        value.status,
        value.reviewedAs,
        value.reviewerId,
        new Date(value.reviewedAt),
        target.type === 'business_service' ? target.entityId : null,
        target.type === 'business_service' ? target.revisionId : null,
        target.type === 'catalog_reference' ? target.revisionId : null,
        target.type === 'catalog_reference' ? 'public' : null,
      ],
    )
  }
  async readFixedEvidenceBinding(
    context: EnterpriseEvidenceContext,
    evidenceRevisionId: string,
    applicabilityId: string,
    targetRevisionId: string,
  ): Promise<EnterpriseFixedEvidenceBinding | null> {
    const result = await this.get(
      'enterprise_applicability_revisions',
      context,
      applicabilityId,
      enterpriseApplicabilityRevisionSchema,
    )
    if (result === null) return null
    const { value, row } = result,
      target = value.target
    if (
      !same(value.evidenceRevisionId, evidenceRevisionId) ||
      !same(target.revisionId, targetRevisionId)
    )
      return null
    if (
      row.evidence_scope_key !== enterpriseEvidenceScopeKey(value.evidenceContext) ||
      !same(row.evidence_revision_id, value.evidenceRevisionId) ||
      row.target_type !== target.type ||
      !nullable(
        row.target_entity_id,
        target.type === 'catalog_reference' ? null : target.entityId,
      ) ||
      !same(row.target_revision_id, target.revisionId) ||
      row.status !== value.status ||
      row.reviewed_as !== value.reviewedAs ||
      !same(row.reviewer_id, value.reviewerId) ||
      time(row.reviewed_at) !== Date.parse(value.reviewedAt) ||
      !same(value.reviewerId, value.createdBy) ||
      Date.parse(value.reviewedAt) !== Date.parse(value.createdAt)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const dependencies = await this.applicabilityDependencies(value)
    return { ...dependencies, applicability: value }
  }
}
