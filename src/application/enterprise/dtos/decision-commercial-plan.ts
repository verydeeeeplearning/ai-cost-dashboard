import type { ReadDecisionCommercialPlan } from '../use-cases/read-decision-commercial-plan'
export type DecisionCommercialPlanView = Awaited<ReturnType<ReadDecisionCommercialPlan['execute']>>
