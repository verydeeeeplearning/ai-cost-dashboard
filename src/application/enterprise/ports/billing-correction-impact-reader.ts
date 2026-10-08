import type { BillingMappingRevision } from '@/domain/enterprise/billing-scope-mapping'
import type { ReviewConditionRevision } from '@/domain/enterprise/review-condition'
export interface BillingCorrectionImpactReader {
  affected(
    organizationId: string,
    provider: string,
    account: string,
    previousImportIds: readonly string[],
  ): Promise<
    readonly {
      mapping: BillingMappingRevision
      condition: ReviewConditionRevision
      previousImportId: string
    }[]
  >
}
