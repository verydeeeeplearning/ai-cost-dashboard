import 'server-only'
import { sql } from 'drizzle-orm'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  EvidenceRetentionPolicy,
  EvidenceRawExpiry,
} from '@/domain/enterprise/evidence-retention'
import type { EvidenceRetentionRepository } from '@/application/enterprise/ports/evidence-retention'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import {
  evidenceRetentionPolicySchema,
  evidenceRawExpirySchema,
  evidenceRetentionHash,
} from '@/infrastructure/persistence/evidence-retention-schema'
import type { PlatformDatabase } from './platform-database'
type Row = Record<string, unknown>
const key = (scope: EnterpriseScope) =>
  enterpriseEvidenceScopeKey({ scope: 'organization', ...scope })
const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase()
const time = (a: unknown) => new Date(a as Date | string).getTime()
const integrity = () => new PlatformError('INTEGRITY_VIOLATION')
async function policyOf(
  db: PlatformDatabase,
  row: Row,
  scope: EnterpriseScope,
): Promise<EvidenceRetentionPolicy> {
  const result = evidenceRetentionPolicySchema.safeParse(row.payload)
  if (!result.success) throw integrity()
  const value = result.data
  const cap = (
    await db.execute(
      sql`select payload_hash,blob_id,raw_bytes_hash,byte_length from enterprise_evidence_capture_revisions where scope_key=${key(scope)} and id=${value.captureRevisionId}`,
    )
  ).rows[0]
  if (
    !cap ||
    !same(value.organizationId, scope.organizationId) ||
    value.dataMode !== scope.dataMode ||
    row.scope_key !== key(scope) ||
    !same(row.organization_id, value.organizationId) ||
    row.data_mode !== value.dataMode ||
    !same(row.id, value.id) ||
    !same(row.capture_revision_id, value.captureRevisionId) ||
    !same(row.blob_id, value.blobId) ||
    row.revision_no !== value.revisionNo ||
    (row.parent_revision_id === null
      ? value.parentRevisionId !== null
      : !same(row.parent_revision_id, value.parentRevisionId)) ||
    row.hold !== value.hold ||
    time(row.expires_at) !== Date.parse(value.expiresAt) ||
    time(row.created_at) !== Date.parse(value.createdAt) ||
    !same(row.created_by, value.createdBy) ||
    row.payload_hash !== value.payloadHash ||
    evidenceRetentionHash(value) !== value.payloadHash ||
    canonicalJson(row.payload) !== canonicalJson(value) ||
    cap.payload_hash !== value.captureHash ||
    !same(cap.blob_id, value.blobId) ||
    cap.raw_bytes_hash !== value.rawBytesHash ||
    cap.byte_length !== value.byteLength
  )
    throw integrity()
  if (value.parentRevisionId !== null) {
    const parent = (
      await db.execute(
        sql`select revision_no,created_at from enterprise_evidence_retention_policy_revisions where scope_key=${key(scope)} and capture_revision_id=${value.captureRevisionId} and id=${value.parentRevisionId}`,
      )
    ).rows[0]
    if (
      !parent ||
      parent.revision_no !== value.revisionNo - 1 ||
      time(parent.created_at) > Date.parse(value.createdAt)
    )
      throw integrity()
  }
  return value
}
/** 과거 문서의 원문 부재는 정확한 만료 event·전체 capture/policy manifest를 대사한 경우만 허용합니다. */
export async function readEvidenceRawExpiry(
  db: PlatformDatabase,
  scope: EnterpriseScope,
  blobId: string,
): Promise<EvidenceRawExpiry | null> {
  const row = (
    await db.execute(
      sql`select * from enterprise_evidence_raw_expiry_events where scope_key=${key(scope)} and blob_id=${blobId}`,
    )
  ).rows[0]
  if (!row) return null
  const parsed = evidenceRawExpirySchema.safeParse(row.payload)
  if (!parsed.success) throw integrity()
  const value = parsed.data
  const blob = (
    await db.execute(
      sql`select raw_bytes_hash,byte_length,raw_bytes from enterprise_evidence_raw_blobs where scope_key=${key(scope)} and id=${blobId}`,
    )
  ).rows[0]
  if (
    !blob ||
    blob.raw_bytes !== null ||
    !same(value.organizationId, scope.organizationId) ||
    value.dataMode !== scope.dataMode ||
    !same(value.blobId, blobId) ||
    !same(row.id, value.id) ||
    !same(row.organization_id, value.organizationId) ||
    row.data_mode !== value.dataMode ||
    row.raw_bytes_hash !== value.rawBytesHash ||
    row.byte_length !== value.byteLength ||
    blob.raw_bytes_hash !== value.rawBytesHash ||
    blob.byte_length !== value.byteLength ||
    time(row.occurred_at) !== Date.parse(value.occurredAt) ||
    !same(row.created_by, value.createdBy) ||
    row.payload_hash !== value.payloadHash ||
    evidenceRetentionHash(value) !== value.payloadHash ||
    canonicalJson(row.payload) !== canonicalJson(value)
  )
    throw integrity()
  const caps = (
    await db.execute(
      sql`select c.id,c.payload_hash,h.current_revision_id,h.generation from enterprise_evidence_capture_revisions c left join enterprise_evidence_retention_heads h on h.scope_key=c.scope_key and h.capture_revision_id=c.id where c.scope_key=${key(scope)} and c.blob_id=${blobId} order by c.id`,
    )
  ).rows
  if (caps.length !== value.captures.length) throw integrity()
  for (const [i, cap] of caps.entries()) {
    const ref = value.captures[i]
    if (
      !ref ||
      !same(cap.id, ref.captureRevisionId) ||
      cap.payload_hash !== ref.captureHash ||
      !same(cap.current_revision_id, ref.policyRevisionId)
    )
      throw integrity()
    const p = (
      await db.execute(
        sql`select * from enterprise_evidence_retention_policy_revisions where scope_key=${key(scope)} and id=${ref.policyRevisionId}`,
      )
    ).rows[0]
    if (!p) throw integrity()
    const policy = await policyOf(db, p, scope)
    if (
      policy.revisionNo !== cap.generation ||
      policy.payloadHash !== ref.policyHash ||
      policy.hold ||
      Date.parse(policy.expiresAt) > Date.parse(value.occurredAt) ||
      Date.parse(policy.createdAt) > Date.parse(value.occurredAt)
    )
      throw integrity()
  }
  return value
}
export class DrizzleEvidenceRetentionRepository implements EvidenceRetentionRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private write(scope: EnterpriseScope) {
    if (!this.writable) throw new Error('보존 쓰기는 같은 쓰기 transaction에서만 가능합니다.')
    if (scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
  async captureMetadata(scope: EnterpriseScope, id: string) {
    const row = (
      await this.db.execute(
        sql`select c.blob_id,c.payload_hash,c.raw_bytes_hash,c.byte_length,b.raw_bytes from enterprise_evidence_capture_revisions c join enterprise_evidence_raw_blobs b on b.scope_key=c.scope_key and b.id=c.blob_id where c.scope_key=${key(scope)} and c.id=${id} and c.storage_kind='native'`,
      )
    ).rows[0]
    if (!row) throw new PlatformError('NOT_FOUND')
    return {
      blobId: String(row.blob_id),
      captureHash: String(row.payload_hash),
      rawBytesHash: String(row.raw_bytes_hash),
      byteLength: Number(row.byte_length),
      expired: row.raw_bytes === null,
    }
  }
  async getPolicy(scope: EnterpriseScope, id: string) {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_evidence_retention_policy_revisions where scope_key=${key(scope)} and id=${id}`,
      )
    ).rows[0]
    return row ? policyOf(this.db, row, scope) : null
  }
  async currentPolicy(scope: EnterpriseScope, captureRevisionId: string) {
    const head = (
      await this.db.execute(
        sql`select current_revision_id,generation from enterprise_evidence_retention_heads where scope_key=${key(scope)} and capture_revision_id=${captureRevisionId}`,
      )
    ).rows[0]
    if (!head) return null
    const policy = await this.getPolicy(scope, String(head.current_revision_id))
    if (
      !policy ||
      policy.revisionNo !== head.generation ||
      !same(policy.captureRevisionId, captureRevisionId)
    )
      throw integrity()
    return policy
  }
  async savePolicy(input: EvidenceRetentionPolicy, expectedGeneration: number) {
    this.write(input)
    const value = evidenceRetentionPolicySchema.parse(input)
    if (evidenceRetentionHash(value) !== value.payloadHash) throw integrity()
    const blob = (
      await this.db.execute(
        sql`select raw_bytes from enterprise_evidence_raw_blobs where scope_key=${key(value)} and id=${value.blobId} for update`,
      )
    ).rows[0]
    if (!blob) throw new PlatformError('NOT_FOUND')
    if (blob.raw_bytes === null) throw new PlatformError('VALIDATION_BLOCKED')
    const previous = await this.currentPolicy(value, value.captureRevisionId)
    if (
      (previous?.revisionNo ?? 0) !== expectedGeneration ||
      value.revisionNo !== expectedGeneration + 1 ||
      value.parentRevisionId !== (previous?.id ?? null)
    )
      throw new PlatformError('REVISION_CONFLICT')
    await this.db.execute(
      sql`insert into enterprise_evidence_retention_policy_revisions(scope_key,organization_id,data_mode,id,capture_revision_id,blob_id,revision_no,parent_revision_id,expires_at,hold,payload,payload_hash,created_at,created_by) values(${key(value)},${value.organizationId},${value.dataMode},${value.id},${value.captureRevisionId},${value.blobId},${value.revisionNo},${value.parentRevisionId},${new Date(value.expiresAt)},${value.hold},${JSON.stringify(value)}::jsonb,${value.payloadHash},${new Date(value.createdAt)},${value.createdBy})`,
    )
    if (previous)
      await this.db.execute(
        sql`update enterprise_evidence_retention_heads set current_revision_id=${value.id},generation=${value.revisionNo} where scope_key=${key(value)} and capture_revision_id=${value.captureRevisionId}`,
      )
    else
      await this.db.execute(
        sql`insert into enterprise_evidence_retention_heads(scope_key,organization_id,data_mode,capture_revision_id,current_revision_id,generation) values(${key(value)},${value.organizationId},${value.dataMode},${value.captureRevisionId},${value.id},1)`,
      )
    if (!(await this.getPolicy(value, value.id))) throw integrity()
  }
  getExpiry(scope: EnterpriseScope, blobId: string) {
    return readEvidenceRawExpiry(this.db, scope, blobId)
  }
  async expire(scope: EnterpriseScope, blobId: string, id: string, at: string, actorId: string) {
    this.write(scope)
    const blob = (
      await this.db.execute(
        sql`select raw_bytes,raw_bytes_hash,byte_length from enterprise_evidence_raw_blobs where scope_key=${key(scope)} and id=${blobId} for update`,
      )
    ).rows[0]
    if (!blob) throw new PlatformError('NOT_FOUND')
    if (blob.raw_bytes === null) {
      const prior = await this.getExpiry(scope, blobId)
      if (!prior) throw integrity()
      return prior
    }
    const caps = (
      await this.db.execute(
        sql`select id,payload_hash from enterprise_evidence_capture_revisions where scope_key=${key(scope)} and blob_id=${blobId} order by id`,
      )
    ).rows
    const captures: EvidenceRawExpiry['captures'][number][] = []
    for (const cap of caps) {
      const policy = await this.currentPolicy(scope, String(cap.id))
      if (
        !policy ||
        policy.hold ||
        Date.parse(policy.expiresAt) > Date.parse(at) ||
        Date.parse(policy.createdAt) > Date.parse(at)
      )
        throw new PlatformError('VALIDATION_BLOCKED')
      captures.push({
        captureRevisionId: String(cap.id),
        captureHash: String(cap.payload_hash),
        policyRevisionId: policy.id,
        policyHash: policy.payloadHash,
      })
    }
    const raw: EvidenceRawExpiry = {
      ...scope,
      format: 'ai-cost-dashboard/evidence-raw-expiry',
      version: 1,
      id,
      blobId,
      rawBytesHash: String(blob.raw_bytes_hash),
      byteLength: Number(blob.byte_length),
      occurredAt: at,
      createdBy: actorId,
      captures,
      payloadHash: '0'.repeat(64),
    }
    const value = evidenceRawExpirySchema.parse({ ...raw, payloadHash: evidenceRetentionHash(raw) })
    await this.db.execute(
      sql`insert into enterprise_evidence_raw_expiry_events(scope_key,organization_id,data_mode,id,blob_id,raw_bytes_hash,byte_length,occurred_at,created_by,payload,payload_hash) values(${key(scope)},${scope.organizationId},${scope.dataMode},${id},${blobId},${value.rawBytesHash},${value.byteLength},${new Date(at)},${actorId},${JSON.stringify(value)}::jsonb,${value.payloadHash})`,
    )
    await this.db.execute(
      sql`update enterprise_evidence_raw_blobs set raw_bytes=null where scope_key=${key(scope)} and id=${blobId}`,
    )
    const restored = await this.getExpiry(scope, blobId)
    if (!restored) throw integrity()
    return restored
  }
}
