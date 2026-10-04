import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const cli = join(dirname(require.resolve('@nanonets/graft/package.json')), 'dist/cli.js')
const [command = 'map', ...args] = process.argv.slice(2)
const commands = ['build', 'check', 'map', 'ask', 'skeleton', 'callers', 'grep', 'mcp']

if (!commands.includes(command) || (command === 'build' && args.length > 0)) {
  console.error('Graft는 build, check, map, ask, skeleton, callers, grep, mcp 명령을 지원합니다.')
  console.error('build는 프로젝트의 고정 입력 범위로 실행하므로 추가 인자를 받지 않습니다.')
  process.exit(1)
}

// 입력 범위는 그래프의 신선도 기록에 저장되므로 조회 시 자동 갱신에도 유지된다.
const inputs = [
  'src',
  'test',
  'scripts',
  'api',
  'next.config.ts',
  'vitest.config.mts',
  'playwright.config.ts',
  'playwright.platform.config.ts',
  'drizzle.config.ts',
  'eslint.config.mjs',
]
const buildArgs = ['build', ...inputs.flatMap((path) => ['--only-dir', path])]
const env = {
  ...process.env,
  DO_NOT_TRACK: '1',
  GRAFT_NO_UPKEEP: '1',
  GRAFT_NO_GITIGNORE: '1',
  GRAFT_NO_IGNORE: '1',
  GRAFT_NO_REFRESH: '0',
  GRAFT_TRAIL_AUTOPUSH: '0',
  GRAFT_DIR: 'graft',
  DOTENV_CONFIG_PATH: process.platform === 'win32' ? 'NUL' : '/dev/null',
  DOTENV_CONFIG_QUIET: 'true',
}

function run(cliArgs, bootstrap = false) {
  const result = spawnSync(process.execPath, [cli, ...cliArgs], {
    env,
    // 최초 조회의 JSON과 MCP 표준 출력을 그래프 생성 로그와 구분한다.
    stdio: bootstrap ? ['inherit', 2, 2] : 'inherit',
    windowsHide: true,
  })
  if (result.error) console.error(result.error.message)
  return result.status ?? 1
}

// 새 checkout에서도 조회 전에 제한한 범위의 그래프를 생성한다. check는 신선도만 검사한다.
if (command !== 'build' && command !== 'check' && !existsSync('graft/.graph/wiring.json')) {
  const status = run(buildArgs, true)
  if (status !== 0) process.exit(status)
}
process.exit(run(command === 'build' ? buildArgs : [command, ...args]))
