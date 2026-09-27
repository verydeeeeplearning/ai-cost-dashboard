import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const expected = ['/', '/mix', '/crossover', '/experiments', '/catalog', '/report']
const manifestPath = resolve(process.env.NEXT_DIST_DIR ?? '.next', 'prerender-manifest.json')

try {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const missing = expected.filter((route) => !Object.hasOwn(manifest.routes ?? {}, route))
  if (missing.length > 0) throw new Error(`정적 렌더링이 아닌 조회 화면: ${missing.join(', ')}`)
  console.log(`조회 화면 ${expected.length}개가 정적 경로다.`)
} catch (error) {
  console.error(error instanceof Error ? error.message : '정적 경로를 확인하지 못했다.')
  process.exitCode = 1
}
