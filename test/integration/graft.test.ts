import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'

const fixtureRoot = mkdtempSync(join(tmpdir(), 'ai cost graft '))
const runner = resolve('scripts/graft.mjs')
const command = (args: string[]) =>
  spawnSync(process.execPath, [runner, ...args], {
    cwd: fixtureRoot,
    encoding: 'utf8',
    timeout: 60_000,
    maxBuffer: 8 * 1024 * 1024,
    env: {
      ...process.env,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require="${join(fixtureRoot, 'offline.cjs').replaceAll('\\', '/')}"`,
    },
  })

beforeAll(() => {
  // 실제 비밀 값이나 보관 자료를 읽지 않고, 같은 경로의 시험 자료를 생성한다.
  for (const folder of ['src', 'api', '_DELETE_REVIEW', 'sources']) {
    mkdirSync(join(fixtureRoot, folder))
  }
  writeFileSync(join(fixtureRoot, 'src/cost.ts'), 'export function computeCost() { return 2 }\n')
  writeFileSync(
    join(fixtureRoot, 'src/view.tsx'),
    "import { computeCost } from './cost'\nexport const CostView = () => <div>{computeCost()}</div>\n",
  )
  writeFileSync(join(fixtureRoot, 'api/cost.py'), 'def compute_python_cost():\n    return 3\n')
  writeFileSync(join(fixtureRoot, '_DELETE_REVIEW/old.ts'), 'export function excludedArchive() {}')
  writeFileSync(join(fixtureRoot, 'sources/old.py'), 'def excluded_source():\n    return 0\n')
  writeFileSync(join(fixtureRoot, '.env.local'), 'GRAFT_MODEL=excluded_secret_fixture\n')
  writeFileSync(
    join(fixtureRoot, 'offline.cjs'),
    `const fs = require('node:fs')
const denyNetwork = () => {
  fs.writeFileSync(${JSON.stringify(join(fixtureRoot, 'network-attempt.txt'))}, 'attempted')
  throw new Error('시험에서 외부 요청을 차단했다.')
}
globalThis.fetch = denyNetwork
for (const name of ['node:http', 'node:https']) {
  const client = require(name)
  client.request = denyNetwork
  client.get = denyNetwork
}
`,
  )
  spawnSync('git', ['init', '--quiet'], { cwd: fixtureRoot })
  // 추적 파일도 허용한 입력 경로 밖이면 제외해야 한다.
  spawnSync('git', ['add', 'src', 'api', '_DELETE_REVIEW', 'sources'], { cwd: fixtureRoot })
})

afterAll(() => {
  if (
    dirname(fixtureRoot) !== resolve(tmpdir()) ||
    !basename(fixtureRoot).startsWith('ai cost graft ')
  )
    throw new Error('시험 정리 경로가 지정한 임시 폴더 범위 밖이다.')
  rmSync(fixtureRoot, { recursive: true, force: true })
})

test('최초 조회는 제한한 범위의 캐시를 생성하고 JSON 출력 형식을 유지한다', () => {
  expect(command(['check']).status).toBe(1)
  const mapped = command(['map', '--json'])
  expect(mapped.status, mapped.stderr).toBe(0)
  expect(JSON.parse(mapped.stdout)).toEqual(expect.any(Object))
  expect(command(['build', '--deep']).status).toBe(1)
}, 60_000)

test('구조 그래프는 필요한 언어만 분석하고 보관·비밀·초기 자료를 제외한다', () => {
  const built = command(['build'])
  expect(built.status, built.stderr).toBe(0)
  const graph = readFileSync(join(fixtureRoot, 'graft/.graph/wiring.json'), 'utf8')
  expect(graph).toContain('src/cost.ts')
  expect(graph).toContain('src/view.tsx')
  expect(graph).toContain('api/cost.py')
  expect(graph).not.toContain('excludedArchive')
  expect(graph).not.toContain('excluded_source')
  expect(graph).not.toContain('excluded_secret_fixture')
  expect(command(['check']).status).toBe(0)

  const found = command(['ask', 'computeCost', '--source'])
  expect(found.status, found.stderr).toBe(0)
  expect(found.stdout).toContain('computeCost')
  expect(found.stdout).toContain('src/cost.ts')
  const callers = command(['callers', 'computeCost'])
  expect(callers.status, callers.stderr).toBe(0)
  expect(callers.stdout).toContain('CostView')

  writeFileSync(join(fixtureRoot, 'src/cost.ts'), 'export function updatedCost() { return 4 }\n')
  expect(command(['check']).status).toBe(1)
  const refreshed = command(['ask', 'updatedCost', '--source'])
  expect(refreshed.status, refreshed.stderr).toBe(0)
  expect(refreshed.stdout).toContain('updatedCost')
  expect(command(['check']).status).toBe(0)
  const freshGraph = readFileSync(join(fixtureRoot, 'graft/.graph/wiring.json'), 'utf8')
  expect(freshGraph).not.toContain('excludedArchive')
  expect(freshGraph).not.toContain('excluded_source')
  expect(() => readFileSync(join(fixtureRoot, 'network-attempt.txt'))).toThrow()
}, 60_000)
