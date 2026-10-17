import 'server-only'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  ModelPerformanceHead,
  ModelPerformancePublication,
  ModelPerformancePublicationStore,
} from '@/application/platform/ports/model-performance-publications'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import type { PlatformDatabase } from './platform-database'

const scopeKey = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()
const organizationId = (scope: ReferenceScope) =>
  scope.kind === 'public' ? null : scope.organizationId
const uuidArray = (ids: readonly string[]) =>
  sql`array(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)`

interface PublicationRow {
  id: string
  snapshot_id: string
  organization_id: string | null
  source_id: string
  revision_id: string
  run_id: string
  candidate_ids: string[]
  review: Record<string, unknown>
  validation_hash: string
  reviewed_by: string | null
  published_by: string | null
  published_at: Date | string
  payload: Record<string, unknown>
  content_hash: string
  evidence_ids: string[]
  reason: string | null
  withdrawn_by: string | null
  withdrawn_at: Date | string | null
}

/** 발행·개정·근거 연결은 호출자의 UnitOfWork 안에서 저장하고 CAS로 현재 포인터를 변경한다. */
export class DrizzleModelPerformancePublicationStore implements ModelPerformancePublicationStore {
  constructor(private readonly database: PlatformDatabase) {}

  async locate(snapshotId: string) {
    const result = await this.database.execute(
      sql`select id,organization_id from model_performance_publications where snapshot_id=${snapshotId}`,
    )
    if (result.rows.length > 1) throw new PlatformError('INTEGRITY_VIOLATION')
    const row = result.rows[0] as { id: string; organization_id: string | null } | undefined
    if (row === undefined) return null
    return {
      publicationId: row.id,
      scope:
        row.organization_id === null
          ? { kind: 'public' as const }
          : { kind: 'organization' as const, organizationId: row.organization_id },
    }
  }

  async currentHeads(scope: ReferenceScope) {
    const result = await this.database
      .execute(sql`select h.source_id,s.connector_type,h.current_publication_id,h.generation,p.snapshot_id
      from model_performance_heads h join catalog_sources s on s.id=h.source_id and s.scope_key=h.scope_key
      left join model_performance_publications p on p.id=h.current_publication_id
      where h.scope_key=${scopeKey(scope)}
      order by (select min(first.published_at) from model_performance_publications first where first.scope_key=h.scope_key and first.source_id=h.source_id),h.source_id`)
    return result.rows.map((value) => {
      const row = value as {
        source_id: string
        connector_type: string
        current_publication_id: string | null
        generation: number
        snapshot_id: string | null
      }
      return {
        sourceId: row.source_id,
        connectorType: row.connector_type,
        publicationId: row.current_publication_id,
        generation: Number(row.generation),
        snapshotId: row.snapshot_id,
      }
    })
  }

  async head(
    scope: ReferenceScope,
    sourceId: string,
    forUpdate = false,
  ): Promise<ModelPerformanceHead | null> {
    const result = await this.database
      .execute(sql`select current_publication_id,generation from model_performance_heads
      where scope_key=${scopeKey(scope)} and source_id=${sourceId} ${forUpdate ? sql`for update` : sql``}`)
    const row = result.rows[0] as
      { current_publication_id: string | null; generation: number } | undefined
    return row === undefined
      ? null
      : { publicationId: row.current_publication_id, generation: Number(row.generation) }
  }

  find(scope: ReferenceScope, publicationId: string): Promise<ModelPerformancePublication | null> {
    return this.read(scope, sql`p.id=${publicationId}`)
  }

  findSnapshot(
    scope: ReferenceScope,
    sourceId: string,
    snapshotId: string,
  ): Promise<ModelPerformancePublication | null> {
    return this.read(scope, sql`p.source_id=${sourceId} and p.snapshot_id=${snapshotId}`)
  }

  async findRevision(
    scope: ReferenceScope,
    sourceId: string,
    contentHash: string,
  ): Promise<string | null> {
    const result = await this.database
      .execute(sql`select id from reference_revisions where scope_key=${scopeKey(scope)}
      and kind='model_performance' and logical_key=${'model-performance:' + sourceId} and content_hash=${contentHash}`)
    return (result.rows[0] as { id: string } | undefined)?.id ?? null
  }

  private async read(
    scope: ReferenceScope,
    where: ReturnType<typeof sql>,
  ): Promise<ModelPerformancePublication | null> {
    const result = await this.database
      .execute(sql`select p.*,r.payload,r.content_hash,r.evidence_ids,w.reason,w.withdrawn_by,w.withdrawn_at
      from model_performance_publications p join reference_revisions r on r.id=p.revision_id and r.scope_key=p.scope_key
      left join model_performance_withdrawals w on w.publication_id=p.id
      where p.scope_key=${scopeKey(scope)} and ${where}`)
    const row = result.rows[0] as PublicationRow | undefined
    if (row === undefined) return null
    if ((await new Sha256Hasher().sha256Hex(canonicalJson(row.payload))) !== row.content_hash)
      throw new PlatformError('INTEGRITY_VIOLATION', '고정한 성능 원문 해시가 다르다.')
    return {
      id: row.id,
      snapshotId: row.snapshot_id,
      scope,
      sourceId: row.source_id,
      revisionId: row.revision_id,
      runId: row.run_id,
      candidateIds: row.candidate_ids,
      review: row.review,
      validationHash: row.validation_hash,
      reviewedBy: row.reviewed_by,
      publishedBy: row.published_by,
      publishedAt: new Date(row.published_at),
      payload: row.payload,
      contentHash: row.content_hash,
      evidenceIds: row.evidence_ids,
      withdrawal:
        row.withdrawn_at === null
          ? null
          : {
              reason: row.reason!,
              withdrawnBy: row.withdrawn_by!,
              withdrawnAt: new Date(row.withdrawn_at),
            },
    }
  }

  async insert(value: Omit<ModelPerformancePublication, 'withdrawal'>): Promise<void> {
    const key = scopeKey(value.scope)
    if (value.publishedBy === null && value.review.actorSource !== 'auto_publish_policy')
      throw new PlatformError('FORBIDDEN')
    if ((await new Sha256Hasher().sha256Hex(canonicalJson(value.payload))) !== value.contentHash)
      throw new PlatformError('INTEGRITY_VIOLATION', '성능 발행 원문 해시가 다르다.')
    const existing = await this.database.execute(
      sql`select content_hash,scope_key,kind from reference_revisions where id=${value.revisionId}`,
    )
    const row = existing.rows[0] as
      { content_hash: string; scope_key: string; kind: string } | undefined
    if (
      row !== undefined &&
      (row.content_hash !== value.contentHash ||
        row.scope_key !== key ||
        row.kind !== 'model_performance')
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (row === undefined) {
      await this.database
        .execute(sql`insert into reference_revisions (id,scope,scope_key,organization_id,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by,created_by_source,created_at)
        values (${value.revisionId},${value.scope.kind},${key},${organizationId(value.scope)},'model_performance',${'model-performance:' + value.sourceId},2,${JSON.stringify(value.payload)}::jsonb,${value.contentHash},${uuidArray(value.evidenceIds)},${value.publishedBy},${value.publishedBy === null ? 'auto_publish_policy' : null},${value.publishedAt})`)
      for (const id of value.evidenceIds)
        await this.database
          .execute(sql`insert into reference_revision_evidence (revision_id,evidence_id,scope_key,organization_id)
        values (${value.revisionId},${id},${key},${organizationId(value.scope)})`)
    }
    await this.database
      .execute(sql`insert into model_performance_publications (id,snapshot_id,scope_key,organization_id,source_id,revision_id,run_id,candidate_ids,review,validation_hash,reviewed_by,published_by,published_at)
      values (${value.id},${value.snapshotId},${key},${organizationId(value.scope)},${value.sourceId},${value.revisionId},${value.runId},${uuidArray(value.candidateIds)},${JSON.stringify(value.review)}::jsonb,${value.validationHash},${value.reviewedBy},${value.publishedBy},${value.publishedAt})`)
  }

  async moveHead(
    scope: ReferenceScope,
    sourceId: string,
    publicationId: string | null,
    expected: ModelPerformanceHead | null,
    actorUserId: string | null,
    now: Date,
  ): Promise<void> {
    const result =
      expected === null
        ? await this.database
            .execute(sql`insert into model_performance_heads (scope_key,organization_id,source_id,current_publication_id,generation,updated_by,updated_at)
          values (${scopeKey(scope)},${organizationId(scope)},${sourceId},${publicationId},1,${actorUserId},${now}) on conflict (scope_key,source_id) do nothing returning source_id`)
        : await this.database
            .execute(sql`update model_performance_heads set current_publication_id=${publicationId},generation=generation+1,updated_by=${actorUserId},updated_at=${now}
          where scope_key=${scopeKey(scope)} and source_id=${sourceId} and generation=${expected.generation} and current_publication_id is not distinct from ${expected.publicationId}::uuid returning source_id`)
    if (result.rows.length !== 1)
      throw new PlatformError('REVISION_CONFLICT', '성능 현재 포인터가 변경되었다. 다시 확인한다.')
  }

  async withdraw(
    scope: ReferenceScope,
    publicationId: string,
    sourceId: string,
    reason: string,
    actorUserId: string,
    now: Date,
  ): Promise<void> {
    await this.database
      .execute(sql`insert into model_performance_withdrawals (publication_id,scope_key,organization_id,source_id,reason,withdrawn_by,withdrawn_at)
      values (${publicationId},${scopeKey(scope)},${organizationId(scope)},${sourceId},${reason},${actorUserId},${now})`)
  }
}
