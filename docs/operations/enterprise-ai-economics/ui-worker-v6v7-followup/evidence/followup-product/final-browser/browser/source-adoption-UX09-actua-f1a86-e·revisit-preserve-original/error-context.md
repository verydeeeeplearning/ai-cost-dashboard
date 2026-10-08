# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: source-adoption.spec.ts >> UX09 actual TCP producer: empty·explicit mapping·preview cancel·single adoption·separate TC freeze·revisit preserve original
- Location: test\e2e\enterprise-ui-v6v7\source-adoption.spec.ts:5:5

# Error details

```
TypeError: Cannot read properties of undefined (reading 'scenario')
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
            - heading "비용·경제성" [level=1] [ref=e47]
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
          - region "공급 후보 고정 계획 원장 채택" [ref=e80]:
            - heading "공급 후보 고정 계획 원장 채택" [level=2] [ref=e81]
            - generic [ref=e85]:
              - strong [ref=e86]: 원래 실행을 보존하는 합성 계획 채택
              - paragraph [ref=e87]: 원래 고정 run과 workload 등록, 비용 경계 및 명시적 기간 연결이 필요합니다. 미리보기는 저장하지 않습니다. 채택은 새 원장과 근거를 만들며 TC 고정·선택·승인·지급은 별도 행동입니다.
            - generic [ref=e88]:
              - generic [ref=e89]:
                - text: 채택 원천 run ID
                - textbox "채택 원천 run ID" [ref=e90]: 46ce6f39-086a-4135-a84f-31b36651920d
              - generic [ref=e91]:
                - text: 채택 원장 경계 ID
                - textbox "채택 원장 경계 ID" [ref=e92]: d1f1711b-986b-4953-a4b6-73e547c7e798
              - generic [ref=e93]:
                - text: 고정 공급 선택
                - combobox "고정 공급 선택" [ref=e94]:
                  - option "선택 공급 후보" [selected]
                  - option "기준 공급 후보"
              - generic [ref=e95]:
                - text: 채택 기간 ID · 쉼표 구분
                - textbox "채택 기간 ID · 쉼표 구분" [ref=e96]: Y1
              - generic [ref=e97]:
                - text: 명시적 기간 연결 JSON
                - textbox "명시적 기간 연결 JSON" [ref=e98]: "[{\"periodId\":\"Y1\",\"nativeMonths\":\"12\",\"servicePeriod\":{\"start\":\"2026-01-01T00:00:00Z\",\"end\":\"2027-01-01T00:00:00Z\",\"timeZone\":\"UTC\"},\"cashDate\":null,\"mappingPolicy\":\"explicit_assumption\",\"mappingReason\":\"원래 합성 계획의 명시적 연간 비용 연결 가정\"},{\"periodId\":\"Y2\",\"nativeMonths\":\"12\",\"servicePeriod\":{\"start\":\"2026-01-01T00:00:00Z\",\"end\":\"2027-01-01T00:00:00Z\",\"timeZone\":\"UTC\"},\"cashDate\":null,\"mappingPolicy\":\"explicit_assumption\",\"mappingReason\":\"원래 합성 계획의 명시적 연간 비용 연결 가정\"},{\"periodId\":\"Y3\",\"nativeMonths\":\"12\",\"servicePeriod\":{\"start\":\"2026-01-01T00:00:00Z\",\"end\":\"2027-01-01T00:00:00Z\",\"timeZone\":\"UTC\"},\"cashDate\":null,\"mappingPolicy\":\"explicit_assumption\",\"mappingReason\":\"원래 합성 계획의 명시적 연간 비용 연결 가정\"}]"
            - button "고정 원천 채택 미리보기" [ref=e99] [cursor=pointer]
            - button "새 계획 원장 채택" [disabled] [ref=e100]
            - button "현재 권한으로 채택 근거·TC 다시 조회" [ref=e101] [cursor=pointer]
            - generic [ref=e102]:
              - paragraph [ref=e103]: 고정 원천 증명 6232c8be-5db2-4257-8780-0e19e0219d67 · 원래 run 46ce6f39-086a-4135-a84f-31b36651920d · 고정 가격 2026-06-workbook · 선택 selected · 합성 의존
              - paragraph [ref=e104]: 원문 입력 해시 aaa337b4f8d8d0d1dbb08fcf17a76ef2d1485d2727e2874cfb901eafdf5ef444 · 결과 해시 790e23ace52d298a3aa160e8bf79cdfe1bbcc8060d4f91694f95a43c68c349b7 · 원천 증명 해시 9d045d7136f57c5eb504694867b67fb4b62e0b1404d6516d3ce513ede1f30f04
              - paragraph [ref=e105]: 공유비는 미배부로 유지하며 같은 원천 행을 직접비에 다시 더하지 않습니다.
            - paragraph [ref=e106]: 새 계획 원장 8c4f1de6-737c-4155-8e82-f7376e8c07d6 · 고정 개정 091bfbc5-b857-4b4c-9c5c-8e65e8a0b478 · 세대 1 · TC 고정 전
            - button "채택 원장 TC 미리보기" [ref=e107] [cursor=pointer]
            - button "채택 원장 새 TC 고정" [disabled] [ref=e108]
            - generic [ref=e109]:
              - paragraph [ref=e110]: 채택 TC run 75e32ecf-5d8f-4e56-94da-a37bc5ba6a5c · 지문 a6c49d35c8e444717b76d4eda5d457bec44c552cbfb18d711f3825a9b5cad269 · 현재 접근 available
              - paragraph [ref=e111]: 비용 기준 period_cost · 포함 범위 부분 · 누락 9개 · 합성 의존 있음
              - paragraph [ref=e112]: 총비용 미산정 · LEDGER_INPUTS_MISSING · 확인 부분 72,836.064 USD
              - paragraph [ref=e113]: 고정 기간 TCA 분자 / Goodput 분모 · 같은 고정 정의·기간의 유효 결과당 비용
              - paragraph [ref=e114]: Goodput unknown · OUTCOME_NOT_MEASURED
              - paragraph [ref=e115]: 유효 결과당 단가 미산정 · OUTCOME_NOT_MEASURED
              - paragraph [ref=e116]: 미배분 33,638.4 USD · 실현 절감 주장 불가
              - button "총비용 근거 상세" [ref=e117] [cursor=pointer]
              - region "서버 고정 TC 비용 행 가로 스크롤" [ref=e118]:
                - table "서버 고정 TC 비용 행" [ref=e119]:
                  - rowgroup [ref=e120]:
                    - row [ref=e121]:
                      - columnheader "고정 행" [ref=e122]
                      - columnheader "비용" [ref=e123]
                      - columnheader "총비용 포함" [ref=e124]
                      - columnheader "근거" [ref=e125]
                  - rowgroup [ref=e126]:
                    - row [ref=e127]:
                      - rowheader "legacy:b082fb3ffb1403e0efa3e07aa6685fdc795672b75dbf91efe0503d91451f5b49 9dc76aa5-d0d8-441c-ae1a-f0ae214a3e26" [ref=e128]: legacy:b082fb3ffb1403e0efa3e07aa6685fdc795672b75dbf91efe0503d91451f5b499dc76aa5-d0d8-441c-ae1a-f0ae214a3e26
                      - cell "4,460.544 USD" [ref=e129]
                      - cell "포함" [ref=e130]
                      - cell [ref=e131]:
                        - button "근거 상세 · legacy:b082fb3ffb1403e0efa3e07aa6685fdc795672b75dbf91efe0503d91451f5b49" [ref=e132] [cursor=pointer]
                    - row [ref=e133]:
                      - rowheader "legacy:debe3c50665f3740e02fae6a225d5fd13a8a7a84fe8742430a05ef96723999d7 16b51229-9eee-410c-b2b0-add01b2a4bda" [ref=e134]: legacy:debe3c50665f3740e02fae6a225d5fd13a8a7a84fe8742430a05ef96723999d716b51229-9eee-410c-b2b0-add01b2a4bda
                      - cell "10,977.12 USD" [ref=e135]
                      - cell "포함" [ref=e136]
                      - cell [ref=e137]:
                        - button "근거 상세 · legacy:debe3c50665f3740e02fae6a225d5fd13a8a7a84fe8742430a05ef96723999d7" [ref=e138] [cursor=pointer]
                    - row [ref=e139]:
                      - rowheader "legacy:eb08f086c21dc2a6d1b32743e786d29987dcf35f407d95843ed2529a64478cd2 1c993098-bfd8-4505-8c0b-d1e83cc440a5" [ref=e140]: legacy:eb08f086c21dc2a6d1b32743e786d29987dcf35f407d95843ed2529a64478cd21c993098-bfd8-4505-8c0b-d1e83cc440a5
                      - cell "23,760 USD" [ref=e141]
                      - cell "포함" [ref=e142]
                      - cell [ref=e143]:
                        - button "근거 상세 · legacy:eb08f086c21dc2a6d1b32743e786d29987dcf35f407d95843ed2529a64478cd2" [ref=e144] [cursor=pointer]
                    - row [ref=e145]:
                      - rowheader "legacy:4fc769342d43d0cc4d7f216db62b7cd71d0315b36662161d02bb8491fac3ea29 4326c5f1-c086-48b1-96d1-e5a8728172d7" [ref=e146]: legacy:4fc769342d43d0cc4d7f216db62b7cd71d0315b36662161d02bb8491fac3ea294326c5f1-c086-48b1-96d1-e5a8728172d7
                      - cell "33,638.4 USD" [ref=e147]
                      - cell "포함" [ref=e148]
                      - cell [ref=e149]:
                        - button "근거 상세 · legacy:4fc769342d43d0cc4d7f216db62b7cd71d0315b36662161d02bb8491fac3ea29" [ref=e150] [cursor=pointer]
              - generic [ref=e154]:
                - strong [ref=e155]: 미확인 비용 확인 필요
                - paragraph [ref=e156]: category.ai_seats, category.facility_energy, category.data_search, category.platform, category.personnel, category.security_controls, category.model_development, category.change_management, category.maintenance_support. 확인 부분은 전체 TCA가 아닙니다.
          - region "서버 비용 가정 원장 편집" [ref=e157]:
            - heading "서버 비용 가정 원장 편집" [level=2] [ref=e158]
            - generic [ref=e162]:
              - strong [ref=e163]: 수동 가정 · 합성 원장
              - paragraph [ref=e164]: 입력 금액은 합성 가정으로 저장합니다. 다른 포함 분류의 누락 비용을 0으로 확정하지 않습니다. 원장 정정은 이전 고정 TC 결과를 변경하지 않습니다.
            - generic [ref=e165]:
              - generic [ref=e169]:
                - strong [ref=e170]: 일부 비용 확인
                - paragraph [ref=e171]: 확인 비용 1행 · 남은 포함 분류 10개. 미확인과 적용 불가를 0원으로 바꾸지 않습니다.
              - generic [ref=e172]:
                - button "비용 가정 입력" [disabled] [ref=e173]
                - button "남은 비용 가정 입력" [ref=e174] [cursor=pointer]
                - button "비용 가정 수정" [disabled] [ref=e175]
              - group [ref=e176]:
                - generic "비용 포함 분류와 기간 편집" [ref=e177]
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
              - group "월간 API · manual-api-assumption" [ref=e178]:
                - generic [ref=e180]:
                  - text: 비용 상태 · 월간 API
                  - combobox "비용 상태 · 월간 API" [ref=e181]:
                    - option "금액 확인 · 합성 가정" [selected]
                    - option "미확인"
                    - option "적용 불가"
                - generic [ref=e182]:
                  - text: 월간 API 비용 가정
                  - textbox "월간 API 비용 가정" [ref=e183]: "5000000"
                - generic [ref=e184]:
                  - checkbox "수량·단가 입력 · 월간 API" [ref=e185]
                  - text: 수량·단가 입력 · 월간 API
                - generic [ref=e186]:
                  - text: 서비스 시작 · 월간 API
                  - textbox "서비스 시작 · 월간 API" [ref=e187]: 2026-10-01T00:00:00.000Z
                - generic [ref=e188]:
                  - text: 서비스 종료 · 월간 API
                  - textbox "서비스 종료 · 월간 API" [ref=e189]: 2026-11-01T00:00:00.000Z
                - generic [ref=e190]:
                  - text: 인식 정책 · 월간 API
                  - combobox "인식 정책 · 월간 API" [ref=e191]:
                    - option "명시한 서비스 기간 원금" [selected]
                    - option "월 균등 배분"
                    - option "일 균등 배분"
                - generic [ref=e192]:
                  - text: 비용 가정 설명
                  - textbox "비용 가정 설명" [ref=e193]: 합성 문의 API 월간 비용 가정
                - generic [ref=e194]:
                  - text: 담당 역할 · 월간 API
                  - textbox "담당 역할 · 월간 API" [ref=e195]: finance
                - generic [ref=e196]:
                  - text: 총비용 포함 · 월간 API
                  - combobox "총비용 포함 · 월간 API" [ref=e197]:
                    - option "별도 합산" [selected]
                    - option "제외"
                    - option "포함 미확인"
                    - option "다른 행에 포함"
                    - option "배부 분해"
                - paragraph [ref=e198]: 원통화 KRW · 담당 finance · period_cost · 합성 가정 · unallocated
              - generic [ref=e199]:
                - text: 추가 비용 분류
                - combobox "추가 비용 분류" [ref=e200]:
                  - option "월간 API"
                  - option "AI 좌석"
                  - option "컴퓨팅"
                  - option "시설·전력"
                  - option "데이터·검색"
                  - option "플랫폼"
                  - option "인력" [selected]
                  - option "보안·통제"
                  - option "모델 개발"
                  - option "교육비"
                  - option "유지·지원"
              - button "비용 행 추가" [ref=e201] [cursor=pointer]
              - generic [ref=e202]:
                - button "비용 가정 원장 개정 저장" [ref=e203] [cursor=pointer]
                - button "비용 초안 초기화" [ref=e204] [cursor=pointer]
                - button "초안 되돌리기" [disabled] [ref=e205]
            - button "현재 권한으로 비용 원장 다시 조회" [ref=e206] [cursor=pointer]
          - region "서버 고정 TC 검토" [ref=e207]:
            - heading "서버 고정 TC 검토" [level=2] [ref=e208]
            - generic [ref=e212]:
              - strong [ref=e213]: 합성 입력 · 실제 로컬 HTTP·DB 저장
              - paragraph [ref=e214]: 고정 원장과 근거 개정을 서버에서 확인합니다. 고객 청구·실제 절감액으로 해석하지 않습니다.
            - generic [ref=e215]:
              - text: TC 검토 이름
              - textbox "TC 검토 이름" [ref=e216]: synthetic-set
            - generic [ref=e217]:
              - text: 예상 유효 결과
              - textbox "예상 유효 결과" [ref=e218]
            - generic [ref=e219]:
              - checkbox "같은 합성 코호트의 결과 정의·기간 완료 확인" [checked] [ref=e220]
              - text: 같은 합성 코호트의 결과 정의·기간 완료 확인
            - paragraph [ref=e221]: 결과 정의 00000000-0000-4000-8000-000000001002 · 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · cohort-1 · item · 공동 품질·SLO 합성 가정
            - generic [ref=e222]:
              - button "서버 TC 미리보기" [ref=e223] [cursor=pointer]
              - button "서버 TC 고정 저장" [disabled] [ref=e224]
            - generic [ref=e225]:
              - text: 저장 TC 실행 ID
              - textbox "저장 TC 실행 ID" [ref=e226]
            - button "서버 TC 실행 조회" [disabled] [ref=e227]
  - button "Open Next.js Dev Tools" [ref=e233] [cursor=pointer]
  - alert [ref=e237]
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | const headers = { Authorization: 'Bearer synthetic-session' },
  4   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
  5   | test('UX09 actual TCP producer: empty·explicit mapping·preview cancel·single adoption·separate TC freeze·revisit preserve original', async ({
  6   |   page,
  7   |   request,
  8   | }) => {
  9   |   const seed = await (await request.get('/__ui-fixture/legacy-seed')).json(),
  10  |     before = await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()
  11  |   await page.goto('/enterprise/synthetic-server/screens/economics')
  12  |   const panel = page.getByRole('region', { name: '공급 후보 고정 계획 원장 채택' })
  13  |   await expect(panel.getByRole('button', { name: '새 계획 원장 채택', exact: true })).toBeDisabled()
  14  |   await expect(
  15  |     panel.getByRole('button', { name: '고정 원천 채택 미리보기', exact: true }),
  16  |   ).toBeDisabled()
  17  |   await panel.getByLabel('채택 원천 run ID').fill(seed.sourceRunId)
  18  |   await panel.getByLabel('채택 원장 경계 ID').fill(seed.boundaryRevisionId)
  19  |   await panel.getByLabel('명시적 기간 연결 JSON').fill(JSON.stringify(seed.periods))
  20  |   await panel.getByLabel('채택 기간 ID · 쉼표 구분').fill(seed.periodIds.join(','))
  21  |   await panel.getByRole('button', { name: '고정 원천 채택 미리보기', exact: true }).click()
  22  |   await expect(panel.getByTestId('legacy-adoption-preview')).toBeVisible()
  23  |   expect(await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()).toEqual(
  24  |     before,
  25  |   )
  26  |   await panel.getByRole('button', { name: '새 계획 원장 채택', exact: true }).click()
  27  |   await page.getByRole('button', { name: '채택 확인 취소', exact: true }).click()
  28  |   expect(await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()).toEqual(
  29  |     before,
  30  |   )
  31  |   await panel.getByRole('button', { name: '새 계획 원장 채택', exact: true }).click()
  32  |   await page
  33  |     .getByRole('button', { name: '채택 확인 실행', exact: true })
  34  |     .evaluate((b: HTMLButtonElement) => {
  35  |       b.click()
  36  |       b.click()
  37  |       b.click()
  38  |     })
  39  |   await expect(panel.getByTestId('legacy-adoption-saved')).toBeVisible()
  40  |   const after = await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()
  41  |   expect(after.counts.proofs).toBe(before.counts.proofs + 1)
  42  |   expect(after.counts.ledgers).toBe(before.counts.ledgers + 1)
  43  |   expect(after.counts.audit).toBe(before.counts.audit + 1)
  44  |   expect(after.counts.tca).toBe(before.counts.tca)
  45  |   expect(after.original).toEqual(before.original)
  46  |   const projection = new URL(page.url()).searchParams.get('legacyProjection')!
  47  |   const proofResponse = await request.get(
  48  |     `${base}/legacy-plan-projections/${projection}?dataMode=demo`,
  49  |     { headers },
  50  |   )
  51  |   expect(proofResponse.status()).toBe(200)
  52  |   expect(proofResponse.headers()['cache-control']).toContain('no-store')
  53  |   const proof = await proofResponse.json()
  54  |   expect(proof.sourceRunId).toBe(seed.sourceRunId)
  55  |   expect(proof.syntheticDependency).toBe(true)
  56  |   await panel.getByRole('button', { name: '채택 원장 TC 미리보기', exact: true }).click()
  57  |   await expect(
  58  |     panel.getByLabel('채택 원장 TC 미리보기').getByTestId('tc-preview-total'),
  59  |   ).toBeVisible()
  60  |   await panel.getByRole('button', { name: '채택 원장 새 TC 고정', exact: true }).click()
  61  |   await page
  62  |     .getByRole('button', { name: '채택 확인 실행', exact: true })
  63  |     .evaluate((b: HTMLButtonElement) => {
  64  |       b.click()
  65  |       b.click()
  66  |     })
  67  |   await expect(panel.getByTestId('legacy-adoption-fixed')).toBeVisible()
  68  |   const frozen = await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()
  69  |   expect(frozen.counts.tca).toBe(after.counts.tca + 1)
  70  |   expect(frozen.counts.proofs).toBe(after.counts.proofs)
  71  |   expect(frozen.original).toEqual(before.original)
  72  |   const run = new URL(page.url()).searchParams.get('legacyTcaRun')!,
  73  |     old = await (
  74  |       await request.get(`${base}/tca-evaluations/${run}?dataMode=demo`, { headers })
  75  |     ).json()
  76  |   const ledgerId = new URL(page.url()).searchParams.get('legacyLedger')!,
  77  |     ledgerRead = await request.get(
> 78  |       `${base}/tca-ledgers/${ledgerId}?dataMode=demo&revisionId=${old.document.scenario.tca.ledgerRevisionId}`,
      |                                                                                ^ TypeError: Cannot read properties of undefined (reading 'scenario')
  79  |       { headers },
  80  |     )
  81  |   expect(ledgerRead.status()).toBe(200)
  82  |   const ledger = await ledgerRead.json(),
  83  |     sourceLines = ledger.revision.lines.filter(
  84  |       (line: { sourceProjection?: unknown }) => line.sourceProjection,
  85  |     ),
  86  |     fixedPanel = panel.getByTestId('legacy-adoption-fixed'),
  87  |     detailButton = fixedPanel.getByRole('button', { name: '총비용 근거 상세', exact: true }),
  88  |     drawer = page.getByRole('dialog', { name: '고정 비용 근거 상세' })
  89  |   expect(sourceLines.length).toBeGreaterThan(0)
  90  |   await detailButton.click()
  91  |   await expect(drawer).toContainText(`원장 ID ${ledgerId}`)
  92  |   await expect(drawer).toContainText(`고정 원천 증명 ${projection}`)
  93  |   for (const line of sourceLines)
  94  |     await expect(drawer).toContainText(`원천 행 ${line.sourceProjection.rowKey}`)
  95  |   await page.keyboard.press('Escape')
  96  |   await expect(detailButton).toBeFocused()
  97  |   await page.setViewportSize({ width: 390, height: 844 })
  98  |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  99  |   await page.reload()
  100 |   await expect(panel.getByTestId('legacy-adoption-proof')).toContainText(projection)
  101 |   await expect(panel.getByTestId('legacy-adoption-fixed')).toContainText(old.fingerprint)
  102 |   await detailButton.click()
  103 |   await expect(drawer).toContainText(`원장 ID ${ledgerId}`)
  104 |   await expect(drawer).toContainText(`고정 원천 증명 ${projection}`)
  105 |   await page.keyboard.press('Escape')
  106 |   await page.goto('/enterprise/synthetic-server/screens/service')
  107 |   await page.goBack()
  108 |   await expect(panel.getByTestId('legacy-adoption-fixed')).toContainText(old.fingerprint)
  109 |   const read = await (
  110 |     await request.get(`${base}/legacy-plan-projections/${projection}?dataMode=demo`, { headers })
  111 |   ).json()
  112 |   expect(read).toEqual(proof)
  113 |   const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/source-adoption`
  114 |   await mkdir(output, { recursive: true })
  115 |   await page.screenshot({ path: `${output}/revisit-390.png`, fullPage: true })
  116 |   await writeFile(
  117 |     `${output}/proof.json`,
  118 |     JSON.stringify(
  119 |       {
  120 |         scope:
  121 |           'synthetic actor / actual Next page + TCP production factory + PGlite; Next API composition wrapper UNRUN',
  122 |         seed,
  123 |         before,
  124 |         after,
  125 |         frozen,
  126 |         proof,
  127 |         run,
  128 |         fingerprint: old.fingerprint,
  129 |         ledgerId,
  130 |         sourceLineage: sourceLines.map((line: { id: string; sourceProjection: unknown }) => ({
  131 |           id: line.id,
  132 |           sourceProjection: line.sourceProjection,
  133 |         })),
  134 |         body: await panel.innerText(),
  135 |       },
  136 |       null,
  137 |       2,
  138 |     ),
  139 |   )
  140 | })
  141 | 
```