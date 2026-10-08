import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const dir = 'docs/operations/enterprise-ai-economics/v5-restore-reader-fix'
const sources = [
  'src/infrastructure/db/backup.ts',
  'test/support/v5-fixed-format-fixture.ts',
  'test/integration/db/enterprise/v5-reader-writer-restore.test.ts',
  'test/integration/db/enterprise/v5-whole-family-restore-rejection.test.ts',
  'test/integration/db/enterprise/v5-restore-reader-integrity.test.ts',
]
const owning = [
  'test/integration/db/enterprise/v5-format-reader-matrix.test.ts',
  'test/integration/db/enterprise/v5-reader-writer-restore.test.ts',
  'test/integration/db/enterprise/v5-fixed-manifest-atomicity.test.ts',
  'test/integration/db/enterprise/v5-whole-family-restore-rejection.test.ts',
  'test/integration/infrastructure/v5-legacy-reader-matrix.test.ts',
  'test/integration/db/enterprise/v5-restore-reader-integrity.test.ts',
]
const regression = [
  'test/integration/infrastructure/enterprise-legacy-baseline.test.ts',
  'test/integration/infrastructure/url-share-state-codec.test.ts',
  'test/integration/application/platform/billing-actuals.test.ts',
  'test/integration/db/enterprise/backup-restore.test.ts',
  'test/integration/db/enterprise/review-export-storage.test.ts',
  'test/integration/db/tca-evaluation-repository.test.ts',
  'test/unit/infrastructure/persistence/tca-engine-artifact-registry.test.ts',
  'test/unit/infrastructure/persistence/tca-archive-integrity.test.ts',
  'test/integration/db/enterprise/investment-portfolios.test.ts',
  'test/integration/db/enterprise/unit-of-work-extensions.test.ts',
  'test/integration/http/enterprise/review-shares-api.test.ts',
  'test/integration/db/enterprise/observation-economic-evaluation.test.ts',
]
const commands = [
  [
    'owning-green',
    [
      'exec',
      'vitest',
      'run',
      ...owning,
      '--reporter=default',
      '--reporter=json',
      '--outputFile=' + dir + '/owning-green-results.json.raw',
    ],
  ],
  [
    'selected-regression',
    [
      'exec',
      'vitest',
      'run',
      ...regression,
      '--reporter=default',
      '--reporter=json',
      '--outputFile=' + dir + '/regression-results.json.raw',
    ],
  ],
  ['typecheck', ['typecheck']],
  [
    'scoped-lint',
    [
      'exec',
      'eslint',
      ...sources,
      dir + '/red-check.mjs',
      dir + '/verify.mjs',
      '--max-warnings',
      '0',
    ],
  ],
  [
    'format',
    ['exec', 'prettier', '--check', ...sources, dir + '/red-check.mjs', dir + '/verify.mjs'],
  ],
  ['architecture', ['lint:arch']],
]
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex'),
  checks = []
for (const [name, args] of commands) {
  const startUtc = new Date().toISOString()
  console.log(name + ' started')
  const r = spawnSync('pnpm.cmd', args, {
    shell: true,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0', V5_EVIDENCE_DIRECTORY: dir },
  })
  const log = (r.stdout ?? '') + (r.stderr ?? '')
  writeFileSync(dir + '/' + name + '.log.raw', log)
  checks.push({
    name,
    command: ['pnpm', ...args].join(' '),
    startUtc,
    endUtc: new Date().toISOString(),
    exit: r.status,
    log: name + '.log.raw',
    logHash: sha(Buffer.from(log)),
  })
  writeFileSync(
    dir + '/quality.json',
    JSON.stringify(
      {
        base: '278a930ceb685f60ef4add69f8aa6a44c805f5f7',
        productOwnership: ['src/infrastructure/db/backup.ts'],
        checks,
        sources: sources.map((path) => ({ path, sha256: sha(readFileSync(path)) })),
        scope:
          'minimal three fixed reader registrations; no SQL/UoW/composition changes; no full gate rerun',
      },
      null,
      2,
    ) + '\n',
  )
  console.log(name + ' exit=' + r.status + '\n' + log.slice(-1500))
}
process.exitCode = checks.some((row) => row.exit !== 0) ? 1 : 0
