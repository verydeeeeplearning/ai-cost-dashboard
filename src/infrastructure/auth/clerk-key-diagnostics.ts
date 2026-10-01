import type { EnvironmentVariables } from '@/infrastructure/config/platform-config'

const BACKEND_JWKS_URL = 'https://api.clerk.com/v1/jwks'
const SECRET_PLACEHOLDER = '[비밀 키]'

type Fetch = (url: string, init: RequestInit) => Promise<Response>

export interface ClerkKeyDiagnostics {
  readonly secretKey: {
    readonly kind: 'sk_test' | 'sk_live' | 'other' | 'missing'
    readonly length: number
    readonly hasWhitespace: boolean
    readonly hasNonPrintable: boolean
    readonly hasQuote: boolean
  }
  readonly publishableKey: {
    readonly kind: 'pk_test' | 'pk_live' | 'other' | 'missing'
    readonly frontendApi: string | null
  }
  /** Clerk Backend API의 서명 키 목록 응답이다. 요청하지 않았으면 null이다. */
  readonly backendJwks:
    | { readonly status: number; readonly kids: number }
    | { readonly error: string; readonly message: string }
    | null
  /** 비밀 키와 공개 키가 같은 인스턴스의 서명 키를 반환하면 true다. 확인하지 못했으면 null이다. */
  readonly sameInstance: boolean | null
}

/**
 * 운영 로그인에서 Clerk가 세션 확인 중 unexpected-error를 반환할 때, 원인을 서버 로그로 확인하기 위한 진단이다. 비밀
 * 키의 값은 반환하지 않고, 접두어 종류, 길이, 공백·출력 불가 문자·따옴표 포함 여부만 반환한다. 또한 비밀 키로 Clerk
 * Backend API의 서명 키 목록을 요청하고, 공개 키의 Frontend API 서명 키 목록과 비교해 같은 인스턴스인지 확인한다.
 */
export async function diagnoseClerkKeys(
  env: EnvironmentVariables,
  fetch: Fetch,
): Promise<ClerkKeyDiagnostics> {
  const secret = env.CLERK_SECRET_KEY ?? ''
  const publishable = env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? ''
  const frontendApi = frontendApiOf(publishable)
  const secretKey = {
    kind: secret === '' ? 'missing' : (keyKind(secret, 'sk') as 'sk_test' | 'sk_live' | 'other'),
    length: secret.length,
    hasWhitespace: /\s/.test(secret),
    hasNonPrintable: /[^\x21-\x7e]/.test(secret),
    hasQuote: /["'`]/.test(secret),
  } as const
  const publishableKey = {
    kind:
      publishable === ''
        ? 'missing'
        : (keyKind(publishable, 'pk') as 'pk_test' | 'pk_live' | 'other'),
    frontendApi,
  } as const
  if (secret === '') return { secretKey, publishableKey, backendJwks: null, sameInstance: null }

  let backendKids: readonly string[] | null = null
  let backendJwks: ClerkKeyDiagnostics['backendJwks']
  try {
    const response = await fetch(BACKEND_JWKS_URL, {
      headers: { Authorization: `Bearer ${secret}` },
    })
    backendKids = response.ok ? await kidsOf(response) : null
    backendJwks = { status: response.status, kids: backendKids?.length ?? 0 }
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error))
    backendJwks = {
      error: failure.name,
      message: failure.message.split(secret).join(SECRET_PLACEHOLDER).slice(0, 300),
    }
  }

  let sameInstance: boolean | null = null
  if (backendKids !== null && frontendApi !== null) {
    try {
      const response = await fetch(`https://${frontendApi}/.well-known/jwks.json`, {})
      const frontendKids = response.ok ? await kidsOf(response) : null
      sameInstance =
        frontendKids === null ? null : backendKids.some((kid) => frontendKids.includes(kid))
    } catch {
      sameInstance = null
    }
  }
  return { secretKey, publishableKey, backendJwks, sameInstance }
}

/** 같은 서버 인스턴스에서 진단을 다시 기록하기까지의 간격(10분)이다. */
const REPORT_INTERVAL_MS = 10 * 60 * 1000

/**
 * Proxy 응답의 Clerk 거부 사유가 unexpected-error이면, 진단 결과를 서버 로그에 기록하는 함수를 만든다. 진단은 응답을
 * 늦추지 않도록 waitUntil로 실행하고, 같은 서버 인스턴스에서는 10분에 1회만 기록한다.
 */
export function createUnexpectedErrorReporter(
  diagnose: () => Promise<ClerkKeyDiagnostics>,
  log: (label: string, detail: string) => void,
  now: () => number = Date.now,
): (response: Response, waitUntil: (promise: Promise<unknown>) => void) => void {
  let lastReportedAt: number | null = null
  return (response, waitUntil) => {
    if (response.headers.get('x-clerk-auth-reason') !== 'unexpected-error') return
    const current = now()
    if (lastReportedAt !== null && current - lastReportedAt < REPORT_INTERVAL_MS) return
    lastReportedAt = current
    waitUntil(
      diagnose().then(
        (result) => log('Clerk 세션 확인 진단', JSON.stringify(result)),
        (error: unknown) =>
          log('Clerk 세션 확인 진단 실패', error instanceof Error ? error.name : 'unknown'),
      ),
    )
  }
}

function keyKind(key: string, prefix: 'sk' | 'pk'): string {
  if (key.startsWith(`${prefix}_test_`)) return `${prefix}_test`
  if (key.startsWith(`${prefix}_live_`)) return `${prefix}_live`
  return 'other'
}

/** 공개 키에 들어 있는 Frontend API 주소다. 형식이 다르면 null이다. */
function frontendApiOf(publishable: string): string | null {
  const match = /^pk_(test|live)_([A-Za-z0-9+/=]+)$/.exec(publishable)
  if (match === null) return null
  try {
    const host = atob(match[2]!).replace(/\$$/, '')
    return /^[a-z0-9.-]+$/.test(host) ? host : null
  } catch {
    return null
  }
}

async function kidsOf(response: Response): Promise<readonly string[]> {
  const body = (await response.json()) as { keys?: readonly { kid?: unknown }[] }
  return (body.keys ?? []).flatMap(({ kid }) => (typeof kid === 'string' ? [kid] : []))
}
