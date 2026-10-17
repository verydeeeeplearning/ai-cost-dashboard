import type { DecisionCaseRevision } from './decision-case'
import type { AlternativeRevision, AlternativeComponent } from './alternative'
import type { WorkloadEligibilityCheck } from './workload-requirement'
import type { RegisteredWorkloadResultPacket } from './workload-result-binding'
import type { SupplyChainScenarioCapacity } from './supply-chain-capacity'
import type { evaluateSupplyChainObservationCosts } from './token-supply-chain-cost'

export type SupplyChainWireCost =
  | {
      readonly status: 'calculated'
      readonly value: { readonly amount: string; readonly currency: string }
    }
  | { readonly status: 'not_applicable'; readonly reasonCode: string }
  | {
      readonly status: 'unknown'
      readonly reasonCode: string
      readonly missingFields: readonly string[]
      readonly knownPartial?: { readonly amount: string; readonly currency: string }
    }
type WireComponent = Omit<AlternativeComponent, 'costLines'> & {
  readonly costLines: readonly (Omit<AlternativeComponent['costLines'][number], 'cost'> & {
    readonly cost: SupplyChainWireCost
  })[]
}
export type SupplyChainWireAlternative = Omit<AlternativeRevision, 'components'> & {
  readonly components: readonly WireComponent[]
}
export interface SupplyChainDraftPublicEvidence {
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
export interface SupplyChainDraftCanonicalInput {
  readonly contractVersion: 'token-supply-chain/1'
  readonly caseRevision: DecisionCaseRevision
  readonly alternatives: readonly SupplyChainWireAlternative[]
  readonly evidence: readonly {
    readonly alternativeRevisionId: string
    readonly checks: readonly WorkloadEligibilityCheck[]
  }[]
  readonly publicEvidence: readonly SupplyChainDraftPublicEvidence[]
  readonly observationCosts: readonly {
    readonly alternativeRevisionId: string
    readonly value: ReturnType<typeof evaluateSupplyChainObservationCosts>
  }[]
  readonly registeredResults: readonly {
    readonly alternativeRevisionId: string
    readonly packet: RegisteredWorkloadResultPacket
  }[]
  readonly capacity: readonly SupplyChainScenarioCapacity[] | null
  readonly contractCash: {
    readonly futureCash: Readonly<
      Record<'keep' | 'change' | 'incrementalOutflow' | 'cashSavings', SupplyChainWireCost>
    >
    readonly paymentSubsets: Readonly<
      Record<'initial' | 'transition' | 'dual_operation', SupplyChainWireCost>
    >
    readonly allocatedPeriodCostChange: SupplyChainWireCost | null
    readonly syntheticDependency: boolean
  } | null
}
