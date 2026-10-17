import 'server-only'
import { sql } from 'drizzle-orm'
import type { PublicSourceProfileReader } from '@/application/enterprise/ports/public-source-profiles'
import { publicSourceProfileBoundary } from '@/application/enterprise/public-source-profile-context'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { PlatformDatabase } from './repositories/platform-database'
export function createPublicSourceProfileReadPorts(
  db: PlatformDatabase,
): PublicSourceProfileReader {
  return {
    async listFixed(input, method) {
      assertEnterpriseScope(input)
      for (const id of [
        input.caseId,
        input.evaluationRunId,
        input.alternativeRevisionId,
        input.serviceId,
      ])
        assertEnterpriseUuid(id)
      const context = publicSourceProfileBoundary(input)
      const rows = await db.execute(
        sql`select id,payload_hash,created_at from enterprise_evidence_revisions where scope_key=${`org:${input.organizationId}:${input.dataMode}`} and organization_id=${input.organizationId}::uuid and data_mode=${input.dataMode} and payload->>'method'=${method} and payload->>'population'=${input.serviceId} and payload->>'measurementBoundary'=${context} order by id limit 101`,
      )
      return {
        limitReached: rows.rows.length > 100,
        candidates: rows.rows.slice(0, 100).map((r) => ({
          id: String(r.id),
          payloadHash: String(r.payload_hash),
          createdAt: new Date(r.created_at as string | Date).toISOString(),
        })),
      }
    },
  }
}
