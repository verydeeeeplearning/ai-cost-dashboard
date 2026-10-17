import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'

test('실제 Next 조립은 legacy·공급망 고정 후보의 저장과 재조회를 연결합니다', async ({
  request,
}, testInfo) => {
  const fixture = await (await request.get('/__fixture/bootstrap')).json()
  const s = await (await request.get('/__ui-fixture/bootstrap')).json()
  expect(fixture.syntheticAuth).toBe(true)
  expect(fixture.customerIntegration).toBe(false)
  const modern = fixture.cases[0]
  const source = s.portfolioFields.choices[0]
  const mixed = {
    ...source,
    id: randomUUID(),
    caseRevisionId: modern.caseRevisionId,
    alternativeRevisionId: modern.alternativeRevisionId,
    evaluationRunId: modern.supplyChainEvaluationId,
    evaluationFingerprint: modern.supplyChainFingerprint,
    dependsOnChoiceIds: [],
    resourceUsageRevisionIds: [],
  }
  const fields = {
    ...s.portfolioFields,
    name: '합성 두 평가 형식의 고정 후보 조합',
    choices: [source, mixed],
    selectedChoiceIds: [source.id, mixed.id],
  }
  const path = `/api/organizations/${fixture.scope.organizationId}/enterprise/portfolios`
  const before = await (await request.get('/__fixture/witness')).json()
  const saved = await request.post(path, {
    headers: {
      Origin: 'http://localhost:3201',
      Authorization: 'Bearer synthetic-session',
      'Idempotency-Key': randomUUID(),
    },
    data: { dataMode: 'demo', fields },
  })
  const body = await saved.json()
  await testInfo.attach('actual-next-mixed-result', {
    body: JSON.stringify({ status: saved.status(), body, syntheticOnly: true }),
    contentType: 'application/json',
  })
  expect(saved.status(), JSON.stringify(body)).toBe(201)
  expect(body.revision.choices).toEqual(fields.choices)
  const read = await request.get(`${path}/${body.identity.id}?dataMode=demo`)
  expect(read.status()).toBe(200)
  const restored = await read.json()
  expect(restored.revision.choices).toEqual(fields.choices)
  expect(restored.choiceDisplays).toHaveLength(2)
  const after = await (await request.get('/__fixture/witness')).json()
  expect(after.after.decisions).toBe(before.after.decisions)
  expect(after.after.portfolio_evaluations).toBe(before.after.portfolio_evaluations)
})
