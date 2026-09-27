import { afterEach, describe, expect, it } from 'vitest'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { createHealthRoute } from '@/infrastructure/http/routes/health'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { callRoute } from '../../support/http'

const DB_ENV = {
  DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
}

const healthRequest = () => new Request('http://localhost:3000/api/health')

describe('GET /api/health', () => {
  const databases: TestDatabase[] = []

  afterEach(async () => {
    await Promise.all(databases.splice(0).map((database) => database.close().catch(() => {})))
  })

  async function open(): Promise<TestDatabase> {
    const database = await createTestDatabase()
    databases.push(database)
    return database
  }

  it('DB가 응답하면, status ok와 database ok를 반환한다', async () => {
    // Arrange
    const database = await open()
    const container = createServerContainer(
      { ...DB_ENV, VERCEL_REGION: 'sin1' },
      { database: database.db, log: () => {} },
    )

    // Act
    const response = await callRoute(createHealthRoute(container), healthRequest())

    // Assert
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      status: 'ok',
      database: 'ok',
      auth: 'not_configured',
      region: 'sin1',
      commit: null,
    })
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('DB 설정이 없으면, database not_configured를 반환한다', async () => {
    // Arrange
    const container = createServerContainer({}, { log: () => {} })

    // Act
    const response = await callRoute(createHealthRoute(container), healthRequest())

    // Assert
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ status: 'ok', database: 'not_configured' })
  })

  it('DB 연결이 실패하면, 200, status degraded, database unavailable을 반환한다', async () => {
    // Arrange: 닫은 PGlite는 질의를 거부한다.
    const database = await open()
    await database.close()
    const container = createServerContainer(DB_ENV, { database: database.db, log: () => {} })

    // Act
    const response = await callRoute(createHealthRoute(container), healthRequest())

    // Assert
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ status: 'degraded', database: 'unavailable' })
  })

  it('DB가 제한 시간 안에 응답하지 않으면, database unavailable을 반환한다', async () => {
    // Arrange
    const pending = { execute: () => new Promise<never>(() => {}) }
    const container = createServerContainer(DB_ENV, {
      database: pending,
      healthTimeoutMs: 20,
      log: () => {},
    })

    // Act
    const response = await callRoute(createHealthRoute(container), healthRequest())

    // Assert
    expect(response.body).toMatchObject({ status: 'degraded', database: 'unavailable' })
  })

  it('commit은 VERCEL_GIT_COMMIT_SHA의 앞 7자이고, VERCEL_GIT_COMMIT_SHA가 없으면, null이다', async () => {
    // Arrange
    const withCommit = createServerContainer(
      { VERCEL_GIT_COMMIT_SHA: '759a7ae0f1e2d3c4b5a6' },
      { log: () => {} },
    )
    const withoutCommit = createServerContainer({}, { log: () => {} })

    // Act
    const first = await callRoute(createHealthRoute(withCommit), healthRequest())
    const second = await callRoute(createHealthRoute(withoutCommit), healthRequest())

    // Assert
    expect(first.body).toMatchObject({ commit: '759a7ae' })
    expect(second.body).toMatchObject({ commit: null })
  })

  it('인증 설정이 있으면, auth는 configured다', async () => {
    // Arrange
    const container = createServerContainer(
      { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_abc', CLERK_SECRET_KEY: 'sk_test_def' },
      { log: () => {} },
    )

    // Act
    const response = await callRoute(createHealthRoute(container), healthRequest())

    // Assert
    expect(response.body).toMatchObject({ auth: 'configured' })
  })

  it('설정 해석에 실패하면, 변수 이름만 로그에 기록하고, 모든 구성 요소를 미설정으로 처리한다', async () => {
    // Arrange
    const lines: string[] = []
    const container = createServerContainer(
      { DATABASE_URL: 'mysql://user:pw-secret@db.example.com/app' },
      { log: (line) => lines.push(line) },
    )

    // Act
    const response = await callRoute(createHealthRoute(container), healthRequest())

    // Assert
    expect(response.body).toMatchObject({ database: 'not_configured' })
    expect(lines.join('\n')).toContain('DATABASE_URL')
    expect(lines.join('\n')).not.toContain('pw-secret')
  })
})
