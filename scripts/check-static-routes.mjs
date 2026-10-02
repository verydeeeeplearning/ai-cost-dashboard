import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const expected = [
  '/',
  '/mix',
  '/crossover',
  '/hardware',
  '/models',
  '/workloads',
  '/experiments',
  '/catalog',
  '/report',
  '/report/brief',
]
const distDir = resolve(process.env.NEXT_DIST_DIR ?? '.next')
const manifestPath = resolve(distDir, 'prerender-manifest.json')
// 번들 자료와 그래프 라이브러리는 사용하는 화면에서만 동적으로 불러온다. 조회 화면의 초기 JS에 있으면, 거부한다.
// 벤치마크 스냅숏은 측정 실행 링크, GPU 가격 목록은 항목 ID(예를 들어 aws-h100-on-demand), 모델 성능 스냅숏은 출처
// 제목, ECharts는 차트 요소에 기록하는 속성 이름으로 확인한다. 현재 자료 감시(2D 6-2)가 목록 ID 상수를 초기 JS에서
// 사용하므로, GPU 가격 목록은 목록 ID가 아니라 자료 파일에만 있는 항목 ID로 확인한다.
const deferredModules = [
  { name: '벤치마크 스냅숏', pattern: /SemiAnalysisAI\/InferenceX\/actions\/runs/ },
  { name: 'GPU 가격 목록', pattern: /[a-z0-9]+-h100-on-demand/ },
  { name: '모델 성능 스냅숏', pattern: /Capabilities & benchmarking/ },
  { name: '그래프 라이브러리(ECharts)', pattern: /_echarts_instance_/ },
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
      return deferredModules
        .filter(({ pattern }) => pattern.test(text))
        .map(({ name }) => `${route} ${chunk}: ${name}`)
    }),
  )
  if (violations.length > 0) {
    throw new Error(
      `조회 화면의 초기 JS에 번들 자료나 그래프 라이브러리가 있다.\n${violations.join('\n')}`,
    )
  }
  console.log(
    `조회 화면 ${expected.length}개가 정적 경로이고, 초기 JS에 번들 자료와 그래프 라이브러리가 없다.`,
  )
} catch (error) {
  console.error(error instanceof Error ? error.message : '정적 경로를 확인하지 못했다.')
  process.exitCode = 1
}
