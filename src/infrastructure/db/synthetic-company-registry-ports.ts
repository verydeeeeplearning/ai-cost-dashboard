import 'server-only'
import { sql } from 'drizzle-orm'
import type { PlatformDatabase } from './repositories/platform-database'
import type { SyntheticCompanyRegistryTransaction } from '@/application/enterprise/ports/synthetic-company-registry'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
export function createSyntheticCompanyRegistryPorts(
  db: PlatformDatabase,
): SyntheticCompanyRegistryTransaction {
  return {
    async lock(scope, slotId, caseId) {
      assertEnterpriseScope(scope)
      assertEnterpriseUuid(slotId)
      if (caseId !== undefined) {
        assertEnterpriseUuid(caseId)
        await db.execute(
          sql`select id from enterprise_decision_cases where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and id=${caseId}::uuid for update`,
        )
      }
      // 잠금 해시 충돌은 경쟁만 늘리며 다른 scope의 자료 접근을 허용하지 않습니다.
      const identity = `synthetic-company-settings/1:${scope.organizationId}:${scope.dataMode}:${slotId}`
      await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${identity}, 0))`)
    },
  }
}
