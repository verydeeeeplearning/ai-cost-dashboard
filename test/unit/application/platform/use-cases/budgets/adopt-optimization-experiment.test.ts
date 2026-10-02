import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { valueOrThrow } from '@/application/errors'
import { AdoptImprovements } from '@/application/use-cases/adopt-improvements'
import { CreateOptimizationExperiment } from '@/application/platform/use-cases/budgets/create-optimization-experiment'
import { ApproveBudgetBaseline } from '@/application/platform/use-cases/budgets/approve-budget-baseline'
import { RevisionWriter } from '@/application/platform/revision-writer'
import { SaveRevision } from '@/application/platform/use-cases/scenarios/save-revision'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { FakeReferenceDataRepository } from '../../../../../support/application'
import { createProjectFakes } from '../../../../../support/platform-project-fakes'

const rules = { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } }
async function fixture() {
  const f = createProjectFakes()
  const scenario = f.seedScenario()
  const saved = await f.unitOfWork.run(async (tx) =>
    f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
  )
  const input = f.state.revisions[0]!.input as ScenarioInput
  const preview = valueOrThrow(
    await new AdoptImprovements({
      referenceData: new FakeReferenceDataRepository(),
      hasher: f.hasher,
    }).preview(input, { mode: 'adopt', rules }),
  )
  const request = {
    baseRevisionId: saved.revision.id,
    name: '채택한 개선안',
    mode: 'adopt' as const,
    experiments: rules,
    expectedInputHash: preview.inputHash,
    expectedPreviewHash: preview.previewHash,
  }
  return { ...f, saved, input, request }
}

describe('서버의 명시적 개선안 채택', () => {
  it('먼저 저장한 다른 편집은 채택 실패 뒤에도 유지하고 채택만 새 근거로 재시도한다', async () => {
    const f = await fixture()
    const edited = {
      ...f.input,
      periods: f.input.periods.map((row) => ({
        ...row,
        employees: String(Number(row.employees) * 2),
      })),
    }
    const saved = await new SaveRevision(f).execute(f.context, f.saved.scenario.id, {
      expectedRevisionId: f.saved.revision.id,
      input: edited,
    })
    const request = { ...f.request, baseRevisionId: saved.revision.id }
    await expect(
      new CreateOptimizationExperiment(f).execute(f.context, request),
    ).rejects.toMatchObject({ code: 'INVALID_SCENARIO' })
    expect(f.state.revisions).toHaveLength(2)
    expect(f.state.revisions.at(-1)?.id).toBe(saved.revision.id)
    expect(f.state.runs).toHaveLength(2)
    const stored = f.state.revisions.at(-1)!.input as ScenarioInput
    const preview = valueOrThrow(
      await new AdoptImprovements({
        referenceData: new FakeReferenceDataRepository(),
        hasher: f.hasher,
      }).preview(stored, { mode: 'adopt', rules }),
    )
    const adopted = await new CreateOptimizationExperiment(f).execute(f.context, {
      ...request,
      expectedInputHash: preview.inputHash,
      expectedPreviewHash: preview.previewHash,
    })
    expect(adopted.run.status).toBe('completed')
    expect(f.state.revisions).toHaveLength(3)
    expect(f.state.runs).toHaveLength(3)
    expect(f.state.revisions.find((row) => row.id === saved.revision.id)?.input).toEqual(stored)
  })

  it('최종 규칙을 새 비교안에 원자로 저장하고 같은 채택 금액의 실행을 만들며 원본과 승인 예산을 유지한다', async () => {
    const f = await fixture()
    const baseline = await new ApproveBudgetBaseline(f).execute(
      f.context,
      f.saved.scenario.projectId,
      { runId: f.saved.run.id, reason: '원본 승인', expectedCurrentBaselineId: null },
    )
    const original = structuredClone(f.state.revisions[0])
    const adopted = await new CreateOptimizationExperiment(f).execute(f.context, f.request)
    const revision = f.state.revisions.find((row) => row.id === adopted.revision.id)
    const run = f.state.runs.find((row) => row.id === adopted.run.id)
    expect(adopted).toMatchObject({
      status: 'calculated',
      run: { status: 'completed' },
      scenario: { forkedFrom: { purpose: 'experiment' } },
    })
    expect(revision?.input).toMatchObject({ schemaVersion: 6, adoptedImprovements: rules })
    expect(Object(revision?.input).workloads).toEqual(f.input.workloads)
    expect(Object(revision?.input).baselineSelection).toEqual(f.input.baselineSelection)
    expect(run?.resultSummary).toMatchObject({
      cumulative: { status: 'calculated', amount: '34800', currency: 'USD' },
    })
    expect(f.state.revisions[0]).toEqual(original)
    expect(f.state.baselines[0]?.id).toBe(baseline.baseline.id)
  })

  it.each(['원본 해시', '미리보기 해시', '최종 규칙'] as const)(
    '기대 검토 근거가 다르면 쓰기 전에 거부한다: %s',
    async (change) => {
      const f = await fixture()
      const request = {
        ...f.request,
        ...(change === '원본 해시' ? { expectedInputHash: '0'.repeat(64) } : {}),
        ...(change === '미리보기 해시' ? { expectedPreviewHash: '0'.repeat(64) } : {}),
        ...(change === '최종 규칙'
          ? { experiments: { contextReduction: { ...rules.contextReduction, reduction: '0.3' } } }
          : {}),
      }
      await expect(
        new CreateOptimizationExperiment(f).execute(f.context, request),
      ).rejects.toMatchObject({
        code: 'INVALID_SCENARIO',
        fieldErrors: [expect.objectContaining({ code: 'STALE_IMPROVEMENT_PREVIEW' })],
      })
      expect(f.state.scenarios).toHaveLength(1)
      expect(f.state.revisions).toHaveLength(1)
      expect(f.state.runs).toHaveLength(1)
    },
  )

  it('빈 규칙은 명시 채택 모드에서도 실험 기본값으로 채우지 않는다', async () => {
    const f = await fixture()
    await expect(
      new CreateOptimizationExperiment(f).execute(f.context, { ...f.request, experiments: {} }),
    ).rejects.toMatchObject({ code: 'INVALID_SCENARIO' })
    expect(f.state.scenarios).toHaveLength(1)
  })

  it.each(['failLatestUpdate', 'failRunInsert'] as const)(
    '개정 CAS나 실행 저장이 실패하면 새 비교안 전체를 롤백한다: %s',
    async (failure) => {
      const f = await fixture()
      const original = structuredClone(f.state)
      f.switches[failure] = true
      await expect(
        new CreateOptimizationExperiment(f).execute(f.context, f.request),
      ).rejects.toThrow()
      expect(f.state).toEqual(original)
    },
  )

  it('계산 실패 실행은 실패 상태로 보관하고 채택 금액이 산정됐다고 반환하지 않는다', async () => {
    const f = await fixture()
    const writer = new RevisionWriter({
      parser: new ScenarioInputParserAdapter(),
      hasher: f.hasher,
      ids: f.ids,
      timer: { nowMs: () => 0 },
      reportBuilder: () => {
        throw new Error('보고 계산 실패')
      },
    })
    const adopted = await new CreateOptimizationExperiment({ ...f, writer }).execute(
      f.context,
      f.request,
    )
    expect(adopted).toMatchObject({ status: 'failed', run: { status: 'failed' } })
    expect(f.state.revisions).toHaveLength(2)
    expect(f.state.runs.at(-1)).toMatchObject({
      status: 'failed',
      resultDocument: null,
      failureCode: 'CALCULATION_ERROR',
    })
    await expect(
      new ApproveBudgetBaseline(f).execute(f.context, f.saved.scenario.projectId, {
        runId: adopted.run.id,
        reason: '실패 실행',
        expectedCurrentBaselineId: null,
      }),
    ).rejects.toMatchObject({ code: 'RUN_FAILED' })
  })

  it('검토 뒤 편집 권한이 회수되면 현재 권한으로 채택을 거부한다', async () => {
    const f = await fixture()
    const actor = f.context.actor
    if (actor.kind !== 'user') throw new Error('사용자가 없다')
    const context = {
      ...f.context,
      actor: {
        ...actor,
        memberships: actor.memberships.map((row) => ({ ...row, roles: ['viewer'] as const })),
      },
    }
    await expect(
      new CreateOptimizationExperiment(f).execute(context, f.request),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.state.revisions).toHaveLength(1)
  })
})
