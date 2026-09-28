import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createImportApiRoute } from '@/infrastructure/http/routes/import-api'
import { createProjectHttpFixture, HTTP_INPUT } from '../../support/project-http'
import { callRoute } from '../../support/http'

describe('시나리오 가져오기 API H1', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f.database.close())
  it('항목별 결과와 멱등 재전송을 반환한다', async () => {
    const project = await f.project(),
      route = createImportApiRoute(f.deps),
      key = randomUUID(),
      path = `/api/projects/${project.id}/imports`
    const body = {
      items: [
        { clientId: 'one', name: '가져온 기본안', scenario: HTTP_INPUT },
        { clientId: 'two', name: '중복', scenario: HTTP_INPUT },
        { clientId: 'bad', name: '손상', scenario: null },
      ],
    }
    const first = await callRoute(route, f.request(path, 'POST', body, key), {
      projectId: project.id,
    })
    expect(first).toMatchObject({ status: 200, body: { created: 1, duplicates: 1, invalid: 1 } })
    expect(
      await callRoute(route, f.request(path, 'POST', body, key), { projectId: project.id }),
    ).toMatchObject({ status: 200, body: first.body })
    expect(
      (await f.call('D7', `/api/projects/${project.id}/scenarios`, { projectId: project.id })).body,
    ).toMatchObject({ items: [{ name: '가져온 기본안' }] })
  })
  it('조회자에게는 403이고, 항목 51개는 422다', async () => {
    const project = await f.project(),
      route = createImportApiRoute(f.deps),
      path = `/api/projects/${project.id}/imports`
    const request = (items: unknown[]) =>
      callRoute(route, f.request(path, 'POST', { items }), { projectId: project.id })
    expect(
      (
        await request(
          Array.from({ length: 51 }, (_, i) => ({
            clientId: String(i),
            name: '항목',
            scenario: HTTP_INPUT,
          })),
        )
      ).status,
    ).toBe(422)
    await f.role('viewer')
    expect((await request([{ clientId: 'one', name: '항목', scenario: HTTP_INPUT }])).status).toBe(
      403,
    )
  })
})
