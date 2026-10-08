# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: public-api-candidates.spec.ts >> J01 문의2만·두 공개 가격 후보의 부분비용/공수 누락·서버 고정·정정·현재권리와 모바일
- Location: test\e2e\enterprise-ui-v6v7\public-api-candidates.spec.ts:22:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('region', { name: 'perceptron/perceptron-mk1.5', exact: true }).getByTestId('public-ledger-perceptron/perceptron-mk1.5')
Expected: visible
Timeout: 30000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('region', { name: 'perceptron/perceptron-mk1.5', exact: true }).getByTestId('public-ledger-perceptron/perceptron-mk1.5') with timeout 30000ms
  - waiting for getByRole('region', { name: 'perceptron/perceptron-mk1.5', exact: true }).getByTestId('public-ledger-perceptron/perceptron-mk1.5')

```

```yaml
- link "본문으로 이동":
  - /url: "#main-content"
- navigation "전사 의사결정 메뉴":
  - text: AI 비용 의사결정 대시보드
  - link "전사 현황":
    - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
  - link "업무·안건":
    - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
  - link "대안·비용":
    - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
  - link "자원·계약":
    - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
  - link "투자·승인":
    - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
  - link "실적·근거":
    - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
  - button "메뉴 접기" [expanded]
- banner:
  - heading "업무 정의·요구 조건" [level=1]
  - text: 합성 시연 데이터
  - paragraph: 합성 자료 · 로컬 서버 고정 개정
  - term: 조직
  - definition: 00000000-0000-4000-8000-000000000201
  - term: 업무
  - definition: 월간 합성 문의 업무 · 0dd371f9-eff2-4d49-969b-2e08eb632b80
  - term: 기간
  - definition: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
  - term: 기준 대안
  - definition: 4374ced0-c120-8fb3-86fa-925f89ab6c71
  - text: 금액 기준
  - combobox "금액 기준" [disabled]:
    - option "현금 기준"
    - option "기간 비용 기준" [selected]
  - text: 비용 화면에서 경계 개정 후 전환 표시 통화
  - combobox "표시 통화" [disabled]:
    - option "KRW" [selected]
  - text: 편집 중
  - button "검토안 고정" [disabled]
  - text: 화면별 서버 저장 버튼을 이용합니다.
- main:
  - strong: 전용 로컬 서버 저장
  - paragraph: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
  - navigation "서버 11개 화면":
    - link "업무·검토 요약":
      - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "대안 비교":
      - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "업무 정의·요구 조건":
      - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "비용·경제성":
      - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "운영 공수·수요·재투입":
      - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "공유 자원":
      - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "계약 조건":
      - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "투자 조합":
      - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "고정 검토·선택":
      - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "실적 정정":
      - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
    - link "상품 조건":
      - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=49a9b43b-b226-4911-a782-7ac022797a56&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4374ced0-c120-8fb3-86fa-925f89ab6c71
  - region "문의 초안 · 고정 공개 API 두 후보":
    - heading "문의 초안 · 고정 공개 API 두 후보" [level=2]
    - strong: 실제 고정 공개 가격 · 합성 사용량
    - paragraph: OpenRouter 경유 원문 가격입니다. 합성 발행·권리 설정·수집 시계이며 실제 이용권과 최초 수집 시각은 미확인입니다. 공수·재시도·지역·적용일·품질이 없으면 전체 TCA는 미확인으로 유지합니다.
    - text: 문의 초안 건수
    - textbox "문의 초안 건수": "20000"
    - text: 건당 입력 토큰
    - textbox "건당 입력 토큰": "2000"
    - text: 건당 출력 토큰
    - textbox "건당 출력 토큰": "500"
    - paragraph: "공수: 미입수 · 재시도 사용량: 미입수 · 성공 성과: 미입수. 같은 기간·USD·공수/재시도 누락 조건으로 직접비 부분금액을 비교합니다. 토큰 수량이 다른 저장 개정은 같은 수량으로 정정 후 비교합니다."
    - button "현재 권한으로 공개 후보 다시 조회"
    - paragraph: 고정 발행 j01-fixed-public-api-test · hash 8dce17ced6cb3804467fdf8c875e84e17e61d7ca22cc4df96c2a2ac21925525a
    - region "fireworks/ember-1":
      - heading "fireworks/ember-1" [level=3]
      - paragraph: OpenRouter / openrouter · 지역 미확인 · 통화 USD · 적용일 미확인 ~ 미확인 · 상태 unknown
      - paragraph: "시장 {\"vendorChannel\":\"aggregator\"} · 조건 {} · 지역 exact·품질 적합성 미확인"
      - paragraph: 백만 토큰 입력 3 / 출력 15 USD · cache/request 가격 미입수
      - group: input_token 가격 개정·원문
      - group: output_token 가격 개정·원문
      - button "공개 후보 수량 저장 · fireworks/ember-1"
    - region "perceptron/perceptron-mk1.5":
      - heading "perceptron/perceptron-mk1.5" [level=3]
      - paragraph: OpenRouter / openrouter · 지역 미확인 · 통화 USD · 적용일 미확인 ~ 미확인 · 상태 unknown
      - paragraph: "시장 {\"vendorChannel\":\"aggregator\"} · 조건 {} · 지역 exact·품질 적합성 미확인"
      - paragraph: 백만 토큰 입력 0.15 / 출력 1.5 USD · cache/request 가격 미입수
      - group: input_token 가격 개정·원문
      - group: output_token 가격 개정·원문
      - button "공개 후보 수량 저장 · perceptron/perceptron-mk1.5"
  - region "서버 업무 정의·요구 조건":
    - heading "서버 업무 정의·요구 조건" [level=2]
    - strong: 합성 업무 · 실제 고정 개정
    - paragraph: 정의 정정과 업무 활성화를 별도로 저장합니다. 과거 업무와 실적의 고정 참조를 유지합니다.
    - text: 업무 이름
    - textbox "업무 이름": 월간 합성 문의 업무
    - text: 완료 규칙
    - textbox "완료 규칙": 완료 상태의 고유 문의
    - button "업무 개정 저장"
    - button "완료 정의 고정 저장"
    - button "요구 조건 고정 저장" [disabled]
    - button "고정 조건으로 업무 활성화" [disabled]
    - button "현재 권한으로 업무 다시 조회"
    - paragraph: 업무 0dd371f9-eff2-4d49-969b-2e08eb632b80 · 개정 49a9b43b-b226-4911-a782-7ac022797a56 · 세대 1 · 상태 proposed · 채택 정의 없음
  - region "서버 작업량 등록·명시적 분할":
    - heading "서버 작업량 등록·명시적 분할" [level=2]
    - strong: 고정 계산 원천 · 선언한 합성 수량
    - paragraph: 기존 프로젝트·시나리오의 고정 inputHash와 개정을 확인합니다. 등록 수량은 실제 관측이 아닌 가정입니다.
    - paragraph: 원천 프로젝트 ea9cf209-5a21-421d-98b6-3acdb945e76a · 시나리오 개정 3e57d80e-3f94-409c-bd59-c31087fd8316 · 원천 지문 aaa337b4f8d8d0d1dbb08fcf17a76ef2d1485d2727e2874cfb901eafdf5ef444
    - button "합성 작업량 고정 등록"
    - text: 업무 배분 비율
    - textbox "업무 배분 비율": "0.75"
    - text: 분할 근거
    - textbox "분할 근거": 합성 문의 수량의 명시적 분할 가정
    - button "분할 정책 개정 저장" [disabled]
    - button "고정 정책으로 업무 매핑 저장" [disabled]
    - button "현재 권한으로 매핑 다시 조회"
- alert
```

# Test source

```ts
  1   | import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
  5   | import type { PublishedPriceObservationData } from '@/application/reference-data/price-observations'
  6   | import type { TcaEvaluationView } from '@/application/tca/evaluations'
  7   | const names = ['perceptron/perceptron-mk1.5', 'fireworks/ember-1'] as const
  8   | const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' }
  9   | const output = resolve(
  10  |   process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/j01-followup/browser-r1',
  11  |   'public-api-candidates',
  12  | )
  13  | const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
  14  | const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
  15  | async function stats(request: APIRequestContext) {
  16  |   return (await request.get('/__ui-fixture/stats', { headers })).json()
  17  | }
  18  | async function control(request: APIRequestContext, permissions: object) {
  19  |   const r = await request.post('/__ui-fixture/j01-control', { headers, data: { permissions } })
  20  |   expect(r.status()).toBe(200)
  21  | }
  22  | test('J01 문의2만·두 공개 가격 후보의 부분비용/공수 누락·서버 고정·정정·현재권리와 모바일', async ({
  23  |   page,
  24  |   request,
  25  | }) => {
  26  |   test.setTimeout(300000)
  27  |   await mkdir(output, { recursive: true })
  28  |   const b = (await (
  29  |     await request.get('/__ui-fixture/bootstrap')
  30  |   ).json()) as ServerWorkspaceBootstrap
  31  |   expect(b.publicApi).toBeTruthy()
  32  |   const publicPath = `/api/catalog/releases/${b.publicApi!.releaseId}/prices`
  33  |   const publicResponse = await request.get(publicPath, { headers })
  34  |   expect(publicResponse.status()).toBe(200)
  35  |   expect(publicResponse.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
  36  |   const fixed = (await publicResponse.json()) as PublishedPriceObservationData
  37  |   expect(fixed.observations).toHaveLength(4)
  38  |   expect(new Set(fixed.observations.map((o) => o.price.modelId))).toEqual(new Set(names))
  39  |   expect(
  40  |     fixed.observations.every(
  41  |       (o) => o.price.region === null && o.price.effectiveDateStatus === 'unknown',
  42  |     ),
  43  |   ).toBe(true)
  44  |   const network: { method: string; url: string; body: unknown }[] = [],
  45  |     errors: string[] = []
  46  |   page.on('pageerror', (e) => errors.push(e.message))
  47  |   page.on('request', (r) => {
  48  |     if (r.url().includes('/enterprise/tca-') && r.method() === 'POST')
  49  |       network.push({ method: r.method(), url: r.url(), body: r.postDataJSON() })
  50  |   })
  51  |   await page.goto('/enterprise/synthetic-server/screens/service')
  52  |   await expect(panel(page, names[0])).toBeVisible()
  53  |   await expect(page.getByLabel('문의 초안 건수')).toHaveValue('20000')
  54  |   await expect(panel(page, names[0])).toContainText('백만 토큰 입력 0.15 / 출력 1.5 USD')
  55  |   await expect(panel(page, names[1])).toContainText('백만 토큰 입력 3 / 출력 15 USD')
  56  |   const beforeCancel = await stats(request)
  57  |   await button(page, `공개 후보 수량 저장 · ${names[0]}`).click()
  58  |   await button(page, '공개 후보 저장 취소').click()
  59  |   expect((await stats(request)).counts).toEqual(beforeCancel.counts)
  60  |   const writeStart = network.length
  61  |   const save = async (name: string) => {
  62  |     await button(page, `공개 후보 수량 저장 · ${name}`).click()
  63  |     await button(page, '공개 후보 새 개정 저장').evaluate((el: HTMLButtonElement) => {
  64  |       el.click()
  65  |       el.click()
  66  |       el.click()
  67  |     })
> 68  |     await expect(panel(page, name).getByTestId(`public-ledger-${name}`)).toBeVisible()
      |                                                                          ^ Error: expect(locator).toBeVisible() failed
  69  |   }
  70  |   await save(names[0])
  71  |   await save(names[1])
  72  |   expect(network.slice(writeStart).filter((x) => /tca-ledgers$/.test(x.url))).toHaveLength(2)
  73  |   const root = `/api/organizations/${b.scenario.tca.organizationId}/enterprise`
  74  |   const original: TcaEvaluationView[] = []
  75  |   for (const [index, name] of names.entries()) {
  76  |     await button(page, `공개 후보 TC 미리보기 · ${name}`).click()
  77  |     await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText('미확인')
  78  |     await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
  79  |       'human-review',
  80  |     )
  81  |     await expect(panel(page, name).getByTestId(`public-preview-${name}`)).toContainText(
  82  |       'retry-usage',
  83  |     )
  84  |     const count = (await stats(request)).counts.tca
  85  |     await button(page, `공개 후보 TC 고정 · ${name}`).evaluate((el: HTMLButtonElement) => {
  86  |       el.click()
  87  |       el.click()
  88  |     })
  89  |     await expect(panel(page, name).getByTestId(`public-fixed-${name}`)).toContainText(
  90  |       `직접비 부분금액 ${index === 0 ? '21' : '270'} USD`,
  91  |     )
  92  |     expect((await stats(request)).counts.tca).toBe(count + 1)
  93  |     const inputPriceId = fixed.observations.find(
  94  |       (o) => o.price.modelId === name && o.price.dimension === 'input_token',
  95  |     )!.price.id
  96  |     const runId = await page.evaluate(
  97  |       (id) => sessionStorage.getItem(`enterprise-server-ref:publicApiRun-${id}`),
  98  |       inputPriceId,
  99  |     )
  100 |     const run = await request.get(`${root}/tca-evaluations/${runId}?dataMode=demo`, { headers })
  101 |     expect(run.status()).toBe(200)
  102 |     const view = (await run.json()) as TcaEvaluationView
  103 |     expect(view.document?.result.claimEligibility).toEqual({
  104 |       boundaryTotal: false,
  105 |       realizedSavings: false,
  106 |     })
  107 |     original.push(view)
  108 |   }
  109 |   await page.screenshot({ path: resolve(output, 'same-20000-desktop.png'), fullPage: true })
  110 |   const countBeforeVisit = (await stats(request)).counts
  111 |   await page
  112 |     .getByRole('navigation', { name: '서버 11개 화면' })
  113 |     .getByRole('link', { name: '비용·경제성', exact: true })
  114 |     .click()
  115 |   await page.waitForURL('**/screens/economics**')
  116 |   await expect(panel(page, names[1]).getByTestId(`public-fixed-${names[1]}`)).toContainText(
  117 |     '직접비 부분금액 270 USD',
  118 |   )
  119 |   await page.reload()
  120 |   await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
  121 |     '직접비 부분금액 21 USD',
  122 |   )
  123 |   expect((await stats(request)).counts).toEqual(countBeforeVisit)
  124 |   await page.getByLabel('문의 초안 건수').fill('10000')
  125 |   await button(page, `공개 후보 수량 저장 · ${names[0]}`).click()
  126 |   await page.getByRole('dialog').press('Escape')
  127 |   expect((await stats(request)).counts).toEqual(countBeforeVisit)
  128 |   await save(names[0])
  129 |   await expect(panel(page, names[0])).toContainText('20000000 input_token / 5000000 output_token')
  130 |   await button(page, `공개 후보 TC 미리보기 · ${names[0]}`).click()
  131 |   await expect(panel(page, names[0]).getByTestId(`public-preview-${names[0]}`)).toBeVisible()
  132 |   await button(page, `공개 후보 TC 고정 · ${names[0]}`).click()
  133 |   await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
  134 |     '직접비 부분금액 10.5 USD',
  135 |   )
  136 |   for (const v of original)
  137 |     expect(
  138 |       await (
  139 |         await request.get(`${root}/tca-evaluations/${v.runId}?dataMode=demo`, { headers })
  140 |       ).json(),
  141 |     ).toEqual(v)
  142 |   await control(request, { process: 'denied' })
  143 |   const deniedBefore = (await stats(request)).counts
  144 |   await button(page, `공개 후보 TC 미리보기 · ${names[0]}`).click()
  145 |   await expect(page.getByRole('alert').filter({ hasText: 'HTTP 403' })).toBeVisible()
  146 |   expect((await stats(request)).counts).toEqual(deniedBefore)
  147 |   await button(page, '현재 권한으로 공개 후보 다시 조회').click()
  148 |   await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
  149 |     '직접비 부분금액 10.5 USD',
  150 |   )
  151 |   expect(await (await request.get(publicPath, { headers })).json()).toEqual(fixed)
  152 |   await control(request, { read: 'denied' })
  153 |   await button(page, '현재 권한으로 공개 후보 다시 조회').click()
  154 |   await expect(page.getByRole('alert').filter({ hasText: 'HTTP 403' })).toBeVisible()
  155 |   await expect(page.getByTestId(`public-fixed-${names[0]}`)).toHaveCount(0)
  156 |   const masked = await request.get(`${root}/tca-evaluations/${original[0]!.runId}?dataMode=demo`, {
  157 |     headers,
  158 |   })
  159 |   expect(await masked.json()).toMatchObject({
  160 |     access: 'restricted',
  161 |     document: null,
  162 |     sourceWarnings: [],
  163 |   })
  164 |   await control(request, { read: 'allowed', process: 'allowed' })
  165 |   await button(page, '현재 권한으로 공개 후보 다시 조회').click()
  166 |   await expect(panel(page, names[0]).getByTestId(`public-fixed-${names[0]}`)).toContainText(
  167 |     '직접비 부분금액 10.5 USD',
  168 |   )
```