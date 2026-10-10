import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseDataReference } from '../access'
import type {
  DecisionServiceInputManifest,
  DecisionServiceInputEntry,
  DecisionServiceCostSelection,
} from '../dtos/decision-service-inputs'

export interface DecisionServiceInputSnapshot extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/decision-service-input-snapshot'
  readonly version: 1 | 2
  readonly ledgerRevisionId: string
  readonly boundaryRevisionId: string
  readonly inputManifest: DecisionServiceInputManifest
  readonly sourceManifestHash: string
  readonly sourceResultHash: string
  readonly sourceFingerprint: string
  readonly costSelection: DecisionServiceCostSelection
  readonly costPolicyVersion: 'decision-fact-costs/1' | 'decision-fact-costs/2'
  readonly costEngineArtifactHash: string
  readonly inputHash: string
  readonly lineageIssues: readonly DecisionServiceInputEntry['lineage']['issues'][]
  readonly missingDependencies: readonly {
    readonly sourceId: string
    readonly sourceRecordKey: string
    readonly sourceRevision: string
  }[]
  readonly costExclusions: readonly {
    readonly sourceId: string
    readonly sourceRecordKey: string
    readonly reason: string
  }[]
  readonly syntheticDependency: boolean
  readonly capturedAt: string
  readonly createdBy: string
  readonly payloadHash: string
}
export interface DecisionServiceInputSnapshotReader {
  getByBoundary(
    scope: EnterpriseScope,
    boundaryRevisionId: string,
  ): Promise<DecisionServiceInputSnapshot | null>
  getByLedger(
    scope: EnterpriseScope,
    ledgerRevisionId: string,
  ): Promise<DecisionServiceInputSnapshot | null>
  requiredReferences(
    snapshot: DecisionServiceInputSnapshot,
  ): Promise<readonly EnterpriseDataReference[]>
}
export interface DecisionServiceInputSnapshotRepository extends DecisionServiceInputSnapshotReader {
  insert(snapshot: DecisionServiceInputSnapshot): Promise<void>
}
