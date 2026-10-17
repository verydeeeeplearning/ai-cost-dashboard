import { createHash } from 'node:crypto'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type { ReadSupplyChainFollowupInput } from '@/application/enterprise/dtos/decision-followup'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import { caseRevision, makeAlternative, uid } from '../unit/domain/enterprise/decision-fixtures'
import { decisionFollowupUiFixture } from './decision-followup-ui'

export async function supplyChainFollowupFixture() {
  const source = {
    contractVersion: 'token-supply-chain/1' as const,
    caseRevision,
    alternatives: [makeAlternative(6), makeAlternative(8)],
    evidence: [],
    publicEvidence: [],
    observationCosts: [],
    registeredResults: [],
    capacity: null,
    contractCash: null,
  }
  const comparison = await createSupplyChainComparison(
    { sha256Hex: async (v) => createHash('sha256').update(v).digest('hex') },
    source,
  )
  const input: DecisionSupplyChainDraftInput = {
    organizationId: caseRevision.organizationId,
    dataMode: caseRevision.dataMode,
    format: 'token-supply-chain-draft' as const,
    version: 1 as const,
    caseId: caseRevision.entityId,
    caseRevisionId: caseRevision.id,
    evaluationRunId: null,
    evaluationFingerprint: null,
    comparisonEvaluationRunId: null,
    comparisonEvaluationFingerprint: null,
    sourceManifestHash: comparison.sourceManifestHash,
    engineArtifactHash: 'a'.repeat(64),
    engineVersion: 'token-supply-chain/1' as const,
    policyVersion: 'token-supply-chain/1' as const,
    analysisKind: 'supply_chain_comparison' as const,
    parameters: { axis: 'none' as const, values: [], searchResolution: null },
    scenarioIds: [],
    scenarioSelection: 'explicit',
    canonicalInput: { ...source, alternatives: source.alternatives.map(alternativeToDto) },
  }
  const stored: StoredSupplyChainEvaluation = {
    organizationId: input.organizationId,
    dataMode: input.dataMode,
    id: uid(910),
    caseRevisionId: caseRevision.id,
    createdAt: '2026-10-13T00:00:00Z',
    createdBy: uid(101),
    document: {
      format: 'ai-cost-dashboard/token-supply-chain-evaluation',
      version: 1,
      engineVersion: 'token-supply-chain/1',
      engineArtifactHash: input.engineArtifactHash,
      inputManifest: {
        input,
        receipt: {
          jobId: uid(911),
          resultId: uid(912),
          resultPayloadHash: 'b'.repeat(64),
          inputHash: 'c'.repeat(64),
          resultHash: 'd'.repeat(64),
          projectionHash: comparison.projectionHash,
          sourceManifestHash: comparison.sourceManifestHash,
          engineArtifactHash: input.engineArtifactHash,
        },
      },
      inputManifestHash: 'e'.repeat(64),
      resultHash: 'd'.repeat(64),
      fingerprint: 'f'.repeat(64),
      reviewOnly: true,
      result: comparison,
    },
  }
  const legacyView = await decisionFollowupUiFixture()
  const selection = {
    ...legacyView.selection,
    evaluationRunId: stored.id,
    selectedAlternativeRevisionId: uid(6),
    evaluationContractVersion: 'token-supply-chain/1' as const,
  }
  const request: ReadSupplyChainFollowupInput = {
    scope: { organizationId: stored.organizationId, dataMode: stored.dataMode },
    caseId: caseRevision.entityId,
    decisionRecordId: selection.id,
    contractVersion: 'token-supply-chain/1',
    supplyChainEvaluationId: stored.id,
    supplyChainFingerprint: stored.document.fingerprint,
    alternativeRevisionId: uid(6),
  }
  return { stored, selection, request, legacyView }
}
