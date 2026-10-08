import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
const report = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const root = process.cwd()
const expected = 'enterprise-customer-materials'
if (path.basename(root) !== expected) throw new Error('전용 worktree가 필요하다')
const own = [
  'src/domain/enterprise/customer-review-materials.ts',
  'src/application/enterprise/ports/customer-review-material-repository.ts',
  'src/application/enterprise/ports/customer-review-material-resolver.ts',
  'src/application/enterprise/ports/customer-review-evaluation-dispatcher.ts',
  'src/application/enterprise/ports/customer-review-material-unit-of-work.ts',
  'src/application/enterprise/use-cases/revise-customer-review-materials.ts',
  'test/support/customer-review-materials.ts',
  'test/unit/application/enterprise/customer-review-materials.test.ts',
  'test/unit/domain/enterprise/customer-review-materials.test.ts',
]
const relative = path.relative(root, report).replaceAll(path.sep, '/')
const commands = [
  [
    'owning',
    [
      'exec',
      'vitest',
      'run',
      own[7],
      own[8],
      '--reporter=json',
      '--outputFile=' + relative + '/owning-final.json',
    ],
  ],
  [
    'regression',
    [
      'exec',
      'vitest',
      'run',
      'test/unit/application/enterprise/customer-review-clone.test.ts',
      'test/unit/domain/enterprise/customer-review.test.ts',
      'test/unit/application/enterprise/evidence-fixtures.test.ts',
      'test/unit/application/enterprise/evidence-review.test.ts',
      'test/unit/application/enterprise/evidence-gap-current-access.test.ts',
      'test/unit/application/enterprise/evidence-rights-guards.test.ts',
      'test/unit/domain/enterprise/context.test.ts',
      'test/integration/http/customer-review-production.test.ts',
      '--reporter=json',
      '--outputFile=' + relative + '/regression.json',
    ],
  ],

  [
    'baseline-regression',
    [
      'exec',
      'vitest',
      'run',
      'test/unit/infrastructure/persistence/enterprise-ui-customer-preparation.test.ts',
      '--reporter=json',
      '--outputFile=' + relative + '/baseline-regression.json',
    ],
  ],
  ['typecheck', ['typecheck']],

  ['typecheck-leaf', ['exec', 'tsc', '--noEmit', '--project', relative + '/tsconfig-leaf.json']],
  ['arch', ['lint:arch']],
  ['lint', ['exec', 'eslint', ...own]],
  [
    'format',
    [
      'exec',
      'prettier',
      '--check',
      ...own,
      relative + '/README.md',
      relative + '/verify.mjs',
      relative + '/finalize.mjs',
      relative + '/tsconfig-leaf.json',
    ],
  ],
  ['dbcheck', ['db:check']],
]
const requested = process.argv.slice(2)
if (requested.some((name) => !commands.some(([n]) => n === name)))
  throw new Error('알려진 검증 이름만 사용할 수 있다')
const checks =
  requested.length && fs.existsSync(path.join(report, 'checks.json'))
    ? JSON.parse(fs.readFileSync(path.join(report, 'checks.json'), 'utf8')).filter(
        (c) => !requested.includes(c.name),
      )
    : []
for (const [name, args] of commands) {
  if (requested.length && !requested.includes(name)) continue
  const start = Date.now()
  const r = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', args, {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 16 * 1024 * 1024,
  })
  const text = (r.stdout ?? '') + (r.stderr ?? '') + (r.error ? '\n' + String(r.error) : '')
  const logfile = name + '-final.log'
  fs.writeFileSync(path.join(report, logfile), text)
  checks.push({
    name,
    command: 'pnpm ' + args.join(' '),
    exitCode: r.status,
    status: r.status === 0 ? 'PASS' : 'FAIL',
    durationMs: Date.now() - start,
    log: logfile,
    bytes: Buffer.byteLength(text),
    sha256: createHash('sha256').update(text).digest('hex'),
  })
  process.stdout.write(name + ': ' + r.status + '\n')
}
fs.writeFileSync(path.join(report, 'checks.json'), JSON.stringify(checks, null, 2) + '\n')
if (
  checks.some((c) => !['typecheck', 'baseline-regression'].includes(c.name) && c.status !== 'PASS')
)
  process.exitCode = 1
