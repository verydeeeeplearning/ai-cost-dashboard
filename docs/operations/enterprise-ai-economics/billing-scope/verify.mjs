import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { resolve, basename } from 'node:path'
if (basename(process.cwd()) !== 'enterprise-billing-scope')
  throw new Error('전용 billing worktree에서만 실행한다.')
const folder = 'docs/operations/enterprise-ai-economics/billing-scope'
const files = [
  'src/domain/enterprise/billing-scope-comparison.ts',
  'src/application/enterprise/ports/billing-scope-reader.ts',
  'src/application/enterprise/dtos/billing-scope-comparison.ts',
  'src/application/enterprise/use-cases/compare-billing-scope.ts',
  'src/infrastructure/db/repositories/billing-scope-reader.ts',
  'test/support/billing-scope-fixture.ts',
  'test/unit/domain/enterprise/billing-scope-contract.test.ts',
  'test/unit/domain/enterprise/billing-scope-counterfactual.test.ts',
  'test/integration/application/platform/enterprise/billing-scope-comparison.test.ts',
  'test/integration/db/enterprise/billing-scope-correction-signal.test.ts',
]
const checks = [
  [
    'owning-tests',
    [
      'exec',
      'vitest',
      'run',
      ...files.filter((f) => f.endsWith('.test.ts')),
      '--reporter=json',
      '--outputFile',
      `${folder}/test-results.json`,
    ],
  ],
  ['typecheck', ['typecheck']],
  ['lint-arch', ['lint:arch']],
  ['lint-owned', ['exec', 'eslint', ...files, '--max-warnings=0']],
  [
    'format-owned',
    [
      'exec',
      'prettier',
      '--check',
      ...files,
      `${folder}/verify.mjs`,
      `${folder}/contract.md`,
      `${folder}/report.md`,
    ],
  ],
]
const results = []
for (const [name, args] of checks) {
  const startedAt = new Date().toISOString()
  const result = spawnSync('pnpm.cmd', args, {
    shell: true,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0' },
  })
  const output =
    String(result.stdout ?? '') +
    String(result.stderr ?? '') +
    (result.error ? String(result.error) : '')
  writeFileSync(
    resolve(folder, `${name}.log`),
    output === '' ? '' : output.replace(/\r\n/g, '\n').trimEnd() + '\n',
    'utf8',
  )
  const entry = {
    name,
    command: `pnpm ${args.join(' ')}`,
    exitCode: result.status,
    status: result.status === 0 ? 'PASS' : 'FAIL',
    startedAt,
    completedAt: new Date().toISOString(),
    evidence: `${folder}/${name}.log`,
  }
  results.push(entry)
  writeFileSync(
    resolve(folder, 'verification.json'),
    JSON.stringify(
      { cwd: process.cwd(), baseline: '4100210013e64103328e4c6eef8b3bf8d2f8f419', files, results },
      null,
      2,
    ) + '\n',
    'utf8',
  )
  process.stdout.write(`${name}: ${entry.status} (exit ${entry.exitCode})\n`)
}
process.exit(results.every((r) => r.status === 'PASS') ? 0 : 1)
