import { sql } from 'drizzle-orm'
import type {
  CursorPage,
  RevisionRepository,
  StoredRevision,
} from '@/application/platform/ports/project-repositories'
import type { PlatformDatabase } from './platform-database'
import { decodeRevisionNumberCursor, encodePageCursor } from './page-cursor'

interface RevisionRow {
  id: string
  organization_id: string
  scenario_id: string
  number: number
  parent_revision_id: string | null
  input: unknown
  input_schema_version: number
  input_hash: string
  input_size_bytes: number
  reference_release_id: string
  note: string
  assumptions: unknown
  source: StoredRevision['source']
  created_by: string
  created_at: Date | string
  request_id: string
}

function toRevision(row: RevisionRow): StoredRevision {
  return {
    id: row.id,
    organizationId: row.organization_id,
    scenarioId: row.scenario_id,
    number: row.number,
    parentRevisionId: row.parent_revision_id,
    input: row.input,
    inputSchemaVersion: row.input_schema_version,
    inputHash: row.input_hash,
    inputSizeBytes: row.input_size_bytes,
    referenceReleaseId: row.reference_release_id,
    note: row.note,
    assumptions: row.assumptions,
    source: row.source,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at),
    requestId: row.request_id,
  }
}

export class DrizzleRevisionRepository implements RevisionRepository {
  async findInProjectByInputHash(organizationId: string, projectId: string, inputHash: string) {
    const result = await this.database
      .execute(sql`select r.scenario_id,r.id from scenario_revisions r join scenarios s on s.id=r.scenario_id and s.organization_id=r.organization_id
      where r.organization_id=${organizationId} and s.project_id=${projectId} and r.input_hash=${inputHash} order by r.created_at desc,r.id desc limit 1`)
    const row = result.rows[0]
    return row ? { scenarioId: String(row.scenario_id), revisionId: String(row.id) } : null
  }
  constructor(private readonly database: PlatformDatabase) {}

  async insert(revision: StoredRevision): Promise<void> {
    await this.database.execute(sql`
      insert into scenario_revisions
        (id, organization_id, scenario_id, number, parent_revision_id, input,
         input_schema_version, input_hash, input_size_bytes, reference_release_id,
         note, assumptions, source, created_by, created_at, request_id)
      values (${revision.id}, ${revision.organizationId}, ${revision.scenarioId}, ${revision.number},
              ${revision.parentRevisionId}, ${JSON.stringify(revision.input)}::jsonb,
              ${revision.inputSchemaVersion}, ${revision.inputHash}, ${revision.inputSizeBytes},
              ${revision.referenceReleaseId}, ${revision.note}, ${JSON.stringify(revision.assumptions)}::jsonb,
              ${revision.source}, ${revision.createdBy}, ${revision.createdAt}, ${revision.requestId})
    `)
  }

  async findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<StoredRevision | null> {
    if (organizationIds.length === 0) return null
    const result = await this.database.execute(sql`
      select * from scenario_revisions where id = ${id}
        and organization_id in ${sql`(${sql.join(
          organizationIds.map((value) => sql`${value}`),
          sql`, `,
        )})`}
    `)
    const row = result.rows[0] as RevisionRow | undefined
    return row === undefined ? null : toRevision(row)
  }

  async listByScenario(
    organizationId: string,
    scenarioId: string,
    limit: number,
    cursor: string | null = null,
  ): Promise<CursorPage<StoredRevision>> {
    const number = cursor === null ? null : decodeRevisionNumberCursor(cursor)
    const result = await this.database.execute(sql`
      select * from scenario_revisions
       where organization_id = ${organizationId} and scenario_id = ${scenarioId}
         ${number === null ? sql`` : sql`and number < ${number}`}
       order by number desc limit ${limit + 1}
    `)
    const rows = result.rows as unknown as RevisionRow[]
    const items = rows.slice(0, limit).map(toRevision)
    const last = items.at(-1)
    return {
      items,
      nextCursor:
        rows.length > limit && last !== undefined ? encodePageCursor([last.number]) : null,
    }
  }

  async countCreatedBySince(userId: string, since: Date): Promise<number> {
    const result = await this.database.execute(sql`
      select count(*)::integer as count from scenario_revisions
       where created_by = ${userId} and created_at >= ${since}
    `)
    return (result.rows[0] as { count: number }).count
  }

  async countByScenario(organizationId: string, scenarioId: string): Promise<number> {
    const result = await this.database.execute(
      sql`select count(*)::integer as count from scenario_revisions where organization_id = ${organizationId} and scenario_id = ${scenarioId}`,
    )
    return (result.rows[0] as { count: number }).count
  }
}
