import { sql } from 'drizzle-orm'
import type { FxRevisionStore, NewFxRevision } from '@/application/platform/ports/fx-revisions'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { PlatformDatabase } from './platform-database'

const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()
const organizationOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? null : scope.organizationId
const uuidList = (ids: readonly string[]) =>
  ids.length === 0
    ? sql`'{}'::uuid[]`
    : sql`array[${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )}]::uuid[]`

/**
 * 참고 fx 개정의 DB 저장소다(2C 6-1). 같은 범위·종류·논리 키·내용 해시의 고유 색인이 중복을 막으므로, 이미 있는 개정은
 * 저장하지 않고 원문 근거도 다시 연결하지 않는다. 저장한 개정은 트리거가 수정과 삭제를 거부한다.
 */
export class DrizzleFxRevisionStore implements FxRevisionStore {
  constructor(private readonly database: PlatformDatabase) {}

  async addVerified(revisions: readonly NewFxRevision[]): Promise<number> {
    let created = 0
    for (const revision of revisions) {
      const scopeKey = scopeKeyOf(revision.scope)
      const organizationId = organizationOf(revision.scope)
      const createdBy = revision.createdBy.kind === 'user' ? revision.createdBy.userId : null
      const createdBySource =
        revision.createdBy.kind === 'system' ? revision.createdBy.source : null
      const inserted = await this.database.execute(sql`insert into reference_revisions
        (id,scope,organization_id,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by,created_by_source,created_at)
        values (${revision.id},${revision.scope.kind},${organizationId},${scopeKey},'fx',${revision.logicalKey},1,
          ${JSON.stringify(revision.payload)}::jsonb,${revision.contentHash},${uuidList(revision.evidenceIds)},
          ${createdBy},${createdBySource},${revision.createdAt})
        on conflict (scope_key,kind,logical_key,content_hash) do nothing
        returning id`)
      if (inserted.rows.length === 0) continue
      created += 1
      for (const evidenceId of revision.evidenceIds)
        await this.database.execute(sql`insert into reference_revision_evidence
          (revision_id,evidence_id,scope_key,organization_id)
          values (${revision.id},${evidenceId},${scopeKey},${organizationId})`)
    }
    return created
  }
}
