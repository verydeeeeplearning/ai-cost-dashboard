import { describe, expect, it, vi } from 'vitest'
import { ReadDecisionReview } from '@/application/enterprise/use-cases/read-decision-review'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { PlatformError } from '@/application/platform/platform-errors'
import { timelineFixture, transitionId } from '../../../support/contract-transition-fixture'

const mocks = vi.hoisted(() => ({ evaluation: vi.fn(), reviews: vi.fn() }))
vi.mock('@/application/enterprise/use-cases/decisions', () => ({
  EnterpriseDecisions: class {
    readDecisionEvaluationInSnapshot = mocks.evaluation
  },
}))
vi.mock('@/application/enterprise/use-cases/manage-decision-review', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@/application/enterprise/use-cases/manage-decision-review')
    >()
  return {
    ...actual,
    ManageDecisionReview: class {
      list = mocks.reviews
    },
  }
})

function setup(requestNow?: () => Date, useProductionClock = false) {
  const fixture = timelineFixture(),
    fingerprint = 'a'.repeat(64),
    caseId = transitionId(50),
    caseRevisionId = transitionId(51),
    evaluationRunId = transitionId(52)
  const input = {
    scope: { organizationId: fixture.organizationId, dataMode: fixture.dataMode },
    caseId,
    evaluationRunId,
    fingerprint,
  }
  const c = {
    actor: { kind: 'anonymous' as const },
    requestId: 'cash-review',
    now: new Date(fixture.asOf),
  }
  const evaluation = {
    ...input.scope,
    id: evaluationRunId,
    caseRevisionId,
    createdAt: fixture.asOf,
    document: { format: 'ai-cost-dashboard/decision-evaluation', fingerprint },
  }
  mocks.evaluation.mockResolvedValue(evaluation)
  mocks.reviews.mockResolvedValue({
    evaluationFingerprint: fingerprint,
    canCreate: true,
    items: [],
  })
  const targets = (packets: typeof fixture.keep) =>
    packets.map(({ contract }) => ({
      ...input.scope,
      type: 'contract',
      contractId: contract.entityId,
      contractRevisionId: contract.id,
    }))
  const alternatives = [
    {
      id: transitionId(60),
      components: targets(fixture.keep).map((target) => ({ target })),
      syntheticDependency: true,
    },
    {
      id: transitionId(61),
      components: targets(fixture.change).map((target) => ({ target })),
      syntheticDependency: true,
    },
  ]
  const tx = {
    currentAccess: {
      requireReadAccess: vi.fn(async ({ action }: { action: string }) => {
        if (action === 'portfolio.approve') throw new PlatformError('FORBIDDEN')
      }),
    },
    cases: {
      getById: async () => ({ currentRevisionId: caseRevisionId }),
      getRevision: async () => ({
        id: caseRevisionId,
        entityId: caseId,
        targets: [],
        period: fixture.period,
        currency: fixture.currency,
        baselineAlternativeRevisionId: alternatives[0]!.id,
      }),
      listAlternativeRevisions: async () => alternatives,
    },
    evaluations: { getCurrentDecisionRecord: async () => null },
    portfolios: { listEvaluations: async () => ({ items: [], nextCursor: null }) },
    commercialContracts: {
      getRevision: async (_scope: unknown, id: string) =>
        fixture.change.find(({ contract }) => contract.id === id)?.contract,
    },
    contractRecognitionPolicies: {
      getRevision: async (_scope: unknown, id: string) =>
        fixture.change.find(({ recognition }) => recognition.id === id)?.recognition,
    },
  }
  const service = new ReadDecisionReview({
    unitOfWork: { readSnapshot: async (work: (ports: typeof tx) => Promise<unknown>) => work(tx) },
    capabilities: enterpriseCapabilities({ decisions: true, portfolios: true }),
    requestNow: useProductionClock ? undefined : (requestNow ?? (() => new Date(fixture.asOf))),
  } as never)
  return { service, input, c, tx }
}
describe('고정 검토 현금 투영', () => {
  it('실제 고정 지급과 기간 원가·잔여 의무를 서로 더하지 않고 유지합니다', async () => {
    const f = setup(),
      value = await f.service.execute(f.c, f.input),
      change = value.g06.alternatives[1]!
    expect(change.contracts).toHaveLength(2)
    expect(change.timeline?.cash.switchOutflow).toMatchObject({
      amount: '6100000',
      currency: 'KRW',
    })
    expect(change.timeline?.periodCost).toMatchObject({
      status: 'calculated',
      value: { amount: '6100000' },
    })
    expect(change.timeline?.changeObligations.hypothetical.amount).toBe('2100000')
    expect(value.actions.recordSelection.allowed).toBe(true)
    expect(value.actions.approveInvestment).toEqual({ allowed: false, reasonCode: 'FORBIDDEN' })
    expect(value.g06.capitalExpenditure.status).toBe('unknown')
  })
  it('다른 고정 지문과 응답 직전 권한 회수는 결과를 반환하지 않습니다', async () => {
    const f = setup()
    await expect(
      f.service.execute(f.c, { ...f.input, fingerprint: 'b'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
    f.tx.currentAccess.requireReadAccess.mockRejectedValue(
      new PlatformError('EVIDENCE_ACCESS_REVOKED'),
    )
    await expect(f.service.execute(f.c, f.input)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
  })
  it('추가 조회 뒤 마지막 snapshot에서 현재 시각을 다시 받아 만료 권리를 차단합니다', async () => {
    const clock = vi
      .fn(() => new Date('2026-01-01T00:00:01Z'))
      .mockReturnValueOnce(new Date('2026-01-01T00:00:00.500Z'))
    const f = setup(clock),
      fixed = await mocks.evaluation()
    mocks.evaluation.mockImplementation(async (c) => {
      if (c.now.getTime() >= Date.parse('2026-01-01T00:00:01Z'))
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return fixed
    })
    await expect(f.service.execute(f.c, f.input)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect(clock).toHaveBeenCalledTimes(2)
  })
  it('명시 clock이 없어도 새 현재 시각으로 만료 권리를 재검사합니다', async () => {
    const f = setup(undefined, true),
      fixed = await mocks.evaluation()
    const expiresAt = f.c.now.getTime() + 500
    vi.useFakeTimers()
    vi.setSystemTime(new Date(expiresAt + 500))
    mocks.evaluation.mockImplementation(async (c) => {
      if (c.now.getTime() >= expiresAt) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return fixed
    })
    try {
      await expect(f.service.execute(f.c, f.input)).rejects.toMatchObject({
        code: 'EVIDENCE_ACCESS_REVOKED',
      })
    } finally {
      vi.useRealTimers()
    }
  })
})
