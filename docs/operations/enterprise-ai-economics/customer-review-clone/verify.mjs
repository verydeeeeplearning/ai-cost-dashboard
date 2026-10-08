import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const directory = 'docs/operations/enterprise-ai-economics/customer-review-clone'
const files = [
  'src/domain/enterprise/customer-review.ts',
  'src/application/enterprise/ports/customer-review-repository.ts',
  'src/application/enterprise/ports/customer-review-unit-of-work.ts',
  'src/application/enterprise/use-cases/create-customer-review.ts',
  'test/support/customer-review-clone.ts',
  'test/unit/application/enterprise/customer-review-clone.test.ts',
  'test/unit/domain/enterprise/customer-review.test.ts',
]
const checks = [
  [
    'owning',
    [
      'exec',
      'vitest',
      'run',
      files[5],
      files[6],
      '--reporter=json',
      '--outputFile=' + directory + '/owning.json',
    ],
  ],
  [
    'regression',
    [
      'exec',
      'vitest',
      'run',
      'test/unit/application/enterprise/evidence-fixtures.test.ts',
      'test/unit/application/enterprise/evidence-review.test.ts',
      'test/unit/application/enterprise/evidence-gap-current-access.test.ts',
      'test/unit/application/enterprise/evidence-rights-guards.test.ts',
      'test/unit/domain/enterprise/context.test.ts',
      'test/integration/http/enterprise/evidence-api.test.ts',
      '--reporter=json',
      '--outputFile=' + directory + '/regression.json',
    ],
  ],
  ['typecheck', ['typecheck']],
  ['architecture', ['lint:arch']],
  ['eslint', ['exec', 'eslint', ...files]],
  [
    'format',
    ['exec', 'prettier', '--check', ...files, directory + '/README.md', directory + '/verify.mjs'],
  ],
  ['database-drift', ['db:check']],
]
const results = []
for (const [name, args] of checks) {
  const startedAt = new Date().toISOString()
  const result = spawnSync('pnpm.cmd', args, {
    cwd: root,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  })
  const path = resolve(root, directory, name + '.log.raw')
  writeFileSync(path, (result.stdout ?? '') + (result.stderr ?? ''))
  const bytes = readFileSync(path)
  results.push({
    name,
    command: ['pnpm', ...args],
    startedAt,
    finishedAt: new Date().toISOString(),
    exitCode: result.status,
    signal: result.signal,
    log: relative(root, path).replaceAll('\\', '/'),
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  })
  writeFileSync(resolve(root, directory, 'checks.json'), JSON.stringify(results, null, 2) + '\n')
  process.stdout.write(name + ': exit ' + result.status + '\n')
}
if (results.some((row) => row.exitCode !== 0)) process.exitCode = 1
