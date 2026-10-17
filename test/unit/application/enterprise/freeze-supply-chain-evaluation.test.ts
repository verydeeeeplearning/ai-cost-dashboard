import { describe, expect, it, vi } from 'vitest'
import {
  FreezeSupplyChainEvaluation,
  type FreezeSupplyChainEvaluationInput,
} from '@/application/enterprise/use-cases/freeze-supply-chain-evaluation'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createHash } from 'node:crypto'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import type {
  DecisionAnalysisJobView,
  SupplyChainAnalysisJobResult,
} from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
const sha = (value: unknown) => hasher.sha256Hex(canonicalJson(value))
async function fixture() {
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
  const document = await createSupplyChainComparison(hasher, source)
  const input: DecisionSupplyChainDraftInput = {
    organizationId: document.context.organizationId,
    dataMode: document.context.dataMode,
    caseId: document.context.caseId,
    caseRevisionId: document.context.caseRevisionId,
    format: 'token-supply-chain-draft',
    version: 1,
    evaluationRunId: null,
    evaluationFingerprint: null,
    comparisonEvaluationRunId: null,
    comparisonEvaluationFingerprint: null,
    engineVersion: 'token-supply-chain/1',
    engineArtifactHash: 'd'.repeat(64),
    sourceManifestHash: document.sourceManifestHash,
    policyVersion: 'token-supply-chain/1',
    analysisKind: 'supply_chain_comparison',
    parameters: { axis: 'none', values: [], searchResolution: null },
    scenarioIds: [],
    scenarioSelection: 'explicit',
    canonicalInput: { ...source, alternatives: source.alternatives.map(alternativeToDto) },
  }
  const output = { analysisKind: 'supply_chain_comparison' as const, document }
  const body: Omit<SupplyChainAnalysisJobResult, 'payloadHash'> = {
    organizationId: input.organizationId,
    dataMode: input.dataMode,
    format: 'ai-cost-dashboard/decision-analysis-job-result',
    version: 2,
    id: uid(201),
    jobId: uid(202),
    inputHash: await sha(input),
    engineArtifactHash: input.engineArtifactHash,
    analysisKind: output.analysisKind,
    output,
    resultHash: await sha(output),
    createdBy: uid(81),
    createdAt: '2026-10-13T00:00:00.000Z',
  }
  const result = { ...body, payloadHash: await sha(body) }
  const job: DecisionAnalysisJobView = {
    organizationId: input.organizationId,
    dataMode: input.dataMode,
    jobId: result.jobId,
    state: 'completed',
    inputHash: result.inputHash,
    input,
    attempt: 1,
    maxAttempts: 3,
    availableAt: body.createdAt,
    leaseUntil: null,
    errorCode: null,
    result,
  }
  const command: FreezeSupplyChainEvaluationInput = {
    scope: { organizationId: input.organizationId, dataMode: input.dataMode },
    contractVersion: 'token-supply-chain/1',
    caseId: caseRevision.entityId,
    expectedCaseRevisionId: caseRevision.id,
    completedJobId: result.jobId,
    expectedInputHash: result.inputHash,
    expectedResultHash: result.resultHash,
    expectedProjectionHash: document.projectionHash,
    expectedSourceManifestHash: document.sourceManifestHash,
    logicalCommandId: uid(203),
  }
  const readInSnapshot = vi.fn(async () => job)
  const requireAccess = vi.fn(async () => {})
  let stored: StoredSupplyChainEvaluation | null = null
  const insertSupplyChain = vi.fn(async (value: StoredSupplyChainEvaluation) => {
    stored = value
  })
  const tx = {
    currentAccess: { requireWriteAccess: vi.fn(async () => ({ userId: uid(81) })) },
    cases: {
      getById: vi.fn(async () => ({ currentRevisionId: caseRevision.id, archivedAt: null })),
    },
    evaluations: { getSupplyChainById: vi.fn(async () => stored), insertSupplyChain },
    audit: { append: vi.fn(async () => {}) },
  } as unknown as EnterpriseTransactionalPorts
  const service = new FreezeSupplyChainEvaluation({
    hasher,
    capabilities: enterpriseCapabilities({ decision_evaluations: true }),
    jobs: { readInSnapshot },
    resolver: { requireAccess },
  })
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: uid(81),
      verifiedEmail: null,
      memberships: [{ organizationId: input.organizationId, roles: ['admin'] }],
      platformRoles: [],
    },
    requestId: uid(204),
    now: new Date(body.createdAt),
  }
  return { service, context, command, tx, readInSnapshot, requireAccess, insertSupplyChain, job }
}

describe('같은 공급망 성공 receipt의 원자 고정', () => {
  it('unknown을 검토용으로 고정하고 같은 key의 재시도는 같은 ID와 현재 권리 검사를 보존합니다', async () => {
    const f = await fixture()
    const first = await f.service.execute(f.context, f.command, f.tx)
    const replay = await f.service.execute(f.context, f.command, f.tx)
    expect(first.document).toMatchObject({
      format: 'ai-cost-dashboard/token-supply-chain-evaluation',
      version: 1,
      engineVersion: 'token-supply-chain/1',
      reviewOnly: true,
      result: { selectionRecommended: false },
    })
    expect(replay).toEqual(first)
    expect(f.insertSupplyChain).toHaveBeenCalledTimes(1)
    expect(f.requireAccess).toHaveBeenCalledTimes(3)
    f.requireAccess.mockRejectedValueOnce(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(f.service.execute(f.context, f.command, f.tx)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect(f.insertSupplyChain).toHaveBeenCalledTimes(1)
  })
  it('다른 입력·결과·projection·원천 hash와 성공 전 상태는 저장하지 않습니다', async () => {
    for (const field of [
      'expectedInputHash',
      'expectedResultHash',
      'expectedProjectionHash',
      'expectedSourceManifestHash',
    ] as const) {
      const f = await fixture()
      await expect(
        f.service.execute(f.context, { ...f.command, [field]: 'f'.repeat(64) }, f.tx),
      ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
      expect(f.insertSupplyChain).not.toHaveBeenCalled()
    }
    const f = await fixture()
    f.readInSnapshot.mockResolvedValueOnce({ ...f.job, state: 'running' })
    await expect(f.service.execute(f.context, f.command, f.tx)).rejects.toMatchObject({
      code: 'VALIDATION_REQUIRED',
    })
    expect(f.insertSupplyChain).not.toHaveBeenCalled()
  })
  it('현재 권리 회수와 안건 CAS 충돌은 고정과 감사 전에 차단합니다', async () => {
    const f = await fixture()
    f.requireAccess.mockRejectedValueOnce(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(f.service.execute(f.context, f.command, f.tx)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect(f.insertSupplyChain).not.toHaveBeenCalled()
    const other = await fixture()
    vi.mocked(other.tx.cases.getById).mockResolvedValueOnce({
      currentRevisionId: uid(300),
      archivedAt: null,
    } as never)
    await expect(
      other.service.execute(other.context, other.command, other.tx),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
    expect(other.insertSupplyChain).not.toHaveBeenCalled()
  })
})
