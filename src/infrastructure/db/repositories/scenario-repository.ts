import { sql } from 'drizzle-orm'
import type {
  CursorPage,
  ScenarioRepository,
  StoredScenario,
} from '@/application/platform/ports/project-repositories'
import type { ForkPurpose, ScenarioStatus } from '@/domain/platform/projects/scenario'
import type { PlatformDatabase } from './platform-database'
import { decodeTimestampIdCursor, encodePageCursor } from './page-cursor'

interface ScenarioRow {
  id: string
  organization_id: string
  project_id: string
  name: string
  status: ScenarioStatus
  latest_revision_id: string | null
  latest_revision_number: number
  forked_from_revision_id: string | null
  fork_purpose: StoredScenario['forkPurpose']
  created_by: string
  created_at: Date | string
  updated_at: Date | string
  archived_by: string | null
  archived_at: Date | string | null
}

interface ScenarioPageRow extends ScenarioRow {
  cursor_time: string
}

function toScenario(row: ScenarioRow): StoredScenario {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    name: row.name,
    status: row.status,
    latestRevisionId: row.latest_revision_id,
    latestRevisionNumber: row.latest_revision_number,
    forkedFromRevisionId: row.forked_from_revision_id,
    forkPurpose: row.fork_purpose,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    archivedBy: row.archived_by,
    archivedAt: row.archived_at === null ? null : new Date(row.archived_at),
  }
}

export class DrizzleScenarioRepository implements ScenarioRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inTransaction = false,
  ) {}

  async insert(scenario: StoredScenario): Promise<void> {
    await this.database.execute(sql`
      insert into scenarios
        (id, organization_id, project_id, name, status, latest_revision_id,
         latest_revision_number, forked_from_revision_id, fork_purpose, created_by,
         created_at, updated_at, archived_by, archived_at)
      values (${scenario.id}, ${scenario.organizationId}, ${scenario.projectId}, ${scenario.name},
              ${scenario.status}, ${scenario.latestRevisionId}, ${scenario.latestRevisionNumber},
              ${scenario.forkedFromRevisionId}, ${scenario.forkPurpose}, ${scenario.createdBy},
              ${scenario.createdAt}, ${scenario.updatedAt}, ${scenario.archivedBy}, ${scenario.archivedAt})
    `)
  }

  async setLatestRevision(
    organizationId: string,
    scenarioId: string,
    expectedRevisionId: string | null,
    latestRevisionId: string,
    latestRevisionNumber: number,
    updatedAt?: Date,
  ): Promise<boolean> {
    if (!this.inTransaction) throw new Error('최신 개정 갱신은 트랜잭션 안에서만 사용할 수 있다.')
    const result = await this.database.execute(sql`
      update scenarios set latest_revision_id = ${latestRevisionId},
                           latest_revision_number = ${latestRevisionNumber}, updated_at = ${updatedAt === undefined ? sql`now()` : sql`${updatedAt}`}
       where organization_id = ${organizationId} and id = ${scenarioId} and status = 'active'
         and latest_revision_id is not distinct from ${expectedRevisionId}
       returning id
    `)
    return result.rows.length > 0
  }

  async update(scenario: StoredScenario): Promise<void> {
    await this.database.execute(sql`
      update scenarios set name = ${scenario.name}, status = ${scenario.status}, updated_at = ${scenario.updatedAt},
        archived_by = ${scenario.archivedBy}, archived_at = ${scenario.archivedAt}
       where organization_id = ${scenario.organizationId} and id = ${scenario.id}
    `)
  }

  async findActiveByName(
    organizationId: string,
    projectId: string,
    name: string,
  ): Promise<StoredScenario | null> {
    const result = await this.database.execute(
      sql`select * from scenarios where organization_id = ${organizationId} and project_id = ${projectId} and name = ${name} and status = 'active'`,
    )
    const row = result.rows[0] as ScenarioRow | undefined
    return row === undefined ? null : toScenario(row)
  }

  async findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<StoredScenario | null> {
    if (organizationIds.length === 0) return null
    const result = await this.database.execute(sql`
      select * from scenarios where id = ${id}
        and organization_id in ${sql`(${sql.join(
          organizationIds.map((value) => sql`${value}`),
          sql`, `,
        )})`}
    `)
    const row = result.rows[0] as ScenarioRow | undefined
    return row === undefined ? null : toScenario(row)
  }

  async listByProject(
    organizationId: string,
    projectId: string,
    status: ScenarioStatus | 'all',
    limit: number,
    cursor: string | null = null,
    purpose?: ForkPurpose,
  ): Promise<CursorPage<StoredScenario>> {
    const [date, id] = cursor === null ? [null, null] : decodeTimestampIdCursor(cursor)
    const result = await this.database.execute(sql`
      select *, updated_at::text as cursor_time from scenarios
       where organization_id = ${organizationId} and project_id = ${projectId}
         ${status === 'all' ? sql`` : sql`and status = ${status}`}
         ${purpose === undefined ? sql`` : sql`and fork_purpose = ${purpose}`}
         ${date === null ? sql`` : sql`and (updated_at, id) < (${date}::timestamptz, ${id}::uuid)`}
       order by updated_at desc, id desc limit ${limit + 1}
    `)
    const rows = result.rows as unknown as ScenarioPageRow[]
    const items = rows.slice(0, limit).map(toScenario)
    const last = rows[Math.min(limit, rows.length) - 1]
    return {
      items,
      nextCursor:
        rows.length > limit && last !== undefined
          ? encodePageCursor([last.cursor_time, last.id])
          : null,
    }
  }

  async lockForUpdate(organizationId: string, id: string): Promise<StoredScenario | null> {
    if (!this.inTransaction) throw new Error('시나리오 행 잠금은 트랜잭션 안에서만 사용할 수 있다.')
    const result = await this.database.execute(sql`
      select * from scenarios where organization_id = ${organizationId} and id = ${id} for update
    `)
    const row = result.rows[0] as ScenarioRow | undefined
    return row === undefined ? null : toScenario(row)
  }

  async countByProject(
    organizationId: string,
    projectId: string,
    status?: ScenarioStatus,
  ): Promise<number> {
    const result = await this.database.execute(sql`
      select count(*)::integer as count from scenarios
       where organization_id = ${organizationId} and project_id = ${projectId}
         ${status === undefined ? sql`` : sql`and status = ${status}`}
    `)
    return (result.rows[0] as { count: number }).count
  }
}
