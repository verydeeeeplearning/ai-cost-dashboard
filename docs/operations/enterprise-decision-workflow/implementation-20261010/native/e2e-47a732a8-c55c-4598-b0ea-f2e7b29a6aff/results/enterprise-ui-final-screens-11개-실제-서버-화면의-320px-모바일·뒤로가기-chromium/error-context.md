# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-final\screens.spec.ts >> 11개 실제 서버 화면의 320px 모바일·뒤로가기
- Location: test\e2e\enterprise-ui-final\screens.spec.ts:237:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e3]:
    - link "본문으로 이동" [ref=e4] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=e7]:
      - button "전사 메뉴" [ref=e8]
      - generic [ref=e11]: 업무·검토 요약
    - generic [ref=e12]:
      - banner [ref=e13]:
        - generic [ref=e14]:
          - generic [ref=e15]:
            - heading "업무·검토 요약" [level=1] [ref=e16]
            - generic [ref=e17]: 합성 시연 데이터
          - paragraph [ref=e18]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=e19]:
          - generic [ref=e20]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=e21]:
              - option "기준 미확인" [selected]
              - option "현금 기준"
              - option "기간 비용 기준"
            - generic [ref=e22]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=e23]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=e24]:
              - option "통화 미확인" [selected]
        - button "검토안 고정" [disabled] [ref=e25]
        - generic [ref=e26]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=e27]:
        - generic [ref=e28]:
          - generic [ref=e32]:
            - strong [ref=e33]: 전용 로컬 서버 저장
            - generic [ref=e34]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=e35]:
            - link "업무·검토 요약" [ref=e36] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=e37] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=e38] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=e39] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=e40] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=e41] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=e42] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=e43] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=e44] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=e45] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=e46] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - alert [ref=e47]: 지정한 전용 localhost 합성 서버가 필요합니다.
  - alert [ref=e48]
```

# Test source

```ts
  1   | import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | const headers = { Authorization: 'Bearer synthetic-session' },
  4   |   root = '/enterprise/synthetic-server/screens/'
  5   | const names = {
  6   |   overview: '업무·검토 요약',
  7   |   comparison: '대안 비교',
  8   |   service: '업무 정의·요구 조건',
  9   |   economics: '비용·경제성',
  10  |   operations: '운영 공수·수요·재투입',
  11  |   resources: '공유 자원',
  12  |   contracts: '계약 조건',
  13  |   portfolio: '투자 조합',
  14  |   reviews: '고정 검토·선택',
  15  |   actuals: '실적 정정',
  16  |   product: '상품 조건',
  17  | }
  18  | async function evidence(page: Page, request: APIRequestContext, name: string) {
  19  |   await mkdir('output/enterprise-ui-final/evidence', { recursive: true })
  20  |   await page.screenshot({ path: `output/enterprise-ui-final/evidence/${name}.png`, fullPage: true })
  21  |   const r = await request.get('/__ui-fixture/stats', { headers })
> 22  |   expect(r.status()).toBe(200)
      |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  23  |   await writeFile(
  24  |     `output/enterprise-ui-final/evidence/${name}.json`,
  25  |     JSON.stringify(await r.json(), null, 2),
  26  |   )
  27  | }
  28  | async function open(page: Page, id: keyof typeof names) {
  29  |   await page.goto(root + id)
  30  |   await expect(page.getByRole('heading', { name: names[id], exact: true, level: 1 })).toBeVisible()
  31  |   await expect(page.getByRole('navigation', { name: '서버 11개 화면' })).toBeVisible()
  32  | }
  33  | const click = async (page: Page, name: string) => {
  34  |   const button = page.getByRole('button', { name, exact: true })
  35  |   await expect(button).toBeEnabled()
  36  |   await button.click()
  37  | }
  38  | const control = async (request: APIRequestContext, data: unknown) => {
  39  |   const r = await request.post('/__ui-fixture/control', { headers, data })
  40  |   expect(r.status()).toBe(200)
  41  | }
  42  | test('업무 정의·요구 조건·활성화·작업량 매핑의 실제 저장과 정정', async ({ page, request }) => {
  43  |   await open(page, 'overview')
  44  |   await expect(page.getByRole('table', { name: '실제 서버 업무 목록' })).toBeVisible()
  45  |   await evidence(page, request, 'S01-overview')
  46  |   await open(page, 'service')
  47  |   await expect(page.getByTestId('service-revision')).toBeVisible()
  48  |   const initialGeneration = Number(
  49  |     (await page.getByTestId('service-revision').innerText()).match(/세대 (\d+)/)![1],
  50  |   )
  51  |   await page.getByLabel('업무 이름', { exact: true }).fill('서버 브라우저 문의 업무')
  52  |   await click(page, '업무 개정 저장')
  53  |   await expect(page.getByTestId('service-revision')).toContainText(`세대 ${initialGeneration + 1}`)
  54  |   await click(page, '완료 정의 고정 저장')
  55  |   await expect(page.getByTestId('definition-revision')).toContainText('개정 1')
  56  |   await click(page, '요구 조건 고정 저장')
  57  |   const beforeActivation = await page.getByTestId('service-revision').innerText()
  58  |   await click(page, '고정 조건으로 업무 활성화')
  59  |   await click(page, '활성화 취소')
  60  |   await expect(page.getByRole('dialog')).toBeHidden()
  61  |   await expect(page.getByTestId('service-revision')).toHaveText(beforeActivation)
  62  |   await click(page, '고정 조건으로 업무 활성화')
  63  |   await click(page, '활성화 저장 확인')
  64  |   await expect(page.getByTestId('service-revision')).toContainText('상태 active')
  65  |   const adopted = await page.getByTestId('service-revision').innerText()
  66  |   await page.getByLabel('완료 규칙', { exact: true }).fill('완료 검수와 중복 제거를 확인한 문의')
  67  |   await click(page, '완료 정의 고정 저장')
  68  |   await expect(page.getByTestId('definition-revision')).toContainText('개정 2')
  69  |   await expect(page.getByTestId('service-revision')).toHaveText(adopted)
  70  |   await click(page, '합성 작업량 고정 등록')
  71  |   await click(page, '분할 정책 개정 저장')
  72  |   await expect(page.getByTestId('split-revision')).toContainText('미배분 5000')
  73  |   await click(page, '고정 정책으로 업무 매핑 저장')
  74  |   await expect(page.getByTestId('binding-revision')).toContainText('업무 배분 15000')
  75  |   await page.getByLabel('업무 배분 비율').fill('0.5')
  76  |   await click(page, '분할 정책 개정 저장')
  77  |   await expect(page.getByTestId('split-revision')).toContainText('세대 2')
  78  |   await click(page, '고정 정책으로 업무 매핑 저장')
  79  |   await expect(page.getByTestId('binding-revision')).toContainText('미배분 10000')
  80  |   await page.reload()
  81  |   await expect(page.getByTestId('binding-revision')).toContainText('세대 2')
  82  |   await expect(page.getByLabel('업무 배분 비율')).toHaveValue('0.5')
  83  |   await evidence(page, request, 'S03-service-mapping')
  84  | })
  85  | 
  86  | test('운영 공수·수요·재투입의 실제 저장과 정정', async ({ page, request }) => {
  87  |   await open(page, 'operations')
  88  |   await click(page, '운영 공수 개정 저장')
  89  |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  90  |   await page.getByLabel('수용 비율').fill('0.6')
  91  |   await click(page, '운영 공수 개정 저장')
  92  |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 -4800분')
  93  |   await page.getByLabel('수용 비율').fill('0.7')
  94  |   await click(page, '운영 공수 개정 저장')
  95  |   await expect(page.getByTestId('operating-revision')).toContainText('세대 3')
  96  |   await click(page, '고정 운영 개정 민감도 미리보기')
  97  |   await expect(page.getByRole('table', { name: '서버 운영 민감도' })).toBeVisible()
  98  |   await click(page, '수요 정책 개정 저장')
  99  |   await expect(page.getByTestId('demand-revision')).toContainText('대기 2000')
  100 |   await page.getByLabel('수요 한도').fill('19000')
  101 |   await click(page, '수요 정책 개정 저장')
  102 |   await expect(page.getByTestId('demand-revision')).toContainText('대기 1000')
  103 |   await click(page, '재투입 계획 저장')
  104 |   await click(page, '재투입 계획 사건 저장')
  105 |   await expect(page.getByRole('table', { name: '서버 재투입 사건' })).toContainText('planned')
  106 |   await page.reload()
  107 |   await expect(page.getByTestId('operating-revision')).toContainText('세대 3')
  108 |   await expect(page.getByLabel('수요 한도')).toHaveValue('19000')
  109 |   await evidence(page, request, 'S05-operations')
  110 | })
  111 | 
  112 | test('자원·대안·조합·TC·상품의 실제 고정 저장', async ({ page, request }) => {
  113 |   for (const [id, kind, label] of [['resources', '자원', '자원 이름']] as const) {
  114 |     await open(page, id)
  115 |     await page.getByLabel(label).fill(`브라우저 합성 ${kind}`)
  116 |     const button = page.getByRole('button', { name: `서버 ${kind} 개정 저장`, exact: true })
  117 |     await expect(button).toBeEnabled()
  118 |     await button.evaluate((node: HTMLElement) => {
  119 |       node.click()
  120 |       node.click()
  121 |     })
  122 |     await expect(page.getByTestId('investment-revision')).toContainText('세대 1')
```