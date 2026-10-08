# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: product-conditions.spec.ts >> J09 상품 전체 조건: 지원·증분·품질·요금 실제 저장/복원·고정 preview·유리/불리/미확인·invalid 무쓰기
- Location: test\e2e\enterprise-ui-v6v7\product-conditions.spec.ts:10:5

# Error details

```
Error: expect(locator).toBeEnabled() failed

Locator: getByLabel('지원 비용')
Expected: enabled
Error: strict mode violation: getByLabel('지원 비용') resolved to 2 elements:
    1) <input value="" inputmode="decimal" aria-invalid="false"/> aka getByRole('textbox', { name: '지원 비용' })
    2) <input type="checkbox"/> aka getByRole('checkbox', { name: '지원 비용은 입력 원가에 이미 포함' })

Call log:
  - Expect "toBeEnabled" getByLabel('지원 비용') with timeout 30000ms
  - waiting for getByLabel('지원 비용')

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
              - textbox "상품 원가 가정" [ref=e95]: "20000000"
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
              - checkbox "합성 범위의 완전 원가 가정 확인" [ref=e116]
              - text: 합성 범위의 완전 원가 가정 확인
            - button "상품 조건 개정 저장" [ref=e117] [cursor=pointer]
            - button "서버 상품 조건 미리보기" [disabled] [ref=e118]
            - button "현재 권한으로 상품 다시 조회" [ref=e119] [cursor=pointer]
  - button "Open Next.js Dev Tools" [ref=e125] [cursor=pointer]
  - alert [ref=e129]
```

# Test source

```ts
  1   | import { test, expect, type Page } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | const base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  4   |   headers = { Authorization: 'Bearer synthetic-session' }
  5   | async function click(page: Page, name: string) {
  6   |   const b = page.getByRole('button', { name, exact: true })
  7   |   await expect(b).toBeEnabled()
  8   |   await b.click()
  9   | }
  10  | test('J09 상품 전체 조건: 지원·증분·품질·요금 실제 저장/복원·고정 preview·유리/불리/미확인·invalid 무쓰기', async ({
  11  |   page,
  12  |   request,
  13  | }) => {
  14  |   await page.goto('/enterprise/synthetic-server/screens/product')
  15  |   await expect(page.getByRole('region', { name: '서버 상품 조건' })).toBeVisible()
> 16  |   await expect(page.getByLabel('지원 비용')).toBeEnabled()
      |                                          ^ Error: expect(locator).toBeEnabled() failed
  17  |   const values = {
  18  |     '완료당 가격 가정': '1000',
  19  |     '예상 수요': '20000',
  20  |     '상품 처리 한도': '18000',
  21  |     '상품 원가 가정': '2000000',
  22  |     '지원 비용': '500000',
  23  |     '증분 원가': '700000',
  24  |     '품질 비율': '0.5',
  25  |     '포함 제공량': '1000',
  26  |     '기본 요금 가정': '100000',
  27  |     '할인 가정': '50000',
  28  |     '환불 가정': '25000',
  29  |   }
  30  |   for (const [name, value] of Object.entries(values))
  31  |     await page.getByLabel(name, { exact: true }).fill(value)
  32  |   await page.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  33  |   await click(page, '상품 조건 개정 저장')
  34  |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 1')
  35  |   const entity = new URL(page.url()).searchParams.get('commercialPlan')!,
  36  |     read = async (revision?: string) => {
  37  |       const r = await request.get(
  38  |         `${base}/observations/commercial_plan/${entity}?dataMode=demo${revision ? `&revisionId=${revision}` : ''}`,
  39  |         { headers },
  40  |       )
  41  |       expect(r.status()).toBe(200)
  42  |       return r.json()
  43  |     }
  44  |   const original = await read()
  45  |   expect(original.revision.fields.supportCost).toBe('500000')
  46  |   expect(original.revision.fields.incrementalCost).toBe('700000')
  47  |   expect(original.revision.fields.qualityRate).toBe('0.5')
  48  |   await click(page, '서버 상품 조건 미리보기')
  49  |   const preview = page.getByTestId('commercial-preview')
  50  |   await expect(preview).toContainText('예상 매출 9025000 KRW')
  51  |   await expect(preview).toContainText('범위 차익 6525000')
  52  |   await expect(preview).toContainText('단위 원가 250')
  53  |   await expect(preview).toContainText('지원 비용 specified')
  54  |   await expect(preview).toContainText('실제 매출 아님')
  55  |   await page.getByLabel('지원 비용', { exact: true }).fill('999999')
  56  |   await click(page, '서버 상품 조건 미리보기')
  57  |   await expect(preview).toContainText('지원 비용 가정 500000')
  58  |   await expect(preview).not.toContainText('999999')
  59  |   expect((await read()).revision.id).toBe(original.revision.id)
  60  |   await page.reload()
  61  |   await expect(page.getByTestId('commercial-plan-revision')).toContainText(original.revision.id)
  62  |   for (const [name, value] of Object.entries(values))
  63  |     await expect(page.getByLabel(name, { exact: true })).toHaveValue(value)
  64  |   await page.getByLabel('지원 비용은 입력 원가에 이미 포함').check()
  65  |   await click(page, '상품 조건 개정 저장')
  66  |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 2')
  67  |   await click(page, '서버 상품 조건 미리보기')
  68  |   await expect(preview).toContainText('범위 차익 7025000')
  69  |   await expect(preview).toContainText('단위 원가 200')
  70  |   await page.getByLabel('지원 비용은 입력 원가에 이미 포함').uncheck()
  71  |   await page.getByLabel('상품 원가 가정', { exact: true }).fill('12000000')
  72  |   await click(page, '상품 조건 개정 저장')
  73  |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 3')
  74  |   await click(page, '서버 상품 조건 미리보기')
  75  |   await expect(preview).toContainText('범위 차익 -3475000')
  76  |   await expect(preview).toContainText('단위 원가 1250')
  77  |   const adverse = await read(),
  78  |     before = await (await request.get('/__ui-fixture/stats', { headers })).json()
  79  |   for (const [name, value, last] of [
  80  |     ['품질 비율', '1.1', '0.5'],
  81  |     ['지원 비용', '-1', '500000'],
  82  |     ['상품 원가 가정', '', '12000000'],
  83  |   ] as const) {
  84  |     await page.getByLabel(name, { exact: true }).fill(value)
  85  |     await click(page, '상품 조건 개정 저장')
  86  |     await expect(page.getByLabel(name, { exact: true })).toHaveValue(last)
  87  |     await expect(page.getByLabel(name, { exact: true })).toBeFocused()
  88  |     await expect(page.getByLabel(name, { exact: true })).toHaveAttribute('aria-invalid', 'true')
  89  |     expect((await read()).revision.id).toBe(adverse.revision.id)
  90  |   }
  91  |   const after = await (await request.get('/__ui-fixture/stats', { headers })).json()
  92  |   expect(after.counts).toEqual(before.counts)
  93  |   await page.getByLabel('품질 비율', { exact: true }).fill('')
  94  |   await click(page, '상품 조건 개정 저장')
  95  |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 4')
  96  |   await click(page, '서버 상품 조건 미리보기')
  97  |   await expect(preview).toContainText('QUALITY_UNKNOWN')
  98  |   expect((await read()).revision.fields.qualityRate).toBeNull()
  99  |   await page.getByLabel('품질 비율', { exact: true }).fill('0.5')
  100 |   await page.getByLabel('예상 수요', { exact: true }).fill('')
  101 |   await click(page, '상품 조건 개정 저장')
  102 |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 5')
  103 |   await click(page, '서버 상품 조건 미리보기')
  104 |   await expect(preview).toContainText('DEMAND_OR_PRICE_UNKNOWN')
  105 |   expect((await read()).revision.fields.demand).toBeNull()
  106 |   expect((await read(original.revision.id)).revision).toEqual(original.revision)
  107 |   await page.setViewportSize({ width: 390, height: 844 })
  108 |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  109 |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/product-conditions`
  110 |   await mkdir(out, { recursive: true })
  111 |   await page.screenshot({ path: `${out}/unknown-390.png`, fullPage: true })
  112 |   await writeFile(
  113 |     `${out}/proof.json`,
  114 |     JSON.stringify(
  115 |       {
  116 |         scope: 'synthetic actor / actual Next page,TCP production factory,UoW,PGlite',
```