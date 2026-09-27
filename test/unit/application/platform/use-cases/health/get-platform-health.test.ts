import { describe, expect, it, vi } from 'vitest'
import type { DatabaseHealth } from '@/application/platform/ports/database-health'
import { GetPlatformHealth } from '@/application/platform/use-cases/health/get-platform-health'

function healthOf(result: 'ok' | 'unavailable'): DatabaseHealth {
  return { check: vi.fn(async () => result) }
}

describe('GetPlatformHealth', () => {
  it('DB가 응답하면, status ok와 database ok를 반환하고, 2초 제한으로 확인한다', async () => {
    // Arrange
    const database = healthOf('ok')
    const useCase = new GetPlatformHealth({
      database,
      authConfigured: true,
      region: 'sin1',
      commitSha: '0123456789abcdef',
    })

    // Act
    const health = await useCase.execute()

    // Assert
    expect(health).toEqual({
      status: 'ok',
      database: 'ok',
      auth: 'configured',
      region: 'sin1',
      commit: '0123456',
    })
    expect(database.check).toHaveBeenCalledWith(2_000)
  })

  it('DB 설정이 없으면, DB를 확인하지 않고, status ok와 database not_configured를 반환한다', async () => {
    // Arrange
    const useCase = new GetPlatformHealth({
      database: null,
      authConfigured: false,
      region: null,
      commitSha: null,
    })

    // Act
    const health = await useCase.execute()

    // Assert
    expect(health).toEqual({
      status: 'ok',
      database: 'not_configured',
      auth: 'not_configured',
      region: null,
      commit: null,
    })
  })

  it('DB를 확인하지 못하면, status degraded와 database unavailable을 반환한다', async () => {
    // Arrange
    const useCase = new GetPlatformHealth({
      database: healthOf('unavailable'),
      authConfigured: false,
      region: 'sin1',
      commitSha: null,
    })

    // Act
    const health = await useCase.execute()

    // Assert
    expect(health).toMatchObject({ status: 'degraded', database: 'unavailable' })
  })

  it.each([
    ['', null],
    ['  ', null],
    ['abc', 'abc'],
  ])('커밋 값 %j는 %j로 표시한다', async (commitSha, expected) => {
    // Arrange
    const useCase = new GetPlatformHealth({
      database: null,
      authConfigured: false,
      region: '',
      commitSha,
    })

    // Act
    const health = await useCase.execute()

    // Assert
    expect(health.commit).toBe(expected)
    expect(health.region).toBeNull()
  })
})
