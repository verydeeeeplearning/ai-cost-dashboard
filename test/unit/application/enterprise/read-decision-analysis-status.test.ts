import { describe, expect, it, vi } from 'vitest'
import { ReadDecisionAnalysisStatus } from '@/application/enterprise/use-cases/read-decision-analysis-status'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'

const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const }
const input = {
  scope,
  caseId: '00000000-0000-4000-8000-000000000501',
  evaluationRunId: '00000000-0000-4000-8000-000000000502',
}
const comparisonId = '00000000-0000-4000-8000-000000000503'
const context = {
  actor: { kind: 'anonymous' as const },
  requestId: 'status-unit',
  now: new Date('2026-10-11T00:00:00.000Z'),
}

/** 이 두 시험은 실제 status 조립만 실행하며 원천 접근의 반환·회수 시점을 제어합니다. */
function fixture() {
  type Dependencies = ConstructorParameters<typeof ReadDecisionAnalysisStatus>[0]
  const fixed = {
    id: input.evaluationRunId,
    document: {
      result: {
        inputManifest: {
          tcaInputs: [{ alternativeRevisionId: 'baseline' }],
          caseInput: { baselineAlternativeRevisionId: 'baseline' },
        },
      },
    },
  }
  const saved = {
    ...scope,
    jobId: 'saved-cost-job',
    state: 'completed',
    input: { comparisonEvaluationRunId: comparisonId },
    result: {
      payloadHash: 'a'.repeat(64),
      output: { analysisKind: 'cost_graphs', document: { fixedPrivateAmount: '1250000' } },
    },
  } as unknown as DecisionAnalysisJobView
  const requireReadAccess = vi.fn(async () => undefined)
  const tx = {
    currentAccess: { requireReadAccess },
    evaluations: { listWorkflowByCase: vi.fn(async () => []) },
    analysisJobs: {
      latest: vi.fn(async (_scope: unknown, selection: { analysisKind: string }) =>
        selection.analysisKind === 'cost_graphs' ? saved.jobId : null,
      ),
    },
  } as unknown as EnterpriseReadPorts
  const readSnapshot = vi.fn(async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>) =>
    work(tx),
  )
  const writeSnapshot = vi.fn()
  const readInSnapshot = vi.fn(async () => fixed)
  const readJob = vi.fn(async () => saved)
  const readModel = vi.fn(async () => null as { policy: { parameters: [] } } | null)
  const requireFixedAccess = vi.fn(async () => undefined)
  const deps = {
    unitOfWork: { readSnapshot, writeSnapshot },
    decisions: {
      readWorkflowEvaluation: vi.fn(async () => fixed),
      readWorkflowEvaluationInSnapshot: readInSnapshot,
    },
    jobs: { read: readJob },
    sensitivity: { readFixed: readModel, requireFixedAccess },
    capabilities: { decision_evaluations: true },
  } as unknown as Dependencies
  return {
    service: new ReadDecisionAnalysisStatus(deps),
    fixed,
    saved,
    readInSnapshot,
    readModel,
    readJob,
    writeSnapshot,
  }
}

describe('분석 status의 전체 현재 권리와 처리 가능 표시', () => {
  it('모델 조회 중 독립 비교 원천 read가 철회되면 합성 status 전체를 거부한다', async () => {
    const f = fixture()
    let withdrawn = false
    f.readInSnapshot.mockImplementation(async (...args: unknown[]) => {
      const selection = args[1] as { evaluationRunId: string }
      if (selection.evaluationRunId === comparisonId && withdrawn)
        throw new PlatformError('FORBIDDEN')
      return f.fixed
    })
    f.readModel.mockImplementation(async () => {
      expect(f.readJob).toHaveBeenCalled()
      withdrawn = true
      return { policy: { parameters: [] } }
    })
    await expect(f.service.execute(context, input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.writeSnapshot).not.toHaveBeenCalled()
  })
  it.each([
    'FORBIDDEN',
    'VALIDATION_BLOCKED',
    'EVIDENCE_ACCESS_REVOKED',
    'VALIDATION_REQUIRED',
  ] as const)(
    'process만 %s로 거부되면 비용 그래프 시작은 막고 기존 고정 결과 read는 유지한다',
    async (code) => {
      const f = fixture()
      f.readInSnapshot.mockImplementation(async (...args: unknown[]) => {
        if (args[4] === 'process') throw new PlatformError(code)
        return f.fixed
      })
      const value = await f.service.execute(context, input)
      expect(value.startAvailable.cost_graphs).toBe(false)
      expect(value.jobs.cost_graphs).toEqual(f.saved)
      expect(f.writeSnapshot).not.toHaveBeenCalled()
    },
  )
})
