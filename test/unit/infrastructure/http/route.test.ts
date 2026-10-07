import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it, vi } from 'vitest'
import { ApplicationError } from '@/application/errors'
import { PlatformError } from '@/application/platform/platform-errors'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import {
  InvalidInputError,
  InvalidDecimalError,
  DivisionByZeroError,
} from '@/domain/errors/domain-error'
import { parsePlatformConfig, type PlatformConfig } from '@/infrastructure/config/platform-config'
import { defineRoute, type RouteDefinition } from '@/infrastructure/http/route'
import { callRoute } from '../../../support/http'

const REQUEST_ID = '0b9f3c3e-1111-4222-8333-444455556666'
const DB_ENV = { DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable' }

/** 로그 정책이 허용한 항목이다(보안과 개인정보 절의 로그 정책). */
const ALLOWED_LOG_KEYS = new Set([
  'requestId',
  'vercelId',
  'method',
  'route',
  'status',
  'durationMs',
  'errorCode',
  'actorId',
  'organizationId',
  'reason',
  'dbCode',
  'dbConstraint',
  'dbTable',
  'errorName',
])

function configOf(env: Record<string, string>): PlatformConfig {
  const result = parsePlatformConfig(env)
  if (!result.ok) {
    throw new Error('설정 해석이 실패했다')
  }
  return result.config
}

function setup(definition: Partial<RouteDefinition> = {}, env: Record<string, string> = {}) {
  const lines: string[] = []
  let time = 1_000
  const handler = defineRoute(
    {
      method: 'GET',
      route: '/api/probe/:id',
      handle: async () => ({ status: 200, body: { ok: true } }),
      ...definition,
    },
    {
      config: configOf(env),
      requestId: () => REQUEST_ID,
      now: () => (time += 12),
      log: (line) => lines.push(line),
    },
  )
  return { handler, lines }
}

/** pg 드라이버의 DatabaseError와 같은 속성(severity, SQLSTATE 코드)을 가진 오류를 만든다. */
function pgError(fields: Record<string, string>): Error {
  return Object.assign(new Error(fields.message ?? 'database error'), { severity: 'ERROR' }, fields)
}

const request = (init?: RequestInit, url = 'http://localhost:3000/api/probe/1') =>
  new Request(url, init)

describe('defineRoute', () => {
  it.each([
    new InvalidInputError('period.end', '비공개 비용 원문'),
    new InvalidDecimalError('비공개 비용 원문'),
  ])('경제성 입력 규칙 위반은 내부 원문 없는 422로 응답한다: %s', async (error) => {
    const { handler, lines } = setup({
      handle: async () => {
        throw error
      },
    })
    const response = await callRoute(handler, request(), { id: '1' })
    expect(response).toMatchObject({ status: 422, body: { code: 'VALIDATION_FAILED' } })
    expect(JSON.stringify({ body: response.body, lines })).not.toContain('비공개 비용 원문')
  })
  it('예상하지 못한 0 나누기는 입력 오류로 숨기지 않는다', async () => {
    const { handler } = setup({
      handle: async () => {
        throw new DivisionByZeroError()
      },
    })
    expect(await callRoute(handler, request(), { id: '1' })).toMatchObject({
      status: 500,
      body: { code: 'INTERNAL_ERROR' },
    })
  })
  it.each(['MODEL_UNRESOLVED', 'MODEL_AMBIGUOUS'] as const)(
    '모델 대응 오류 %s 값을 422로 반환하며, 내부 대응과 원문을 노출하지 않는다',
    async (code) => {
      const { handler } = setup({
        handle: async () => {
          throw new PlatformDomainError(code, '비공개 공급업체 원문과 계약 정보')
        },
      })
      const response = await callRoute(handler, request(), { id: '1' })
      expect(response.status).toBe(422)
      expect(response.body).toMatchObject({ code, retryable: false, requestId: REQUEST_ID })
      expect(JSON.stringify(response.body)).not.toContain('비공개 공급업체 원문')
    },
  )

  it('응답에 X-Request-Id와 Cache-Control: no-store를 설정한다', async () => {
    // Arrange
    const { handler } = setup()

    // Act
    const response = await callRoute(handler, request(), { id: '1' })

    // Assert
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ ok: true })
    expect(response.headers.get('x-request-id')).toBe(REQUEST_ID)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('content-type')).toContain('application/json')
  })

  it('처리 결과가 지정한 머리글은 기본 머리글보다 우선한다', async () => {
    // Arrange: 기준정보 API는 공개 캐시를 허용한다.
    const { handler } = setup({
      handle: async () => ({
        status: 200,
        body: { ok: true },
        headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' },
      }),
    })

    // Act
    const response = await callRoute(handler, request(), { id: '1' })

    // Assert
    expect(response.headers.get('cache-control')).toBe('public, max-age=60, s-maxage=300')
    expect(response.headers.get('x-request-id')).toBe(REQUEST_ID)
  })

  it('파일 응답의 원문 바이트는 문자열로 바꾸지 않고 그대로 전송한다', async () => {
    // Arrange
    const bytes = Uint8Array.from([0x00, 0xff, 0xfe, 0x41])
    const { handler } = setup({
      handle: async () => ({
        status: 200,
        body: null,
        content: bytes,
        headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment' },
      }),
    })

    // Act
    const response = await handler(new Request('https://example.test/api/probe/1'), {
      params: Promise.resolve({ id: '1' }),
    })

    // Assert
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
    expect(response.headers.get('content-type')).toBe('text/csv')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('경로 인자는 Next.js 16의 Promise 형식에서 읽는다', async () => {
    // Arrange
    const handle = vi.fn(async () => ({ status: 200, body: null }))
    const { handler } = setup({ handle })

    // Act
    await callRoute(handler, request(), { id: 'abc' })

    // Assert
    expect(handle).toHaveBeenCalledWith(
      expect.objectContaining({ params: { id: 'abc' }, requestId: REQUEST_ID }),
    )
  })

  it('처리하지 않은 예외는 500 INTERNAL_ERROR이고, 본문에 스택 추적과 SQL을 포함하지 않는다', async () => {
    // Arrange
    const { handler } = setup({
      handle: async () => {
        throw new DrizzleQueryError(
          'select secret_column from secret_table',
          ['param-secret'],
          pgError({ code: '42P01', message: 'relation "secret_table" does not exist' }),
        )
      },
    })

    // Act
    const response = await callRoute(handler, request(), { id: '1' })

    // Assert
    expect(response.status).toBe(500)
    expect(response.body).toEqual({
      code: 'INTERNAL_ERROR',
      message: expect.any(String) as unknown as string,
      retryable: false,
      requestId: REQUEST_ID,
    })
    const text = JSON.stringify(response.body)
    for (const secret of ['select', 'secret', 'param-secret', '    at ']) {
      expect(text).not.toContain(secret)
    }
  })

  it('DB 연결 실패는 503 STORAGE_UNAVAILABLE이고, 재시도할 수 있다', async () => {
    // Arrange: Drizzle은 질의 중 연결 실패를 DrizzleQueryError로 감싼다.
    const { handler } = setup({
      handle: async () => {
        throw new DrizzleQueryError(
          'select 1',
          [],
          Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432'), { code: 'ECONNREFUSED' }),
        )
      },
    })

    // Act
    const response = await callRoute(handler, request(), { id: '1' })

    // Assert
    expect(response.status).toBe(503)
    expect(response.body).toMatchObject({ code: 'STORAGE_UNAVAILABLE', retryable: true })
  })

  it.each([
    [
      '외부 API 호출의 연결 실패',
      new TypeError('fetch failed', {
        cause: Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:443'), {
          code: 'ECONNREFUSED',
        }),
      }),
      'TypeError',
    ],
    [
      '애플리케이션 오류 코드를 가진 오류',
      Object.assign(new Error('invalid'), { code: 'INVALID_SCENARIO' }),
      'Error',
    ],
  ])(
    'DB에서 발생하지 않은 예외(%s)는 코드가 있어도 500 INTERNAL_ERROR이고, 로그에 DB 오류 코드 대신 오류 클래스 이름만 기록한다',
    async (_, error, errorName) => {
      // Arrange
      const { handler, lines } = setup({
        handle: async () => {
          throw error
        },
      })

      // Act
      const response = await callRoute(handler, request(), { id: '1' })

      // Assert
      expect(response.status).toBe(500)
      expect(response.body).toMatchObject({ code: 'INTERNAL_ERROR' })
      const line = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
      expect(line).toMatchObject({ errorCode: 'INTERNAL_ERROR', errorName })
      expect(line).not.toHaveProperty('dbCode')
    },
  )

  it('정적 경로처럼 Next.js가 params를 전달하지 않으면, 처리 함수는 빈 인자 객체를 받는다', async () => {
    // Arrange: Next.js 16은 동적 인자가 없는 경로의 처리 함수에 params: undefined를 전달한다.
    const handle = vi.fn(async () => ({ status: 200, body: null }))
    const { handler } = setup({ handle })

    // Act
    const response = await handler(request(), {
      params: undefined as unknown as Promise<Record<string, string>>,
    })

    // Assert
    expect(response.status).toBe(200)
    expect(handle).toHaveBeenCalledWith(expect.objectContaining({ params: {} }))
  })

  it('무결성 트리거 오류는 500 INTEGRITY_VIOLATION이고, 로그에 테이블 이름만 기록한다', async () => {
    // Arrange
    const { handler, lines } = setup({
      handle: async () => {
        throw pgError({ code: 'P0001', message: 'IMMUTABLE_ROW:audit_events' })
      },
    })

    // Act
    const response = await callRoute(handler, request(), { id: '1' })

    // Assert
    expect(response.status).toBe(500)
    expect(response.body).toMatchObject({ code: 'INTEGRITY_VIOLATION', retryable: false })
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      errorCode: 'INTEGRITY_VIOLATION',
      dbCode: 'P0001',
      dbTable: 'audit_events',
    })
  })

  it('PlatformError를 코드의 상태, 재시도 여부, 입력 항목 오류, 상세 값으로 변환한다', async () => {
    // Arrange
    const { handler } = setup({
      handle: async () => {
        throw new PlatformError('STORAGE_UNAVAILABLE', undefined, {
          fieldErrors: [{ path: 'name', code: 'TOO_LONG', message: '이름은 200자 이하다.' }],
          details: { retryAfterSeconds: 1 },
        })
      },
    })

    // Act
    const response = await callRoute(handler, request(), { id: '1' })

    // Assert
    expect(response.status).toBe(503)
    expect(response.body).toEqual({
      code: 'STORAGE_UNAVAILABLE',
      message: '저장소에 연결하지 못했다. 잠시 뒤 다시 시도한다.',
      retryable: true,
      requestId: REQUEST_ID,
      fieldErrors: [{ path: 'name', code: 'TOO_LONG', message: '이름은 200자 이하다.' }],
      details: { retryAfterSeconds: 1 },
    })
  })

  it('2A 입력 오류의 FieldIssue를 422 응답의 fieldErrors로 변환한다', async () => {
    const { handler } = setup({
      handle: async () => {
        throw new ApplicationError('INVALID_SCENARIO', '입력이 올바르지 않다.', [
          { path: 'input.name', code: 'REQUIRED', message: '이름을 입력해야 한다.' },
        ])
      },
    })
    const response = await callRoute(handler, request(), { id: '1' })
    expect(response.status).toBe(422)
    expect(response.body).toMatchObject({
      code: 'INVALID_SCENARIO',
      fieldErrors: [{ path: 'input.name', code: 'REQUIRED', message: '이름을 입력해야 한다.' }],
    })
  })

  it('플랫폼 도메인 오류를 공개 오류 코드로 변환한다', async () => {
    const { handler } = setup({
      handle: async () => {
        throw new PlatformDomainError('LAST_ADMIN_REQUIRED', '관리자가 1명 이상 있어야 한다.')
      },
    })
    const response = await callRoute(handler, request(), { id: '1' })
    expect(response.status).toBe(409)
    expect(response.body).toMatchObject({ code: 'LAST_ADMIN_REQUIRED' })
  })

  it('실패한 실행의 보고서 요청은 409 상태를 사용한다', async () => {
    const { handler } = setup({
      handle: async () => {
        throw new PlatformError('RUN_FAILED', undefined, { status: 409 })
      },
    })
    const response = await callRoute(handler, request(), { id: '1' })
    expect(response.status).toBe(409)
    expect(response.body).toMatchObject({ code: 'RUN_FAILED' })
  })

  it('플랫폼 설정이 필요한 경로는 설정이 없으면, 503 PLATFORM_NOT_CONFIGURED다', async () => {
    // Arrange
    const handle = vi.fn(async () => ({ status: 200, body: null }))
    const { handler } = setup({ requires: ['database'], handle })

    // Act
    const response = await callRoute(handler, request(), { id: '1' })

    // Assert
    expect(response.status).toBe(503)
    expect(response.body).toMatchObject({ code: 'PLATFORM_NOT_CONFIGURED', retryable: false })
    expect(handle).not.toHaveBeenCalled()
  })

  it('필요한 설정이 있으면, 처리 함수를 실행한다', async () => {
    // Arrange
    const { handler } = setup({ requires: ['database'] }, DB_ENV)

    // Act
    const response = await callRoute(handler, request(), { id: '1' })

    // Assert
    expect(response.status).toBe(200)
  })

  it('로그 한 줄은 로그 정책의 허용 항목만 포함하고, 본문, 머리글, 토큰, 이메일, 시나리오 입력, 조회 조건을 포함하지 않는다', async () => {
    // Arrange
    const { handler, lines } = setup({
      method: 'POST',
      handle: async ({ annotate }) => {
        annotate({
          actorId: '11111111-1111-4111-8111-111111111111',
          organizationId: '22222222-2222-4222-8222-222222222222',
          reason: 'not_member',
        })
        return { status: 201, body: { created: true } }
      },
    })
    const secretRequest = request(
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-secret',
          'X-Share-Token': 'share-secret',
          'x-vercel-id': 'icn1::sin1::abc-123',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: 'person@example.com', input: { name: 'scenario-secret' } }),
      },
      'http://localhost:3000/api/probe/1?email=person@example.com',
    )

    // Act
    await callRoute(handler, secretRequest, { id: '1' })

    // Assert
    expect(lines).toHaveLength(1)
    const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
    expect(Object.keys(entry).filter((key) => !ALLOWED_LOG_KEYS.has(key))).toEqual([])
    expect(entry).toEqual({
      requestId: REQUEST_ID,
      vercelId: 'icn1::sin1::abc-123',
      method: 'POST',
      route: '/api/probe/:id',
      status: 201,
      durationMs: 12,
      actorId: '11111111-1111-4111-8111-111111111111',
      organizationId: '22222222-2222-4222-8222-222222222222',
      reason: 'not_member',
    })
    for (const secret of [
      'token-secret',
      'share-secret',
      'person@example.com',
      'scenario-secret',
    ]) {
      expect(lines[0]).not.toContain(secret)
    }
  })

  it('처리 함수가 기록한 행위자 값이 UUID 형식이 아니면, 로그에 포함하지 않는다', async () => {
    // Arrange
    const { handler, lines } = setup({
      handle: async ({ annotate }) => {
        annotate({ actorId: 'person@example.com', organizationId: 'not-a-uuid' })
        return { status: 200, body: null }
      },
    })

    // Act
    await callRoute(handler, request(), { id: '1' })

    // Assert
    const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
    expect(entry.actorId).toBeUndefined()
    expect(entry.organizationId).toBeUndefined()
  })
})
