import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
const dir = 'docs/operations/enterprise-ai-economics/v5-restore-reader-fix'
const args = [
  'exec',
  'vitest',
  'run',
  'test/integration/db/enterprise/v5-whole-family-restore-rejection.test.ts',
  'test/integration/db/enterprise/v5-restore-reader-integrity.test.ts',
  '--reporter=default',
  '--reporter=json',
  '--outputFile=' + dir + '/red-results.json.raw',
]
const startUtc = new Date().toISOString(),
  backupHash = createHash('sha256')
    .update(readFileSync('src/infrastructure/db/backup.ts'))
    .digest('hex')
const r = spawnSync('pnpm.cmd', args, {
  shell: true,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, FORCE_COLOR: '0', V5_EVIDENCE_DIRECTORY: dir },
})
const log = (r.stdout ?? '') + (r.stderr ?? '')
writeFileSync(dir + '/red.log.raw', log)
for (const file of [
  'integrity-vectors.json',
  'restore-canary-resource.json',
  'restore-canary-contract.json',
  'restore-canary-portfolio.json',
])
  if (existsSync(dir + '/' + file)) copyFileSync(dir + '/' + file, dir + '/red-' + file)
const results = JSON.parse(readFileSync(dir + '/red-results.json.raw', 'utf8'))
writeFileSync(
  dir + '/red-quality.json',
  JSON.stringify(
    {
      base: '278a930ceb685f60ef4add69f8aa6a44c805f5f7',
      command: ['pnpm', ...args].join(' '),
      startUtc,
      endUtc: new Date().toISOString(),
      exit: r.status,
      backupHash,
      passed: results.numPassedTests,
      failed: results.numFailedTests,
      skipped: results.numPendingTests,
    },
    null,
    2,
  ) + '\n',
)
console.log(
  'RED exit=' +
    r.status +
    ' passed=' +
    results.numPassedTests +
    ' failed=' +
    results.numFailedTests +
    ' skipped=' +
    results.numPendingTests,
)
console.log(log.slice(-1400))
process.exitCode = r.status ?? 1
