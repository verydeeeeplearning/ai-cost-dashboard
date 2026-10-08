import { readFileSync, writeFileSync } from 'node:fs'
const dir = 'docs/operations/enterprise-ai-economics/v5-format-restore'
const read = (name) => JSON.parse(readFileSync(dir + '/' + name, 'utf8'))
const owning = read('owning-final-results.json.raw'),
  regression = read('selected-regression-results.json.raw')
const common = read('consumed-common-gate.json'),
  inventory = read('restored-family-inventory.json'),
  reused = read('reused-artifact-evidence.json')
const specifications = readFileSync(
  'docs/plans/enterprise-ai-economics/acceptance-task-map.csv',
  'utf8',
)
  .split(/\r?\n/)
  .map((line) =>
    [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((match) => match[1].replaceAll('""', '"')),
  )
const criterion = (id, status, verified, evidence, unrun = []) => {
  const source = specifications.find((row) => row[0] === id)
  if (!source) throw new Error('원래 수용기준을 찾을 수 없다: ' + id)
  return {
    id,
    status,
    originalOracle: source[3],
    originalSource: source[1],
    designReference: source[2],
    verified,
    evidence,
    unrun,
  }
}
const criteria = [
  criterion(
    'C01',
    'PASS',
    'ScenarioInput7의 실제 TC parser/normalizer/hash/engine, 신규 네 문서의 format/version/engine/hash/CSV, 구형 Result1/2와 wrong-reader 양방향 거부를 대사했다.',
    [
      'v5-format-reader-matrix:31 PASS',
      'v5-legacy-reader-matrix:12 PASS',
      'tca-engine-artifact-registry:7 PASS',
      'tca-archive-integrity:4 PASS',
    ],
  ),
  criterion(
    'EE-SYS-01',
    'PASS',
    '구형 입력1·2 이관과3~6의 독립 canonical/hash 골든, Result1/2 전체 문서 SHA·선택 금액·예산 승인 스냅숏이 기준선과 같다.',
    ['enterprise-legacy-baseline:10 PASS', 'v5-legacy-reader-matrix:12 PASS'],
  ),
  criterion(
    'EE-SYS-02',
    'PASS',
    'TC7/3·Economic1·Decision1·Portfolio1의 자기 reader만 수용한다. 미래 version, 미등록 engine/artifact와 자동 최신 엔진 대체를 거부한다.',
    [
      'v5-format-reader-matrix:31 PASS',
      'v5-legacy-reader-matrix:12 PASS',
      'tca-engine-artifact-registry:7 PASS',
    ],
  ),
  criterion(
    'EE-SYS-06',
    'PARTIAL_PASS',
    '실제 portfolio 평가 insert 이후 tx.audit 실패의 전체 rollback과 같은 manifest 재시도, 출력 receipt/artifact/audit 원자성, 준비 뒤 권리 회수, 저장 안 fetch0·renderer0을 확인했다. renderer 경계 시험의 PDF bytes는 mock이고 기존 실제 Chromium 원본을 별도로 대사했다.',
    [
      'v5-fixed-manifest-atomicity:6 PASS',
      'tca-evaluation-repository:5 PASS',
      'observation-economic-evaluation:4 PASS',
      'unit-of-work-extensions:2 PASS',
      'review-export-storage:6 PASS',
      'reused-artifact-evidence.json',
    ],
    [
      '네 평가 저장 경로 전체의 외부 추출 포트 계측과 독립 PostgreSQL 동시 transaction은 미실행이다. 출력 경계 시험을 모든 평가 경로 전체 PASS로 올리지 않는다.',
    ],
  ),
  criterion(
    'EE-SYS-09',
    'FAIL',
    '정상 production restore와 export writer-off에서 네 형식의 receipt/bytes/hash·조직/mode 격리를 보존한다. 그러나 자원·계약·portfolio의 strict 잘못된 payload를 실제 restoreBackup이 수용해 전체 가족 복원 조건이 실패한다.',
    [
      'v5-reader-writer-restore:11 PASS',
      'v5-whole-family-restore-rejection:3 FAIL',
      'restore-canary-resource.json',
      'restore-canary-contract.json',
      'restore-canary-portfolio.json',
    ],
    [
      'inventory의 비어 있는 저장 가족은 strict reader 전체 검증 증거가 아니다.',
      'customer mode 전체 복원과 모든 feature writer flag 조합은 미실행이다.',
    ],
  ),
  criterion(
    'EE-VERIFY-03',
    'PARTIAL_PASS',
    '기존 입력·공개 URL 공유 codec·고정 문서/해시·예산 승인 금액·실적 회귀105개와 구형 reader 행렬을 확인했다. 저장 포트를 fake로 둔 구형 산술·승인 시험을 실제 운영 저장이나 고객 인수로 해석하지 않는다.',
    [
      'selected-regression-results.json.raw:105 PASS',
      'enterprise-legacy-baseline:10 PASS',
      'url-share-state-codec:42 PASS',
      'billing-actuals:11 PASS',
      'consumed-common-gate.json',
    ],
    [
      '구형 공개 공유 HTTP의 현재 권한/철회 전체 행렬은 별도 미실행이다. 새 현재 인증 공유8시험과 과거 브라우저 증거를 구형 공개 공유 전체 PASS로 대체하지 않는다.',
    ],
  ),
  criterion(
    'EE-VERIFY-05',
    'FAIL',
    '고정 평가·manifest·원본 bytes는 head 정정/감사 실패/renderer 중단/동시 logical commit/현재 membership 및 source 권리 회수 이후에도 보존한다. 권리 회수 후 만든 archive도 복원하고 현재 full 조회4종을 FORBIDDEN으로 막는다. strict 전체 가족 복원 거부3개 실패는 남아 있다.',
    [
      'v5-fixed-manifest-atomicity:6 PASS',
      'v5-reader-writer-restore:11 PASS',
      'revoked-restore-evidence.json',
      'review-shares-api:8 PASS',
      'v5-whole-family-restore-rejection:3 FAIL',
    ],
    [
      '동시 logical commit은 PGlite scheduler 안의 두 요청이다. 별도 연결의 native PostgreSQL 경쟁은 미실행이다.',
      '모든 조직 자료형·public/cache/attachment의 현재권리 canary는 이번 좁은 복원 시험으로 전체 PASS 판정하지 않는다.',
    ],
  ),
]
const breakdown = (result) =>
  result.testResults.map((file) => ({
    file: file.name.replaceAll('\\', '/').split('/test/')[1],
    status: file.status,
    passed: file.assertionResults.filter((row) => row.status === 'passed').length,
    failed: file.assertionResults.filter((row) => row.status === 'failed').length,
  }))
writeFileSync(
  dir + '/acceptance-evidence.json',
  JSON.stringify(
    {
      base: '999283eca01c348a1128c31aa399008a3f7a1b0b',
      branch: 'codex/windows-enterprise-format-restore',
      scope: 'V5 seven acceptance criteria; new owning tests/fixtures/reports only',
      data: {
        values: 'synthetic demo; legacy immutable synthetic golden',
        storage: 'actual own PGlite, production repositories/UoW/restore/current DB rights',
        authentication: 'existing mock actor fixture; actual persisted memberships/rights',
        boundaryPdf: 'mock',
        priorPdf: 'actual Chromium original bytes',
        customer: 'CUSTOMER-01~05 deferred; no real customer calls',
      },
      verdicts: criteria,
      totals: {
        owning: {
          passed: owning.numPassedTests,
          failed: owning.numFailedTests,
          skipped: owning.numPendingTests,
        },
        selectedRegression: {
          passed: regression.numPassedTests,
          failed: regression.numFailedTests,
        },
      },
      owningBreakdown: breakdown(owning),
      regressionBreakdown: breakdown(regression),
      restore: {
        catalogTables: inventory.rows.length,
        nonemptyTables: inventory.rows.filter((row) => row.count > 0).length,
        explicitPopulatedRevisionFamilies: inventory.populatedFamilies,
        emptyTables: inventory.rows.filter((row) => row.count === 0).map((row) => row.name),
        constraintsHash: inventory.constraintsHash,
      },
      priorArtifacts: {
        total: reused.reused.reduce((sum, row) => sum + row.artifacts.length, 0),
        failed: reused.reused.flatMap((row) => row.artifacts).filter((row) => !row.pass).length,
        actualPdf: reused.actualArtifact,
      },
      commonGate: {
        sourceHead: common.verification.head,
        testResult: common.nativeResult,
        commandExit: common.command.exit,
        applicationBranchPct: common.application.branches.pct,
        deficit90: common.application.branches.deficit90,
        scope: 'read only owner result; no full rerun; excludes this leaf and later source',
      },
      officialProgressChanged: false,
      whole180Promoted: false,
      blockers: [
        {
          owner: 'integration',
          code: 'RESTORE_STRICT_RESOURCE',
          table: 'enterprise_resource_pool_revisions',
          normalReader: 'DrizzleEnterpriseResourceRepository.getRevision',
          restore: 'accepted strict invalid payload',
        },
        {
          owner: 'integration',
          code: 'RESTORE_STRICT_CONTRACT',
          table: 'enterprise_commercial_contract_revisions',
          normalReader: 'DrizzleEnterpriseCommercialContractRepository.getRevision',
          restore: 'accepted strict invalid payload',
        },
        {
          owner: 'integration',
          code: 'RESTORE_STRICT_PORTFOLIO',
          table: 'enterprise_portfolio_evaluations',
          normalReader: 'DrizzleEnterprisePortfolioRepository.getEvaluation',
          restore: 'accepted strict invalid payload',
        },
      ],
    },
    null,
    2,
  ) + '\n',
)
console.log(
  'owning ' +
    owning.numPassedTests +
    ' PASS/' +
    owning.numFailedTests +
    ' FAIL; regression ' +
    regression.numPassedTests +
    ' PASS; original seven oracles preserved',
)
