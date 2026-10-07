import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// 측정 대상 소스/branch map이 같을 때만 기존 전체 측정의 미실행 arm 증가분을 계산한다.
const directory = dirname(fileURLToPath(import.meta.url))
const root = resolve(directory, '../../../../')
const read = (name) => JSON.parse(readFileSync(resolve(directory, name), 'utf8'))
const baseline = read('evidence-gap-baseline.json')
const commands = read('evidence-gap-commands.json')
const normalize = (name) => {
  const value = name.replaceAll(String.fromCharCode(92), '/')
  const start = value.indexOf('src/')
  assert.ok(start >= 0, `소스 경로를 찾을 수 없음: ${name}`)
  return value.slice(start)
}
const loadCoverage = (name) =>
  Object.fromEntries(Object.entries(read(name)).map(([path, data]) => [normalize(path), data]))
const whole = loadCoverage('evidence-gap-native-baseline.json.raw')
const before = loadCoverage('before/coverage-final.json.raw')
const after = loadCoverage('after/coverage-final.json.raw')
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const gitSource = (head, path) =>
  execFileSync(
    'git',
    ['--no-optional-locks', '-c', `safe.directory=${root}`, 'show', `${head}:${path}`],
    {
      cwd: root,
      maxBuffer: 8 * 1024 * 1024,
    },
  )
const sources = Object.keys(after).sort()
assert.deepEqual(Object.keys(before).sort(), sources)
assert.deepEqual(Object.keys(whole).sort(), sources)
assert.deepEqual([...commands.sourceIncludes].sort(), sources)

const newWholeBranches = []
const newScopedBranches = []
const remainingWholeBranches = []
const lostScopedBranches = []
const fileSummary = []
const sourceHashes = []
const countBranches = (data) => {
  const arms = Object.values(data.b).flat()
  return { covered: arms.filter((value) => value > 0).length, total: arms.length }
}

for (const path of sources) {
  assert.deepEqual(
    before[path].branchMap,
    after[path].branchMap,
    `소유 범위 branch map 변경: ${path}`,
  )
  assert.deepEqual(
    whole[path].branchMap,
    after[path].branchMap,
    `전체 기준 branch map 변경: ${path}`,
  )
  const measuredSource = gitSource(baseline.measuredWholeHead, path)
  const checkoutSource = gitSource(baseline.worktreeHead, path)
  assert.deepEqual(measuredSource, checkoutSource, `두 기준선 소스가 다름: ${path}`)
  assert.deepEqual(readFileSync(resolve(root, path)), checkoutSource, `현재 소스가 변경됨: ${path}`)
  const sourceLines = checkoutSource.toString('utf8').split(/\r?\n/)
  sourceHashes.push({
    path,
    sha256: sha256(checkoutSource),
    identicalAtBothHeadsAndCurrentCheckout: true,
  })
  const oldMisses = []
  const newFull = []
  const newOwn = []
  const stillMissing = []
  for (const [branchId, oldHits] of Object.entries(whole[path].b)) {
    const map = whole[path].branchMap[branchId]
    assert.equal(before[path].b[branchId].length, oldHits.length)
    assert.equal(after[path].b[branchId].length, oldHits.length)
    for (let arm = 0; arm < oldHits.length; arm += 1) {
      const loc = map.locations[arm]
      const result = {
        path,
        branchId,
        arm,
        type: map.type,
        location: loc,
        sourceLine: sourceLines[loc.start.line - 1]?.trim() ?? '',
        wholeBaselineHits: oldHits[arm],
        scopedBeforeHits: before[path].b[branchId][arm],
        scopedAfterHits: after[path].b[branchId][arm],
      }
      if (oldHits[arm] === 0) {
        oldMisses.push(result)
        if (result.scopedAfterHits > 0) {
          newWholeBranches.push(result)
          newFull.push(result)
        } else {
          remainingWholeBranches.push(result)
          stillMissing.push(result)
        }
      }
      if (result.scopedBeforeHits === 0 && result.scopedAfterHits > 0) {
        newScopedBranches.push(result)
        newOwn.push(result)
      }
      if (result.scopedBeforeHits > 0 && result.scopedAfterHits === 0)
        lostScopedBranches.push(result)
    }
  }
  fileSummary.push({
    path,
    wholeBaseline: countBranches(whole[path]),
    scopedBefore: countBranches(before[path]),
    scopedAfter: countBranches(after[path]),
    wholeBaselineMissing: oldMisses.length,
    newAgainstWholeBaseline: newFull.length,
    newAgainstScopedBefore: newOwn.length,
    remainingWholeBaselineMissing: stillMissing.length,
  })
}

assert.equal(lostScopedBranches.length, 0, '소유 회귀에서 이전에 실행한 branch가 사라짐')
const groupCounts = (list) => ({
  application: list.filter((value) => value.path.startsWith('src/application/')).length,
  infrastructure: list.filter((value) => value.path.startsWith('src/infrastructure/')).length,
  total: list.length,
})
const scopedMetrics = (coverage) => {
  const groups = {
    total: { covered: 0, total: 0 },
    application: { covered: 0, total: 0 },
    infrastructure: { covered: 0, total: 0 },
  }
  for (const [path, data] of Object.entries(coverage)) {
    const values = countBranches(data)
    const group = path.startsWith('src/application/') ? 'application' : 'infrastructure'
    for (const name of ['total', group]) {
      groups[name].covered += values.covered
      groups[name].total += values.total
    }
  }
  return Object.fromEntries(
    Object.entries(groups).map(([name, values]) => [
      name,
      { ...values, percent: (100 * values.covered) / values.total },
    ]),
  )
}
const gains = groupCounts(newWholeBranches)
const frozenBaselineProjection = Object.fromEntries(
  ['application', 'infrastructure'].map((group) => {
    const old = baseline.groups[group].metrics.branches
    const covered = old.covered + gains[group]
    return [
      group,
      {
        oldCovered: old.covered,
        oldTotal: old.total,
        required: old.required,
        newAgainstWholeBaseline: gains[group],
        unionCovered: covered,
        unionPercent: (100 * covered) / old.total,
        remainingToOldThreshold: Math.max(0, Math.ceil((old.total * old.required) / 100) - covered),
        currentWholeGateStatus: 'UNRUN',
      },
    ]
  }),
)
const nativeArtifactNames = [
  'evidence-gap-native-baseline.json.raw',
  'before/coverage-final.json.raw',
  'before/coverage-summary.json.raw',
  'after/coverage-final.json.raw',
  'after/coverage-summary.json.raw',
]
const artifacts = nativeArtifactNames.map((path) => {
  const data = readFileSync(resolve(directory, path))
  return { path, bytes: data.length, sha256: sha256(data) }
})
const addedTests = [commands.newFixture, ...commands.newTestFiles].map((path) => ({
  path,
  sha256: sha256(readFileSync(resolve(root, path))),
}))
const result = {
  format: 'ai-cost-dashboard/evidence-gap-branch-delta',
  version: 1,
  worktreeHead: baseline.worktreeHead,
  measuredWholeHead: baseline.measuredWholeHead,
  originalFullNativeSha256: baseline.originalFullNativeSha256,
  method: '동일한 8개 소스와 V8 branch map을 확인하고 원래 전체 측정의 hit=0 arm만 집계',
  latestWholeGateStatus: 'UNRUN',
  originalWholeNativeExtraction: '8개 해당 record를 추출한 subset; 원래 전체 파일 hash는 별도 보존',
  newAgainstWholeBaseline: gains,
  newAgainstScopedBefore: groupCounts(newScopedBranches),
  lostAgainstScopedBefore: groupCounts(lostScopedBranches),
  remainingWholeBaselineMissingInSelectedSources: groupCounts(remainingWholeBranches),
  scopedBefore: scopedMetrics(before),
  scopedAfter: scopedMetrics(after),
  frozenBaselineProjection,
  sourceHashes,
  testHashes: addedTests,
  artifacts,
  fileSummary,
  newWholeBranches,
  newScopedBranches,
  remainingWholeBranches,
}
writeFileSync(
  resolve(directory, 'evidence-gap-branch-delta.json'),
  JSON.stringify(result, null, 2) + '\n',
)
console.log(
  JSON.stringify(
    {
      newAgainstWholeBaseline: result.newAgainstWholeBaseline,
      newAgainstScopedBefore: result.newAgainstScopedBefore,
      lostAgainstScopedBefore: result.lostAgainstScopedBefore,
      remaining: result.remainingWholeBaselineMissingInSelectedSources,
      frozenBaselineProjection,
    },
    null,
    2,
  ),
)
