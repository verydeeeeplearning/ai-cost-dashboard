import { describe, expect, it } from 'vitest'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { planDeploy } from '@/infrastructure/db/deploy'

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

  it('VERCEL_ENV가 없고 --local 인자가 없으면, 실행을 거부한다', () => {
    // Act
    const result = plan({ DATABASE_URL: LOCAL })

    // Assert
    expect(result.action).toBe('fail')
    expect(result.message).toContain('--local')
  })

  it('--local 인자가 있으면, VERCEL_ENV 없이 DATABASE_URL로 적용한다', () => {
    // Act
    const result = plan({ DATABASE_URL: LOCAL }, ['--local'])

    // Assert
    expect(result).toMatchObject({
      action: 'migrate',
      target: { url: LOCAL, host: '127.0.0.1', environment: 'local' },
    })
  })

  it('Vercel 환경은 직접 연결 주소(DATABASE_URL_UNPOOLED)로 적용한다', () => {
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
