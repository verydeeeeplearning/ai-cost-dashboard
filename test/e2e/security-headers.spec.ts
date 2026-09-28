import { test, expect } from '@playwright/test'

test('모든 화면과 API 응답이 보안 머리글을 포함한다', async ({ request }) => {
  for (const path of [
    '/',
    '/mix',
    '/crossover',
    '/experiments',
    '/report',
    '/catalog',
    '/shared',
    '/privacy',
    '/sign-in',
    '/sign-up',
    '/me',
    '/projects',
    '/settings/organization',
    '/api/health',
    '/api/catalog/current',
    '/api/catalog/models',
    '/api/catalog/releases/unknown',
    '/api/shared-revision',
    '/api/shared-revision/export?format=csv',
    '/api/me',
    '/api/projects',
  ]) {
    const response = await request.get(path)
    const headers = response.headers()
    expect(headers['x-content-type-options'], path).toBe('nosniff')
    expect(headers['content-security-policy'], path).toBe("frame-ancestors 'none'")
    expect(headers['permissions-policy'], path).toBe('camera=(), microphone=(), geolocation=()')
    expect(headers['referrer-policy'], path).toBe(
      path.startsWith('/shared') || path.startsWith('/api/shared-revision')
        ? 'no-referrer'
        : 'strict-origin-when-cross-origin',
    )
    if (/^\/(api\/|shared|sign-in|sign-up|me|projects|settings)/.test(path))
      expect(headers['x-robots-tag'], path).toBe('noindex, nofollow')
  }
})
