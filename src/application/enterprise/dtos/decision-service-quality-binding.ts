import type { EnterprisePeriod, EnterpriseScope } from '@/domain/enterprise/context'
export const DECISION_SERVICE_QUALITY_BINDING_POLICY = 'decision-service-quality-binding/1' as const
export interface DecisionServiceQualityBindingRegistration {
  readonly serviceRevisionId: string
  readonly definitionKey: string
  readonly definitionRevisionId: string
  readonly requirementRevisionId: string
  readonly reason: string
}
/** 외부 key를 같은 고정 정의로 해석하는 정책입니다. 본문을 변경하지 않습니다. */
export interface StoredDecisionServiceQualityBinding extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/service-quality-binding'
  readonly version: 1
  readonly id: string
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly definitionKey: string
  readonly definitionRevisionId: string
  readonly definitionHash: string
  readonly requirementRevisionId: string
  readonly requirementHash: string
  readonly policyVersion: typeof DECISION_SERVICE_QUALITY_BINDING_POLICY
  readonly unit: 'item' | 'request'
  readonly populationId: string
  readonly period: EnterprisePeriod
  readonly reason: string
  readonly createdBy: string
  readonly createdAt: string
  readonly payloadHash: string
}
export interface DecisionServiceQualityBindingState extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/service-quality-binding-state'
  readonly version: 1
  readonly id: string
  readonly bindingRevisionId: string
  readonly revisionNo: number
  readonly parentRevisionId: string | null
  readonly state: 'active' | 'withdrawn'
  readonly reason: string
  readonly createdBy: string
  readonly createdAt: string
  readonly payloadHash: string
}
export type DecisionServiceQualityBindingLookup = Pick<
  StoredDecisionServiceQualityBinding,
  'serviceRevisionId' | 'definitionRevisionId' | 'requirementRevisionId' | 'definitionKey'
>
export interface DecisionServiceQualitySourceBasis {
  readonly bindingRevisionId: string
  readonly bindingHash: string
  readonly stateRevisionId: string
  readonly stateHash: string
  readonly state: 'active' | 'withdrawn'
  readonly fingerprint: string
}
