import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID
assert.match(runId ?? '', /^[a-f0-9-]{36}$/)
const origin = 'http://localhost:3201'
const fixture = await (await fetch(origin + '/__fixture/bootstrap')).json()
assert.equal(fixture.syntheticAuth, true)
assert.equal(fixture.customerIntegration, false)
const target = fixture.cases[0]
const api = `/api/organizations/${fixture.scope.organizationId}/enterprise`
const query = new URLSearchParams({dataMode:'demo', evaluationRunId:target.supplyChainEvaluationId, contractVersion:'token-supply-chain/1'})
const paths = [
  `${api}/views/decision-home?dataMode=demo&filter=all&limit=25`,
  `${api}/decision-cases/${target.caseId}?dataMode=demo`,
  `${api}/views/decision-cases/${target.caseId}?${query}`,
  `${api}/decision-cases/${target.caseId}/decisions/${target.decisionRecordId}?dataMode=demo`,
]
const records = []
for (const path of paths) {
  const start = Date.now()
  const response = await fetch(origin + path)
  await response.arrayBuffer()
  records.push({path, status:response.status, ms:Date.now()-start})
  assert.equal(response.status, 200)
}
await writeFile(new URL(`warm-decision-${runId}.json`, import.meta.url), JSON.stringify({runId, fixtureRunId:fixture.runId, kind:'development-api-compilation-only', productTestPassed:false, performanceTargetPassed:false, records}, null, 2), {flag:'wx'})
console.log(JSON.stringify({readRoutes:records.length, productTestPassed:false}))
