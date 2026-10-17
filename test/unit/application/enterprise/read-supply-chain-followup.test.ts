import { describe, expect, it, vi } from 'vitest'
import { ReadDecisionFollowup } from '@/application/enterprise/use-cases/read-decision-followup'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { supplyChainFollowupFixture } from '../../../support/supply-chain-followup-fixture'
import { uid } from '../../domain/enterprise/decision-fixtures'
import { createHash } from 'node:crypto'

async function setup() {
  const f = await supplyChainFollowupFixture()
  const readInSnapshot = vi.fn(async () => f.stored)
  const tx = {
    currentAccess: { requireReadAccess: vi.fn(async () => {}) },
    cases: {
      getRevision: vi.fn(async () => f.legacyView.caseRevision),
      getById: vi.fn(async () => ({
        currentRevisionId: f.stored.caseRevisionId,
        archivedAt: null,
      })),
    },
    evaluations: {
      getDecisionRecord: vi.fn(async () => f.selection),
      getCurrentDecisionRecord: vi.fn(async () => f.selection),
    },
    workflow: { list: vi.fn(async () => []), getRevision: vi.fn(), getById: vi.fn() },
    followupComparisons: {
      comparisons: { list: vi.fn(async () => []), getById: vi.fn() },
      sources: { requireCurrentSources: vi.fn(), hydrate: vi.fn() },
    },
    observations: { getRevision: vi.fn() },
    evidence: { getEvidence: vi.fn() },
    workItems: { scan: vi.fn(async () => []), assignees: vi.fn(async () => ({ items: [] })) },
  }
  const writeSnapshot = vi.fn(),
    readSnapshot = vi.fn(async (work) => work(tx))
  const service = new ReadDecisionFollowup({
    capabilities: enterpriseCapabilities({ decisions: true }),
    unitOfWork: { readSnapshot, writeSnapshot },
    hasher: {
      sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
    },
    comparisons: { listInSnapshot: vi.fn(async () => ({ items: [] })), readInSnapshot: vi.fn() },
    attributions: { listInSnapshot: vi.fn(async () => ({ items: [] })) },
    settings: { readInSnapshot: vi.fn() },
    supplyChainEvaluations: { readInSnapshot },
  } as never)
  const context = {
    actor: { kind: 'anonymous' as const },
    requestId: 'supply-chain-followup',
    now: new Date('2026-10-13T00:00:00Z'),
  }
  return { ...f, tx, service, readInSnapshot, readSnapshot, writeSnapshot, context }
}
describe('명시 공급망 계약의 적용·관측 읽기', () => {
  it('새 형식을 같은 두 read snapshot에서 확인하고 실제 관측이 없으면 0 없이 미확인으로 반환합니다', async () => {
    const f = await setup()
    const result = await f.service.execute(f.context, f.request)
    expect(f.readInSnapshot).toHaveBeenCalledTimes(2)
    expect(f.tx.workflow.list).toHaveBeenCalledTimes(2)
    expect(result.supplyChain).toMatchObject({
      expectedEvaluation: f.stored,
      result: {
        application: null,
        periodCost: { status: 'unknown', reasonCode: 'APPLICATION_OBSERVATION_MISSING' },
        actualCounts: null,
        claimEligibility: { causalEffect: false },
      },
    })
    expect(f.writeSnapshot).not.toHaveBeenCalled()
  })
  it('현재 선택이 바뀌면 옛 승인·대안의 관측을 반환하지 않습니다', async () => {
    const f = await setup()
    f.tx.evaluations.getCurrentDecisionRecord.mockResolvedValue({ ...f.selection, id: uid(999) })
    await expect(f.service.execute(f.context, f.request)).rejects.toMatchObject({
      code: 'STALE_REVISION',
    })
  })
  it('고정 평가·대안·fingerprint의 다른 pin을 거부합니다', async () => {
    for (const patch of [
      { supplyChainEvaluationId: uid(998) },
      { alternativeRevisionId: uid(997) },
      { supplyChainFingerprint: '0'.repeat(64) },
    ]) {
      const f = await setup()
      await expect(f.service.execute(f.context, { ...f.request, ...patch })).rejects.toMatchObject({
        code: 'FINGERPRINT_CHANGED',
      })
    }
  })
  it('둘째 snapshot의 현재권리 회수를 숨기거나 첫 응답으로 대체하지 않습니다', async () => {
    const f = await setup()
    f.readInSnapshot.mockRejectedValueOnce(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(f.service.execute(f.context, f.request)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    const later = await setup()
    later.readInSnapshot
      .mockImplementationOnce(async () => later.stored)
      .mockRejectedValueOnce(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(later.service.execute(later.context, later.request)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect(later.writeSnapshot).not.toHaveBeenCalled()
  })
  it('등록되지 않은 observation selector는 임의 자료로 대체하지 않습니다', async () => {
    const f = await setup()
    await expect(
      f.service.execute(f.context, { ...f.request, observationEvidenceRevisionId: uid(996) }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(f.tx.evidence.getEvidence).toHaveBeenCalled()
  })
})
