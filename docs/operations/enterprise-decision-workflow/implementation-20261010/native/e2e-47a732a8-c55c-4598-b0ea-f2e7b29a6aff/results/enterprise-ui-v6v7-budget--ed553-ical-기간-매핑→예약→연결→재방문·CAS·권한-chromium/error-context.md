# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\budget-link-journey.spec.ts >> J06 같은 USD 고정 원본: 두 독립 승인→명시적 canonical 기간 매핑→예약→연결→재방문·CAS·권한
- Location: test\e2e\enterprise-ui-v6v7\budget-link-journey.spec.ts:8:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test'
  2   | import { randomUUID } from 'node:crypto'
  3   | import { mkdir, writeFile } from 'node:fs/promises'
  4   | import { Decimal } from '@/domain/value-objects/decimal'
  5   | const headers = { Authorization: 'Bearer synthetic-session' },
  6   |   root = '/enterprise/synthetic-server/screens',
  7   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
  8   | test('J06 같은 USD 고정 원본: 두 독립 승인→명시적 canonical 기간 매핑→예약→연결→재방문·CAS·권한', async ({
  9   |   page,
  10  |   request,
  11  | }) => {
> 12  |   const seed = await (await request.get('/__ui-fixture/budget-link-journey')).json(),
      |                ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  13  |     source = await (await request.get('/__ui-fixture/legacy-seed')).json(),
  14  |     b = await (await request.get('/__ui-fixture/bootstrap')).json()
  15  |   const stats = async () =>
  16  |     (await (await request.get('/__ui-fixture/stats', { headers })).json()).counts
  17  |   const click = async (name: string) => {
  18  |     const button = page.getByRole('button', { name, exact: true })
  19  |     await expect(button).toBeEnabled()
  20  |     await button.click()
  21  |   }
  22  |   const portfolioId = seed.portfolio.identity.id
  23  |   await page.goto(`${root}/portfolio?portfolio=${portfolioId}`)
  24  |   await expect(page.getByTestId('investment-revision')).toContainText(seed.portfolio.revision.id)
  25  |   await click('서버 조합 미리보기')
  26  |   await click('서버 조합 고정 저장')
  27  |   await click('조합 고정 저장 확인')
  28  |   await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  29  |   await click('고정 조합 선택 기록')
  30  |   await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
  31  |   expect(
  32  |     await (
  33  |       await request.get(`${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`, {
  34  |         headers,
  35  |       })
  36  |     ).json(),
  37  |   ).toBeNull()
  38  |   const beforeBaseline = await stats()
  39  |   await page.getByLabel('예산 승인 원래 계산 run ID', { exact: true }).fill(source.sourceRunId)
  40  |   await page
  41  |     .getByLabel('예산 승인 이유', { exact: true })
  42  |     .fill('J06 원래 USD 계산의 독립 예산 승인')
  43  |   await click('독립 예산 승인 확인')
  44  |   await click('예산 승인 취소')
  45  |   expect(await stats()).toEqual(beforeBaseline)
  46  |   await click('독립 예산 승인 확인')
  47  |   await page
  48  |     .getByRole('button', { name: '합성 예산 승인 저장', exact: true })
  49  |     .evaluate((x: HTMLButtonElement) => {
  50  |       x.click()
  51  |       x.click()
  52  |     })
  53  |   await expect(page.getByTestId('project-budget-baseline')).toBeVisible()
  54  |   const baselineList = await (
  55  |       await request.get(`/api/projects/${b.projectId}/budget-baselines`, { headers })
  56  |     ).json(),
  57  |     baseline = baselineList.current
  58  |   expect(baseline.status).toBe('approved')
  59  |   expect(baseline.run.id).toBe(source.sourceRunId)
  60  |   expect(baseline.snapshot.calculationCurrency).toBe('USD')
  61  |   expect((await stats()).baselines).toBe(beforeBaseline.baselines + 1)
  62  |   expect(
  63  |     await (
  64  |       await request.get(`${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`, {
  65  |         headers,
  66  |       })
  67  |     ).json(),
  68  |   ).toBeNull()
  69  |   await page.getByLabel('투자 승인 비용 기준').selectOption('period_cost')
  70  |   await page.getByLabel('투자 승인 한도 가정').fill('2000000')
  71  |   await page.getByLabel('투자 승인 이유').fill('J06 합성 USD 독립 투자 한도 · 고객 지급 아님')
  72  |   await click('독립 투자 승인 확인')
  73  |   await click('투자 승인 취소')
  74  |   expect((await stats()).baselines).toBe(beforeBaseline.baselines + 1)
  75  |   await click('독립 투자 승인 확인')
  76  |   await click('합성 투자 승인 저장')
  77  |   await expect(page.getByTestId('investment-authorization')).toContainText('2000000 USD')
  78  |   const approval = await (
  79  |     await request.get(`${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`, { headers })
  80  |   ).json()
  81  |   const mappingPanel = page.getByRole('region', {
  82  |     name: '독립 예산 원본의 기간·비용 매핑 작성',
  83  |     exact: true,
  84  |   })
  85  |   await click('현재 독립 예산 원본 다시 조회')
  86  |   await click('조회한 독립 기준선으로 매핑 초안 준비')
  87  |   const selected = baseline.snapshot.periods[0]
  88  |   await mappingPanel.getByRole('checkbox').first().check()
  89  |   await mappingPanel
  90  |     .getByLabel('기간 매핑 해석', { exact: true })
  91  |     .fill('원래 첫 USD 예산 기간을 명시적 투자 검토 기간으로 해석한 합성 가정')
  92  |   await mappingPanel
  93  |     .getByLabel('기간 해석 고정 근거 개정', { exact: true })
  94  |     .fill(seed.mappingEvidence.revisionId)
  95  |   await mappingPanel
  96  |     .getByLabel('기간 해석 적용 범위 개정', { exact: true })
  97  |     .fill(seed.mappingEvidence.applicabilityRevisionId)
  98  |   const beforeMapping = await stats()
  99  |   await click('새 기간 매핑 저장 확인')
  100 |   await click('기간 매핑 저장 취소')
  101 |   expect(await stats()).toEqual(beforeMapping)
  102 |   await click('새 기간 매핑 저장 확인')
  103 |   await page
  104 |     .getByRole('button', { name: '새 고정 기간 매핑 저장', exact: true })
  105 |     .evaluate((x: HTMLButtonElement) => {
  106 |       x.click()
  107 |       x.click()
  108 |       x.click()
  109 |     })
  110 |   await expect(page.getByTestId('baseline-mapping-created')).toContainText(
  111 |     '독립 예산 승인 변경 false · 투자 승인 생성 false',
  112 |   )
```