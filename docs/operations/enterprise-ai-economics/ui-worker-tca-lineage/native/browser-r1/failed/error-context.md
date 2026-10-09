# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: fixed-tca-lineage.spec.ts >> UX07 실제 Next: 임의 TC 고정 행·E02·초점·재방문·철회·read 마스킹
- Location: test\e2e\enterprise-ui-v6v7\fixed-tca-lineage.spec.ts:25:5

# Error details

```
Error: SYNTHETIC_FIXTURE_FAILURE

expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 500
```

# Page snapshot

```yaml
- generic [ref=f3e1]:
  - generic [ref=f3e2]:
    - link "본문으로 이동" [ref=f3e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f3e4]:
      - button "전사 메뉴" [ref=f3e5]
      - generic [ref=f3e8]: 비용·경제성
    - generic [ref=f3e9]:
      - banner [ref=f3e10]:
        - generic [ref=f3e11]:
          - generic [ref=f3e12]:
            - heading "비용·경제성" [level=1] [ref=f3e13]
            - generic [ref=f3e14]: 합성 시연 데이터
          - paragraph [ref=f3e15]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=f3e16]:
            - generic [ref=f3e17]:
              - term [ref=f3e18]: 조직
              - definition [ref=f3e19]: 00000000-0000-4000-8000-000000000201
            - generic [ref=f3e20]:
              - term [ref=f3e21]: 업무
              - definition [ref=f3e22]: 월간 합성 문의 업무 · 58448647-cad9-4277-b9db-7c4026752082
            - generic [ref=f3e23]:
              - term [ref=f3e24]: 기간
              - definition [ref=f3e25]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=f3e26]:
              - term [ref=f3e27]: 기준 대안
              - definition [ref=f3e28]: 4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
        - generic [ref=f3e29]:
          - generic [ref=f3e30]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=f3e31]:
              - option "현금 기준"
              - option "기간 비용 기준" [selected]
            - generic [ref=f3e32]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=f3e33]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=f3e34]:
              - option "KRW" [selected]
        - button "검토안 고정" [disabled] [ref=f3e35]
        - generic [ref=f3e36]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f3e37]:
        - generic [ref=f3e38]:
          - generic [ref=f3e42]:
            - strong [ref=f3e43]: 전용 로컬 서버 저장
            - paragraph [ref=f3e44]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f3e45]:
            - link "업무·검토 요약" [ref=f3e46] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "대안 비교" [ref=f3e47] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "업무 정의·요구 조건" [ref=f3e48] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "비용·경제성" [ref=f3e49] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "운영 공수·수요·재투입" [ref=f3e50] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "공유 자원" [ref=f3e51] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "계약 조건" [ref=f3e52] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "투자 조합" [ref=f3e53] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "고정 검토·선택" [ref=f3e54] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "실적 정정" [ref=f3e55] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
            - link "상품 조건" [ref=f3e56] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=174dffda-e921-4d73-aefb-955ddc3362b3&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=4d1c114d-e49a-80d6-8f5b-f14d1c630ecb
          - region "저장 TC 고정 근거 추적" [ref=f3e57]:
            - heading "저장 TC 고정 근거 추적" [level=2] [ref=f3e58]
            - generic [ref=f3e59]:
              - text: 근거 조회 TC 실행 ID
              - textbox "근거 조회 TC 실행 ID" [ref=f3e60]: 82f30e21-25a9-4fc4-af01-57f171f4bcfe
            - button "현재 권한으로 고정 TC 근거 조회" [ref=f3e61] [cursor=pointer]
            - paragraph [ref=f3e62]: 고정 실행 82f30e21-25a9-4fc4-af01-57f171f4bcfe · 고정 지문 52af56c47d4655ac0622f1742e6b8b2e8f56ef757ec9bab9605079d7a70d4edb
            - paragraph [ref=f3e63]:
              - button "총비용 근거 · 54,500,000 KRW" [active] [ref=f3e64]
            - paragraph [ref=f3e65]:
              - button "유효 결과당 비용 근거 · 미산정 · OUTCOME_NOT_MEASURED" [ref=f3e66]
            - paragraph [ref=f3e67]:
              - button "미배분 근거 · 54,500,000 KRW" [ref=f3e68]
            - region "현재 권한의 고정 TC 금액 가로 스크롤" [ref=f3e69]:
              - table "현재 권한의 고정 TC 금액" [ref=f3e70]:
                - rowgroup [ref=f3e71]:
                  - row [ref=f3e72]:
                    - columnheader "고정 행" [ref=f3e73]
                    - columnheader "금액 근거" [ref=f3e74]
                    - columnheader "포함" [ref=f3e75]
                - rowgroup [ref=f3e76]:
                  - row [ref=f3e77]:
                    - rowheader "고정 행 api" [ref=f3e78]
                    - cell [ref=f3e79]:
                      - text: 금액 근거
                      - button "금액 근거 · api · 12,000,000 KRW" [ref=f3e80]
                    - cell "포함 포함" [ref=f3e81]
                  - row [ref=f3e82]:
                    - rowheader "고정 행 seats" [ref=f3e83]
                    - cell [ref=f3e84]:
                      - text: 금액 근거
                      - button "금액 근거 · seats · 4,000,000 KRW" [ref=f3e85]
                    - cell "포함 포함" [ref=f3e86]
                  - row [ref=f3e87]:
                    - rowheader "고정 행 gpu" [ref=f3e88]
                    - cell [ref=f3e89]:
                      - text: 금액 근거
                      - button "금액 근거 · gpu · 20,000,000 KRW" [ref=f3e90]
                    - cell "포함 포함" [ref=f3e91]
                  - row [ref=f3e92]:
                    - rowheader "고정 행 storage" [ref=f3e93]
                    - cell [ref=f3e94]:
                      - text: 금액 근거
                      - button "금액 근거 · storage · 3,000,000 KRW" [ref=f3e95]
                    - cell "포함 포함" [ref=f3e96]
                  - row [ref=f3e97]:
                    - rowheader "고정 행 network" [ref=f3e98]
                    - cell [ref=f3e99]:
                      - text: 금액 근거
                      - button "금액 근거 · network · 1,000,000 KRW" [ref=f3e100]
                    - cell "포함 포함" [ref=f3e101]
                  - row [ref=f3e102]:
                    - rowheader "고정 행 platform" [ref=f3e103]
                    - cell [ref=f3e104]:
                      - text: 금액 근거
                      - button "금액 근거 · platform · 2,000,000 KRW" [ref=f3e105]
                    - cell "포함 포함" [ref=f3e106]
                  - row [ref=f3e107]:
                    - rowheader "고정 행 labor" [ref=f3e108]
                    - cell [ref=f3e109]:
                      - text: 금액 근거
                      - button "금액 근거 · labor · 9,000,000 KRW" [ref=f3e110]
                    - cell "포함 포함" [ref=f3e111]
                  - row [ref=f3e112]:
                    - rowheader "고정 행 security" [ref=f3e113]
                    - cell [ref=f3e114]:
                      - text: 금액 근거
                      - button "금액 근거 · security · 1,000,000 KRW" [ref=f3e115]
                    - cell "포함 포함" [ref=f3e116]
                  - row [ref=f3e117]:
                    - rowheader "고정 행 development" [ref=f3e118]
                    - cell [ref=f3e119]:
                      - text: 금액 근거
                      - button "금액 근거 · development · 2,000,000 KRW" [ref=f3e120]
                    - cell "포함 포함" [ref=f3e121]
                  - row [ref=f3e122]:
                    - rowheader "고정 행 training" [ref=f3e123]
                    - cell [ref=f3e124]:
                      - text: 금액 근거
                      - button "금액 근거 · training · 500,000 KRW" [ref=f3e125]
                    - cell "포함 포함" [ref=f3e126]
                  - row [ref=f3e127]:
                    - rowheader "고정 행 facility-included" [ref=f3e128]
                    - cell [ref=f3e129]:
                      - text: 금액 근거
                      - button "금액 근거 · facility-included · 해당 없음 · INCLUDED_IN_OTHER" [ref=f3e130]
                    - cell "포함 제외" [ref=f3e131]
  - button "Open Next.js Dev Tools" [ref=f3e137] [cursor=pointer]
  - alert [ref=f3e141]
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | import type { TcaEvaluationView } from '@/application/tca/evaluations'
  5   | const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  6   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise',
  7   |   out = resolve(
  8   |     process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/tca-lineage/browser-r1',
  9   |   )
  10  | async function control(request: APIRequestContext, body: unknown) {
  11  |   const r = await request.post('/__ui-fixture/control', { headers, data: body })
> 12  |   expect(r.status(), await r.text()).toBe(200)
      |                                      ^ Error: SYNTHETIC_FIXTURE_FAILURE
  13  | }
  14  | async function get(request: APIRequestContext, id: string) {
  15  |   const r = await request.get(`${base}/tca-evaluations/${id}?dataMode=demo`, { headers })
  16  |   expect(r.status(), await r.text()).toBe(200)
  17  |   expect(r.headers()['cache-control']).toContain('no-store')
  18  |   return r.json() as Promise<TcaEvaluationView>
  19  | }
  20  | async function read(page: Page, id: string) {
  21  |   await page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' }).fill(id)
  22  |   await page.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }).click()
  23  |   await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).toBeVisible()
  24  | }
  25  | test('UX07 실제 Next: 임의 TC 고정 행·E02·초점·재방문·철회·read 마스킹', async ({
  26  |   page,
  27  |   request,
  28  | }) => {
  29  |   await mkdir(out, { recursive: true })
  30  |   const initial = await (await request.get('/__ui-fixture/stats', { headers })).json()
  31  |   const run = initial.initialRunId,
  32  |     original = await get(request, run)
  33  |   expect(original.document).not.toBeNull()
  34  |   const binding = original.document!.inputManifest.evidenceBindings[0]!
  35  |   expect(binding).toBeTruthy()
  36  |   const events: { method: string; path: string }[] = []
  37  |   page.on('request', (r) => {
  38  |     if (r.url().includes('/api/organizations/'))
  39  |       events.push({ method: r.method(), path: new URL(r.url()).pathname + new URL(r.url()).search })
  40  |   })
  41  |   await page.goto('/enterprise/synthetic-server/screens/economics')
  42  |   await read(page, run)
  43  |   const line = original.document!.result.rows.find(
  44  |     (x) => x.lineRevisionId === binding.lineRevisionId,
  45  |   )!
  46  |   const button = page.getByRole('button', { name: new RegExp(`금액 근거 · ${line.sourceLineKey}`) })
  47  |   await button.focus()
  48  |   await page.keyboard.press('Enter')
  49  |   let dialog = page.getByRole('dialog', { name: '비용 행 고정 근거' })
  50  |   await expect(dialog.getByRole('heading', { name: '비용 행 고정 근거', level: 3 })).toBeFocused()
  51  |   await expect(dialog).toContainText(line.lineRevisionId)
  52  |   await expect(dialog).toContainText(
  53  |     original.document!.inputManifest.costLineRevisions.find((p) => p.id === line.lineRevisionId)!
  54  |       .hash,
  55  |   )
  56  |   await expect(dialog).toContainText('포함 관계')
  57  |   await expect(dialog).toContainText('책임 역할')
  58  |   const sourceButton = dialog.getByRole('button', {
  59  |     name: `고정 원천 조회 · ${binding.evidence.id}`,
  60  |   })
  61  |   await sourceButton.click()
  62  |   await expect(dialog.getByRole('heading', { name: '선택한 고정 원천 상세' })).toBeFocused()
  63  |   await expect(dialog).toContainText('현재 read 확인')
  64  |   await page.screenshot({ path: resolve(out, 'fixed-source.png'), fullPage: true })
  65  |   await dialog.getByRole('button', { name: '비용 근거로 돌아가기' }).click()
  66  |   await expect(sourceButton).toBeFocused()
  67  |   await page.keyboard.press('Escape')
  68  |   await expect(dialog).not.toBeVisible()
  69  |   await expect(button).toBeFocused()
  70  |   await page.getByRole('button', { name: /유효 결과당 비용 근거 ·/ }).click()
  71  |   await expect(page.getByRole('dialog', { name: '유효 결과당 비용 고정 근거' })).toContainText(
  72  |     'Goodput',
  73  |   )
  74  |   await page.keyboard.press('Escape')
  75  |   await expect(page.getByRole('button', { name: /유효 결과당 비용 근거 ·/ })).toBeFocused()
  76  |   await page.getByRole('button', { name: /미배분 근거 ·/ }).click()
  77  |   await expect(page.getByRole('dialog', { name: '미배분 고정 근거' })).toContainText('배부 정책')
  78  |   await page.keyboard.press('Escape')
  79  |   await page.reload()
  80  |   await read(page, run)
  81  |   expect((await get(request, run)).document).toEqual(original.document)
  82  |   await page.goto('/enterprise/synthetic-server/screens/resources')
  83  |   await page.goBack()
  84  |   await read(page, run)
  85  |   await control(request, { state: 'withdrawn' })
  86  |   const withdrawn = await get(request, run)
  87  |   expect(withdrawn.document).toEqual(original.document)
  88  |   expect(withdrawn.sourceWarnings.some((w) => w.state === 'withdrawn')).toBe(true)
  89  |   await page.getByRole('button', { name: /총비용 근거 ·/ }).click()
  90  |   dialog = page.getByRole('dialog', { name: '총비용 고정 근거' })
  91  |   await expect(dialog).toContainText('원천 상태 withdrawn')
  92  |   await dialog.getByRole('button', { name: `고정 원천 조회 · ${binding.evidence.id}` }).click()
  93  |   await expect(dialog).toContainText('새 채택 차단')
  94  |   await page.setViewportSize({ width: 390, height: 844 })
  95  |   await page.screenshot({ path: resolve(out, 'withdrawn-mobile.png'), fullPage: true })
  96  |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
  97  |     true,
  98  |   )
  99  |   await page.keyboard.press('Escape')
  100 |   await control(request, { state: 'available', permissions: { read: 'denied' } })
  101 |   const restricted = await get(request, run)
  102 |   expect(restricted.access).toBe('restricted')
  103 |   expect(restricted.document).toBeNull()
  104 |   expect(restricted.sourceWarnings).toEqual([])
  105 |   await page.getByRole('button', { name: /총비용 근거 ·/ }).click()
  106 |   await expect(page.getByRole('table', { name: '현재 권한의 고정 TC 금액' })).not.toBeVisible()
  107 |   await expect(page.getByRole('dialog')).toContainText('EVIDENCE_ACCESS_REVOKED')
  108 |   await expect(page.getByRole('dialog')).not.toContainText(line.sourceLineKey)
  109 |   await page.screenshot({ path: resolve(out, 'restricted-mobile.png'), fullPage: true })
  110 |   await page.keyboard.press('Escape')
  111 |   await expect(page.getByRole('textbox', { name: '근거 조회 TC 실행 ID' })).toBeFocused()
  112 |   await control(request, { permissions: { read: 'allowed' } })
```