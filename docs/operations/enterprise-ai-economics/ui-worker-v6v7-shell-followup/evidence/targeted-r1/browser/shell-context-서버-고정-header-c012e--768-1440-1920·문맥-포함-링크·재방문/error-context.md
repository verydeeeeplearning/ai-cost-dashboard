# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: shell-context.spec.ts >> 서버 고정 header 문맥 320/390/768/1440/1920·문맥 포함 링크·재방문
- Location: test\e2e\enterprise-ui-v6v7\shell-context.spec.ts:129:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "00000000-0000-4000-8000-000000000201"
Received: null
```

# Page snapshot

```yaml
- generic [ref=f4e1]:
  - generic [ref=f4e2]:
    - link "본문으로 이동" [ref=f4e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f4e4]:
      - generic [ref=f4e5]: AI 비용 의사결정 대시보드
      - generic [ref=f4e6]:
        - link "전사 현황" [ref=f4e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "업무·안건" [ref=f4e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "대안·비용" [active] [ref=f4e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "자원·계약" [ref=f4e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "투자·승인" [ref=f4e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "실적·근거" [ref=f4e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
      - button "메뉴 접기" [expanded] [ref=f4e39] [cursor=pointer]
    - generic [ref=f4e43]:
      - banner [ref=f4e44]:
        - generic [ref=f4e45]:
          - generic [ref=f4e46]:
            - heading "대안 비교" [level=1] [ref=f4e47]
            - generic [ref=f4e48]: 합성 시연 데이터
          - paragraph [ref=f4e49]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=f4e50]:
            - generic [ref=f4e51]:
              - term [ref=f4e52]: 조직
              - definition [ref=f4e53]: 00000000-0000-4000-8000-000000000201
            - generic [ref=f4e54]:
              - term [ref=f4e55]: 업무
              - definition [ref=f4e56]: 월간 합성 문의 업무 · 85de9253-9eb6-4928-b51e-399fb8c8844d
            - generic [ref=f4e57]:
              - term [ref=f4e58]: 기간
              - definition [ref=f4e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=f4e60]:
              - term [ref=f4e61]: 기준 대안
              - definition [ref=f4e62]: 36f10a03-9284-8f60-8f0c-f1961aade2ca
        - generic [ref=f4e63]:
          - generic [ref=f4e64]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=f4e65]:
              - option "현금 기준"
              - option "기간 비용 기준" [selected]
            - generic [ref=f4e66]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=f4e67]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=f4e68]:
              - option "KRW" [selected]
        - generic [ref=f4e69]: 편집 중
        - button "검토안 고정" [disabled] [ref=f4e72]
        - generic [ref=f4e73]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f4e74]:
        - generic [ref=f4e75]:
          - generic [ref=f4e79]:
            - strong [ref=f4e80]: 전용 로컬 서버 저장
            - paragraph [ref=f4e81]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f4e82]:
            - link "업무·검토 요약" [ref=f4e83] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=f4e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=f4e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=f4e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=f4e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=f4e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=f4e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=f4e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=f4e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=f4e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=f4e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - region "서버 대안 비교" [ref=f4e94]:
            - heading "서버 대안 비교" [level=2] [ref=f4e95]
            - generic [ref=f4e99]:
              - strong [ref=f4e100]: 합성 후보 · 고정 서버 근거
              - paragraph [ref=f4e101]: 비용 경계와 품질은 미확인입니다. 현재 선택·보류 기록을 별도로 저장하고 승인으로 해석하지 않습니다.
            - paragraph [ref=f4e102]: 안건 합성 운영 도입 검토 · 고정 개정 71008dd7-97c4-8125-8c1e-0b7502d9e8b8
            - region "고정 서버 후보 가로 스크롤" [ref=f4e103]:
              - table "고정 서버 후보" [ref=f4e104]:
                - rowgroup [ref=f4e105]:
                  - row [ref=f4e106]:
                    - columnheader "후보" [ref=f4e107]
                    - columnheader "비용 범위" [ref=f4e108]
                    - columnheader "품질" [ref=f4e109]
                    - columnheader "금액 근거" [ref=f4e110]
                - rowgroup [ref=f4e111]:
                  - row [ref=f4e112]:
                    - rowheader "기존 운영" [ref=f4e113]
                    - cell "unknown" [ref=f4e114]
                    - cell "미확인" [ref=f4e115]
                    - cell [ref=f4e116]:
                      - button "금액 근거 · 기존 운영" [ref=f4e117] [cursor=pointer]
                  - row [ref=f4e118]:
                    - rowheader "보조 API" [ref=f4e119]
                    - cell "unknown" [ref=f4e120]
                    - cell "미확인" [ref=f4e121]
                    - cell [ref=f4e122]:
                      - button "금액 근거 · 보조 API" [ref=f4e123] [cursor=pointer]
            - button "서버 대안 평가 미리보기" [ref=f4e124] [cursor=pointer]
            - button "서버 대안 평가 고정 저장" [disabled] [ref=f4e125]
            - generic [ref=f4e126]:
              - text: 검토 기록 사유
              - textbox "검토 기록 사유" [ref=f4e127]: 합성 가정 검토 · 완전 비용·품질 근거 확인 필요
            - button "고정 평가에 보류 기록 저장" [disabled] [ref=f4e128]
            - button "현재 권한으로 검토 다시 조회" [ref=f4e129] [cursor=pointer]
  - button "Open Next.js Dev Tools" [ref=f4e135] [cursor=pointer]
  - alert [ref=f4e139]: 대안 비교
```

# Test source

```ts
  52  |   request,
  53  | }) => {
  54  |   await page.goto(`${root}/economics`)
  55  |   await laborUnknown(page)
  56  |   await click(page, '서버 TC 고정 저장')
  57  |   await click(page, '고정 저장 확인')
  58  |   await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  59  |   const ledgerId = new URL(page.url()).searchParams.get('editableLedger')!,
  60  |     oldRun = new URL(page.url()).searchParams.get('tcaRun')!,
  61  |     oldView = await (
  62  |       await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
  63  |     ).json(),
  64  |     oldLedger = await (
  65  |       await request.get(`${base}/tca-ledgers/${ledgerId}?dataMode=demo`, { headers })
  66  |     ).json(),
  67  |     before = await (await request.get('/__ui-fixture/stats', { headers })).json(),
  68  |     basis = page.getByLabel('금액 기준', { exact: true })
  69  |   await expect(basis).toHaveValue('period_cost')
  70  |   await basis.selectOption('nominal_cash')
  71  |   await page.keyboard.press('Escape')
  72  |   await expect(basis).toBeFocused()
  73  |   await expect(basis).toHaveValue('period_cost')
  74  |   expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
  75  |     before.counts,
  76  |   )
  77  |   await basis.selectOption('nominal_cash')
  78  |   await click(page, '금액 기준 새 경계 저장')
  79  |   await expect(basis).toHaveValue('nominal_cash')
  80  |   await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeDisabled()
  81  |   await click(page, '서버 TC 미리보기')
  82  |   const preview = page.getByRole('region', { name: '서버 TC 미리보기 결과', exact: true })
  83  |   await expect(preview).toContainText('nominal_cash')
  84  |   await expect(preview.getByTestId('tc-preview-total')).toContainText('미산정')
  85  |   await click(page, '서버 TC 고정 저장')
  86  |   await click(page, '고정 저장 확인')
  87  |   await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeEnabled()
  88  |   const newRun = new URL(page.url()).searchParams.get('tcaRun')!
  89  |   expect(newRun).not.toBe(oldRun)
  90  |   const newView = await (
  91  |       await request.get(`${base}/tca-evaluations/${newRun}?dataMode=demo`, { headers })
  92  |     ).json(),
  93  |     newLedger = await (
  94  |       await request.get(`${base}/tca-ledgers/${ledgerId}?dataMode=demo`, { headers })
  95  |     ).json()
  96  |   expect(newView.document.result.recognitionBasis).toBe('nominal_cash')
  97  |   expect(newView.document.scenario.tca.boundaryRevisionId).toBe(newLedger.boundary.id)
  98  |   expect(newLedger.boundary.id).not.toBe(oldLedger.boundary.id)
  99  |   expect(newView.fingerprint).not.toBe(oldView.fingerprint)
  100 |   await click(page, '서버 전체 CSV 받기')
  101 |   await expect(page.getByLabel('서버 CSV 본문', { exact: true })).toContainText('nominal_cash')
  102 |   expect(
  103 |     await (
  104 |       await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
  105 |     ).json(),
  106 |   ).toEqual(oldView)
  107 |   await page.reload()
  108 |   await expect(basis).toHaveValue('nominal_cash')
  109 |   await expect(page.getByTestId('tca-fingerprint')).toContainText(newView.fingerprint)
  110 |   await mkdir(output(), { recursive: true })
  111 |   await writeFile(
  112 |     `${output()}/basis.json`,
  113 |     JSON.stringify(
  114 |       {
  115 |         oldRun,
  116 |         newRun,
  117 |         oldView,
  118 |         newView,
  119 |         oldLedger,
  120 |         newLedger,
  121 |         beforeCounts: before.counts,
  122 |         missingCashDate: 'unknown retained',
  123 |       },
  124 |       null,
  125 |       2,
  126 |     ),
  127 |   )
  128 | })
  129 | test('서버 고정 header 문맥 320/390/768/1440/1920·문맥 포함 링크·재방문', async ({
  130 |   page,
  131 |   request,
  132 | }) => {
  133 |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
  134 |     proof = []
  135 |   for (const width of [320, 390, 768, 1440, 1920]) {
  136 |     await page.setViewportSize({ width, height: 1080 })
  137 |     await page.goto(`${root}/comparison`)
  138 |     await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
  139 |     await expect(page.getByRole('banner')).toContainText(b.operatingService.revision.name)
  140 |     await expect(page.getByRole('banner')).toContainText(
  141 |       b.decision.revision.baselineAlternativeRevisionId,
  142 |     )
  143 |     await expect(page.getByRole('banner')).toContainText(b.decision.revision.period.start)
  144 |     await expect(page.getByLabel('금액 기준', { exact: true })).toBeVisible()
  145 |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  146 |     expect(overflow).toBe(false)
  147 |     await mkdir(output(), { recursive: true })
  148 |     await page.screenshot({ path: `${output()}/context-${width}.png`, fullPage: true })
  149 |     proof.push({ width, overflow, header: await page.getByRole('banner').innerText() })
  150 |   }
  151 |   await page.getByRole('link', { name: '대안·비용', exact: true }).click()
> 152 |   expect(new URL(page.url()).searchParams.get('organizationId')).toBe(b.scenario.tca.organizationId)
      |                                                                  ^ Error: expect(received).toBe(expected) // Object.is equality
  153 |   expect(new URL(page.url()).searchParams.get('baselineAlternativeRevisionId')).toBe(
  154 |     b.decision.revision.baselineAlternativeRevisionId,
  155 |   )
  156 |   await page.reload()
  157 |   await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
  158 |   await writeFile(`${output()}/context.json`, JSON.stringify(proof, null, 2))
  159 | })
  160 | 
```