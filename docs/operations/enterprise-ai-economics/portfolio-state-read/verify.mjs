import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, relative, dirname } from 'node:path'
import { createHash } from 'node:crypto'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const directory = 'docs/operations/enterprise-ai-economics/portfolio-state-read'
const products = [
  'src/application/enterprise/ports/portfolio-budget-link-repository.ts',
  'src/application/enterprise/use-cases/read-portfolio-budget-state.ts',
  'src/infrastructure/db/repositories/enterprise-budget-link-repository.ts',
  'src/infrastructure/http/routes/enterprise-investment-state-api.ts',
  'src/app/api/organizations/[organizationId]/enterprise/portfolios/[portfolioId]/authorizations/route.ts',
  'src/app/api/organizations/[organizationId]/enterprise/portfolios/[portfolioId]/budget-links/route.ts',
  'test/support/portfolio-state-read.ts',
  'test/integration/http/enterprise/portfolio-state-read.test.ts',
]
const checks = [
  [
    'owning',
    [
      'exec',
      'vitest',
      'run',
      products[7],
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
      'test/integration/http/enterprise/investment-baseline-mapping-api.test.ts',
      'test/integration/http/enterprise/investment-authorization-api.test.ts',
      'test/integration/http/enterprise/portfolio-current-decision.test.ts',
      'test/integration/db/enterprise/investment-budget-links.test.ts',
      'test/integration/http/budgets.test.ts',
      'test/integration/http/enterprise/investment-portfolios-api.test.ts',
      '--reporter=json',
      '--outputFile=' + directory + '/regression.json',
    ],
  ],
  ['typecheck', ['typecheck']],
  ['architecture', ['lint:arch']],
  ['eslint', ['exec', 'eslint', ...products]],
  [
    'prettier',
    [
      'exec',
      'prettier',
      '--check',
      ...products,
      directory + '/verify.mjs',
      directory + '/README.md',
    ],
  ],
  ['database-drift', ['db:check']],
]
const selected = process.argv.slice(2)
if (selected.some((name) => !checks.some(([key]) => key === name)))
  throw new Error('알 수 없는 검증 이름이다.')
const results =
  selected.length === 0
    ? []
    : JSON.parse(readFileSync(resolve(root, directory, 'checks.json'), 'utf8'))
for (const [name, args] of checks.filter(
  ([name]) => selected.length === 0 || selected.includes(name),
)) {
  const start = new Date().toISOString()
  const command = spawnSync('pnpm.cmd', args, {
    cwd: root,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  })
  const log = (command.stdout ?? '') + (command.stderr ?? '')
  const path = resolve(root, directory, name + '.log.raw')
  writeFileSync(path, log)
  const result = {
    name,
    command: ['pnpm', ...args],
    startedAt: start,
    finishedAt: new Date().toISOString(),
    exitCode: command.status,
    signal: command.signal,
    log: relative(root, path).replaceAll('\\', '/'),
    bytes: readFileSync(path).length,
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
  }
  const previous = results.findIndex((row) => row.name === name)
  if (previous < 0) results.push(result)
  else results[previous] = result
  writeFileSync(resolve(root, directory, 'checks.json'), JSON.stringify(results, null, 2) + '\n')
  process.stdout.write(name + ': exit ' + command.status + '\n')
}
if (results.some((row) => row.exitCode !== 0)) process.exitCode = 1
