import { sql } from 'drizzle-orm'
import type {
  CursorPage,
  ProjectRepository,
  StoredProject,
} from '@/application/platform/ports/project-repositories'
import type { ProjectStatus } from '@/domain/platform/projects/project'
import type { PlatformDatabase } from './platform-database'
import { decodeTimestampIdCursor, encodePageCursor } from './page-cursor'

interface ProjectRow {
  id: string
  organization_id: string
  name: string
  purpose: string
  client: string
  default_currency: StoredProject['defaultCurrency']
  status: ProjectStatus
  created_by: string
  created_at: Date | string
  updated_at: Date | string
  archived_by: string | null
  archived_at: Date | string | null
}

interface ProjectPageRow extends ProjectRow {
  cursor_time: string
}

function toProject(row: ProjectRow): StoredProject {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    purpose: row.purpose,
    client: row.client,
    defaultCurrency: row.default_currency,
    status: row.status,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    archivedBy: row.archived_by,
    archivedAt: row.archived_at === null ? null : new Date(row.archived_at),
  }
}

export class DrizzleProjectRepository implements ProjectRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inTransaction = false,
  ) {}

  async insert(project: StoredProject): Promise<void> {
    await this.database.execute(sql`
      insert into projects
        (id, organization_id, name, purpose, client, default_currency, status, created_by,
         created_at, updated_at, archived_by, archived_at)
      values (${project.id}, ${project.organizationId}, ${project.name}, ${project.purpose},
              ${project.client}, ${project.defaultCurrency}, ${project.status}, ${project.createdBy},
              ${project.createdAt}, ${project.updatedAt}, ${project.archivedBy}, ${project.archivedAt})
    `)
  }

  async findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<StoredProject | null> {
    if (organizationIds.length === 0) return null
    const result = await this.database.execute(sql`
      select * from projects where id = ${id}
        and organization_id in ${sql`(${sql.join(
          organizationIds.map((value) => sql`${value}`),
          sql`, `,
        )})`}
    `)
    const row = result.rows[0] as ProjectRow | undefined
    return row === undefined ? null : toProject(row)
  }

  async update(project: StoredProject): Promise<void> {
    await this.database.execute(sql`
      update projects set name = ${project.name}, purpose = ${project.purpose}, client = ${project.client},
        default_currency = ${project.defaultCurrency}, status = ${project.status}, updated_at = ${project.updatedAt},
        archived_by = ${project.archivedBy}, archived_at = ${project.archivedAt}
       where id = ${project.id} and organization_id = ${project.organizationId}
    `)
  }

  async listByOrganization(
    organizationId: string,
    status: ProjectStatus | 'all',
    limit: number,
    cursor: string | null = null,
  ): Promise<CursorPage<StoredProject>> {
    return this.listInOrganizations([organizationId], status, limit, cursor)
  }

  async listInOrganizations(
    organizationIds: readonly string[],
    status: ProjectStatus | 'all',
    limit: number,
    cursor: string | null = null,
  ): Promise<CursorPage<StoredProject>> {
    if (organizationIds.length === 0) return { items: [], nextCursor: null }
    const [date, id] = cursor === null ? [null, null] : decodeTimestampIdCursor(cursor)
    const result = await this.database.execute(sql`
      select *, updated_at::text as cursor_time from projects
       where organization_id in (${sql.join(
         organizationIds.map((value) => sql`${value}`),
         sql`, `,
       )})
         ${status === 'all' ? sql`` : sql`and status = ${status}`}
         ${date === null ? sql`` : sql`and (updated_at, id) < (${date}::timestamptz, ${id}::uuid)`}
       order by updated_at desc, id desc limit ${limit + 1}
    `)
    const rows = result.rows as unknown as ProjectPageRow[]
    const items = rows.slice(0, limit).map(toProject)
    const last = rows[Math.min(limit, rows.length) - 1]
    return {
      items,
      nextCursor:
        rows.length > limit && last !== undefined
          ? encodePageCursor([last.cursor_time, last.id])
          : null,
    }
  }

  async lockForUpdate(organizationId: string, id: string): Promise<StoredProject | null> {
    if (!this.inTransaction) throw new Error('프로젝트 행 잠금은 트랜잭션 안에서만 사용할 수 있다.')
    const result = await this.database.execute(sql`
      select * from projects where organization_id = ${organizationId} and id = ${id} for update
    `)
    const row = result.rows[0] as ProjectRow | undefined
    return row === undefined ? null : toProject(row)
  }

  async countByOrganization(organizationId: string): Promise<number> {
    const result = await this.database.execute(sql`
      select count(*)::integer as count from projects where organization_id = ${organizationId}
    `)
    return (result.rows[0] as { count: number }).count
  }
}
