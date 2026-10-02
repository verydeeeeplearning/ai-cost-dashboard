import { describe, expect, it } from 'vitest'
import { ApproveBudgetBaseline } from '@/application/platform/use-cases/budgets/approve-budget-baseline'
import { WithdrawBudgetBaseline } from '@/application/platform/use-cases/budgets/withdraw-budget-baseline'
import { ListBudgetBaselines } from '@/application/platform/use-cases/budgets/list-budget-baselines'
import { CompareForecast } from '@/application/platform/use-cases/budgets/compare-forecast'
import { CreateOptimizationExperiment } from '@/application/platform/use-cases/budgets/create-optimization-experiment'
import { SaveRevision } from '@/application/platform/use-cases/scenarios/save-revision'
import { GetProject } from '@/application/platform/use-cases/projects/get-project'
import { ListScenarios } from '@/application/platform/use-cases/scenarios/list-scenarios'
import {
  createProjectFakes,
  PROJECT_OTHER_ORG,
} from '../../../../../support/platform-project-fakes'
import { releaseWithRentalSoftwareFee } from '../../../../../support/application'
import { hardwareScenario } from '../../../../../support/hardware-options'
import type { ScopedRelease } from '@/application/reference-data/reference-release'

async function setup(release?: ScopedRelease) {
  const f = createProjectFakes(['admin'], release),
    scenario = f.seedScenario()
  const saved = await f.unitOfWork.run(async (tx) =>
    f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
  )
  const approve = new ApproveBudgetBaseline(f)
  const request = { runId: saved.run.id, reason: '도입 승인', expectedCurrentBaselineId: null }
  return { ...f, scenario, saved, approve, request }
}
describe('승인 예산 유스케이스 U43~U47', () => {
  it('완전한 실행의 금액을 승인하고, 대체 때 감사 기록 2개와 이전 승인 참조를 남긴다', async () => {
    const f = await setup()
    const first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const second = await f.approve.execute(f.context, f.scenario.projectId, {
      ...f.request,
      expectedCurrentBaselineId: first.baseline.id,
      reason: '예산 대체',
    })
    expect(second.superseded).toMatchObject({
      id: first.baseline.id,
      status: 'superseded',
      supersededBy: second.baseline.id,
    })
    expect(second.baseline).toMatchObject({
      status: 'approved',
      previousBaselineId: first.baseline.id,
      snapshot: first.baseline.snapshot,
    })
    expect(
      f.identity.auditEvents
        .slice(-2)
        .map((row) => row.action)
        .sort(),
    ).toEqual(['budget_baseline.approved', 'budget_baseline.superseded'])
  })
  it('대체할 때 이전 행의 UPDATE를 새 행 INSERT보다 먼저 요청한다', async () => {
    const f = await setup(),
      order: string[] = []
    const first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const unitOfWork = {
      run: <T>(work: Parameters<typeof f.unitOfWork.run<T>>[0]) =>
        f.unitOfWork.run((tx) =>
          work({
            ...tx,
            baselines: {
              ...tx.baselines,
              updateTransition: async (row) => {
                order.push('update')
                return tx.baselines.updateTransition(row)
              },
              insert: async (row) => {
                order.push('insert')
                await tx.baselines.insert(row)
              },
            },
          }),
        ),
    }
    await new ApproveBudgetBaseline({ ...f, unitOfWork }).execute(f.context, f.scenario.projectId, {
      ...f.request,
      expectedCurrentBaselineId: first.baseline.id,
    })
    expect(order).toEqual(['update', 'insert'])
  })
  it('예상 이전 승인 ID가 다르면, 현재 ID를 포함한 BASELINE_CONFLICT다', async () => {
    const f = await setup(),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    await expect(
      f.approve.execute(f.context, f.scenario.projectId, f.request),
    ).rejects.toMatchObject({
      code: 'BASELINE_CONFLICT',
      details: { currentBaselineId: first.baseline.id },
    })
    expect(f.state.baselines).toHaveLength(1)
  })
  it('새 승인 저장이 실패하면, 이전 승인의 대체와 감사 기록도 롤백한다', async () => {
    const f = await setup(),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request),
      count = f.identity.auditEvents.length
    f.switches.failBaselineInsert = true
    await expect(
      f.approve.execute(f.context, f.scenario.projectId, {
        ...f.request,
        expectedCurrentBaselineId: first.baseline.id,
      }),
    ).rejects.toThrow()
    expect(f.state.baselines[0]!.status).toBe('approved')
    expect(f.state.baselines).toHaveLength(1)
    expect(f.identity.auditEvents).toHaveLength(count)
  })
  it.each(['failed', 'incomplete'] as const)('%s 실행을 승인하지 않는다', async (kind) => {
    const f = await setup()
    f.state.runs[0] = {
      ...f.state.runs[0]!,
      ...(kind === 'failed'
        ? { status: 'failed' as const }
        : { completeness: 'incomplete' as const }),
    }
    await expect(
      f.approve.execute(f.context, f.scenario.projectId, f.request),
    ).rejects.toMatchObject({ code: kind === 'failed' ? 'RUN_FAILED' : 'RUN_INCOMPLETE' })
    expect(f.state.baselines).toHaveLength(0)
  })
  it('다른 조직이나 다른 프로젝트의 실행은 404다', async () => {
    const f = await setup(),
      other = f.seedProject()
    await expect(f.approve.execute(f.context, other.id, f.request)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    const context = {
      ...f.context,
      actor: {
        ...f.context.actor,
        kind: 'user' as const,
        userId: f.context.actor.kind === 'user' ? f.context.actor.userId : '',
        verifiedEmail: null,
        platformRoles: [],
        memberships: [{ organizationId: PROJECT_OTHER_ORG, roles: ['admin'] as const }],
      },
    }
    await expect(f.approve.execute(context, f.scenario.projectId, f.request)).rejects.toMatchObject(
      { code: 'NOT_FOUND' },
    )
  })
  it('철회 뒤 현재 승인 예산은 없으며, 사유와 금액 이력은 유지한다', async () => {
    const f = await setup(),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const withdrawn = await new WithdrawBudgetBaseline(f.unitOfWork).execute(
      f.context,
      first.baseline.id,
      ' 수요 감소 ',
    )
    expect(withdrawn).toMatchObject({
      status: 'withdrawn',
      withdrawalReason: '수요 감소',
      snapshot: first.baseline.snapshot,
    })
    expect(
      await new ListBudgetBaselines(f.unitOfWork).execute(f.context, f.scenario.projectId),
    ).toMatchObject({ current: null, history: [{ status: 'withdrawn' }] })
  })
  it('전망 실행을 생략하면, 승인 시나리오의 최신 개정 실행을 사용한다', async () => {
    const f = await setup(),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const saved = await new SaveRevision(f).execute(f.context, f.scenario.id, {
      expectedRevisionId: f.saved.revision.id,
      input: {
        ...f.input(),
        periods: f.input().periods.map((period) => ({ ...period, employees: '5000' })),
      },
    })
    const result = await new CompareForecast(f.unitOfWork).execute(f.context, first.baseline.id)
    expect(result).toMatchObject({
      comparable: true,
      kind: 'assumption_change',
      forecast: { id: saved.run.id, revision: { id: saved.revision.id, number: 2 } },
    })
    if (!result.comparable) throw new Error('비교할 수 있어야 한다')
    expect(result.cumulative.baseline).toBe(first.baseline.snapshot.cumulative)
  })
  it('프로젝트와 시나리오 목록은 현재 승인과 철회를 반영한다', async () => {
    const f = await setup(),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    expect(
      await new GetProject(f.unitOfWork).execute(f.context, f.scenario.projectId),
    ).toMatchObject({ currentBaseline: { id: first.baseline.id } })
    expect(
      await new ListScenarios(f.unitOfWork).execute(f.context, f.scenario.projectId, {
        status: 'active',
        limit: 50,
      }),
    ).toMatchObject({ items: [{ isBaselineScenario: true }] })
    await new WithdrawBudgetBaseline(f.unitOfWork).execute(f.context, first.baseline.id, '철회')
    expect(
      await new GetProject(f.unitOfWork).execute(f.context, f.scenario.projectId),
    ).toMatchObject({ currentBaseline: null })
  })
  it('이력 제한 밖의 현재 승인 예산도 별도로 조회한다', async () => {
    const f = await setup(),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const unitOfWork = {
      run: <T>(work: Parameters<typeof f.unitOfWork.run<T>>[0]) =>
        f.unitOfWork.run((tx) =>
          work({
            ...tx,
            baselines: { ...tx.baselines, listByProject: async () => [] },
          }),
        ),
    }
    expect(
      await new ListBudgetBaselines(unitOfWork).execute(f.context, f.scenario.projectId),
    ).toMatchObject({
      current: { id: first.baseline.id },
      history: [],
    })
  })
  it('승인 뒤 실행 결과가 달라져도 비교 기준 금액은 승인 스냅숏이다', async () => {
    const f = await setup(),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const run = f.state.runs[0]!
    f.state.runs[0] = { ...run, resultDocument: { ...Object(run.resultDocument), selected: null } }
    const comparison = await new CompareForecast(f.unitOfWork).execute(f.context, first.baseline.id)
    expect(comparison.comparable).toBe(true)
    if (comparison.comparable)
      expect(comparison.cumulative.baseline).toBe(first.baseline.snapshot.cumulative)
  })
  it('실험 복제는 원본과 승인 예산을 바꾸지 않고, 준비되지 않은 입력을 반환한다', async () => {
    const f = await setup(),
      approved = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const original = structuredClone(f.state.revisions[0])
    const result = await new CreateOptimizationExperiment(f).execute(f.context, {
      baseRevisionId: f.saved.revision.id,
      name: '컨텍스트 실험',
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '' } },
    })
    expect(result).toMatchObject({
      status: 'needs_input',
      pendingInputs: [{ experiment: 'context_reduction' }],
      scenario: { forkedFrom: { purpose: 'experiment' } },
    })
    expect(f.state.revisions[0]).toEqual(original)
    expect(f.state.baselines[0]!.id).toBe(approved.baseline.id)
    await expect(
      new CreateOptimizationExperiment(f).execute(f.context, {
        baseRevisionId: f.saved.revision.id,
        name: '컨텍스트 실험',
        experiments: {},
      }),
    ).rejects.toMatchObject({ code: 'SCENARIO_NAME_TAKEN' })
  })
  it('모드를 생략한 유효한 실험 저장은 미리보기만 보관하고 일반 실행과 승인 금액을 바꾸지 않는다', async () => {
    const f = await setup()
    const approved = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const original = structuredClone(f.state.revisions[0])
    const result = await new CreateOptimizationExperiment(f).execute(f.context, {
      baseRevisionId: f.saved.revision.id,
      name: '미채택 문맥 미리보기',
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } },
    })
    const revision = f.state.revisions.find((row) => row.id === result.revision.id)
    const run = f.state.runs.find((row) => row.id === result.run.id)
    expect(revision?.input).toMatchObject({
      experiments: { contextReduction: { reduction: '0.2' } },
    })
    expect(Object(revision?.input).adoptedImprovements).toBeUndefined()
    expect(run?.resultSummary).toEqual(f.state.runs[0]?.resultSummary)
    expect(f.state.revisions[0]).toEqual(original)
    expect(f.state.baselines[0]?.id).toBe(approved.baseline.id)
  })
  it('형식 4 개정본에서 만든 실험 시나리오도 같은 스냅숏으로 실험 설정을 검사하고, 계산한다', async () => {
    const f = createProjectFakes(),
      scenario = f.seedScenario()
    const base = await f.unitOfWork.run(async (tx) =>
      f.writer.write(
        f.context,
        scenario,
        await f.writer.prepare({ input: hardwareScenario() }, tx),
        tx,
      ),
    )
    const result = await new CreateOptimizationExperiment(f).execute(f.context, {
      baseRevisionId: base.revision.id,
      name: '하드웨어 대안 실험',
      experiments: {
        contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.25' },
      },
    })
    expect(result).toMatchObject({
      status: 'calculated',
      pendingInputs: [],
      run: { status: 'completed' },
      scenario: { forkedFrom: { purpose: 'experiment' } },
    })
  })
  it('최신 개정에 실행이 없으면, 다른 개정의 실행으로 대신 비교하지 않는다', async () => {
    const f = await setup(),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    f.state.scenarios[0] = { ...f.state.scenarios[0]!, latestRevisionId: null }
    await expect(
      new CompareForecast(f.unitOfWork).execute(f.context, first.baseline.id),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
  it('비용 범위 변경은 업무·대안 이름과 바뀐 비용 항목을 반환한다', async () => {
    const f = await setup(releaseWithRentalSoftwareFee()),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const saved = await new SaveRevision(f).execute(f.context, f.scenario.id, {
      expectedRevisionId: f.saved.revision.id,
      input: { ...f.input(), selection: { ...f.input().selection, chat: 'gpu-rental' } },
    })
    const comparison = await new CompareForecast(f.unitOfWork).execute(
      f.context,
      first.baseline.id,
      saved.run.id,
    )
    expect(comparison).toMatchObject({
      comparable: true,
      notes: [
        {
          code: 'COST_SCOPE_CHANGED',
          details: {
            changes: expect.arrayContaining([
              expect.objectContaining({
                workloadId: 'chat',
                workloadName: '업무 chat',
                baselineOptionName: 'API api-basic',
                forecastOptionName: 'GPU 임대',
                components: expect.arrayContaining(['software']),
              }),
            ]),
          },
        },
      ],
    })
  })
  it('최신 전망 실행이 실패하면, 이전 실행을 대신 사용하지 않고 비교 차단 사유를 반환한다', async () => {
    const f = await setup(),
      first = await f.approve.execute(f.context, f.scenario.projectId, f.request)
    const saved = await new SaveRevision(f).execute(f.context, f.scenario.id, {
      expectedRevisionId: f.saved.revision.id,
      input: {
        ...f.input(),
        periods: f.input().periods.map((p) => ({ ...p, employees: '10000' })),
      },
    })
    const index = f.state.runs.findIndex((run) => run.id === saved.run.id)
    f.state.runs[index] = {
      ...f.state.runs[index]!,
      status: 'failed',
      completeness: null,
      resultSummary: null,
      resultDocument: null,
      comparisonBasis: null,
    }
    expect(
      await new CompareForecast(f.unitOfWork).execute(f.context, first.baseline.id),
    ).toMatchObject({
      comparable: false,
      forecast: { id: saved.run.id, status: 'failed' },
      issues: [{ code: 'INCOMPLETE_RESULT' }],
    })
  })
})
