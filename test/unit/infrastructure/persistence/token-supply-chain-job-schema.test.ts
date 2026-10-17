import { describe, expect, it } from 'vitest'
import {
  decisionAnalysisFixedInputSchema,
  decisionAnalysisJobRevisionSchema,
  parseDecisionAnalysisJobResult,
  analysisJobHash,
} from '@/infrastructure/persistence/decision-analysis-job-schema'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

const hasher = { sha256Hex: async (text: string) => analysisJobHash(JSON.parse(text)) }
const canonicalInput = () => ({
  contractVersion: 'token-supply-chain/1' as const,
  caseRevision,
  alternatives: [makeAlternative(6), makeAlternative(8)].map(alternativeToDto),
  evidence: [],
  publicEvidence: [],
  observationCosts: [],
  registeredResults: [],
  capacity: null,
  contractCash: null,
})
const draft = () => ({
  organizationId: caseRevision.organizationId,
  dataMode: caseRevision.dataMode,
  format: 'token-supply-chain-draft',
  version: 1,
  caseId: caseRevision.entityId,
  caseRevisionId: caseRevision.id,
  evaluationRunId: null,
  evaluationFingerprint: null,
  comparisonEvaluationRunId: null,
  comparisonEvaluationFingerprint: null,
  sourceManifestHash: analysisJobHash({
    caseRevisionId: caseRevision.id,
    casePayloadHash: caseRevision.payloadHash,
    alternatives: canonicalInput().alternatives.map(({ id, payloadHash }) => ({ id, payloadHash })),
    publicEvidence: [],
    resultBindings: [],
    observationSources: [],
    capacity: null,
  }),
  engineArtifactHash: 'd'.repeat(64),
  engineVersion: 'token-supply-chain/1',
  policyVersion: 'token-supply-chain/1',
  analysisKind: 'supply_chain_comparison',
  parameters: { axis: 'none', values: [], searchResolution: null },
  scenarioIds: [],
  scenarioSelection: 'explicit',
  canonicalInput: canonicalInput(),
})

describe('공급망 초안 작업의 명시 저장 분기', () => {
  it('평가를 위조하지 않고 초안 format1과 entity2를 각각 고정합니다', () => {
    const input = draft()
    expect(decisionAnalysisFixedInputSchema.safeParse(input).success).toBe(true)
    const fields = {
      state: 'queued',
      commandId: uid(80),
      requestedBy: uid(81),
      requestHash: analysisJobHash({ input, requestedBy: uid(81) }),
      inputHash: analysisJobHash(input),
      input,
      jobPolicyVersion: 'decision-analysis-jobs/1',
      attempt: 0,
      maxAttempts: 3,
      availableAt: '2026-10-13T00:00:00.000Z',
      leaseOwner: null,
      leaseUntil: null,
      leaseGeneration: 0,
      errorCode: null,
      completionLeaseOwner: null,
      resultRef: null,
    }
    const job = {
      organizationId: input.organizationId,
      dataMode: input.dataMode,
      id: uid(82),
      entityId: uid(83),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 2,
      payloadHash: '0'.repeat(64),
      createdAt: fields.availableAt,
      createdBy: uid(81),
      kind: 'analysis_job',
      caseRevisionId: input.caseRevisionId,
      evaluationRunId: null,
      decisionRecordId: null,
      syntheticDependency: true,
      fields,
    }
    expect(decisionAnalysisJobRevisionSchema.safeParse(job).success).toBe(true)
    expect(
      decisionAnalysisJobRevisionSchema.safeParse({ ...job, evaluationRunId: uid(84) }).success,
    ).toBe(false)
  })
  it('구형 입력에 새 형식과 금액을 섞거나 초안을 live alias·임의 엔진으로 바꾸지 못합니다', () => {
    const input = draft()
    for (const change of [
      { version: 2 },
      { format: 'token-supply-chain-draft/2' },
      { evaluationRunId: uid(84) },
      { engineVersion: 'client-engine/1' },
      { canonicalInput: { ...input.canonicalInput, arbitraryQuality: '1' } },
    ])
      expect(decisionAnalysisFixedInputSchema.safeParse({ ...input, ...change }).success).toBe(
        false,
      )
  })
  it('새 결과2는 같은 projection·source를 보존하며 구형 결과1로 위장하지 않습니다', async () => {
    const document = await createSupplyChainComparison(hasher, {
      ...canonicalInput(),
      alternatives: [makeAlternative(6), makeAlternative(8)],
    })
    const output = { analysisKind: 'supply_chain_comparison', document }
    const body = {
      organizationId: caseRevision.organizationId,
      dataMode: caseRevision.dataMode,
      format: 'ai-cost-dashboard/decision-analysis-job-result',
      version: 2,
      id: uid(85),
      jobId: uid(83),
      inputHash: analysisJobHash(draft()),
      engineArtifactHash: 'd'.repeat(64),
      analysisKind: 'supply_chain_comparison',
      output,
      resultHash: analysisJobHash(output),
      createdBy: uid(81),
      createdAt: '2026-10-13T00:00:00.000Z',
    }
    const result = { ...body, payloadHash: analysisJobHash(body) }
    expect(parseDecisionAnalysisJobResult(JSON.parse(JSON.stringify(result)))).toEqual(result)
    expect(() => parseDecisionAnalysisJobResult({ ...result, version: 1 })).toThrow()
    expect(() =>
      parseDecisionAnalysisJobResult({
        ...result,
        output: { ...output, document: { ...document, projectionHash: 'f'.repeat(64) } },
      }),
    ).toThrow()
  })
})
