# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: product-revenue.spec.ts >> 상품 매출 mock: 실제 import·validate·취소·반복 확정·동일자료 정정/재방문·부분 미산정·실매출 분리
- Location: test\e2e\enterprise-ui-v6v7\product-revenue.spec.ts:5:5

# Error details

```
TimeoutError: locator.fill: Timeout 30000ms exceeded.
Call log:
  - waiting for getByRole('region', { name: '상품 매출 모의 자료', exact: true }).getByLabel('매출 모의 자료 원문', { exact: true })

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e2]:
    - link "본문으로 이동" [ref=e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=e4]:
      - generic [ref=e5]: AI 비용 의사결정 대시보드
      - generic [ref=e6]:
        - link "전사 현황" [ref=e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview
        - link "업무·안건" [ref=e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service
        - link "대안·비용" [ref=e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison
        - link "자원·계약" [ref=e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources
        - link "투자·승인" [ref=e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio
        - link "실적·근거" [ref=e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals
      - button "메뉴 접기" [expanded] [ref=e39] [cursor=pointer]
    - generic [ref=e43]:
      - banner [ref=e44]:
        - generic [ref=e45]:
          - generic [ref=e46]:
            - heading "상품 조건" [level=1] [ref=e47]
            - generic [ref=e48]: 합성 시연 데이터
          - paragraph [ref=e49]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=e50]:
          - generic [ref=e51]:
            - text: 금액 기준
            - combobox "금액 기준" [ref=e52]:
              - option "현금 기준" [selected]
          - generic [ref=e53]:
            - text: 표시 통화
            - combobox "표시 통화" [ref=e54]:
              - option "KRW" [selected]
        - generic [ref=e55]: 편집 중
        - button "검토안 고정" [disabled] [ref=e58]
        - generic [ref=e59]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=e60]:
        - generic [ref=e61]:
          - generic [ref=e65]:
            - strong [ref=e66]: 전용 로컬 서버 저장
            - paragraph [ref=e67]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=e68]:
            - link "업무·검토 요약" [ref=e69] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=e70] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=e71] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=e72] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=e73] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=e74] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=e75] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=e76] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=e77] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=e78] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=e79] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - region "서버 상품 조건" [ref=e80]:
            - heading "서버 상품 조건" [level=2] [ref=e81]
            - generic [ref=e85]:
              - strong [ref=e86]: 사용자 가격 가정 · 합성 수요
              - paragraph [ref=e87]: 청구 단위·포함량·초과 차단과 원가 확인 범위를 기록합니다. 합성 미리보기는 실제 매출이 아닙니다.
            - generic [ref=e88]:
              - text: 완료당 가격 가정
              - textbox "완료당 가격 가정" [ref=e89]: "1000"
            - generic [ref=e90]:
              - text: 예상 수요
              - textbox "예상 수요" [ref=e91]: "20000"
            - generic [ref=e92]:
              - text: 상품 처리 한도
              - textbox "상품 처리 한도" [ref=e93]: "18000"
            - generic [ref=e94]:
              - text: 상품 원가 가정
              - textbox "상품 원가 가정" [ref=e95]: "2000000"
            - generic [ref=e96]:
              - text: 지원 비용
              - textbox "지원 비용" [ref=e97]
            - generic [ref=e98]:
              - text: 증분 원가
              - textbox "증분 원가" [ref=e99]
            - generic [ref=e100]:
              - text: 품질 비율
              - textbox "품질 비율" [ref=e101]: "0.9"
            - generic [ref=e102]:
              - text: 포함 제공량
              - textbox "포함 제공량" [ref=e103]: "1000"
            - generic [ref=e104]:
              - text: 기본 요금 가정
              - textbox "기본 요금 가정" [ref=e105]: "0"
            - generic [ref=e106]:
              - text: 할인 가정
              - textbox "할인 가정" [ref=e107]: "0"
            - generic [ref=e108]:
              - text: 환불 가정
              - textbox "환불 가정" [ref=e109]: "0"
            - paragraph [ref=e110]: 지원·증분 비용·품질을 비우면 미확인으로 저장합니다. 실제 관측 매출과 실제 고객 지불 의사는 생성하지 않습니다.
            - generic [ref=e111]:
              - text: 초과 처리 방식
              - combobox "초과 처리 방식" [ref=e112]:
                - option "처리 한도 차단" [selected]
                - option "초과 사용 과금 가정"
            - generic [ref=e113]:
              - checkbox "지원 비용은 입력 원가에 이미 포함" [ref=e114]
              - text: 지원 비용은 입력 원가에 이미 포함
            - generic [ref=e115]:
              - checkbox "합성 범위의 완전 원가 가정 확인" [checked] [ref=e116]
              - text: 합성 범위의 완전 원가 가정 확인
            - button "상품 조건 개정 저장" [ref=e117] [cursor=pointer]
            - button "서버 상품 조건 미리보기" [ref=e118] [cursor=pointer]
            - paragraph [ref=e119]: 상품 고정 개정 101e7d80-9290-4611-86ae-b5559c3ba99a · 세대 1 · 합성 의존
            - button "현재 권한으로 상품 다시 조회" [ref=e120] [cursor=pointer]
          - region "상품 매출 모의 자료" [ref=e121]:
            - heading "상품 매출 모의 자료" [level=2] [ref=e122]
            - generic [ref=e126]:
              - strong [ref=e127]: 합성 가정 · 실제 고객 매출 아님
              - paragraph [ref=e128]: 공급자 가격과 예상 매출은 고객 지불의사·실매출이 아닙니다. 수집 미리보기는 서버 import 초안을 저장하며, 검증·확정·정정은 별도 행동입니다. 가정 자료를 실측으로 승격하지 않습니다.
            - paragraph [ref=e129]: 연결 상품 고정 개정 101e7d80-9290-4611-86ae-b5559c3ba99a · 업무 00000000-0000-4000-8000-000000001001 · 고객군 d123ac54-372c-49df-a5ae-f14b1f0f6ec8
            - generic [ref=e130]:
              - generic [ref=e131]:
                - text: 매출 모의 원천 개정 ID
                - textbox "매출 모의 원천 개정 ID" [ref=e132]: 00000000-0000-4000-8000-000000002102
              - generic [ref=e133]:
                - text: 매출 자료 형식
                - combobox "매출 자료 형식" [ref=e134]:
                  - option "JSON" [selected]
                  - option "CSV"
              - generic [ref=e135]:
                - text: 매출 자료 범위
                - combobox "매출 자료 범위" [ref=e136]:
                  - option "합성 범위 전체" [selected]
                  - option "부분 자료"
              - generic [ref=e137]:
                - text: 매출 모의 자료 원문
                - textbox "매출 모의 자료 원문" [ref=e138]: "[]"
              - generic [ref=e139]:
                - text: 매출 인식 기준
                - combobox "매출 인식 기준" [ref=e140]:
                  - option "서비스 기간" [selected]
                  - option "현금 수취"
            - button "매출 수집 미리보기 · 서버 초안 저장" [ref=e141] [cursor=pointer]
            - button "매출 초안 검증" [disabled] [ref=e142]
            - button "검증 매출 자료 확정·정정" [disabled] [ref=e143]
            - button "매출 import 폐기 · 고정 자료 유지" [disabled] [ref=e144]
            - button "현재 권한으로 매출 자료 다시 조회" [ref=e145] [cursor=pointer]
            - button "고정 상품·매출 함께 미리보기" [disabled] [ref=e146]
  - button "Open Next.js Dev Tools" [ref=e152] [cursor=pointer]
  - alert [ref=e156]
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
> 42  |   await panel.getByLabel('매출 모의 자료 원문', { exact: true }).fill(JSON.stringify([row]))
      |                                                          ^ TimeoutError: locator.fill: Timeout 30000ms exceeded.
  43  |   const before = await counts()
  44  |   await panel
  45  |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  46  |     .click()
  47  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  48  |   const afterPreview = await counts()
  49  |   expect(afterPreview.revenue_imports).toBe(before.revenue_imports + 1)
  50  |   expect(afterPreview.revenue_datasets).toBe(before.revenue_datasets)
  51  |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  52  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  53  |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  54  |   await page.getByRole('button', { name: '매출 확정 취소 · 초안 보존', exact: true }).click()
  55  |   expect((await counts()).revenue_datasets).toBe(before.revenue_datasets)
  56  |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  57  |   await page
  58  |     .getByRole('button', { name: '매출 확정 실행', exact: true })
  59  |     .evaluate((b: HTMLButtonElement) => {
  60  |       b.click()
  61  |       b.click()
  62  |       b.click()
  63  |     })
  64  |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 1')
  65  |   const originalId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  66  |     original = await (
  67  |       await request.get(`${base}/observations/revenue_dataset/${originalId}?dataMode=demo`, {
  68  |         headers,
  69  |       })
  70  |     ).json(),
  71  |     afterConfirm = await counts()
  72  |   expect(afterConfirm.revenue_datasets).toBe(before.revenue_datasets + 1)
  73  |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  74  |   const preview = panel.getByTestId('product-revenue-preview')
  75  |   await expect(preview).toContainText('매출 가정 집계 85000 KRW · assumed')
  76  |   await expect(preview).toContainText('실제 관측 매출 없음')
  77  |   const r = await request.get(
  78  |       `${base}/commercial-plans/${plan.revision.id}/preview?dataMode=demo&revenueRevisionId=${originalId}&recognitionPolicy=service_period`,
  79  |       { headers },
  80  |     ),
  81  |     serverPreview = await r.json()
  82  |   expect(serverPreview.revenue.basis).toBe('assumed')
  83  |   expect(serverPreview.revenue.revenue).toBe('85000')
  84  |   expect(serverPreview.result.observedRevenue).toBeNull()
  85  |   await page.reload()
  86  |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText(originalId)
  87  |   await expect(panel.getByLabel('매출 모의 자료 원문', { exact: true })).toHaveValue(
  88  |     JSON.stringify([row], null, 2),
  89  |   )
  90  |   await panel
  91  |     .getByLabel('매출 모의 자료 원문', { exact: true })
  92  |     .fill(JSON.stringify([{ ...row, refund: '15000', recognized: '75000' }]))
  93  |   await panel
  94  |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  95  |     .click()
  96  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  97  |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  98  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  99  |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  100 |   await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  101 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 2')
  102 |   const correctedId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  103 |     corrected = await (
  104 |       await request.get(`${base}/observations/revenue_dataset/${correctedId}?dataMode=demo`, {
  105 |         headers,
  106 |       })
  107 |     ).json()
  108 |   expect(corrected.revision.entityId).toBe(original.revision.entityId)
  109 |   expect(corrected.revision.parentRevisionId).toBe(original.revision.id)
  110 |   expect(corrected.revision.records[0].recognized).toBe('75000')
  111 |   expect(
  112 |     (
  113 |       await (
  114 |         await request.get(`${base}/observations/revenue_dataset/${originalId}?dataMode=demo`, {
  115 |           headers,
  116 |         })
  117 |       ).json()
  118 |     ).revision,
  119 |   ).toEqual(original.revision)
  120 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  121 |   await expect(preview).toContainText('매출 가정 집계 75000 KRW · assumed')
  122 |   await panel.getByLabel('매출 인식 기준', { exact: true }).selectOption('cash_received')
  123 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  124 |   await expect(preview).toContainText('REVENUE_BASIS_MISMATCH')
  125 |   await panel.getByLabel('매출 인식 기준', { exact: true }).selectOption('service_period')
  126 |   await panel.getByLabel('매출 자료 범위', { exact: true }).selectOption('partial')
  127 |   await panel.getByLabel('매출 누락 범위', { exact: true }).fill('MOCK-TWO 누락')
  128 |   await panel
  129 |     .getByLabel('매출 모의 자료 원문', { exact: true })
  130 |     .fill(JSON.stringify([{ ...row, transactionKey: 'MOCK-PARTIAL', recognized: '80000' }]))
  131 |   await panel
  132 |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  133 |     .click()
  134 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  135 |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  136 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  137 |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  138 |   await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  139 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 3')
  140 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  141 |   await expect(preview).toContainText('REVENUE_PARTIAL')
  142 |   await expect(preview).toContainText('실제 관측 매출 없음')
```