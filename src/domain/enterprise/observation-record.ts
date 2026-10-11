import type { EconomicEvaluationRevision } from './economic-evaluation'
import {
  assertDecisionExecutionObservation,
  type DecisionExecutionObservation,
} from './decision-execution-plan'
import { assertEnterpriseScope, assertEnterpriseUuid } from './context'
import { assertEnterpriseRevision } from './revision'
import { assertValueClaim, type ValueClaimRevision } from './realized-value'
import {
  assertReviewCondition,
  assertReviewSignal,
  type ReviewConditionRevision,
  type ReviewSignalRevision,
} from './review-condition'
import {
  assertServiceCommercialPlan,
  type CustomerSegmentRevision,
  type ServiceCommercialPlanRevision,
} from './service-commercial-plan'
import { assertRevenueDataset, type RevenueDatasetRevision } from './revenue-dataset'
import { InvalidInputError } from '@/domain/errors/domain-error'
export type ObservationRevision =
  | DecisionExecutionObservation
  | EconomicEvaluationRevision
  | (ValueClaimRevision & { readonly recordKind: 'value_claim' })
  | (ReviewConditionRevision & { readonly recordKind: 'review_condition' })
  | (ReviewSignalRevision & { readonly recordKind: 'review_signal' })
  | (CustomerSegmentRevision & { readonly recordKind: 'customer_segment' })
  | (ServiceCommercialPlanRevision & { readonly recordKind: 'commercial_plan' })
  | (RevenueDatasetRevision & { readonly recordKind: 'revenue_dataset' })
export type ObservationKind = ObservationRevision['recordKind']
export type ObservationOf<K extends ObservationKind> = Extract<
  ObservationRevision,
  { recordKind: K }
>
export function assertObservationRevision(value: ObservationRevision): void {
  assertEnterpriseRevision(value)
  assertEnterpriseScope(value)
  assertEnterpriseUuid(value.serviceId)
  switch (value.recordKind) {
    case 'execution_observation':
      assertDecisionExecutionObservation(value)
      break
    case 'economic_evaluation':
      if (
        value.serviceId !== value.document.serviceId ||
        value.organizationId !== value.document.organizationId ||
        value.dataMode !== value.document.dataMode
      )
        throw new InvalidInputError('document', '경제성 결과의 고정 범위가 일치해야 합니다.')
      break
    case 'value_claim':
      assertValueClaim(value)
      break
    case 'review_condition':
      assertEnterpriseUuid(value.targetRevisionId)
      assertReviewCondition(value.condition)
      break
    case 'review_signal':
      assertEnterpriseUuid(value.conditionRevisionId)
      assertEnterpriseUuid(value.targetRevisionId)
      if (value.newEvaluationRunId !== null) assertEnterpriseUuid(value.newEvaluationRunId)
      assertReviewSignal(value)
      break
    case 'customer_segment':
      if (
        !value.name.trim() ||
        value.name.length > 200 ||
        value.description.length > 2000 ||
        /@|\b[0-9]{3}[- ][0-9]{3,4}[- ][0-9]{4}\b/.test(value.name + value.description)
      )
        throw new InvalidInputError(
          'description',
          '개인정보 없는 고객군의 이름과 설명을 사용해야 합니다.',
        )
      break
    case 'commercial_plan':
      assertEnterpriseUuid(value.segmentRevisionId)
      assertEnterpriseUuid(value.definitionRevisionId)
      assertServiceCommercialPlan(value)
      break
    case 'revenue_dataset':
      assertRevenueDataset(value)
  }
}
