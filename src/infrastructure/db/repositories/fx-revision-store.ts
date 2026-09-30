import { sql } from 'drizzle-orm'
import type {
  FxRevisionQuery,
  FxRevisionRecord,
  FxRevisionRepository,
  NewFxRevision,
} from '@/application/platform/ports/fx-revisions'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { PlatformDatabase } from './platform-database'

const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()
const organizationOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? null : scope.organizationId
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface FxRow {
  readonly id: string
  readonly organization_id: string | null
  readonly payload: Readonly<Record<string, unknown>>
  readonly created_at: Date | string
}

function recordOf(row: FxRow): FxRevisionRecord {
  const text = (key: string) =>
    typeof row.payload[key] === 'string' ? (row.payload[key] as string) : ''
  return {
    revisionId: row.id,
    scope:
      row.organization_id === null
        ? { kind: 'public' }
        : { kind: 'organization', organizationId: row.organization_id },
    from: text('from'),
    to: text('to'),
    rate: text('rate'),
    asOf: text('asOf'),
    provider: text('provider'),
    createdAt: new Date(row.created_at),
  }
}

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
export class DrizzleFxRevisionStore implements FxRevisionRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async list(query: FxRevisionQuery): Promise<readonly FxRevisionRecord[]> {
    const scopes =
      query.organizationId === null
        ? sql`scope_key='public'`
        : sql`scope_key in ('public', ${scopeKeyOf({ kind: 'organization', organizationId: query.organizationId })})`
    const result = await this.database.execute(sql`select id, organization_id, payload, created_at
        from reference_revisions
       where kind='fx' and logical_key=${`fx:${query.from}:${query.to}`} and ${scopes}
         ${query.asOfUntil === undefined ? sql`` : sql`and payload->>'asOf' <= ${query.asOfUntil}`}
       order by payload->>'asOf' desc, created_at desc, id desc
       limit ${query.limit}`)
    return (result.rows as unknown as FxRow[]).map(recordOf)
  }

  async find(revisionId: string): Promise<FxRevisionRecord | null> {
    if (!UUID.test(revisionId)) return null
    const result = await this.database.execute(sql`select id, organization_id, payload, created_at
        from reference_revisions where id=${revisionId} and kind='fx'`)
    const row = result.rows[0] as FxRow | undefined
    return row === undefined ? null : recordOf(row)
  }

  async findByContent(
    scope: ReferenceScope,
    logicalKey: string,
    contentHash: string,
  ): Promise<FxRevisionRecord | null> {
    const result = await this.database.execute(sql`select id, organization_id, payload, created_at
        from reference_revisions
       where scope_key=${scopeKeyOf(scope)} and kind='fx' and logical_key=${logicalKey}
         and content_hash=${contentHash}`)
    const row = result.rows[0] as FxRow | undefined
    return row === undefined ? null : recordOf(row)
  }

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
