import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const expected = ['/', '/mix', '/crossover', '/hardware', '/experiments', '/catalog', '/report']
const distDir = resolve(process.env.NEXT_DIST_DIR ?? '.next')
const manifestPath = resolve(distDir, 'prerender-manifest.json')
// 번들 자료는 사용하는 화면에서만 동적으로 불러온다. 조회 화면의 초기 JS에 자료가 있으면 거부한다.
// 벤치마크 스냅숏은 측정 실행 링크, GPU 가격 목록은 목록 ID로 확인한다.
const bundledData = [
  { name: '벤치마크 스냅숏', pattern: /SemiAnalysisAI\/InferenceX\/actions\/runs/ },
  { name: 'GPU 가격 목록', pattern: /gpu-prices-\d{4}-\d{2}/ },
]

function initialChunks(route) {
  const html = readFileSync(
    resolve(distDir, 'server/app', `${route === '/' ? 'index' : route.slice(1)}.html`),
    'utf8',
  )
  return [...new Set(html.match(/static\/chunks\/[\w.~-]+\.js/g) ?? [])]
}

try {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const missing = expected.filter((route) => !Object.hasOwn(manifest.routes ?? {}, route))
  if (missing.length > 0) throw new Error(`정적 렌더링이 아닌 조회 화면: ${missing.join(', ')}`)
  const violations = expected.flatMap((route) =>
    initialChunks(route).flatMap((chunk) => {
      const text = readFileSync(resolve(distDir, chunk), 'utf8')
      return bundledData
        .filter(({ pattern }) => pattern.test(text))
        .map(({ name }) => `${route} ${chunk}: ${name}`)
    }),
  )
  if (violations.length > 0) {
    throw new Error(`조회 화면의 초기 JS에 번들 자료가 있다.\n${violations.join('\n')}`)
  }
  console.log(`조회 화면 ${expected.length}개가 정적 경로이고, 초기 JS에 번들 자료가 없다.`)
} catch (error) {
  console.error(error instanceof Error ? error.message : '정적 경로를 확인하지 못했다.')
  process.exitCode = 1
}
