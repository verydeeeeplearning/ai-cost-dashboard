import { describe, expect, it, vi } from 'vitest'
import {
  createUnexpectedErrorReporter,
  diagnoseClerkKeys,
} from '@/infrastructure/auth/clerk-key-diagnostics'

// 'present-bear-6330.clerk.accounts.dev$'를 base64로 바꾼 개발 인스턴스 공개 키다.
const PUBLISHABLE = `pk_test_${Buffer.from('present-bear-6330.clerk.accounts.dev$').toString('base64')}`
const SECRET = `sk_test_${'a'.repeat(40)}`

const jwks = (...kids: string[]) =>
  new Response(JSON.stringify({ keys: kids.map((kid) => ({ kid })) }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

describe('Clerk 키 진단(운영 로그인 오류 확인)', () => {
  it('키 값 대신 형식 정보와 Clerk 서버 응답, 공개 키와 같은 인스턴스인지를 반환한다', async () => {
    // Arrange
    const fetch = vi.fn(async (url: string) =>
      url.startsWith('https://api.clerk.com') ? jwks('ins_1') : jwks('ins_1'),
    )

    // Act
    const result = await diagnoseClerkKeys(
      { CLERK_SECRET_KEY: SECRET, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PUBLISHABLE },
      fetch,
    )

    // Assert
    expect(result).toEqual({
      secretKey: {
        kind: 'sk_test',
        length: SECRET.length,
        hasWhitespace: false,
        hasNonPrintable: false,
        hasQuote: false,
      },
      publishableKey: { kind: 'pk_test', frontendApi: 'present-bear-6330.clerk.accounts.dev' },
      backendJwks: { status: 200, kids: 1 },
      sameInstance: true,
    })
    expect(JSON.stringify(result)).not.toContain(SECRET)
    expect(fetch).toHaveBeenCalledWith(
      'https://present-bear-6330.clerk.accounts.dev/.well-known/jwks.json',
      expect.anything(),
    )
  })

  it('비밀 키의 줄바꿈·따옴표와 다른 인스턴스의 키를 구분한다', async () => {
    // Arrange
    const fetch = vi.fn(async (url: string) =>
      url.startsWith('https://api.clerk.com') ? jwks('ins_other') : jwks('ins_1'),
    )

    // Act
    const result = await diagnoseClerkKeys(
      { CLERK_SECRET_KEY: `"${SECRET}"\n`, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PUBLISHABLE },
      fetch,
    )

    // Assert
    expect(result.secretKey).toMatchObject({
      kind: 'other',
      hasWhitespace: true,
      hasNonPrintable: true,
      hasQuote: true,
    })
    expect(result.sameInstance).toBe(false)
  })

  it('Clerk 서버 요청이 예외로 실패하면, 키를 지운 오류 이름과 메시지를 반환한다', async () => {
    // Arrange
    const fetch = vi.fn(async (url: string) => {
      if (url.startsWith('https://api.clerk.com'))
        throw new TypeError(`Invalid header value: Bearer ${SECRET}`)
      return jwks('ins_1')
    })

    // Act
    const result = await diagnoseClerkKeys(
      { CLERK_SECRET_KEY: SECRET, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PUBLISHABLE },
      fetch,
    )

    // Assert
    expect(result.backendJwks).toEqual({
      error: 'TypeError',
      message: 'Invalid header value: Bearer [비밀 키]',
    })
    expect(result.sameInstance).toBeNull()
    expect(JSON.stringify(result)).not.toContain(SECRET)
  })

  it('Clerk 거부 사유가 unexpected-error인 응답만 진단을 기록하고, 10분 안의 반복은 기록하지 않는다', async () => {
    // Arrange
    let now = 0
    const diagnose = vi.fn(async () => ({ sameInstance: true }) as never)
    const log = vi.fn()
    const pending: Promise<unknown>[] = []
    const report = createUnexpectedErrorReporter(diagnose, log, () => now)
    const response = (reason: string) =>
      new Response(null, { status: 401, headers: { 'x-clerk-auth-reason': reason } })

    // Act
    report(response('session-token-and-uat-missing'), (p) => pending.push(p))
    report(response('unexpected-error'), (p) => pending.push(p))
    report(response('unexpected-error'), (p) => pending.push(p))
    now = 10 * 60 * 1000
    report(response('unexpected-error'), (p) => pending.push(p))
    await Promise.all(pending)

    // Assert
    expect(diagnose).toHaveBeenCalledTimes(2)
    expect(log).toHaveBeenCalledWith('Clerk 세션 확인 진단', JSON.stringify({ sameInstance: true }))
  })

  it('키가 없으면, 요청하지 않고 없음으로 반환한다', async () => {
    // Arrange
    const fetch = vi.fn()

    // Act
    const result = await diagnoseClerkKeys({}, fetch)

    // Assert
    expect(result).toMatchObject({
      secretKey: { kind: 'missing', length: 0 },
      publishableKey: { kind: 'missing', frontendApi: null },
      backendJwks: null,
      sameInstance: null,
    })
    expect(fetch).not.toHaveBeenCalled()
  })
})
