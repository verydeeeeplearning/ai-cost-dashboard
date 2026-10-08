import 'server-only'
import { sql } from 'drizzle-orm'
import type { BillingCorrectionImpactReader } from '@/application/enterprise/ports/billing-correction-impact-reader'
import type { BillingScopeMappingRepository } from '@/application/enterprise/ports/billing-scope-mapping-repository'
import type { EnterpriseObservationRepository } from '@/application/enterprise/ports/observation-repository'
import type { PlatformDatabase } from './platform-database'
import { PlatformError } from '@/application/platform/platform-errors'
export class DrizzleBillingCorrectionImpactReader implements BillingCorrectionImpactReader {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly mappings: BillingScopeMappingRepository,
    private readonly observations: EnterpriseObservationRepository,
  ) {}
  async affected(
    org: string,
    provider: string,
    account: string,
    previousImportIds: readonly string[],
  ) {
    const results: Awaited<ReturnType<BillingCorrectionImpactReader['affected']>>[number][] = []
    for (const mapping of await this.mappings.affected(org, provider, account, previousImportIds)) {
      const rows = (
        await this.db.execute(
          sql`select id from observation_entities where organization_id=${org} and data_mode=${mapping.dataMode} and service_id=${mapping.serviceId} and record_kind='review_condition' order by id`,
        )
      ).rows
      for (const row of rows) {
        const head = await this.observations.current(mapping, 'review_condition', String(row.id))
        if (!head || head.revision.recordKind !== 'review_condition')
          throw new PlatformError('INTEGRITY_VIOLATION')
        const condition = head.revision
        if (
          condition.condition.kind !== 'evidence_event' ||
          condition.condition.event !== 'corrected'
        )
          continue
        for (const id of previousImportIds) {
          let matches = false
          for (const ref of mapping.admissions) {
            const a = await this.mappings.admission(mapping, ref.id)
            if (a?.importId === id) matches = true
          }
          if (
            matches &&
            !results.some((r) => r.condition.id === condition.id && r.previousImportId === id)
          )
            results.push({ mapping, condition, previousImportId: id })
        }
      }
    }
    return results
  }
}
