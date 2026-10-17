# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\product-revenue.spec.ts >> 상품 매출 mock: 실제 import·validate·취소·반복 확정·동일자료 정정/재방문·부분 미산정·실매출 분리
- Location: test\e2e\enterprise-ui-v6v7\product-revenue.spec.ts:6:5

# Error details

```
Error: expect(locator).toBeEnabled() failed

Locator: getByRole('region', { name: '서버 상품 조건', exact: true }).getByRole('button', { name: '상품 조건 개정 저장', exact: true })
Expected: enabled
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeEnabled" getByRole('region', { name: '서버 상품 조건', exact: true }).getByRole('button', { name: '상품 조건 개정 저장', exact: true }) with timeout 5000ms
  - waiting for getByRole('region', { name: '서버 상품 조건', exact: true }).getByRole('button', { name: '상품 조건 개정 저장', exact: true })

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
  - heading "상품 조건" [level=1]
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
  1   | import { test, expect } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { randomUUID } from 'node:crypto'
  4   | const headers = { Authorization: 'Bearer synthetic-session' },
  5   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
  6   | test('상품 매출 mock: 실제 import·validate·취소·반복 확정·동일자료 정정/재방문·부분 미산정·실매출 분리', async ({
  7   |   page,
  8   |   request,
  9   | }) => {
  10  |   await page.goto('/enterprise/synthetic-server/screens/product')
  11  |   const product = page.getByRole('region', { name: '서버 상품 조건', exact: true })
  12  |   await expect(
  13  |     product.getByRole('button', { name: '상품 조건 개정 저장', exact: true }),
> 14  |   ).toBeEnabled()
      |     ^ Error: expect(locator).toBeEnabled() failed
  15  |   await product.getByLabel('상품 원가 가정', { exact: true }).fill('2000000')
  16  |   await product.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  17  |   await product.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  18  |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 1')
  19  |   const entity = new URL(page.url()).searchParams.get('commercialPlan')!,
  20  |     plan = await (
  21  |       await request.get(`${base}/observations/commercial_plan/${entity}?dataMode=demo`, { headers })
  22  |     ).json(),
  23  |     period = plan.revision.fields.period,
  24  |     panel = page.getByRole('region', { name: '상품 매출 모의 자료', exact: true }),
  25  |     counts = async () =>
  26  |       (await (await request.get('/__ui-fixture/stats', { headers })).json()).counts
  27  |   await expect(
  28  |     panel.getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true }),
  29  |   ).toBeEnabled()
  30  |   const row = {
  31  |     transactionKey: `MOCK-ONE-${randomUUID()}`,
  32  |     transactionAt: period.start,
  33  |     servicePeriod: period,
  34  |     currency: 'KRW',
  35  |     gross: '100000',
  36  |     discount: '10000',
  37  |     refund: '5000',
  38  |     recognized: '85000',
  39  |     recognitionPolicy: 'service_period',
  40  |     unit: 'effective_completion',
  41  |     quantity: '100',
  42  |   }
  43  |   await panel
  44  |     .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
  45  |     .fill(JSON.stringify([row]))
  46  |   const before = await counts()
  47  |   await panel
  48  |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  49  |     .click()
  50  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  51  |   const afterPreview = await counts()
  52  |   expect(afterPreview.revenue_imports).toBe(before.revenue_imports + 1)
  53  |   expect(afterPreview.revenue_datasets).toBe(before.revenue_datasets)
  54  |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  55  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  56  |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  57  |   await page.getByRole('button', { name: '매출 확정 취소 · 초안 보존', exact: true }).click()
  58  |   expect((await counts()).revenue_datasets).toBe(before.revenue_datasets)
  59  |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  60  |   await page
  61  |     .getByRole('button', { name: '매출 확정 실행', exact: true })
  62  |     .evaluate((b: HTMLButtonElement) => {
  63  |       b.click()
  64  |       b.click()
  65  |       b.click()
  66  |     })
  67  |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 1')
  68  |   const dataEntity = new URL(page.url()).searchParams.get('productRevenueEntity')!,
  69  |     originalId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  70  |     original = await (
  71  |       await request.get(
  72  |         `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${originalId}`,
  73  |         {
  74  |           headers,
  75  |         },
  76  |       )
  77  |     ).json(),
  78  |     afterConfirm = await counts()
  79  |   expect(afterConfirm.revenue_datasets).toBe(before.revenue_datasets + 1)
  80  |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  81  |   const preview = panel.getByTestId('product-revenue-preview')
  82  |   await expect(preview).toContainText('매출 가정 집계 85000 KRW · assumed')
  83  |   await expect(preview).toContainText('실제 관측 매출 없음')
  84  |   const r = await request.get(
  85  |       `${base}/commercial-plans/${plan.revision.id}/preview?dataMode=demo&revenueRevisionId=${originalId}&recognitionPolicy=service_period`,
  86  |       { headers },
  87  |     ),
  88  |     serverPreview = await r.json()
  89  |   expect(serverPreview.revenue.basis).toBe('assumed')
  90  |   expect(serverPreview.revenue.revenue).toBe('85000')
  91  |   expect(serverPreview.result.observedRevenue).toBeNull()
  92  |   await page.reload()
  93  |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText(originalId)
  94  |   await expect
  95  |     .poll(async () =>
  96  |       JSON.parse(
  97  |         await panel.getByRole('textbox', { name: '매출 모의 자료 입력', exact: true }).inputValue(),
  98  |       ),
  99  |     )
  100 |     .toEqual([row])
  101 |   await panel
  102 |     .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
  103 |     .fill(JSON.stringify([{ ...row, refund: '15000', recognized: '75000' }]))
  104 |   await panel
  105 |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  106 |     .click()
  107 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  108 |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  109 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  110 |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  111 |   await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  112 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 2')
  113 |   const correctedId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  114 |     corrected = await (
```