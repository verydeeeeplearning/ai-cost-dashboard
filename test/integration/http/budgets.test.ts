import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { createProjectHttpFixture } from '../../support/project-http'
import { callRoute } from '../../support/http'
import type { ApproveBaselineDto } from '@/application/platform/dtos/budgets'
import { HTTP_INPUT } from '../../support/project-http'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { AdoptImprovements } from '@/application/use-cases/adopt-improvements'
import { valueOrThrow } from '@/application/errors'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { OptimizationExperimentDto } from '@/application/platform/dtos/budgets'
import type { StoredReportDto } from '@/application/platform/dtos/calculations'

describe('승인 예산 API F1~F5', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f.database.close())
  async function adoptionRequest(baseRevisionId: string) {
    const detail = await f.call('D14', `/api/scenario-revisions/${baseRevisionId}`, {
      revisionId: baseRevisionId,
    })
    const input = (detail.body as { input: ScenarioInput }).input
    const rules = {
      contextReduction: { enabled: true, workloadIds: ['productivity'], reduction: '0.2' },
    }
    const preview = await f.deps.unitOfWork.run(async (tx) =>
      valueOrThrow(
        await new AdoptImprovements({
          referenceData: tx.referenceData,
          hasher: f.deps.hasher,
        }).preview(input, { mode: 'adopt', rules }),
      ),
    )
    return {
      baseRevisionId,
      name: '서버 개선 채택',
      experiments: rules,
      mode: 'adopt' as const,
      expectedInputHash: preview.inputHash,
      expectedPreviewHash: preview.previewHash,
    }
  }

  it('명시 채택 요청의 중복은 같은 개정과 실행을 반환하고 권한 회수 뒤에는 재응답하지 않는다', async () => {
    const project = await f.project()
    const saved = await f.scenario(project.id)
    await f.role('editor')
    const body = await adoptionRequest(saved.revision.id)
    const routes = createBudgetApiRoutes(f.deps)
    const key = randomUUID()
    const send = () =>
      callRoute(routes.F5, f.request('/api/optimization-experiments', 'POST', body, key))
    const first = await send()
    expect(first.status).toBe(201)
    const adopted = first.body as OptimizationExperimentDto
    const revision = await f.call('D14', `/api/scenario-revisions/${adopted.revision.id}`, {
      revisionId: adopted.revision.id,
    })
    expect(revision.body).toMatchObject({
      input: { schemaVersion: 6, adoptedImprovements: body.experiments },
    })
    const stored = (
      await f.call('E3', `/api/calculations/${adopted.run.id}/report`, { runId: adopted.run.id })
    ).body as StoredReportDto
    const original = (
      await f.call('E3', `/api/calculations/${saved.run.id}/report`, { runId: saved.run.id })
    ).body as StoredReportDto
    expect(stored.resultDocument.version).toBe(2)
    expect(stored.resultDocument.scenario.adoptedImprovements).toEqual(body.experiments)
    expect(stored.resultDocument.selected.cumulative).not.toEqual(
      original.resultDocument.selected.cumulative,
    )
    expect(stored.resultDocument.baseline).toEqual(original.resultDocument.baseline)
    const replay = await send()
    expect(replay.status).toBe(201)
    expect(replay.body).toEqual(first.body)
    expect(
      (
        await callRoute(
          routes.F5,
          f.request('/api/optimization-experiments', 'POST', { ...body, name: '다른 채택' }, key),
        )
      ).status,
    ).toBe(409)
    await f.role('viewer')
    expect((await send()).status).toBe(403)
  })

  it.each(['원본 해시 누락', '미리보기 해시 누락', '조작된 해시', '변경된 규칙'] as const)(
    '명시 채택의 기대 근거를 서버에서 검사한다: %s',
    async (change) => {
      const project = await f.project()
      const saved = await f.scenario(project.id)
      const body = await adoptionRequest(saved.revision.id)
      const { expectedInputHash, expectedPreviewHash, ...rest } = body
      const request =
        change === '원본 해시 누락'
          ? { ...rest, expectedPreviewHash }
          : change === '미리보기 해시 누락'
            ? { ...rest, expectedInputHash }
            : change === '조작된 해시'
              ? { ...body, expectedPreviewHash: '0'.repeat(64) }
              : {
                  ...body,
                  experiments: {
                    contextReduction: { ...body.experiments.contextReduction, reduction: '0.3' },
                  },
                }
      const result = await callRoute(
        createBudgetApiRoutes(f.deps).F5,
        f.request('/api/optimization-experiments', 'POST', request),
      )
      expect(result.status).toBe(422)
      expect(
        (await f.call('D7', `/api/projects/${project.id}/scenarios`, { projectId: project.id }))
          .body,
      ).toMatchObject({ items: [expect.objectContaining({ id: saved.scenario.id })] })
    },
  )

  it('원화 표시 승인 금액을 고정하고, 표시 통화가 달라도 계산 통화로 비교한다', async () => {
    const project = await f.project(),
      routes = createBudgetApiRoutes(f.deps)
    const saved = await f.call(
      'D8',
      `/api/projects/${project.id}/scenarios`,
      { projectId: project.id },
      'POST',
      {
        name: '원화 승인안',
        input: { ...HTTP_INPUT, displayCurrency: 'KRW', exchangeRate: '1400' },
      },
    )
    expect(saved.status).toBe(201)
    const runId = (saved.body as { run: { id: string } }).run.id
    const approved = (
      await callRoute(
        routes.F2,
        f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
          runId,
          reason: '환산 금액 승인',
          expectedCurrentBaselineId: null,
        }),
        { projectId: project.id },
      )
    ).body as ApproveBaselineDto
    expect(approved.baseline.snapshot).toMatchObject({
      calculationCurrency: 'USD',
      display: { currency: 'KRW', exchangeRate: '1400', userInput: true },
    })
    const forecast = await f.call(
      'D8',
      `/api/projects/${project.id}/scenarios`,
      { projectId: project.id },
      'POST',
      {
        name: '비용 범위 변경안',
        input: PARITY_SCENARIOS.find(([name]) => name === 'GPU 공유 비용 배분')![1],
      },
    )
    expect(forecast.status).toBe(201)
    const comparison = await callRoute(
      routes.F4,
      f.request(
        `/api/budget-baselines/${approved.baseline.id}/comparison?runId=${(forecast.body as { run: { id: string } }).run.id}`,
      ),
      { baselineId: approved.baseline.id },
    )
    expect(comparison).toMatchObject({
      status: 200,
      body: {
        comparable: true,
        currency: 'USD',
      },
    })
    expect((comparison.body as { cumulative: { baseline: string } }).cumulative.baseline).toBe(
      approved.baseline.snapshot.cumulative,
    )
  })
  it('승인 재전송은 승인 예산 1개만 만들고, 프로젝트 응답도 현재 승인을 포함한다', async () => {
    const project = await f.project(),
      saved = await f.scenario(project.id),
      routes = createBudgetApiRoutes(f.deps),
      key = randomUUID()
    const request = () =>
      f.request(
        `/api/projects/${project.id}/budget-baselines`,
        'POST',
        { runId: saved.run.id, reason: '승인', expectedCurrentBaselineId: null },
        key,
      )
    const first = await callRoute(routes.F2, request(), { projectId: project.id })
    expect(first.status).toBe(201)
    expect(await callRoute(routes.F2, request(), { projectId: project.id })).toMatchObject({
      status: 201,
      body: first.body,
    })
    const list = await callRoute(
      routes.F1,
      f.request(`/api/projects/${project.id}/budget-baselines`),
      { projectId: project.id },
    )
    expect(list.body).toMatchObject({
      current: { status: 'approved' },
      history: [expect.anything()],
    })
    const detail = await f.call('D3', `/api/projects/${project.id}`, { projectId: project.id })
    expect(detail.body).toHaveProperty('currentBaseline.id')
    expect(
      (await f.database.client.query('select count(*)::int as count from budget_baselines')).rows,
    ).toEqual([{ count: 1 }])
  })
  it.each(['admin', 'approver', 'editor', 'viewer'] as const)(
    '%s의 승인 권한과 읽기 권한을 확인한다',
    async (role) => {
      const project = await f.project(),
        saved = await f.scenario(project.id),
        routes = createBudgetApiRoutes(f.deps)
      await f.role(role)
      const response = await callRoute(
        routes.F2,
        f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
          runId: saved.run.id,
          reason: '승인',
          expectedCurrentBaselineId: null,
        }),
        { projectId: project.id },
      )
      expect(response.status).toBe(role === 'admin' || role === 'approver' ? 201 : 403)
      expect(
        (
          await callRoute(routes.F1, f.request(`/api/projects/${project.id}/budget-baselines`), {
            projectId: project.id,
          })
        ).status,
      ).toBe(200)
    },
  )
  it('예상 승인 ID를 생략하거나 빈 사유를 보내면, 422다', async () => {
    const project = await f.project(),
      saved = await f.scenario(project.id),
      routes = createBudgetApiRoutes(f.deps)
    for (const body of [
      { runId: saved.run.id, reason: '승인' },
      { runId: saved.run.id, reason: ' ', expectedCurrentBaselineId: null },
    ])
      expect(
        (
          await callRoute(
            routes.F2,
            f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', body),
            { projectId: project.id },
          )
        ).status,
      ).toBe(422)
  })
  it('대체·비교·철회의 성공 응답과 목록 표시를 확인한다', async () => {
    const project = await f.project(),
      saved = await f.scenario(project.id),
      routes = createBudgetApiRoutes(f.deps)
    const approve = (expectedCurrentBaselineId: string | null) =>
      callRoute(
        routes.F2,
        f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
          runId: saved.run.id,
          reason: '승인',
          expectedCurrentBaselineId,
        }),
        { projectId: project.id },
      )
    const first = (await approve(null)).body as ApproveBaselineDto
    const conflict = await approve(null)
    expect(conflict).toMatchObject({
      status: 409,
      body: {
        code: 'BASELINE_CONFLICT',
        details: { currentBaselineId: first.baseline.id },
      },
    })
    const second = (await approve(first.baseline.id)).body as ApproveBaselineDto
    expect(second.superseded).toMatchObject({
      status: 'superseded',
      supersededBy: second.baseline.id,
    })
    const baselineId = second.baseline.id
    const comparison = await callRoute(
      routes.F4,
      f.request(`/api/budget-baselines/${baselineId}/comparison`),
      { baselineId },
    )
    expect(comparison).toMatchObject({
      status: 200,
      body: {
        comparable: true,
        kind: 'no_change',
        cumulative: { baseline: second.baseline.snapshot.cumulative },
      },
    })
    for (const id of ['D1', 'D3'] as const) {
      const list = await f.call(
        id,
        id === 'D1' ? '/api/projects' : `/api/projects/${project.id}`,
        id === 'D1' ? {} : { projectId: project.id },
      )
      expect(id === 'D1' ? (list.body as { items: unknown[] }).items[0] : list.body).toHaveProperty(
        'currentBaseline.id',
        baselineId,
      )
    }
    expect(
      (await f.call('D7', `/api/projects/${project.id}/scenarios`, { projectId: project.id })).body,
    ).toMatchObject({ items: [{ isBaselineScenario: true }] })
    expect(
      await callRoute(
        routes.F3,
        f.request(`/api/budget-baselines/${baselineId}/withdraw`, 'POST', { reason: '수요 변경' }),
        { baselineId },
      ),
    ).toMatchObject({ status: 200, body: { status: 'withdrawn', withdrawalReason: '수요 변경' } })
    expect(
      (
        await callRoute(routes.F1, f.request(`/api/projects/${project.id}/budget-baselines`), {
          projectId: project.id,
        })
      ).body,
    ).toMatchObject({ current: null })
    expect(
      (await f.call('D7', `/api/projects/${project.id}/scenarios`, { projectId: project.id })).body,
    ).toMatchObject({ items: [{ isBaselineScenario: false }] })
    expect(
      (
        await callRoute(
          routes.F3,
          f.request(`/api/budget-baselines/${baselineId}/withdraw`, 'POST', {
            reason: '다시 철회',
          }),
          { baselineId },
        )
      ).status,
    ).toBe(409)
  })
  it('편집자는 실험을 복제하고, 조회자는 복제할 수 없다', async () => {
    const project = await f.project(),
      saved = await f.scenario(project.id),
      routes = createBudgetApiRoutes(f.deps)
    await f.role('editor')
    const experiment = await callRoute(
      routes.F5,
      f.request('/api/optimization-experiments', 'POST', {
        baseRevisionId: saved.revision.id,
        name: '실험 복제',
        experiments: {},
      }),
    )
    expect(experiment).toMatchObject({
      status: 201,
      body: {
        status: 'calculated',
        pendingInputs: [],
        scenario: { forkedFrom: { purpose: 'experiment' } },
      },
    })
    expect(
      (
        await f.call('D14', `/api/scenario-revisions/${saved.revision.id}`, {
          revisionId: saved.revision.id,
        })
      ).body,
    ).toMatchObject({ input: expect.objectContaining({ releaseId: HTTP_INPUT.releaseId }) })
    await f.role('viewer')
    expect(
      (
        await callRoute(
          routes.F5,
          f.request('/api/optimization-experiments', 'POST', {
            baseRevisionId: saved.revision.id,
            name: '조회자 실험',
            experiments: {},
          }),
        )
      ).status,
    ).toBe(403)
  })
  it('편집자와 조회자는 철회할 수 없고, 예산 승인자는 철회할 수 있다', async () => {
    const project = await f.project(),
      saved = await f.scenario(project.id),
      routes = createBudgetApiRoutes(f.deps)
    const approved = (
      await callRoute(
        routes.F2,
        f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
          runId: saved.run.id,
          reason: '승인',
          expectedCurrentBaselineId: null,
        }),
        { projectId: project.id },
      )
    ).body as ApproveBaselineDto
    const baselineId = approved.baseline.id
    for (const role of ['editor', 'viewer', 'approver'] as const) {
      await f.role(role)
      expect(
        (
          await callRoute(
            routes.F3,
            f.request(`/api/budget-baselines/${baselineId}/withdraw`, 'POST', { reason: '철회' }),
            { baselineId },
          )
        ).status,
      ).toBe(role === 'approver' ? 200 : 403)
    }
  })
  it('미산정 실행을 승인할 수 없고, 비교 금액을 반환하지 않는다', async () => {
    const project = await f.project(),
      saved = await f.scenario(project.id),
      routes = createBudgetApiRoutes(f.deps)
    const approved = (
      await callRoute(
        routes.F2,
        f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
          runId: saved.run.id,
          reason: '승인',
          expectedCurrentBaselineId: null,
        }),
        { projectId: project.id },
      )
    ).body as ApproveBaselineDto
    const incomplete = await f.call(
      'D8',
      `/api/projects/${project.id}/scenarios`,
      { projectId: project.id },
      'POST',
      {
        name: '미산정',
        input: PARITY_SCENARIOS.find(([name]) => name === '미산정 단가')![1],
      },
    )
    expect(incomplete.status).toBe(201)
    const runId = (incomplete.body as { run: { id: string } }).run.id
    expect(
      await callRoute(
        routes.F2,
        f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
          runId,
          reason: '미산정 승인',
          expectedCurrentBaselineId: approved.baseline.id,
        }),
        { projectId: project.id },
      ),
    ).toMatchObject({ status: 422, body: { code: 'RUN_INCOMPLETE' } })
    const comparison = await callRoute(
      routes.F4,
      f.request(`/api/budget-baselines/${approved.baseline.id}/comparison?runId=${runId}`),
      { baselineId: approved.baseline.id },
    )
    expect(comparison).toMatchObject({ status: 200, body: { comparable: false } })
    expect(comparison.body).not.toHaveProperty('cumulative')
  })
})
