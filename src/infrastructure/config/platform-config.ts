/** 플랫폼 구성 요소다. database는 Neon Postgres이고, auth는 Clerk 로그인이다. */
export type PlatformComponent = 'database' | 'auth'

const COMPONENTS: readonly PlatformComponent[] = ['database', 'auth']

/** DB 연결 설정이다. 주소는 연결에만 사용하고, 로그와 오류에는 host만 사용한다. */
export interface DatabaseSettings {
  /** 앱의 연결 풀이 사용하는 주소(PgBouncer)다. sslmode는 verify-full로 정규화한다. */
  readonly url: string
  /** 마이그레이션과 백업이 사용하는 직접 연결 주소다. 배포 절차에서만 필수로 확인한다. */
  readonly unpooledUrl: string | null
  /** 로그와 배포 출력에 사용하는 호스트 이름이다. 사용자 이름과 비밀번호를 포함하지 않는다. */
  readonly host: string
  /** 연결 풀의 최대 연결 수다. */
  readonly poolMax: number
}

/** Clerk 인증 설정이다. */
export interface AuthSettings {
  readonly publishableKey: string
  readonly secretKey: string
  /** 웹훅 서명 확인 비밀 값이다. 웹훅을 수신하지 않는 환경에서는 값이 null이다. */
  readonly webhookSigningSecret: string | null
}

/** 환경 변수에서 해석한 플랫폼 설정이다. 설정이 없는 구성 요소는 null이다. */
export interface PlatformConfig {
  readonly database: DatabaseSettings | null
  readonly auth: AuthSettings | null
  /** 설정이 반드시 있어야 하는 구성 요소다(PLATFORM_REQUIRED). */
  readonly required: readonly PlatformComponent[]
  /** 플랫폼 관리자로 지정한 확인된 이메일이다(소문자). */
  readonly platformAdminEmails: readonly string[]
}

/** 설정 해석 문제다. 메시지는 변수 이름만 포함하고, 변수 값은 포함하지 않는다. */
export interface PlatformConfigIssue {
  readonly variable: string
  readonly message: string
}

export type PlatformConfigResult =
  | { readonly ok: true; readonly config: PlatformConfig }
  | { readonly ok: false; readonly issues: readonly PlatformConfigIssue[] }

export type EnvironmentVariables = Readonly<Record<string, string | undefined>>

const DEFAULT_POOL_MAX = 5
const MAX_POOL_MAX = 20

/**
 * pg 8.x는 sslmode의 prefer, require, verify-ca를 verify-full과 같이 처리하고, 보안 경고를 출력한다. 따라서 같은 동작을
 * 유지하면서, 보안 경고가 출력되지 않도록, 세 값을 verify-full로 변경한다. disable 같은 다른 값은 유지한다.
 */
const SSL_MODES_AS_VERIFY_FULL = new Set(['prefer', 'require', 'verify-ca'])

/**
 * 환경 변수 객체에서 플랫폼 설정을 해석한다. 인자로 받은 객체만 읽으므로, process.env는 서버 구성 루트와 배포 스크립트가
 * 전달한다. 빈 문자열과 공백만 있는 값은 없음으로 해석하고, 문제는 모두 모아 한 번에 반환한다.
 */
export function parsePlatformConfig(env: EnvironmentVariables): PlatformConfigResult {
  const issues: PlatformConfigIssue[] = []
  const required = parseRequired(env, issues)
  const database = parseDatabase(env, issues)
  const auth = parseAuth(env, issues)
  const platformAdminEmails = parseAdminEmails(env, issues)

  // 필수 구성 요소의 누락은 실제로 없는 변수만 보고한다. 값이 있지만 잘못된 변수는 해석 함수가 이미 보고했으므로, 예를
  // 들어 DATABASE_POOL_MAX만 잘못된 설정을 'DATABASE_URL 값이 없다'로 보고하지 않는다.
  if (
    required.includes('database') &&
    read(env, 'DATABASE_URL') === null &&
    !hasIssue(issues, 'DATABASE_URL')
  ) {
    issues.push(missing('DATABASE_URL', 'database'))
  }
  if (required.includes('auth')) {
    for (const variable of ['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_SECRET_KEY']) {
      if (read(env, variable) === null && !hasIssue(issues, variable)) {
        issues.push(missing(variable, 'auth'))
      }
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues }
  }
  return { ok: true, config: { database, auth, required, platformAdminEmails } }
}

/**
 * 로그와 배포 출력에 사용하는 설정 설명이다. DB 항목은 호스트 이름과 최대 연결 수만 포함하고, 인증 항목은 설정 여부만 포함한다. 예를 들어
 * 'database=ep-x-pooler.example.com(pool 5) auth=configured required=database,auth'를 반환한다.
 */
export function describePlatformConfig(config: PlatformConfig): string {
  const database =
    config.database === null
      ? 'not_configured'
      : `${config.database.host}(pool ${config.database.poolMax})`
  const auth = config.auth === null ? 'not_configured' : 'configured'
  const required = config.required.length === 0 ? 'none' : config.required.join(',')
  return `database=${database} auth=${auth} required=${required}`
}

function parseRequired(
  env: EnvironmentVariables,
  issues: PlatformConfigIssue[],
): readonly PlatformComponent[] {
  const value = read(env, 'PLATFORM_REQUIRED')
  if (value === null) {
    return []
  }
  const names = new Set(
    value
      .split(',')
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name.length > 0),
  )
  const unknown = [...names].filter((name) => !isComponent(name))
  if (unknown.length > 0) {
    issues.push({
      variable: 'PLATFORM_REQUIRED',
      message: `PLATFORM_REQUIRED 값은 database, auth만 허용한다. 알 수 없는 구성 요소: ${unknown.join(', ')}`,
    })
  }
  return COMPONENTS.filter((component) => names.has(component))
}

function parseDatabase(
  env: EnvironmentVariables,
  issues: PlatformConfigIssue[],
): DatabaseSettings | null {
  const pooled = read(env, 'DATABASE_URL')
  const unpooled = read(env, 'DATABASE_URL_UNPOOLED')
  const poolMax = parsePoolMax(env, issues)
  if (pooled === null) {
    if (unpooled !== null) {
      issues.push(missing('DATABASE_URL', 'database'))
    }
    return null
  }
  const connection = parsePostgresUrl('DATABASE_URL', pooled, issues)
  const unpooledConnection =
    unpooled === null ? null : parsePostgresUrl('DATABASE_URL_UNPOOLED', unpooled, issues)
  if (
    connection === null ||
    poolMax === null ||
    (unpooled !== null && unpooledConnection === null)
  ) {
    return null
  }
  return {
    url: connection.url,
    unpooledUrl: unpooledConnection?.url ?? null,
    host: connection.host,
    poolMax,
  }
}

function parsePoolMax(env: EnvironmentVariables, issues: PlatformConfigIssue[]): number | null {
  const value = read(env, 'DATABASE_POOL_MAX')
  if (value === null) {
    return DEFAULT_POOL_MAX
  }
  const poolMax = /^\d+$/.test(value) ? Number(value) : Number.NaN
  if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > MAX_POOL_MAX) {
    issues.push({
      variable: 'DATABASE_POOL_MAX',
      message: `DATABASE_POOL_MAX 값은 1~${MAX_POOL_MAX}의 정수여야 한다.`,
    })
    return null
  }
  return poolMax
}

/** Postgres 연결 주소를 확인하고, sslmode를 정규화한다. 오류 메시지는 주소 값을 포함하지 않는다. */
function parsePostgresUrl(
  variable: string,
  value: string,
  issues: PlatformConfigIssue[],
): { readonly url: string; readonly host: string } | null {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    issues.push(invalidUrl(variable))
    return null
  }
  if ((url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') || url.hostname === '') {
    issues.push(invalidUrl(variable))
    return null
  }
  const sslMode = url.searchParams.get('sslmode')
  if (sslMode !== null && SSL_MODES_AS_VERIFY_FULL.has(sslMode)) {
    url.searchParams.set('sslmode', 'verify-full')
  }
  return { url: url.toString(), host: url.hostname }
}

function parseAuth(env: EnvironmentVariables, issues: PlatformConfigIssue[]): AuthSettings | null {
  const publishableKey = read(env, 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY')
  const secretKey = read(env, 'CLERK_SECRET_KEY')
  if (publishableKey === null && secretKey === null) {
    return null
  }
  if (publishableKey === null || secretKey === null) {
    issues.push(
      missing(
        publishableKey === null ? 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY' : 'CLERK_SECRET_KEY',
        'auth',
      ),
    )
    return null
  }
  return {
    publishableKey,
    secretKey,
    webhookSigningSecret: read(env, 'CLERK_WEBHOOK_SIGNING_SECRET'),
  }
}

function parseAdminEmails(env: EnvironmentVariables, issues: PlatformConfigIssue[]): string[] {
  const value = read(env, 'PLATFORM_ADMIN_EMAILS')
  if (value === null) {
    return []
  }
  const emails = value
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0)
  if (emails.some((email) => !/^[^\s@]+@[^\s@]+$/.test(email))) {
    issues.push({
      variable: 'PLATFORM_ADMIN_EMAILS',
      message: 'PLATFORM_ADMIN_EMAILS 값은 쉼표로 구분한 이메일 목록이어야 한다.',
    })
    return []
  }
  return [...new Set(emails)]
}

/** 환경 변수 값을 읽는다. 값이 없거나, 빈 문자열이거나, 공백만 있으면, null을 반환한다. */
function read(env: EnvironmentVariables, name: string): string | null {
  const value = env[name]?.trim()
  return value === undefined || value === '' ? null : value
}

function isComponent(name: string): name is PlatformComponent {
  return (COMPONENTS as readonly string[]).includes(name)
}

function hasIssue(issues: readonly PlatformConfigIssue[], variable: string): boolean {
  return issues.some((issue) => issue.variable === variable)
}

function missing(variable: string, component: PlatformComponent): PlatformConfigIssue {
  return {
    variable,
    message: `${variable} 값이 없다. 구성 요소 ${component}의 설정에 필요하다.`,
  }
}

function invalidUrl(variable: string): PlatformConfigIssue {
  return {
    variable,
    message: `${variable} 값은 호스트를 포함한 Postgres 연결 주소(postgresql://)여야 한다.`,
  }
}
