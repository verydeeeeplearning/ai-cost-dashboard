import type { Decimal } from '@/domain/value-objects/decimal'
import type { Money } from '@/domain/value-objects/money'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { Portfolio, PortfolioRevision } from '@/domain/enterprise/portfolio'
import type {
  PortfolioAuthorizationRecord,
  PortfolioDecisionRecord,
} from '@/domain/enterprise/portfolio-authorization'
import type {
  ResourcePoolRevision,
  ResourceUsageRevision,
  summarizeResourceUsage,
} from '@/domain/enterprise/resource-pool'
import type { summarizeBudgetCommitments } from '@/domain/enterprise/budget-commitment-link'
import type { PortfolioBudgetLinkReadRow } from '../ports/portfolio-budget-link-repository'
import type { StoredPortfolioEvaluation } from '../ports/portfolio-repository'
import type { PortfolioEvaluationDocument } from './portfolio-evaluation'
import type { ResourceUsageSource } from '@/domain/enterprise/resource-usage-source'

export interface DecisionPortfolioEvaluationDisplay {
  readonly portfolioName: string
  readonly portfolioRevisionNo: number
  readonly period: PortfolioRevision['period']
  readonly currency: string
  readonly selectedChoiceCount: number
}

export type DecisionPortfolioJson<T> = T extends Money
  ? { readonly amount: string; readonly currency: string }
  : T extends Decimal
    ? string
    : T extends readonly (infer V)[]
      ? readonly DecisionPortfolioJson<V>[]
      : T extends object
        ? { readonly [K in keyof T]: DecisionPortfolioJson<T[K]> }
        : T
export interface DecisionPortfolioEvaluationView {
  readonly id: string
  readonly portfolioRevisionId: string
  readonly createdAt: string
  readonly document: PortfolioEvaluationDocument
  readonly display: DecisionPortfolioEvaluationDisplay
  readonly choices: readonly (PortfolioRevision['choices'][number] & {
    readonly selected: boolean
    readonly display: {
      readonly caseId: string
      readonly caseName: string
      readonly alternativeName: string
    }
  })[]
  readonly g08: {
    readonly period: PortfolioRevision['period']
    readonly currency: string
    readonly costs: PortfolioEvaluationDocument['result']['costs']
    readonly constraints: PortfolioEvaluationDocument['result']['constraints']
    readonly humanMinutesByRole: PortfolioEvaluationDocument['result']['humanMinutesByRole']
  }
  readonly g09: {
    readonly resources: readonly {
      readonly revision: DecisionPortfolioJson<ResourcePoolRevision>
      readonly summary: DecisionPortfolioJson<ReturnType<typeof summarizeResourceUsage>>
    }[]
    readonly usages: readonly DecisionPortfolioJson<ResourceUsageRevision>[]
    readonly usageSources: readonly DecisionPortfolioJson<ResourceUsageSource>[]
    readonly technicalSloValidated: false
  }
}
export interface DecisionPortfolioView extends EnterpriseScope {
  readonly portfolio: {
    readonly identity: Portfolio
    readonly revision: DecisionPortfolioJson<PortfolioRevision>
  }
  readonly evaluations: {
    readonly items: readonly (Pick<
      StoredPortfolioEvaluation,
      'id' | 'portfolioRevisionId' | 'createdAt' | 'document'
    > & { readonly display: DecisionPortfolioEvaluationDisplay })[]
    readonly nextCursor: string | null
  }
  readonly evaluation: DecisionPortfolioEvaluationView | null
  readonly comparison: {
    readonly status: 'comparable' | 'limited'
    readonly reasonCode: string | null
    readonly evaluation: DecisionPortfolioEvaluationView
  } | null
  readonly current: {
    readonly decision: PortfolioDecisionRecord | null
    readonly authorization: DecisionPortfolioJson<PortfolioAuthorizationRecord> | null
    readonly budget: {
      readonly links: readonly DecisionPortfolioJson<PortfolioBudgetLinkReadRow>[]
      readonly summary: DecisionPortfolioJson<ReturnType<typeof summarizeBudgetCommitments>>
    } | null
    readonly matchesSelectedEvaluation: boolean
    readonly matchesAuthorizedEvaluation: boolean
  }
  readonly claimEligibility: {
    readonly optimal: false
    readonly realizedRoi: false
    readonly technicalSloValidated: false
  }
}
