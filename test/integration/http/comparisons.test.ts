import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SaveResultDto } from '@/application/platform/dtos/projects'
import { createProjectHttpFixture, HTTP_INPUT } from '../../support/project-http'
import { SECOND_ORG_ID, USER_ID } from '../../support/platform-db'

/** 기본 시나리오의 선택 조합을 기준안 조합으로 바꾼 입력이다. 수요 가정은 같고 선택 조합만 다르다. */
const BASELINE_MIX_INPUT = { ...HTTP_INPUT, selection: { ...HTTP_INPUT.baselineSelection } }
/** 1년 차 직원 수를 바꾼 입력이다. 선택 조합은 같고 수요 가정이 다르다. */
const MORE_EMPLOYEES_INPUT = {
  ...HTTP_INPUT,
  periods: HTTP_INPUT.periods.map((period, index) =>
    index === 0 ? { ...period, employees: String(Number(period.employees) + 100) } : period,
  ),
}

describe('저장 비교 HTTP API J1~J4(3-5)', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f.database.close())

  async function scenarioWith(projectId: string, name: string, input: unknown) {
    const r = await f.call('D8', `/api/projects/${projectId}/scenarios`, { projectId }, 'POST', {
      name,
      input,
    })
    expect(r.status).toBe(201)
    return r.body as SaveResultDto
  }
  const create = (body: Record<string, unknown>, key?: string) =>
    f.call('J1', '/api/comparisons', {}, 'POST', body, key)

  it('선택 조합만 다른 실행을 deployment_options로 저장하고, 같은 요청의 재전송은 같은 비교를 반환한다', async () => {
    // Arrange
    expect(HTTP_INPUT.selection).not.toEqual(HTTP_INPUT.baselineSelection)
    const project = await f.project()
    const base = await f.scenario(project.id)
    const mix = await scenarioWith(project.id, '기준안 조합', BASELINE_MIX_INPUT)
    const body = {
      projectId: project.id,
      kind: 'deployment_options',
      baselineRunId: base.run.id,
      runIds: [base.run.id, mix.run.id],
      title: '배포 방식 비교',
    }

    // Act
    const created = await create(body, 'comparison-key-1')
    const replayed = await create(body, 'comparison-key-1')

    // Assert
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({
      projectId: project.id,
      kind: 'deployment_options',
      title: '배포 방식 비교',
      baselineRunId: base.run.id,
      runs: [
        { runId: base.run.id, position: 0, isBaseline: true, scenarioName: '기본안' },
        { runId: mix.run.id, position: 1, isBaseline: false, scenarioName: '기준안 조합' },
      ],
      result: {
        currency: 'USD',
        targets: [{ runId: mix.run.id, dimensions: ['selection'] }],
      },
      resultHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
    expect(replayed.body).toEqual(created.body)
  })

  it('저장한 비교를 단건과 목록으로 조회하고, 종류로 거른다', async () => {
    // Arrange
    const project = await f.project()
    const base = await f.scenario(project.id)
    const more = await scenarioWith(project.id, '직원 증가', MORE_EMPLOYEES_INPUT)
    const created = await create({
      projectId: project.id,
      kind: 'assumption_change',
      baselineRunId: base.run.id,
      runIds: [base.run.id, more.run.id],
    })
    const id = (created.body as { id: string }).id

    // Act
    const detail = await f.call('J2', `/api/comparisons/${id}`, { comparisonId: id })
    const list = await f.call('J3', `/api/projects/${project.id}/comparisons`, {
      projectId: project.id,
    })
    const filtered = await f.call(
      'J3',
      `/api/projects/${project.id}/comparisons?kind=price_refresh`,
      { projectId: project.id },
    )

    // Assert
    expect(created.status).toBe(201)
    expect(detail.body).toEqual(created.body)
    expect(list.body).toMatchObject({
      items: [{ id, kind: 'assumption_change', runCount: 2 }],
      nextCursor: null,
    })
    expect(filtered.body).toMatchObject({ items: [] })
  })

  it('요청한 종류와 실제 변경이 다르면 422 KIND_MISMATCH이고, 실행 수·기준 실행 조건을 확인한다', async () => {
    // Arrange
    const project = await f.project()
    const base = await f.scenario(project.id)
    const more = await scenarioWith(project.id, '직원 증가', MORE_EMPLOYEES_INPUT)

    // Act
    const mismatch = await create({
      projectId: project.id,
      kind: 'price_refresh',
      baselineRunId: base.run.id,
      runIds: [base.run.id, more.run.id],
    })
    const single = await create({
      projectId: project.id,
      kind: 'assumption_change',
      baselineRunId: base.run.id,
      runIds: [base.run.id],
    })
    const missingBaseline = await create({
      projectId: project.id,
      kind: 'assumption_change',
      baselineRunId: base.run.id,
      runIds: [more.run.id, more.run.id],
    })

    // Assert
    expect(mismatch.status).toBe(422)
    expect(mismatch.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: {
        issues: [
          expect.objectContaining({
            code: 'KIND_MISMATCH',
            details: expect.objectContaining({ actual: 'assumption_change' }),
          }),
        ],
      },
    })
    expect(single.status).toBe(422)
    expect(missingBaseline.status).toBe(422)
  })

  it('다른 프로젝트의 실행은 404이고, 조회자는 비교를 읽지만 저장할 수 없다', async () => {
    // Arrange
    const project = await f.project()
    const other = await f.project()
    const base = await f.scenario(project.id)
    const foreign = await f.scenario(other.id)
    const more = await scenarioWith(project.id, '직원 증가', MORE_EMPLOYEES_INPUT)
    const created = await create({
      projectId: project.id,
      kind: 'assumption_change',
      baselineRunId: base.run.id,
      runIds: [base.run.id, more.run.id],
    })
    const id = (created.body as { id: string }).id

    // Act
    const crossProject = await create({
      projectId: project.id,
      kind: 'assumption_change',
      baselineRunId: base.run.id,
      runIds: [base.run.id, foreign.run.id],
    })
    await f.role('viewer')
    const viewerRead = await f.call('J2', `/api/comparisons/${id}`, { comparisonId: id })
    const viewerCreate = await create({
      projectId: project.id,
      kind: 'assumption_change',
      baselineRunId: base.run.id,
      runIds: [base.run.id, more.run.id],
    })

    // Assert
    expect(crossProject.status).toBe(404)
    expect(viewerRead.status).toBe(200)
    expect(viewerCreate.status).toBe(403)
  })

  it('다른 조직의 구성원에게는 비교의 존재를 알리지 않는다', async () => {
    // Arrange
    const project = await f.project()
    const base = await f.scenario(project.id)
    const more = await scenarioWith(project.id, '직원 증가', MORE_EMPLOYEES_INPUT)
    const created = await create({
      projectId: project.id,
      kind: 'assumption_change',
      baselineRunId: base.run.id,
      runIds: [base.run.id, more.run.id],
    })
    const id = (created.body as { id: string }).id
    f.setActor({
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [{ organizationId: SECOND_ORG_ID, roles: ['admin'] }],
      platformRoles: [],
    })

    // Act
    const detail = await f.call('J2', `/api/comparisons/${id}`, { comparisonId: id })
    const list = await f.call('J3', `/api/projects/${project.id}/comparisons`, {
      projectId: project.id,
    })

    // Assert
    expect(detail.status).toBe(404)
    expect(list.status).toBe(404)
  })

  it('J4는 현재 공개 버전과 같은 가격 버전의 개정본에 가격 변경 알림을 만들지 않는다', async () => {
    // Arrange
    const project = await f.project()
    await f.scenario(project.id)

    // Act
    const updates = await f.call('J4', `/api/projects/${project.id}/price-updates`, {
      projectId: project.id,
    })

    // Assert
    expect(updates.status).toBe(200)
    expect(updates.body).toMatchObject({
      currentReleaseId: '2026-06-workbook',
      items: [],
    })
  })
})
