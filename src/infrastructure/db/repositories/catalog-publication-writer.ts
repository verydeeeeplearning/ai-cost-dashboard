import { sql } from 'drizzle-orm'
import type {
  CatalogPublicationWriter,
  NewPublishedRelease,
  PublishedReleaseRecord,
  PublisherRef,
  ReleaseHead,
} from '@/application/platform/ports/catalog-publication-writer'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import type { PriceRevision, ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { PlatformDatabase } from './platform-database'

const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()
const organizationOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? null : scope.organizationId
const scopeOf = (organizationId: string | null): ReferenceScope =>
  organizationId === null ? { kind: 'public' } : { kind: 'organization', organizationId }
const userOf = (publisher: PublisherRef) => (publisher.kind === 'user' ? publisher.userId : null)
const sourceOf = (publisher: PublisherRef) =>
  publisher.kind === 'system' ? publisher.source : null
const uuidList = (ids: readonly string[]) =>
  ids.length === 0
    ? sql`'{}'::uuid[]`
    : sql`array[${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )}]::uuid[]`

interface ReleaseRow {
  release_id: string
  organization_id: string | null
  change_set_revision_id: string | null
  published_at: Date | string
}
const releaseOf = (row: ReleaseRow): PublishedReleaseRecord => ({
  releaseId: row.release_id,
  scope: scopeOf(row.organization_id),
  changeSetRevisionId: row.change_set_revision_id,
  publishedAt: new Date(row.published_at),
})

/**
 * 가격 발행의 DB 저장소다. 저장한 개정·릴리스·항목·철회는 트리거가 수정과 삭제를 거부하고, 포인터는 generation을 1씩
 * 올리는 갱신만 허용한다. 공개 포인터를 옮기면 트리거가 기본 릴리스 표시(is_default)를 함께 옮긴다.
 */
export class DrizzleCatalogPublicationWriter implements CatalogPublicationWriter {
  constructor(private readonly database: PlatformDatabase) {}

  async lockHead(scope: ReferenceScope): Promise<ReleaseHead | null> {
    const result = await this.database.execute(sql`select current_release_id, generation
      from catalog_release_heads where scope_key=${scopeKeyOf(scope)} for update`)
    const row = result.rows[0] as { current_release_id: string; generation: number } | undefined
    return row === undefined
      ? null
      : { currentReleaseId: row.current_release_id, generation: Number(row.generation) }
  }

  findPriceRevision(
    scope: ReferenceScope,
    logicalKey: string,
    contentHash: string,
  ): Promise<string | null> {
    return this.findRevision('price', scope, logicalKey, contentHash)
  }

  findThroughputRevision(
    scope: ReferenceScope,
    logicalKey: string,
    contentHash: string,
  ): Promise<string | null> {
    return this.findRevision('throughput', scope, logicalKey, contentHash)
  }

  insertPriceRevision(
    revision: PriceRevision,
    createdBy: PublisherRef,
    createdAt: Date,
  ): Promise<void> {
    return this.insertRevision('price', revision, createdBy, createdAt)
  }

  insertThroughputRevision(
    revision: ThroughputRevision,
    createdBy: PublisherRef,
    createdAt: Date,
  ): Promise<void> {
    return this.insertRevision('throughput', revision, createdBy, createdAt)
  }

  private async findRevision(
    kind: 'price' | 'throughput',
    scope: ReferenceScope,
    logicalKey: string,
    contentHash: string,
  ): Promise<string | null> {
    const result = await this.database.execute(sql`select id from reference_revisions
      where scope_key=${scopeKeyOf(scope)} and kind=${kind} and logical_key=${logicalKey}
        and content_hash=${contentHash}`)
    return (result.rows[0] as { id: string } | undefined)?.id ?? null
  }

  /** 항목 개정과 원문 근거 연결을 저장한다. 원문(payload)은 개정 ID와 내용 해시를 제외한 값이다. */
  private async insertRevision(
    kind: 'price' | 'throughput',
    revision: PriceRevision | ThroughputRevision,
    createdBy: PublisherRef,
    createdAt: Date,
  ): Promise<void> {
    const { id, contentHash, ...payload } = revision
    const scopeKey = scopeKeyOf(revision.scope)
    const organizationId = organizationOf(revision.scope)
    await this.database.execute(sql`insert into reference_revisions
      (id,scope,organization_id,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by,created_by_source,created_at)
      values (${id},${revision.scope.kind},${organizationId},${scopeKey},${kind},${revision.logicalKey},1,
        ${JSON.stringify(payload)}::jsonb,${contentHash},${uuidList(revision.evidenceIds)},${userOf(createdBy)},${sourceOf(createdBy)},${createdAt})`)
    for (const evidenceId of revision.evidenceIds)
      await this.database.execute(sql`insert into reference_revision_evidence
        (revision_id,evidence_id,scope_key,organization_id)
        values (${id},${evidenceId},${scopeKey},${organizationId})`)
  }

  async insertRelease(release: NewPublishedRelease): Promise<void> {
    const scopeKey = scopeKeyOf(release.scope)
    const organizationId = organizationOf(release.scope)
    const manifest = {
      schemaVersion: 1,
      releaseHash: release.releaseHash,
      catalogHash: release.catalogHash,
      referenceRevisionIds: release.items.map((item) => item.revisionId).sort(),
      basePublicReleaseId: release.basePublicReleaseId,
      contractPolicy: release.contractPolicy,
      source: 'publication',
    }
    await this.database.execute(sql`insert into reference_releases
      (id,scope,organization_id,title,currency,price_as_of,verification,status,is_default,content,content_hash,loaded_at,loaded_by_source)
      values (${release.releaseId},${release.scope.kind},${organizationId},${release.title},${release.currency},
        ${release.priceAsOf},${release.verification},'published',false,
        ${JSON.stringify(release.releaseDocument)}::jsonb,${release.releaseHash},${release.publishedAt},'publication')`)
    await this.database.execute(sql`insert into model_catalogs (release_id,content,content_hash)
      values (${release.releaseId},${JSON.stringify(release.modelCatalogDocument)}::jsonb,${release.catalogHash})`)
    const document = JSON.stringify(manifest)
    await this.database.execute(sql`insert into catalog_release_manifests
      (release_id,scope_key,organization_id,base_public_release_id,contract_policy,source,change_set_revision_id,
       approval_id,manifest,content_hash,published_by,published_by_source,published_at)
      values (${release.releaseId},${scopeKey},${organizationId},${release.basePublicReleaseId},${release.contractPolicy},
        'publication',${release.changeSetRevisionId},${release.approvalId},${document}::jsonb,
        encode(sha256(convert_to(catalog_canonical_json(${document}::jsonb),'UTF8')),'hex'),
        ${userOf(release.publishedBy)},${sourceOf(release.publishedBy)},${release.publishedAt})`)
    for (const item of release.items)
      await this.database
        .execute(sql`insert into catalog_release_items (release_id,revision_id,logical_key,scope_key)
        values (${release.releaseId},${item.revisionId},${item.logicalKey},(select scope_key from reference_revisions where id=${item.revisionId}))`)
  }

  async moveHead(
    scope: ReferenceScope,
    releaseId: string,
    previous: ReleaseHead | null,
    updatedBy: string | null,
    updatedAt: Date,
  ): Promise<void> {
    if (previous === null) {
      await this.database.execute(sql`insert into catalog_release_heads
        (scope_key,organization_id,current_release_id,generation,updated_by,updated_at)
        values (${scopeKeyOf(scope)},${organizationOf(scope)},${releaseId},1,${updatedBy},${updatedAt})`)
      return
    }
    await this.database.execute(sql`update catalog_release_heads
      set current_release_id=${releaseId},generation=${previous.generation + 1},
          updated_by=${updatedBy},updated_at=${updatedAt}
      where scope_key=${scopeKeyOf(scope)} and generation=${previous.generation}`)
  }

  async includeCandidates(candidateIds: readonly string[]): Promise<void> {
    if (candidateIds.length === 0) return
    await this.database.execute(sql`update staged_records set state='included'
      where state='pending' and id in (${sql.join(
        candidateIds.map((id) => sql`${id}`),
        sql`, `,
      )})`)
  }

  async findReleaseByRevision(changeSetRevisionId: string): Promise<PublishedReleaseRecord | null> {
    const result = await this.database.execute(sql`select release_id, organization_id,
        change_set_revision_id, published_at
      from catalog_release_manifests where change_set_revision_id=${changeSetRevisionId}`)
    return result.rows[0] ? releaseOf(result.rows[0] as unknown as ReleaseRow) : null
  }

  async findPublishedRelease(releaseId: string): Promise<PublishedReleaseRecord | null> {
    const result = await this.database.execute(sql`select release_id, organization_id,
        change_set_revision_id, published_at
      from catalog_release_manifests where release_id=${releaseId}`)
    return result.rows[0] ? releaseOf(result.rows[0] as unknown as ReleaseRow) : null
  }

  async isWithdrawn(releaseId: string): Promise<boolean> {
    const result = await this.database.execute(
      sql`select 1 from catalog_release_withdrawals where release_id=${releaseId}`,
    )
    return result.rows.length > 0
  }

  async insertWithdrawal(
    withdrawal: Parameters<CatalogPublicationWriter['insertWithdrawal']>[0],
  ): Promise<void> {
    await this.database.execute(sql`insert into catalog_release_withdrawals
      (id,release_id,scope_key,replacement_release_id,reason,withdrawn_by,withdrawn_at,request_id)
      values (${withdrawal.id},${withdrawal.releaseId},${scopeKeyOf(withdrawal.scope)},
        ${withdrawal.replacementReleaseId},${withdrawal.reason},${withdrawal.withdrawnBy},
        ${withdrawal.withdrawnAt},${withdrawal.requestId})`)
  }

  async releaseOtherItems(
    releaseId: string,
  ): Promise<readonly { readonly revisionId: string; readonly logicalKey: string }[]> {
    const result = await this.database.execute(sql`select i.revision_id, i.logical_key
      from catalog_release_items i join reference_revisions r on r.id=i.revision_id
      where i.release_id=${releaseId} and r.kind not in ('price','throughput')
      order by i.logical_key`)
    return result.rows.map((row) => {
      const { revision_id, logical_key } = row as { revision_id: string; logical_key: string }
      return { revisionId: revision_id, logicalKey: logical_key }
    })
  }
}
