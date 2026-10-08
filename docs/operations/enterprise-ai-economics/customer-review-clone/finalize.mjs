import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const directory = resolve(root, 'docs/operations/enterprise-ai-economics/customer-review-clone')
const json = (name) => JSON.parse(readFileSync(resolve(directory, name), 'utf8'))
const checks = json('checks.json')
if (checks.length !== 7 || checks.some((row) => row.exitCode !== 0))
  throw new Error('최종 품질 명령이 모두 통과해야 수용 증거를 확정한다.')
const owning = json('owning.json'),
  regression = json('regression.json')
const tests = owning.testResults
  .flatMap((suite) => suite.assertionResults)
  .map((test) => ({
    criterion: test.fullName,
    status: test.status === 'passed' ? 'PASS' : test.status === 'failed' ? 'FAIL' : 'UNRUN',
    evidenceFile: 'owning.json',
    execution: 'actual_application_domain_code_with_controlled_memory_transaction_ports',
    customerData: 'mock',
    publicReferenceAccessGate: 'controlled_mock_pointer_only_no_prices_or_raw_source_values',
    failureMessages: test.failureMessages,
  }))
const report = {
  baseCommit: '812226f1792e0e17940e8eb409d2337f68457d32',
  branch: 'codex/windows-enterprise-customer-review',
  scope: 'J08/E02-4 초기 빈 고객 검토의 application·domain·typed port',
  overall: 'PASS_for_delegated_local_leaf_only',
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
  criteria: [
    {
      criterionId: 'EE-FLOW-10',
      leafStatus: 'PASS',
      fullCriterionStatus: 'UNRUN',
      observed:
        '네 fixture의 고객 입력서가 새 ID·개정·missing 필드/담당 역할과 빈 내부값/관측으로 생성되고 감사 관계만 저장됨',
      evidence: tests
        .filter((test) =>
          /새 고객 ID|고객 실적|금액|미입수|자동 customer seed/.test(test.criterion),
        )
        .map((test) => test.criterion),
      limit: '실제 DB 저장·HTTP·브라우저 및 후속 고객 자료 교체는 통합 책임',
    },
    {
      criterionId: 'EE-DATA-11',
      leafStatus: 'PASS',
      fullCriterionStatus: 'UNRUN',
      observed:
        'demo/customer 혼합·관측/권한 복제·ID 재사용·감사 원문 접근·성과 재라벨 거부, fixed public pointer는 현재 gate를 통과한 참조만 저장',
      evidence: tests
        .filter((test) =>
          /demo mode|권한|공개|derivedFrom|ID|승격|재조회|재전송|명령/.test(test.criterion),
        )
        .map((test) => test.criterion),
      limit:
        '일부 자료 교체 뒤 실제 provenance와 결과의 합성 라벨·승격 검증은 별도 자료 writer·통합에서 UNRUN',
    },
  ],
  tests,
  integrationDependencies: [
    'typed customer-review repository와 receipt SQL/schema index',
    'existing DB transaction에 고객 검토 UoW ports를 결합',
    '실제 고정 공개 참조 및 현재 참조/권리 정책 gate',
    'enterprise.customer_review_created audit registry/adapter',
    'protected POST/GET·strict DTO·Same-Origin/Bearer·generic beforeReplay와 current-access',
  ],
  unrun: [
    {
      scope: 'actual_Postgres_PGlite_customer_review_persistence_rollback_uniqueness',
      status: 'UNRUN',
      owner: 'integration',
    },
    { scope: 'composition_HTTP_Next_J08_browser', status: 'UNRUN', owner: 'integration_UI' },
    {
      scope: 'partial_customer_replacement_provenance_and_economic_result_label',
      status: 'UNRUN',
      owner: 'data_writer_integration',
    },
    {
      scope: 'CUSTOMER-01~05',
      status: 'UNRUN',
      reason: '사용자 결정으로 실제 고객 시스템/자료/운영 검증 보류',
    },
    {
      scope: 'full_J08_or_180_acceptance_criteria',
      status: 'UNRUN',
      reason: '위임된 초기 복제 application/domain 증거만 제출',
    },
  ],
}
writeFileSync(resolve(directory, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n')
const products = [
  'src/domain/enterprise/customer-review.ts',
  'src/application/enterprise/ports/customer-review-repository.ts',
  'src/application/enterprise/ports/customer-review-unit-of-work.ts',
  'src/application/enterprise/use-cases/create-customer-review.ts',
  'test/support/customer-review-clone.ts',
  'test/unit/application/enterprise/customer-review-clone.test.ts',
  'test/unit/domain/enterprise/customer-review.test.ts',
]
const artifacts = readdirSync(directory).filter((name) => name !== 'artifact-manifest.json')
const paths = [
  ...products,
  ...artifacts.map((name) => relative(root, resolve(directory, name)).replaceAll('\\', '/')),
].sort()
const manifest = paths.map((path) => {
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
