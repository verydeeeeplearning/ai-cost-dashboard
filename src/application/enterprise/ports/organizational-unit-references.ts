import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { OrganizationalUnitReference } from '@/domain/enterprise/organizational-unit-reference'

export interface OrganizationalUnitReferenceRepository {
  getById(scope: EnterpriseScope, id: string): Promise<OrganizationalUnitReference | null>
  insert(value: OrganizationalUnitReference): Promise<boolean>
}
