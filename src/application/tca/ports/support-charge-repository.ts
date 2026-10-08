import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  SupportChargeCalculation,
  SupportChargePolicyRevision,
} from '@/domain/tca/support-charge-revision'
export interface SupportChargePolicyIdentity extends EnterpriseScope {
  readonly id: string
  readonly currentRevisionId: string | null
  readonly generation: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly createdBy: string
}
export interface SupportChargeRepository {
  getPolicy(scope: EnterpriseScope, entityId: string): Promise<SupportChargePolicyIdentity | null>
  getPolicyRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<SupportChargePolicyRevision | null>
  getCalculation(
    scope: EnterpriseScope,
    calculationId: string,
  ): Promise<SupportChargeCalculation | null>
  findByOutputLine(
    scope: EnterpriseScope,
    lineRevisionId: string,
  ): Promise<SupportChargeCalculation | null>
  insertPolicy(identity: SupportChargePolicyIdentity): Promise<void>
  savePolicyRevision(input: {
    readonly revision: SupportChargePolicyRevision
    readonly expectedRevisionId: string | null
    readonly expectedGeneration: number
  }): Promise<boolean>
  insertCalculation(value: SupportChargeCalculation, outputLine: CostLineRevision): Promise<void>
}
