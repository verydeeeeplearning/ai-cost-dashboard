import type {
  DecisionLaborPhase,
  DecisionAnalysisRolePhaseBinding,
} from '@/domain/enterprise/decision-labor-phase'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { FixDecisionAnalysisModelInput } from '@/domain/enterprise/decision-analysis-model'
import type { DecisionAnalysisLaborSelection } from '@/domain/enterprise/decision-analysis-labor'

export interface DecisionLaborOptions {
  readonly format: 'ai-cost-dashboard/decision-labor-options'
  readonly context: EnterpriseScope & {
    readonly caseId: string
    readonly caseRevisionId: string
    readonly evaluationRunId: string
  }
  readonly selection: FixDecisionAnalysisModelInput | null
  readonly fixedModel: { readonly id: string; readonly sourceManifestHash: string } | null
  readonly rolePhasePreparation?: readonly {
    readonly serviceId: string
    readonly operatingRevisionId: string
    readonly operatingHash: string
    readonly period: import('@/domain/enterprise/context').EnterprisePeriod
  }[]
  readonly reasonCodes: readonly string[]
  readonly alternatives: readonly {
    readonly alternativeRevisionId: string
    readonly name: string
    readonly isBaseline: boolean
    readonly roleId: string | null
    readonly roles?: readonly {
      readonly roleId: string
      readonly phases: readonly DecisionLaborPhase[]
    }[]
    readonly rolePhaseBinding?: DecisionAnalysisRolePhaseBinding
    readonly roleBindingReason?: string
  }[]
  readonly references: readonly {
    readonly reference: DecisionAnalysisLaborSelection['reference']
    readonly population: DecisionAnalysisLaborSelection['population']
    readonly workerPopulation: string | null
    readonly publisher: string
    readonly attribution: string | null
    readonly sourceLocation: string
    readonly periodLabel: string
    readonly monthlyWage: string
    readonly monthlyHours: string
    readonly employerBurden: 'excluded'
    readonly payComponents: readonly string[]
  }[]
}
