import 'server-only'
import { sql } from 'drizzle-orm'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertOrganizationalUnitReference,
  type OrganizationalUnitReference,
} from '@/domain/enterprise/organizational-unit-reference'
import type { OrganizationalUnitReferenceRepository } from '@/application/enterprise/ports/organizational-unit-references'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PlatformDatabase } from './platform-database'

export class DrizzleOrganizationalUnitReferenceRepository implements OrganizationalUnitReferenceRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}

  async getById(scope: EnterpriseScope, id: string): Promise<OrganizationalUnitReference | null> {
    const result = await this.database
      .execute(sql`select * from enterprise_organizational_unit_references
      where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`)
    const row = result.rows[0]
    if (!row) return null
    const value: OrganizationalUnitReference = {
      id: String(row.id),
      organizationId: String(row.organization_id),
      dataMode: row.data_mode as EnterpriseScope['dataMode'],
      key: String(row.reference_key),
      name: String(row.name),
      referenceVersion: String(row.reference_version),
      createdBy: String(row.created_by),
      createdAt: new Date(row.created_at as Date | string).toISOString(),
    }
    try {
      assertOrganizationalUnitReference(value)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return value
  }

  async insert(value: OrganizationalUnitReference): Promise<boolean> {
    if (!this.writable) throw new Error('부서 참조는 쓰기 트랜잭션에서 등록해야 합니다.')
    assertOrganizationalUnitReference(value)
    const result = await this.database
      .execute(sql`insert into enterprise_organizational_unit_references
      (id,organization_id,data_mode,reference_key,name,reference_version,created_by,created_at)
      values (${value.id},${value.organizationId},${value.dataMode},${value.key},${value.name},
        ${value.referenceVersion},${value.createdBy},${new Date(value.createdAt)})
      on conflict do nothing returning id`)
    return result.rows.length === 1
  }
}
