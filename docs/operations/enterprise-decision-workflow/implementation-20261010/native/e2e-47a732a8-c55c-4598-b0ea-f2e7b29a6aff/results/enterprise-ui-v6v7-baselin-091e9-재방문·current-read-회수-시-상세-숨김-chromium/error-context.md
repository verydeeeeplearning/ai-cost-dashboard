# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\baseline-mapping.spec.ts >> 기존 mapping GET: 고정 참조 적용·무쓰기·재방문·current read 회수 시 상세 숨김
- Location: test\e2e\enterprise-ui-v6v7\baseline-mapping.spec.ts:8:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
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
> 12  |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
      |             ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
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
  37  |       evidence: [
  38  |         {
  39  |           scope: 'public',
  40  |           dataType: 'user_assumption',
  41  |           revisionId: 'mapping-policy-synthetic-v1',
  42  |           applicabilityRevisionId: 'selected-periods-review-v1',
  43  |         },
  44  |       ],
  45  |     }
  46  |   const saved = await request.post(`${base}/baseline-mappings`, {
  47  |     headers: { ...headers, Origin: 'http://127.0.0.1:3192', 'Idempotency-Key': randomUUID() },
  48  |     data: { dataMode: 'demo', fields },
  49  |   })
  50  |   expect(saved.status(), await saved.text()).toBe(201)
  51  |   const mapping = (await saved.json()).revision,
  52  |     url = `${base}/baseline-mapping-revisions/${mapping.id}?dataMode=demo`,
  53  |     read = await request.get(url, { headers })
  54  |   expect(read.status()).toBe(200)
  55  |   expect(read.headers()['cache-control']).toContain('no-store')
  56  |   expect(await read.json()).toEqual(mapping)
  57  |   await page.goto('/enterprise/synthetic-server/screens/portfolio')
  58  |   await page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }).click()
  59  |   await expect(page.getByTestId('investment-revision')).toBeVisible()
  60  |   await page.getByLabel('기간·비용 기준 매핑 고정 개정', { exact: true }).fill(mapping.id)
  61  |   const before = await (await request.get('/__ui-fixture/stats', { headers })).json()
  62  |   await page.getByRole('button', { name: '현재 권한으로 기간·비용 매핑 조회', exact: true }).click()
  63  |   const panel = page.getByRole('region', { name: '고정 예산 기간·비용 매핑', exact: true })
  64  |   await expect(panel).toContainText(mapping.sourceSnapshotHash)
  65  |   await expect(panel).toContainText(mapping.interpretation)
  66  |   await page
  67  |     .getByRole('button', { name: '조회한 매핑의 고정 기준선 참조 사용', exact: true })
  68  |     .click()
  69  |   await expect(page.getByLabel('예산 기준선 ID', { exact: true })).toHaveValue(mapping.baselineId)
  70  |   await expect(page.getByLabel('예산 프로젝트 ID', { exact: true })).toHaveValue(mapping.projectId)
  71  |   await expect(
  72  |     page.getByRole('button', { name: '예산 기준선 독립 연결', exact: true }),
  73  |   ).toBeDisabled()
  74  |   expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
  75  |     before.counts,
  76  |   )
  77  |   await page.reload()
  78  |   await expect(panel).toContainText(mapping.id)
  79  |   await expect(page.getByLabel('예산 기준선 ID', { exact: true })).toHaveValue(mapping.baselineId)
  80  |   const restored = await panel.innerText(),
  81  |     afterRevisit = await (await request.get('/__ui-fixture/stats', { headers })).json()
  82  |   expect(afterRevisit.counts).toEqual(before.counts)
  83  |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/baseline-mapping`
  84  |   await mkdir(out, { recursive: true })
  85  |   await page.screenshot({ path: `${out}/desktop.png`, fullPage: true })
  86  |   await page.setViewportSize({ width: 390, height: 844 })
  87  |   await expect(panel).toContainText(mapping.id)
  88  |   await page.screenshot({ path: `${out}/mobile.png`, fullPage: true })
  89  |   const denied = await request.post('/__ui-fixture/control', {
  90  |     headers,
  91  |     data: { memberStatus: 'removed' },
  92  |   })
  93  |   expect(denied.status()).toBe(200)
  94  |   await page.getByRole('button', { name: '현재 권한으로 기간·비용 매핑 조회', exact: true }).click()
  95  |   await expect(panel).toHaveCount(0)
  96  |   expect(await page.locator('main').innerText()).not.toContain(mapping.sourceSnapshotHash)
  97  |   expect((await request.get(url, { headers })).status()).toBe(404)
  98  |   const restore = await request.post('/__ui-fixture/control', {
  99  |     headers,
  100 |     data: { memberStatus: 'active' },
  101 |   })
  102 |   expect(restore.status()).toBe(200)
  103 |   await writeFile(
  104 |     `${out}/proof.json`,
  105 |     JSON.stringify(
  106 |       {
  107 |         scope:
  108 |           'synthetic actor; existing production mappingCreate/read plus actual Next UI; no new endpoint, no enterprise approval/link',
  109 |         mapping,
  110 |         restored,
  111 |         countsBeforeRead: before.counts,
  112 |         countsAfterRevisit: afterRevisit.counts,
```