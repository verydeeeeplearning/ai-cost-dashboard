import { describe, expect, it } from 'vitest'
import { CreateScenario } from '@/application/platform/use-cases/scenarios/create-scenario'
import { GetScenario } from '@/application/platform/use-cases/scenarios/get-scenario'
import { RenameScenario } from '@/application/platform/use-cases/scenarios/rename-scenario'
import { ListScenarios } from '@/application/platform/use-cases/scenarios/list-scenarios'
import { SaveRevision } from '@/application/platform/use-cases/scenarios/save-revision'
import { GetRevision } from '@/application/platform/use-cases/scenarios/get-revision'
import { ListRevisions } from '@/application/platform/use-cases/scenarios/list-revisions'
import { ForkScenario } from '@/application/platform/use-cases/scenarios/fork-scenario'
import { ArchiveScenario } from '@/application/platform/use-cases/scenarios/archive-scenario'
import { RestoreScenario } from '@/application/platform/use-cases/scenarios/restore-scenario'
import { ApplyApiCandidate } from '@/application/use-cases/apply-api-candidate'
import { releaseWithPrices, price } from '../../../../../support/concrete-api'
import { FakeReferenceDataRepository } from '../../../../../support/application'
import {
  createProjectFakes,
  PROJECT_OTHER_ORG,
} from '../../../../../support/platform-project-fakes'

function setup(release?: Parameters<typeof createProjectFakes>[1]) {
  const f = createProjectFakes(['admin'], release)
  const project = f.seedProject()
  const create = new CreateScenario({ unitOfWork: f.unitOfWork, ids: f.ids, writer: f.writer })
  const save = new SaveRevision({ unitOfWork: f.unitOfWork, writer: f.writer })
  const fork = new ForkScenario({ unitOfWork: f.unitOfWork, ids: f.ids, writer: f.writer })
  return { ...f, project, create, save, fork }
}

describe('시나리오와 개정본 유스케이스', () => {
  it('신모델 비교는 원래 개정·실행을 보존한 별도 시나리오로 저장하고 제출 금액은 받지 않는다', async () => {
    const release = releaseWithPrices()
    const next = {
      ...release,
      releaseId: 'next-release',
      options: release.options.map((row) =>
        row.kind === 'api' && row.id === 'api-balanced'
          ? {
              ...row,
              priceSelection: {
                ...row.priceSelection!,
                revisions: [
                  price('next-input', 'Groq', 'input_token', '0.02'),
                  price('next-output', 'Groq', 'output_token', '0.1'),
                ],
              },
            }
          : row,
      ),
    }
    const f = setup([release, next])
    const saved = await f.create.execute(f.context, f.project.id, {
      name: '원본',
      input: f.input(),
    })
    const applied = await new ApplyApiCandidate({
      hasher: f.hasher,
      referenceData: new FakeReferenceDataRepository(release, next),
    }).execute(saved.revision.input, {
      workloadId: 'chat',
      modelId: 'alpha',
      sourceOptionId: 'api-balanced',
      priceRevisionId: 'next-input',
      releaseId: next.releaseId,
      valuationDate: '2026-10-02',
    })
    if (!applied.ok) throw new Error('후보 적용 실패')
    const originalRun = f.state.runs.find((row) => row.id === saved.run.id)
    const result = await f.fork.execute(f.context, {
      sourceRevisionId: saved.revision.id,
      purpose: 'price_refresh',
      name: '모델 비교',
      referenceReleaseId: next.releaseId,
      comparisonInput: applied.value.input,
    })
    expect(result.scenario.id).not.toBe(saved.scenario.id)
    expect(result.scenario.forkedFrom).toMatchObject({ revisionId: saved.revision.id })
    expect(result.revision.input).toEqual(applied.value.input)
    expect(result.run.status).toBe('completed')
    expect(f.state.runs.find((row) => row.id === saved.run.id)).toEqual(originalRun)
    expect(f.state.scenarios.find((row) => row.id === saved.scenario.id)?.latestRevisionId).toBe(
      saved.revision.id,
    )
    await expect(
      f.fork.execute(f.context, {
        sourceRevisionId: saved.revision.id,
        purpose: 'copy',
        name: '잘못된 비교',
        referenceReleaseId: next.releaseId,
        comparisonInput: applied.value.input,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
  it('보관과 복원 반복은 감사 기록을 늘리지 않고, 잘못된 목록 조건을 거부한다', async () => {
    const f = setup()
    const first = await f.create.execute(f.context, f.project.id, {
      name: '계획',
      input: f.input(),
    })
    await new RestoreScenario(f.unitOfWork).execute(f.context, first.scenario.id)
    await new ArchiveScenario(f.unitOfWork).execute(f.context, first.scenario.id)
    await new ArchiveScenario(f.unitOfWork).execute(f.context, first.scenario.id)
    expect(
      f.identity.auditEvents.filter((event) => event.action === 'scenario.archived'),
    ).toHaveLength(1)
    await expect(
      new ListScenarios(f.unitOfWork).execute(f.context, f.project.id, {
        purpose: 'invalid' as 'copy',
        limit: 50,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(
      new GetRevision(f.unitOfWork).execute(f.context, f.ids.next()),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('조회자는 개정 이력을 읽지만, 이름 변경과 개정 저장은 거부된다', async () => {
    const f = setup()
    const first = await f.create.execute(f.context, f.project.id, {
      name: '계획',
      input: f.input(),
    })
    f.identity.memberships[0] = { ...f.identity.memberships[0]!, roles: ['viewer'] }
    const context = {
      ...f.context,
      actor: {
        ...f.context.actor,
        kind: 'user' as const,
        userId: first.revision.createdBy.id,
        verifiedEmail: 'owner@example.com',
        memberships: [{ organizationId: f.project.organizationId, roles: ['viewer'] as const }],
        platformRoles: [],
      },
    }
    expect(await new GetRevision(f.unitOfWork).latest(context, first.scenario.id)).toMatchObject({
      id: first.revision.id,
    })
    await expect(
      new RenameScenario(f.unitOfWork).execute(context, first.scenario.id, '새 이름'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      f.save.execute(context, first.scenario.id, {
        expectedRevisionId: first.revision.id,
        input: f.input(),
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('수치 표기만 다른 입력도 변경 없는 저장이고, 복제 목적을 목록 조건에 적용한다', async () => {
    const f = setup()
    const input = f.input()
    const first = await f.create.execute(f.context, f.project.id, { name: '계획', input })
    const same = await f.save.execute(f.context, first.scenario.id, {
      expectedRevisionId: first.revision.id,
      input: {
        ...input,
        periods: input.periods.map((period) => ({
          ...period,
          employees: `${Number(period.employees)}.00`,
        })),
      },
      client: { engineVersion: first.run.engineVersion, calculationKey: first.run.calculationKey! },
    })
    expect(same).toMatchObject({ unchanged: true, matchesClient: true })
    await f.fork.execute(f.context, {
      sourceRevisionId: first.revision.id,
      purpose: 'experiment',
      name: '실험안',
    })
    expect(
      (
        await new ListScenarios(f.unitOfWork).execute(f.context, f.project.id, {
          purpose: 'experiment',
          limit: 50,
        })
      ).items,
    ).toEqual([
      expect.objectContaining({
        name: '실험안',
        forkedFrom: {
          purpose: 'experiment',
          revisionId: first.revision.id,
          scenarioId: first.scenario.id,
        },
      }),
    ])
  })

  it('시나리오와 1번 개정본, 계산을 만들고, 상세와 목록을 조회한다', async () => {
    const f = setup()
    const result = await f.create.execute(f.context, f.project.id, {
      name: ' 기본 계획 ',
      input: f.input(),
    })
    expect(result).toMatchObject({
      unchanged: false,
      matchesClient: null,
      scenario: { name: '기본 계획', isBaselineScenario: false },
      revision: { number: 1, parentRevisionId: null, changes: [] },
      run: { status: 'completed' },
    })
    expect(
      await new GetScenario(f.unitOfWork).execute(f.context, result.scenario.id),
    ).toMatchObject({ latestRevision: { id: result.revision.id } })
    const list = await new ListScenarios(f.unitOfWork).execute(f.context, f.project.id, {
      limit: 50,
    })
    expect(list.items).toHaveLength(1)
    expect(f.identity.auditEvents.at(-1)).toMatchObject({
      action: 'scenario.created',
      afterRevisionId: result.revision.id,
    })
  })

  it('같은 입력은 새 개정본을 만들지 않고, 다른 입력은 부모 개정과 차이를 기록한다', async () => {
    const f = setup()
    const first = await f.create.execute(f.context, f.project.id, {
      name: '계획',
      input: f.input(),
    })
    const unchanged = await f.save.execute(f.context, first.scenario.id, {
      expectedRevisionId: first.revision.id,
      input: f.input(),
    })
    expect(unchanged).toMatchObject({ unchanged: true, revision: { id: first.revision.id } })
    expect(f.state.revisions).toHaveLength(1)
    const input = f.input()
    const changed = await f.save.execute(f.context, first.scenario.id, {
      expectedRevisionId: first.revision.id,
      input: {
        ...input,
        periods: input.periods.map((period, index) =>
          index === 0 ? { ...period, employees: String(Number(period.employees) + 1) } : period,
        ),
      },
    })
    expect(changed.revision).toMatchObject({ number: 2, parentRevisionId: first.revision.id })
    expect(changed.revision.changes.some((field) => field.path.includes('employees'))).toBe(true)
    expect(
      (
        await new ListRevisions(f.unitOfWork).execute(f.context, first.scenario.id, { limit: 50 })
      ).items.map((row) => row.number),
    ).toEqual([2, 1])
    expect(await new GetRevision(f.unitOfWork).execute(f.context, first.revision.id)).toMatchObject(
      { number: 1, runs: [expect.objectContaining({ id: first.run.id })] },
    )
  })

  it('예상 개정이 다르면, 최신 개정의 ID와 작성자를 포함한 충돌이다', async () => {
    const f = setup()
    const first = await f.create.execute(f.context, f.project.id, {
      name: '계획',
      input: f.input(),
    })
    await expect(
      f.save.execute(f.context, first.scenario.id, {
        expectedRevisionId: f.ids.next(),
        input: f.input(),
      }),
    ).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
      details: {
        latestRevisionId: first.revision.id,
        latestRevisionNumber: 1,
        savedBy: { displayName: '작성자' },
      },
    })
    expect(f.state.revisions).toHaveLength(1)
  })

  it('보관 뒤 개정본과 실행을 읽을 수 있고, 새 개정 저장은 거부한다', async () => {
    const f = setup()
    const first = await f.create.execute(f.context, f.project.id, {
      name: '계획',
      input: f.input(),
    })
    await new ArchiveScenario(f.unitOfWork).execute(f.context, first.scenario.id)
    expect(await new GetRevision(f.unitOfWork).execute(f.context, first.revision.id)).toMatchObject(
      {
        scenario: { status: 'archived' },
        runs: [expect.objectContaining({ status: 'completed' })],
      },
    )
    await expect(
      f.save.execute(f.context, first.scenario.id, {
        expectedRevisionId: first.revision.id,
        input: f.input(),
      }),
    ).rejects.toMatchObject({ code: 'SCENARIO_ARCHIVED' })
    expect(
      await new RestoreScenario(f.unitOfWork).execute(f.context, first.scenario.id),
    ).toMatchObject({ status: 'active' })
  })

  it('활성 이름 충돌을 생성과 변경, 복원에서 같은 오류로 거부한다', async () => {
    const f = setup()
    const first = await f.create.execute(f.context, f.project.id, {
      name: '계획',
      input: f.input(),
    })
    await expect(
      f.create.execute(f.context, f.project.id, { name: ' 계획 ', input: f.input() }),
    ).rejects.toMatchObject({ code: 'SCENARIO_NAME_TAKEN' })
    const second = await f.create.execute(f.context, f.project.id, {
      name: '대안',
      input: f.input(),
    })
    await expect(
      new RenameScenario(f.unitOfWork).execute(f.context, second.scenario.id, '계획'),
    ).rejects.toMatchObject({ code: 'SCENARIO_NAME_TAKEN' })
    await new ArchiveScenario(f.unitOfWork).execute(f.context, first.scenario.id)
    await new RenameScenario(f.unitOfWork).execute(f.context, second.scenario.id, '계획')
    await expect(
      new RestoreScenario(f.unitOfWork).execute(f.context, first.scenario.id),
    ).rejects.toMatchObject({ code: 'SCENARIO_NAME_TAKEN' })
  })

  it('다른 조직의 프로젝트로는 복제할 수 없고, 보관한 원본은 활성 대상에 복제할 수 있다', async () => {
    const f = setup()
    const first = await f.create.execute(f.context, f.project.id, {
      name: '계획',
      input: f.input(),
    })
    const other = { ...f.project, id: f.ids.next(), organizationId: PROJECT_OTHER_ORG }
    f.state.projects.push(other)
    await expect(
      f.fork.execute(f.context, {
        sourceRevisionId: first.revision.id,
        targetProjectId: other.id,
        purpose: 'copy',
        name: '복제',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await new ArchiveScenario(f.unitOfWork).execute(f.context, first.scenario.id)
    const copied = await f.fork.execute(f.context, {
      sourceRevisionId: first.revision.id,
      purpose: 'copy',
      name: '복제',
    })
    expect(copied.scenario).toMatchObject({
      forkedFrom: { scenarioId: first.scenario.id, revisionId: first.revision.id, purpose: 'copy' },
    })
    expect(copied.revision.input).toEqual(first.revision.input)
    expect(copied.revision.id).not.toBe(first.revision.id)
    expect(f.identity.auditEvents.at(-1)).toMatchObject({
      action: 'scenario.forked',
      beforeRevisionId: first.revision.id,
    })
  })

  it('가격 갱신 복제는 다른 릴리스가 필요하다', async () => {
    const f = setup()
    const first = await f.create.execute(f.context, f.project.id, {
      name: '계획',
      input: f.input(),
    })
    await expect(
      f.fork.execute(f.context, {
        sourceRevisionId: first.revision.id,
        purpose: 'price_refresh',
        referenceReleaseId: 'synthetic-release',
        name: '가격 갱신',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('시나리오 한도와 보관한 프로젝트의 저장 제한을 확인한다', async () => {
    const f = setup()
    for (let index = 0; index < 100; index++) f.seedScenario(f.project)
    await expect(
      f.create.execute(f.context, f.project.id, { name: '초과', input: f.input() }),
    ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' })
    const archived = setup()
    archived.state.projects[0] = { ...archived.project, status: 'archived' }
    await expect(
      archived.create.execute(archived.context, archived.project.id, {
        name: '계획',
        input: archived.input(),
      }),
    ).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' })
  })
})
