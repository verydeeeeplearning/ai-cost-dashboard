# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: billing-scope.spec.ts >> J07 writer 비활성 actual Next422는 청구 저장을 만들지 않는다
- Location: test\e2e\enterprise-ui-v6v7\billing-scope.spec.ts:14:5

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

@@ -4,11 +4,11 @@
    "baselines": 0,
    "billing_admissions": 0,
    "billing_heads": 0,
    "billing_imports": 0,
    "billing_mapping_revisions": 0,
-   "completed_keys": 2,
+   "completed_keys": 3,
    "customer_reviews": 0,
    "datasets": 0,
    "economic": 0,
    "imports": 0,
    "receipts": 0,
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e2]:
    - link "본문으로 이동" [ref=e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=e4]:
      - generic [ref=e5]: AI 비용 의사결정 대시보드
      - generic [ref=e6]:
        - link "전사 현황" [ref=e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
        - link "업무·안건" [ref=e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
        - link "대안·비용" [ref=e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
        - link "자원·계약" [ref=e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
        - link "투자·승인" [ref=e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
        - link "실적·근거" [ref=e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
      - button "메뉴 접기" [expanded] [ref=e39] [cursor=pointer]
    - generic [ref=e43]:
      - banner [ref=e44]:
        - generic [ref=e45]:
          - generic [ref=e46]:
            - heading "실적 정정" [level=1] [ref=e47]
            - generic [ref=e48]: 합성 시연 데이터
          - paragraph [ref=e49]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=e50]:
            - generic [ref=e51]:
              - term [ref=e52]: 조직
              - definition [ref=e53]: 00000000-0000-4000-8000-000000000201
            - generic [ref=e54]:
              - term [ref=e55]: 업무
              - definition [ref=e56]: 월간 합성 문의 업무 · 0d58ba75-351b-4db8-af36-91854d4e261e
            - generic [ref=e57]:
              - term [ref=e58]: 기간
              - definition [ref=e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=e60]:
              - term [ref=e61]: 기준 대안
              - definition [ref=e62]: 08987856-4cea-8c9a-879b-2c203fbb853a
        - generic [ref=e63]:
          - generic [ref=e64]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=e65]:
              - option "현금 기준"
              - option "기간 비용 기준" [selected]
            - generic [ref=e66]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=e67]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=e68]:
              - option "KRW" [selected]
        - generic [ref=e69]: 편집 중
        - button "검토안 고정" [disabled] [ref=e72]
        - generic [ref=e73]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=e74]:
        - generic [ref=e75]:
          - generic [ref=e79]:
            - strong [ref=e80]: 전용 로컬 서버 저장
            - paragraph [ref=e81]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=e82]:
            - link "업무·검토 요약" [ref=e83] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "대안 비교" [ref=e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "업무 정의·요구 조건" [ref=e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "비용·경제성" [ref=e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "운영 공수·수요·재투입" [ref=e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "공유 자원" [ref=e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "계약 조건" [ref=e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "투자 조합" [ref=e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "고정 검토·선택" [ref=e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "실적 정정" [ref=e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
            - link "상품 조건" [ref=e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=88f8d84e-e0d8-466c-a65a-dd20f1ea8d23&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=08987856-4cea-8c9a-879b-2c203fbb853a
          - generic [ref=e94]:
            - generic [ref=e98]:
              - strong [ref=e99]: 전용 로컬 HTTP·격리 DB
              - paragraph [ref=e100]: 기존 typed handler와 현재 DB 권한을 사용하는 합성 시험입니다. 실제 고객 연동·Clerk 로그인·운영 DB 검증은 포함하지 않습니다.
            - link "11개 합성 시연 화면 열기" [ref=e101] [cursor=pointer]:
              - /url: /enterprise/demo
            - navigation "상세 보기" [ref=e102]:
              - button "TC 고정" [ref=e103] [cursor=pointer]
              - button "실적·경제성" [ref=e104] [cursor=pointer]
            - region "합성 청구 · 제한범위 비교" [ref=e105]:
              - heading "합성 청구 · 제한범위 비교" [level=2] [ref=e106]
              - generic [ref=e110]:
                - strong [ref=e111]: 선택한 API 비용 · 전체 절감액 미산정
                - paragraph [ref=e112]: 서버 고정 합성 CSV를 미리보기·확정하고 명시한 원장 행과 비교합니다. 내부 공수·품질 실적은 아래의 별도 입력 흐름이며, 같은 범위의 성과·편익 참조가 연결되기 전에는 미확인입니다. 고객 파일과 공급업체 계정은 연결하지 않습니다.
              - alert [ref=e113]: ENGINE_VERSION_UNAVAILABLE · HTTP 422 · 요청 387f13a8-fed3-49e6-bb32-88eebebaf565 · 입력 보존
              - generic [ref=e114]:
                - text: 고정 합성 청구 원문
                - combobox "고정 합성 청구 원문" [ref=e115]:
                  - option "B-CASH-BASE" [selected]
                  - option "B-CASH-CORRECTED"
                  - option "B-CASH-PARTIAL"
                  - option "B-CASH-TAX-CREDIT"
              - paragraph [ref=e116]: openai · enterprise-demo-account · 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · invoiced_cost · 합성 원문 SHA a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9 · parser billing-csv/1 / 93bfcbfc41f810e6acf10f27ae073d8a7bce6fb8a1c375d402e13996a82a4003
              - button "청구 미리보기 저장 확인" [active] [ref=e117] [cursor=pointer]
              - button "현재 권한으로 청구 다시 조회" [ref=e118] [cursor=pointer]
              - button "같은 청구 요청 재시도" [ref=e119] [cursor=pointer]
            - region "내부 자료 없는 합성 측정 계획" [ref=e120]:
              - heading "내부 자료 없는 합성 측정 계획" [level=2] [ref=e121]
              - generic [ref=e125]:
                - strong [ref=e126]: 브라우저 시연 계획
                - paragraph [ref=e127]: 내부 실적이 없어도 담당·첫 확인일·확인 임계값을 기록합니다. 서버 관측·승인·실현 ROI가 아닙니다.
              - generic [ref=e128]:
                - text: 첫 확인일
                - textbox "첫 확인일" [ref=e129]
              - generic [ref=e130]:
                - text: 자료 담당 역할
                - textbox "자료 담당 역할" [ref=e131]
              - generic [ref=e132]:
                - text: 필수 품질 확인 임계값
                - textbox "필수 품질 확인 임계값" [ref=e133]
              - generic [ref=e134]:
                - text: 유효 결과당 최대 비용 임계값
                - textbox "유효 결과당 최대 비용 임계값" [ref=e135]
              - button "합성 측정 계획 저장" [disabled] [ref=e136]
            - region "서버 실적 확인·정정" [ref=e137]:
              - heading "서버 실적 확인·정정" [level=2] [ref=e138]
              - generic [ref=e142]:
                - strong [ref=e143]: 합성 실적 · 서버 고정 개정
                - paragraph [ref=e144]: 미리보기·검증·확정은 각각 저장 단계입니다. 정정은 새 import와 같은 dataset의 현재 개정·generation으로 저장합니다.
              - generic [ref=e145]:
                - text: 실적 종류
                - combobox "실적 종류" [ref=e146]:
                  - option "결과 완료" [selected]
                  - option "품질 · 공동 판정"
                  - option "공수 · 원단위 시간"
                  - option "청구 · 위의 고정 합성 CSV 경로 이용" [disabled]
              - button "같은 종류의 합성 실적 예시 불러오기" [ref=e147] [cursor=pointer]
              - generic [ref=e148]:
                - text: 실적 JSON 입력
                - textbox "실적 JSON 입력" [ref=e149]: "[{\"kind\":\"outcome\",\"evaluationStage\":\"joint_quality_slo\",\"sourceRecordKey\":\"cross-0\",\"serviceId\":\"00000000-0000-4000-8000-000000001001\",\"definitionRevisionId\":\"00000000-0000-4000-8000-000000001002\",\"populationId\":\"cohort-1\",\"period\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"occurredAt\":\"2026-10-31T00:00:00.000Z\",\"outcomeId\":\"cross-0\",\"attemptNo\":1,\"status\":\"accepted\",\"qualityPassed\":true,\"sloPassed\":true,\"jointBasis\":\"direct_joint\",\"acceptedDraft\":false}]"
              - generic [ref=e150]:
                - text: 실적 코호트 ID
                - textbox "실적 코호트 ID" [ref=e151]: cohort-1
              - paragraph [ref=e152]: 같은 업무·정의·기간·코호트의 확정 실적은 기존 dataset을 조회한 뒤 정정합니다.
              - generic [ref=e153]:
                - text: 합성 실적 파일
                - button "합성 실적 파일" [ref=e154]
              - paragraph [ref=e155]: "선택 파일: 합성 실적 기본 파일 · 합성 JSON 실적 원천 · CSV parser 연결은 별도 검증 범위"
              - generic [ref=e156]:
                - button "서버 실적 미리보기 저장" [ref=e157] [cursor=pointer]
                - button "서버 실적 검증" [disabled] [ref=e158]
                - button "서버 실적 확정 확인" [disabled] [ref=e159]
                - button "서버 import 반려" [disabled] [ref=e160]
  - button "Open Next.js Dev Tools" [ref=e166] [cursor=pointer]
  - alert [ref=e170]
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  5   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  6   |   disabled = process.env.ENTERPRISE_UI_BILLING_TEST === 'disabled',
  7   |   output = resolve(
  8   |     process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/j07-followup/browser',
  9   |     'billing-scope',
  10  |   )
  11  | async function stats(request: APIRequestContext) {
  12  |   return (await request.get('/__ui-fixture/stats', { headers })).json()
  13  | }
  14  | test('J07 writer 비활성 actual Next422는 청구 저장을 만들지 않는다', async ({ page, request }) => {
  15  |   test.skip(!disabled, 'writer 비활성 격리 process')
  16  |   await mkdir(output, { recursive: true })
  17  |   const before = await stats(request)
  18  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  19  |   const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true })
  20  |   await expect(
  21  |     panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  22  |   ).toBeEnabled()
  23  |   await panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }).click()
  24  |   await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click()
  25  |   await expect(panel.getByRole('alert')).toContainText('HTTP 422')
> 26  |   expect((await stats(request)).counts).toEqual(before.counts)
      |                                         ^ Error: expect(received).toEqual(expected) // deep equality
  27  |   await writeFile(
  28  |     resolve(output, 'disabled-proof.json'),
  29  |     JSON.stringify(
  30  |       {
  31  |         before: before.counts,
  32  |         after: (await stats(request)).counts,
  33  |         status: 422,
  34  |         transport: (await stats(request)).journal.filter((x: { path: string }) =>
  35  |           x.path.includes('/billing-'),
  36  |         ),
  37  |         writer: 'defaultfalse; isolatedprocess only',
  38  |       },
  39  |       null,
  40  |       2,
  41  |     ) + '\n',
  42  |   )
  43  | })
  44  | test('J07 청구 서버 import·명시정정·mapping CAS·현재head 비교·과거보존·재방문·모바일', async ({
  45  |   page,
  46  |   request,
  47  | }) => {
  48  |   test.skip(disabled, 'writer 활성 합성 process')
  49  |   test.setTimeout(300000)
  50  |   await mkdir(output, { recursive: true })
  51  |   const before = await stats(request),
  52  |     oldRun = before.initialRunId,
  53  |     oldPath = `${base}/tca-evaluations/${oldRun}?dataMode=demo`,
  54  |     old = await (await request.get(oldPath, { headers })).json(),
  55  |     network: { path: string; key: string | null; body: unknown }[] = []
  56  |   page.on('request', (r) => {
  57  |     if (r.method() === 'POST' && r.url().includes('/billing'))
  58  |       network.push({
  59  |         path: new URL(r.url()).pathname,
  60  |         key: r.headers()['idempotency-key'] ?? null,
  61  |         body: r.postDataJSON(),
  62  |       })
  63  |   })
  64  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  65  |   const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }),
  66  |     open = panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  67  |     save = page.getByRole('button', { name: '청구 단계 저장', exact: true })
  68  |   await expect(open).toBeEnabled()
  69  |   await open.click()
  70  |   await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  71  |   expect((await stats(request)).counts).toEqual(before.counts)
  72  |   await open.click()
  73  |   await save.evaluate((el: HTMLButtonElement) => {
  74  |     el.click()
  75  |     el.click()
  76  |     el.click()
  77  |   })
  78  |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  79  |   expect(network.filter((n) => n.path.endsWith('billing-demo-imports'))).toHaveLength(1)
  80  |   const initialImport = await page.evaluate(() =>
  81  |     sessionStorage.getItem('enterprise-server-ref:billingImport'),
  82  |   )
  83  |   const initialPreview = await (
  84  |     await request.get(`/api/billing/imports/${initialImport}`, { headers })
  85  |   ).json()
  86  |   expect(initialPreview.import.totals).toBeDefined()
  87  |   expect((await stats(request)).counts.billing_imports).toBe(before.counts.billing_imports + 1)
  88  |   expect((await stats(request)).counts.billing_admissions).toBe(
  89  |     before.counts.billing_admissions + 1,
  90  |   )
  91  |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  92  |   await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  93  |   expect((await stats(request)).counts.billing_heads).toBe(before.counts.billing_heads)
  94  |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  95  |   await save.click()
  96  |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  97  |   await panel
  98  |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  99  |     .fill('j07-invoice-event-1')
  100 |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  101 |   await save.click()
  102 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 1')
  103 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  104 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 25 USD')
  105 |   await expect(panel.getByTestId('billing-comparison')).toContainText('전체 TCA false')
  106 |   await expect(panel.getByTestId('billing-comparison')).toContainText('saving null')
  107 |   const mappingId = await page.evaluate(() =>
  108 |       sessionStorage.getItem('enterprise-server-ref:billingMapping'),
  109 |     ),
  110 |     originalRevision = await page.evaluate(() =>
  111 |       sessionStorage.getItem('enterprise-server-ref:billingOriginalRevision'),
  112 |     ),
  113 |     mappingPath = `${base}/billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${originalRevision}`,
  114 |     originalMapping = await (await request.get(mappingPath, { headers })).json(),
  115 |     firstResponse = await request.get(
  116 |       `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${originalRevision}&join=cost_only`,
  117 |       { headers },
  118 |     ),
  119 |     first = await firstResponse.json()
  120 |   expect(firstResponse.headers()['cache-control']).toBe('private, no-store')
  121 |   expect(first.costComparison).toMatchObject({
  122 |     planned: '25',
  123 |     actual: '25',
  124 |     delta: '0',
  125 |     wholeTca: false,
  126 |   })
```