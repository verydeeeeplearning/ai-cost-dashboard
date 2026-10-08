# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: baseline-mapping.spec.ts >> 기존 mapping GET: 고정 참조 적용·무쓰기·재방문·current read 회수 시 상세 숨김
- Location: test\e2e\enterprise-ui-v6v7\baseline-mapping.spec.ts:8:5

# Error details

```
Error: {"code":"UNSUPPORTED_SCHEMA_VERSION","message":"기간 해석은 명시한 고정 검토 가정이며 원본 체결 근거로 승격하지 않습니다.","retryable":false,"requestId":"0592e3ba-b235-487b-ae85-e13c28557767"}

expect(received).toBe(expected) // Object.is equality

Expected: 201
Received: 422
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test'
  2   | import { randomUUID, createHash } from 'node:crypto'
  3   | import { canonicalJson } from '@/application/mappers/canonical-json'
  4   | import { mkdir, writeFile } from 'node:fs/promises'
  5   | const headers = { Authorization: 'Bearer synthetic-session' },
  6   |   org = '00000000-0000-4000-8000-000000000201',
  7   |   base = `/api/organizations/${org}/enterprise`
  8   | test('기존 mapping GET: 고정 참조 적용·무쓰기·재방문·current read 회수 시 상세 숨김', async ({
  9   |   page,
  10  |   request,
  11  | }) => {
  12  |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
  13  |     source = await (await request.get('/__ui-fixture/legacy-seed')).json()
  14  |   const initial = await (
  15  |     await request.get(`/api/projects/${b.projectId}/budget-baselines`, { headers })
  16  |   ).json()
  17  |   const approved = await request.post(`/api/projects/${b.projectId}/budget-baselines`, {
  18  |     headers: { ...headers, Origin: 'http://127.0.0.1:3192', 'Idempotency-Key': randomUUID() },
  19  |     data: {
  20  |       runId: source.sourceRunId,
  21  |       reason: '합성 mapping read fixture의 독립 원래 계획 기준선',
  22  |       expectedCurrentBaselineId: initial.current?.id ?? null,
  23  |     },
  24  |   })
  25  |   expect(approved.status(), await approved.text()).toBe(201)
  26  |   const baseline = (await approved.json()).baseline,
  27  |     fields = {
  28  |       baselineId: baseline.id,
  29  |       projectId: b.projectId,
  30  |       sourceSnapshotHash: createHash('sha256')
  31  |         .update(canonicalJson(baseline.snapshot))
  32  |         .digest('hex'),
  33  |       selectedPeriodIds: [baseline.snapshot.periods[0].periodId],
  34  |       period: b.decision.revision.period,
  35  |       budgetBasis: 'period_cost',
  36  |       interpretation: '합성 원래 선택 기간의 명시적 검토 해석 · 승인/예약/link 없음',
  37  |       evidence: b.mappingEvidence,
  38  |     }
  39  |   const saved = await request.post(`${base}/baseline-mappings`, {
  40  |     headers: { ...headers, Origin: 'http://127.0.0.1:3192', 'Idempotency-Key': randomUUID() },
  41  |     data: { dataMode: 'demo', fields },
  42  |   })
> 43  |   expect(saved.status(), await saved.text()).toBe(201)
      |                                              ^ Error: {"code":"UNSUPPORTED_SCHEMA_VERSION","message":"기간 해석은 명시한 고정 검토 가정이며 원본 체결 근거로 승격하지 않습니다.","retryable":false,"requestId":"0592e3ba-b235-487b-ae85-e13c28557767"}
  44  |   const mapping = (await saved.json()).revision,
  45  |     url = `${base}/baseline-mapping-revisions/${mapping.id}?dataMode=demo`,
  46  |     read = await request.get(url, { headers })
  47  |   expect(read.status()).toBe(200)
  48  |   expect(read.headers()['cache-control']).toContain('no-store')
  49  |   expect(await read.json()).toEqual(mapping)
  50  |   await page.goto('/enterprise/synthetic-server/screens/portfolio')
  51  |   await page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }).click()
  52  |   await expect(page.getByTestId('investment-revision')).toBeVisible()
  53  |   await page.getByLabel('기간·비용 기준 매핑 고정 개정', { exact: true }).fill(mapping.id)
  54  |   const before = await (await request.get('/__ui-fixture/stats', { headers })).json()
  55  |   await page.getByRole('button', { name: '현재 권한으로 기간·비용 매핑 조회', exact: true }).click()
  56  |   const panel = page.getByRole('region', { name: '고정 예산 기간·비용 매핑', exact: true })
  57  |   await expect(panel).toContainText(mapping.sourceSnapshotHash)
  58  |   await expect(panel).toContainText(mapping.interpretation)
  59  |   await page
  60  |     .getByRole('button', { name: '조회한 매핑의 고정 기준선 참조 사용', exact: true })
  61  |     .click()
  62  |   await expect(page.getByLabel('예산 기준선 ID', { exact: true })).toHaveValue(mapping.baselineId)
  63  |   await expect(page.getByLabel('예산 프로젝트 ID', { exact: true })).toHaveValue(mapping.projectId)
  64  |   await expect(
  65  |     page.getByRole('button', { name: '예산 기준선 독립 연결', exact: true }),
  66  |   ).toBeDisabled()
  67  |   expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
  68  |     before.counts,
  69  |   )
  70  |   await page.reload()
  71  |   await expect(panel).toContainText(mapping.id)
  72  |   await expect(page.getByLabel('예산 기준선 ID', { exact: true })).toHaveValue(mapping.baselineId)
  73  |   const restored = await panel.innerText()
  74  |   const denied = await request.post('/__ui-fixture/control', {
  75  |     headers,
  76  |     data: { memberStatus: 'removed' },
  77  |   })
  78  |   expect(denied.status()).toBe(200)
  79  |   await page.getByRole('button', { name: '현재 권한으로 기간·비용 매핑 조회', exact: true }).click()
  80  |   await expect(panel).toHaveCount(0)
  81  |   expect(await page.locator('main').innerText()).not.toContain(mapping.sourceSnapshotHash)
  82  |   expect((await request.get(url, { headers })).status()).toBe(404)
  83  |   const restore = await request.post('/__ui-fixture/control', {
  84  |     headers,
  85  |     data: { memberStatus: 'active' },
  86  |   })
  87  |   expect(restore.status()).toBe(200)
  88  |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/baseline-mapping`
  89  |   await mkdir(out, { recursive: true })
  90  |   await writeFile(
  91  |     `${out}/proof.json`,
  92  |     JSON.stringify(
  93  |       {
  94  |         scope:
  95  |           'synthetic actor; existing production mappingCreate/read plus actual Next UI; no new endpoint, no enterprise approval/link',
  96  |         mapping,
  97  |         restored,
  98  |         countsBeforeRead: before.counts,
  99  |         readNoWrite: true,
  100 |         linked: false,
  101 |         accessRemovedDetailsHidden: true,
  102 |       },
  103 |       null,
  104 |       2,
  105 |     ),
  106 |   )
  107 | })
  108 | 
```