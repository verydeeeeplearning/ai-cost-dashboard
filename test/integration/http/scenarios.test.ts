import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SaveResultDto } from '@/application/platform/dtos/projects'
import { createProjectHttpFixture, HTTP_INPUT } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import { createOrganizationApiRoutes } from '@/infrastructure/http/routes/organization-api'
import { callRoute } from '../../support/http'

describe('시나리오와 개정본 HTTP API D7~D17', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => {
    await f.database.close()
  })
  it('시나리오·개정·계산 조회는 다른 조직의 ID를 모두 404로 처리한다', async () => {
    f.setActor({
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [
        { organizationId: SECOND_ORG_ID, roles: ['admin'] },
        { organizationId: ORG_ID, roles: ['admin'] },
      ],
      platformRoles: [],
    })
    const created = await f.call('D2', '/api/projects', {}, 'POST', {
      organizationId: SECOND_ORG_ID,
      name: '다른 조직',
      defaultCurrency: 'USD',
    })
    const projectId = (created.body as { id: string }).id
    const saved = await f.scenario(projectId)
    expect(saved.run.id).toBeTruthy()
    f.setActor({
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
      platformRoles: [],
    })
    expect(
      (await f.call('D9', `/api/scenarios/${saved.scenario.id}`, { scenarioId: saved.scenario.id }))
        .status,
    ).toBe(404)
    expect(
      (
        await f.call('D14', `/api/scenario-revisions/${saved.revision.id}`, {
          revisionId: saved.revision.id,
        })
      ).status,
    ).toBe(404)
    expect(
      (await f.call('E2', `/api/calculations/${saved.run.id}`, { runId: saved.run.id })).status,
    ).toBe(404)
  })

  it('조회자 저장·복제를 거부하고, 경로와 원본 시나리오가 다른 복제도 거부한다', async () => {
    const p = await f.project()
    const saved = await f.scenario(p.id)
    const other = await f.scenario(p.id, '다른 안')
    expect(
      (
        await f.call(
          'D15',
          `/api/scenarios/${other.scenario.id}/fork`,
          { scenarioId: other.scenario.id },
          'POST',
          { sourceRevisionId: saved.revision.id, purpose: 'copy', name: '잘못된 복제' },
        )
      ).status,
    ).toBe(404)
    await f.role('viewer')
    expect(
      (
        await f.call('D8', `/api/projects/${p.id}/scenarios`, { projectId: p.id }, 'POST', {
          name: '조회자 저장',
          input: HTTP_INPUT,
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await f.call(
          'D11',
          `/api/scenarios/${saved.scenario.id}/revisions`,
          { scenarioId: saved.scenario.id },
          'POST',
          { expectedRevisionId: saved.revision.id, input: HTTP_INPUT },
        )
      ).status,
    ).toBe(403)
  })
  it('동일 멱등 요청은 시나리오를 1개만 만들고, 계산 시간을 반환한다', async () => {
    const p = await f.project()
    const key = randomUUID()
    const args = [
      'D8',
      `/api/projects/${p.id}/scenarios`,
      { projectId: p.id },
      'POST',
      { name: '기본안', input: HTTP_INPUT },
      key,
    ] as const
    const first = await f.call(...args)
    const retry = await f.call(...args)
    expect(first.status).toBe(201)
    expect(retry.body).toEqual(first.body)
    expect(first.headers.get('server-timing')).toMatch(/^calc;dur=\d+$/)
    const count = await f.database.client.query<{ count: number }>(
      'select count(*)::integer as count from scenarios',
    )
    expect(count.rows[0]?.count).toBe(1)
  })
  it('D7, D9, D10, D12, D13, D14는 목록·상세·개정 이력을 반환한다', async () => {
    const p = await f.project()
    const saved = await f.scenario(p.id)
    expect(
      (await f.call('D7', `/api/projects/${p.id}/scenarios`, { projectId: p.id })).body,
    ).toMatchObject({ items: [{ id: saved.scenario.id, isBaselineScenario: false }] })
    expect(
      (await f.call('D9', `/api/scenarios/${saved.scenario.id}`, { scenarioId: saved.scenario.id }))
        .body,
    ).toMatchObject({ latestRevision: { number: 1 } })
    expect(
      (
        await f.call(
          'D10',
          `/api/scenarios/${saved.scenario.id}`,
          { scenarioId: saved.scenario.id },
          'PATCH',
          { name: '변경안' },
        )
      ).body,
    ).toMatchObject({ name: '변경안' })
    expect(
      (
        await f.call('D12', `/api/scenarios/${saved.scenario.id}/revisions`, {
          scenarioId: saved.scenario.id,
        })
      ).body,
    ).toMatchObject({ items: [{ id: saved.revision.id }] })
    expect(
      (
        await f.call('D13', `/api/scenarios/${saved.scenario.id}/revisions/${saved.revision.id}`, {
          scenarioId: saved.scenario.id,
          revisionId: saved.revision.id,
        })
      ).body,
    ).toMatchObject({ input: saved.revision.input })
    expect(
      (
        await f.call('D14', `/api/scenario-revisions/${saved.revision.id}`, {
          revisionId: saved.revision.id,
        })
      ).body,
    ).toMatchObject({ runs: [{ id: saved.run.id }] })
    expect(
      (
        await f.call('D13', `/api/scenarios/${randomUUID()}/revisions/${saved.revision.id}`, {
          scenarioId: randomUUID(),
          revisionId: saved.revision.id,
        })
      ).status,
    ).toBe(404)
  })
  it('새 개정은 201, 변경 없음은 200이고, 충돌은 최신 개정 정보를 포함한다', async () => {
    const p = await f.project()
    const saved = await f.scenario(p.id)
    const path = `/api/scenarios/${saved.scenario.id}/revisions`
    const params = { scenarioId: saved.scenario.id }
    expect(
      (
        await f.call('D11', path, params, 'POST', {
          expectedRevisionId: saved.revision.id,
          input: HTTP_INPUT,
        })
      ).body,
    ).toMatchObject({ unchanged: true })
    const input = {
      ...HTTP_INPUT,
      periods: HTTP_INPUT.periods.map((row) => ({ ...row, employees: '151' })),
    }
    const second = await f.call('D11', path, params, 'POST', {
      expectedRevisionId: saved.revision.id,
      input,
    })
    expect(second.status).toBe(201)
    const latest = second.body as SaveResultDto
    const conflict = await f.call('D11', path, params, 'POST', {
      expectedRevisionId: saved.revision.id,
      input,
    })
    expect(conflict.status).toBe(409)
    expect(conflict.body).toMatchObject({
      code: 'REVISION_CONFLICT',
      details: {
        latestRevisionId: latest.revision.id,
        latestRevisionNumber: 2,
        savedBy: { displayName: '관리자' },
        savedAt: latest.revision.createdAt,
      },
    })
    const audit = createOrganizationApiRoutes({
      ...f.deps,
      identityProvider: {
        verifiedProfile: async () => ({
          verifiedEmail: 'owner@example.com',
          displayName: '관리자',
        }),
      },
      platformAdminEmails: [],
    })
    const events = await callRoute(
      audit.B12,
      f.request(`/api/organizations/${ORG_ID}/audit-events`),
      { organizationId: ORG_ID },
    )
    expect(events.body).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({ origin: 'revision' }),
        expect.objectContaining({ origin: 'calculation' }),
      ]),
    })
  })
  it('복제·보관·복원은 원본 이력을 유지한다', async () => {
    const p = await f.project()
    const saved = await f.scenario(p.id)
    const params = { scenarioId: saved.scenario.id }
    const fork = await f.call('D15', `/api/scenarios/${saved.scenario.id}/fork`, params, 'POST', {
      sourceRevisionId: saved.revision.id,
      purpose: 'copy',
      name: '복제안',
    })
    expect(fork.status).toBe(201)
    expect(fork.body).toMatchObject({
      revision: { number: 1 },
      scenario: { forkedFrom: { revisionId: saved.revision.id } },
    })
    expect(
      (await f.call('D16', `/api/scenarios/${saved.scenario.id}/archive`, params, 'POST', {})).body,
    ).toMatchObject({ status: 'archived' })
    expect(
      (await f.call('D17', `/api/scenarios/${saved.scenario.id}/restore`, params, 'POST', {})).body,
    ).toMatchObject({ status: 'active' })
    expect(
      (await f.call('D12', `/api/scenarios/${saved.scenario.id}/revisions`, params)).body,
    ).toMatchObject({ items: [{ number: 1 }] })
  })
  it('가격 갱신 복제는 새 공개 버전이 필요하고, 계약 가격은 가격 갱신 복제에만 지정한다(3-4)', async () => {
    // Arrange
    const p = await f.project()
    const saved = await f.scenario(p.id)
    const params = { scenarioId: saved.scenario.id }
    const fork = (body: Record<string, unknown>) =>
      f.call('D15', `/api/scenarios/${saved.scenario.id}/fork`, params, 'POST', {
        sourceRevisionId: saved.revision.id,
        name: '새 가격',
        ...body,
      })

    // Act
    const withoutRelease = await fork({ purpose: 'price_refresh' })
    const missingRelease = await fork({
      purpose: 'price_refresh',
      referenceReleaseId: 'pub-20990101-missing',
    })
    const contractOnCopy = await fork({ purpose: 'copy', contractReleaseId: 'pub-20260930-c1' })

    // Assert
    expect(withoutRelease.body).toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(missingRelease.body).toMatchObject({ code: 'RELEASE_NOT_FOUND' })
    expect(contractOnCopy.body).toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(
      (await f.call('D12', `/api/scenarios/${saved.scenario.id}/revisions`, params)).body,
    ).toMatchObject({ items: [{ number: 1 }] })
  })
  it('잘못된 입력과 버전, 알 수 없는 속성, 저장 한도를 구분한다', async () => {
    const p = await f.project()
    const path = `/api/projects/${p.id}/scenarios`
    const params = { projectId: p.id }
    expect(
      (await f.call('D8', path, params, 'POST', { name: '구조 오류', input: {} })).body,
    ).toMatchObject({ code: 'INVALID_SCENARIO', fieldErrors: expect.any(Array) })
    expect(
      (
        await f.call('D8', path, params, 'POST', {
          name: '미래 버전',
          input: { schemaVersion: 999 },
        })
      ).body,
    ).toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    expect(
      (
        await f.call('D8', path, params, 'POST', {
          name: '알 수 없는 값',
          input: HTTP_INPUT,
          unknown: true,
        })
      ).status,
    ).toBe(400)
    await f.database.client.query(
      'update organization_usage set revision_count = 2000 where organization_id = $1',
      [ORG_ID],
    )
    const quota = await f.call('D8', path, params, 'POST', { name: '한도', input: HTTP_INPUT })
    expect(quota.status).toBe(429)
    expect(quota.body).toMatchObject({
      code: 'QUOTA_EXCEEDED',
      details: { quota: 'revisionsPerOrganization', limit: 2000 },
    })
  })
})
