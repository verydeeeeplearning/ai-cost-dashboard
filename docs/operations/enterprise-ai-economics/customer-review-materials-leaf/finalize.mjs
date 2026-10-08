import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
const root = process.cwd()
if (path.basename(root) !== 'enterprise-customer-materials')
  throw new Error('전용 worktree가 필요하다')
const report = 'docs/operations/enterprise-ai-economics/customer-review-materials-leaf'
const sha = (data) => createHash('sha256').update(data).digest('hex')
const write = (name, data) =>
  fs.writeFileSync(path.join(report, name), JSON.stringify(data, null, 2) + '\n')
const git = (args) => {
  const r = spawnSync('git', ['-c', 'core.longpaths=true', ...args], {
    cwd: root,
    encoding: 'utf8',
  })
  if (r.status !== 0) throw new Error(r.stderr)
  return r.stdout.trim()
}
const base = 'b47dd22e86563113f5f71f88867a38c5469dc838'
const baselinePaths = [
  'test/unit/infrastructure/persistence/enterprise-ui-customer-preparation.test.ts',
  'src/application/enterprise/use-cases/create-customer-review.ts',
  'src/domain/enterprise/customer-review.ts',
  'src/domain/enterprise/context.ts',
]
const files = baselinePaths.map((file) => {
  const originalBlob = git(['rev-parse', base + ':' + file]),
    currentBlob = git(['hash-object', file])
  return {
    file,
    originalBlob,
    currentBlob,
    unchanged: originalBlob === currentBlob,
    sha256: sha(fs.readFileSync(file)),
  }
})
if (files.some((f) => !f.unchanged)) throw new Error('초기 구현/기준선 UI fixture가 변경됐다')
write('baseline-typecheck-evidence.json', {
  base,
  files,
  typecheck: {
    status: 'FAIL',
    code: 'TS2345',
    file: baselinePaths[0],
    line: 81,
    reason: '악성 internalValues 입력을 typed API에 직접 전달한 기존 fixture',
  },
  runtime: {
    status: 'FAIL',
    failedTests: 3,
    file: baselinePaths[0],
    line: 29,
    reason: '기존 fixture의 ID 공급자가 first-1/first-2 형태의 문자열을 반환한다',
  },
  suggestedOwnerFix:
    'UI/통합 소유자가 UUID 공급자와 악성 입력의 의도적인 unknown 경계 cast를 정리한다. 이 leaf는 원본 파일을 수정하지 않았다.',
  diagnostic: {
    status: 'PASS',
    config: 'tsconfig-leaf.json',
    excludedFiles: [baselinePaths[0]],
    fullProjectTypecheckPass: false,
  },
})
const checks = JSON.parse(fs.readFileSync(path.join(report, 'checks.json'), 'utf8'))
for (const check of checks) {
  const raw = fs.readFileSync(path.join(report, check.log))
  if (raw.length !== check.bytes || sha(raw) !== check.sha256)
    throw new Error('검증 log hash 불일치: ' + check.name)
}
const owning = JSON.parse(fs.readFileSync(path.join(report, 'owning-final.json'), 'utf8'))
const regression = JSON.parse(fs.readFileSync(path.join(report, 'regression.json'), 'utf8'))
const baseline = JSON.parse(fs.readFileSync(path.join(report, 'baseline-regression.json'), 'utf8'))
if (!owning.success || !regression.success || baseline.numFailedTests !== 3)
  throw new Error('최종 시험 판정 불일치')
const assertions = owning.testResults.flatMap((file) =>
  file.assertionResults.map((a) => ({
    testFile: path.relative(root, file.name).replaceAll(path.sep, '/'),
    name: a.fullName,
    status: a.status === 'passed' ? 'PASS' : a.status === 'failed' ? 'FAIL' : 'UNRUN',
    durationMs: a.duration,
    codeUnderTest: 'actual application/domain',
    storage: 'controlled memory transaction',
    resolver: 'controlled typed port mock',
    engine: 'controlled stored-run port mock',
  })),
)
write('acceptance.json', {
  base,
  branch: git(['branch', '--show-current']),
  scope: 'J08 후속 부분 자료 교체·별도 고정 평가 application/domain/ports',
  fixtureMode: 'customer 모드 합성/관측 계약 fixture; 실제 고객 연동 없음',
  owning: {
    status: 'PASS',
    total: owning.numTotalTests,
    passed: owning.numPassedTests,
    failed: owning.numFailedTests,
  },
  regression: {
    status: 'PASS',
    total: regression.numTotalTests,
    passed: regression.numPassedTests,
    failed: regression.numFailedTests,
    includes: '초기 복제·domain·근거·PGlite 초기 customer HTTP',
  },
  baselineUI: {
    status: 'FAIL',
    total: baseline.numTotalTests,
    failed: baseline.numFailedTests,
    evidence: 'baseline-typecheck-evidence.json',
  },
  criteria: [
    {
      id: 'EE-FLOW-10',
      leafStatus: 'PASS',
      productionStatus: 'UNRUN',
      evidence: 'owning-final.json',
      meaning: '초기 합성 내부 숫자 복사 없음·불변 초기 ID/개정·부분 교체 목록/합성 의존 유지',
    },
    {
      id: 'EE-DATA-11',
      leafStatus: 'PASS',
      productionStatus: 'UNRUN',
      evidence: 'owning-final.json',
      meaning:
        'org/mode/service/period/hash/field/lineage 거부, audit_only/public 포인터 보존, 현재권리·멱등·CAS·새 평가·과거 불변',
    },
  ],
  assertions,
  checks,
  remaining: [
    {
      area: 'actual typed resolver/native engine dispatcher',
      status: 'UNRUN',
      owner: 'integration',
    },
    {
      area: 'numbered SQL/Drizzle/strict storage+restore/common same-tx UoW',
      status: 'UNRUN',
      owner: 'integration',
    },
    {
      area: 'audit registry+protected mutation replay+post-commit authorizeResponse+composition/HTTP/Next',
      status: 'UNRUN',
      owner: 'integration',
    },
    {
      area: 'partial replacement UI/browser/revisit/repeated click/mobile',
      status: 'UNRUN',
      owner: 'UI',
    },
    {
      area: 'actual customer external sources/credentials/production DB',
      status: 'UNRUN',
      reason: 'CUSTOMER-01~05 보류',
    },
  ],
})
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
function walk(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
    )
}
const paths = [...own, ...walk(report)].filter((p) => !p.endsWith('artifact-manifest.json')).sort()
write('artifact-manifest.json', {
  base,
  branch: git(['branch', '--show-current']),
  sourceFiles: own,
  files: paths.map((file) => {
    const data = fs.readFileSync(file)
    return { file: file.replaceAll(path.sep, '/'), bytes: data.length, sha256: sha(data) }
  }),
})
process.stdout.write(
  JSON.stringify({
    owning: owning.numPassedTests,
    regression: regression.numPassedTests,
    baselineFailed: baseline.numFailedTests,
    manifestFiles: paths.length,
  }) + '\n',
)
