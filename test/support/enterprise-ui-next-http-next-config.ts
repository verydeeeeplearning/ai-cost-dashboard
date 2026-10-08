import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import type { NextConfig } from 'next'
type LoadNextConfig = (typeof import('next/dist/server/config'))['default']
/** 이 격리 프로세스의 owning root만 loadConfig test-only customConfig 인자로 주입한다. 파일/전역 설정은 변경하지 않는다. */
export function installUiNextHttpConfig(root: string, config: NextConfig): void {
  const require = createRequire(import.meta.url),
    key = require.resolve('next/dist/server/config')
  const original = require(key) as { default: LoadNextConfig }
  const entry = require.cache[key]
  if (!entry) throw new Error('격리 Next config loader가 없습니다.')
  const load: LoadNextConfig = (...args) => {
    if (resolve(args[1]) !== resolve(root)) return original.default(...args)
    process.stdout.write('UI_NEXT_CONFIG_INJECTED\n')
    return original.default(args[0], args[1], { ...args[2], customConfig: config })
  }
  entry.exports = { ...original, __esModule: true, default: load }
}
