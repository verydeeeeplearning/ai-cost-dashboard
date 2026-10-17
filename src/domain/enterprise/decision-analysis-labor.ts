import type { DecisionLaborPhase } from './decision-labor-phase'
import type { EnterprisePeriod } from './context'
import type { LaborCostReference } from './labor-cost-reference'

/** 직무 전체 통계를 역할의 명시 참조로 채택하며 실제 급여나 총부담으로 확정하지 않습니다. */
export interface DecisionAnalysisLaborSelection {
  readonly alternativeRevisionId: string
  readonly reference: {
    readonly revisionId: string
    readonly itemId: string
    readonly normalizedHash: string
  }
  readonly roleId: string
  readonly population: LaborCostReference['population']
  readonly timeBasis: 'worked'
  readonly reason: string
  readonly phases?: readonly DecisionLaborPhase[]
}
export interface DecisionAnalysisLaborSource {
  readonly revisionId: string
  readonly itemId: string
  readonly normalizedHash: string
  readonly sourceRevisionId: string
  readonly publisher: string
  readonly sourceLocation: string
  readonly evidenceDocumentId: string
  readonly documentLocation: string
  readonly rawBytesHash: string
  readonly attribution: string
  readonly licenseEvidenceLocation: string
  readonly licenseEvidenceCapturedAt: string
  readonly licenseEvidenceRawBytesHash: string
  readonly licenseLocation: string
  readonly licenseName: string
  readonly restrictions: readonly string[]
  readonly publishedAt: string
  readonly retrievedAt: string
  readonly observedAt: null
  readonly sourcePeriod: EnterprisePeriod
  readonly effectivePeriod: null
  readonly workerPopulation: string
  readonly hoursDefinition: string
  readonly wagePage: number
  readonly hoursPage: number
  readonly definitionPages: readonly number[]
  readonly limitations: readonly string[]
}
export interface DecisionAnalysisLaborBasis {
  readonly selection: DecisionAnalysisLaborSelection
  readonly reference: LaborCostReference
  readonly sourceRevisionId: string
  readonly source: DecisionAnalysisLaborSource
  readonly pinHash: string
}
