import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  CreateStoredComparison,
  type CreateStoredComparisonRequest,
} from '@/application/platform/use-cases/comparisons/create-stored-comparison'
import { syntheticScenario } from '../../../../support/application'
import { createProjectFakes } from '../../../../support/platform-project-fakes'

type Request = CreateStoredComparisonRequest & { readonly runIds: string[] }

async function setup() {
  const f = createProjectFakes()
  const project = f.seedProject()
  const save = async (input: ScenarioInput) => {
    const scenario = f.seedScenario(project)
    return f.unitOfWork.run(async (tx) =>
      f.writer.write(f.context, scenario, await f.writer.prepare({ input }, tx, null), tx),
    )
  }
  const base = await save(syntheticScenario())
  const mix = await save(
    syntheticScenario({ selection: { ...syntheticScenario().baselineSelection } }),
  )
  const create = new CreateStoredComparison({
    unitOfWork: f.unitOfWork,
    ids: f.ids,
    hasher: f.hasher,
  })
  const request = {
    projectId: project.id,
    kind: 'deployment_options' as const,
    baselineRunId: base.run.id,
    runIds: [base.run.id, mix.run.id],
  }
  return { ...f, project, base, mix, create, request }
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    return error as { code: string; details?: { issues?: readonly { code: string }[] } }
  }
  throw new Error('거부하지 않았다.')
}

describe('저장 비교 생성(UC21, 3-5)', () => {
  it('선택 조합만 다른 실행의 업무별 차이와 참조 fingerprint를 저장하고, 공백 이름은 이름 없음으로 저장한다', async () => {
    // Arrange
    const f = await setup()

    // Act
    const result = await f.create.execute(f.context, { ...f.request, title: '   ' })

    // Assert
    expect(result.title).toBeNull()
    expect(result.result.targets[0]!.dimensions).toEqual(['selection'])
    expect(result.result.targets[0]!.workloads.map((row) => row.workloadId)).toEqual(
      expect.arrayContaining(['chat', 'analysis', 'agent']),
    )
    expect(result.referenceFingerprints.map((row) => row.runId)).toEqual(f.request.runIds)
    expect(f.state.comparisons).toHaveLength(1)
    expect(f.identity.auditEvents.map((event) => event.action)).toContain('comparison.created')
  })

  it.each([
    ['실행이 1개', (r: Request) => ({ ...r, runIds: r.runIds.slice(0, 1) })],
    [
      '실행이 11개',
      (r: Request) => ({
        ...r,
        runIds: [...r.runIds, ...Array.from({ length: 9 }, () => randomUUID())],
      }),
    ],
    ['같은 실행 중복', (r: Request) => ({ ...r, runIds: [r.runIds[0]!, r.runIds[0]!] })],
    ['기준 실행 누락', (r: Request) => ({ ...r, baselineRunId: randomUUID() })],
    ['121자 이름', (r: Request) => ({ ...r, title: '가'.repeat(121) })],
  ])('%s이면 VALIDATION_FAILED이고 저장하지 않는다', async (_, change) => {
    // Arrange
    const f = await setup()

    // Act
    const error = await codeOf(
      f.create.execute(f.context, change({ ...f.request, runIds: [...f.request.runIds] })),
    )

    // Assert
    expect(error.code).toBe('VALIDATION_FAILED')
    expect(f.state.comparisons).toHaveLength(0)
  })

  it('미완료 결과의 실행은 INCOMPLETE_RESULT로 거부한다', async () => {
    // Arrange
    const f = await setup()
    f.state.runs = f.state.runs.map((run) =>
      run.id === f.mix.run.id ? { ...run, completeness: 'incomplete' as const } : run,
    )

    // Act
    const error = await codeOf(f.create.execute(f.context, f.request))

    // Assert
    expect(error.details?.issues?.map((issue) => issue.code)).toContain('INCOMPLETE_RESULT')
  })

  it('없는 실행이나 다른 프로젝트의 실행은 NOT_FOUND다', async () => {
    // Arrange
    const f = await setup()
    const other = f.seedProject()
    const foreign = f.seedScenario(other)
    const saved = await f.unitOfWork.run(async (tx) =>
      f.writer.write(
        f.context,
        foreign,
        await f.writer.prepare({ input: syntheticScenario() }, tx, null),
        tx,
      ),
    )

    // Act
    const error = await codeOf(
      f.create.execute(f.context, {
        ...f.request,
        runIds: [f.base.run.id, saved.run.id],
      }),
    )

    // Assert
    expect(error.code).toBe('NOT_FOUND')
  })
})
