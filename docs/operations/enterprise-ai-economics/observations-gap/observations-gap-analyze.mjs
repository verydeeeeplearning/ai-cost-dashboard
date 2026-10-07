import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const reportDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(reportDir, '../../../..')
const integrationRoot = resolve(root, '../enterprise-integration')
const baseline = '35f28ba273defc577cb948b596393f8a83a9c3c6'
const workerBase = 'd367d566d0f443f9a2e8aa7719015431cd2169f2'
const beforePath = resolve(
  integrationRoot,
  '.data/integration-full-35f28ba/coverage/coverage-final.json',
)
const afterPath = resolve(root, '.data/observations-gap/coverage/coverage-final.json')
const testPath = resolve(root, '.data/observations-gap/test-results.json')
const sha = (data) => createHash('sha256').update(data).digest('hex')
const git = (...args) =>
  execFileSync(
    'git',
    [
      '-c',
      'safe.directory=' + integrationRoot.replaceAll('\\', '/'),
      '-c',
      'safe.directory=' + root.replaceAll('\\', '/'),
      ...args,
    ],
    { cwd: root, encoding: 'utf8' },
  ).trim()
const beforeRaw = readFileSync(beforePath)
const afterRaw = readFileSync(afterPath)
if (sha(beforeRaw) !== 'd2ab6d307e3da18fe6f669d9594b5d3d9c0f932a43b73b9acea47b41a02cca81')
  throw new Error('전체 native 기준선 hash가 고정 보고서와 다릅니다.')
if (git('diff', '--name-only', workerBase, '--', 'src', 'vitest.config.mts', 'pnpm-lock.yaml'))
  throw new Error('새 worktree의 제품·시험 설정·lock 파일이 기준선에서 바뀌었습니다.')
const relative = (p) => {
  const normalized = p.replaceAll('\\', '/')
  return normalized.slice(normalized.lastIndexOf('/src/') + 1)
}
const canonical = (v) => JSON.stringify(v)
const indexed = (raw) => new Map(Object.entries(JSON.parse(raw)).map(([p, v]) => [relative(p), v]))
const before = indexed(beforeRaw),
  after = indexed(afterRaw)
const changed = new Set(git('diff', '--name-only', baseline, workerBase, '--', 'src').split('\n'))
const files = [],
  beforeExcerpt = {},
  afterExcerpt = {}
const totals = { domain: 0, application: 0, infrastructure: 0, presentation: 0 }
for (const [file, b] of before) {
  const a = after.get(file)
  if (!a || changed.has(file)) continue
  const newSlots = []
  for (const [id, arms] of Object.entries(b.b)) {
    // 소스 blob과 map의 type/loc/locations 전체가 같을 때만 같은 arm으로 인정합니다.
    if (canonical(b.branchMap[id]) !== canonical(a.branchMap[id])) continue
    for (let arm = 0; arm < arms.length; arm++) {
      if (arms[arm] !== 0 || (a.b[id]?.[arm] ?? 0) <= 0) continue
      newSlots.push({
        branchId: id,
        arm,
        type: b.branchMap[id].type,
        loc: b.branchMap[id].loc,
        armLocation: b.branchMap[id].locations[arm],
        beforeHits: 0,
        afterHits: a.b[id][arm],
        status: 'PASS',
      })
    }
  }
  if (!newSlots.length) continue
  const baselineBlob = git('rev-parse', baseline + ':' + file)
  const workerBlob = git('rev-parse', workerBase + ':' + file)
  if (baselineBlob !== workerBlob) throw new Error('소스 blob 불일치: ' + file)
  const group = file.split('/')[1]
  if (!(group in totals)) throw new Error('알 수 없는 계층: ' + group)
  totals[group] += newSlots.length
  files.push({
    file,
    baselineBlob,
    workerBlob,
    count: newSlots.length,
    slots: newSlots,
    remainingOriginalZeroSlots: Object.entries(b.b).flatMap(([id, arms]) =>
      arms.flatMap((hits, arm) =>
        hits === 0 && !newSlots.some((s) => s.branchId === id && s.arm === arm)
          ? [
              {
                branchId: id,
                arm,
                map: b.branchMap[id],
                owningHits: a.b[id]?.[arm] ?? 0,
                status: 'UNRUN_NATIVE_SLOT',
              },
            ]
          : [],
      ),
    ),
  })
  beforeExcerpt[file] = { branchMap: b.branchMap, b: b.b }
  afterExcerpt[file] = { branchMap: a.branchMap, b: a.b }
}
const testRaw = readFileSync(testPath)
const results = JSON.parse(testRaw)
if (
  !results.success ||
  results.numFailedTests !== 0 ||
  results.numPassedTests !== 110 ||
  results.numPendingTests !== 0
)
  throw new Error('최종 owning 시험이 모두 통과하지 않았습니다.')
const output = (name, value) =>
  writeFileSync(resolve(reportDir, name), JSON.stringify(value, null, 2) + '\n')
mkdirSync(reportDir, { recursive: true })

const ownedApplication =
  /^src\/application\/(?:enterprise\/(?:demo-(?:economics|observations|planning)|use-cases\/(?:enterprise-operations|observations|service-outcomes|evaluate-economic-value))|platform\/use-cases\/billing\/budget-actuals|mappers\/actuals-export|use-cases\/import-throughput-measurements)\.ts$/
const remainingApplication = []
for (const [file, b] of before) {
  if (!ownedApplication.test(file)) continue
  const a = after.get(file)
  if (!a || changed.has(file)) continue
  const slots = []
  for (const [id, arms] of Object.entries(b.b)) {
    const sameMap = canonical(b.branchMap[id]) === canonical(a.branchMap[id])
    arms.forEach((hits, arm) => {
      if (hits !== 0 || (sameMap && (a.b[id]?.[arm] ?? 0) > 0)) return
      slots.push({
        branchId: id,
        arm,
        type: b.branchMap[id].type,
        loc: b.branchMap[id].loc,
        armLocation: b.branchMap[id].locations[arm],
        beforeHits: 0,
        owningHits: a.b[id]?.[arm] ?? 0,
        status: sameMap ? 'UNRUN_NATIVE_SLOT' : 'UNRUN_MAPPING_CHANGED',
      })
    })
  }
  if (slots.length)
    remainingApplication.push({
      file,
      baselineBlob: git('rev-parse', baseline + ':' + file),
      workerBlob: git('rev-parse', workerBase + ':' + file),
      count: slots.length,
      slots,
    })
}
output('observations-gap-remaining-application.json', {
  baseline,
  workerBase,
  scope:
    'Owned observations/actuals/economics/operations application files only; full global deficits are not inferred from this subset.',
  count: remainingApplication.reduce((n, f) => n + f.count, 0),
  files: remainingApplication,
})

output('observations-gap-baseline-native.json', beforeExcerpt)
output('observations-gap-owning-native.json', afterExcerpt)
const baselineGroups = JSON.parse(
  readFileSync(
    resolve(
      integrationRoot,
      'docs/operations/enterprise-ai-economics/full-regression/coverage-after-leafs/coverage-analysis.json',
    ),
    'utf8',
  ),
).groups
const providerVersion = JSON.parse(
  readFileSync(resolve(root, 'node_modules/@vitest/coverage-v8/package.json'), 'utf8'),
).version
const testFiles = [
  'test/unit/application/enterprise/observations-gap-demo-commands.test.ts',
  'test/integration/db/enterprise/observations-gap-application.test.ts',
  'test/integration/db/observations-gap-actual-periods.test.ts',
  'test/integration/db/enterprise/observations-gap-economic-provenance.test.ts',
  'test/unit/application/enterprise/observations-gap-throughput-dates.test.ts',
]
output('observations-gap-branch-proof.json', {
  format: 'observations-gap/native-branch-proof',
  version: 1,
  baseline,
  workerBase,
  providerVersion,
  before: { path: beforePath, sha256: sha(beforeRaw) },
  after: { path: afterPath, sha256: sha(afterRaw) },
  baselineSummary: Object.fromEntries(
    Object.entries(baselineGroups).map(([group, info]) => [group, info.metrics.branches]),
  ),
  minimumAdditionalRecordedSlots: totals,
  inference: {
    application: {
      baselineCovered: 8015,
      baselineTotal: 9105,
      additional: totals.application,
      remainingTo90IfOnlyTheseChanges: 8195 - 8015 - totals.application,
    },
    infrastructure: {
      baselineCovered: 8154,
      baselineTotal: 10207,
      additional: totals.infrastructure,
      remainingTo80IfOnlyTheseChanges: 8166 - 8154 - totals.infrastructure,
    },
    status: 'INFERENCE_ONLY_FULL_REGRESSION_UNRUN',
    note: '동일 source blob·native branchMap·arm의 union 하한이다. 최신 전체 회귀 결과나 분모 동일성의 보장이 아니다.',
  },
  sourceFilesChangedBetweenBaselines: [...changed].filter(Boolean),
  testSources: [...testFiles, 'test/support/observations-gap-economic-fixture.ts'].map((file) => ({
    file,
    sha256: sha(readFileSync(resolve(root, file))),
  })),
  files,
})
const { coverageMap: omittedCoverageMap, ...testReport } = results
void omittedCoverageMap
output('observations-gap-test-results.json', {
  ...testReport,
  omittedFields: ['coverageMap'],
  rawSource: { path: testPath, sha256: sha(testRaw) },
})
output('observations-gap-command.json', {
  ...JSON.parse(
    readFileSync(resolve(root, '.data/observations-gap/command.json'), 'utf8').replace(
      /^\uFEFF/,
      '',
    ),
  ),
  workerBase,
  baselineNativeSource: baseline,
  command:
    'pnpm exec vitest run ' +
    testFiles.join(' ') +
    ' --maxWorkers=1 --coverage --coverage.reportOnFailure --coverage.reporter=text --coverage.reporter=json-summary --coverage.reporter=json --coverage.reportsDirectory=.data/observations-gap/coverage --reporter=default --reporter=json --outputFile=.data/observations-gap/test-results.json',
  thresholdsChanged: false,
  includeChanged: false,
  excludeChanged: false,
  tests: {
    status: 'PASS',
    passed: results.numPassedTests,
    failed: results.numFailedTests,
    skipped: results.numPendingTests,
  },
  globalCoverage: {
    status: 'FAIL',
    reason: 'Owning 5-file run includes all product sources with original global thresholds.',
  },
  rawTestSha256: sha(testRaw),
  nativeAfterSha256: sha(afterRaw),
})
const logSources = []
for (const [target, source] of [
  ['observations-gap-native-coverage.log', 'observations-gap-native-coverage.log'],
  ['observations-gap-typecheck.log', 'observations-gap-typecheck.log'],
  ['observations-gap-arch.log', 'observations-gap-arch.log'],
  ['observations-gap-eslint.log', 'observations-gap-eslint.log'],
  ['observations-gap-format.log', 'observations-gap-format-all.log'],
]) {
  const raw = readFileSync(resolve('C:/Users/aquap/AppData/Local/Temp', source), 'utf8').replaceAll(
    '\r\n',
    '\n',
  )
  const normalized = raw
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trimEnd()
  const delivered = normalized ? normalized + '\n' : ''
  writeFileSync(resolve(reportDir, target), delivered)
  const originalPath = resolve('C:/Users/aquap/AppData/Local/Temp', source)
  logSources.push({
    target,
    originalPath,
    rawSha256: sha(readFileSync(originalPath)),
    deliveredSha256: sha(delivered),
    transform: 'UTF-8 LF, per-line trailing whitespace trimmed, one final LF for nonempty logs',
  })
}
output('observations-gap-log-sources.json', logSources)
console.log(
  JSON.stringify({ totals, files: files.length, passed: results.numPassedTests, providerVersion }),
)
