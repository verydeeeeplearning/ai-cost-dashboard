# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\billing-measurement-regression.spec.ts >> J07 기존 공수·품질 actual Next 저장·정정·재방문과 합성 계획
- Location: test\e2e\enterprise-ui-v6v7\billing-measurement-regression.spec.ts:33:5

# Error details

```
Error: expect(locator).toBeEnabled() failed

Locator: getByRole('button', { name: '실적·경제성', exact: true })
Expected: enabled
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeEnabled" getByRole('button', { name: '실적·경제성', exact: true }) with timeout 5000ms
  - waiting for getByRole('button', { name: '실적·경제성', exact: true })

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
  - heading "실적 정정" [level=1]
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
  1  | import { expect, type Page } from '@playwright/test'
  2  | export async function click(page: Page, name: string) {
  3  |   const button = page.getByRole('button', { name, exact: true })
> 4  |   await expect(button).toBeEnabled()
     |                        ^ Error: expect(locator).toBeEnabled() failed
  5  |   await button.click()
  6  | }
  7  | async function categoryScope(page: Page, included: string[]) {
  8  |   const summary = page.getByText('비용 포함 분류와 기간 편집', { exact: true })
  9  |   if (!(await summary.evaluate((element) => element.parentElement?.hasAttribute('open'))))
  10 |     await summary.click()
  11 |   const names = [
  12 |     '월간 API',
  13 |     'AI 좌석',
  14 |     '컴퓨팅',
  15 |     '시설·전력',
  16 |     '데이터·검색',
  17 |     '플랫폼',
  18 |     '인력',
  19 |     '보안·통제',
  20 |     '모델 개발',
  21 |     '교육비',
  22 |     '유지·지원',
  23 |   ]
  24 |   for (const name of names) {
  25 |     await page
  26 |       .getByLabel(`포함 분류 · ${name}`)
  27 |       .selectOption(included.includes(name) ? 'included' : 'not_applicable')
  28 |     if (!included.includes(name))
  29 |       await page
  30 |         .getByLabel(`경계 사유 · ${name}`, { exact: true })
  31 |         .fill('이 합성 검토 범위에서 적용 불가를 명시적으로 확인')
  32 |   }
  33 | }
  34 | export async function laborUnknown(page: Page) {
  35 |   await page.getByLabel('추가 비용 분류').selectOption('personnel')
  36 |   await click(page, '비용 행 추가')
  37 |   await page.getByLabel('추가 비용 분류').selectOption('change_management')
  38 |   await click(page, '비용 행 추가')
  39 |   await click(page, '이 비용 행 삭제 · 월간 API')
  40 |   await page.getByLabel('수량·단가 입력 · 인력', { exact: true }).check()
  41 |   await page.getByLabel('단가 · 인력', { exact: true }).fill('9000000')
  42 |   await page.getByLabel('수량 · 인력', { exact: true }).fill('6')
  43 |   await categoryScope(page, ['인력', '교육비'])
  44 |   await page.getByLabel('비용 경계 종료 시각').fill('2027-04-01T00:00:00.000Z')
  45 |   await page.getByLabel('서비스 종료 · 인력').fill('2027-04-01T00:00:00.000Z')
  46 |   await click(page, '비용 가정 원장 개정 저장')
  47 |   await expect(page.getByTestId('editable-ledger-revision')).toBeVisible()
  48 |   await click(page, '서버 TC 미리보기')
  49 |   await expect(page.getByTestId('tc-preview-total')).toContainText('확인 부분 54,000,000 KRW')
  50 |   await expect(page.getByTestId('tc-preview-total')).toContainText('미산정')
  51 |   await expect(page.getByText(/포함 범위 부분 · 누락 1개/)).toBeVisible()
  52 |   await expect(page.getByLabel('교육비 가정', { exact: true })).toHaveValue('')
  53 | }
  54 | export async function decimalGoodput(page: Page) {
  55 |   await click(page, '비용 초안 초기화')
  56 |   await click(page, '초안 초기화 확인')
  57 |   await categoryScope(page, ['월간 API'])
  58 |   await page.getByLabel('월간 API 비용 가정').fill('1')
  59 |   await click(page, '비용 가정 원장 개정 저장')
  60 |   await page.getByLabel('예상 유효 결과').fill('0.001')
  61 |   await click(page, '서버 TC 미리보기')
  62 |   await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('1,000 KRW')
  63 |   await page.getByLabel('예상 유효 결과').fill('1000')
  64 |   await click(page, '서버 TC 미리보기')
  65 |   await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('0.001 KRW')
  66 | }
  67 | 
```