import type { EnvironmentVariables } from '@/infrastructure/config/platform-config'

/** Vercel 배포 주소와 로컬 개발 주소를 Clerk 세션의 허용 출처로 정규화한다. */
export function authorizedParties(env: EnvironmentVariables): string[] {
  const parties: string[] = []
  for (const value of [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_URL, env.VERCEL_BRANCH_URL]) {
    if (value === undefined || value.trim() === '') continue
    try {
      const url = new URL(value.startsWith('https://') ? value : `https://${value}`)
      if (
        url.protocol === 'https:' &&
        url.username === '' &&
        url.password === '' &&
        url.pathname === '/' &&
        url.search === '' &&
        url.hash === ''
      ) {
        parties.push(url.origin)
      }
    } catch {
      // 올바르지 않은 배포 주소를 허용 목록에 넣지 않는다.
    }
  }
  if (env.VERCEL_ENV === undefined) {
    for (const port of [3000, 3100, 3200]) {
      parties.push(`http://localhost:${port}`, `http://127.0.0.1:${port}`)
    }
  }
  return [...new Set(parties)]
}
