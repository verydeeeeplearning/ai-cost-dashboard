# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: counter-shared-native.spec.ts >> actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:31:5

# Error details

```
Error: {"code":"VALIDATION_BLOCKED","message":"발행을 막는 검증 문제를 먼저 해결해야 한다.","retryable":false,"requestId":"79a99769-158e-4efa-a595-8a78bad7c21f"}

expect(received).toBe(expected) // Object.is equality

Expected: 403
Received: 422
```

# Page snapshot

```yaml
- generic [active] [ref=f4e1]:
  - generic [ref=f4e2]:
    - link "본문으로 이동" [ref=f4e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f4e4]:
      - generic [ref=f4e5]: AI 비용 의사결정 대시보드
      - generic [ref=f4e6]:
        - link "전사 현황" [ref=f4e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
        - link "업무·안건" [ref=f4e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
        - link "대안·비용" [ref=f4e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
        - link "자원·계약" [ref=f4e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
        - link "투자·승인" [ref=f4e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
        - link "실적·근거" [ref=f4e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
      - button "메뉴 접기" [expanded] [ref=f4e39] [cursor=pointer]
    - generic [ref=f4e43]:
      - banner [ref=f4e44]:
        - generic [ref=f4e45]:
          - generic [ref=f4e46]:
            - heading "실적 정정" [level=1] [ref=f4e47]
            - generic [ref=f4e48]: 합성 시연 데이터
          - paragraph [ref=f4e49]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=f4e50]:
            - generic [ref=f4e51]:
              - term [ref=f4e52]: 조직
              - definition [ref=f4e53]: 00000000-0000-4000-8000-000000000201
            - generic [ref=f4e54]:
              - term [ref=f4e55]: 업무
              - definition [ref=f4e56]: 월간 합성 문의 업무 · 10c30147-89ec-40b1-98d5-4028a3a28e47
            - generic [ref=f4e57]:
              - term [ref=f4e58]: 기간
              - definition [ref=f4e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=f4e60]:
              - term [ref=f4e61]: 기준 대안
              - definition [ref=f4e62]: 23d9e58e-8816-8cb7-870a-3d8295c145aa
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
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "대안 비교" [ref=f4e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "업무 정의·요구 조건" [ref=f4e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "비용·경제성" [ref=f4e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "운영 공수·수요·재투입" [ref=f4e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "공유 자원" [ref=f4e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "계약 조건" [ref=f4e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "투자 조합" [ref=f4e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "고정 검토·선택" [ref=f4e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "실적 정정" [ref=f4e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
            - link "상품 조건" [ref=f4e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=9f97290a-768d-409c-bcf0-760d1b8da4e1&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=23d9e58e-8816-8cb7-870a-3d8295c145aa
          - generic [ref=f4e94]:
            - generic [ref=f4e98]:
              - strong [ref=f4e99]: 전용 로컬 HTTP·격리 DB
              - paragraph [ref=f4e100]: 기존 typed handler와 현재 DB 권한을 사용하는 합성 시험입니다. 실제 고객 연동·Clerk 로그인·운영 DB 검증은 포함하지 않습니다.
            - link "11개 합성 시연 화면 열기" [ref=f4e101] [cursor=pointer]:
              - /url: /enterprise/demo
            - navigation "상세 보기" [ref=f4e102]:
              - button "TC 고정" [ref=f4e103] [cursor=pointer]
              - button "실적·경제성" [ref=f4e104] [cursor=pointer]
            - region "합성 청구 · 제한범위 비교" [ref=f4e105]:
              - heading "합성 청구 · 제한범위 비교" [level=2] [ref=f4e106]
              - generic [ref=f4e110]:
                - strong [ref=f4e111]: 선택한 API 비용 · 전체 절감액 미산정
                - paragraph [ref=f4e112]: 서버 고정 합성 CSV를 미리보기·확정하고 명시한 원장 행과 비교합니다. 내부 공수·품질 실적은 아래의 별도 입력 흐름이며, 같은 범위의 성과·편익 참조가 연결되기 전에는 미확인입니다. 고객 파일과 공급업체 계정은 연결하지 않습니다.
              - generic [ref=f4e113]:
                - text: 고정 합성 청구 원문
                - combobox "고정 합성 청구 원문" [ref=f4e114]:
                  - option "B-CASH-BASE" [selected]
                  - option "B-CASH-CORRECTED"
                  - option "B-CASH-PARTIAL"
                  - option "B-CASH-TAX-CREDIT"
              - paragraph [ref=f4e115]: openai · enterprise-demo-account · 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · invoiced_cost · 합성 원문 SHA a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9 · parser billing-csv/1 / 93bfcbfc41f810e6acf10f27ae073d8a7bce6fb8a1c375d402e13996a82a4003
              - button "청구 미리보기 저장 확인" [ref=f4e116] [cursor=pointer]
              - button "현재 권한으로 청구 다시 조회" [ref=f4e117] [cursor=pointer]
              - generic [ref=f4e118]:
                - paragraph [ref=f4e119]: 청구 import 71966cfe-bc3b-4a14-bedd-189e66532b1c · confirmed · complete · 원문 a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9
                - region "서버 합성 청구 원열 가로 스크롤" [ref=f4e120]:
                  - table "서버 합성 청구 원열" [ref=f4e121]:
                    - rowgroup [ref=f4e122]:
                      - row [ref=f4e123]:
                        - columnheader "행" [ref=f4e124]
                        - columnheader "원천 ID" [ref=f4e125]
                        - columnheader "금액" [ref=f4e126]
                        - columnheader "통화" [ref=f4e127]
                        - columnheader "구성" [ref=f4e128]
                        - columnheader "문제" [ref=f4e129]
                    - rowgroup [ref=f4e130]:
                      - row [ref=f4e131]:
                        - rowheader "2" [ref=f4e132]
                        - cell "synthetic-invoice-1" [ref=f4e133]
                        - cell "25" [ref=f4e134]
                        - cell "USD" [ref=f4e135]
                        - cell "charge" [ref=f4e136]
                        - cell "없음" [ref=f4e137]
                - paragraph [ref=f4e138]: 현재 겹치는 배치 없음 · 기존 완전자료 false
                - generic [ref=f4e139]:
                  - checkbox "현재 청구 배치 대체를 명시합니다" [ref=f4e140]
                  - text: 현재 청구 배치 대체를 명시합니다
                - button "청구 확정·정정 확인" [disabled] [ref=f4e141]
              - group "같은 엔진의 고정 TC 반사실 선택" [ref=f4e142]:
                - generic [ref=f4e144]:
                  - checkbox "고정 TC 반사실 연결" [checked] [ref=f4e145]
                  - text: 고정 TC 반사실 연결
                - generic [ref=f4e149]:
                  - strong [ref=f4e150]: 차이 설명 · 합성 고정 실행
                  - paragraph [ref=f4e151]: 미선택 단계는 미산정과 잔차를 유지합니다. 고정 실행의 비용 차이를 실현 절감이나 인과 효과로 표시하지 않습니다.
                - generic [ref=f4e152]:
                  - text: 재현 고정 TC 실행 ID
                  - textbox "재현 고정 TC 실행 ID" [ref=f4e153]: f08d97d8-25f1-4cef-b879-0f08558ddeb6
                - generic [ref=f4e154]:
                  - generic [ref=f4e155]:
                    - text: 범위 단계 고정 TC 실행 ID
                    - textbox "범위 단계 고정 TC 실행 ID" [ref=f4e156]: f08d97d8-25f1-4cef-b879-0f08558ddeb6
                  - generic [ref=f4e157]:
                    - text: 범위 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "범위 단계 선택 비용행 개정 ID · 선택 입력" [ref=f4e158]: 4997fa97-31ad-4a8f-8da7-73a52babbd2a
                - generic [ref=f4e159]:
                  - generic [ref=f4e160]:
                    - text: 수요 단계 고정 TC 실행 ID
                    - textbox "수요 단계 고정 TC 실행 ID" [ref=f4e161]
                  - generic [ref=f4e162]:
                    - text: 수요 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "수요 단계 선택 비용행 개정 ID · 선택 입력" [ref=f4e163]
                - generic [ref=f4e164]:
                  - generic [ref=f4e165]:
                    - text: 모델 구성 단계 고정 TC 실행 ID
                    - textbox "모델 구성 단계 고정 TC 실행 ID" [ref=f4e166]
                  - generic [ref=f4e167]:
                    - text: 모델 구성 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "모델 구성 단계 선택 비용행 개정 ID · 선택 입력" [ref=f4e168]
                - generic [ref=f4e169]:
                  - generic [ref=f4e170]:
                    - text: 가격 단계 고정 TC 실행 ID
                    - textbox "가격 단계 고정 TC 실행 ID" [ref=f4e171]
                  - generic [ref=f4e172]:
                    - text: 가격 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "가격 단계 선택 비용행 개정 ID · 선택 입력" [ref=f4e173]
                - generic [ref=f4e174]:
                  - generic [ref=f4e175]:
                    - text: 운영 단계 고정 TC 실행 ID
                    - textbox "운영 단계 고정 TC 실행 ID" [ref=f4e176]
                  - generic [ref=f4e177]:
                    - text: 운영 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "운영 단계 선택 비용행 개정 ID · 선택 입력" [ref=f4e178]
                - generic [ref=f4e179]:
                  - generic [ref=f4e180]:
                    - text: 환율 단계 고정 TC 실행 ID
                    - textbox "환율 단계 고정 TC 실행 ID" [ref=f4e181]
                  - generic [ref=f4e182]:
                    - text: 환율 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "환율 단계 선택 비용행 개정 ID · 선택 입력" [ref=f4e183]
                - generic [ref=f4e184]:
                  - generic [ref=f4e185]:
                    - text: 세금·크레딧 단계 고정 TC 실행 ID
                    - textbox "세금·크레딧 단계 고정 TC 실행 ID" [ref=f4e186]
                  - generic [ref=f4e187]:
                    - text: 세금·크레딧 단계 선택 비용행 개정 ID · 선택 입력
                    - textbox "세금·크레딧 단계 선택 비용행 개정 ID · 선택 입력" [ref=f4e188]
              - button "반사실 고정 실행 현재 읽기 확인" [ref=f4e189] [cursor=pointer]
              - generic [ref=f4e190]:
                - paragraph [ref=f4e191]: 고정 비교 범위 4bd86ad5-29aa-44a9-83ab-84ab1dbcc79d · 개정 95419390-6c02-4e05-a32c-687889d0123e · generation 2 · hash 31528cce636a86216a334047fa3b9d42c27da5a72b05d78053b560e495f9647f
                - paragraph [ref=f4e192]: 업무 c1c98fee-30d3-48ce-8b0b-120269bfffa6 · 기간 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · USD · period_cost · charge
                - paragraph [ref=f4e193]: 원장 3a57a73b-85dc-4e7e-9c8e-f0fc0c06e560 · 경계 9bb35019-1058-4ff8-87da-d9cff5aa4ee5 · 정의 93412688-3d67-41d3-b313-29450bb77e45 · 선택 비용행 4997fa97-31ad-4a8f-8da7-73a52babbd2a
                - generic [ref=f4e194]:
                  - text: 청구 비교 연결
                  - combobox "청구 비교 연결" [ref=f4e195]:
                    - option "선택 비용만" [selected]
                    - option "같은 범위의 성과·편익 확인"
                - button "선택 범위 청구 비교 새 조회" [ref=f4e196] [cursor=pointer]
              - button "이전 고정 청구 범위 조회" [ref=f4e197] [cursor=pointer]
              - button "매핑의 고정 경제성 결과 조회" [disabled] [ref=f4e198]
              - generic [ref=f4e199]:
                - paragraph [ref=f4e200]: 현재 비교 fingerprint 19b80c14ee164d0e7a5bfab1bd9b091075bb86fb3c5dc42b8f2286d427b25a9a · synthetic · 현재 청구 71966cfe-bc3b-4a14-bedd-189e66532b1c
                - paragraph [ref=f4e201]: 계획 API 비용 25 USD · 같은 범위 청구 25 USD · 비용 차이 0 USD
                - paragraph [ref=f4e202]: 전체 TCA false · 전체 절감액 미산정 · saving null
                - paragraph [ref=f4e203]: 성과·편익 연결 unknown · OUTCOME_VALUE_NOT_SELECTED · 실현 ROI 미산정 · OUTCOME_VALUE_NOT_SELECTED
                - paragraph [ref=f4e204]: 차이 설명 calculated · 인과 효과 미확인
                - region "고정 반사실 차이 상세" [ref=f4e205]:
                  - paragraph [ref=f4e206]: 계획 재현 조정 0 USD
                  - paragraph [ref=f4e207]: 선택 청구 범위 비용 차이 0 USD
                  - region "고정 반사실 7단계 기여값 가로 스크롤" [ref=f4e208]:
                    - table "고정 반사실 7단계 기여값" [ref=f4e209]:
                      - rowgroup [ref=f4e210]:
                        - row [ref=f4e211]:
                          - columnheader "고정 요인 순서" [ref=f4e212]
                          - columnheader "서버 기여값" [ref=f4e213]
                      - rowgroup [ref=f4e214]:
                        - row [ref=f4e215]:
                          - rowheader "범위" [ref=f4e216]
                          - cell "0 USD" [ref=f4e217]
                        - row [ref=f4e218]:
                          - rowheader "수요" [ref=f4e219]
                          - cell "미산정 · 유효 고정 실행 미입수" [ref=f4e220]
                        - row [ref=f4e221]:
                          - rowheader "모델 구성" [ref=f4e222]
                          - cell "미산정 · 유효 고정 실행 미입수" [ref=f4e223]
                        - row [ref=f4e224]:
                          - rowheader "가격" [ref=f4e225]
                          - cell "미산정 · 유효 고정 실행 미입수" [ref=f4e226]
                        - row [ref=f4e227]:
                          - rowheader "운영" [ref=f4e228]
                          - cell "미산정 · 유효 고정 실행 미입수" [ref=f4e229]
                        - row [ref=f4e230]:
                          - rowheader "환율" [ref=f4e231]
                          - cell "미산정 · 유효 고정 실행 미입수" [ref=f4e232]
                        - row [ref=f4e233]:
                          - rowheader "세금·크레딧" [ref=f4e234]
                          - cell "미산정 · 유효 고정 실행 미입수" [ref=f4e235]
                  - paragraph [ref=f4e236]: 서버 확인 기여 합계 0 USD
                  - paragraph [ref=f4e237]: 원인 미배정 잔차 0 USD
                  - generic [ref=f4e241]:
                    - strong [ref=f4e242]: 고정 실행의 비용 차이
                    - paragraph [ref=f4e243]: 인과 효과 미확인 · 미선택 요인과 잔차에 원인 금액을 임의 배정하지 않습니다. 실현 절감 주장 불가입니다.
                - group [ref=f4e244]:
                  - generic "고정 원문·파서·업무 매핑 근거" [ref=f4e245]
              - region "청구 원장 고정·새 TC·경제성" [ref=f4e246]:
                - heading "청구 원장 고정·새 TC·경제성" [level=2] [ref=f4e247]
                - generic [ref=f4e251]:
                  - strong [ref=f4e252]: 선택 청구를 새 기간 비용 원장으로 저장
                  - paragraph [ref=f4e253]: 고정 원문·mapping·현재 청구 지문을 서버가 대조합니다. 계획 원장은 보존합니다. 지급 근거가 없어 현금 일자는 미확인이고 다른 포함 비용의 누락은 남습니다.
                - button "청구 native 원장 저장·정정 확인" [ref=f4e254] [cursor=pointer]
                - button "청구 native 고정 결과 현재 조회" [ref=f4e255] [cursor=pointer]
                - button "청구 원장의 새 TC 미리보기" [disabled] [ref=f4e256]
                - button "청구 새 TC 고정 확인" [disabled] [ref=f4e257]
                - button "청구 TC CSV 내려받기" [disabled] [ref=f4e258]
                - generic [ref=f4e259]:
                  - text: 청구 경제성 투자 가정 (USD)
                  - textbox "청구 경제성 투자 가정 (USD)" [ref=f4e260]: "100"
                - button "청구 원장으로 새 경제성 평가 확인" [disabled] [ref=f4e261]
            - region "내부 자료 없는 합성 측정 계획" [ref=f4e262]:
              - heading "내부 자료 없는 합성 측정 계획" [level=2] [ref=f4e263]
              - generic [ref=f4e267]:
                - strong [ref=f4e268]: 브라우저 시연 계획
                - paragraph [ref=f4e269]: 내부 실적이 없어도 담당·첫 확인일·확인 임계값을 기록합니다. 서버 관측·승인·실현 ROI가 아닙니다.
              - generic [ref=f4e270]:
                - text: 첫 확인일
                - textbox "첫 확인일" [ref=f4e271]
              - generic [ref=f4e272]:
                - text: 자료 담당 역할
                - textbox "자료 담당 역할" [ref=f4e273]
              - generic [ref=f4e274]:
                - text: 필수 품질 확인 임계값
                - textbox "필수 품질 확인 임계값" [ref=f4e275]
              - generic [ref=f4e276]:
                - text: 유효 결과당 최대 비용 임계값
                - textbox "유효 결과당 최대 비용 임계값" [ref=f4e277]
              - button "합성 측정 계획 저장" [disabled] [ref=f4e278]
            - region "서버 실적 확인·정정" [ref=f4e279]:
              - heading "서버 실적 확인·정정" [level=2] [ref=f4e280]
              - generic [ref=f4e284]:
                - strong [ref=f4e285]: 합성 실적 · 서버 고정 개정
                - paragraph [ref=f4e286]: 미리보기·검증·확정은 각각 저장 단계입니다. 정정은 새 import와 같은 dataset의 현재 개정·generation으로 저장합니다.
              - generic [ref=f4e287]:
                - text: 실적 종류
                - combobox "실적 종류" [ref=f4e288]:
                  - option "결과 완료" [selected]
                  - option "품질 · 공동 판정"
                  - option "공수 · 원단위 시간"
                  - option "청구 · 위의 고정 합성 CSV 경로 이용" [disabled]
              - button "같은 종류의 합성 실적 예시 불러오기" [ref=f4e289] [cursor=pointer]
              - generic [ref=f4e290]:
                - text: 실적 JSON 입력
                - textbox "실적 JSON 입력" [ref=f4e291]: "[{\"kind\":\"outcome\",\"evaluationStage\":\"joint_quality_slo\",\"sourceRecordKey\":\"cross-0\",\"serviceId\":\"00000000-0000-4000-8000-000000001001\",\"definitionRevisionId\":\"00000000-0000-4000-8000-000000001002\",\"populationId\":\"cohort-1\",\"period\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"occurredAt\":\"2026-10-31T00:00:00.000Z\",\"outcomeId\":\"cross-0\",\"attemptNo\":1,\"status\":\"accepted\",\"qualityPassed\":true,\"sloPassed\":true,\"jointBasis\":\"direct_joint\",\"acceptedDraft\":false}]"
              - generic [ref=f4e292]:
                - text: 실적 코호트 ID
                - textbox "실적 코호트 ID" [ref=f4e293]: cohort-1
              - paragraph [ref=f4e294]: 같은 업무·정의·기간·코호트의 확정 실적은 기존 dataset을 조회한 뒤 정정합니다.
              - generic [ref=f4e295]:
                - text: 합성 실적 파일
                - button "합성 실적 파일" [ref=f4e296]
              - paragraph [ref=f4e297]: "선택 파일: 합성 실적 기본 파일 · 합성 JSON 실적 원천 · CSV parser 연결은 별도 검증 범위"
              - generic [ref=f4e298]:
                - button "서버 실적 미리보기 저장" [ref=f4e299] [cursor=pointer]
                - button "서버 실적 검증" [disabled] [ref=f4e300]
                - button "서버 실적 확정 확인" [disabled] [ref=f4e301]
                - button "서버 import 반려" [disabled] [ref=f4e302]
  - button "Open Next.js Dev Tools" [ref=f4e308] [cursor=pointer]
  - alert [ref=f4e312]
```

# Test source

```ts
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
  115 |   const historicalMapping = await get<BillingMappingView>(
  116 |     request,
  117 |     `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  118 |   )
  119 |   expect(historicalMapping.revision).toEqual(original.revision)
  120 |   expect(historicalMapping.generation).toBe(2)
  121 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  122 |   await expect(panel.getByTestId('billing-comparison')).toContainText('미산정')
  123 |   await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.wrongRunId)
  124 |   await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  125 |   await expect(panel.getByRole('alert')).toContainText('COMPARISON_SCOPE_MISMATCH · HTTP 422')
  126 |   await expect(panel.getByTestId('billing-mapping')).toHaveCount(0)
  127 |   await expect(panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true })).toHaveValue(
  128 |     seed.wrongRunId,
  129 |   )
  130 |   const afterRejectedMapping = await get<BillingMappingView>(
  131 |     request,
  132 |     `billing-scope-mappings/${mappingId}?dataMode=demo`,
  133 |   )
  134 |   expect(afterRejectedMapping.generation).toBe(2)
  135 |   expect(afterRejectedMapping.revision.id).toBe(await ref(page, 'billingMappingRevision'))
  136 |   expect(
  137 |     (
  138 |       await get<BillingMappingView>(
  139 |         request,
  140 |         `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  141 |       )
  142 |     ).revision,
  143 |   ).toEqual(original.revision)
  144 |   expect((await stats(request)).counts.billing_mapping_revisions).toBe(2)
  145 |   await page.reload()
  146 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  147 |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
  148 |     seed.counterRunId,
  149 |   )
  150 |   const comparison = await (
  151 |     await request.get(
  152 |       base +
  153 |         `/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${revisionId}&join=cost_only`,
  154 |       { headers },
  155 |     )
  156 |   ).json()
  157 |   const sourceId = comparison.lineage.sources[0].source.id
  158 |   await request.post('/__ui-fixture/billing-control', {
  159 |     headers,
  160 |     data: { sourceId, process: 'denied' },
  161 |   })
  162 |   const replay = await request.post(writes[0]!.path, {
  163 |     headers: { ...headers, Origin: 'http://localhost:3192', 'Idempotency-Key': writes[0]!.key! },
  164 |     data: writes[0]!.body,
  165 |   })
> 166 |   expect(replay.status(), await replay.text()).toBe(403)
      |                                                ^ Error: {"code":"VALIDATION_BLOCKED","message":"발행을 막는 검증 문제를 먼저 해결해야 한다.","retryable":false,"requestId":"79a99769-158e-4efa-a595-8a78bad7c21f"}
  167 |   await page.setViewportSize({ width: 390, height: 844 })
  168 |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toBeVisible()
  169 |   await page.screenshot({ path: resolve(output, 'actuals-mobile.png'), fullPage: true })
  170 |   await writeFile(
  171 |     resolve(output, 'actuals-evidence.json'),
  172 |     JSON.stringify(
  173 |       {
  174 |         seed,
  175 |         original,
  176 |         historicalMapping,
  177 |         afterRejectedMapping,
  178 |         comparison,
  179 |         writes,
  180 |         processReplayStatus: replay.status(),
  181 |         stats: await stats(request),
  182 |       },
  183 |       null,
  184 |       2,
  185 |     ),
  186 |   )
  187 | })
  188 | test('resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일', async ({
  189 |   page,
  190 |   request,
  191 | }) => {
  192 |   test.setTimeout(600000)
  193 |   await mkdir(output, { recursive: true })
  194 |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  195 |   const nativeWrites: { path: string; key: string | null; body: unknown }[] = []
  196 |   page.on('request', (r) => {
  197 |     if (r.method() === 'POST' && new URL(r.url()).pathname === base + '/shared-resource-ledgers')
  198 |       nativeWrites.push({
  199 |         path: new URL(r.url()).pathname,
  200 |         key: r.headers()['idempotency-key'] ?? null,
  201 |         body: r.postDataJSON(),
  202 |       })
  203 |   })
  204 |   await page.goto('/enterprise/synthetic-server/screens/resources')
  205 |   const resource = page.getByRole('region', { name: '서버 공유 자원', exact: true })
  206 |   await expect(
  207 |     resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }),
  208 |   ).toBeEnabled()
  209 |   await resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }).click()
  210 |   await resource.getByLabel('공유 원천 금액 · 1', { exact: true }).fill('3000000')
  211 |   await resource.getByRole('button', { name: '서버 자원 개정 저장', exact: true }).click()
  212 |   await expect(resource.getByTestId('investment-revision')).toContainText('세대 1')
  213 |   await resource
  214 |     .getByRole('combobox', { name: '배부 업무 A 고정 개정', exact: true })
  215 |     .selectOption(seed.firstServiceRevisionId)
  216 |   await resource
  217 |     .getByRole('combobox', { name: '배부 업무 B 고정 개정', exact: true })
  218 |     .selectOption(seed.secondServiceRevisionId)
  219 |   await resource.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  220 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  221 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 1')
  222 |   const poolId = await ref(page, 'resource'),
  223 |     allocationId = await ref(page, `allocationRevision-${poolId}`)
  224 |   const boundary = await (
  225 |     await request.post('/__ui-fixture/shared-boundary', {
  226 |       headers,
  227 |       data: { allocationRevisionId: allocationId },
  228 |     })
  229 |   ).json()
  230 |   const native = page.getByRole('region', { name: '공유 배부 native 원장·새 TC', exact: true })
  231 |   await native
  232 |     .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
  233 |     .fill(boundary.boundaryRevisionId)
  234 |   await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  235 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  236 |   await expect(native.getByTestId('shared-resource-unallocated')).toContainText('300,000 KRW')
  237 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  238 |   await page.getByRole('button', { name: '공유 배부 저장 취소', exact: true }).click()
  239 |   expect(nativeWrites).toHaveLength(0)
  240 |   const before = (await stats(request)).counts
  241 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  242 |   await page
  243 |     .getByRole('button', { name: '공유 배부 서버 저장', exact: true })
  244 |     .click({ clickCount: 3 })
  245 |   await expect(native.getByTestId('shared-native-ledger')).toContainText('현재 선택과 일치')
  246 |   expect(
  247 |     (await stats(request)).journal.filter(
  248 |       (r: { method: string; path: string }) =>
  249 |         r.method === 'POST' && r.path === base + '/shared-resource-ledgers',
  250 |     ),
  251 |   ).toHaveLength(1)
  252 |   const prefix = `shared-native:00000000-0000-4000-8000-000000000201:demo:${poolId}`,
  253 |     ledgerId = await ref(page, prefix + ':ledger')
  254 |   const original = await get<SharedResourceNativeView>(
  255 |     request,
  256 |     `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  257 |   )
  258 |   expect(original.allocation.original).toMatchObject({
  259 |     status: 'calculated',
  260 |     value: { amount: '3000000' },
  261 |   })
  262 |   expect(
  263 |     original.allocation.allocations
  264 |       .map((a) => (a.cost.status === 'calculated' ? a.cost.value.amount : null))
  265 |       .sort(),
  266 |   ).toEqual(['1800000', '900000'])
```