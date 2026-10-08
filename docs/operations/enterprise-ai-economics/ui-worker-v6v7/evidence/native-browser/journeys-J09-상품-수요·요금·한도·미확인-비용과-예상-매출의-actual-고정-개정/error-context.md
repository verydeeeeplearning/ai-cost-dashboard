# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: journeys.spec.ts >> J09 상품 수요·요금·한도·미확인 비용과 예상 매출의 actual 고정 개정
- Location: test\e2e\enterprise-ui-v6v7\journeys.spec.ts:335:5

# Error details

```
Error: J09: product-support-incremental-quality-controls

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [active] [ref=f1e1]:
  - generic [ref=f1e2]:
    - link "본문으로 이동" [ref=f1e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f1e4]:
      - generic [ref=f1e5]: AI 비용 의사결정 대시보드
      - generic [ref=f1e6]:
        - link "전사 현황" [ref=f1e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview
        - link "업무·안건" [ref=f1e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service
        - link "대안·비용" [ref=f1e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison
        - link "자원·계약" [ref=f1e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources
        - link "투자·승인" [ref=f1e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio
        - link "실적·근거" [ref=f1e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals
      - button "메뉴 접기" [expanded] [ref=f1e39] [cursor=pointer]
    - generic [ref=f1e43]:
      - banner [ref=f1e44]:
        - generic [ref=f1e45]:
          - generic [ref=f1e46]:
            - heading "상품 조건" [level=1] [ref=f1e47]
            - generic [ref=f1e48]: 합성 시연 데이터
          - paragraph [ref=f1e49]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=f1e50]:
          - generic [ref=f1e51]:
            - text: 금액 기준
            - combobox "금액 기준" [ref=f1e52]:
              - option "현금 기준" [selected]
          - generic [ref=f1e53]:
            - text: 표시 통화
            - combobox "표시 통화" [ref=f1e54]:
              - option "KRW" [selected]
        - generic [ref=f1e55]: 편집 중
        - button "검토안 고정" [disabled] [ref=f1e58]
        - generic [ref=f1e59]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f1e60]:
        - generic [ref=f1e61]:
          - generic [ref=f1e65]:
            - strong [ref=f1e66]: 전용 로컬 서버 저장
            - paragraph [ref=f1e67]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f1e68]:
            - link "업무·검토 요약" [ref=f1e69] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=f1e70] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=f1e71] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=f1e72] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=f1e73] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=f1e74] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=f1e75] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=f1e76] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=f1e77] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=f1e78] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=f1e79] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - region "서버 상품 조건" [ref=f1e80]:
            - heading "서버 상품 조건" [level=2] [ref=f1e81]
            - generic [ref=f1e85]:
              - strong [ref=f1e86]: 사용자 가격 가정 · 합성 수요
              - paragraph [ref=f1e87]: 청구 단위·포함량·초과 차단과 원가 확인 범위를 기록합니다. 합성 미리보기는 실제 매출이 아닙니다.
            - generic [ref=f1e88]:
              - text: 완료당 가격 가정
              - textbox "완료당 가격 가정" [ref=f1e89]: "1100"
            - generic [ref=f1e90]:
              - text: 예상 수요
              - textbox "예상 수요" [ref=f1e91]: "20000"
            - generic [ref=f1e92]:
              - text: 상품 처리 한도
              - textbox "상품 처리 한도" [ref=f1e93]: "18000"
            - generic [ref=f1e94]:
              - text: 상품 원가 가정
              - textbox "상품 원가 가정" [ref=f1e95]: "20000000"
            - generic [ref=f1e96]:
              - checkbox "합성 범위의 완전 원가 가정 확인" [checked] [ref=f1e97]
              - text: 합성 범위의 완전 원가 가정 확인
            - button "상품 조건 개정 저장" [ref=f1e98] [cursor=pointer]
            - button "서버 상품 조건 미리보기" [ref=f1e99] [cursor=pointer]
            - paragraph [ref=f1e100]: 상품 고정 개정 841a120e-0e4e-44ec-986f-70c5a4246eae · 세대 2 · 합성 의존
            - generic [ref=f1e101]:
              - paragraph [ref=f1e102]: 상품 고정 조건 841a120e-0e4e-44ec-986f-70c5a4246eae · 실제 매출 아님
              - paragraph [ref=f1e103]: 제공 18000 effective_completion · 예상 매출 18700000 KRW
              - paragraph [ref=f1e104]: 범위 차익 -1300000 · 단위 원가 1111.111111111111 · 지원 비용 unknown
            - button "현재 권한으로 상품 다시 조회" [ref=f1e105] [cursor=pointer]
  - button "Open Next.js Dev Tools" [ref=f1e111] [cursor=pointer]
  - alert [ref=f1e115]
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { randomUUID } from 'node:crypto'
  4   | import type { OperatingServerView } from '@/infrastructure/api-client/enterprise-operations-api-client'
  5   | const headers = { Authorization: 'Bearer synthetic-session' }
  6   | const org = '00000000-0000-4000-8000-000000000201'
  7   | const base = `/api/organizations/${org}/enterprise`
  8   | const root = '/enterprise/synthetic-server/screens'
  9   | const output = 'output/enterprise-ui-v6v7/final/evidence'
  10  | async function control(request: APIRequestContext, data: unknown) {
  11  |   const r = await request.post('/__ui-fixture/control', { headers, data })
  12  |   expect(r.status()).toBe(200)
  13  | }
  14  | async function stats(request: APIRequestContext) {
  15  |   const r = await request.get('/__ui-fixture/stats', { headers })
  16  |   expect(r.status()).toBe(200)
  17  |   return r.json()
  18  | }
  19  | async function click(page: Page, name: string) {
  20  |   const b = page.getByRole('button', { name, exact: true })
  21  |   await expect(b).toBeEnabled()
  22  |   await b.click()
  23  | }
  24  | async function ready(page: Page, screen: string, query = '') {
  25  |   await page.goto(`${root}/${screen}${query}`)
  26  |   await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  27  |   await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
  28  |     0,
  29  |   )
  30  | }
  31  | async function evidence(
  32  |   page: Page,
  33  |   request: APIRequestContext,
  34  |   name: string,
  35  |   details: unknown = null,
  36  | ) {
  37  |   await mkdir(output, { recursive: true })
  38  |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  39  |   await writeFile(
  40  |     `${output}/${name}.json`,
  41  |     JSON.stringify(
  42  |       {
  43  |         baseline: '999283eca01c348a1128c31aa399008a3f7a1b0b',
  44  |         mode: 'synthetic',
  45  |         url: page.url(),
  46  |         body: await page.locator('body').innerText(),
  47  |         controls: await page.locator('input,select,button').evaluateAll((els) =>
  48  |           els.map((el) => ({
  49  |             tag: el.tagName,
  50  |             label: el.getAttribute('aria-label'),
  51  |             text: el.textContent,
  52  |             value:
  53  |               el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : null,
  54  |           })),
  55  |         ),
  56  |         stats: await stats(request),
  57  |         details,
  58  |       },
  59  |       null,
  60  |       2,
  61  |     ),
  62  |   )
  63  | }
  64  | async function fact(page: Page, id: string, name: string, pass: boolean, details: unknown) {
  65  |   await mkdir(output, { recursive: true })
  66  |   await writeFile(
  67  |     `${output}/${name}-assertion.json`,
  68  |     JSON.stringify({ id, pass, details, url: page.url() }, null, 2),
  69  |   )
> 70  |   expect.soft(pass, `${id}: ${name}`).toBe(true)
      |                                       ^ Error: J09: product-support-incremental-quality-controls
  71  | }
  72  | test.afterEach(async ({ request }) => {
  73  |   await control(request, {
  74  |     role: 'admin',
  75  |     memberStatus: 'active',
  76  |     permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
  77  |     failure: false,
  78  |   })
  79  | })
  80  | 
  81  | test('J02 정확 공수 260/3→−80시간과 J13 수요·J14 계획 저장의 actual HTTP 참조', async ({
  82  |   page,
  83  |   request,
  84  | }) => {
  85  |   await ready(page, 'operations')
  86  |   await click(page, '운영 공수 개정 저장')
  87  |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  88  |   const recordId = new URL(page.url()).searchParams.get('model')!
  89  |   const read = async (revisionId?: string): Promise<OperatingServerView> => {
  90  |     const r = await request.get(
  91  |       `${base}/operating-models/${recordId}?dataMode=demo${revisionId ? `&revisionId=${revisionId}` : ''}`,
  92  |       { headers },
  93  |     )
  94  |     expect(r.status()).toBe(200)
  95  |     return r.json()
  96  |   }
  97  |   const q70 = await read()
  98  |   await evidence(page, request, 'J02-q70', { q70, oracleHours: '260/3' })
  99  |   await page.getByLabel('수용 비율').fill('0.6')
  100 |   await click(page, '운영 공수 개정 저장')
  101 |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 -4800분')
  102 |   const q60 = await read()
  103 |   expect(q60.revision.parentRevisionId).toBe(q70.revision.id)
  104 |   expect((await read(q70.revision.id)).revision).toEqual(q70.revision)
  105 |   await evidence(page, request, 'J02-q60', {
  106 |     q60,
  107 |     oracleHours: '-80',
  108 |     oldRead: await read(q70.revision.id),
  109 |   })
  110 |   await page.getByLabel('수용 비율').fill('0.7')
  111 |   await click(page, '운영 공수 개정 저장')
  112 |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  113 |   await click(page, '고정 운영 개정 민감도 미리보기')
  114 |   await expect(page.getByRole('table', { name: '서버 운영 민감도' })).toBeVisible()
  115 |   await page.getByLabel('수요 한도').fill('18000')
  116 |   await click(page, '수요 정책 개정 저장')
  117 |   await expect(page.getByTestId('demand-revision')).toContainText('대기 2000')
  118 |   const demandId = new URL(page.url()).searchParams.get('demand')!,
  119 |     r = await request.get(`${base}/demand-policies/${demandId}?dataMode=demo`, { headers })
  120 |   expect(r.status()).toBe(200)
  121 |   await evidence(page, request, 'EE-UX13-demand', { demand: await r.json() })
  122 |   await click(page, '재투입 계획 저장')
  123 |   await click(page, '재투입 계획 사건 저장')
  124 |   await expect(page.getByRole('table', { name: '서버 재투입 사건' })).toContainText('planned')
  125 |   const planId = new URL(page.url()).searchParams.get('redeployment')!,
  126 |     plan = await request.get(`${base}/redeployment-plans/${planId}?dataMode=demo`, { headers })
  127 |   expect(plan.status()).toBe(200)
  128 |   await evidence(page, request, 'EE-UX14-plan', { plan: await plan.json() })
  129 |   await page.getByLabel('재투입 계획 분').fill('5201')
  130 |   await click(page, '재투입 계획 사건 저장')
  131 |   await expect(page.locator('p[role=alert]')).toBeVisible()
  132 |   await expect(page.getByLabel('재투입 계획 분')).toHaveValue('5201')
  133 |   await evidence(page, request, 'EE-UX14-overallocation')
  134 |   // 현재 UI는 overflowDisposition=queued, stage=planned만 편집한다. 나머지 원래 oracle은 미통과다.
  135 |   await fact(
  136 |     page,
  137 |     'EE-UX-13',
  138 |     'demand-rejection-fallback-controls',
  139 |     (await page.getByLabel('초과 처리 방식').count()) > 0,
  140 |     { queuedObserved: true, editableOverflow: false },
  141 |   )
  142 |   await fact(
  143 |     page,
  144 |     'EE-UX-14',
  145 |     'redeployment-role-stage-controls',
  146 |     (await page.getByLabel('재투입 단계').count()) > 0 &&
  147 |       (await page.getByLabel('대상 업무').count()) > 0,
  148 |     { plannedObserved: true, allocationRejected: true },
  149 |   )
  150 | })
  151 | 
  152 | test('J01/J03/J04/J05/J06 원래 여정에 필요한 실제 조작 포트의 재현', async ({ page, request }) => {
  153 |   await ready(page, 'comparison')
  154 |   await click(page, '서버 대안 평가 미리보기')
  155 |   await expect(
  156 |     page.getByRole('button', { name: '서버 대안 평가 고정 저장', exact: true }),
  157 |   ).toBeEnabled()
  158 |   await evidence(page, request, 'J01-preview')
  159 |   await fact(
  160 |     page,
  161 |     'EE-UX-06',
  162 |     'amount-source-drawer',
  163 |     (await page.getByRole('button', { name: /금액 근거|원천 비용 상세/ }).count()) > 0,
  164 |     { tableDetails: await page.getByRole('table').allTextContents() },
  165 |   )
  166 |   await fact(
  167 |     page,
  168 |     'EE-UX-01',
  169 |     'organization-period-context',
  170 |     await page
```