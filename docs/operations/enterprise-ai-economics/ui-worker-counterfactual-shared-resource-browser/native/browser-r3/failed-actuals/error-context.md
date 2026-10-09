# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: counter-shared-native.spec.ts >> actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:31:5

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

@@ -1,7 +1,7 @@
  Object {
-   "generation": 1,
+   "generation": 2,
    "mappingId": "198cf79e-75cb-47e5-a935-bd5df81cffbb",
    "revision": Object {
      "admissions": Array [
        Object {
          "id": "29da55a9-6163-4040-a623-ae9f160fc0c1",
```

# Page snapshot

```yaml
- generic [ref=f3e1]:
  - generic [ref=f3e2]:
    - link "본문으로 이동" [ref=f3e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f3e4]:
      - generic [ref=f3e5]: AI 비용 의사결정 대시보드
      - generic [ref=f3e6]:
        - link "전사 현황" [ref=f3e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "업무·안건" [ref=f3e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "대안·비용" [ref=f3e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "자원·계약" [ref=f3e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "투자·승인" [ref=f3e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "실적·근거" [ref=f3e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
      - button "메뉴 접기" [expanded] [ref=f3e39] [cursor=pointer]
    - generic [ref=f3e43]:
      - banner [ref=f3e44]:
        - generic [ref=f3e45]:
          - generic [ref=f3e46]:
            - heading "실적 정정" [level=1] [ref=f3e47]
            - generic [ref=f3e48]: 합성 시연 데이터
          - paragraph [ref=f3e49]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=f3e50]:
            - generic [ref=f3e51]:
              - term [ref=f3e52]: 조직
              - definition [ref=f3e53]: 00000000-0000-4000-8000-000000000201
            - generic [ref=f3e54]:
              - term [ref=f3e55]: 업무
              - definition [ref=f3e56]: 월간 합성 문의 업무 · b1bc394e-7129-4715-8bd6-27b328e70e48
            - generic [ref=f3e57]:
              - term [ref=f3e58]: 기간
              - definition [ref=f3e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=f3e60]:
              - term [ref=f3e61]: 기준 대안
              - definition [ref=f3e62]: fcf1ccbb-7438-81db-8741-72ab6284694c
        - generic [ref=f3e63]:
          - generic [ref=f3e64]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=f3e65]:
              - option "현금 기준"
              - option "기간 비용 기준" [selected]
            - generic [ref=f3e66]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=f3e67]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=f3e68]:
              - option "KRW" [selected]
        - generic [ref=f3e69]: 편집 중
        - button "검토안 고정" [disabled] [ref=f3e72]
        - generic [ref=f3e73]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f3e74]:
        - generic [ref=f3e75]:
          - generic [ref=f3e79]:
            - strong [ref=f3e80]: 전용 로컬 서버 저장
            - paragraph [ref=f3e81]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f3e82]:
            - link "업무·검토 요약" [ref=f3e83] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "대안 비교" [ref=f3e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "업무 정의·요구 조건" [ref=f3e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "비용·경제성" [ref=f3e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "운영 공수·수요·재투입" [ref=f3e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "공유 자원" [ref=f3e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "계약 조건" [ref=f3e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "투자 조합" [ref=f3e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "고정 검토·선택" [ref=f3e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "실적 정정" [ref=f3e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "상품 조건" [ref=f3e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
          - generic [ref=f3e94]:
            - generic [ref=f3e98]:
              - strong [ref=f3e99]: 전용 로컬 HTTP·격리 DB
              - paragraph [ref=f3e100]: 기존 typed handler와 현재 DB 권한을 사용하는 합성 시험입니다. 실제 고객 연동·Clerk 로그인·운영 DB 검증은 포함하지 않습니다.
            - link "11개 합성 시연 화면 열기" [ref=f3e101] [cursor=pointer]:
              - /url: /enterprise/demo
            - navigation "상세 보기" [ref=f3e102]:
              - button "TC 고정" [ref=f3e103] [cursor=pointer]
              - button "실적·경제성" [ref=f3e104] [cursor=pointer]
            - region "합성 청구 · 제한범위 비교" [ref=f3e105]:
              - heading "합성 청구 · 제한범위 비교" [level=2] [ref=f3e106]
              - generic [ref=f3e110]:
                - strong [ref=f3e111]: 선택한 API 비용 · 전체 절감액 미산정
                - paragraph [ref=f3e112]: 서버 고정 합성 CSV를 미리보기·확정하고 명시한 원장 행과 비교합니다. 내부 공수·품질 실적은 아래의 별도 입력 흐름이며, 같은 범위의 성과·편익 참조가 연결되기 전에는 미확인입니다. 고객 파일과 공급업체 계정은 연결하지 않습니다.
              - generic [ref=f3e113]:
                - text: 고정 합성 청구 원문
                - combobox "고정 합성 청구 원문" [ref=f3e114]:
                  - option "B-CASH-BASE" [selected]
                  - option "B-CASH-CORRECTED"
                  - option "B-CASH-PARTIAL"
                  - option "B-CASH-TAX-CREDIT"
              - paragraph [ref=f3e115]: openai · enterprise-demo-account · 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · invoiced_cost · 합성 원문 SHA a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9 · parser billing-csv/1 / 93bfcbfc41f810e6acf10f27ae073d8a7bce6fb8a1c375d402e13996a82a4003
              - button "청구 미리보기 저장 확인" [ref=f3e116] [cursor=pointer]
              - button "현재 권한으로 청구 다시 조회" [ref=f3e117] [cursor=pointer]
              - generic [ref=f3e118]:
                - paragraph [ref=f3e119]: 청구 import 4d9cc35b-60c7-4bcd-8056-157afbe4d8c8 · confirmed · complete · 원문 a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9
                - region "서버 합성 청구 원열 가로 스크롤" [ref=f3e120]:
                  - table "서버 합성 청구 원열" [ref=f3e121]:
                    - rowgroup [ref=f3e122]:
                      - row [ref=f3e123]:
                        - columnheader "행" [ref=f3e124]
                        - columnheader "원천 ID" [ref=f3e125]
                        - columnheader "금액" [ref=f3e126]
                        - columnheader "통화" [ref=f3e127]
                        - columnheader "구성" [ref=f3e128]
                        - columnheader "문제" [ref=f3e129]
                    - rowgroup [ref=f3e130]:
                      - row [ref=f3e131]:
                        - rowheader "2" [ref=f3e132]
                        - cell "synthetic-invoice-1" [ref=f3e133]
                        - cell "25" [ref=f3e134]
                        - cell "USD" [ref=f3e135]
                        - cell "charge" [ref=f3e136]
                        - cell "없음" [ref=f3e137]
                - paragraph [ref=f3e138]: 현재 겹치는 배치 없음 · 기존 완전자료 false
                - generic [ref=f3e139]:
                  - checkbox "현재 청구 배치 대체를 명시합니다" [ref=f3e140]
                  - text: 현재 청구 배치 대체를 명시합니다
                - button "청구 확정·정정 확인" [disabled] [ref=f3e141]
              - group "같은 엔진의 고정 TC 반사실 선택" [ref=f3e142]:
                - generic [ref=f3e144]:
                  - checkbox "고정 TC 반사실 연결" [checked] [ref=f3e145]
                  - text: 고정 TC 반사실 연결
                - generic [ref=f3e149]:
                  - strong [ref=f3e150]: 차이 설명 · 합성 고정 실행
                  - paragraph [ref=f3e151]: 미선택 단계는 미산정과 잔차를 유지합니다. 고정 실행의 비용 차이를 실현 절감이나 인과 효과로 표시하지 않습니다.
                - generic [ref=f3e152]:
                  - text: 재현 고정 TC 실행 ID
                  - textbox "재현 고정 TC 실행 ID" [ref=f3e153]: 46bc8671-552a-498f-97bc-7c82e1fb8c87
                - generic [ref=f3e154]:
                  - generic [ref=f3e155]:
                    - text: 범위 단계 고정 TC 실행 ID
                    - textbox "범위 단계 고정 TC 실행 ID" [ref=f3e156]: 46bc8671-552a-498f-97bc-7c82e1fb8c87
                  - generic [ref=f3e157]:
                    - text: 범위 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "범위 단계 선택 비용행 개정 ID · 선택 입력" [ref=f3e158]: 22fd136b-85ef-48f4-b40d-cbe0d41fbc0d
                - generic [ref=f3e159]:
                  - generic [ref=f3e160]:
                    - text: 수요 단계 고정 TC 실행 ID
                    - textbox "수요 단계 고정 TC 실행 ID" [ref=f3e161]
                  - generic [ref=f3e162]:
                    - text: 수요 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "수요 단계 선택 비용행 개정 ID · 선택 입력" [ref=f3e163]
                - generic [ref=f3e164]:
                  - generic [ref=f3e165]:
                    - text: 모델 구성 단계 고정 TC 실행 ID
                    - textbox "모델 구성 단계 고정 TC 실행 ID" [ref=f3e166]
                  - generic [ref=f3e167]:
                    - text: 모델 구성 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "모델 구성 단계 선택 비용행 개정 ID · 선택 입력" [ref=f3e168]
                - generic [ref=f3e169]:
                  - generic [ref=f3e170]:
                    - text: 가격 단계 고정 TC 실행 ID
                    - textbox "가격 단계 고정 TC 실행 ID" [ref=f3e171]
                  - generic [ref=f3e172]:
                    - text: 가격 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "가격 단계 선택 비용행 개정 ID · 선택 입력" [ref=f3e173]
                - generic [ref=f3e174]:
                  - generic [ref=f3e175]:
                    - text: 운영 단계 고정 TC 실행 ID
                    - textbox "운영 단계 고정 TC 실행 ID" [ref=f3e176]
                  - generic [ref=f3e177]:
                    - text: 운영 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "운영 단계 선택 비용행 개정 ID · 선택 입력" [ref=f3e178]
                - generic [ref=f3e179]:
                  - generic [ref=f3e180]:
                    - text: 환율 단계 고정 TC 실행 ID
                    - textbox "환율 단계 고정 TC 실행 ID" [ref=f3e181]
                  - generic [ref=f3e182]:
                    - text: 환율 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "환율 단계 선택 비용행 개정 ID · 선택 입력" [ref=f3e183]
                - generic [ref=f3e184]:
                  - generic [ref=f3e185]:
                    - text: 세금·크레딧 단계 고정 TC 실행 ID
                    - textbox "세금·크레딧 단계 고정 TC 실행 ID" [ref=f3e186]
                  - generic [ref=f3e187]:
                    - text: 세금·크레딧 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "세금·크레딧 단계 선택 비용행 개정 ID · 선택 입력" [ref=f3e188]
              - button "반사실 고정 실행 현재 읽기 확인" [ref=f3e189] [cursor=pointer]
              - paragraph [ref=f3e190]: 고정 실행 1개 현재 읽기 확인 · 저장 처리 권한은 서버가 다시 확인합니다.
              - generic [ref=f3e191]:
                - paragraph [ref=f3e192]: 서버 admission 29da55a9-6163-4040-a623-ae9f160fc0c1 · source 57d2e8c4-ccf9-4187-a3f9-2f3115dcbf9d · capture c58266d6-3fd3-42a2-99e7-4627eeede9e6 · 합성 의존 true
                - generic [ref=f3e193]:
                  - text: 청구 사건 ID · synthetic-invoice-1
                  - textbox "청구 사건 ID · synthetic-invoice-1" [ref=f3e194]: counter-shared-event
                - generic [ref=f3e195]:
                  - text: 비교 구성 요소
                  - combobox "비교 구성 요소" [ref=f3e196]:
                    - option "charge만" [selected]
                    - option "charge·tax·credit"
                - group "같은 업무·기간의 고정 성과·가치 연결" [ref=f3e197]:
                  - paragraph [ref=f3e199]: 고정 개정 ID를 명시적으로 선택합니다. 서버가 업무·기간·정의·근거를 대조하며 미입력은 미산정으로 유지합니다. 연결 초안은 저장된 매핑을 변경하지 않습니다.
                  - generic [ref=f3e200]:
                    - text: 청구 업무 성과 자료 개정 ID
                    - textbox "청구 업무 성과 자료 개정 ID" [ref=f3e201]
                  - generic [ref=f3e202]:
                    - text: 청구 업무 가치 개정 ID 목록
                    - textbox "청구 업무 가치 개정 ID 목록" [ref=f3e203]
                  - generic [ref=f3e204]:
                    - text: 청구 업무 고정 경제성 개정 ID
                    - textbox "청구 업무 고정 경제성 개정 ID" [ref=f3e205]
                - button "청구 비교 범위 새 개정 확인" [active] [ref=f3e206] [cursor=pointer]
              - generic [ref=f3e207]:
                - paragraph [ref=f3e208]: 고정 비교 범위 198cf79e-75cb-47e5-a935-bd5df81cffbb · 개정 04d3a0b8-55ee-459e-9792-44e75b3fa546 · generation 2 · hash 59685995cbe3807f42b0d533d9cf79f7bc7dfe2bf311d6a970df3b5940267478
                - paragraph [ref=f3e209]: 업무 7193fd74-6c7d-4e61-8255-4a31d9b3c7d5 · 기간 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · USD · period_cost · charge
                - paragraph [ref=f3e210]: 원장 1a98aa64-6092-4c89-ada2-40f9e68e6f8b · 경계 31554c61-d6b8-4954-82cd-75f2fc3cb818 · 정의 782f5892-eb6f-4c4b-a816-10860357c019 · 선택 비용행 22fd136b-85ef-48f4-b40d-cbe0d41fbc0d
                - generic [ref=f3e211]:
                  - text: 청구 비교 연결
                  - combobox "청구 비교 연결" [ref=f3e212]:
                    - option "선택 비용만" [selected]
                    - option "같은 범위의 성과·편익 확인"
                - button "선택 범위 청구 비교 새 조회" [ref=f3e213] [cursor=pointer]
              - button "이전 고정 청구 범위 조회" [ref=f3e214] [cursor=pointer]
              - button "매핑의 고정 경제성 결과 조회" [disabled] [ref=f3e215]
              - region "청구 원장 고정·새 TC·경제성" [ref=f3e216]:
                - heading "청구 원장 고정·새 TC·경제성" [level=2] [ref=f3e217]
                - generic [ref=f3e221]:
                  - strong [ref=f3e222]: 선택 청구를 새 기간 비용 원장으로 저장
                  - paragraph [ref=f3e223]: 고정 원문·mapping·현재 청구 지문을 서버가 대조합니다. 계획 원장은 보존합니다. 지급 근거가 없어 현금 일자는 미확인이고 다른 포함 비용의 누락은 남습니다.
                - button "청구 native 원장 저장·정정 확인" [disabled] [ref=f3e224]
                - button "청구 native 고정 결과 현재 조회" [ref=f3e225] [cursor=pointer]
                - button "청구 원장의 새 TC 미리보기" [disabled] [ref=f3e226]
                - button "청구 새 TC 고정 확인" [disabled] [ref=f3e227]
                - button "청구 TC CSV 내려받기" [disabled] [ref=f3e228]
                - generic [ref=f3e229]:
                  - text: 청구 경제성 투자 가정 (USD)
                  - textbox "청구 경제성 투자 가정 (USD)" [ref=f3e230]: "100"
                - button "청구 원장으로 새 경제성 평가 확인" [disabled] [ref=f3e231]
            - region "내부 자료 없는 합성 측정 계획" [ref=f3e232]:
              - heading "내부 자료 없는 합성 측정 계획" [level=2] [ref=f3e233]
              - generic [ref=f3e237]:
                - strong [ref=f3e238]: 브라우저 시연 계획
                - paragraph [ref=f3e239]: 내부 실적이 없어도 담당·첫 확인일·확인 임계값을 기록합니다. 서버 관측·승인·실현 ROI가 아닙니다.
              - generic [ref=f3e240]:
                - text: 첫 확인일
                - textbox "첫 확인일" [ref=f3e241]
              - generic [ref=f3e242]:
                - text: 자료 담당 역할
                - textbox "자료 담당 역할" [ref=f3e243]
              - generic [ref=f3e244]:
                - text: 필수 품질 확인 임계값
                - textbox "필수 품질 확인 임계값" [ref=f3e245]
              - generic [ref=f3e246]:
                - text: 유효 결과당 최대 비용 임계값
                - textbox "유효 결과당 최대 비용 임계값" [ref=f3e247]
              - button "합성 측정 계획 저장" [disabled] [ref=f3e248]
            - region "서버 실적 확인·정정" [ref=f3e249]:
              - heading "서버 실적 확인·정정" [level=2] [ref=f3e250]
              - generic [ref=f3e254]:
                - strong [ref=f3e255]: 합성 실적 · 서버 고정 개정
                - paragraph [ref=f3e256]: 미리보기·검증·확정은 각각 저장 단계입니다. 정정은 새 import와 같은 dataset의 현재 개정·generation으로 저장합니다.
              - generic [ref=f3e257]:
                - text: 실적 종류
                - combobox "실적 종류" [ref=f3e258]:
                  - option "결과 완료" [selected]
                  - option "품질 · 공동 판정"
                  - option "공수 · 원단위 시간"
                  - option "청구 · 위의 고정 합성 CSV 경로 이용" [disabled]
              - button "같은 종류의 합성 실적 예시 불러오기" [ref=f3e259] [cursor=pointer]
              - generic [ref=f3e260]:
                - text: 실적 JSON 입력
                - textbox "실적 JSON 입력" [ref=f3e261]: "[{\"kind\":\"outcome\",\"evaluationStage\":\"joint_quality_slo\",\"sourceRecordKey\":\"cross-0\",\"serviceId\":\"00000000-0000-4000-8000-000000001001\",\"definitionRevisionId\":\"00000000-0000-4000-8000-000000001002\",\"populationId\":\"cohort-1\",\"period\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"occurredAt\":\"2026-10-31T00:00:00.000Z\",\"outcomeId\":\"cross-0\",\"attemptNo\":1,\"status\":\"accepted\",\"qualityPassed\":true,\"sloPassed\":true,\"jointBasis\":\"direct_joint\",\"acceptedDraft\":false}]"
              - generic [ref=f3e262]:
                - text: 실적 코호트 ID
                - textbox "실적 코호트 ID" [ref=f3e263]: cohort-1
              - paragraph [ref=f3e264]: 같은 업무·정의·기간·코호트의 확정 실적은 기존 dataset을 조회한 뒤 정정합니다.
              - generic [ref=f3e265]:
                - text: 합성 실적 파일
                - button "합성 실적 파일" [ref=f3e266]
              - paragraph [ref=f3e267]: "선택 파일: 합성 실적 기본 파일 · 합성 JSON 실적 원천 · CSV parser 연결은 별도 검증 범위"
              - generic [ref=f3e268]:
                - button "서버 실적 미리보기 저장" [ref=f3e269] [cursor=pointer]
                - button "서버 실적 검증" [disabled] [ref=f3e270]
                - button "서버 실적 확정 확인" [disabled] [ref=f3e271]
                - button "서버 import 반려" [disabled] [ref=f3e272]
  - button "Open Next.js Dev Tools" [ref=f3e278] [cursor=pointer]
  - alert [ref=f3e282]
```

# Test source

```ts
  20  |   expect(r.status(), await r.text()).toBe(200)
  21  |   expect(r.headers()['cache-control']).toContain('no-store')
  22  |   return r.json()
  23  | }
  24  | async function ref(page: Page, name: string) {
  25  |   return page.evaluate((n) => sessionStorage.getItem('enterprise-server-ref:' + n)!, name)
  26  | }
  27  | async function save(page: Page, name: string, confirm: string) {
  28  |   await page.getByRole('button', { name, exact: true }).click()
  29  |   await page.getByRole('button', { name: confirm, exact: true }).click()
  30  | }
  31  | test('actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단', async ({
  32  |   page,
  33  |   request,
  34  | }) => {
  35  |   test.setTimeout(600000)
  36  |   await mkdir(output, { recursive: true })
  37  |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  38  |   const writes: { path: string; key: string | null; body: unknown }[] = []
  39  |   page.on('request', (r) => {
  40  |     if (r.method() === 'POST' && r.url().includes('/billing-scope-mappings'))
  41  |       writes.push({
  42  |         path: new URL(r.url()).pathname,
  43  |         key: r.headers()['idempotency-key'] ?? null,
  44  |         body: r.postDataJSON(),
  45  |       })
  46  |   })
  47  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  48  |   const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true })
  49  |   await expect(
  50  |     panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  51  |   ).toBeEnabled()
  52  |   await save(page, '청구 미리보기 저장 확인', '청구 단계 저장')
  53  |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  54  |   await save(page, '청구 확정·정정 확인', '청구 단계 저장')
  55  |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  56  |   await panel.getByLabel('고정 TC 반사실 연결', { exact: true }).check()
  57  |   await panel.getByLabel('재현 고정 TC 실행 ID', { exact: true }).fill(seed.counterRunId)
  58  |   for (const factor of factors)
  59  |     await panel
  60  |       .getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true })
  61  |       .fill(seed.counterRunId)
  62  |   await panel
  63  |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  64  |     .fill('counter-shared-event')
  65  |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  66  |   await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  67  |   expect(writes).toHaveLength(0)
  68  |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  69  |   await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click({ clickCount: 3 })
  70  |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 1')
  71  |   expect(writes).toHaveLength(1)
  72  |   const mappingId = await ref(page, 'billingMapping'),
  73  |     revisionId = await ref(page, 'billingMappingRevision')
  74  |   const original = await get<BillingMappingView>(
  75  |     request,
  76  |     `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  77  |   )
  78  |   expect(original.revision.schemaVersion).toBe(2)
  79  |   expect(original.revision.counterfactual?.steps.map((s) => s.factor)).toEqual([
  80  |     'scope',
  81  |     'demand',
  82  |     'model_mix',
  83  |     'price',
  84  |     'operations',
  85  |     'fx',
  86  |     'tax_credits',
  87  |   ])
  88  |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  89  |   await expect(panel.getByTestId('billing-comparison')).toContainText('비용 차이 0 USD')
  90  |   await expect(panel.getByTestId('billing-variance-known')).toBeVisible()
  91  |   const counts = (await stats(request)).counts
  92  |   await page.reload()
  93  |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
  94  |     seed.counterRunId,
  95  |   )
  96  |   expect((await stats(request)).counts).toEqual(counts)
  97  |   await page.goto('/enterprise/synthetic-server/screens/resources')
  98  |   await page.goBack()
  99  |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
  100 |     seed.counterRunId,
  101 |   )
  102 |   // 정정 초안은 미선택 suffix를 명시하고 새 개정만 만든다.
  103 |   await save(page, '청구 미리보기 저장 확인', '청구 단계 저장')
  104 |   await panel
  105 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  106 |     .fill('counter-shared-event')
  107 |   for (const factor of factors.slice(1)) {
  108 |     await panel.getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true }).fill('')
  109 |     await panel
  110 |       .getByLabel(factor + ' 단계 선택 비용행 개정 ID · 선택 입력', { exact: true })
  111 |       .fill('')
  112 |   }
  113 |   await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  114 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  115 |   expect(
  116 |     await get<BillingMappingView>(
  117 |       request,
  118 |       `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  119 |     ),
> 120 |   ).toEqual(original)
      |     ^ Error: expect(received).toEqual(expected) // deep equality
  121 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  122 |   await expect(panel.getByTestId('billing-comparison')).toContainText('미산정')
  123 |   await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.wrongRunId)
  124 |   await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  125 |   await expect(panel.getByRole('alert')).toContainText('400')
  126 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  127 |   expect((await stats(request)).counts.billing_mapping_revisions).toBe(2)
  128 |   await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.counterRunId)
  129 |   const comparison = await (
  130 |     await request.get(
  131 |       base +
  132 |         `/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${revisionId}&join=cost_only`,
  133 |       { headers },
  134 |     )
  135 |   ).json()
  136 |   const sourceId = comparison.lineage.sources[0].source.id
  137 |   await request.post('/__ui-fixture/billing-control', {
  138 |     headers,
  139 |     data: { sourceId, process: 'denied' },
  140 |   })
  141 |   const replay = await request.post(writes[0]!.path, {
  142 |     headers: { ...headers, Origin: 'http://localhost:3192', 'Idempotency-Key': writes[0]!.key! },
  143 |     data: writes[0]!.body,
  144 |   })
  145 |   expect(replay.status(), await replay.text()).toBe(403)
  146 |   await page.setViewportSize({ width: 390, height: 844 })
  147 |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toBeVisible()
  148 |   await page.screenshot({ path: resolve(output, 'actuals-mobile.png'), fullPage: true })
  149 |   await writeFile(
  150 |     resolve(output, 'actuals-evidence.json'),
  151 |     JSON.stringify(
  152 |       {
  153 |         seed,
  154 |         original,
  155 |         comparison,
  156 |         writes,
  157 |         processReplayStatus: replay.status(),
  158 |         stats: await stats(request),
  159 |       },
  160 |       null,
  161 |       2,
  162 |     ),
  163 |   )
  164 | })
  165 | test('resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일', async ({
  166 |   page,
  167 |   request,
  168 | }) => {
  169 |   test.setTimeout(600000)
  170 |   await mkdir(output, { recursive: true })
  171 |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  172 |   await page.goto('/enterprise/synthetic-server/screens/resources')
  173 |   const resource = page.getByRole('region', { name: '서버 공유 자원', exact: true })
  174 |   await expect(
  175 |     resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }),
  176 |   ).toBeEnabled()
  177 |   await resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }).click()
  178 |   await resource.getByLabel('공유 원천 금액 · 1', { exact: true }).fill('3000000')
  179 |   await resource.getByRole('button', { name: '서버 자원 개정 저장', exact: true }).click()
  180 |   await expect(resource.getByTestId('investment-revision')).toContainText('세대 1')
  181 |   await resource
  182 |     .getByRole('combobox', { name: '배부 업무 A 고정 개정', exact: true })
  183 |     .selectOption(seed.firstServiceRevisionId)
  184 |   await resource
  185 |     .getByRole('combobox', { name: '배부 업무 B 고정 개정', exact: true })
  186 |     .selectOption(seed.secondServiceRevisionId)
  187 |   await resource.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  188 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  189 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 1')
  190 |   const poolId = await ref(page, 'resource'),
  191 |     allocationId = await ref(page, `allocationRevision-${poolId}`)
  192 |   const boundary = await (
  193 |     await request.post('/__ui-fixture/shared-boundary', {
  194 |       headers,
  195 |       data: { allocationRevisionId: allocationId },
  196 |     })
  197 |   ).json()
  198 |   const native = page.getByRole('region', { name: '공유 배부 native 원장·새 TC', exact: true })
  199 |   await native
  200 |     .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
  201 |     .fill(boundary.boundaryRevisionId)
  202 |   await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  203 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  204 |   await expect(native.getByTestId('shared-resource-unallocated')).toContainText('300,000 KRW')
  205 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  206 |   await page.getByRole('button', { name: '공유 배부 저장 취소', exact: true }).click()
  207 |   const before = (await stats(request)).counts
  208 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  209 |   await page
  210 |     .getByRole('button', { name: '공유 배부 서버 저장', exact: true })
  211 |     .click({ clickCount: 3 })
  212 |   await expect(native.getByTestId('shared-native-ledger')).toContainText('현재 선택과 일치')
  213 |   const prefix = `shared-native:00000000-0000-4000-8000-000000000201:demo:${poolId}`,
  214 |     ledgerId = await ref(page, prefix + ':ledger')
  215 |   const original = await get<SharedResourceNativeView>(
  216 |     request,
  217 |     `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  218 |   )
  219 |   expect(original.allocation.original).toMatchObject({
  220 |     status: 'calculated',
```