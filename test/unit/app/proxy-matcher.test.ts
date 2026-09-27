import { describe, expect, it } from 'vitest'
import { config } from '@/proxy'

const matcher = new RegExp(`^${config.matcher}$`)

describe('Clerk Proxy 경로 범위', () => {
  it('보호 API 경로를 포함한다', () => {
    for (const path of [
      '/api/me',
      '/api/me/invitations',
      '/api/organizations',
      '/api/invitations/00000000-0000-4000-8000-000000000301/accept',
      '/api/projects',
      '/api/scenarios',
      '/api/calculations',
      '/api/budget-baselines/00000000-0000-4000-8000-000000000401/approve',
      '/api/public-links/00000000-0000-4000-8000-000000000501/revoke',
      '/api/optimization-experiments',
    ]) {
      expect(matcher.test(path), path).toBe(true)
    }
  })

  it('공개 조회 API와 웹훅, 화면 경로를 제외한다', () => {
    for (const path of [
      '/api/health',
      '/api/catalog/current',
      '/api/catalog/models',
      '/api/shared-revision',
      '/api/webhooks/clerk',
      '/',
      '/mix',
      '/sign-in',
    ]) {
      expect(matcher.test(path), path).toBe(false)
    }
  })
})
