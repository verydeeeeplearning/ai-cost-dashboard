import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type {
  DecisionAnalysisLaborSelection,
  DecisionAnalysisLaborBasis,
} from '@/domain/enterprise/decision-analysis-labor'
import type { EnterpriseReadPorts } from './enterprise-unit-of-work'
export type {
  DecisionAnalysisLaborSelection,
  DecisionAnalysisLaborBasis,
  DecisionAnalysisLaborSource,
} from '@/domain/enterprise/decision-analysis-labor'

export interface DecisionAnalysisLaborInputs {
  read(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly period: EnterprisePeriod
      readonly selections: readonly DecisionAnalysisLaborSelection[]
      readonly purpose: 'read' | 'process' | 'internal_report'
    },
    tx: EnterpriseReadPorts,
  ): Promise<readonly DecisionAnalysisLaborBasis[]>
}
