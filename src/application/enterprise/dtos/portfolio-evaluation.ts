import type {
  PortfolioEvaluationResult,
  EvaluatePortfolioDomainInput,
} from '@/domain/enterprise/portfolio-evaluation'
import type { EnterpriseRecognitionBasis } from '@/domain/enterprise/context'
import type { EnterpriseCostValueDto } from './context'
import type { DecisionEvaluationDocument } from './decision-evaluation'

export type PortfolioEvaluationDto = Omit<
  PortfolioEvaluationResult,
  'costs' | 'humanMinutesByRole'
> & {
  readonly costs: Readonly<Record<EnterpriseRecognitionBasis, EnterpriseCostValueDto>>
  readonly humanMinutesByRole: Readonly<Record<string, string | null>>
}
export interface PortfolioEvaluationDocument {
  readonly format: 'ai-cost-dashboard/portfolio-evaluation'
  readonly version: 1
  readonly engineVersion: 'enterprise-portfolio-1.0.0'
  readonly inputManifestHash: string
  readonly resultHash: string
  readonly fingerprint: string
  readonly result: PortfolioEvaluationDto
}
export interface EvaluatePortfolioInput extends EvaluatePortfolioDomainInput {
  readonly decisionDocuments: readonly {
    readonly evaluationRunId: string
    readonly document: DecisionEvaluationDocument
  }[]
}
