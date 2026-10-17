import type { EnterprisePeriod } from '@/domain/enterprise/context'
import type { SupplyChainAdditionalCost } from '@/domain/enterprise/token-supply-chain-cost'
import type { PublicEconomicReferenceRequest } from './ports/public-economic-references'
import type { RegisteredEndpointPolicy } from './registered-supply-chain-endpoint-policy'

export interface RegisteredScenarioRevisionRef {
  readonly revisionId: string
  readonly payloadHash: string
}
export interface RegisteredScenarioCosts {
  readonly asOf: string
  readonly fxRefs: readonly PublicEconomicReferenceRequest[]
  readonly gpu: {
    readonly priceRef: PublicEconomicReferenceRequest
    readonly gpusPerInstance: number
    readonly inclusion: SupplyChainAdditionalCost['inclusion']
  } | null
  readonly electricity: {
    readonly tariffRefs: readonly PublicEconomicReferenceRequest[]
    readonly kwh: string | null
    readonly boundary: 'it' | 'facility'
    readonly pue: string | null
    readonly powerInSupplierPrice: 'included' | 'excluded' | 'unknown'
    readonly costScope: 'energy_only' | 'full_invoice'
    readonly holidays: readonly string[]
  } | null
  readonly labor: readonly {
    readonly reference: PublicEconomicReferenceRequest
    readonly roleId: string
    readonly minutes: string | null
    readonly timeBasis: 'paid' | 'worked' | 'productive'
    readonly inclusion: SupplyChainAdditionalCost['inclusion']
    readonly selectionReason: string
  }[]
  readonly fixedFees: readonly {
    readonly id: string
    readonly amount: string
    readonly currency: string
    readonly inclusion: SupplyChainAdditionalCost['inclusion']
  }[]
  readonly capital:
    | (RegisteredScenarioRevisionRef & {
        readonly inclusion: SupplyChainAdditionalCost['inclusion']
      })
    | null
}
export interface RegisteredScenarioCashComparison {
  readonly asOf: string
  readonly keepAlternativeRevisionId: string
  readonly changeAlternativeRevisionId: string
  readonly keep: readonly (RegisteredScenarioRevisionRef & {
    readonly recognition: RegisteredScenarioRevisionRef | null
  })[]
  readonly change: readonly (RegisteredScenarioRevisionRef & {
    readonly recognition: RegisteredScenarioRevisionRef | null
  })[]
  readonly capital: {
    readonly keep: RegisteredScenarioRevisionRef | null
    readonly change: RegisteredScenarioRevisionRef | null
  } | null
  readonly allocations: {
    readonly keep: RegisteredScenarioRevisionRef | null
    readonly change: RegisteredScenarioRevisionRef | null
  } | null
  readonly paymentSubsets: readonly {
    readonly category: 'initial' | 'transition' | 'dual_operation'
    readonly contractRevisionId: string
    readonly cashEventId: string
  }[]
}

/** HTTP 값이 아니라 저장된 선언 evidence capture의 폐쇄 형식입니다. */
export interface RegisteredSupplyChainScenario {
  readonly format: 'registered-supply-chain-scenario'
  readonly version: 1
  readonly caseRevisionId: string
  readonly alternativeRevisionId: string
  readonly requirementRevisionId: string
  readonly applicabilityRevisionId: string
  readonly mode: 'realtime' | 'batch' | 'flex' | 'reserve' | 'fallback'
  readonly supplyKind?: 'model_endpoint' | 'gpu_recipe'
  readonly demand: string
  readonly hours: string
  readonly configuration: {
    readonly modelKey: string
    readonly engineKey: string
    readonly precisionKey: string
    readonly inputTokens: number
    readonly outputTokens: number
    readonly concurrency: number
    readonly configurationHash: string
  }
  /** 실제 probe 구간이며 계획 hours와 별개입니다. */
  readonly probe: { readonly observedPeriod: EnterprisePeriod; readonly replicas: number } | null
  readonly topology: {
    readonly physicalChipsPerReplica: number | null
    readonly physicalChipIds: readonly string[]
    readonly rentalChipBundle: number
    readonly minimumCommittedChips: number
    readonly minimumRentalHours: string
    readonly allocatedPhysicalChips: number | null
    readonly recipeFits: boolean | null
  } | null
  readonly deadline: {
    readonly statistic: 'p95' | 'p99' | 'maximum' | 'mean' | 'median'
    readonly valueMs: string | null
    readonly coverage: 'complete_lifecycle' | 'next_attempt_only' | 'unknown'
  } | null
  readonly failureDomainKeys: readonly string[]
  readonly reserveFailureDomainKeys: readonly string[]
  readonly costs?: RegisteredScenarioCosts | null
  readonly cashComparison?: RegisteredScenarioCashComparison | null
  readonly endpointPolicy?: RegisteredEndpointPolicy | null
}
