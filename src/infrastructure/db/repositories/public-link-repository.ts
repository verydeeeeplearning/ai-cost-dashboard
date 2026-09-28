import { sql } from 'drizzle-orm'
import type {
  PublicLinkRepository,
  StoredPublicLink,
} from '@/application/platform/ports/public-links'
import type { CursorPage } from '@/application/platform/ports/project-repositories'
import type { PlatformDatabase } from './platform-database'
import { decodeTimestampIdCursor, encodePageCursor } from './page-cursor'

interface LinkRow {
  id: string
  organization_id: string
  revision_id: string
  token_hash: string
  created_by: string
  created_at: Date | string
  revoked_by: string | null
  revoked_at: Date | string | null
  cursor_time?: string
}
function linkOf(row: LinkRow): StoredPublicLink {
  return {
    id: row.id,
    organizationId: row.organization_id,
    revisionId: row.revision_id,
    tokenHash: row.token_hash,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at),
    revokedBy: row.revoked_by,
    revokedAt: row.revoked_at === null ? null : new Date(row.revoked_at),
  }
}
export class DrizzlePublicLinkRepository implements PublicLinkRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inTransaction = false,
  ) {}
  async insert(link: StoredPublicLink): Promise<void> {
    await this.database
      .execute(sql`insert into public_links (id,organization_id,revision_id,token_hash,created_by,created_at,revoked_by,revoked_at)
    values(${link.id},${link.organizationId},${link.revisionId},${link.tokenHash},${link.createdBy},${link.createdAt},${link.revokedBy},${link.revokedAt})`)
  }
  async revoke(link: StoredPublicLink): Promise<boolean> {
    const result = await this.database
      .execute(sql`update public_links set revoked_by=${link.revokedBy},revoked_at=${link.revokedAt}
      where organization_id=${link.organizationId} and id=${link.id} and revoked_at is null returning id`)
    return result.rows.length === 1
  }
  async findInOrganizations(
    id: string,
    organizationIds: readonly string[],
    lock = false,
  ): Promise<StoredPublicLink | null> {
    if (!organizationIds.length) return null
    if (lock && !this.inTransaction)
      throw new Error('공개 링크 행 잠금은 트랜잭션 안에서 사용한다.')
    const result = await this.database.execute(
      sql`select * from public_links where id=${id} and organization_id in (${sql.join(
        organizationIds.map((org) => sql`${org}`),
        sql`, `,
      )}) ${lock ? sql`for update` : sql``}`,
    )
    return result.rows[0] ? linkOf(result.rows[0] as unknown as LinkRow) : null
  }
  async findActiveByHash(hash: string): Promise<StoredPublicLink | null> {
    const result = await this.database.execute(
      sql`select * from public_links where token_hash=${hash} and revoked_at is null`,
    )
    return result.rows[0] ? linkOf(result.rows[0] as unknown as LinkRow) : null
  }
  async countActive(organizationId: string, revisionId: string): Promise<number> {
    const result = await this.database.execute(
      sql`select count(*)::int as count from public_links where organization_id=${organizationId} and revision_id=${revisionId} and revoked_at is null`,
    )
    return Number(result.rows[0]?.count ?? 0)
  }
  async listByRevision(
    organizationId: string,
    revisionId: string,
  ): Promise<readonly StoredPublicLink[]> {
    const result = await this.database.execute(
      sql`select * from public_links where organization_id=${organizationId} and revision_id=${revisionId} order by created_at desc,id desc`,
    )
    return (result.rows as unknown as LinkRow[]).map(linkOf)
  }
  async listByOrganization(
    organizationId: string,
    status: 'active' | 'revoked' | 'all',
    limit: number,
    cursor: string | null = null,
  ): Promise<CursorPage<StoredPublicLink>> {
    const [date, id] = cursor ? decodeTimestampIdCursor(cursor) : [null, null]
    const result = await this.database
      .execute(sql`select *,created_at::text as cursor_time from public_links where organization_id=${organizationId}
      ${status === 'all' ? sql`` : status === 'active' ? sql`and revoked_at is null` : sql`and revoked_at is not null`}
      ${date === null ? sql`` : sql`and (created_at,id)<(${date}::timestamptz,${id}::uuid)`}
      order by created_at desc,id desc limit ${limit + 1}`)
    const rows = result.rows as unknown as LinkRow[],
      last = rows[Math.min(limit, rows.length) - 1]
    return {
      items: rows.slice(0, limit).map(linkOf),
      nextCursor:
        rows.length > limit && last ? encodePageCursor([last.cursor_time!, last.id]) : null,
    }
  }
}
