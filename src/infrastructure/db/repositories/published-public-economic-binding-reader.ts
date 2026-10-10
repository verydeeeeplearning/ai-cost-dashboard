import 'server-only'
import { sql } from 'drizzle-orm'
import type { PublishedPublicEconomicBindingReader } from '@/application/enterprise/ports/public-economic-references'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PlatformDatabase } from './platform-database'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'

export class DrizzlePublishedPublicEconomicBindingReader implements PublishedPublicEconomicBindingReader {
  constructor(private readonly database: PlatformDatabase) {}
  async findSourceRevision(sourceSchemaVersion: string): Promise<string | null> {
    const result = await this.database.execute(
      sql`select id from enterprise_evidence_source_revisions where scope_key='public' and organization_id is null and data_mode is null and payload->>'sourceSchemaVersion'=${sourceSchemaVersion} order by id limit 2`,
    )
    if (result.rows.length > 1) throw new PlatformError('INTEGRITY_VIOLATION')
    const id = result.rows[0]?.id
    if (id === undefined) return null
    const source = await new DrizzleEnterpriseEvidenceRepository(this.database).getSourceRevision(
      { scope: 'public' },
      String(id),
    )
    if (!source || source.sourceSchemaVersion !== sourceSchemaVersion)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return source.id
  }
}
