import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import type { SupplyChainComparisonDto } from './supply-chain-comparison'

export interface SupplyChainEvaluationDocument {
  readonly format: 'ai-cost-dashboard/token-supply-chain-evaluation'
  readonly version: 1
  readonly engineVersion: 'token-supply-chain/1'
  readonly engineArtifactHash: string
  readonly inputManifest: {
    readonly input: DecisionSupplyChainDraftInput
    readonly receipt: {
      readonly jobId: string
      readonly resultId: string
      readonly resultPayloadHash: string
      readonly inputHash: string
      readonly resultHash: string
      readonly projectionHash: string
      readonly sourceManifestHash: string
      readonly engineArtifactHash: string
    }
  }
  readonly inputManifestHash: string
  readonly resultHash: string
  readonly fingerprint: string
  readonly reviewOnly: boolean
  readonly result: SupplyChainComparisonDto
}
export interface StoredSupplyChainEvaluation extends EnterpriseScope {
  readonly id: string
  readonly caseRevisionId: string
  readonly document: SupplyChainEvaluationDocument
  readonly createdAt: string
  readonly createdBy: string
}
