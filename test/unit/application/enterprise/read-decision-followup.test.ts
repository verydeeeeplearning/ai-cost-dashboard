import { expect, it, vi } from 'vitest'
import { ReadDecisionFollowup } from '@/application/enterprise/use-cases/read-decision-followup'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { decisionFollowupUiFixture } from '../../../support/decision-followup-ui'
import { uid } from '../../domain/enterprise/decision-fixtures'
import {
  SYNTHETIC_COMPANY_PROFILE_KEY,
  LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY,
} from '@/application/enterprise/dtos/synthetic-company-settings'

const mocked = vi.hoisted(() => ({ evaluation: vi.fn(), plans: vi.fn(), work: vi.fn() }))
vi.mock('@/application/enterprise/use-cases/decisions', () => ({
  EnterpriseDecisions: class {
    readDecisionEvaluationInSnapshot = mocked.evaluation
  },
}))
vi.mock('@/application/enterprise/use-cases/manage-decision-execution', () => ({
  ManageDecisionExecution: class {
    listInSnapshot = mocked.plans
  },
}))
vi.mock('@/application/enterprise/use-cases/manage-decision-work-items', () => ({
  ManageDecisionWorkItems: class {
    listInSnapshot = mocked.work
  },
}))

async function setup(sync = false) {
  const view = await decisionFollowupUiFixture()
  const scope = { organizationId: view.organizationId, dataMode: view.dataMode }
  const input = { scope, caseId: view.caseId, decisionRecordId: view.selection.id }
  const context = {
    actor: { kind: 'anonymous' as const },
    requestId: 'followup-read',
    now: new Date('2026-10-11T00:00:00Z'),
  }
  mocked.evaluation.mockResolvedValue({
    id: view.selection.evaluationRunId,
    caseRevisionId: view.caseRevision.id,
    document: { fingerprint: view.evaluationFingerprint },
  })
  mocked.plans.mockResolvedValue({ items: [] })
  mocked.work.mockResolvedValue({ items: [], coverage: { complete: true }, nextCursor: null })
  const tx = {
    currentAccess: { requireReadAccess: vi.fn(async () => undefined) },
    followupComparisons: {},
    valueAttributions: {},
    costLedgers: { getLedgerRevision: vi.fn(async () => ({ lines: [] })) },
    evidence: { getEvidence: vi.fn() },
    cases: {
      getRevision: async () => view.caseRevision,
      getAlternativeRevision: vi.fn(async () => ({
        changeType: 'api',
        caseRevisionId: view.caseRevision.id,
      })),
      getById: vi.fn(async () => ({ currentRevisionId: view.caseRevision.id, archivedAt: null })),
    },
    evaluations: {
      getDecisionRecord: async () => view.selection,
      getCurrentDecisionRecord: vi.fn(async () => view.selection),
    },
    portfolios: {
      listEvaluations: vi.fn(async () => ({ items: [], nextCursor: null })),
      getRevision: vi.fn(),
    },
  }
  const writeSnapshot = vi.fn(),
    listInSnapshot = vi.fn(async () => ({ items: [] })),
    readInSnapshot = vi.fn(),
    attributions = { listInSnapshot: vi.fn(async () => ({ items: [] })) },
    settings = { readInSnapshot: vi.fn() }
  const service = new ReadDecisionFollowup({
    capabilities: enterpriseCapabilities({ decisions: sync }),
    unitOfWork: {
      readSnapshot: async (work: (ports: typeof tx) => Promise<unknown>) => work(tx),
      writeSnapshot,
    },
    comparisons: { listInSnapshot, readInSnapshot },
    attributions,
    settings,
  } as never)
  return {
    service,
    input,
    context,
    tx,
    view,
    writeSnapshot,
    listInSnapshot,
    readInSnapshot,
    attributions,
    settings,
  }
}

it('고정 선택의 빈 실행·관측을 두 snapshot에서 읽고 GET은 쓰지 않습니다', async () => {
  const f = await setup(),
    result = await f.service.execute(f.context, f.input)
  expect(result.selection).toEqual(f.view.selection)
  expect(result.executionPlans).toEqual([])
  expect(result.comparisons).toEqual({ selected: null, candidates: [] })
  expect(f.listInSnapshot).toHaveBeenCalledTimes(2)
  expect(f.writeSnapshot).not.toHaveBeenCalled()
  expect(result.valueAttributions).toEqual([])
  expect(f.attributions.listInSnapshot).not.toHaveBeenCalled()
})

it('현재 API 선택과 쓰기 권한이 있을 때만 합성 갱신을 제시하고 재선택 뒤에는 숨깁니다', async () => {
  const f = await setup(true)
  expect((await f.service.execute(f.context, f.input)).syntheticSyncProfileKey).toBe(
    SYNTHETIC_COMPANY_PROFILE_KEY,
  )
  f.tx.evaluations.getCurrentDecisionRecord.mockResolvedValue({ ...f.view.selection, id: uid(779) })
  expect((await f.service.execute(f.context, f.input)).syntheticSyncProfileKey).toBeNull()
  f.tx.evaluations.getCurrentDecisionRecord.mockResolvedValue(f.view.selection)
  f.tx.currentAccess.requireReadAccess.mockImplementation(async (...args: unknown[]) => {
    if ((args[0] as { action: string }).action === 'enterprise.write')
      throw new PlatformError('FORBIDDEN')
  })
  expect((await f.service.execute(f.context, f.input)).syntheticSyncProfileKey).toBeNull()
  expect(f.writeSnapshot).not.toHaveBeenCalled()
})

it('선택한 비교의 가치 귀속만 같은 snapshot에서 읽고 현재 검토 변화는 응답을 중단합니다', async () => {
  const f = await setup()
  const comparison = {
    id: uid(990),
    payloadHash: 'a'.repeat(64),
    decisionRecordId: f.view.selection.id,
    evaluationRunId: f.view.selection.evaluationRunId,
    evaluationFingerprint: f.view.evaluationFingerprint,
    caseRevisionId: f.view.caseRevision.id,
    selection: { adjustedPlanLedgerRevisionId: null },
  }
  f.readInSnapshot.mockResolvedValue({ document: comparison, currentRestrictions: [] })
  f.attributions.listInSnapshot
    .mockResolvedValueOnce({ items: [] })
    .mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
  await expect(
    f.service.execute(f.context, { ...f.input, comparisonId: comparison.id }),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(f.attributions.listInSnapshot).toHaveBeenCalledWith(
    f.context,
    f.input.scope,
    { caseId: f.input.caseId, comparisonId: comparison.id },
    f.tx.valueAttributions,
  )
})

it.each([LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY, SYNTHETIC_COMPANY_PROFILE_KEY])(
  '%s 고정 비교의 사용료 계획은 실제 E02 profile key로 읽고 권리 회수 뒤 금액을 반환하지 않습니다',
  async (profileKey) => {
    const f = await setup(),
      evidenceId = uid(991),
      ledgerId = uid(992)
    const comparison = {
      ...f.input.scope,
      id: uid(990),
      caseId: f.input.caseId,
      decisionRecordId: f.view.selection.id,
      evaluationRunId: f.view.selection.evaluationRunId,
      evaluationFingerprint: f.view.evaluationFingerprint,
      caseRevisionId: f.view.caseRevision.id,
      selection: { adjustedPlanLedgerRevisionId: ledgerId },
    }
    f.readInSnapshot.mockResolvedValue({ document: comparison, currentRestrictions: [] })
    f.tx.costLedgers.getLedgerRevision.mockResolvedValue({
      lines: [
        { tags: ['SYNTHETIC_USAGE_PLAN'], sourceLineKey: `company-usage-plan:${evidenceId}` },
      ],
    } as never)
    f.tx.evidence.getEvidence.mockResolvedValue({
      method: 'synthetic-company-fixed-execution-configuration/1',
      measurementBoundary: JSON.stringify({ profileKey }),
    })
    const plan = {
      partialScope: 'model_api_usage_only',
      declaredAt: '2026-03-01T00:00:00Z',
      currency: 'USD',
      monthlyAmount: '1200',
    }
    f.settings.readInSnapshot.mockResolvedValue({
      evidenceRevisionId: evidenceId,
      evidenceHash: 'a'.repeat(64),
      settings: {
        preparedAt: '2026-10-10T00:00:00Z',
        profile: { usagePlan: plan, commercial: { period: f.view.caseRevision.period } },
      },
    })
    const input = { ...f.input, comparisonId: comparison.id }
    expect(await f.service.execute(f.context, input)).toMatchObject({
      usagePlanBasis: {
        ...plan,
        adoptedAt: '2026-10-10T00:00:00Z',
        sourceEvidenceRevisionId: evidenceId,
        sourceEvidenceHash: 'a'.repeat(64),
        ledgerRevisionId: ledgerId,
        syntheticDependency: true,
      },
    })
    expect(f.settings.readInSnapshot).toHaveBeenCalledTimes(2)
    expect(f.settings.readInSnapshot).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ profileKey }),
      expect.anything(),
    )
    expect(f.writeSnapshot).not.toHaveBeenCalled()
    f.settings.readInSnapshot.mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(f.service.execute(f.context, input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  },
)

it('응답 직전 권한 회수는 이전 snapshot 내용을 반환하지 않습니다', async () => {
  const f = await setup()
  f.tx.currentAccess.requireReadAccess
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
  await expect(f.service.execute(f.context, f.input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
})

it('다른 선택에 속하는 명시 비교를 끼워 넣을 수 없습니다', async () => {
  const f = await setup()
  f.readInSnapshot.mockResolvedValue({
    document: { decisionRecordId: uid(999) },
    currentRestrictions: [],
  })
  await expect(
    f.service.execute(f.context, { ...f.input, comparisonId: uid(998) }),
  ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
})

it('두 snapshot 사이에 관측 상태가 바뀌면 혼합 화면을 반환하지 않습니다', async () => {
  const f = await setup()
  mocked.work
    .mockResolvedValueOnce({ items: [], coverage: { complete: true }, nextCursor: null })
    .mockResolvedValueOnce({ items: [], coverage: { complete: false }, nextCursor: null })
  await expect(f.service.execute(f.context, f.input)).rejects.toMatchObject({
    code: 'STALE_REVISION',
  })
})

it('투자 후보에만 포함되고 선택되지 않은 대안의 승인은 가져오지 않습니다', async () => {
  const f = await setup()
  f.tx.portfolios.listEvaluations.mockResolvedValue({
    items: [{ id: uid(501), portfolioRevisionId: uid(502) }],
    nextCursor: null,
  } as never)
  f.tx.portfolios.getRevision.mockResolvedValue({
    entityId: uid(503),
    selectedChoiceIds: [],
    choices: [
      {
        id: uid(504),
        caseRevisionId: f.view.caseRevision.id,
        alternativeRevisionId: f.view.selection.selectedAlternativeRevisionId,
        evaluationRunId: f.view.selection.evaluationRunId,
        evaluationFingerprint: f.view.evaluationFingerprint,
      },
    ],
  })
  expect((await f.service.execute(f.context, f.input)).investments).toEqual([])
})
