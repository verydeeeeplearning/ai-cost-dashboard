import { describe, expect, it } from 'vitest'
import { QUOTA_LIMITS, quotaViolation } from '@/domain/platform/quotas'

describe('사용량 한도', () => {
  it.each([
    ['projectsPerOrganization', 50],
    ['scenariosPerProject', 100],
    ['revisionsPerScenario', 500],
    ['revisionsPerOrganization', 2000],
    ['storageBytesPerOrganization', 50 * 1024 * 1024],
    ['revisionsPerUser24Hours', 200],
    ['activeLinksPerRevision', 20],
    ['pendingInvitationsPerOrganization', 50],
  ] as const)('%s 한도를 확인한다', (name, limit) => {
    expect(QUOTA_LIMITS[name]).toBe(limit)
    expect(quotaViolation(name, limit - 1, 1)).toBeNull()
    expect(quotaViolation(name, limit, 1)).toEqual({ quota: name, limit })
  })

  it('음수 사용량과 소수 증가량은 한도 확인 전에 거부한다', () => {
    expect(() => quotaViolation('projectsPerOrganization', -1, 1)).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
    expect(() => quotaViolation('projectsPerOrganization', 1, 0.5)).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
  })
})
