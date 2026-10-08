import { spawnSync } from 'node:child_process'
import { writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const dir = 'docs/operations/enterprise-ai-economics/v5-format-restore'
const quality = JSON.parse(readFileSync(dir + '/quality.json', 'utf8'))
const files = quality.sources.map((row) => row.path),
  tests = files.filter((path) => path.endsWith('.test.ts'))
const checks = [
  [
    'owning-final',
    [
      'exec',
      'vitest',
      'run',
      ...tests,
      '--reporter=default',
      '--reporter=json',
      '--outputFile=' + dir + '/owning-final-results.json.raw',
    ],
  ],
  ['typecheck-final', ['typecheck']],
  ['scoped-lint-final', ['exec', 'eslint', ...files, '--max-warnings', '0']],
  ['format-final', ['exec', 'prettier', '--check', ...files, dir + '/verify.mjs']],
]
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
for (const [name, args] of checks) {
  process.stdout.write(name + ' started\n')
  const startUtc = new Date().toISOString()
  const r = spawnSync('pnpm.cmd', args, {
    shell: true,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0' },
  })
  const log = (r.stdout ?? '') + (r.stderr ?? '')
  writeFileSync(dir + '/' + name + '.log.raw', log)
  quality.checks.push({
    name,
    command: ['pnpm', ...args].join(' '),
    exit: r.status,
    startUtc,
    endUtc: new Date().toISOString(),
    log: name + '.log.raw',
    logHash: sha(Buffer.from(log)),
  })
  quality.sources = files.map((path) => ({ path, sha256: sha(readFileSync(path)) }))
  writeFileSync(dir + '/quality.json', JSON.stringify(quality, null, 2) + '\n')
  process.stdout.write(name + ' exit=' + r.status + '\n' + log.slice(-1200) + '\n')
}
process.exitCode = quality.checks
  .filter((row) => checks.some(([name]) => name === row.name))
  .some((row) => row.exit !== 0)
  ? 1
  : 0
