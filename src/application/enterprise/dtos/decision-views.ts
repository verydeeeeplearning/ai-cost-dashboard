import type {
  EnterpriseEvidenceRef,
  EnterprisePeriod,
  EnterpriseQuantityUnit,
  EnterpriseRecognitionBasis,
  EnterpriseScope,
} from '@/domain/enterprise/context'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { DecisionAlternativeResult } from '@/domain/enterprise/decision-evaluation'
import type { EnterpriseRequiredEvidenceView } from '../use-cases/list-required-evidence'

export const DECISION_VIEW_TEMPLATES = {
  adoption: 'investment',
  optimization: 'operating_model',
  provider_change: 'provider',
  resource_change: 'resource',
  contract_renewal: 'contract',
  portfolio_selection: 'portfolio',
  demand_planning: 'demand',
  termination: 'termination',
} as const satisfies Readonly<Record<string, DecisionCaseRevision['decisionType']>>

export interface DecisionComparisonScopeDto {
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly recognitionBasis: EnterpriseRecognitionBasis
  readonly quantityUnit: EnterpriseQuantityUnit | null
  readonly populationId: string | null
  readonly outcomeDefinitionRevisionId: string | null
  readonly requirementRevisionId: string | null
  readonly costBoundaryRevisionId: string | null
}

export interface DecisionMetricProvenance {
  readonly estimated: boolean
  readonly syntheticDependency: boolean
  readonly sourceRefs: readonly EnterpriseEvidenceRef[]
}

interface DecisionMetricBasisDto {
  readonly unit: string | null
  readonly currency: string | null
  readonly recognitionBasis: EnterpriseRecognitionBasis | null
  readonly syntheticDependency: boolean
  readonly sourceRefs: readonly EnterpriseEvidenceRef[]
}

export type DecisionMetricDto =
  | (DecisionMetricBasisDto & {
      readonly state: 'known' | 'estimated'
      readonly value: string
      readonly range?: {
        readonly kind: 'scenario_range' | 'confidence_interval'
        readonly low: string
        readonly high: string
        readonly policyRevisionId: string
      }
    })
  | (DecisionMetricBasisDto & {
      readonly state: 'unknown'
      readonly value: null
      readonly reasonCode: string
      readonly missingFields: readonly string[]
      readonly knownPartial?: string
    })
  | (DecisionMetricBasisDto & {
      readonly state: 'not_applicable'
      readonly value: null
      readonly reasonCode: string
    })
  | {
      readonly state: 'restricted'
      readonly value: null
      readonly reasonCode: 'CURRENT_ACCESS_RESTRICTED'
    }

export interface DecisionAlternativeViewDto {
  readonly alternativeRevisionId: string
  readonly totalCost: DecisionMetricDto
  readonly unitCost: DecisionMetricDto
  readonly comparability: DecisionAlternativeResult['comparability']
  readonly constraintResults: DecisionAlternativeResult['constraintResults']
  readonly completeness: DecisionAlternativeResult['completeness']
  readonly fullTcaRankingAllowed: boolean
  readonly allowedConclusions: readonly ('cost_comparison' | 'full_tca_comparison')[]
}

export const DECISION_GRAPH_KINDS = {
  G01: 'cost_trend',
  G02: 'cost_waterfall',
  G03: 'alternative_cost_range',
  G04: 'quality_and_capacity',
  G05: 'sensitivity',
  G06: 'cash_schedule',
  G07: 'planned_and_observed',
  G08: 'portfolio_budget',
  G09: 'resource_capacity',
  G10: 'commercial_economics',
} as const

export type DecisionGraphDto = {
  [Id in keyof typeof DECISION_GRAPH_KINDS]: {
    readonly id: Id
    readonly kind: (typeof DECISION_GRAPH_KINDS)[Id]
    readonly version: 1
    readonly evaluationId: string | null
    readonly policyRevisionId: string
    readonly series: readonly {
      readonly id: string
      readonly label: string
      readonly alternativeRevisionId: string | null
      readonly points: readonly {
        readonly key: string
        readonly x: string
        readonly metric: DecisionMetricDto
      }[]
    }[]
  }
}[keyof typeof DECISION_GRAPH_KINDS]

export interface DecisionViewDto {
  readonly format: 'ai-cost-dashboard/decision-view'
  readonly version: 1
  readonly viewKind: 'home' | 'workspace' | 'review' | 'follow_up' | 'portfolio' | 'commercial'
  readonly context: EnterpriseScope & {
    readonly serviceId: string | null
    readonly caseId: string | null
    readonly caseRevisionId: string | null
    readonly evaluationId: string | null
  }
  readonly comparisonScope: DecisionComparisonScopeDto
  readonly basis: {
    readonly state: 'draft' | 'live' | 'frozen'
    readonly manifestHash: string | null
    readonly engineVersion: string | null
    readonly policyRevisionIds: readonly string[]
  }
  readonly freshness: {
    readonly generatedAt: string
    readonly sources: readonly {
      readonly sourceId: string
      readonly dataThrough: string | null
      readonly collectedAt: string | null
      readonly state: 'current' | 'delayed' | 'unavailable'
      readonly affectedFields: readonly string[]
    }[]
  }
  readonly availability: 'ready' | 'partial' | 'unavailable' | 'restricted'
  readonly syntheticDependency: boolean
  readonly summary: {
    readonly question: string
    readonly allowedConclusions: readonly string[]
    readonly limitations: readonly string[]
  }
  readonly charts: readonly DecisionGraphDto[]
  readonly evidenceNeeds: readonly EnterpriseRequiredEvidenceView[]
  readonly actions: readonly {
    readonly id: string
    readonly allowed: boolean
    readonly reasonCode: string | null
  }[]
  readonly notices: readonly { readonly code: string; readonly message: string }[]
  readonly requestId: string
}
