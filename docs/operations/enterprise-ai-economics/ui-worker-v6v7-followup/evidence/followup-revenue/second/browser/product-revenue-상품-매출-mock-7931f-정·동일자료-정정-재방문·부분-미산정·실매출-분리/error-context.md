# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: product-revenue.spec.ts >> 상품 매출 mock: 실제 import·validate·취소·반복 확정·동일자료 정정/재방문·부분 미산정·실매출 분리
- Location: test\e2e\enterprise-ui-v6v7\product-revenue.spec.ts:5:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: '상품 매출 모의 자료', exact: true }).getByTestId('product-revenue-dataset')
Expected substring: "166f0f2f-89bf-4aa4-b117-0d2fcffb063d"
Timeout: 30000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" getByRole('region', { name: '상품 매출 모의 자료', exact: true }).getByTestId('product-revenue-dataset') with timeout 30000ms
  - waiting for getByRole('region', { name: '상품 매출 모의 자료', exact: true }).getByTestId('product-revenue-dataset')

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
  - combobox "금액 기준":
    - option "현금 기준" [selected]
  - text: 표시 통화
  - combobox "표시 통화":
    - option "KRW" [selected]
  - text: 편집 중
  - button "검토안 고정" [disabled]
  - text: 화면별 서버 저장 버튼을 이용합니다.
- main:
  - strong: 전용 로컬 서버 저장
  - paragraph: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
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
  - region "서버 상품 조건":
    - heading "서버 상품 조건" [level=2]
    - strong: 사용자 가격 가정 · 합성 수요
    - paragraph: 청구 단위·포함량·초과 차단과 원가 확인 범위를 기록합니다. 합성 미리보기는 실제 매출이 아닙니다.
    - text: 완료당 가격 가정
    - textbox "완료당 가격 가정": "1000"
    - text: 예상 수요
    - textbox "예상 수요": "20000"
    - text: 상품 처리 한도
    - textbox "상품 처리 한도": "18000"
    - text: 상품 원가 가정
    - textbox "상품 원가 가정": "2000000"
    - text: 지원 비용
    - textbox "지원 비용"
    - text: 증분 원가
    - textbox "증분 원가"
    - text: 품질 비율
    - textbox "품질 비율": "0.9"
    - text: 포함 제공량
    - textbox "포함 제공량": "1000"
    - text: 기본 요금 가정
    - textbox "기본 요금 가정": "0"
    - text: 할인 가정
    - textbox "할인 가정": "0"
    - text: 환불 가정
    - textbox "환불 가정": "0"
    - paragraph: 지원·증분 비용·품질을 비우면 미확인으로 저장합니다. 실제 관측 매출과 실제 고객 지불 의사는 생성하지 않습니다.
    - text: 초과 처리 방식
    - combobox "초과 처리 방식":
      - option "처리 한도 차단" [selected]
      - option "초과 사용 과금 가정"
    - checkbox "지원 비용은 입력 원가에 이미 포함"
    - text: 지원 비용은 입력 원가에 이미 포함
    - checkbox "합성 범위의 완전 원가 가정 확인" [checked]
    - text: 합성 범위의 완전 원가 가정 확인
    - button "상품 조건 개정 저장"
    - button "서버 상품 조건 미리보기"
    - paragraph: 상품 고정 개정 d2dc02b9-8f82-4c04-953f-2cf0e056677b · 세대 1 · 합성 의존
    - button "현재 권한으로 상품 다시 조회"
  - region "상품 매출 모의 자료":
    - heading "상품 매출 모의 자료" [level=2]
    - strong: 합성 가정 · 실제 고객 매출 아님
    - paragraph: 공급자 가격과 예상 매출은 고객 지불의사·실매출이 아닙니다. 수집 미리보기는 서버 import 초안을 저장하며, 검증·확정·정정은 별도 행동입니다. 가정 자료를 실측으로 승격하지 않습니다.
    - paragraph: 연결 상품 고정 개정 d2dc02b9-8f82-4c04-953f-2cf0e056677b · 업무 00000000-0000-4000-8000-000000001001 · 고객군 65ee736d-df1a-4bbe-a302-5172476127fa
    - text: 매출 모의 원천 개정 ID
    - textbox "매출 모의 원천 개정 ID": 00000000-0000-4000-8000-000000002102
    - text: 매출 자료 형식
    - combobox "매출 자료 형식":
      - option "JSON" [selected]
      - option "CSV"
    - text: 매출 자료 범위
    - combobox "매출 자료 범위":
      - option "합성 범위 전체" [selected]
      - option "부분 자료"
    - text: 매출 모의 자료 원문
    - textbox "매출 모의 자료 원문": "[ { \"transactionKey\": \"MOCK-ONE\", \"transactionAt\": \"2026-10-01T00:00:00.000Z\", \"servicePeriod\": { \"start\": \"2026-10-01T00:00:00.000Z\", \"end\": \"2026-11-01T00:00:00.000Z\", \"timeZone\": \"UTC\" }, \"currency\": \"KRW\", \"gross\": \"100000\", \"discount\": \"10000\", \"refund\": \"5000\", \"recognized\": \"85000\", \"recognitionPolicy\": \"service_period\", \"unit\": \"effective_completion\", \"quantity\": \"100\" } ]"
    - text: 매출 인식 기준
    - combobox "매출 인식 기준":
      - option "서비스 기간" [selected]
      - option "현금 수취"
    - alert: NOT_FOUND · HTTP 404 · 요청 d4b66b67-7a4e-48ec-971d-c3a8c7287814 · 입력 보존
    - button "매출 수집 미리보기 · 서버 초안 저장"
    - button "매출 초안 검증" [disabled]
    - button "검증 매출 자료 확정·정정" [disabled]
    - button "매출 import 폐기 · 고정 자료 유지" [disabled]
    - button "현재 권한으로 매출 자료 다시 조회"
    - button "고정 상품·매출 함께 미리보기" [disabled]
- alert
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | const headers = { Authorization: 'Bearer synthetic-session' },
  4   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
  5   | test('상품 매출 mock: 실제 import·validate·취소·반복 확정·동일자료 정정/재방문·부분 미산정·실매출 분리', async ({
  6   |   page,
  7   |   request,
  8   | }) => {
  9   |   await page.goto('/enterprise/synthetic-server/screens/product')
  10  |   const product = page.getByRole('region', { name: '서버 상품 조건', exact: true })
  11  |   await expect(
  12  |     product.getByRole('button', { name: '상품 조건 개정 저장', exact: true }),
  13  |   ).toBeEnabled()
  14  |   await product.getByLabel('상품 원가 가정', { exact: true }).fill('2000000')
  15  |   await product.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  16  |   await product.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  17  |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 1')
  18  |   const entity = new URL(page.url()).searchParams.get('commercialPlan')!,
  19  |     plan = await (
  20  |       await request.get(`${base}/observations/commercial_plan/${entity}?dataMode=demo`, { headers })
  21  |     ).json(),
  22  |     period = plan.revision.fields.period,
  23  |     panel = page.getByRole('region', { name: '상품 매출 모의 자료', exact: true }),
  24  |     counts = async () =>
  25  |       (await (await request.get('/__ui-fixture/stats', { headers })).json()).counts
  26  |   await expect(
  27  |     panel.getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true }),
  28  |   ).toBeEnabled()
  29  |   const row = {
  30  |     transactionKey: 'MOCK-ONE',
  31  |     transactionAt: period.start,
  32  |     servicePeriod: period,
  33  |     currency: 'KRW',
  34  |     gross: '100000',
  35  |     discount: '10000',
  36  |     refund: '5000',
  37  |     recognized: '85000',
  38  |     recognitionPolicy: 'service_period',
  39  |     unit: 'effective_completion',
  40  |     quantity: '100',
  41  |   }
  42  |   await panel
  43  |     .getByRole('textbox', { name: '매출 모의 자료 원문', exact: true })
  44  |     .fill(JSON.stringify([row]))
  45  |   const before = await counts()
  46  |   await panel
  47  |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  48  |     .click()
  49  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  50  |   const afterPreview = await counts()
  51  |   expect(afterPreview.revenue_imports).toBe(before.revenue_imports + 1)
  52  |   expect(afterPreview.revenue_datasets).toBe(before.revenue_datasets)
  53  |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  54  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  55  |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  56  |   await page.getByRole('button', { name: '매출 확정 취소 · 초안 보존', exact: true }).click()
  57  |   expect((await counts()).revenue_datasets).toBe(before.revenue_datasets)
  58  |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  59  |   await page
  60  |     .getByRole('button', { name: '매출 확정 실행', exact: true })
  61  |     .evaluate((b: HTMLButtonElement) => {
  62  |       b.click()
  63  |       b.click()
  64  |       b.click()
  65  |     })
  66  |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 1')
  67  |   const originalId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  68  |     original = await (
  69  |       await request.get(`${base}/observations/revenue_dataset/${originalId}?dataMode=demo`, {
  70  |         headers,
  71  |       })
  72  |     ).json(),
  73  |     afterConfirm = await counts()
  74  |   expect(afterConfirm.revenue_datasets).toBe(before.revenue_datasets + 1)
  75  |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  76  |   const preview = panel.getByTestId('product-revenue-preview')
  77  |   await expect(preview).toContainText('매출 가정 집계 85000 KRW · assumed')
  78  |   await expect(preview).toContainText('실제 관측 매출 없음')
  79  |   const r = await request.get(
  80  |       `${base}/commercial-plans/${plan.revision.id}/preview?dataMode=demo&revenueRevisionId=${originalId}&recognitionPolicy=service_period`,
  81  |       { headers },
  82  |     ),
  83  |     serverPreview = await r.json()
  84  |   expect(serverPreview.revenue.basis).toBe('assumed')
  85  |   expect(serverPreview.revenue.revenue).toBe('85000')
  86  |   expect(serverPreview.result.observedRevenue).toBeNull()
  87  |   await page.reload()
> 88  |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText(originalId)
      |                                                              ^ Error: expect(locator).toContainText(expected) failed
  89  |   await expect(
  90  |     panel.getByRole('textbox', { name: '매출 모의 자료 원문', exact: true }),
  91  |   ).toHaveValue(JSON.stringify([row], null, 2))
  92  |   await panel
  93  |     .getByRole('textbox', { name: '매출 모의 자료 원문', exact: true })
  94  |     .fill(JSON.stringify([{ ...row, refund: '15000', recognized: '75000' }]))
  95  |   await panel
  96  |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  97  |     .click()
  98  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  99  |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  100 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  101 |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  102 |   await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  103 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 2')
  104 |   const correctedId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  105 |     corrected = await (
  106 |       await request.get(`${base}/observations/revenue_dataset/${correctedId}?dataMode=demo`, {
  107 |         headers,
  108 |       })
  109 |     ).json()
  110 |   expect(corrected.revision.entityId).toBe(original.revision.entityId)
  111 |   expect(corrected.revision.parentRevisionId).toBe(original.revision.id)
  112 |   expect(corrected.revision.records[0].recognized).toBe('75000')
  113 |   expect(
  114 |     (
  115 |       await (
  116 |         await request.get(`${base}/observations/revenue_dataset/${originalId}?dataMode=demo`, {
  117 |           headers,
  118 |         })
  119 |       ).json()
  120 |     ).revision,
  121 |   ).toEqual(original.revision)
  122 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  123 |   await expect(preview).toContainText('매출 가정 집계 75000 KRW · assumed')
  124 |   await panel.getByLabel('매출 인식 기준', { exact: true }).selectOption('cash_received')
  125 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  126 |   await expect(preview).toContainText('REVENUE_BASIS_MISMATCH')
  127 |   await panel.getByLabel('매출 인식 기준', { exact: true }).selectOption('service_period')
  128 |   await panel.getByLabel('매출 자료 범위', { exact: true }).selectOption('partial')
  129 |   await panel.getByLabel('매출 누락 범위', { exact: true }).fill('MOCK-TWO 누락')
  130 |   await panel
  131 |     .getByRole('textbox', { name: '매출 모의 자료 원문', exact: true })
  132 |     .fill(JSON.stringify([{ ...row, transactionKey: 'MOCK-PARTIAL', recognized: '80000' }]))
  133 |   await panel
  134 |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  135 |     .click()
  136 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  137 |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  138 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  139 |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  140 |   await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  141 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 3')
  142 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  143 |   await expect(preview).toContainText('REVENUE_PARTIAL')
  144 |   await expect(preview).toContainText('실제 관측 매출 없음')
  145 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('MOCK-TWO 누락')
  146 |   await page.setViewportSize({ width: 390, height: 844 })
  147 |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  148 |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/product-revenue`
  149 |   await mkdir(out, { recursive: true })
  150 |   await page.screenshot({ path: `${out}/partial-390.png`, fullPage: true })
  151 |   await writeFile(
  152 |     `${out}/proof.json`,
  153 |     JSON.stringify(
  154 |       {
  155 |         scope:
  156 |           'synthetic assumed revenue / actual Next page,TCP production factory,UoW,PGlite; Next API composition wrapper UNRUN',
  157 |         original,
  158 |         corrected,
  159 |         before,
  160 |         afterPreview,
  161 |         afterConfirm,
  162 |         serverPreview,
  163 |         body: await panel.innerText(),
  164 |       },
  165 |       null,
  166 |       2,
  167 |     ),
  168 |   )
  169 | })
  170 | 
```