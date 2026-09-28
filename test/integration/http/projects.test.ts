import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID } from '../../support/platform-db'

describe('프로젝트 HTTP API D1~D6', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => {
    await f.database.close()
  })
  it('생성·목록·상세·수정·보관·복원은 명세의 상태와 구조를 반환한다', async () => {
    const p = await f.project()
    expect((await f.call('D1', `/api/projects?organizationId=${ORG_ID}`)).body).toMatchObject({
      items: [{ id: p.id, currentBaseline: null }],
      nextCursor: null,
    })
    expect((await f.call('D3', `/api/projects/${p.id}`, { projectId: p.id })).body).toMatchObject({
      id: p.id,
      scenarioCount: { active: 0, archived: 0 },
    })
    expect(
      (
        await f.call('D4', `/api/projects/${p.id}`, { projectId: p.id }, 'PATCH', {
          name: '수정한 검토',
        })
      ).body,
    ).toMatchObject({ name: '수정한 검토' })
    expect(
      (
        await f.call('D5', `/api/projects/${p.id}/archive`, { projectId: p.id }, 'POST', {
          reason: '검토 종료',
        })
      ).body,
    ).toMatchObject({ status: 'archived' })
    expect(
      (await f.call('D6', `/api/projects/${p.id}/restore`, { projectId: p.id }, 'POST', {})).body,
    ).toMatchObject({ status: 'active' })
  })
  it('다른 조직 ID는 404이고, 조회자 변경은 403이다', async () => {
    const p = await f.project()
    await f.database.client.query('update projects set organization_id = $1 where id = $2', [
      SECOND_ORG_ID,
      p.id,
    ])
    expect((await f.call('D3', `/api/projects/${p.id}`, { projectId: p.id })).status).toBe(404)
    expect((await f.call('D1', `/api/projects?organizationId=${SECOND_ORG_ID}`)).status).toBe(404)
    await f.role('viewer')
    expect(
      (
        await f.call('D2', '/api/projects', {}, 'POST', {
          organizationId: ORG_ID,
          name: '조회자',
          defaultCurrency: 'USD',
        })
      ).status,
    ).toBe(403)
  })
  it('형식과 조회 조건을 검증하며, 비로그인 조회와 미등록 계정을 구분한다', async () => {
    expect((await f.call('D1', '/api/projects?limit=0')).status).toBe(422)
    expect((await f.call('D1', '/api/projects?status=deleted')).status).toBe(422)
    expect((await f.call('D3', '/api/projects/invalid', { projectId: 'invalid' })).status).toBe(400)
    f.setActor({ kind: 'anonymous' })
    expect((await f.call('D1', '/api/projects')).status).toBe(401)
    f.setActor({ kind: 'registration_required', clerkUserId: 'new-clerk' })
    expect((await f.call('D1', '/api/projects')).status).toBe(409)
  })
})
