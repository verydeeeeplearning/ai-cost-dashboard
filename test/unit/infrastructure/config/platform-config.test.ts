import { describe, expect, it } from 'vitest'
import {
  describePlatformConfig,
  parsePlatformConfig,
  type PlatformConfig,
  type PlatformConfigResult,
} from '@/infrastructure/config/platform-config'

const POOLED_URL =
  'postgresql://app_user:pw-secret-1@ep-cool-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require'
const UNPOOLED_URL =
  'postgresql://app_user:pw-secret-1@ep-cool.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'

function configOf(result: PlatformConfigResult): PlatformConfig {
  if (!result.ok) {
    throw new Error(
      `설정 해석이 실패했다: ${result.issues.map((issue) => issue.variable).join(', ')}`,
    )
  }
  return result.config
}

function issuesOf(result: PlatformConfigResult) {
  if (result.ok) {
    throw new Error('설정 해석이 실패해야 하지만, 성공했다')
  }
  return result.issues
}

describe('parsePlatformConfig', () => {
  it('환경 변수가 없으면, DB 설정과 인증 설정을 모두 없음으로 해석한다', () => {
    // Act
    const config = configOf(parsePlatformConfig({}))

    // Assert
    expect(config).toEqual({
      database: null,
      auth: null,
      required: [],
      platformAdminEmails: [],
    })
  })

  it('DATABASE_URL만 있으면, DB 설정만 있음으로 해석하고, DATABASE_URL_UNPOOLED는 배포 절차에서만 필수로 확인한다', () => {
    // Act
    const config = configOf(parsePlatformConfig({ DATABASE_URL: POOLED_URL }))

    // Assert
    expect(config.database).toMatchObject({
      host: 'ep-cool-pooler.ap-southeast-1.aws.neon.tech',
      unpooledUrl: null,
      poolMax: 5,
    })
    expect(config.auth).toBeNull()
  })

  it('DATABASE_URL_UNPOOLED가 있으면, DATABASE_URL과 같은 규칙으로 정규화해 보관한다', () => {
    // Act
    const config = configOf(
      parsePlatformConfig({ DATABASE_URL: POOLED_URL, DATABASE_URL_UNPOOLED: UNPOOLED_URL }),
    )

    // Assert
    expect(config.database?.unpooledUrl).toBe(
      'postgresql://app_user:pw-secret-1@ep-cool.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full',
    )
  })

  it('PLATFORM_REQUIRED에 database가 있고, DB 변수가 없으면, 누락된 변수 이름만 포함한 오류를 반환한다', () => {
    // Act
    const issues = issuesOf(parsePlatformConfig({ PLATFORM_REQUIRED: 'database' }))

    // Assert
    expect(issues.map((issue) => issue.variable)).toEqual(['DATABASE_URL'])
    expect(issues[0]?.message).toContain('DATABASE_URL')
  })

  it('PLATFORM_REQUIRED에 auth가 있고, Clerk 변수가 없으면, 누락된 변수 이름 2개를 반환한다', () => {
    // Act
    const issues = issuesOf(
      parsePlatformConfig({ PLATFORM_REQUIRED: 'database,auth', DATABASE_URL: POOLED_URL }),
    )

    // Assert
    expect(issues.map((issue) => issue.variable)).toEqual([
      'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
      'CLERK_SECRET_KEY',
    ])
  })

  it('PLATFORM_REQUIRED에 database가 있고, DATABASE_URL은 있지만, 다른 DB 변수가 잘못되었으면, 잘못된 변수만 오류로 반환한다', () => {
    // Act
    const issues = issuesOf(
      parsePlatformConfig({
        PLATFORM_REQUIRED: 'database',
        DATABASE_URL: POOLED_URL,
        DATABASE_POOL_MAX: 'abc',
      }),
    )

    // Assert
    expect(issues.map((issue) => issue.variable)).toEqual(['DATABASE_POOL_MAX'])
  })

  it('PLATFORM_REQUIRED에 auth가 있고, Clerk 변수 2개 중 1개만 있으면, 없는 변수만 오류로 반환한다', () => {
    // Act
    const issues = issuesOf(
      parsePlatformConfig({ PLATFORM_REQUIRED: 'auth', CLERK_SECRET_KEY: 'sk_test_def' }),
    )

    // Assert
    expect(issues.map((issue) => issue.variable)).toEqual(['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY'])
  })

  it('PLATFORM_REQUIRED는 공백, 대소문자, 중복을 정리한 목록이다', () => {
    // Act
    const config = configOf(
      parsePlatformConfig({
        PLATFORM_REQUIRED: ' Database , database,',
        DATABASE_URL: POOLED_URL,
      }),
    )

    // Assert
    expect(config.required).toEqual(['database'])
  })

  it('PLATFORM_REQUIRED에 알 수 없는 구성 요소가 있으면, 오류를 반환한다', () => {
    // Act
    const issues = issuesOf(parsePlatformConfig({ PLATFORM_REQUIRED: 'database,storage' }))

    // Assert
    expect(issues).toContainEqual({
      variable: 'PLATFORM_REQUIRED',
      message: expect.stringContaining('storage') as unknown as string,
    })
  })

  it.each([
    ['다른 DB의 주소', 'mysql://app_user:pw-secret-1@db.example.com/app'],
    ['주소 형식이 아닌 값', 'pw-secret-1 not a url'],
    ['호스트가 없는 주소', 'postgresql://app_user:pw-secret-1@/neondb'],
  ])(
    'DATABASE_URL이 Postgres 주소 형식이 아니면(%s), 오류 메시지에 주소 값을 포함하지 않는다',
    (_, url) => {
      // Act
      const issues = issuesOf(parsePlatformConfig({ DATABASE_URL: url }))

      // Assert
      expect(issues.map((issue) => issue.variable)).toEqual(['DATABASE_URL'])
      expect(JSON.stringify(issues)).not.toContain('pw-secret-1')
      expect(JSON.stringify(issues)).not.toContain('app_user')
    },
  )

  it('Clerk 키가 1개만 있으면, 누락된 변수 이름을 오류로 반환한다', () => {
    // Act
    const issues = issuesOf(
      parsePlatformConfig({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_abc' }),
    )

    // Assert
    expect(issues.map((issue) => issue.variable)).toEqual(['CLERK_SECRET_KEY'])
  })

  it('Clerk 키가 2개 모두 있으면, 인증 설정이 있고, 웹훅 서명 비밀 값은 없어도 된다', () => {
    // Act
    const config = configOf(
      parsePlatformConfig({
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_abc',
        CLERK_SECRET_KEY: 'sk_test_def',
      }),
    )

    // Assert
    expect(config.auth).toEqual({
      publishableKey: 'pk_test_abc',
      secretKey: 'sk_test_def',
      webhookSigningSecret: null,
    })
  })

  it('PLATFORM_ADMIN_EMAILS는 앞뒤 공백을 제거하고, 소문자로 바꾼 목록이다', () => {
    // Act
    const config = configOf(
      parsePlatformConfig({ PLATFORM_ADMIN_EMAILS: ' Admin@Example.com , ops+team@example.com ,' }),
    )

    // Assert
    expect(config.platformAdminEmails).toEqual(['admin@example.com', 'ops+team@example.com'])
  })

  it('PLATFORM_ADMIN_EMAILS에 이메일 형식이 아닌 항목이 있으면, 값을 포함하지 않은 오류를 반환한다', () => {
    // Act
    const issues = issuesOf(
      parsePlatformConfig({ PLATFORM_ADMIN_EMAILS: 'admin@example.com, private-name' }),
    )

    // Assert
    expect(issues.map((issue) => issue.variable)).toEqual(['PLATFORM_ADMIN_EMAILS'])
    expect(JSON.stringify(issues)).not.toContain('private-name')
  })

  it.each([
    ['1', 1],
    ['20', 20],
    [' 7 ', 7],
  ])('DATABASE_POOL_MAX가 %s이면, 최대 연결 수는 %i다', (value, expected) => {
    // Act
    const config = configOf(
      parsePlatformConfig({ DATABASE_URL: POOLED_URL, DATABASE_POOL_MAX: value }),
    )

    // Assert
    expect(config.database?.poolMax).toBe(expected)
  })

  it.each(['0', '21', '1.5', 'abc', '-1', '5e1'])(
    'DATABASE_POOL_MAX가 1~20의 정수가 아니면(%s), 오류를 반환한다',
    (value) => {
      // Act
      const issues = issuesOf(
        parsePlatformConfig({ DATABASE_URL: POOLED_URL, DATABASE_POOL_MAX: value }),
      )

      // Assert
      expect(issues.map((issue) => issue.variable)).toEqual(['DATABASE_POOL_MAX'])
    },
  )

  it('빈 문자열인 변수는 없음으로 해석한다', () => {
    // Arrange: 공개 E2E는 플랫폼 변수를 빈 값으로 지정해 .env 파일의 값을 사용하지 않는다.
    const env = {
      DATABASE_URL: '',
      DATABASE_URL_UNPOOLED: ' ',
      DATABASE_POOL_MAX: '',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: '',
      CLERK_SECRET_KEY: '',
      CLERK_WEBHOOK_SIGNING_SECRET: '',
      PLATFORM_ADMIN_EMAILS: '',
      PLATFORM_REQUIRED: '',
    }

    // Act
    const config = configOf(parsePlatformConfig(env))

    // Assert
    expect(config).toEqual({
      database: null,
      auth: null,
      required: [],
      platformAdminEmails: [],
    })
  })

  it.each([
    ['require', 'verify-full'],
    ['prefer', 'verify-full'],
    ['verify-ca', 'verify-full'],
    ['disable', 'disable'],
    ['verify-full', 'verify-full'],
  ])('DATABASE_URL의 sslmode=%s는 sslmode=%s로 해석한다', (mode, expected) => {
    // Act
    const config = configOf(
      parsePlatformConfig({
        DATABASE_URL: `postgresql://app_user:pw-secret-1@localhost:5433/postgres?sslmode=${mode}`,
      }),
    )

    // Assert
    expect(new URL(config.database?.url ?? '').searchParams.get('sslmode')).toBe(expected)
  })

  it('DATABASE_URL을 정규화한 뒤 다른 DB 변수에 오류가 있어도, 오류에는 두 주소의 값, 사용자 이름, 비밀번호를 포함하지 않는다', () => {
    // Act
    const issues = issuesOf(
      parsePlatformConfig({
        DATABASE_URL: POOLED_URL,
        DATABASE_URL_UNPOOLED:
          'mysql://app_user:pw-secret-1@ep-cool.ap-southeast-1.aws.neon.tech/neondb',
        DATABASE_POOL_MAX: 'abc',
      }),
    )

    // Assert
    expect(issues.map((issue) => issue.variable)).toEqual([
      'DATABASE_POOL_MAX',
      'DATABASE_URL_UNPOOLED',
    ])
    const text = JSON.stringify(issues)
    for (const secret of ['pw-secret-1', 'app_user', 'ep-cool', 'neondb', 'sslmode']) {
      expect(text).not.toContain(secret)
    }
  })

  it('정규화한 주소는 채널 바인딩 같은 다른 인자를 유지한다', () => {
    // Act
    const config = configOf(parsePlatformConfig({ DATABASE_URL: POOLED_URL }))

    // Assert
    expect(config.database?.url).toBe(
      'postgresql://app_user:pw-secret-1@ep-cool-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full&channel_binding=require',
    )
  })
})

describe('describePlatformConfig', () => {
  it('로그에 사용하는 설명은 호스트 이름과 구성 요소만 포함하고, 주소, 사용자 이름, 비밀번호, 키를 포함하지 않는다', () => {
    // Arrange
    const config = configOf(
      parsePlatformConfig({
        DATABASE_URL: POOLED_URL,
        DATABASE_URL_UNPOOLED: UNPOOLED_URL,
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_abc',
        CLERK_SECRET_KEY: 'sk_test_def',
        PLATFORM_REQUIRED: 'database,auth',
      }),
    )

    // Act
    const description = describePlatformConfig(config)

    // Assert
    expect(description).toContain('ep-cool-pooler.ap-southeast-1.aws.neon.tech')
    for (const secret of ['pw-secret-1', 'app_user', 'sslmode', 'sk_test_def', 'pk_test_abc']) {
      expect(description).not.toContain(secret)
    }
  })

  it('설정이 없으면, 구성 요소마다 미설정으로 설명한다', () => {
    // Act
    const description = describePlatformConfig(configOf(parsePlatformConfig({})))

    // Assert
    expect(description).toBe('database=not_configured auth=not_configured required=none')
  })
})
