import type { EnterprisePeriod, EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseDataReference } from '../access'
import type { DecisionLaborPhase } from '@/domain/enterprise/decision-role-labor'

/** 합성 운영 설정이 명시한 역할 대응입니다. 금액·공수는 이 문서에서 입력받지 않습니다. */
export interface DecisionRolePhaseBinding extends EnterpriseScope {
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly operatingRevisionId: string
  readonly operatingHash: string
  readonly phases: readonly { readonly phase: DecisionLaborPhase; readonly roleId: string }[]
  readonly syntheticDependency: true
  readonly dataReferences: readonly EnterpriseDataReference[]
}
export interface FixedDecisionRolePhaseBinding extends DecisionRolePhaseBinding {
  readonly sourcePin: { readonly id: string; readonly payloadHash: string }
}
