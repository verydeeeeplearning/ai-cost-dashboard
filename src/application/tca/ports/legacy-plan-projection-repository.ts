import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { LegacyPlanProjectionRecord } from '@/domain/tca/legacy-plan-projection'
export interface LegacyPlanProjectionRepository {
  getById(scope: EnterpriseScope, id: string): Promise<LegacyPlanProjectionRecord | null>
  requiredAccessReferences(
    record: LegacyPlanProjectionRecord,
  ): Promise<readonly EnterpriseDataReference[]>
  insert(record: LegacyPlanProjectionRecord): Promise<void>
  requireCurrentReporting?(record: LegacyPlanProjectionRecord, actorUserId: string): Promise<void>
  requireCurrentProcessing(record: LegacyPlanProjectionRecord, actorUserId: string): Promise<void>
}
