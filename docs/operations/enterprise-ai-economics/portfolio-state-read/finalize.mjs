import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const directory = resolve(root, 'docs/operations/enterprise-ai-economics/portfolio-state-read')
const read = (file) => JSON.parse(readFileSync(resolve(directory, file), 'utf8'))
const checks = read('checks.json')
if (checks.length !== 7 || checks.some((row) => row.exitCode !== 0))
  throw new Error('최종 검증 7개가 모두 통과해야 증거를 확정한다.')
const owning = read('owning.json')
const regression = read('regression.json')
const assertions = owning.testResults.flatMap((suite) => suite.assertionResults)
const evidence = assertions.map((row) => ({
  criterion: row.fullName,
  status: row.status === 'passed' ? 'PASS' : row.status === 'failed' ? 'FAIL' : 'UNRUN',
  execution: 'actual_HTTP_factory_with_strict_repositories_and_isolated_PGlite',
  customerRecords: 'mock',
  sourceProof: 'mock_native_capture_with_fixed_rights_and_applicability',
  evidenceFile: 'owning.json',
  failureMessages: row.failureMessages,
}))
const groups = [
  {
    criterionId: 'EE-MODEL-10',
    scope: 'E05-5_backend_GET_support',
    leafStatus: 'PASS',
    fullCriterionStatus: 'UNRUN',
    evidence: evidence
      .filter((row) => /mapping head|재방문|한도 1000만|승인 교체/.test(row.criterion))
      .map((row) => row.criterion),
    observed: 'GET·명시 mapping 교체 전후 기존 BudgetBaseline ID·status·snapshot과 저장 수가 같음',
    limit: '전체 선택·승인 UI·운영 자료 인수는 이 leaf의 검증 범위 밖',
  },
  {
    criterionId: 'EE-SYS-08',
    scope: 'E05-5_backend_GET_support',
    leafStatus: 'PASS',
    fullCriterionStatus: 'UNRUN',
    evidence: evidence
      .filter((row) => /한도 1000만|취소|금액 변경|승인 교체/.test(row.criterion))
      .map((row) => row.criterion),
    expected: {
      currency: 'USD',
      limit: '10000000',
      limitUsed: '4000000',
      cashPaid: '1000000',
      remaining: '6000000',
    },
    observed:
      '총 400만 배정의 실제 기존 baseline 연결분·잔여 예약을 집계하고 지급 100만은 별도 표시',
    limit: '전체 TC7-2·원래 400만 전체 baseline 이행·고객 예산 연결의 완료 판정으로 확대하지 않음',
  },
  {
    criterionId: 'EE-CALC-20',
    scope: 'fixed_revision_GET_preservation_support',
    leafStatus: 'PASS',
    fullCriterionStatus: 'UNRUN',
    evidence: evidence
      .filter((row) => /head|fingerprint/.test(row.criterion))
      .map((row) => row.criterion),
    observed:
      'portfolio·mapping head 교체 후 원래 평가 ID·fingerprint·고정 mapping FK·snapshot hash 유지',
    limit: '전체 경제성 엔진 재현·정책 변경 통합 검증은 별도 담당',
  },
]
const acceptance = {
  baseCommit: '8bc6e9e489fc107065db4f87870c7c22e2e62ba5',
  branch: 'codex/windows-enterprise-portfolio-state',
  scope: '현재 투자 승인·예약 GET leaf',
  overall: 'PASS_for_local_leaf_only',
  owning: {
    passed: owning.numPassedTests,
    failed: owning.numFailedTests,
    total: owning.numTotalTests,
  },
  regression: {
    passed: regression.numPassedTests,
    failed: regression.numFailedTests,
    total: regression.numTotalTests,
  },
  criteria: groups,
  tests: evidence,
  unrun: [
    {
      scope: 'common_composition_registry_and_integrated_worktree',
      status: 'UNRUN',
      owner: 'integration',
    },
    { scope: 'UI_browser_mobile_cancel_back_revisit', status: 'UNRUN', owner: 'UI' },
    {
      scope: 'CUSTOMER-01~05',
      status: 'UNRUN',
      reason: '사용자 결정으로 실제 고객 연동·운영 검증 보류',
    },
    {
      scope: 'full_55_tasks_180_criteria',
      status: 'UNRUN',
      reason: '국소 backend 조회 증거만 제출',
    },
  ],
  resolvedRejection: {
    action: 'user_assumption 권리 검사 생략 예외',
    reason: '자동 승인 검토가 지속적인 보안 경계 약화로 거절',
    outcome:
      '예외를 추가하지 않음. 정식 native 근거를 사용하고 target 없는 GET은 VALIDATION_REQUIRED로 거부',
  },
}
writeFileSync(resolve(directory, 'acceptance.json'), JSON.stringify(acceptance, null, 2) + '\n')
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
const records = readdirSync(directory).filter((file) => file !== 'artifact-manifest.json')
const files = [
  ...products,
  ...records.map((file) => relative(root, resolve(directory, file)).replaceAll('\\', '/')),
].sort()
const manifest = files.map((path) => {
  const buffer = readFileSync(resolve(root, path))
  return { path, bytes: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex') }
})
writeFileSync(
  resolve(directory, 'artifact-manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n',
)
process.stdout.write(
  'owning ' +
    owning.numPassedTests +
    '/' +
    owning.numTotalTests +
    ', regression ' +
    regression.numPassedTests +
    '/' +
    regression.numTotalTests +
    ', hashed ' +
    manifest.length +
    ' files\n',
)
