import { describe, expect, it, vi } from 'vitest'
import type { PlatformConfig } from '@/infrastructure/config/platform-config'
import { callRoute } from '../../../support/http'

const config: PlatformConfig = {
  database: null,
  auth: null,
  required: [],
  platformAdminEmails: [],
}

vi.mock('@/infrastructure/config/server-container', () => ({
  getServerContainer: () => ({
    config,
    identity: () => ({
      currentActor: { current: async () => ({ kind: 'anonymous' }) },
      identityProvider: {
        verifiedProfile: async () => ({ verifiedEmail: null, displayName: null }),
      },
    }),
    routes: {
      config,
      requestId: () => 'request-1',
      now: () => 1000,
      log: () => undefined,
    },
  }),
}))
vi.mock('@/infrastructure/db/client', () => ({
  getDatabase: () => ({ ok: false, code: 'PLATFORM_NOT_CONFIGURED' }),
}))

describe('Clerk 설치 전 플랫폼 경로', () => {
  it('POST /api/me는 인증 설정이 없으므로, 503 PLATFORM_NOT_CONFIGURED다', async () => {
    const { platformRoute } = await import('@/infrastructure/http/routes/platform-composition')
    const response = await callRoute(
      platformRoute('C2'),
      new Request('https://example.test/api/me', {
        method: 'POST',
        headers: {
          Origin: 'https://example.test',
          Authorization: 'Bearer session-token',
          'Content-Type': 'application/json',
        },
        body: '{}',
      }),
    )
    expect(response).toMatchObject({ status: 503, body: { code: 'PLATFORM_NOT_CONFIGURED' } })
    expect((response.body as { requestId: string }).requestId).toBe(
      response.headers.get('x-request-id'),
    )
  })
})
