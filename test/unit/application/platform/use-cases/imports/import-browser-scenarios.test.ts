import { describe, expect, it, vi } from 'vitest'
import { ImportBrowserScenarios } from '@/application/platform/use-cases/imports/import-browser-scenarios'
import { createProjectFakes } from '../../../../../support/platform-project-fakes'
import { CreateScenario } from '@/application/platform/use-cases/scenarios/create-scenario'
import { syntheticRelease } from '../../../../../support/application'

describe('브라우저 시나리오 가져오기 U54', () => {
  it('버전 1·2를 변환하고, 잘못된 항목과 같은 입력을 항목별로 구분한다', async () => {
    const release = syntheticRelease()
    const f = createProjectFakes(['admin'], {
        ...release,
        workloadSet: { ...release.workloadSet, id: 'enterprise' },
      }),
      project = f.seedProject(),
      useCase = new ImportBrowserScenarios(f)
    const { workloadSetId, ...legacy } = f.input()
    void workloadSetId
    const result = await useCase.execute(f.context, project.id, {
      items: [
        { clientId: 'v1', name: '옛 입력', scenario: { ...legacy, schemaVersion: 1 } },
        {
          clientId: 'v2',
          name: '옛 입력',
          scenario: {
            ...legacy,
            schemaVersion: 2,
            periods: legacy.periods.map((p) => ({ ...p, employees: '5000' })),
          },
        },
        { clientId: 'duplicate', name: '같은 입력', scenario: { ...legacy, schemaVersion: 1 } },
        { clientId: 'bad', name: '잘못된 입력', scenario: { schemaVersion: 99 } },
      ],
    })
    expect(result).toMatchObject({
      created: 2,
      duplicates: 1,
      invalid: 1,
      results: [
        { clientId: 'v1', status: 'created', finalName: '옛 입력' },
        { clientId: 'v2', status: 'created', finalName: '옛 입력 (2)' },
        { clientId: 'duplicate', status: 'duplicate' },
        { clientId: 'bad', status: 'invalid', fieldErrors: expect.any(Array) },
      ],
    })
    expect(
      f.state.revisions.every((rev) => rev.inputSchemaVersion === 3 && rev.source === 'import'),
    ).toBe(true)
  })
  it('대상 프로젝트의 과거 개정에도 같은 입력이 있으면, 중복이다', async () => {
    const f = createProjectFakes(),
      project = f.seedProject()
    const saved = await new CreateScenario(f).execute(f.context, project.id, {
      name: '저장안',
      input: f.input(),
    })
    const result = await new ImportBrowserScenarios(f).execute(f.context, project.id, {
      items: [{ clientId: 'same', name: '다른 이름', scenario: f.input() }],
    })
    expect(result).toMatchObject({
      created: 0,
      duplicates: 1,
      results: [
        {
          status: 'duplicate',
          existingScenarioId: saved.scenario.id,
          revisionId: saved.revision.id,
        },
      ],
    })
  })
  it('잘못된 이름은 해당 항목만 거부한다', async () => {
    const f = createProjectFakes(),
      project = f.seedProject()
    expect(
      await new ImportBrowserScenarios(f).execute(f.context, project.id, {
        items: [
          { clientId: 'valid', name: '유효', scenario: f.input() },
          { clientId: 'empty', name: ' ', scenario: f.input() },
        ],
      }),
    ).toMatchObject({ created: 1, invalid: 1 })
  })
  it('전체 조직 개정 한도를 넘으면, 이번 가져오기의 모든 행을 롤백한다', async () => {
    const f = createProjectFakes(),
      project = f.seedProject()
    f.identity.usage[0] = { ...f.identity.usage[0]!, revisionCount: 1999 }
    const input = f.input()
    await expect(
      new ImportBrowserScenarios(f).execute(f.context, project.id, {
        items: [
          { clientId: '1', name: '첫 항목', scenario: input },
          {
            clientId: '2',
            name: '다른 항목',
            scenario: {
              ...input,
              periods: input.periods.map((p) => ({ ...p, employees: '5000' })),
            },
          },
        ],
      }),
    ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' })
    expect(f.state.revisions).toHaveLength(0)
    expect(f.state.scenarios).toHaveLength(0)
    expect(f.identity.usage[0]!.revisionCount).toBe(1999)
  })
  it.each([0, 51])('항목 수 %s개는 전체를 거부한다', async (count) => {
    const f = createProjectFakes(),
      project = f.seedProject()
    await expect(
      new ImportBrowserScenarios(f).execute(f.context, project.id, {
        items: Array.from({ length: count }, (_, i) => ({
          clientId: String(i),
          name: '항목',
          scenario: f.input(),
        })),
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
  it('같은 클라이언트 항목 ID는 저장 전에 거부한다', async () => {
    const f = createProjectFakes(),
      project = f.seedProject()
    await expect(
      new ImportBrowserScenarios(f).execute(f.context, project.id, {
        items: [
          { clientId: 'same', name: '첫 항목', scenario: f.input() },
          { clientId: 'same', name: '다른 항목', scenario: f.input() },
        ],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(f.state.revisions).toHaveLength(0)
  })
  it('준비 중 저장소 장애는 항목 오류로 바꾸지 않고, 전체 실패로 전달한다', async () => {
    const f = createProjectFakes(),
      project = f.seedProject()
    vi.spyOn(f.writer, 'prepare').mockRejectedValue(new Error('저장소 시험 장애'))
    await expect(
      new ImportBrowserScenarios(f).execute(f.context, project.id, {
        items: [{ clientId: 'valid', name: '항목', scenario: f.input() }],
      }),
    ).rejects.toThrow('저장소 시험 장애')
    expect(f.state.revisions).toHaveLength(0)
    expect(f.identity.usage[0]!.revisionCount).toBe(0)
  })
})
