import { Pool, type PoolConfig } from 'pg'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parsePlatformConfig, type PlatformConfig } from '@/infrastructure/config/platform-config'
import { createDatabaseClient } from '@/infrastructure/db/client'

const LOCAL_URL = 'postgresql://postgres:local-pw@localhost:5433/postgres?sslmode=disable'

function configWith(env: Record<string, string>): PlatformConfig {
  const result = parsePlatformConfig(env)
  if (!result.ok) {
    throw new Error('설정 해석이 실패했다')
  }
  return result.config
}

describe('createDatabaseClient', () => {
  const pools: Pool[] = []

  afterEach(async () => {
    // 테스트가 닫지 않은 풀을 닫는다. 이미 닫은 풀을 다시 닫으면, pg가 예외를 발생시킨다.
    await Promise.all(
      pools
        .splice(0)
        .filter((pool) => !pool.ended)
        .map((pool) => pool.end()),
    )
  })

  function recordingFactory(created: PoolConfig[]) {
    return (config: PoolConfig): Pool => {
      created.push(config)
      const pool = new Pool(config)
      pools.push(pool)
      return pool
    }
  }

  it('연결 풀을 유휴 시간 5초, 연결 제한 시간 10초, 설정의 최대 연결 수로 만든다', () => {
    // Arrange
    const created: PoolConfig[] = []
    const attach = vi.fn()
    const client = createDatabaseClient({ createPool: recordingFactory(created), attach })

    // Act
    const result = client.getDatabase(
      configWith({ DATABASE_URL: LOCAL_URL, DATABASE_POOL_MAX: '3' }),
    )

    // Assert
    expect(result.ok).toBe(true)
    expect(created).toEqual([
      {
        connectionString: LOCAL_URL,
        max: 3,
        idleTimeoutMillis: 5_000,
        connectionTimeoutMillis: 10_000,
      },
    ])
    expect(attach).toHaveBeenCalledTimes(1)
    expect(attach).toHaveBeenCalledWith(pools[0])
  })

  it('같은 설정으로 다시 요청하면, 연결 풀을 다시 만들지 않고, 같은 DB 인스턴스를 반환한다', () => {
    // Arrange
    const created: PoolConfig[] = []
    const client = createDatabaseClient({ createPool: recordingFactory(created), attach: vi.fn() })
    const config = configWith({ DATABASE_URL: LOCAL_URL })

    // Act
    const first = client.getDatabase(config)
    const second = client.getDatabase(config)

    // Assert
    expect(created).toHaveLength(1)
    expect(first.ok && second.ok && first.db === second.db).toBe(true)
  })

  it('DB 설정이 없으면, 연결을 만들지 않고, PLATFORM_NOT_CONFIGURED 오류를 반환한다', () => {
    // Arrange
    const created: PoolConfig[] = []
    const attach = vi.fn()
    const client = createDatabaseClient({ createPool: recordingFactory(created), attach })

    // Act
    const result = client.getDatabase(configWith({}))

    // Assert
    expect(result).toEqual({ ok: false, code: 'PLATFORM_NOT_CONFIGURED' })
    expect(created).toEqual([])
    expect(attach).not.toHaveBeenCalled()
  })

  it('close는 만든 연결 풀을 닫고, 다음 요청에서 새 풀을 만든다', async () => {
    // Arrange
    const created: PoolConfig[] = []
    const client = createDatabaseClient({ createPool: recordingFactory(created), attach: vi.fn() })
    const config = configWith({ DATABASE_URL: LOCAL_URL })
    client.getDatabase(config)

    // Act
    await client.close()
    client.getDatabase(config)

    // Assert
    expect(created).toHaveLength(2)
    expect(pools[0]?.ended).toBe(true)
  })

  it('연결 풀의 유휴 연결 오류는 프로세스를 종료하지 않고, DB 오류 코드만 로그 한 줄로 기록한다', () => {
    // Arrange: pg 연결 풀은 유휴 연결이 끊기면 'error' 이벤트를 발생시키고, 오류에 연결 정보(client)를 추가한다.
    const lines: string[] = []
    const client = createDatabaseClient({
      createPool: recordingFactory([]),
      attach: vi.fn(),
      log: (line) => lines.push(line),
    })
    client.getDatabase(configWith({ DATABASE_URL: LOCAL_URL }))
    const pool = pools[0] as Pool
    const error = Object.assign(new Error('terminating connection for user "app_user"'), {
      severity: 'FATAL',
      code: '57P01',
      client: { user: 'app_user', host: 'ep-cool.ap-southeast-1.aws.neon.tech' },
    })

    // Act
    pool.emit('error', error)

    // Assert
    expect(pool.listenerCount('error')).toBe(1)
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      { event: 'db_pool_error', dbCode: '57P01' },
    ])
  })
})
