import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const root = process.cwd()
const directory = resolve(root, 'docs/operations/enterprise-ai-economics/v5-format-restore')
mkdirSync(directory, { recursive: true })
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const sources = [
  'test/support/v5-fixed-format-fixture.ts',
  'test/support/v5-investment-family-fixture.ts',
  'test/integration/db/enterprise/v5-format-reader-matrix.test.ts',
  'test/integration/db/enterprise/v5-reader-writer-restore.test.ts',
  'test/integration/db/enterprise/v5-fixed-manifest-atomicity.test.ts',
  'test/integration/db/enterprise/v5-whole-family-restore-rejection.test.ts',
  'test/integration/infrastructure/v5-legacy-reader-matrix.test.ts',
]
const owning = sources.filter((path) => path.endsWith('.test.ts'))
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
    'owning',
    [
      'exec',
      'vitest',
      'run',
      ...owning,
      '--reporter=default',
      '--reporter=json',
      '--outputFile=' + directory.replaceAll('\\', '/') + '/owning-results.json.raw',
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
      '--outputFile=' + directory.replaceAll('\\', '/') + '/selected-regression-results.json.raw',
    ],
  ],
  ['typecheck', ['typecheck']],
  ['scoped-lint', ['exec', 'eslint', ...sources, '--max-warnings', '0']],
  ['format', ['exec', 'prettier', '--check', ...sources]],
  ['architecture', ['lint:arch']],
]
const checks = []
for (const [name, args] of commands) {
  const startUtc = new Date().toISOString()
  process.stdout.write(name + ' started\n')
  const result = spawnSync('pnpm.cmd', args, {
    cwd: root,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0' },
  })
  const log = String(result.stdout ?? '') + String(result.stderr ?? '')
  writeFileSync(resolve(directory, name + '.log.raw'), log)
  const check = {
    name,
    command: ['pnpm', ...args].join(' '),
    startUtc,
    endUtc: new Date().toISOString(),
    exit: result.status,
    error: result.error?.message ?? null,
    log: name + '.log.raw',
    logHash: sha(Buffer.from(log)),
  }
  checks.push(check)
  writeFileSync(
    resolve(directory, 'quality.json'),
    JSON.stringify(
      {
        base: '999283eca01c348a1128c31aa399008a3f7a1b0b',
        boundary:
          'V5 owning plus selected existing regression; no full test/coverage/lint/build/db check rerun',
        checks,
        sources: sources.map((path) => ({ path, sha256: sha(readFileSync(resolve(root, path))) })),
      },
      null,
      2,
    ) + '\n',
  )
  process.stdout.write(name + ' exit=' + result.status + '\n' + log.slice(-1800) + '\n')
}
const reused = []
for (const [folder, manifestFile] of [
  ['durable-review-exports', 'manifest.json'],
  ['local-review-share-browser', 'evidence-manifest.json'],
]) {
  const folderPath = 'docs/operations/enterprise-ai-economics/' + folder
  const manifest = JSON.parse(readFileSync(resolve(root, folderPath, manifestFile), 'utf8'))
  const rows = Array.isArray(manifest) ? manifest : manifest.artifacts
  const artifacts = rows.map((row) => {
    const path = folderPath + '/' + row.path
    const git = spawnSync('git', ['show', 'HEAD:' + path], {
      cwd: root,
      maxBuffer: 32 * 1024 * 1024,
    })
    if (git.status !== 0) throw new Error('git original artifact read failed: ' + path)
    const actual = sha(git.stdout)
    return {
      path,
      bytes: git.stdout.length,
      sha256: actual,
      expected: row.sha256,
      pass: actual === row.sha256 && git.stdout.length === row.bytes,
    }
  })
  reused.push({
    folder,
    manifestHash: sha(readFileSync(resolve(root, folderPath, manifestFile))),
    basis: 'raw Git HEAD object bytes, preserved original evidence',
    artifacts,
  })
}
const receipt = JSON.parse(
  readFileSync(
    resolve(
      root,
      'docs/operations/enterprise-ai-economics/durable-review-exports/artifacts/stored-receipt.json',
    ),
    'utf8',
  ),
)
const pdf = readFileSync(
  resolve(
    root,
    'docs/operations/enterprise-ai-economics/durable-review-exports/artifacts/stored-review.pdf',
  ),
)
const actualArtifact = {
  basis: 'prior actual Chromium generated and persisted PDF, no new renderer run',
  data: receipt.data,
  bytes: pdf.length,
  sha256: sha(pdf),
  receiptContentHash: receipt.receipt.contentHash,
  pass: sha(pdf) === receipt.receipt.contentHash && pdf.subarray(0, 5).toString() === '%PDF-',
}
writeFileSync(
  resolve(directory, 'reused-artifact-evidence.json'),
  JSON.stringify({ reused, actualArtifact }, null, 2) + '\n',
)
const integration = resolve(
  root,
  '../enterprise-integration/.data/integration-full-999283e-detached-20261008',
)
const command = JSON.parse(readFileSync(resolve(integration, 'command.json'), 'utf8'))
const result = JSON.parse(readFileSync(resolve(integration, 'test-results.json'), 'utf8'))
const verification = JSON.parse(
  readFileSync(resolve(integration, 'source-verification.json'), 'utf8'),
)
const layer = JSON.parse(readFileSync(resolve(integration, 'layer-analysis.json'), 'utf8'))
writeFileSync(
  resolve(directory, 'consumed-common-gate.json'),
  JSON.stringify(
    {
      source: 'read only integration owner evidence; no full gate rerun',
      sourceDirectory: integration,
      command,
      verification,
      nativeResult: {
        success: result.success,
        numTotalTests: result.numTotalTests,
        numPassedTests: result.numPassedTests,
        numFailedTests: result.numFailedTests,
        numPendingTests: result.numPendingTests,
        numPassedTestSuites: result.numPassedTestSuites,
        numFailedTestSuites: result.numFailedTestSuites,
      },
      application: layer.application,
      proofHashes: [
        'command.json',
        'test-results.json',
        'source-verification.json',
        'layer-analysis.json',
      ].map((path) => ({ path, sha256: sha(readFileSync(resolve(integration, path))) })),
      warning:
        'source 999283e only; this V5 leaf and later production changes are outside that gate',
    },
    null,
    2,
  ) + '\n',
)
process.stdout.write(
  'prior artifacts ' +
    reused.reduce((n, row) => n + row.artifacts.length, 0) +
    '; PDF bytes/hash match=' +
    actualArtifact.pass +
    '\n',
)
process.exitCode =
  checks.some((check) => check.exit !== 0) ||
  reused.some((row) => row.artifacts.some((artifact) => !artifact.pass)) ||
  !actualArtifact.pass
    ? 1
    : 0
