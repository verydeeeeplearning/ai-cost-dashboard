import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it } from 'vitest'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import {
  checkAppliedMigrations,
  describeDeployFailure,
  newlyAppliedTags,
  planDeploy,
} from '@/infrastructure/db/deploy'

const POOLED =
  'postgresql://app_user:pw-secret-1@ep-cool-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'
const UNPOOLED =
  'postgresql://app_user:pw-secret-1@ep-cool.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'
const LOCAL = 'postgresql://postgres@127.0.0.1:5433/postgres?sslmode=disable'

function plan(env: Record<string, string>, args: readonly string[] = []) {
  return planDeploy(parsePlatformConfig(env), env, args)
}

describe('planDeploy', () => {
  it('DB 설정이 없고, 필수가 아니면, 건너뛰기를 반환한다', () => {
    // Act
    const result = plan({ VERCEL_ENV: 'preview' })

    // Assert
    expect(result.action).toBe('skip')
    expect(result.message).toContain('preview')
  })

  it('database가 필수이고, DB 설정이 없으면, 누락된 변수 이름과 함께 실패를 반환한다', () => {
    // Act
    const result = plan({ VERCEL_ENV: 'production', PLATFORM_REQUIRED: 'database' })

    // Assert
    expect(result.action).toBe('fail')
    expect(result.message).toContain('DATABASE_URL')
  })

  it('VERCEL_ENV가 없고, --local 인자가 없으면, 실행을 거부한다', () => {
    // Act
    const result = plan({ DATABASE_URL: LOCAL })

    // Assert
    expect(result.action).toBe('fail')
    expect(result.message).toContain('--local')
  })

  it('--local 인자가 있으면, VERCEL_ENV 없이 DATABASE_URL로 마이그레이션을 적용한다', () => {
    // Act
    const result = plan({ DATABASE_URL: LOCAL }, ['--local'])

    // Assert
    expect(result).toMatchObject({
      action: 'migrate',
      target: { url: LOCAL, host: '127.0.0.1', environment: 'local' },
    })
  })

  it('Vercel 환경에서는 직접 연결 주소(DATABASE_URL_UNPOOLED)로 마이그레이션을 적용한다', () => {
    // Act
    const result = plan({
      VERCEL_ENV: 'production',
      DATABASE_URL: POOLED,
      DATABASE_URL_UNPOOLED: UNPOOLED,
    })

    // Assert
    expect(result).toMatchObject({
      action: 'migrate',
      target: {
        host: 'ep-cool.ap-southeast-1.aws.neon.tech',
        environment: 'production',
      },
    })
    expect(result.action === 'migrate' && result.target.url).toContain('sslmode=verify-full')
  })

  it('Vercel 환경에서 DATABASE_URL_UNPOOLED가 없으면, 실패를 반환한다', () => {
    // Act
    const result = plan({ VERCEL_ENV: 'preview', DATABASE_URL: POOLED })

    // Assert
    expect(result.action).toBe('fail')
    expect(result.message).toContain('DATABASE_URL_UNPOOLED')
  })

  it('출력 문구는 대상 호스트 이름만 포함하고, 사용자 이름과 비밀번호를 포함하지 않는다', () => {
    // Arrange
    const results = [
      plan({ VERCEL_ENV: 'production', DATABASE_URL: POOLED, DATABASE_URL_UNPOOLED: UNPOOLED }),
      plan({ VERCEL_ENV: 'preview', DATABASE_URL: POOLED }),
      plan({
        VERCEL_ENV: 'preview',
        DATABASE_URL: 'mysql://app_user:pw-secret-1@db.example.com/x',
      }),
    ]

    // Act
    const messages = results.map((result) => result.message)

    // Assert
    expect(messages[0]).toContain('ep-cool.ap-southeast-1.aws.neon.tech')
    for (const message of messages) {
      expect(message).not.toContain('pw-secret-1')
      expect(message).not.toContain('app_user')
    }
  })
})

describe('describeDeployFailure', () => {
  it.each([
    [
      '마이그레이션 SQL 오류(DrizzleQueryError의 cause)',
      new DrizzleQueryError(
        'create table probe_t (id int)',
        ['param-secret'],
        Object.assign(new Error('relation "probe_t" already exists'), {
          severity: 'ERROR',
          code: '42P07',
        }),
      ),
      'error=DrizzleQueryError, code=42P07',
    ],
    [
      '호스트 이름 조회 실패',
      Object.assign(new Error('getaddrinfo ENOTFOUND ep-cool.ap-southeast-1.aws.neon.tech'), {
        code: 'ENOTFOUND',
        hostname: 'ep-cool.ap-southeast-1.aws.neon.tech',
      }),
      'error=Error, code=ENOTFOUND',
    ],
    [
      '비밀번호 인증 실패',
      Object.assign(new Error('password authentication failed for user "app_user"'), {
        severity: 'FATAL',
        code: '28P01',
      }),
      'error=Error, code=28P01',
    ],
  ])('%s는 오류 클래스 이름과 코드만 출력한다', (_, error, expected) => {
    // Act
    const message = describeDeployFailure(error)

    // Assert
    expect(message).toContain(expected)
    for (const secret of ['probe_t', 'param-secret', 'ep-cool', 'app_user', 'already exists']) {
      expect(message).not.toContain(secret)
    }
  })
})

describe('checkAppliedMigrations', () => {
  const expected = [
    { tag: '0000_foundation', when: 100, hash: 'hash-0' },
    { tag: '0001_reference', when: 200, hash: 'hash-1' },
  ]

  it('모든 파일의 적용 기록이 있고, 해시가 같으면, 문제가 없다', () => {
    // Act
    const problems = checkAppliedMigrations(expected, [
      { hash: 'hash-0', createdAt: 100 },
      { hash: 'hash-1', createdAt: 200 },
    ])

    // Assert
    expect(problems).toEqual([])
  })

  it('적용 기록이 없는 파일, 적용 뒤 바뀐 파일, 파일이 없는 적용 기록을 모두 보고한다', () => {
    // Act: 0000은 적용 뒤 내용이 바뀌었고, 0001은 건너뛰었으며, 다른 브랜치의 기록(300)이 있다.
    const problems = checkAppliedMigrations(expected, [
      { hash: 'hash-0-edited', createdAt: 100 },
      { hash: 'hash-other', createdAt: 300 },
    ])

    // Assert
    expect(problems).toEqual([
      '적용한 내용과 파일 내용이 다르다: 0000_foundation',
      '적용 기록이 없다: 0001_reference',
      '마이그레이션 파일이 없는 적용 기록이 있다(created_at=300)',
    ])
  })

  it('새로 적용한 파일은 적용 전 기록에 없고, 적용 뒤 기록에 있는 파일이다', () => {
    // Act
    const tags = newlyAppliedTags(
      expected,
      [{ hash: 'hash-0', createdAt: 100 }],
      [
        { hash: 'hash-0', createdAt: 100 },
        { hash: 'hash-1', createdAt: 200 },
      ],
    )

    // Assert
    expect(tags).toEqual(['0001_reference'])
  })
})
