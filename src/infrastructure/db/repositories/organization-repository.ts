import { sql } from 'drizzle-orm'
import type { OrganizationRepository } from '@/application/platform/ports/repositories'
import type { Organization } from '@/domain/platform/organizations/organization'
import type { PlatformDatabase } from './platform-database'

interface OrganizationRow {
  id: string
  name: string
  kind: Organization['kind']
  created_by: string
  created_at: Date | string
}

function toOrganization(row: OrganizationRow): Organization {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at),
  }
}

export class DrizzleOrganizationRepository implements OrganizationRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inTransaction = false,
  ) {}

  async insert(organization: Organization): Promise<void> {
    await this.database.execute(sql`
      insert into organizations (id, name, kind, created_by, created_at, updated_at)
      values (${organization.id}, ${organization.name}, ${organization.kind},
              ${organization.createdBy}, ${organization.createdAt}, ${organization.createdAt})
    `)
  }

  async findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<Organization | null> {
    if (organizationIds.length === 0) return null
    const result = await this.database.execute(sql`
      select id, name, kind, created_by, created_at from organizations
       where id = ${id} and id in ${sql`(${sql.join(
         organizationIds.map((value) => sql`${value}`),
         sql`, `,
       )})`}
    `)
    const row = result.rows[0] as OrganizationRow | undefined
    return row === undefined ? null : toOrganization(row)
  }

  async rename(id: string, name: string): Promise<void> {
    await this.database.execute(sql`
      update organizations set name = ${name}, updated_at = now() where id = ${id}
    `)
  }

  async setKind(id: string, kind: Organization['kind']): Promise<void> {
    await this.database.execute(sql`
      update organizations set kind = ${kind}, updated_at = now() where id = ${id}
    `)
  }

  async lockForUpdate(id: string): Promise<Organization | null> {
    if (!this.inTransaction) {
      throw new Error('조직 행 잠금은 트랜잭션 안에서만 사용할 수 있다.')
    }
    const result = await this.database.execute(sql`
      select id, name, kind, created_by, created_at from organizations
       where id = ${id} for update
    `)
    const row = result.rows[0] as OrganizationRow | undefined
    return row === undefined ? null : toOrganization(row)
  }
}
