import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { Actor } from '@/domain/platform/access/authorize'
import { parsePlatformConfig, type PlatformConfig } from '@/infrastructure/config/platform-config'
import { defineMutationRoute } from '@/infrastructure/http/route'
import { UnconfiguredCurrentActor } from '@/infrastructure/http/unconfigured-current-actor'
import { createPlatformFakes } from '../../../support/platform-fakes'
import { callRoute } from '../../../support/http'

const USER_ID = '00000000-0000-4000-8000-000000000101'
const user: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'user@example.com',
  memberships: [],
  platformRoles: [],
}

function config(auth = true): PlatformConfig {
  const result = parsePlatformConfig(
    auth
      ? {
          DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
          NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
          CLERK_SECRET_KEY: 'sk_test_fixture',
        }
      : { DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable' },
  )
  if (!result.ok) throw new Error('테스트 설정을 만들지 못했다.')
  return result.config
}

function setup(
  options: { actor?: Actor; auth?: boolean; exempt?: boolean; maxBodyBytes?: number } = {},
) {
  let requestNumber = 0
  const current = vi.fn(async () => options.actor ?? user)
  const handle = vi.fn(async ({ body }: { body: { name: string } }) => ({
    status: 201,
    body: { name: body.name },
  }))
  const fakes = createPlatformFakes()
  const handler = defineMutationRoute(
    {
      method: 'POST',
      route: '/api/probe',
      schema: z.strictObject({ name: z.string().min(1) }),
      idempotencyExempt: options.exempt ?? false,
      allowRegistration: options.exempt ?? false,
      maxBodyBytes: options.maxBodyBytes,
      authorizeReplay: async () => undefined,
      handle,
    },
    {
      config: config(options.auth ?? true),
      requestId: () => `request-${++requestNumber}`,
      now: () => 1000,
      requestNow: () => new Date('2026-09-28T00:00:00.000Z'),
      log: () => undefined,
      currentActor: { current },
      idempotency: {
        store: fakes.idempotency,
        unitOfWork: fakes.unitOfWork,
        hasher: { sha256Hex: async (text) => createHash('sha256').update(text).digest('hex') },
      },
    },
  )
  return { handler, handle, current }
}

function request(overrides: { headers?: Record<string, string | null>; body?: string } = {}) {
  const headers: Record<string, string> = {
    Origin: 'https://example.test',
    'Content-Type': 'application/json',
    Authorization: 'Bearer session-token',
    'Idempotency-Key': 'request_12345678',
  }
  for (const [name, value] of Object.entries(overrides.headers ?? {})) {
    if (value === null) delete headers[name]
    else headers[name] = value
  }
  return new Request('https://example.test/api/probe', {
    method: 'POST',
    headers,
    body: overrides.body ?? JSON.stringify({ name: '첫 요청' }),
  })
}

describe('변경 요청의 공통 처리', () => {
  it('설정 뒤 출처, 매체, 크기, JSON, 멱등 키, 인증을 순서대로 확인한다', async () => {
    const cases = [
      {
        request: request({ headers: { Origin: null, 'Content-Type': 'text/plain' } }),
        code: 'ORIGIN_MISMATCH',
      },
      {
        request: request({ headers: { 'Content-Type': 'text/plain' }, body: 'x'.repeat(600_000) }),
        code: 'UNSUPPORTED_MEDIA_TYPE',
      },
      { request: request({ body: 'x'.repeat(600_000) }), code: 'PAYLOAD_TOO_LARGE' },
      {
        request: request({ headers: { 'Idempotency-Key': null }, body: '{' }),
        code: 'MALFORMED_REQUEST',
      },
      {
        request: request({ headers: { 'Idempotency-Key': null, Authorization: null } }),
        code: 'IDEMPOTENCY_KEY_REQUIRED',
      },
      { request: request({ headers: { Authorization: null } }), code: 'UNAUTHENTICATED' },
    ]
    for (const item of cases) {
      const { handler } = setup()
      expect((await callRoute(handler, item.request)).body).toMatchObject({ code: item.code })
    }
    const pending = setup({ actor: { kind: 'registration_required', clerkUserId: 'clerk-user-1' } })
    expect(
      (await callRoute(pending.handler, request({ body: JSON.stringify({ name: '' }) }))).body,
    ).toMatchObject({ code: 'ACCOUNT_NOT_READY' })
  })

  it('플랫폼 인증 설정을 먼저 확인하고, 누락하면, 503을 반환한다', async () => {
    const { handler, handle } = setup({ auth: false })
    const response = await callRoute(handler, request({ headers: { Origin: null } }))
    expect(response).toMatchObject({ status: 503, body: { code: 'PLATFORM_NOT_CONFIGURED' } })
    expect(handle).not.toHaveBeenCalled()
  })

  it.each([null, 'https://other.test', 'null'])(
    'Origin이 %s이면, 403 ORIGIN_MISMATCH다',
    async (origin) => {
      const { handler, current } = setup()
      const response = await callRoute(handler, request({ headers: { Origin: origin } }))
      expect(response).toMatchObject({ status: 403, body: { code: 'ORIGIN_MISMATCH' } })
      expect(current).not.toHaveBeenCalled()
    },
  )

  it('JSON이 아닌 Content-Type은 415다', async () => {
    const { handler } = setup()
    expect(
      await callRoute(handler, request({ headers: { 'Content-Type': 'text/plain' } })),
    ).toMatchObject({ status: 415, body: { code: 'UNSUPPORTED_MEDIA_TYPE' } })
  })

  it('본문이 512KB를 넘으면, 413이다', async () => {
    const { handler } = setup()
    expect(
      await callRoute(handler, request({ body: JSON.stringify({ name: '가'.repeat(180_000) }) })),
    ).toMatchObject({ status: 413, body: { code: 'PAYLOAD_TOO_LARGE' } })
  })

  it.each(['{"name":', '{"name":"a","unknown":1}', '{"name":"a","__proto__":{"admin":true}}'])(
    '잘못된 JSON 또는 알 수 없는 속성은 400 MALFORMED_REQUEST다: %s',
    async (body) => {
      const { handler } = setup()
      expect(await callRoute(handler, request({ body }))).toMatchObject({
        status: 400,
        body: { code: 'MALFORMED_REQUEST' },
      })
    },
  )

  it.each([null, 'short', 'bad key!'])(
    '멱등 키가 %s이면, 400 IDEMPOTENCY_KEY_REQUIRED다',
    async (key) => {
      const { handler } = setup()
      expect(
        await callRoute(handler, request({ headers: { 'Idempotency-Key': key } })),
      ).toMatchObject({ status: 400, body: { code: 'IDEMPOTENCY_KEY_REQUIRED' } })
    },
  )

  it('행위자가 없으면 401이고, 사용자 행이 준비 중이면 409다', async () => {
    const anonymous = setup({ actor: { kind: 'anonymous' } })
    expect(await callRoute(anonymous.handler, request())).toMatchObject({
      status: 401,
      body: { code: 'UNAUTHENTICATED' },
    })
    const pending = setup({ actor: { kind: 'registration_required', clerkUserId: 'clerk-user-1' } })
    expect(await callRoute(pending.handler, request())).toMatchObject({
      status: 409,
      body: { code: 'ACCOUNT_NOT_READY' },
    })
  })

  it('Bearer 머리글 없이 세션 쿠키만 있으면, 401이고 행위자 포트를 호출하지 않는다', async () => {
    const { handler, current } = setup()
    const response = await callRoute(
      handler,
      request({ headers: { Authorization: null, Cookie: '__session=cookie-token' } }),
    )
    expect(response).toMatchObject({ status: 401, body: { code: 'UNAUTHENTICATED' } })
    expect(current).not.toHaveBeenCalled()
  })

  it('같은 키와 본문을 다시 보내면, 작업을 반복하지 않고 새 X-Request-Id를 설정한다', async () => {
    const { handler, handle } = setup()
    const first = await callRoute(handler, request())
    const second = await callRoute(handler, request({ body: '{"name":"첫 요청"}' }))
    expect(first.status).toBe(201)
    expect(second.body).toEqual(first.body)
    expect(handle).toHaveBeenCalledTimes(1)
    expect(first.headers.get('x-request-id')).toBe('request-1')
    expect(second.headers.get('x-request-id')).toBe('request-2')
  })

  it('같은 멱등 키의 다른 본문은 409 IDEMPOTENCY_KEY_REUSED다', async () => {
    const { handler, handle } = setup()
    await callRoute(handler, request())
    expect(
      await callRoute(handler, request({ body: JSON.stringify({ name: '다른 요청' }) })),
    ).toMatchObject({ status: 409, body: { code: 'IDEMPOTENCY_KEY_REUSED' } })
    expect(handle).toHaveBeenCalledTimes(1)
  })

  it('저장한 4xx 응답을 다시 보낼 때, 본문과 머리글의 요청 ID를 새 값으로 맞춘다', async () => {
    const { handler, handle } = setup()
    const invalid = request({ body: JSON.stringify({ name: '' }) })
    const first = await callRoute(handler, invalid)
    const second = await callRoute(handler, request({ body: JSON.stringify({ name: '' }) }))
    expect(first).toMatchObject({
      status: 422,
      body: { code: 'VALIDATION_FAILED', requestId: 'request-1' },
    })
    expect(second).toMatchObject({
      status: 422,
      body: { code: 'VALIDATION_FAILED', requestId: 'request-2' },
    })
    expect(second.headers.get('x-request-id')).toBe('request-2')
    expect(handle).not.toHaveBeenCalled()
  })

  it('5xx 응답 뒤에는 같은 키의 재시도가 작업을 다시 실행한다', async () => {
    const { handler, handle } = setup()
    handle.mockRejectedValueOnce(new Error('temporary failure'))
    expect(await callRoute(handler, request())).toMatchObject({
      status: 500,
      body: { code: 'INTERNAL_ERROR' },
    })
    expect(await callRoute(handler, request())).toMatchObject({
      status: 201,
      body: { name: '첫 요청' },
    })
    expect(handle).toHaveBeenCalledTimes(2)
  })

  it('POST /api/me는 멱등 키 없이 등록 전 행위자를 허용한다', async () => {
    const { handler } = setup({
      actor: { kind: 'registration_required', clerkUserId: 'clerk-user-1' },
      exempt: true,
    })
    expect(
      await callRoute(handler, request({ headers: { 'Idempotency-Key': null } })),
    ).toMatchObject({ status: 201, body: { name: '첫 요청' } })
  })

  it('업무 시각은 처리 시간 측정 시계와 별도로 요청마다 한 번 정한다', async () => {
    const { handler, handle } = setup()
    await callRoute(handler, request())
    expect(handle).toHaveBeenCalledWith(
      expect.objectContaining({
        now: new Date('2026-09-28T00:00:00.000Z'),
      }),
    )
  })

  it('본문이 없는 DELETE 요청은 Content-Type 없이 빈 객체를 전달한다', async () => {
    const fakes = createPlatformFakes()
    const handle = vi.fn(async () => ({ status: 200, body: { removed: true } }))
    const handler = defineMutationRoute(
      {
        method: 'DELETE',
        route: '/api/probe/:id',
        schema: z.strictObject({}),
        authorizeReplay: async () => undefined,
        handle,
      },
      {
        config: config(),
        requestId: () => 'request-delete',
        now: () => 1000,
        log: () => undefined,
        currentActor: { current: async () => user },
        idempotency: {
          store: fakes.idempotency,
          unitOfWork: fakes.unitOfWork,
          hasher: { sha256Hex: async (text) => createHash('sha256').update(text).digest('hex') },
        },
      },
    )
    const response = await callRoute(
      handler,
      new Request('https://example.test/api/probe/1', {
        method: 'DELETE',
        headers: {
          Origin: 'https://example.test',
          Authorization: 'Bearer session-token',
          'Idempotency-Key': 'request_delete_1',
        },
      }),
      { id: '1' },
    )
    expect(response).toMatchObject({ status: 200, body: { removed: true } })
    expect(handle).toHaveBeenCalledWith(expect.objectContaining({ body: {} }))
  })

  it('미설정 행위자 포트는 인증 기능의 503 오류를 반환한다', async () => {
    await expect(new UnconfiguredCurrentActor().current()).rejects.toMatchObject({
      code: 'PLATFORM_NOT_CONFIGURED',
    })
  })
})
