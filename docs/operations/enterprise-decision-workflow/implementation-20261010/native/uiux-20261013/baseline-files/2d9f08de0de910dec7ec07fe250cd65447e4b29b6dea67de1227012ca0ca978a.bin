import type {
  EnterpriseScope,
  EnterprisePeriod,
  EnterpriseRecognitionBasis,
} from '@/domain/enterprise/context'
import type { WorkloadEligibilityCheck } from '@/domain/enterprise/workload-requirement'
import type { WorkloadResultBinding } from '@/domain/enterprise/workload-result-binding'
import type { DecisionAlternativeResult } from '@/domain/enterprise/decision-evaluation'
import type { DecisionConstraint } from '@/domain/enterprise/decision-case'
import type {
  SupplyChainCapacityEvaluation,
  SupplyChainScenarioCapacity,
} from '@/domain/enterprise/supply-chain-capacity'
import type { EnterpriseCostValueDto } from './context'
import type { RegisteredWorkloadResultPacket } from '../registered-workload-result'
import type { evaluateSupplyChainObservationCosts } from '@/domain/enterprise/token-supply-chain-cost'

export interface SupplyChainPublicEvidenceValue {
  readonly id: string
  readonly sourceKey: string
  readonly snapshotId: string
  readonly snapshotHash: string
  readonly sourceRecordKey: string
  readonly metric: string
  readonly value: string | null
  readonly low: string | null
  readonly high: string | null
  readonly unit: string
  readonly conditions: Readonly<Record<string, string>>
  readonly attribution: string
  readonly permittedUses: readonly string[]
}
export interface SupplyChainComparisonDto {
  readonly format: 'ai-cost-dashboard/token-supply-chain-comparison'
  readonly version: 1
  readonly engineVersion: 'token-supply-chain/1'
  readonly context: EnterpriseScope & {
    readonly caseId: string
    readonly caseRevisionId: string
    readonly period: EnterprisePeriod
    readonly currency: string
    readonly costBasis: EnterpriseRecognitionBasis
  }
  readonly sourceManifest: {
    readonly caseRevisionId: string
    readonly casePayloadHash: string
    readonly alternatives: readonly { readonly id: string; readonly payloadHash: string }[]
    readonly publicEvidence: readonly SupplyChainPublicEvidenceValue[]
    readonly resultBindings: readonly {
      readonly alternativeRevisionId: string
      readonly binding: WorkloadResultBinding | null
    }[]
    readonly observationSources: readonly {
      readonly alternativeRevisionId: string
      readonly sourceRefs: ReturnType<typeof evaluateSupplyChainObservationCosts>['sourceRefs']
    }[]
    readonly capacity: readonly SupplyChainScenarioCapacity[] | null
  }
  readonly sourceManifestHash: string
  readonly projectionHash: string
  readonly availability: 'ready' | 'partial'
  readonly syntheticDependency: boolean
  readonly selectionRecommended: false
  readonly requiresCurrentAccessCheck: true
  readonly publicEvidence: readonly SupplyChainPublicEvidenceValue[]
  readonly rows: readonly {
    readonly alternativeRevisionId: string
    readonly name: string
    readonly cost: EnterpriseCostValueDto
    readonly costCoverage: 'direct_only' | 'full_tca' | 'unknown'
    readonly providedCosts: ReturnType<typeof evaluateSupplyChainObservationCosts> | null
    readonly quality: RegisteredWorkloadResultPacket['quality'] | null
    readonly resultBinding: WorkloadResultBinding | null
    readonly counts: RegisteredWorkloadResultPacket['counts']
    readonly checks: readonly WorkloadEligibilityCheck[]
    readonly requiredConstraints: readonly (DecisionAlternativeResult['constraintResults'][number] & {
      readonly kind: DecisionConstraint['kind']
    })[]
    readonly eligibility: 'eligible' | 'excluded' | 'pending_validation'
    readonly executionEligible: boolean
    readonly unitCost: {
      readonly amount: string
      readonly currency: string
      readonly unit: 'item' | 'request'
    } | null
    readonly rank: number | null
    readonly missingEvidence: readonly string[]
    readonly capacity: readonly (Pick<
      SupplyChainScenarioCapacity,
      'scenarioId' | 'sourceRef' | 'sourceHash' | 'costs'
    > & {
      readonly evaluation: SupplyChainCapacityEvaluation['alternatives'][number]
    })[]
  }[]
  readonly capacity: readonly SupplyChainScenarioCapacity[] | null
  readonly contractCash: {
    readonly futureCash: {
      readonly keep: EnterpriseCostValueDto
      readonly change: EnterpriseCostValueDto
      readonly incrementalOutflow: EnterpriseCostValueDto
      readonly cashSavings: EnterpriseCostValueDto
    }
    readonly paymentSubsets: Readonly<
      Record<'initial' | 'transition' | 'dual_operation', EnterpriseCostValueDto>
    >
    readonly allocatedPeriodCostChange: EnterpriseCostValueDto | null
    readonly syntheticDependency: boolean
    readonly realizedSavings: false
  } | null
  readonly actions: {
    readonly freezeForReview: true
    readonly selectionRequiresCurrentRecheck: true
  }
}
