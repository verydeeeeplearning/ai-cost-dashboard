import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID } from '../../support/platform-db'
import { RevisionWriter } from '@/application/platform/revision-writer'
import { CreateScenario } from '@/application/platform/use-cases/scenarios/create-scenario'
import { HTTP_INPUT, HTTP_NOW } from '../../support/project-http'
import { USER_ID } from '../../support/platform-db'

describe('저장 계산 HTTP API E1~E5', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => {
    await f.database.close()
  })
  it('실패 실행의 보고서·파일은 409이고, 재시도는 새 실행을 만든다', async () => {
    const p = await f.project()
    const writer = new RevisionWriter({
      ...f.deps,
      reportBuilder: () => {
        throw new Error('시험 계산 실패')
      },
    })
    const actor = {
      kind: 'user' as const,
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [{ organizationId: ORG_ID, roles: ['admin'] as const }],
      platformRoles: [],
    }
    const failed = await new CreateScenario({
      unitOfWork: f.deps.unitOfWork,
      ids: f.deps.ids,
      writer,
    }).execute({ actor, now: HTTP_NOW, requestId: 'failed-http' }, p.id, {
      name: '실패안',
      input: HTTP_INPUT,
    })
    expect(
      (await f.call('E3', `/api/calculations/${failed.run.id}/report`, { runId: failed.run.id }))
        .status,
    ).toBe(409)
    expect(
      (
        await f.call('E4', `/api/calculations/${failed.run.id}/export?format=json`, {
          runId: failed.run.id,
        })
      ).body,
    ).toMatchObject({ code: 'RUN_FAILED' })
    expect(
      (
        await f.call('E5', `/api/organizations/${ORG_ID}/calculation-failures`, {
          organizationId: ORG_ID,
        })
      ).body,
    ).toMatchObject({
      items: [{ run: { failureCode: 'CALCULATION_ERROR' }, scenario: { name: '실패안' } }],
    })
    const retry = await f.call('E1', '/api/calculations', {}, 'POST', {
      scenarioRevisionId: failed.revision.id,
    })
    expect(retry.status).toBe(201)
    expect(retry.body).toMatchObject({ status: 'completed' })
    expect(retry.headers.get('server-timing')).toMatch(/^calc;dur=\d+$/)
  })
  it('재사용·상태·보고서·실패 목록은 명세의 상태와 구조를 반환한다', async () => {
    const p = await f.project()
    const saved = await f.scenario(p.id)
    expect(
      (
        await f.call('E1', '/api/calculations', {}, 'POST', {
          scenarioRevisionId: saved.revision.id,
        })
      ).status,
    ).toBe(200)
    expect(
      (await f.call('E2', `/api/calculations/${saved.run.id}`, { runId: saved.run.id })).body,
    ).toMatchObject({
      id: saved.run.id,
      resultDocument: { format: 'ai-cost-dashboard/result' },
      durationMs: expect.any(Number),
    })
    expect(
      (await f.call('E3', `/api/calculations/${saved.run.id}/report`, { runId: saved.run.id }))
        .body,
    ).toMatchObject({ project: { id: p.id }, revision: { number: 1 } })
    expect(
      (
        await f.call('E5', `/api/organizations/${ORG_ID}/calculation-failures`, {
          organizationId: ORG_ID,
        })
      ).body,
    ).toEqual({ items: [], nextCursor: null })
  })
  it('E4 파일은 원문과 파일 이름, 다운로드 머리글을 유지한다', async () => {
    const p = await f.project()
    const saved = await f.scenario(p.id)
    for (const format of ['json', 'csv']) {
      const response = await f.handlers.E4(
        f.request(`/api/calculations/${saved.run.id}/export?format=${format}`),
        { params: Promise.resolve({ runId: saved.run.id }) },
      )
      expect(response.status).toBe(200)
      expect(response.headers.get('content-disposition')).toBe(
        `attachment; filename="ai-cost-${saved.run.calculationKey}.${format}"`,
      )
      expect(response.headers.get('cache-control')).toBe('no-store')
      const text = await response.text()
      if (format === 'json') {
        expect(JSON.parse(text)).toMatchObject({ format: 'ai-cost-dashboard/result' })
        expect(text).toContain('\n  "record"')
      } else expect(text).toContain('선택 조합 누적 합계')
    }
    expect(
      (
        await f.call('E4', `/api/calculations/${saved.run.id}/export?format=xml`, {
          runId: saved.run.id,
        })
      ).status,
    ).toBe(422)
  })
  it('잘못된 엔진과 릴리스, 조회자의 재계산을 거부한다', async () => {
    const p = await f.project()
    const saved = await f.scenario(p.id)
    expect(
      (
        await f.call('E1', '/api/calculations', {}, 'POST', {
          scenarioRevisionId: saved.revision.id,
          engineVersion: 'old',
        })
      ).body,
    ).toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    expect(
      (
        await f.call('E1', '/api/calculations', {}, 'POST', {
          scenarioRevisionId: saved.revision.id,
          releaseId: 'changed',
        })
      ).body,
    ).toMatchObject({ code: 'VALIDATION_FAILED' })
    await f.role('viewer')
    expect(
      (
        await f.call('E1', '/api/calculations', {}, 'POST', {
          scenarioRevisionId: saved.revision.id,
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await f.call('E5', `/api/organizations/${ORG_ID}/calculation-failures`, {
          organizationId: ORG_ID,
        })
      ).status,
    ).toBe(403)
  })
})
