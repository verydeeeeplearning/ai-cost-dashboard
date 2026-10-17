import type { EnterprisePeriod, EnterpriseScope } from './context'
export const DECISION_LABOR_PHASES = [
  'review',
  'accepted_adjustment',
  'fallback',
  'operations',
] as const
export type DecisionLaborPhase = (typeof DECISION_LABOR_PHASES)[number]
export interface DecisionAnalysisRolePhaseBinding extends EnterpriseScope {
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly operatingRevisionId: string
  readonly operatingHash: string
  readonly phases: readonly { readonly phase: DecisionLaborPhase; readonly roleId: string }[]
  readonly syntheticDependency: true
  readonly sourcePin: { readonly id: string; readonly payloadHash: string }
}
