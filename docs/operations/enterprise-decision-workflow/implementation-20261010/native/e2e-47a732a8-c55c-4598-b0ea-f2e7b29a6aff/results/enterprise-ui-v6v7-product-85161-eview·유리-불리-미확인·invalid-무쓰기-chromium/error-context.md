# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\product-conditions.spec.ts >> J09 상품 전체 조건: 지원·증분·품질·요금 실제 저장/복원·고정 preview·유리/불리/미확인·invalid 무쓰기
- Location: test\e2e\enterprise-ui-v6v7\product-conditions.spec.ts:10:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('region', { name: '서버 상품 조건' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('region', { name: '서버 상품 조건' }) with timeout 5000ms
  - waiting for getByRole('region', { name: '서버 상품 조건' })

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
> 15  |   await expect(page.getByRole('region', { name: '서버 상품 조건' })).toBeVisible()
      |                                                                ^ Error: expect(locator).toBeVisible() failed
  16  |   await expect(page.getByLabel('지원 비용', { exact: true })).toBeEnabled()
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
```