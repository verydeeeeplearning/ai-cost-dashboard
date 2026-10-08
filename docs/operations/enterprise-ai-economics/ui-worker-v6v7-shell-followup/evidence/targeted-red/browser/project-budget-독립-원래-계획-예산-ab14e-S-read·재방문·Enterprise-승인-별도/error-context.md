# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: project-budget.spec.ts >> 독립 원래 계획 예산: 취소·중복 클릭·실제 CAS/read·재방문·Enterprise 승인 별도
- Location: test\e2e\enterprise-ui-v6v7\project-budget.spec.ts:4:5

# Error details

```
Error: apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:3192
Call log:
  - → GET http://127.0.0.1:3192/__ui-fixture/bootstrap
    - user-agent: Playwright/1.63.0 (x64; windows 10.0) node/22.20
    - accept: */*
    - accept-encoding: gzip,deflate,br

```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test'
  2  | import { mkdir, writeFile } from 'node:fs/promises'
  3  | const headers = { Authorization: 'Bearer synthetic-session' }
  4  | test('독립 원래 계획 예산: 취소·중복 클릭·실제 CAS/read·재방문·Enterprise 승인 별도', async ({
  5  |   page,
  6  |   request,
  7  | }) => {
> 8  |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
     |                                  ^ Error: apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:3192
  9  |     source = await (await request.get('/__ui-fixture/legacy-seed')).json()
  10 |   await page.goto('/enterprise/synthetic-server/screens/portfolio')
  11 |   const panel = page.getByRole('region', { name: '독립 프로젝트 예산 기준선', exact: true })
  12 |   await expect(panel.getByRole('table')).toBeVisible()
  13 |   await page.getByLabel('예산 승인 원래 계산 run ID', { exact: true }).fill(source.sourceRunId)
  14 |   await page.getByLabel('예산 승인 이유', { exact: true }).fill('독립 합성 원래 계획 예산 검토')
  15 |   const before = await (await request.get('/__ui-fixture/stats', { headers })).json()
  16 |   await panel.getByRole('button', { name: '독립 예산 승인 확인', exact: true }).focus()
  17 |   await page.keyboard.press('Enter')
  18 |   await page.keyboard.press('Escape')
  19 |   await expect(
  20 |     panel.getByRole('button', { name: '독립 예산 승인 확인', exact: true }),
  21 |   ).toBeFocused()
  22 |   expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
  23 |     before.counts,
  24 |   )
  25 |   await panel.getByRole('button', { name: '독립 예산 승인 확인', exact: true }).click()
  26 |   await page
  27 |     .getByRole('button', { name: '합성 예산 승인 저장', exact: true })
  28 |     .evaluate((el: HTMLButtonElement) => {
  29 |       el.click()
  30 |       el.click()
  31 |     })
  32 |   await expect(page.getByTestId('project-budget-baseline')).toBeVisible()
  33 |   const list = await (
  34 |       await request.get(`/api/projects/${b.projectId}/budget-baselines`, { headers })
  35 |     ).json(),
  36 |     after = await (await request.get('/__ui-fixture/stats', { headers })).json()
  37 |   expect(after.counts.baselines).toBe(before.counts.baselines + 1)
  38 |   expect(list.current.run.id).toBe(source.sourceRunId)
  39 |   expect(list.current.status).toBe('approved')
  40 |   expect(list.current.approvalReason).toBe('독립 합성 원래 계획 예산 검토')
  41 |   expect(await page.getByTestId('investment-authorization').count()).toBe(0)
  42 |   const failed = await request.post(`/api/projects/${b.projectId}/budget-baselines`, {
  43 |     headers: {
  44 |       ...headers,
  45 |       Origin: 'http://127.0.0.1:3192',
  46 |       'Idempotency-Key': 'shell-budget-stale',
  47 |     },
  48 |     data: {
  49 |       runId: source.sourceRunId,
  50 |       reason: '오래된 기준선으로 승인',
  51 |       expectedCurrentBaselineId: null,
  52 |     },
  53 |   })
  54 |   expect(failed.status()).toBe(409)
  55 |   await page.reload()
  56 |   await expect(page.getByTestId('project-budget-baseline')).toContainText(list.current.id)
  57 |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/project-budget`
  58 |   await mkdir(out, { recursive: true })
  59 |   await page.screenshot({ path: `${out}/budget-revisit.png`, fullPage: true })
  60 |   await writeFile(
  61 |     `${out}/proof.json`,
  62 |     JSON.stringify(
  63 |       {
  64 |         scope:
  65 |           'synthetic actor; production legacy BudgetBaseline F1/F2; not enterprise full_tca approval',
  66 |         before: before.counts,
  67 |         after: after.counts,
  68 |         list,
  69 |         staleStatus: failed.status(),
  70 |         cancelNoWrite: true,
  71 |         doubleClickOneWrite: true,
  72 |       },
  73 |       null,
  74 |       2,
  75 |     ),
  76 |   )
  77 | })
  78 | 
```