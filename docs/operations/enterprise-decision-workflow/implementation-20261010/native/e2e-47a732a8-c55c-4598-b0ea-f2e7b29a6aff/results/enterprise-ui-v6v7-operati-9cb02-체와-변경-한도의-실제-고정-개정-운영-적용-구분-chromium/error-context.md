# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\operations-policy.spec.ts >> 운영 수요: 대기·거절·대체와 변경 한도의 실제 고정 개정, 운영 적용 구분
- Location: test\e2e\enterprise-ui-v6v7\operations-policy.spec.ts:5:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: '서버 운영 공수·수요·재투입', level: 2 })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: '서버 운영 공수·수요·재투입', level: 2 }) with timeout 5000ms
  - waiting for getByRole('heading', { name: '서버 운영 공수·수요·재투입', level: 2 })

```

```yaml
- link "본문으로 이동":
  - /url: "#main-content"
- navigation "전사 의사결정 메뉴":
  - text: AI 비용 의사결정 대시보드
  - link "전사 현황":
    - /url: /enterprise/synthetic-server/screens/overview
  - link "업무·안건":
    - /url: /enterprise/synthetic-server/screens/service
  - link "대안·비용":
    - /url: /enterprise/synthetic-server/screens/comparison
  - link "자원·계약":
    - /url: /enterprise/synthetic-server/screens/resources
  - link "투자·승인":
    - /url: /enterprise/synthetic-server/screens/portfolio
  - link "실적·근거":
    - /url: /enterprise/synthetic-server/screens/actuals
  - button "메뉴 접기" [expanded]
- banner:
  - heading "운영 공수·수요·재투입" [level=1]
  - text: 합성 시연 데이터
  - paragraph: 합성 자료 · 로컬 서버 고정 개정
  - text: 금액 기준
  - combobox "금액 기준" [disabled]:
    - option "기준 미확인" [selected]
    - option "현금 기준"
    - option "기간 비용 기준"
  - text: 비용 화면에서 경계 개정 후 전환 표시 통화
  - combobox "표시 통화" [disabled]:
    - option "통화 미확인" [selected]
  - text: 편집 중
  - button "검토안 고정" [disabled]
  - text: 화면별 서버 저장 버튼을 이용합니다.
- main:
  - strong: 전용 로컬 서버 저장
  - text: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
  - navigation "서버 11개 화면":
    - link "업무·검토 요약":
      - /url: /enterprise/synthetic-server/screens/overview
    - link "대안 비교":
      - /url: /enterprise/synthetic-server/screens/comparison
    - link "업무 정의·요구 조건":
      - /url: /enterprise/synthetic-server/screens/service
    - link "비용·경제성":
      - /url: /enterprise/synthetic-server/screens/economics
    - link "운영 공수·수요·재투입":
      - /url: /enterprise/synthetic-server/screens/operations
    - link "공유 자원":
      - /url: /enterprise/synthetic-server/screens/resources
    - link "계약 조건":
      - /url: /enterprise/synthetic-server/screens/contracts
    - link "투자 조합":
      - /url: /enterprise/synthetic-server/screens/portfolio
    - link "고정 검토·선택":
      - /url: /enterprise/synthetic-server/screens/reviews
    - link "실적 정정":
      - /url: /enterprise/synthetic-server/screens/actuals
    - link "상품 조건":
      - /url: /enterprise/synthetic-server/screens/product
  - alert: 지정한 전용 localhost 합성 서버가 필요합니다.
- alert
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test'
  2  | import { mkdir, writeFile } from 'node:fs/promises'
  3  | import { click } from './repair-flows'
  4  | const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/repair'}/evidence`
  5  | test('운영 수요: 대기·거절·대체와 변경 한도의 실제 고정 개정, 운영 적용 구분', async ({
  6  |   page,
  7  |   request,
  8  | }) => {
  9  |   const headers = { Authorization: 'Bearer synthetic-session' }
  10 |   await page.goto('/enterprise/synthetic-server/screens/operations')
  11 |   await expect(
  12 |     page.getByRole('heading', { level: 2, name: '서버 운영 공수·수요·재투입' }),
> 13 |   ).toBeVisible()
     |     ^ Error: expect(locator).toBeVisible() failed
  14 |   await click(page, '운영 공수 개정 저장')
  15 |   await expect(page.getByTestId('operating-revision')).toBeVisible()
  16 |   const cases = [
  17 |     {
  18 |       kind: 'queued',
  19 |       limit: '18000',
  20 |       served: '18000',
  21 |       queued: '2000',
  22 |       rejected: '0',
  23 |       alternative: '0',
  24 |     },
  25 |     {
  26 |       kind: 'rejected',
  27 |       limit: '15000',
  28 |       served: '15000',
  29 |       queued: '0',
  30 |       rejected: '5000',
  31 |       alternative: '0',
  32 |     },
  33 |     {
  34 |       kind: 'alternative',
  35 |       limit: '17000',
  36 |       served: '17000',
  37 |       queued: '0',
  38 |       rejected: '0',
  39 |       alternative: '3000',
  40 |     },
  41 |   ]
  42 |   const rows = []
  43 |   for (const value of cases) {
  44 |     await page.getByLabel('수요 한도', { exact: true }).fill(value.limit)
  45 |     await page.getByLabel('초과 처리 방식').selectOption(value.kind)
  46 |     if (value.kind === 'alternative')
  47 |       await page.getByLabel('대체 품질 영향').selectOption('unknown')
  48 |     const previous = (await page.getByTestId('demand-revision').count())
  49 |       ? await page.getByTestId('demand-revision').innerText()
  50 |       : ''
  51 |     await click(page, '수요 정책 개정 저장')
  52 |     await expect(page.getByTestId('demand-revision')).not.toHaveText(previous)
  53 |     for (const [label, key] of [
  54 |       ['처리', 'served'],
  55 |       ['대기', 'queued'],
  56 |       ['거절', 'rejected'],
  57 |       ['대체', 'alternative'],
  58 |     ] as const)
  59 |       await expect(page.getByTestId('demand-revision')).toContainText(`${label} ${value[key]}`)
  60 |     await expect(page.getByTestId('demand-revision')).toContainText('실제 한도 변경 전')
  61 |     if (value.kind === 'alternative')
  62 |       await expect(page.getByTestId('demand-revision')).toContainText('품질 unknown')
  63 |     rows.push({ input: value, actual: await page.getByTestId('demand-revision').innerText() })
  64 |   }
  65 |   await mkdir(output, { recursive: true })
  66 |   await page.screenshot({ path: `${output}/repair-demand-three-policies.png`, fullPage: true })
  67 |   const stats = await (await request.get('/__ui-fixture/stats', { headers })).json()
  68 |   await writeFile(
  69 |     `${output}/repair-demand-three-policies.json`,
  70 |     JSON.stringify(
  71 |       {
  72 |         mode: 'synthetic / actual production HTTP+PGlite',
  73 |         rows,
  74 |         journal: stats.journal,
  75 |         executionApplication: 'unrun; actual operations not applied',
  76 |       },
  77 |       null,
  78 |       2,
  79 |     ),
  80 |   )
  81 | })
  82 | 
```