import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

/** 개발 서버의 첫 컴파일을 기능 검증과 구분합니다. 제한 시간과 성능 목표는 바꾸지 않습니다. */
async function main() {
  const origin = 'http://localhost:3201'
  const runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID
  assert.match(runId ?? '', /^[a-f0-9-]{36}$/)
  const fixture = await (await fetch(origin + '/__fixture/bootstrap')).json()
  const s = await (await fetch(origin + '/__ui-fixture/bootstrap')).json()
  assert.equal(fixture.syntheticAuth, true)
  assert.equal(fixture.customerIntegration, false)
  const api = `/api/organizations/${fixture.scope.organizationId}/enterprise`
  const target = fixture.cases[0]
  const fixedQuery = new URLSearchParams({
    dataMode: 'demo',
    contractVersion: 'token-supply-chain/1',
    evaluationRunId: target.supplyChainEvaluationId,
    fingerprint: target.supplyChainFingerprint,
  })
  const paths = [
    '/enterprise/synthetic-server/screens/portfolio',
    `${api}/decision-cases?dataMode=demo&limit=20`,
    `${api}/services?dataMode=demo`,
    `/api/projects/${s.projectId}/budget-baselines`,
    `${api}/decision-cases/${fixture.syntheticEdge.caseId}/evaluation-options?dataMode=demo&limit=20`,
    `${api}/portfolios/${fixture.s.portfolioId}?dataMode=demo`,
    fixture.s.x01Path,
    fixture.decisionHomePath + '?dataMode=demo',
    fixture.cases[0].workspacePath +
      '?' +
      new URLSearchParams({
        dataMode: 'demo',
        contractVersion: 'token-supply-chain/1',
        evaluationRunId: fixture.cases[0].supplyChainEvaluationId,
        fingerprint: fixture.cases[0].supplyChainFingerprint,
      }),
    `/enterprise/${fixture.scope.organizationId}/decision-cases/${target.caseId}/review?${fixedQuery}`,
    target.followupPath +
      '?' +
      new URLSearchParams({
        dataMode: 'demo',
        contractVersion: 'token-supply-chain/1',
        decisionRecordId: target.decisionRecordId,
        supplyChainEvaluationId: target.supplyChainEvaluationId,
        supplyChainFingerprint: target.supplyChainFingerprint,
        alternativeRevisionId: target.alternativeRevisionId,
        observationEvidenceRevisionId: target.observationEvidenceRevisionId,
      }),
    '/enterprise/demo/analysis?tab=models',
    '/enterprise/demo/analysis?tab=hardware',
    '/models',
  ]
  const records = []
  for (const path of paths) {
    const start = Date.now()
    const response = await fetch(origin + path)
    await response.arrayBuffer()
    records.push({ path, method: 'GET', status: response.status, durationMs: Date.now() - start })
    assert(response.ok, `개발 준비 GET 실패: ${response.status} ${path}`)
  }
  await writeFile(
    resolve(
      'docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013',
      `warmup-${runId}.json`,
    ),
    JSON.stringify(
      {
        fixtureRunId: fixture.runId,
        runId,
        kind: 'development-route-compilation-only',
        productTestPassed: false,
        performanceTargetPassed: false,
        records,
      },
      null,
      2,
    ),
    { flag: 'wx' },
  )
  console.log(JSON.stringify({ compiledReadRoutes: records.length, productTestPassed: false }))
}
void main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
