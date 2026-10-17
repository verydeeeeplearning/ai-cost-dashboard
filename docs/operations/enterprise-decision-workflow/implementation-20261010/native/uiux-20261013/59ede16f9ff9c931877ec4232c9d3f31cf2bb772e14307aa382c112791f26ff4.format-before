import { describe, expect, it, vi } from 'vitest'
import { ReadDecisionEvaluationOptions } from '@/application/enterprise/use-cases/read-decision-evaluation-options'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { PlatformError } from '@/application/platform/platform-errors'
import { uid } from '../../domain/enterprise/decision-fixtures'
import type { DecisionEvaluationOptionCandidate } from '@/application/enterprise/dtos/decision-evaluation-options'

const access = vi.hoisted(() => ({ legacy: vi.fn(), workflow: vi.fn(), supply: vi.fn() }))
vi.mock('@/application/enterprise/use-cases/decisions', () => ({
  EnterpriseDecisions: class {
    readDecisionEvaluationInSnapshot = access.legacy
    readWorkflowEvaluationInSnapshot = access.workflow
    readSupplyChainEvaluationInSnapshot = access.supply
  },
}))
const formats = [
  'ai-cost-dashboard/decision-evaluation',
  'ai-cost-dashboard/decision-workflow-evaluation',
  'ai-cost-dashboard/token-supply-chain-evaluation',
] as const

function setup(dataMode: 'demo' | 'customer' = 'demo') {
  const scope = { organizationId: uid(100), dataMode }
  const caseId = uid(3),
    caseRevisionId = uid(4),
    alternativeRevisionId = uid(5)
  const candidate: DecisionEvaluationOptionCandidate = {
    ...scope,
    id: uid(6),
    caseRevisionId,
    createdAt: '2026-10-01T00:00:00.000Z',
    format: formats[0],
    version: 1,
  }
  const document = {
    format: formats[0],
    version: 1,
    engineVersion: 'fixed-engine',
    fingerprint: 'a'.repeat(64),
  }
  for (const reader of Object.values(access))
    reader.mockReset().mockResolvedValue({ ...candidate, document })
  const period = {
    start: '2026-10-01T00:00:00Z',
    end: '2026-11-01T00:00:00Z',
    timeZone: 'Asia/Seoul',
  }
  const tx = {
    currentAccess: { requireReadAccess: vi.fn().mockResolvedValue(undefined) },
    evaluations: {
      listDecisionEvaluationOptions: vi
        .fn()
        .mockResolvedValue({ items: [candidate], nextCursor: null }),
    },
    cases: {
      getById: vi.fn().mockResolvedValue({ ...scope, id: caseId, currentRevisionId: uid(9) }),
      getRevision: vi.fn().mockResolvedValue({
        ...scope,
        id: caseRevisionId,
        entityId: caseId,
        name: '평가 당시 이름',
        period,
        currency: 'KRW',
      }),
      listAlternativeRevisions: vi
        .fn()
        .mockResolvedValue([
          { ...scope, id: alternativeRevisionId, caseRevisionId, name: '평가 당시 대안', period },
        ]),
    },
  }
  const readSnapshot = vi.fn(async (work: (ports: typeof tx) => Promise<unknown>) => work(tx))
  const run = vi.fn(),
    audit = vi.fn()
  const service = new ReadDecisionEvaluationOptions({
    unitOfWork: { readSnapshot, run },
    capabilities: enterpriseCapabilities({ decisions: true, decision_evaluations: true }),
    requestNow: () => new Date('2026-10-13T00:00:00Z'),
  } as never)
  const context = {
    actor: { kind: 'anonymous' as const },
    requestId: 'evaluation-options',
    now: new Date('2026-10-13T00:00:00Z'),
  }
  return {
    scope,
    caseId,
    caseRevisionId,
    alternativeRevisionId,
    candidate,
    document,
    tx,
    readSnapshot,
    run,
    audit,
    read: () => service.read(context, { scope, caseId }),
  }
}

describe('고정 평가 선택 목록의 이름과 현재 권리', () => {
  it.each(['demo', 'customer'] as const)(
    '%s 모드의 고정 개정 이름과 원래 지문을 읽으며 사건을 쓰지 않습니다',
    async (mode) => {
      const f = setup(mode)
      const result = await f.read()
      expect(result.items[0]).toMatchObject({
        evaluationRunId: f.candidate.id,
        evaluationFingerprint: f.document.fingerprint,
        caseRevisionId: f.caseRevisionId,
        caseName: '평가 당시 이름',
        sourceState: 'readable',
        alternatives: [
          { alternativeRevisionId: f.alternativeRevisionId, alternativeName: '평가 당시 대안' },
        ],
      })
      expect(f.readSnapshot).toHaveBeenCalledTimes(2)
      expect(access.legacy).toHaveBeenCalledTimes(2)
      expect(f.run).not.toHaveBeenCalled()
    },
  )

  it('반환 직전 비선택 대안의 근거 접근이 회수되면 이름을 반환하지 않습니다', async () => {
    const f = setup()
    access.legacy.mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(f.read()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    access.legacy
      .mockReset()
      .mockResolvedValueOnce({ ...f.candidate, document: f.document })
      .mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(f.read()).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it.each([
    { format: 'unknown/private-label', version: 1 },
    { format: formats[0], version: 999 },
  ])('안전하게 해석할 수 없는 형식·버전은 전체 목록을 거절합니다: %j', async (unsupported) => {
    const f = setup()
    f.tx.evaluations.listDecisionEvaluationOptions.mockResolvedValue({
      items: [{ ...f.candidate, ...unsupported }],
      nextCursor: null,
    })
    await expect(f.read()).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(access.legacy).not.toHaveBeenCalled()
  })

  it('평가 참조와 요청 자료 모드가 다르면 고정 이름을 노출하지 않습니다', async () => {
    const f = setup()
    f.tx.evaluations.listDecisionEvaluationOptions.mockResolvedValue({
      items: [{ ...f.candidate, dataMode: 'customer' }],
      nextCursor: null,
    })
    await expect(f.read()).rejects.toBeInstanceOf(PlatformError)
  })

  it('다른 안건 소속의 개정을 이름으로 대체하지 않습니다', async () => {
    const f = setup()
    f.tx.cases.getRevision.mockResolvedValue({
      ...f.scope,
      id: f.caseRevisionId,
      entityId: uid(80),
      name: '비공개 이름',
    } as never)
    await expect(f.read()).rejects.toBeInstanceOf(PlatformError)
  })

  it.each(formats)(
    '지원 형식 %s의 기존 전용 접근 검사를 두 snapshot에서 실행합니다',
    async (format) => {
      const f = setup()
      f.tx.evaluations.listDecisionEvaluationOptions.mockResolvedValue({
        items: [{ ...f.candidate, format }],
        nextCursor: null,
      })
      const selected =
        format === formats[0]
          ? access.legacy
          : format === formats[1]
            ? access.workflow
            : access.supply
      selected.mockResolvedValue({ ...f.candidate, document: { ...f.document, format } })
      const result = await f.read()
      expect(result.items[0]).toMatchObject({
        format,
        evaluationFingerprint: f.document.fingerprint,
      })
      expect(selected).toHaveBeenCalledTimes(2)
      expect(f.readSnapshot).toHaveBeenCalledTimes(2)
    },
  )
})
