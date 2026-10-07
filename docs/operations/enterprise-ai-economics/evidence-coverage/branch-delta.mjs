import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const reportDir = dirname(fileURLToPath(import.meta.url))
const repository = resolve(reportDir, '../../../..')
const baselineHead = '0f52c30720a098eda584eca8d0d5b0bd3dc47d28'
const read = (name) => JSON.parse(readFileSync(resolve(reportDir, name), 'utf8'))
const sha = (value) => createHash('sha256').update(value).digest('hex')
const relative = (path) => path.replaceAll('\\', '/').split('/src/')[1]
const before = read('before/coverage-final.json.raw')
const after = read('after/coverage-final.json.raw')
const beforeSummary = read('before/coverage-summary.json.raw')
const afterSummary = read('after/coverage-summary.json.raw')
const fullBaseline = JSON.parse(
  readFileSync(
    resolve(
      repository,
      'docs/operations/enterprise-ai-economics/full-regression/coverage-baseline.json',
    ),
    'utf8',
  ),
)
const scopes = {}
const files = []
const newlyCovered = []
const lostCoverage = []

// branch ID를 비교하기 전에 소스 위치·종류·outcome 위치 전체의 일치를 확인한다.
for (const [path, coverage] of Object.entries(after)) {
  const previous = before[path]
  if (!previous || JSON.stringify(previous.branchMap) !== JSON.stringify(coverage.branchMap))
    throw new Error('동일 branch map 필요: ' + path)
  const file = 'src/' + relative(path)
  const source = execFileSync(
    'git',
    ['-c', 'safe.directory=' + repository.replaceAll('\\', '/'), 'show', baselineHead + ':' + file],
    {
      cwd: repository,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    },
  )
  const sourceLines = source.split(/\r?\n/)
  const fileNew = []
  for (const [id, hits] of Object.entries(coverage.b)) {
    const oldHits = previous.b[id]
    if (oldHits.length !== hits.length) throw new Error('동일 outcome 수 필요: ' + file)
    hits.forEach((count, index) => {
      const map = coverage.branchMap[id]
      const item = {
        file,
        branchId: id,
        outcomeIndex: index,
        type: map.type,
        line: map.line,
        branchLocation: map.loc,
        outcomeLocation: map.locations[index],
        beforeHits: oldHits[index],
        afterHits: count,
        source: sourceLines[map.line - 1],
      }
      if (oldHits[index] === 0 && count > 0) {
        fileNew.push(item)
        newlyCovered.push(item)
      }
      if (oldHits[index] > 0 && count === 0) lostCoverage.push(item)
    })
  }
  const scope = file.split('/')[1]
  scopes[scope] ??= { before: {}, after: {}, newlyCoveredBranches: 0 }
  scopes[scope].newlyCoveredBranches += fileNew.length
  for (const metric of ['statements', 'branches', 'functions', 'lines']) {
    for (const [phase, summary] of [
      ['before', beforeSummary],
      ['after', afterSummary],
    ]) {
      const aggregate = (scopes[scope][phase][metric] ??= { total: 0, covered: 0 })
      aggregate.total += summary[path][metric].total
      aggregate.covered += summary[path][metric].covered
    }
  }
  files.push({
    file,
    sourceSha256: sha(source),
    before: beforeSummary[path],
    after: afterSummary[path],
    fullBaselineBranches: fullBaseline.perFile[file]?.branches,
    newlyCoveredBranches: fileNew.length,
  })
}
for (const data of Object.values(scopes))
  for (const phase of ['before', 'after'])
    for (const metric of Object.values(data[phase]))
      metric.pct = Math.floor((10000 * metric.covered) / metric.total) / 100

if (lostCoverage.length !== 0) throw new Error('기존 coverage 손실 발견')
if (
  newlyCovered.length !==
  afterSummary.total.branches.covered - beforeSummary.total.branches.covered
)
  throw new Error('총계와 실제 branch 증가분 불일치')
const artifacts = {}
for (const name of [
  'before/coverage-final.json.raw',
  'before/coverage-summary.json.raw',
  'after/coverage-final.json.raw',
  'after/coverage-summary.json.raw',
])
  artifacts[name] = sha(readFileSync(resolve(reportDir, name)))
const output = {
  format: 'ai-cost-dashboard/evidence-coverage-delta',
  version: 1,
  baselineHead,
  scope: 'E02 및 고정 TC 18개 소스, 같은 15개 기존 시험에 신규 5개 파일만 추가한 비교',
  globalCoverageGate: 'UNRUN: 통합 전체 저장소 재실행 필요',
  identicalBranchMaps: true,
  sourceHashBasis: 'git show baselineHead:file; 엔진 보관 수리 전 coverage 원문에 대응',
  before: {
    exitCode: 1,
    filesPassed: 15,
    testsPassed: 151,
    durationSeconds: 71.09,
    coverage: beforeSummary.total,
  },
  after: {
    exitCode: 0,
    filesPassed: 20,
    testsPassed: 283,
    newTestsPassed: 132,
    durationSeconds: 149.83,
    coverage: afterSummary.total,
  },
  configuredThresholdsChanged: false,
  newlyCoveredBranches: newlyCovered.length,
  lostCoverageBranches: lostCoverage.length,
  fullBaseline: {
    baselineHead: fullBaseline.baselineHead,
    rawSummarySha256: fullBaseline.rawCoverageSummarySha256,
    scopes: fullBaseline.scopes,
  },
  scopes,
  artifactsSha256: artifacts,
  files,
  branches: newlyCovered,
}
writeFileSync(resolve(reportDir, 'branch-delta.json'), JSON.stringify(output, null, 2) + '\n')
console.log(
  JSON.stringify(
    {
      newlyCoveredBranches: output.newlyCoveredBranches,
      lost: lostCoverage.length,
      scopes,
      files: files.map((f) => ({
        file: f.file,
        before: f.before.branches.pct,
        after: f.after.branches.pct,
        new: f.newlyCoveredBranches,
      })),
    },
    null,
    2,
  ),
)
