# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: product-revenue.spec.ts >> 상품 매출 mock: 실제 import·validate·취소·반복 확정·동일자료 정정/재방문·부분 미산정·실매출 분리
- Location: test\e2e\enterprise-ui-v6v7\product-revenue.spec.ts:6:5

# Error details

```
TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
Call log:
  - waiting for getByRole('region', { name: '상품 매출 모의 자료', exact: true }).getByLabel('매출 인식 기준', { exact: true })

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
              - textbox "완료당 가격 가정" [ref=f1e89]: "1000"
            - generic [ref=f1e90]:
              - text: 예상 수요
              - textbox "예상 수요" [ref=f1e91]: "20000"
            - generic [ref=f1e92]:
              - text: 상품 처리 한도
              - textbox "상품 처리 한도" [ref=f1e93]: "18000"
            - generic [ref=f1e94]:
              - text: 상품 원가 가정
              - textbox "상품 원가 가정" [ref=f1e95]: "2000000"
            - generic [ref=f1e96]:
              - text: 지원 비용
              - textbox "지원 비용" [ref=f1e97]
            - generic [ref=f1e98]:
              - text: 증분 원가
              - textbox "증분 원가" [ref=f1e99]
            - generic [ref=f1e100]:
              - text: 품질 비율
              - textbox "품질 비율" [ref=f1e101]: "0.9"
            - generic [ref=f1e102]:
              - text: 포함 제공량
              - textbox "포함 제공량" [ref=f1e103]: "1000"
            - generic [ref=f1e104]:
              - text: 기본 요금 가정
              - textbox "기본 요금 가정" [ref=f1e105]: "0"
            - generic [ref=f1e106]:
              - text: 할인 가정
              - textbox "할인 가정" [ref=f1e107]: "0"
            - generic [ref=f1e108]:
              - text: 환불 가정
              - textbox "환불 가정" [ref=f1e109]: "0"
            - paragraph [ref=f1e110]: 지원·증분 비용·품질을 비우면 미확인으로 저장합니다. 실제 관측 매출과 실제 고객 지불 의사는 생성하지 않습니다.
            - generic [ref=f1e111]:
              - text: 초과 처리 방식
              - combobox "초과 처리 방식" [ref=f1e112]:
                - option "처리 한도 차단" [selected]
                - option "초과 사용 과금 가정"
            - generic [ref=f1e113]:
              - checkbox "지원 비용은 입력 원가에 이미 포함" [ref=f1e114]
              - text: 지원 비용은 입력 원가에 이미 포함
            - generic [ref=f1e115]:
              - checkbox "합성 범위의 완전 원가 가정 확인" [checked] [ref=f1e116]
              - text: 합성 범위의 완전 원가 가정 확인
            - button "상품 조건 개정 저장" [ref=f1e117] [cursor=pointer]
            - button "서버 상품 조건 미리보기" [ref=f1e118] [cursor=pointer]
            - paragraph [ref=f1e119]: 상품 고정 개정 9a08c328-2bd9-4d18-9871-3f66fdd6983a · 세대 1 · 합성 의존
            - button "현재 권한으로 상품 다시 조회" [ref=f1e120] [cursor=pointer]
          - region "상품 매출 모의 자료" [ref=f1e121]:
            - heading "상품 매출 모의 자료" [level=2] [ref=f1e122]
            - generic [ref=f1e126]:
              - strong [ref=f1e127]: 합성 가정 · 실제 고객 매출 아님
              - paragraph [ref=f1e128]: 공급자 가격과 예상 매출은 고객 지불의사·실매출이 아닙니다. 수집 미리보기는 서버 import 초안을 저장하며, 검증·확정·정정은 별도 행동입니다. 가정 자료를 실측으로 승격하지 않습니다. 재방문 편집값은 고정 행을 JSON으로 복원하며 원래 자료 hash와 개정을 보존합니다.
            - paragraph [ref=f1e129]: 연결 상품 고정 개정 9a08c328-2bd9-4d18-9871-3f66fdd6983a · 업무 00000000-0000-4000-8000-000000001001 · 고객군 70d973ed-eb98-4664-8d21-c958cac6910f
            - generic [ref=f1e130]:
              - generic [ref=f1e131]:
                - text: 매출 모의 원천 개정 ID
                - textbox "매출 모의 원천 개정 ID" [ref=f1e132]: 00000000-0000-4000-8000-000000002102
              - generic [ref=f1e133]:
                - text: 매출 자료 형식
                - combobox "매출 자료 형식" [ref=f1e134]:
                  - option "JSON" [selected]
                  - option "CSV"
              - generic [ref=f1e135]:
                - text: 매출 자료 범위
                - combobox "매출 자료 범위" [ref=f1e136]:
                  - option "합성 범위 전체" [selected]
                  - option "부분 자료"
              - generic [ref=f1e137]:
                - text: 매출 모의 자료 입력
                - textbox "매출 모의 자료 입력" [ref=f1e138]: "[{\"transactionKey\":\"MOCK-ONE-11f12ab0-274c-421a-bde1-61a448624856\",\"transactionAt\":\"2026-10-01T00:00:00.000Z\",\"servicePeriod\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"currency\":\"KRW\",\"gross\":\"100000\",\"discount\":\"10000\",\"refund\":\"15000\",\"recognized\":\"75000\",\"recognitionPolicy\":\"service_period\",\"unit\":\"effective_completion\",\"quantity\":\"100\"}]"
              - generic [ref=f1e139]:
                - text: 매출 인식 기준
                - combobox "매출 인식 기준" [ref=f1e140]:
                  - option "서비스 기간" [selected]
                  - option "현금 수취"
            - button "매출 수집 미리보기 · 서버 초안 저장" [ref=f1e141] [cursor=pointer]
            - button "매출 초안 검증" [disabled] [ref=f1e142]
            - button "검증 매출 자료 확정·정정" [disabled] [ref=f1e143]
            - button "매출 import 폐기 · 고정 자료 유지" [disabled] [ref=f1e144]
            - button "현재 권한으로 매출 자료 다시 조회" [ref=f1e145] [cursor=pointer]
            - generic [ref=f1e146]:
              - paragraph [ref=f1e147]: 매출 import 0f01b8d5-0af9-41dc-9e18-8e390112e2fc · 상태 confirmed · 세대 2 · 원문 hash fc9e6bf96ad8beb1729d7d9d5d1445d13ae5867a40e8dc2892c245d226cc4ee7 · 가정 · 합성 의존
              - paragraph [ref=f1e148]: 검증 hash 91522dda2ef2d7eaa9569beacffafc48b49ebfd9da078c8895e4ddf12000a32f · parser enterprise-revenue-json/1 · 범위 complete · 누락 없음
              - region "매출 모의 자료 행 가로 스크롤" [ref=f1e149]:
                - table "매출 모의 자료 행" [ref=f1e150]:
                  - rowgroup [ref=f1e151]:
                    - row [ref=f1e152]:
                      - columnheader "거래" [ref=f1e153]
                      - columnheader "원매출" [ref=f1e154]
                      - columnheader "할인" [ref=f1e155]
                      - columnheader "환불" [ref=f1e156]
                      - columnheader "인식액" [ref=f1e157]
                      - columnheader "기준" [ref=f1e158]
                  - rowgroup [ref=f1e159]:
                    - row [ref=f1e160]:
                      - rowheader "MOCK-ONE-11f12ab0-274c-421a-bde1-61a448624856" [ref=f1e161]
                      - cell "100000 KRW" [ref=f1e162]
                      - cell "10000" [ref=f1e163]
                      - cell "15000" [ref=f1e164]
                      - cell "75000" [ref=f1e165]
                      - cell "service_period · 100 effective_completion" [ref=f1e166]
            - paragraph [ref=f1e167]: 매출 고정 개정 1ab6eac7-9269-46a7-875b-27b5d925575c · 자료 60110d6c-79a4-4268-844d-84dffedb8256 · 세대 2 · 기준 assumed · 합성 의존 · complete · 누락 없음
            - button "고정 상품·매출 함께 미리보기" [ref=f1e168] [cursor=pointer]
            - generic [ref=f1e169]:
              - paragraph [ref=f1e170]: 상품 고정 개정 9a08c328-2bd9-4d18-9871-3f66fdd6983a · 매출 고정 개정 1ab6eac7-9269-46a7-875b-27b5d925575c · 인식 service_period · 합성 의존
              - paragraph [ref=f1e171]: 매출 가정 집계 75000 KRW · assumed
              - paragraph [ref=f1e172]: 예상 매출 17000000 KRW · 실제 관측 매출 없음
  - button "Open Next.js Dev Tools" [ref=f1e178] [cursor=pointer]
  - alert [ref=f1e182]
```

# Test source

```ts
  39  |     recognitionPolicy: 'service_period',
  40  |     unit: 'effective_completion',
  41  |     quantity: '100',
  42  |   }
  43  |   await panel
  44  |     .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
  45  |     .fill(JSON.stringify([row]))
  46  |   const before = await counts()
  47  |   await panel
  48  |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  49  |     .click()
  50  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  51  |   const afterPreview = await counts()
  52  |   expect(afterPreview.revenue_imports).toBe(before.revenue_imports + 1)
  53  |   expect(afterPreview.revenue_datasets).toBe(before.revenue_datasets)
  54  |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  55  |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  56  |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  57  |   await page.getByRole('button', { name: '매출 확정 취소 · 초안 보존', exact: true }).click()
  58  |   expect((await counts()).revenue_datasets).toBe(before.revenue_datasets)
  59  |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  60  |   await page
  61  |     .getByRole('button', { name: '매출 확정 실행', exact: true })
  62  |     .evaluate((b: HTMLButtonElement) => {
  63  |       b.click()
  64  |       b.click()
  65  |       b.click()
  66  |     })
  67  |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 1')
  68  |   const dataEntity = new URL(page.url()).searchParams.get('productRevenueEntity')!,
  69  |     originalId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  70  |     original = await (
  71  |       await request.get(
  72  |         `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${originalId}`,
  73  |         {
  74  |           headers,
  75  |         },
  76  |       )
  77  |     ).json(),
  78  |     afterConfirm = await counts()
  79  |   expect(afterConfirm.revenue_datasets).toBe(before.revenue_datasets + 1)
  80  |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  81  |   const preview = panel.getByTestId('product-revenue-preview')
  82  |   await expect(preview).toContainText('매출 가정 집계 85000 KRW · assumed')
  83  |   await expect(preview).toContainText('실제 관측 매출 없음')
  84  |   const r = await request.get(
  85  |       `${base}/commercial-plans/${plan.revision.id}/preview?dataMode=demo&revenueRevisionId=${originalId}&recognitionPolicy=service_period`,
  86  |       { headers },
  87  |     ),
  88  |     serverPreview = await r.json()
  89  |   expect(serverPreview.revenue.basis).toBe('assumed')
  90  |   expect(serverPreview.revenue.revenue).toBe('85000')
  91  |   expect(serverPreview.result.observedRevenue).toBeNull()
  92  |   await page.reload()
  93  |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText(originalId)
  94  |   await expect
  95  |     .poll(async () =>
  96  |       JSON.parse(
  97  |         await panel.getByRole('textbox', { name: '매출 모의 자료 입력', exact: true }).inputValue(),
  98  |       ),
  99  |     )
  100 |     .toEqual([row])
  101 |   await panel
  102 |     .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
  103 |     .fill(JSON.stringify([{ ...row, refund: '15000', recognized: '75000' }]))
  104 |   await panel
  105 |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  106 |     .click()
  107 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  108 |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  109 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  110 |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  111 |   await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  112 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 2')
  113 |   const correctedId = new URL(page.url()).searchParams.get('productRevenueDataset')!,
  114 |     corrected = await (
  115 |       await request.get(
  116 |         `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${correctedId}`,
  117 |         {
  118 |           headers,
  119 |         },
  120 |       )
  121 |     ).json()
  122 |   expect(corrected.revision.entityId).toBe(original.revision.entityId)
  123 |   expect(corrected.revision.parentRevisionId).toBe(original.revision.id)
  124 |   expect(corrected.revision.records[0].recognized).toBe('75000')
  125 |   expect(
  126 |     (
  127 |       await (
  128 |         await request.get(
  129 |           `${base}/observations/revenue_dataset/${dataEntity}?dataMode=demo&revisionId=${originalId}`,
  130 |           {
  131 |             headers,
  132 |           },
  133 |         )
  134 |       ).json()
  135 |     ).revision,
  136 |   ).toEqual(original.revision)
  137 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  138 |   await expect(preview).toContainText('매출 가정 집계 75000 KRW · assumed')
> 139 |   await panel.getByLabel('매출 인식 기준', { exact: true }).selectOption('cash_received')
      |                                                       ^ TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
  140 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  141 |   await expect(preview).toContainText('REVENUE_BASIS_MISMATCH')
  142 |   await panel.getByLabel('매출 인식 기준', { exact: true }).selectOption('service_period')
  143 |   await panel.getByLabel('매출 자료 범위', { exact: true }).selectOption('partial')
  144 |   await panel.getByLabel('매출 누락 범위', { exact: true }).fill('MOCK-TWO 누락')
  145 |   await panel
  146 |     .getByRole('textbox', { name: '매출 모의 자료 입력', exact: true })
  147 |     .fill(
  148 |       JSON.stringify([
  149 |         { ...row, transactionKey: `MOCK-PARTIAL-${randomUUID()}`, recognized: '80000' },
  150 |       ]),
  151 |     )
  152 |   await panel
  153 |     .getByRole('button', { name: '매출 수집 미리보기 · 서버 초안 저장', exact: true })
  154 |     .click()
  155 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 preview')
  156 |   await panel.getByRole('button', { name: '매출 초안 검증', exact: true }).click()
  157 |   await expect(panel.getByTestId('product-revenue-import')).toContainText('상태 validated')
  158 |   await panel.getByRole('button', { name: '검증 매출 자료 확정·정정', exact: true }).click()
  159 |   await page.getByRole('button', { name: '매출 확정 실행', exact: true }).click()
  160 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('세대 3')
  161 |   await panel.getByRole('button', { name: '고정 상품·매출 함께 미리보기', exact: true }).click()
  162 |   await expect(preview).toContainText('REVENUE_PARTIAL')
  163 |   await expect(preview).toContainText('실제 관측 매출 없음')
  164 |   await expect(panel.getByTestId('product-revenue-dataset')).toContainText('MOCK-TWO 누락')
  165 |   await page.setViewportSize({ width: 390, height: 844 })
  166 |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  167 |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/product-revenue`
  168 |   await mkdir(out, { recursive: true })
  169 |   await page.screenshot({ path: `${out}/partial-390.png`, fullPage: true })
  170 |   await writeFile(
  171 |     `${out}/proof.json`,
  172 |     JSON.stringify(
  173 |       {
  174 |         scope:
  175 |           'synthetic assumed revenue / actual Next page,TCP production factory,UoW,PGlite; Next API composition wrapper UNRUN',
  176 |         original,
  177 |         corrected,
  178 |         before,
  179 |         afterPreview,
  180 |         afterConfirm,
  181 |         serverPreview,
  182 |         body: await panel.innerText(),
  183 |       },
  184 |       null,
  185 |       2,
  186 |     ),
  187 |   )
  188 | })
  189 | 
```