import { afterEach, describe, it, expect, vi } from 'vitest'
import { localSyntheticToken } from '@/app/enterprise/server/server-workspace-session'
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
describe('소유한 로컬 시연 포트', () => {
  it.each([
    ['localhost', '56632', 'http:', '56632,56633', 'synthetic-session'],
    ['127.0.0.1', '56633', 'http:', '56632,56633', 'synthetic-session'],
    ['localhost', '56634', 'http:', '56632,56633', null],
    ['example.com', '56632', 'http:', '56632,56633', null],
    ['localhost', '56632', 'https:', '56632,56633', null],
    ['localhost', '56632', 'http:', '56632,wrong', null],
    ['localhost', '56632', 'http:', '56632,65536', null],
  ])(
    '호스트 %s 포트 %s의 실행 범위를 확인한다',
    async (hostname, port, protocol, setting, expected) => {
      vi.stubEnv('NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT', setting)
      vi.stubGlobal('window', { location: { hostname, port, protocol } })
      expect(await localSyntheticToken()).toBe(expected)
    },
  )
})
