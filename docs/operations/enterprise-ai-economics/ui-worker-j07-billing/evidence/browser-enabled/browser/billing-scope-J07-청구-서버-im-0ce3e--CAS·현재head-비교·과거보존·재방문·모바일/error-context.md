# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: billing-scope.spec.ts >> J07 청구 서버 import·명시정정·mapping CAS·현재head 비교·과거보존·재방문·모바일
- Location: test\e2e\enterprise-ui-v6v7\billing-scope.spec.ts:49:5

# Error details

```
TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
Call log:
  - waiting for getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByLabel('고정 합성 청구 원문', { exact: true })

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
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
        - link "업무·안건" [ref=f1e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
        - link "대안·비용" [ref=f1e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
        - link "자원·계약" [ref=f1e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
        - link "투자·승인" [ref=f1e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
        - link "실적·근거" [ref=f1e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
      - button "메뉴 접기" [expanded] [ref=f1e39] [cursor=pointer]
    - generic [ref=f1e43]:
      - banner [ref=f1e44]:
        - generic [ref=f1e45]:
          - generic [ref=f1e46]:
            - heading "실적 정정" [level=1] [ref=f1e47]
            - generic [ref=f1e48]: 합성 시연 데이터
          - paragraph [ref=f1e49]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=f1e50]:
            - generic [ref=f1e51]:
              - term [ref=f1e52]: 조직
              - definition [ref=f1e53]: 00000000-0000-4000-8000-000000000201
            - generic [ref=f1e54]:
              - term [ref=f1e55]: 업무
              - definition [ref=f1e56]: 월간 합성 문의 업무 · 207d6843-cac4-4045-8b9f-38684be122d6
            - generic [ref=f1e57]:
              - term [ref=f1e58]: 기간
              - definition [ref=f1e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=f1e60]:
              - term [ref=f1e61]: 기준 대안
              - definition [ref=f1e62]: 10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
        - generic [ref=f1e63]:
          - generic [ref=f1e64]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=f1e65]:
              - option "현금 기준"
              - option "기간 비용 기준" [selected]
            - generic [ref=f1e66]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=f1e67]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=f1e68]:
              - option "KRW" [selected]
        - generic [ref=f1e69]: 편집 중
        - button "검토안 고정" [disabled] [ref=f1e72]
        - generic [ref=f1e73]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f1e74]:
        - generic [ref=f1e75]:
          - generic [ref=f1e79]:
            - strong [ref=f1e80]: 전용 로컬 서버 저장
            - paragraph [ref=f1e81]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f1e82]:
            - link "업무·검토 요약" [ref=f1e83] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "대안 비교" [ref=f1e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "업무 정의·요구 조건" [ref=f1e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "비용·경제성" [ref=f1e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "운영 공수·수요·재투입" [ref=f1e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "공유 자원" [ref=f1e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "계약 조건" [ref=f1e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "투자 조합" [ref=f1e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "고정 검토·선택" [ref=f1e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "실적 정정" [ref=f1e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
            - link "상품 조건" [ref=f1e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=78d21e48-4dc7-4c13-ad36-6f210b758a2a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=10f705ed-3f7f-8fa5-8dcf-20673ae2f33a
          - generic [ref=f1e94]:
            - generic [ref=f1e98]:
              - strong [ref=f1e99]: 전용 로컬 HTTP·격리 DB
              - paragraph [ref=f1e100]: 기존 typed handler와 현재 DB 권한을 사용하는 합성 시험입니다. 실제 고객 연동·Clerk 로그인·운영 DB 검증은 포함하지 않습니다.
            - link "11개 합성 시연 화면 열기" [ref=f1e101] [cursor=pointer]:
              - /url: /enterprise/demo
            - navigation "상세 보기" [ref=f1e102]:
              - button "TC 고정" [ref=f1e103] [cursor=pointer]
              - button "실적·경제성" [ref=f1e104] [cursor=pointer]
            - region "합성 청구 · 제한범위 비교" [ref=f1e105]:
              - heading "합성 청구 · 제한범위 비교" [level=2] [ref=f1e106]
              - generic [ref=f1e110]:
                - strong [ref=f1e111]: 선택한 API 비용 · 전체 절감액 미산정
                - paragraph [ref=f1e112]: 서버 고정 합성 CSV를 미리보기·확정하고 명시한 원장 행과 비교합니다. 내부 공수·품질 실적은 아래의 별도 입력 흐름이며, 같은 범위의 성과·편익 참조가 연결되기 전에는 미확인입니다. 고객 파일과 공급업체 계정은 연결하지 않습니다.
              - generic [ref=f1e113]:
                - text: 고정 합성 청구 원문
                - combobox "고정 합성 청구 원문" [ref=f1e114]:
                  - option "B-CASH-BASE" [selected]
                  - option "B-CASH-CORRECTED"
                  - option "B-CASH-PARTIAL"
                  - option "B-CASH-TAX-CREDIT"
              - paragraph [ref=f1e115]: openai · enterprise-demo-account · 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · invoiced_cost · 합성 원문 SHA a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9 · parser billing-csv/1 / 93bfcbfc41f810e6acf10f27ae073d8a7bce6fb8a1c375d402e13996a82a4003
              - button "청구 미리보기 저장 확인" [ref=f1e116] [cursor=pointer]
              - button "현재 권한으로 청구 다시 조회" [ref=f1e117] [cursor=pointer]
              - generic [ref=f1e118]:
                - paragraph [ref=f1e119]: 청구 import 75055552-2583-45f4-9bdd-fb18e86b7b73 · confirmed · complete · 원문 a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9
                - region "서버 합성 청구 원열 가로 스크롤" [ref=f1e120]:
                  - table "서버 합성 청구 원열" [ref=f1e121]:
                    - rowgroup [ref=f1e122]:
                      - row [ref=f1e123]:
                        - columnheader "행" [ref=f1e124]
                        - columnheader "원천 ID" [ref=f1e125]
                        - columnheader "금액" [ref=f1e126]
                        - columnheader "통화" [ref=f1e127]
                        - columnheader "구성" [ref=f1e128]
                        - columnheader "문제" [ref=f1e129]
                    - rowgroup [ref=f1e130]:
                      - row [ref=f1e131]:
                        - rowheader "2" [ref=f1e132]
                        - cell "synthetic-invoice-1" [ref=f1e133]
                        - cell "25" [ref=f1e134]
                        - cell "USD" [ref=f1e135]
                        - cell "charge" [ref=f1e136]
                        - cell "없음" [ref=f1e137]
                - paragraph [ref=f1e138]: 현재 겹치는 배치 없음 · 기존 완전자료 false
                - generic [ref=f1e139]:
                  - checkbox "현재 청구 배치 대체를 명시합니다" [ref=f1e140]
                  - text: 현재 청구 배치 대체를 명시합니다
                - button "청구 확정·정정 확인" [disabled] [ref=f1e141]
              - generic [ref=f1e142]:
                - paragraph [ref=f1e143]: 고정 비교 범위 3cbdbd07-8198-48b9-88cc-5c081ec90c42 · 개정 4e6c9907-15b6-487c-8896-a653d3b2b987 · generation 1 · hash 510cb956a69369452a872cf432298fdc3c4fc3b2673088122f9aff94bfa406ae
                - paragraph [ref=f1e144]: 업무 8d5669c9-c278-43f1-a473-256b346696cf · 기간 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · USD · period_cost · charge
                - paragraph [ref=f1e145]: 원장 99ea6081-a2b8-4080-92d4-2f4d46b87f64 · 경계 c821a061-1f5c-4711-b433-9941084c2d55 · 정의 2fcccd41-7bf8-48d9-8532-870f0ba90362 · 선택 비용행 cd229973-0e8b-49e1-8335-94e952eae11d
                - generic [ref=f1e146]:
                  - text: 청구 비교 연결
                  - combobox "청구 비교 연결" [ref=f1e147]:
                    - option "선택 비용만" [selected]
                    - option "같은 범위의 성과·편익 확인"
                - button "선택 범위 청구 비교 새 조회" [ref=f1e148] [cursor=pointer]
                - button "이전 고정 청구 범위 조회" [ref=f1e149] [cursor=pointer]
              - generic [ref=f1e150]:
                - paragraph [ref=f1e151]: 현재 비교 fingerprint 0f208a22165955c570dac02b688fc10ad3a5a607c42a9a2950434aaa54607e64 · synthetic · 현재 청구 75055552-2583-45f4-9bdd-fb18e86b7b73
                - paragraph [ref=f1e152]: 계획 API 비용 25 USD · 같은 범위 청구 25 USD · 비용 차이 0 USD
                - paragraph [ref=f1e153]: 전체 TCA false · 전체 절감액 미산정 · saving null
                - paragraph [ref=f1e154]: 성과·편익 연결 unknown · OUTCOME_VALUE_NOT_SELECTED · 실현 ROI 미산정 · OUTCOME_VALUE_NOT_SELECTED
                - paragraph [ref=f1e155]: 차이 설명 unknown · COUNTERFACTUAL_MISSING · 인과 효과 미확인
                - group [ref=f1e156]:
                  - generic "고정 원문·파서·업무 매핑 근거" [ref=f1e157]
            - region "내부 자료 없는 합성 측정 계획" [ref=f1e158]:
              - heading "내부 자료 없는 합성 측정 계획" [level=2] [ref=f1e159]
              - generic [ref=f1e163]:
                - strong [ref=f1e164]: 브라우저 시연 계획
                - paragraph [ref=f1e165]: 내부 실적이 없어도 담당·첫 확인일·확인 임계값을 기록합니다. 서버 관측·승인·실현 ROI가 아닙니다.
              - generic [ref=f1e166]:
                - text: 첫 확인일
                - textbox "첫 확인일" [ref=f1e167]
              - generic [ref=f1e168]:
                - text: 자료 담당 역할
                - textbox "자료 담당 역할" [ref=f1e169]
              - generic [ref=f1e170]:
                - text: 필수 품질 확인 임계값
                - textbox "필수 품질 확인 임계값" [ref=f1e171]
              - generic [ref=f1e172]:
                - text: 유효 결과당 최대 비용 임계값
                - textbox "유효 결과당 최대 비용 임계값" [ref=f1e173]
              - button "합성 측정 계획 저장" [disabled] [ref=f1e174]
            - region "서버 실적 확인·정정" [ref=f1e175]:
              - heading "서버 실적 확인·정정" [level=2] [ref=f1e176]
              - generic [ref=f1e180]:
                - strong [ref=f1e181]: 합성 실적 · 서버 고정 개정
                - paragraph [ref=f1e182]: 미리보기·검증·확정은 각각 저장 단계입니다. 정정은 새 import와 같은 dataset의 현재 개정·generation으로 저장합니다.
              - generic [ref=f1e183]:
                - text: 실적 종류
                - combobox "실적 종류" [ref=f1e184]:
                  - option "결과 완료" [selected]
                  - option "품질 · 공동 판정"
                  - option "공수 · 원단위 시간"
                  - option "청구 · 위의 고정 합성 CSV 경로 이용" [disabled]
              - button "같은 종류의 합성 실적 예시 불러오기" [ref=f1e185] [cursor=pointer]
              - generic [ref=f1e186]:
                - text: 실적 JSON 입력
                - textbox "실적 JSON 입력" [ref=f1e187]: "[{\"kind\":\"outcome\",\"evaluationStage\":\"joint_quality_slo\",\"sourceRecordKey\":\"cross-0\",\"serviceId\":\"00000000-0000-4000-8000-000000001001\",\"definitionRevisionId\":\"00000000-0000-4000-8000-000000001002\",\"populationId\":\"cohort-1\",\"period\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"occurredAt\":\"2026-10-31T00:00:00.000Z\",\"outcomeId\":\"cross-0\",\"attemptNo\":1,\"status\":\"accepted\",\"qualityPassed\":true,\"sloPassed\":true,\"jointBasis\":\"direct_joint\",\"acceptedDraft\":false}]"
              - generic [ref=f1e188]:
                - text: 실적 코호트 ID
                - textbox "실적 코호트 ID" [ref=f1e189]: cohort-1
              - paragraph [ref=f1e190]: 같은 업무·정의·기간·코호트의 확정 실적은 기존 dataset을 조회한 뒤 정정합니다.
              - generic [ref=f1e191]:
                - text: 합성 실적 파일
                - button "합성 실적 파일" [ref=f1e192]
              - paragraph [ref=f1e193]: "선택 파일: 합성 실적 기본 파일 · 합성 JSON 실적 원천 · CSV parser 연결은 별도 검증 범위"
              - generic [ref=f1e194]:
                - button "서버 실적 미리보기 저장" [ref=f1e195] [cursor=pointer]
                - button "서버 실적 검증" [disabled] [ref=f1e196]
                - button "서버 실적 확정 확인" [disabled] [ref=f1e197]
                - button "서버 import 반려" [disabled] [ref=f1e198]
  - button "Open Next.js Dev Tools" [ref=f1e204] [cursor=pointer]
  - alert [ref=f1e208]
```

# Test source

```ts
  38  |         status: 422,
  39  |         transport: (await stats(request)).journal.filter((x: { path: string }) =>
  40  |           x.path.includes('/billing-'),
  41  |         ),
  42  |         writer: 'defaultfalse; isolatedprocess only',
  43  |       },
  44  |       null,
  45  |       2,
  46  |     ) + '\n',
  47  |   )
  48  | })
  49  | test('J07 청구 서버 import·명시정정·mapping CAS·현재head 비교·과거보존·재방문·모바일', async ({
  50  |   page,
  51  |   request,
  52  | }) => {
  53  |   test.skip(disabled, 'writer 활성 합성 process')
  54  |   test.setTimeout(300000)
  55  |   await mkdir(output, { recursive: true })
  56  |   const before = await stats(request),
  57  |     oldRun = before.initialRunId,
  58  |     oldPath = `${base}/tca-evaluations/${oldRun}?dataMode=demo`,
  59  |     old = await (await request.get(oldPath, { headers })).json(),
  60  |     network: { path: string; key: string | null; body: unknown }[] = []
  61  |   page.on('request', (r) => {
  62  |     if (r.method() === 'POST' && r.url().includes('/billing'))
  63  |       network.push({
  64  |         path: new URL(r.url()).pathname,
  65  |         key: r.headers()['idempotency-key'] ?? null,
  66  |         body: r.postDataJSON(),
  67  |       })
  68  |   })
  69  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  70  |   const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }),
  71  |     open = panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  72  |     save = page.getByRole('button', { name: '청구 단계 저장', exact: true })
  73  |   await expect(open).toBeEnabled()
  74  |   await open.click()
  75  |   await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  76  |   expect((await stats(request)).counts).toEqual(before.counts)
  77  |   await open.click()
  78  |   await save.evaluate((el: HTMLButtonElement) => {
  79  |     el.click()
  80  |     el.click()
  81  |     el.click()
  82  |   })
  83  |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  84  |   expect(network.filter((n) => n.path.endsWith('billing-demo-imports'))).toHaveLength(1)
  85  |   const initialImport = await page.evaluate(() =>
  86  |     sessionStorage.getItem('enterprise-server-ref:billingImport'),
  87  |   )
  88  |   const initialPreview = await (
  89  |     await request.get(`/api/billing/imports/${initialImport}`, { headers })
  90  |   ).json()
  91  |   expect(initialPreview.import.totals).toBeDefined()
  92  |   expect((await stats(request)).counts.billing_imports).toBe(before.counts.billing_imports + 1)
  93  |   expect((await stats(request)).counts.billing_admissions).toBe(
  94  |     before.counts.billing_admissions + 1,
  95  |   )
  96  |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  97  |   await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  98  |   expect((await stats(request)).counts.billing_heads).toBe(before.counts.billing_heads)
  99  |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  100 |   await save.click()
  101 |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  102 |   await panel
  103 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  104 |     .fill('j07-invoice-event-1')
  105 |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  106 |   await save.click()
  107 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 1')
  108 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  109 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 25 USD')
  110 |   await expect(panel.getByTestId('billing-comparison')).toContainText('전체 TCA false')
  111 |   await expect(panel.getByTestId('billing-comparison')).toContainText('saving null')
  112 |   const mappingId = await page.evaluate(() =>
  113 |       sessionStorage.getItem('enterprise-server-ref:billingMapping'),
  114 |     ),
  115 |     originalRevision = await page.evaluate(() =>
  116 |       sessionStorage.getItem('enterprise-server-ref:billingOriginalRevision'),
  117 |     ),
  118 |     mappingPath = `${base}/billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${originalRevision}`,
  119 |     originalMapping = await (await request.get(mappingPath, { headers })).json(),
  120 |     firstResponse = await request.get(
  121 |       `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${originalRevision}&join=cost_only`,
  122 |       { headers },
  123 |     ),
  124 |     first = await firstResponse.json()
  125 |   expect(firstResponse.headers()['cache-control']).toBe('private, no-store')
  126 |   expect(first.costComparison).toMatchObject({
  127 |     planned: '25',
  128 |     actual: '25',
  129 |     delta: '0',
  130 |     wholeTca: false,
  131 |   })
  132 |   expect(first.saving).toBeNull()
  133 |   expect(first.lineage.sources[0].parser.artifactHash).toHaveLength(64)
  134 |   const countsAfterBase = (await stats(request)).counts
  135 |   await page.reload()
  136 |   await expect(panel.getByTestId('billing-comparison')).toContainText(first.dataFingerprint)
  137 |   expect((await stats(request)).counts).toEqual(countsAfterBase)
> 138 |   await panel.getByLabel('고정 합성 청구 원문', { exact: true }).selectOption('B-CASH-CORRECTED')
      |                                                          ^ TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
  139 |   await open.click()
  140 |   await save.click()
  141 |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  142 |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  143 |   await save.click()
  144 |   await expect(panel.getByRole('alert')).toContainText('HTTP 409')
  145 |   expect((await stats(request)).counts.review_signals).toBe(countsAfterBase.review_signals)
  146 |   await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  147 |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  148 |   await panel.getByLabel('현재 청구 배치 대체를 명시합니다').check()
  149 |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  150 |   await save.evaluate((el: HTMLButtonElement) => {
  151 |     el.click()
  152 |     el.click()
  153 |   })
  154 |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  155 |   expect((await stats(request)).counts.review_signals).toBe(countsAfterBase.review_signals + 1)
  156 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  157 |   await expect(panel.getByTestId('billing-comparison')).toContainText('BILLING_MAPPING_MISSING')
  158 |   expect(await (await request.get(mappingPath, { headers })).json()).toEqual(originalMapping)
  159 |   // 동일 원문 재송은 고정 admission을 재사용하며 GET으로 현재 confirmed 상태를 확인합니다.
  160 |   await open.click()
  161 |   await save.click()
  162 |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  163 |   await panel
  164 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  165 |     .fill('j07-invoice-event-1')
  166 |   await panel.getByRole('button', { name: '청구 비교 범위 새 개정 확인', exact: true }).click()
  167 |   await save.click()
  168 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  169 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  170 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  171 |   await expect(panel.getByTestId('billing-comparison')).toContainText('비용 차이 5 USD')
  172 |   const currentRevision = await page.evaluate(() =>
  173 |       sessionStorage.getItem('enterprise-server-ref:billingMappingRevision'),
  174 |     ),
  175 |     secondResponse = await request.get(
  176 |       `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${currentRevision}&join=cost_only`,
  177 |       { headers },
  178 |     ),
  179 |     second = await secondResponse.json()
  180 |   expect(second.dataFingerprint).not.toBe(first.dataFingerprint)
  181 |   expect(second.saving).toBeNull()
  182 |   expect(second.costComparison.wholeTca).toBe(false)
  183 |   const conflict = await request.get(
  184 |     `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${currentRevision}&join=cost_only&expectedFingerprint=${first.dataFingerprint}`,
  185 |     { headers },
  186 |   )
  187 |   expect(conflict.status()).toBe(409)
  188 |   await panel.getByRole('button', { name: '이전 고정 청구 범위 조회', exact: true }).click()
  189 |   await expect(panel.getByTestId('billing-historical')).toContainText(originalRevision!)
  190 |   expect(await (await request.get(mappingPath, { headers })).json()).toMatchObject({
  191 |     revision: originalMapping.revision,
  192 |   })
  193 |   await panel.getByLabel('청구 비교 연결', { exact: true }).selectOption('cost_outcome_value')
  194 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  195 |   await expect(panel.getByTestId('billing-comparison')).toContainText('OUTCOME_MISSING')
  196 |   await expect(panel.getByTestId('billing-comparison')).toContainText('COUNTERFACTUAL_MISSING')
  197 |   const afterCorrection = (await stats(request)).counts
  198 |   expect(await (await request.get(oldPath, { headers })).json()).toEqual(old)
  199 |   expect(afterCorrection.tca).toBe(before.counts.tca)
  200 |   expect(afterCorrection.baselines).toBe(before.counts.baselines)
  201 |   const confirmed = network.filter((n) => n.path.endsWith('/confirm')).at(-1)!
  202 |   const replay = await request.post(confirmed.path, {
  203 |     headers: { ...headers, Origin: 'http://localhost:3192', 'Idempotency-Key': confirmed.key! },
  204 |     data: confirmed.body,
  205 |   })
  206 |   expect(replay.status()).toBe(200)
  207 |   expect((await stats(request)).counts).toEqual(afterCorrection)
  208 |   await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'removed' } })
  209 |   await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  210 |   await expect(panel.getByRole('alert')).toContainText('HTTP 404')
  211 |   await expect(panel.getByTestId('billing-comparison')).toHaveCount(0)
  212 |   await expect(panel.getByTestId('billing-mapping')).toHaveCount(0)
  213 |   await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
  214 |   await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  215 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  216 |   await page.setViewportSize({ width: 390, height: 844 })
  217 |   await page.reload()
  218 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  219 |   await page.getByRole('link', { name: '업무·검토 요약', exact: true }).click()
  220 |   await page.waitForURL('**/screens/overview*')
  221 |   await page.goBack()
  222 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  223 |   expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  224 |   await panel.scrollIntoViewIfNeeded()
  225 |   await page.screenshot({ path: resolve(output, 'comparison-mobile.png') })
  226 |   const final = await stats(request),
  227 |     transport = final.journal.filter((x: { path: string }) => x.path.includes('/billing'))
  228 |   expect(
  229 |     transport.every((x: { transport: string }) => x.transport === 'actual-next-http-webpack'),
  230 |   ).toBe(true)
  231 |   expect(final.counts).toEqual(afterCorrection)
  232 |   await writeFile(
  233 |     resolve(output, 'proof.json'),
  234 |     JSON.stringify(
  235 |       {
  236 |         scope:
  237 |           'synthetic actor/org/CSV/writer; actual compiled Next HTTP production UoW/migrated isolatedDB',
  238 |         first,
```