import { sql } from 'drizzle-orm'
import type {
  OrganizationUsageRepository,
  StoredOrganizationUsage,
} from '@/application/platform/ports/repositories'
import type { PlatformDatabase } from './platform-database'

interface UsageRow {
  organization_id: string
  revision_count: number
  stored_bytes: string | number | bigint
  updated_at: Date | string
}

function toUsage(row: UsageRow): StoredOrganizationUsage {
  return {
    organizationId: row.organization_id,
    revisionCount: row.revision_count,
    storedBytes: Number(row.stored_bytes),
    updatedAt: new Date(row.updated_at),
  }
}

export class DrizzleOrganizationUsageRepository implements OrganizationUsageRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inTransaction = false,
  ) {}

  async insert(organizationId: string, now: Date): Promise<void> {
    await this.database.execute(sql`
      insert into organization_usage (organization_id, revision_count, stored_bytes, updated_at)
      values (${organizationId}, 0, 0, ${now})
    `)
  }

  async find(organizationId: string): Promise<StoredOrganizationUsage | null> {
    const result = await this.database.execute(sql`
      select organization_id, revision_count, stored_bytes, updated_at
        from organization_usage where organization_id = ${organizationId}
    `)
    const row = result.rows[0] as UsageRow | undefined
    return row === undefined ? null : toUsage(row)
  }

  async lockForUpdate(organizationId: string): Promise<StoredOrganizationUsage | null> {
    if (!this.inTransaction) throw new Error('사용량 행 잠금은 트랜잭션 안에서만 사용할 수 있다.')
    const result = await this.database.execute(sql`
      select organization_id, revision_count, stored_bytes, updated_at
        from organization_usage where organization_id = ${organizationId} for update
    `)
    const row = result.rows[0] as UsageRow | undefined
    return row === undefined ? null : toUsage(row)
  }

  async add(organizationId: string, revisions: number, bytes: number): Promise<void> {
    await this.database.execute(sql`
      update organization_usage
         set revision_count = revision_count + ${revisions},
             stored_bytes = stored_bytes + ${bytes}, updated_at = now()
       where organization_id = ${organizationId}
    `)
  }
}
