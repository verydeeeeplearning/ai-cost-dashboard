import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { BusinessService } from '@/domain/enterprise/business-service'
import type {
  CapitalPlanRevision,
  ContractConsumptionRevision,
} from '@/domain/enterprise/investment-plan-revisions'
/** 소비 원장과 자본 계획은 계약 체결·실제 지급과 독립된 불변 개정이다. */
export interface InvestmentPlanRepository {
  insertCapitalPlan(identity: BusinessService): Promise<void>
  insertConsumption(identity: BusinessService, contractRevisionId: string): Promise<void>
  getCapitalPlan(scope: EnterpriseScope, id: string): Promise<BusinessService | null>
  getConsumption(scope: EnterpriseScope, id: string): Promise<BusinessService | null>
  getCapitalRevision(scope: EnterpriseScope, id: string): Promise<CapitalPlanRevision | null>
  /** 새 계산은 고정 원문과 현재 처리·내부 보고 권리를 함께 확인합니다. */
  getCapitalRevisionForProcessing(
    scope: EnterpriseScope,
    id: string,
  ): Promise<CapitalPlanRevision | null>
  getConsumptionRevision(
    scope: EnterpriseScope,
    id: string,
  ): Promise<ContractConsumptionRevision | null>
  saveCapitalRevision(
    scope: EnterpriseScope,
    input: {
      revision: CapitalPlanRevision
      expectedRevisionId: string | null
      expectedGeneration: number
    },
  ): Promise<boolean>
  saveConsumptionRevision(
    scope: EnterpriseScope,
    input: {
      revision: ContractConsumptionRevision
      expectedRevisionId: string | null
      expectedGeneration: number
    },
  ): Promise<boolean>
}
