import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import type { OutcomeDenominator } from '@/domain/enterprise/alternative'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { CostLedgerEvaluation } from '@/domain/tca/cost-ledger'
import type {
  TcaPublicTailLatencyRequest,
  TcaPublicTailLatencyManifest,
  TcaPublicTailLatencyResult,
} from './public-tail-latency'

export const TCA_ENGINE_VERSION = 'tca-1.0.0'
export const TCA_POLICY_VERSION = 'tca-recognition/1'

/** 구형 계획의 의미와 새 조직 원장 참조를 함께 고정한다. 구형 DTO에는 빈 TC 필드를 추가하지 않는다. */
export interface ScenarioInput7 extends Omit<ScenarioInput, 'schemaVersion'> {
  readonly schemaVersion: 7
  readonly tca: EnterpriseScope & {
    readonly boundaryRevisionId: string
    readonly boundaryHash: string
    readonly ledgerRevisionId: string
    readonly ledgerHash: string
    readonly policyVersion: typeof TCA_POLICY_VERSION
    readonly outcomeDefinitionRevisionId: string | null
    readonly outcome: OutcomeDenominator
    readonly publicTailLatency?: TcaPublicTailLatencyRequest
  }
}

export interface TcaInputManifest {
  readonly engineArtifactHash?: string
  readonly scenarioHash: string
  readonly boundaryRevisionId: string
  readonly boundaryHash: string
  readonly ledgerRevisionId: string
  readonly ledgerHash: string
  readonly costLineRevisions: readonly { readonly id: string; readonly hash: string }[]
  readonly evidenceBindings: readonly TcaEvidenceBindingManifest[]
  readonly projectionBindings?: readonly TcaProjectionBindingManifest[]
  readonly supportBindings?: readonly TcaSupportBindingManifest[]
  readonly publicTailLatency?: TcaPublicTailLatencyManifest
  readonly outcomeDefinition: { readonly id: string; readonly hash: string } | null
  readonly policyVersion: typeof TCA_POLICY_VERSION
}

export interface TcaSupportBindingManifest {
  readonly lineRevisionId: string
  readonly calculation: { readonly id: string; readonly hash: string }
  readonly formulaVersion: 'support-charge/1'
  readonly boundary: { readonly id: string; readonly hash: string }
  readonly sourceLedger: { readonly id: string; readonly hash: string }
  readonly policy: { readonly id: string; readonly hash: string }
  readonly baseLineRevisions: readonly { readonly id: string; readonly hash: string }[]
  readonly dependencyCalculations: readonly { readonly id: string; readonly hash: string }[]
  readonly sourceCostLineRevisions: readonly { readonly id: string; readonly hash: string }[]
  readonly sourceEvidenceBindings: readonly TcaEvidenceBindingManifest[]
  readonly sourceProjectionBindings: readonly TcaProjectionBindingManifest[]
}
export interface TcaEvidenceBindingManifest {
  readonly lineRevisionId: string
  readonly ref: EnterpriseEvidenceRef
  readonly source: { readonly id: string; readonly hash: string; readonly schemaVersion: string }
  readonly capture: {
    readonly id: string
    readonly hash: string
    readonly mode: 'link_only' | 'stored'
    readonly rawBytesHash: string | null
    readonly capturedAt: string | null
  }
  readonly evidence: {
    readonly id: string
    readonly hash: string
    readonly referenceRevisionId: string | null
  }
  readonly captureRights: { readonly id: string; readonly hash: string }
  readonly processingRights: { readonly id: string; readonly hash: string }
  readonly applicability: { readonly id: string; readonly hash: string }
}
export type TcaPlanResult = Omit<CostLedgerEvaluation, 'total' | 'unallocated' | 'rows'> & {
  readonly total: EnterpriseCostValueDto
  readonly unallocated: EnterpriseCostValueDto
  readonly unitCost: EnterpriseCostValueDto
  readonly outcome: OutcomeDenominator
  readonly publicTailLatency?: TcaPublicTailLatencyResult
  readonly rows: readonly (Omit<CostLedgerEvaluation['rows'][number], 'cost'> & {
    readonly cost: EnterpriseCostValueDto
  })[]
}
export interface ResultDocument3 {
  readonly format: 'ai-cost-dashboard/result'
  readonly version: 3
  readonly engineVersion: typeof TCA_ENGINE_VERSION
  readonly engineArtifactHash?: string
  readonly policyVersion: typeof TCA_POLICY_VERSION
  readonly scenario: ScenarioInput7
  readonly inputManifest: TcaInputManifest
  readonly inputHash: string
  readonly resultHash: string
  readonly fingerprint: string
  readonly result: TcaPlanResult
}

export interface TcaProjectionBindingManifest {
  readonly lineRevisionId: string
  readonly projection: { readonly id: string; readonly hash: string; readonly artifactHash: string }
  readonly rowKey: string
  readonly economicEventId: string
  readonly source: {
    readonly runId: string
    readonly scenarioRevisionId: string
    readonly inputHash: string
    readonly resultHash: string
    readonly documentHash: string
    readonly manifestHash: string
  }
  readonly classifications: readonly { readonly id: string; readonly hash: string }[]
}
