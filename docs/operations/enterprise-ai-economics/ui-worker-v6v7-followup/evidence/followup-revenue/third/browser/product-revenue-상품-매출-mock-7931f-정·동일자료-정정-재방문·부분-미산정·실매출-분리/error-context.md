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

Locator: getByRole('region', { name: '상품 매출 모의 자료', exact: true }).getByTestId('product-revenue-import')
Expected substring: "상태 preview"
Timeout: 30000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" getByRole('region', { name: '상품 매출 모의 자료', exact: true }).getByTestId('product-revenue-import') with timeout 30000ms
  - waiting for getByRole('region', { name: '상품 매출 모의 자료', exact: true }).getByTestId('product-revenue-import')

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
    - paragraph: 상품 고정 개정 098c1e25-06a5-4040-b9a0-0cf523627018 · 세대 1 · 합성 의존
    - button "현재 권한으로 상품 다시 조회"
  - region "상품 매출 모의 자료":
    - heading "상품 매출 모의 자료" [level=2]
    - strong: 합성 가정 · 실제 고객 매출 아님
    - paragraph: 공급자 가격과 예상 매출은 고객 지불의사·실매출이 아닙니다. 수집 미리보기는 서버 import 초안을 저장하며, 검증·확정·정정은 별도 행동입니다. 가정 자료를 실측으로 승격하지 않습니다. 재방문 편집값은 고정 행을 JSON으로 복원하며 원래 자료 hash와 개정을 보존합니다.
    - paragraph: 연결 상품 고정 개정 098c1e25-06a5-4040-b9a0-0cf523627018 · 업무 00000000-0000-4000-8000-000000001001 · 고객군 848b4cf3-ece3-4c5e-acbd-88adfe0ed5af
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
    - text: 매출 모의 자료 입력
    - textbox "매출 모의 자료 입력": "[{\"transactionKey\":\"MOCK-ONE\",\"transactionAt\":\"2026-10-01T00:00:00.000Z\",\"servicePeriod\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"currency\":\"KRW\",\"gross\":\"100000\",\"discount\":\"10000\",\"refund\":\"5000\",\"recognized\":\"85000\",\"recognitionPolicy\":\"service_period\",\"unit\":\"effective_completion\",\"quantity\":\"100\"}]"
    - text: 매출 인식 기준
    - combobox "매출 인식 기준":
      - option "서비스 기간" [selected]
      - option "현금 수취"
    - alert: REVISION_CONFLICT · HTTP 409 · 요청 b2a014ca-1a53-40fb-8d1c-bb5249022569 · 입력 보존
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
  43  |     .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
  44  |     .fill(JSON.stringify([row]))
  45  |   const before = await counts()
  46  |   await panel
  47  |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  48  |     .click()
> 49  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
      |                                                             ^ Error: expect(locator).toContainText(expected) failed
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
  67  |   const dataEntity = new URL(page.url()).searchParams.get('productRevenueEntity')!,
  68  |     originalId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  69  |     original = await (
  70  |       await request.get(
  71  |         `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${originalId}`,
  72  |         {
  73  |           headers,
  74  |         },
  75  |       )
  76  |     ).json(),
  77  |     afterConfirm = await counts()
  78  |   expect(afterConfirm.revenue_datasets).toBe(before.revenue_datasets + 1)
  79  |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  80  |   const preview = panel.getByTestId('product-revenue-preview')
  81  |   await expect(preview).toContainText('매출 가정 집계 85000 KRW · assumed')
  82  |   await expect(preview).toContainText('실제 관측 매출 없음')
  83  |   const r = await request.get(
  84  |       `${base}/commercial-plans/${plan.revision.id}/preview?dataMode=demo&revenueRevisionId=${originalId}&recognitionPolicy=service_period`,
  85  |       { headers },
  86  |     ),
  87  |     serverPreview = await r.json()
  88  |   expect(serverPreview.revenue.basis).toBe('assumed')
  89  |   expect(serverPreview.revenue.revenue).toBe('85000')
  90  |   expect(serverPreview.result.observedRevenue).toBeNull()
  91  |   await page.reload()
  92  |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText(originalId)
  93  |   await expect
  94  |     .poll(async () =>
  95  |       JSON.parse(
  96  |         await panel.getByRole('textbox', { name: '매출 모의 자료 입력', exact: true }).inputValue(),
  97  |       ),
  98  |     )
  99  |     .toEqual([row])
  100 |   await panel
  101 |     .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
  102 |     .fill(JSON.stringify([{ ...row, refund: '15000', recognized: '75000' }]))
  103 |   await panel
  104 |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  105 |     .click()
  106 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  107 |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  108 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  109 |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  110 |   await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  111 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 2')
  112 |   const correctedId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  113 |     corrected = await (
  114 |       await request.get(
  115 |         `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${correctedId}`,
  116 |         {
  117 |           headers,
  118 |         },
  119 |       )
  120 |     ).json()
  121 |   expect(corrected.revision.entityId).toBe(original.revision.entityId)
  122 |   expect(corrected.revision.parentRevisionId).toBe(original.revision.id)
  123 |   expect(corrected.revision.records[0].recognized).toBe('75000')
  124 |   expect(
  125 |     (
  126 |       await (
  127 |         await request.get(
  128 |           `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${originalId}`,
  129 |           {
  130 |             headers,
  131 |           },
  132 |         )
  133 |       ).json()
  134 |     ).revision,
  135 |   ).toEqual(original.revision)
  136 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  137 |   await expect(preview).toContainText('매출 가정 집계 75000 KRW · assumed')
  138 |   await panel.getByLabel('매출 인식 기준', { exact: true }).selectOption('cash_received')
  139 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  140 |   await expect(preview).toContainText('REVENUE_BASIS_MISMATCH')
  141 |   await panel.getByLabel('매출 인식 기준', { exact: true }).selectOption('service_period')
  142 |   await panel.getByLabel('매출 자료 범위', { exact: true }).selectOption('partial')
  143 |   await panel.getByLabel('매출 누락 범위', { exact: true }).fill('MOCK-TWO 누락')
  144 |   await panel
  145 |     .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
  146 |     .fill(JSON.stringify([{ ...row, transactionKey: 'MOCK-PARTIAL', recognized: '80000' }]))
  147 |   await panel
  148 |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  149 |     .click()
```