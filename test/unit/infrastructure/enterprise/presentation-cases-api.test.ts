import { describe, expect, it, vi } from 'vitest'
import { createPresentationCasesRoute } from '@/infrastructure/http/routes/enterprise-presentation-cases-api'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { PlatformError } from '@/application/platform/platform-errors'
import type { Actor } from '@/domain/platform/access/authorize'

const organizationId = '11111111-1111-4111-8111-111111111111'
const sessionId = '22222222-2222-4222-8222-222222222222'
const actor: Actor = { kind: 'anonymous' }

function setup() {
  const config = parsePlatformConfig({
    DATABASE_URL: 'postgresql://fixture@localhost:5433/fixture',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!config.ok) throw new Error('설정 fixture 오류')
  const execute = vi.fn(async () => ({
    items: [],
    total: 0,
    page: 1,
    limit: 20,
    datasetVersion: 'enterprise-presentation/2026-10-v1',
    sessionId,
  }))
  const route = createPresentationCasesRoute({
    config: config.config,
    requestId: () => 'presentation-http',
    now: () => 1,
    currentActor: { current: async () => actor },
    log: () => undefined,
    presentationCases: { execute },
    requestNow: () => new Date('2026-10-16T00:00:00Z'),
  })
  const request = (search: string) =>
    route(
      new Request(
        `http://localhost/api/organizations/${organizationId}/enterprise/views/presentation-cases?${search}`,
      ),
      { params: Promise.resolve({ organizationId }) },
    )
  return { execute, request }
}

describe('업무·검토 목록 HTTP 입력 경계', () => {
  it('확인한 actor와 scope를 전달하고 목록은 private no-store로 반환한다', async () => {
    const f = setup()
    const response = await f.request(
      `dataMode=demo&sessionId=${sessionId}&family=B&page=2&limit=20`,
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(f.execute).toHaveBeenCalledWith(
      {
        actor,
        requestId: 'presentation-http',
        now: new Date('2026-10-16T00:00:00Z'),
      },
      { organizationId, dataMode: 'demo', sessionId, family: 'B', page: 2, limit: 20 },
    )
  })

  it('중복 query·다른 mode·위조 session·과다 페이지 크기를 실행 전에 거부한다', async () => {
    const f = setup()
    for (const search of [
      `dataMode=demo&sessionId=${sessionId}&sessionId=${sessionId}`,
      `dataMode=customer&sessionId=${sessionId}`,
      'dataMode=demo&sessionId=not-a-session',
      `dataMode=demo&sessionId=${sessionId}&limit=51`,
      `dataMode=demo&sessionId=${sessionId}&page=-1`,
      `dataMode=demo&sessionId=${sessionId}&unexpected=true`,
    ])
      expect((await f.request(search)).status).toBe(400)
    expect(f.execute).not.toHaveBeenCalled()
  })

  it('서버에서 거절한 조직 접근과 불완전 자료는 성공 목록으로 바꾸지 않는다', async () => {
    const f = setup()
    f.execute.mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    const denied = await f.request(`dataMode=demo&sessionId=${sessionId}`)
    expect(denied.status).toBe(403)
    f.execute.mockRejectedValueOnce(new PlatformError('RUN_INCOMPLETE'))
    expect((await f.request(`dataMode=demo&sessionId=${sessionId}`)).status).not.toBe(200)
  })
})
