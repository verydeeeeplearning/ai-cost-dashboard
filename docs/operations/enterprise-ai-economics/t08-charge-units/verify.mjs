import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const report = resolve('docs/operations/enterprise-ai-economics/t08-charge-units')
const owning = 'test/unit/domain/tca/charge-units.test.ts'
const regressions = [
  'test/unit/domain/tca/ledger.test.ts',
  'test/unit/infrastructure/persistence/tca-ledger-schema.test.ts',
  'test/unit/infrastructure/persistence/tca-engine-artifact-registry.test.ts',
  'test/unit/infrastructure/persistence/tca-archive-integrity.test.ts',
  'test/unit/infrastructure/persistence/tca-95fe-archive-integrity.test.ts',
  'test/unit/infrastructure/persistence/tca-95fe-engine-replay.test.ts',
  'test/integration/infrastructure/enterprise-legacy-baseline.test.ts',
  'test/integration/db/tca-evaluation-repository.test.ts',
]
const code = ['src/domain/tca/charge-units.ts', 'test/support/tca/charge-units-fixture.ts', owning]
const checks = [
  [
    'owning',
    [
      'exec',
      'vitest',
      'run',
      owning,
      '--reporter=json',
      '--outputFile=' + resolve(report, 'owning.json'),
    ],
  ],
  [
    'regression',
    [
      'exec',
      'vitest',
      'run',
      ...regressions,
      '--reporter=json',
      '--outputFile=' + resolve(report, 'regression.json'),
    ],
  ],
  ['typecheck', ['typecheck']],
  ['lint-arch', ['lint:arch']],
  ['lint', ['exec', 'eslint', ...code, '--max-warnings=0']],
  [
    'format',
    [
      'exec',
      'prettier',
      '--check',
      ...code,
      resolve(report, 'README.md'),
      resolve(report, 'verify.mjs'),
    ],
  ],
]
const results = []
for (const [name, args] of checks) {
  const startedAt = new Date().toISOString()
  const child = spawnSync('pnpm.cmd', args, {
    shell: true,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  })
  writeFileSync(
    resolve(report, name + '.log.raw'),
    (child.stdout ?? '') + (child.stderr ?? ''),
    'utf8',
  )
  const result = {
    name,
    args,
    startedAt,
    endedAt: new Date().toISOString(),
    exitCode: child.status,
    error: child.error?.message ?? null,
  }
  results.push(result)
  writeFileSync(resolve(report, 'checks.json'), JSON.stringify(results, null, 2) + '\n', 'utf8')
  process.stdout.write(JSON.stringify({ name, exitCode: child.status }) + '\n')
}
if (results.some((result) => result.exitCode !== 0)) process.exitCode = 1
