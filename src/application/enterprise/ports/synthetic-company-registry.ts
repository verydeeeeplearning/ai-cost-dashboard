import type { EnterpriseScope } from '@/domain/enterprise/context'
export const SYNTHETIC_COMPANY_PIPELINE_SLOT = '00000000-0000-4000-8000-000000000024'
export interface SyntheticCompanyRegistryTransaction {
  /** 조직·mode·고정 slot의 동시 prepare를 같은 DB transaction에서 직렬화합니다. */
  lock(scope: EnterpriseScope, slotId: string, caseId?: string): Promise<void>
}
