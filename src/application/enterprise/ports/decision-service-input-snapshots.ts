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
export interface DecisionServiceInputSnapshotWithReferences {
  readonly snapshot: DecisionServiceInputSnapshot
  readonly references: readonly EnterpriseDataReference[]
}
export interface DecisionServiceInputSnapshotReader {
  getByBoundaryWithReferences?(
    scope: EnterpriseScope,
    boundaryRevisionId: string,
  ): Promise<DecisionServiceInputSnapshotWithReferences | null>
  getByLedgerWithReferences?(
    scope: EnterpriseScope,
    ledgerRevisionId: string,
  ): Promise<DecisionServiceInputSnapshotWithReferences | null>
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

/** 단일 조회에서 고정 입력과 참조를 함께 검증합니다. 현재 권리는 호출자가 매번 확인합니다. */
export async function readDecisionInputWithReferences(
  reader: DecisionServiceInputSnapshotReader,
  scope: EnterpriseScope,
  target: { readonly boundaryRevisionId: string } | { readonly ledgerRevisionId: string },
): Promise<DecisionServiceInputSnapshotWithReferences | null> {
  if ('boundaryRevisionId' in target && reader.getByBoundaryWithReferences)
    return reader.getByBoundaryWithReferences(scope, target.boundaryRevisionId)
  if ('ledgerRevisionId' in target && reader.getByLedgerWithReferences)
    return reader.getByLedgerWithReferences(scope, target.ledgerRevisionId)
  const snapshot =
    'boundaryRevisionId' in target
      ? await reader.getByBoundary(scope, target.boundaryRevisionId)
      : await reader.getByLedger(scope, target.ledgerRevisionId)
  return snapshot ? { snapshot, references: await reader.requiredReferences(snapshot) } : null
}
