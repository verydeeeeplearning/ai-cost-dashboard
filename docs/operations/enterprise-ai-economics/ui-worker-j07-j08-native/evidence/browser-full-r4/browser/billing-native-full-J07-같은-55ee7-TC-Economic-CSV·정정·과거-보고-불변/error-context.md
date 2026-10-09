# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: billing-native-full.spec.ts >> J07 같은 청구 업무 공수·품질/가치→native 원장→새 TC/Economic/CSV·정정·과거 보고 불변
- Location: test\e2e\enterprise-ui-v6v7\billing-native-full.spec.ts:37:5

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 0

@@ -2,11 +2,10 @@
    "cost": Object {
      "knownPartial": "25",
      "status": "unknown",
    },
    "outcome": Object {
-     "confidence": "assumed",
      "status": "calculated",
      "value": "80",
    },
    "roi": Object {
      "status": "unknown",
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
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
        - link "업무·안건" [ref=e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
        - link "대안·비용" [ref=e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
        - link "자원·계약" [ref=e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
        - link "투자·승인" [ref=e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
        - link "실적·근거" [ref=e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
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
              - definition [ref=e56]: 월간 합성 문의 업무 · 39fa619d-ed9f-4a22-a6d7-52247742e51e
            - generic [ref=e57]:
              - term [ref=e58]: 기간
              - definition [ref=e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=e60]:
              - term [ref=e61]: 기준 대안
              - definition [ref=e62]: bf4a5123-a5ef-8618-8090-67fe18d6742c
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
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "대안 비교" [ref=e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "업무 정의·요구 조건" [ref=e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "비용·경제성" [ref=e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "운영 공수·수요·재투입" [ref=e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "공유 자원" [ref=e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "계약 조건" [ref=e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "투자 조합" [ref=e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "고정 검토·선택" [ref=e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "실적 정정" [ref=e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
            - link "상품 조건" [ref=e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=e7a1d28f-9fee-48b9-9fc0-9cab63bdf46a&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=bf4a5123-a5ef-8618-8090-67fe18d6742c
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
              - generic [ref=e113]:
                - text: 고정 합성 청구 원문
                - combobox "고정 합성 청구 원문" [ref=e114]:
                  - option "B-CASH-BASE" [selected]
                  - option "B-CASH-CORRECTED"
                  - option "B-CASH-PARTIAL"
                  - option "B-CASH-TAX-CREDIT"
              - paragraph [ref=e115]: openai · enterprise-demo-account · 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · invoiced_cost · 합성 원문 SHA a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9 · parser billing-csv/1 / 93bfcbfc41f810e6acf10f27ae073d8a7bce6fb8a1c375d402e13996a82a4003
              - button "청구 미리보기 저장 확인" [ref=e116] [cursor=pointer]
              - button "현재 권한으로 청구 다시 조회" [ref=e117] [cursor=pointer]
              - generic [ref=e118]:
                - paragraph [ref=e119]: 청구 import d94f4449-141a-4dfb-b35f-524d17dfd756 · confirmed · complete · 원문 a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9
                - region "서버 합성 청구 원열 가로 스크롤" [ref=e120]:
                  - table "서버 합성 청구 원열" [ref=e121]:
                    - rowgroup [ref=e122]:
                      - row [ref=e123]:
                        - columnheader "행" [ref=e124]
                        - columnheader "원천 ID" [ref=e125]
                        - columnheader "금액" [ref=e126]
                        - columnheader "통화" [ref=e127]
                        - columnheader "구성" [ref=e128]
                        - columnheader "문제" [ref=e129]
                    - rowgroup [ref=e130]:
                      - row [ref=e131]:
                        - rowheader "2" [ref=e132]
                        - cell "synthetic-invoice-1" [ref=e133]
                        - cell "25" [ref=e134]
                        - cell "USD" [ref=e135]
                        - cell "charge" [ref=e136]
                        - cell "없음" [ref=e137]
                - paragraph [ref=e138]: 현재 겹치는 배치 없음 · 기존 완전자료 false
                - generic [ref=e139]:
                  - checkbox "현재 청구 배치 대체를 명시합니다" [ref=e140]
                  - text: 현재 청구 배치 대체를 명시합니다
                - button "청구 확정·정정 확인" [disabled] [ref=e141]
              - generic [ref=e142]:
                - paragraph [ref=e143]: 서버 admission 93b1b22c-442e-4fe7-a10e-a86d22844263 · source 22cbbf64-796c-4bd6-a0b4-f487ae35835a · capture 54cb4ab4-386c-479c-ad7a-77510934825b · 합성 의존 true
                - generic [ref=e144]:
                  - text: 청구 사건 ID · synthetic-invoice-1
                  - textbox "청구 사건 ID · synthetic-invoice-1" [ref=e145]: j07-native-invoice-event
                - generic [ref=e146]:
                  - text: 비교 구성 요소
                  - combobox "비교 구성 요소" [ref=e147]:
                    - option "charge만" [selected]
                    - option "charge·tax·credit"
                - group "같은 업무·기간의 고정 성과·가치 연결" [ref=e148]:
                  - paragraph [ref=e150]: 고정 개정 ID를 명시적으로 선택합니다. 서버가 업무·기간·정의·근거를 대조하며 미입력은 미산정으로 유지합니다. 연결 초안은 저장된 매핑을 변경하지 않습니다.
                  - generic [ref=e151]:
                    - text: 청구 업무 성과 자료 개정 ID
                    - textbox "청구 업무 성과 자료 개정 ID" [ref=e152]: e3382656-5c01-47d8-a9b4-8a26c783aed2
                  - generic [ref=e153]:
                    - text: 청구 업무 가치 개정 ID 목록
                    - textbox "청구 업무 가치 개정 ID 목록" [ref=e154]: 3e181d15-f98d-4d43-bd66-06487c6bf62b
                  - generic [ref=e155]:
                    - text: 청구 업무 고정 경제성 개정 ID
                    - textbox "청구 업무 고정 경제성 개정 ID" [ref=e156]
                - button "청구 비교 범위 새 개정 확인" [ref=e157] [cursor=pointer]
              - generic [ref=e158]:
                - paragraph [ref=e159]: 고정 비교 범위 12043c34-d757-4372-a2c0-3a06407e5f8a · 개정 b1d3b514-2e70-4225-959c-58f8198641be · generation 1 · hash 7dc53e85cb98f48732aa73a7148e36b3cbe155bc8ce65a0e65c7ae772b7af600
                - paragraph [ref=e160]: 업무 26703e68-3f9a-436c-9243-0d5f5f5d073a · 기간 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · USD · period_cost · charge
                - paragraph [ref=e161]: 원장 6b659110-fcdc-405c-8a2f-723aaf0c5c46 · 경계 c1e48df1-5fda-4294-ac75-3ec5cf3fadbd · 정의 74a67e45-4980-4cd4-88fb-8b28e05f59f9 · 선택 비용행 bcd7422b-874b-474f-9487-435b85565d76
                - generic [ref=e162]:
                  - text: 청구 비교 연결
                  - combobox "청구 비교 연결" [ref=e163]:
                    - option "선택 비용만"
                    - option "같은 범위의 성과·편익 확인" [selected]
                - button "선택 범위 청구 비교 새 조회" [ref=e164] [cursor=pointer]
              - button "이전 고정 청구 범위 조회" [ref=e165] [cursor=pointer]
              - button "매핑의 고정 경제성 결과 조회" [disabled] [ref=e166]
              - generic [ref=e167]:
                - paragraph [ref=e168]: 현재 비교 fingerprint 97335fb05a2dbb4fe1475f565707b4a210eb0068e0855548dd988e044c42bb10 · synthetic · 현재 청구 d94f4449-141a-4dfb-b35f-524d17dfd756
                - paragraph [ref=e169]: 계획 API 비용 25 USD · 같은 범위 청구 25 USD · 비용 차이 0 USD
                - paragraph [ref=e170]: 전체 TCA false · 전체 절감액 미산정 · saving null
                - paragraph [ref=e171]: 성과·편익 연결 unknown · COMPARISON_SCOPE_MISMATCH · 실현 ROI 미산정 · COMPARISON_SCOPE_MISMATCH
                - paragraph [ref=e172]: 차이 설명 unknown · COUNTERFACTUAL_MISSING · 인과 효과 미확인
                - group [ref=e173]:
                  - generic "고정 원문·파서·업무 매핑 근거" [ref=e174]
              - region "청구 업무의 합성 실적·가치 입력" [ref=e175]:
                - heading "청구 업무의 합성 실적·가치 입력" [level=2] [ref=e176]
                - generic [ref=e180]:
                  - strong [ref=e181]: 같은 업무·정의·기간
                  - paragraph [ref=e182]: 업무 26703e68-3f9a-436c-9243-0d5f5f5d073a · 정의 74a67e45-4980-4cd4-88fb-8b28e05f59f9. 기간 운영의 합성 공수·공동 품질·결과를 따로 고정합니다. 미래 코호트 완료나 실제 절감·재무 확인으로 표시하지 않습니다.
                - generic [ref=e183]:
                  - text: 청구 업무 실적 종류
                  - combobox "청구 업무 실적 종류" [ref=e184]:
                    - option "결과"
                    - option "공수"
                    - option "공동 품질·SLO" [selected]
                - generic [ref=e185]:
                  - text: 청구 업무 실적 JSON
                  - textbox "청구 업무 실적 JSON" [ref=e186]: "[ { \"serviceId\": \"26703e68-3f9a-436c-9243-0d5f5f5d073a\", \"definitionRevisionId\": \"74a67e45-4980-4cd4-88fb-8b28e05f59f9\", \"populationId\": \"cohort-1\", \"period\": { \"start\": \"2026-10-01T00:00:00.000Z\", \"end\": \"2026-11-01T00:00:00.000Z\", \"timeZone\": \"UTC\" }, \"occurredAt\": \"2026-10-01T00:00:00.000Z\", \"kind\": \"quality\", \"evaluationStage\": \"joint_quality_slo\", \"sourceRecordKey\": \"billing-quality-1\", \"populationCount\": \"100\", \"eligibleCount\": \"100\", \"missingCount\": \"0\", \"qualityPassedCount\": \"90\", \"sloPassedCount\": \"90\", \"jointPassedCount\": \"80\", \"jointBasis\": \"assumed_joint\", \"sampleMethod\": \"full_population\" } ]"
                - button "청구 업무 실적 현재 조회" [ref=e187] [cursor=pointer]
                - button "청구 업무 실적 미리보기 저장" [ref=e188] [cursor=pointer]
                - button "청구 업무 실적 검증" [disabled] [ref=e189]
                - button "청구 업무 실적 확정·정정 확인" [disabled] [ref=e190]
                - paragraph [ref=e191]: 84594d89-a2f6-496e-b8b0-fa1ebb26e16a · confirmed · 검증 오류 없음
                - paragraph [ref=e192]: quality · dataset 47de1d0b-5519-45eb-b771-a42644cd7d64 · 개정 e3382656-5c01-47d8-a9b4-8a26c783aed2 · generation 1 · assumed · 합성 true
                - generic [ref=e193]:
                  - text: 청구 업무 가치 가정 (USD)
                  - textbox "청구 업무 가치 가정 (USD)" [ref=e194]: "40"
                - button "청구 업무 가치 초안 저장 확인" [ref=e195] [cursor=pointer]
                - paragraph [ref=e196]: 개정 3e181d15-f98d-4d43-bd66-06487c6bf62b · draft · 합성 가정 · 실현 절감 미확인
                - button "현재 청구 업무 성과·가치를 비교 초안에 선택" [ref=e197] [cursor=pointer]
              - region "청구 원장 고정·새 TC·경제성" [ref=e198]:
                - heading "청구 원장 고정·새 TC·경제성" [level=2] [ref=e199]
                - generic [ref=e203]:
                  - strong [ref=e204]: 선택 청구를 새 기간 비용 원장으로 저장
                  - paragraph [ref=e205]: 고정 원문·mapping·현재 청구 지문을 서버가 대조합니다. 계획 원장은 보존합니다. 지급 근거가 없어 현금 일자는 미확인이고 다른 포함 비용의 누락은 남습니다.
                - button "청구 native 원장 저장·정정 확인" [ref=e206] [cursor=pointer]
                - button "청구 native 고정 결과 현재 조회" [ref=e207] [cursor=pointer]
                - generic [ref=e208]:
                  - paragraph [ref=e209]: 원장 6861333f-2ca1-46a3-87b1-ceffb88e93b3 · 개정 f0518d45-2e84-4fe0-b9eb-70fd6d78f991 · generation 1 · boundary d01ad918-4200-4197-9b96-38529d2b4718 · period_cost
                  - paragraph [ref=e210]: mapping b1d3b514-2e70-4225-959c-58f8198641be · bindingHash 0fbe3962f6aa92aef774718a9448463d0c35fa87975457cf0bff63fdc975d3e7 · 현재 선택 매핑 일치
                  - paragraph [ref=e211]: billing:8606ee47-7aec-4913-94df-873f1a58ebf0 · 25 USD · 현금 일자 미확인 · organization_record · assumed · hash 219ed7f7f648b2d2b3a5059b9bbf5dcc1b2ccdb8ac1e7696ac9c3f976d6f8e10
                - button "청구 원장의 새 TC 미리보기" [ref=e212] [cursor=pointer]
                - button "청구 새 TC 고정 확인" [disabled] [ref=e213]
                - generic [ref=e214]:
                  - paragraph [ref=e215]: run 6e9c659b-21a3-4cbb-835b-d7663eaf798b · fingerprint ad960b0701e5f136db7e4ab9f3dc8e8b207f7248a5f1d045ff8bc4a741eef46c · available
                  - paragraph [ref=e216]: 비용 기준 period_cost · 포함 범위 부분 · 누락 9개 · 합성 의존 있음
                  - paragraph [ref=e217]: 총비용 미산정 · LEDGER_INPUTS_MISSING · 확인 부분 25 USD
                  - paragraph [ref=e218]: 월 TCA 분자 / Goodput 분모 · 같은 고정 정의·기간의 유효 결과당 비용
                  - paragraph [ref=e219]: Goodput 80 item · joint_quality_slo · 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · cohort-1 · 코호트 미완료 · 합성 가정
                  - paragraph [ref=e220]: 유효 결과당 단가 미산정 · OUTCOME_COHORT_OPEN
                  - paragraph [ref=e221]: 미배분 25 USD · 실현 절감 주장 불가
                  - button "총비용 근거 상세" [ref=e222] [cursor=pointer]
                  - region "서버 고정 TC 비용 행 가로 스크롤" [ref=e223]:
                    - table "서버 고정 TC 비용 행" [ref=e224]:
                      - rowgroup [ref=e225]:
                        - row [ref=e226]:
                          - columnheader "고정 행" [ref=e227]
                          - columnheader "비용" [ref=e228]
                          - columnheader "총비용 포함" [ref=e229]
                          - columnheader "근거" [ref=e230]
                      - rowgroup [ref=e231]:
                        - row [ref=e232]:
                          - rowheader "billing:8606ee47-7aec-4913-94df-873f1a58ebf0 358728b7-5b1c-4599-b908-ef17ac4c5c69" [ref=e233]: billing:8606ee47-7aec-4913-94df-873f1a58ebf0358728b7-5b1c-4599-b908-ef17ac4c5c69
                          - cell "25 USD" [ref=e234]
                          - cell "포함" [ref=e235]
                          - cell [ref=e236]:
                            - button "근거 상세 · billing:8606ee47-7aec-4913-94df-873f1a58ebf0" [ref=e237] [cursor=pointer]
                  - generic [ref=e241]:
                    - strong [ref=e242]: 미확인 비용 확인 필요
                    - paragraph [ref=e243]: category.ai_seats, category.compute, category.facility_energy, category.data_search, category.platform, category.personnel, category.security_controls, category.model_development, category.change_management. 확인 부분은 전체 TCA가 아닙니다.
                - button "청구 TC CSV 내려받기" [ref=e244] [cursor=pointer]
                - paragraph [ref=e245]: 현재 고정 TC CSV · period_cost · 서버 권한 재확인 · 3행
                - generic [ref=e246]:
                  - text: 청구 경제성 투자 가정 (USD)
                  - textbox "청구 경제성 투자 가정 (USD)" [ref=e247]: "100"
                - button "청구 원장으로 새 경제성 평가 확인" [active] [ref=e248] [cursor=pointer]
              - region "서버 고정 검토 출력 · P01" [ref=e249]:
                - heading "서버 고정 검토 출력 · P01" [level=2] [ref=e250]
                - generic [ref=e251]:
                  - generic [ref=e255]:
                    - strong [ref=e256]: 합성 자료 · 서버 저장 출력
                    - paragraph [ref=e257]: 고정 실행과 현재 허용된 범위로 PDF/CSV를 저장합니다. 실제 고객 자료·승인·지급·외부 공유는 별도입니다.
                  - generic [ref=e258]:
                    - generic [ref=e259]:
                      - text: 출력 범위
                      - combobox "출력 범위" [ref=e260]:
                        - option "전체 고정 문서" [selected]
                        - option "제한 메타정보"
                    - generic [ref=e261]:
                      - text: 파일 형식
                      - combobox "파일 형식" [ref=e262]:
                        - option "PDF" [selected]
                        - option "CSV"
                    - button "고정 출력 저장" [ref=e263] [cursor=pointer]
                    - button "현재 권한으로 출력 다시 조회" [ref=e264] [cursor=pointer]
                    - button "저장 원본 다운로드" [disabled] [ref=e265]
                  - article "고정 서버 보고" [ref=e266]:
                    - heading "고정 TCA 검토" [level=3] [ref=e267]
                    - paragraph [ref=e268]: 기간 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · UTC · 통화 USD
                    - paragraph [ref=e269]: 자료 demo · 합성 의존 · 출력 full
                    - paragraph [ref=e270]: 고정 검토와 선택·투자 승인·지급·실행은 각각 별도 기록입니다. 합성 고정 검토로 승인을 생성하지 않습니다.
                    - generic [ref=e271]:
                      - term [ref=e272]: 고정 실행
                      - definition [ref=e273]: 6e9c659b-21a3-4cbb-835b-d7663eaf798b
                      - term [ref=e274]: 고정 fingerprint
                      - definition [ref=e275]: ad960b0701e5f136db7e4ab9f3dc8e8b207f7248a5f1d045ff8bc4a741eef46c
                      - term [ref=e276]: 입력 hash
                      - definition [ref=e277]: 6ae114827e66daf66317fe4b0b6a09c617320103867c11e24805d5dc01b27153
                      - term [ref=e278]: 결과 hash
                      - definition [ref=e279]: f38fe5daf3dfe9b7fecb41828eb3b5327dc36f5815302a9016064900708d4a63
                      - term [ref=e280]: 엔진
                      - definition [ref=e281]: tca-1.0.0
                      - term [ref=e282]: 출력 projection hash
                      - definition [ref=e283]: ecd65c8ebe9729d8874ff42d4089c7a4adb108204f71afde13517253dde88c8b
                    - group [ref=e284]:
                      - generic "고정 문서·연결 입력·검토 위치" [ref=e285]
                  - link "P01 고정 출력 페이지" [ref=e286] [cursor=pointer]:
                    - /url: /enterprise/synthetic-server/review-output?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&kind=tca&runId=6e9c659b-21a3-4cbb-835b-d7663eaf798b&fingerprint=ad960b0701e5f136db7e4ab9f3dc8e8b207f7248a5f1d045ff8bc4a741eef46c&returnPath=%2Fenterprise%2Fsynthetic-server%2Fscreens%2Factuals&returnPeriod=%7B%22start%22%3A%222026-10-01T00%3A00%3A00.000Z%22%2C%22end%22%3A%222026-11-01T00%3A00%3A00.000Z%22%2C%22timeZone%22%3A%22UTC%22%7D
              - region "서버 고정 경제성 결과" [ref=e287]:
                - heading "서버 고정 경제성 결과" [level=2] [ref=e288]
                - generic [ref=e292]:
                  - strong [ref=e293]: 고정 입력과 계산 상태
                  - paragraph [ref=e294]: 자료 모드 demo · 합성 의존 true. 비용·성과·가치·ROI는 각각의 서버 상태로 표시합니다. 이 조회는 승인·지급을 실행하지 않습니다.
                - generic [ref=e295]:
                  - paragraph [ref=e296]: run 1388f570-af6e-40da-969a-7ec9bb2911b0 · 업무 26703e68-3f9a-436c-9243-0d5f5f5d073a · 기간 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z · UTC
                  - paragraph [ref=e297]: 비용 unknown · LEDGER_INPUTS_MISSING · 알려진 부분 25 USD · 미입수 category.ai_seats / category.compute / category.facility_energy / category.data_search / category.platform / category.personnel / category.security_controls / category.model_development / category.change_management
                  - paragraph [ref=e298]: 성과 calculated · 80
                  - paragraph [ref=e299]: 가치 unknown · COST_INCOMPLETE · 근거 미확인
                  - paragraph [ref=e300]: ROI unknown · VALUE_UNKNOWN · 근거 미확인
                  - paragraph [ref=e301]: 입력 hash d39b19d03431a8c5a807dc4687f7fda9b8d8cc655ede57a3e4d4a423c4255b75 · 결과 hash 3438bc627ab93d3b381b35fc5fc28144772fbf6a9a93c12c0a8c67c63fa0aca6 · 고정 개정 지문 76d17e199cab19b9b6b9399ecc6581e5f66606f254fa7019966bfabc0ed76719
                  - paragraph [ref=e302]: 원장 f0518d45-2e84-4fe0-b9eb-70fd6d78f991 · 9d4a69cf3fd27765c6ffcf720825d09b8870163a05744acdfcf8dffcb1a734ef · 경계 d01ad918-4200-4197-9b96-38529d2b4718 · 1675139dbb48561cf4b915d1ddc8c67427e9cd4daa4746eaae552625051d7daf
                  - paragraph [ref=e303]: 성과 자료 e3382656-5c01-47d8-a9b4-8a26c783aed2 · 1eaaab195874f0055966eb975f403ca5b9b9861bb7dc476f4d745447360b76f5 · 정의 74a67e45-4980-4cd4-88fb-8b28e05f59f9 · 6c30952ad4052ca4d36362e995fd0f502717a2fffc01b07a17520c6a1edc2649
                  - paragraph [ref=e304]: 가치 개정 3e181d15-f98d-4d43-bd66-06487c6bf62b · b6a2e07fcdee2560a17aaddbe23945e66857c12e9a91da94a61ae63769c97b2c · 투자 가정 100 · 제한 COST_INCOMPLETE / ROI_INVESTMENT_ASSUMPTION
              - region "서버 고정 검토 출력 · P01" [ref=e305]:
                - heading "서버 고정 검토 출력 · P01" [level=2] [ref=e306]
                - generic [ref=e307]:
                  - generic [ref=e311]:
                    - strong [ref=e312]: 합성 자료 · 서버 저장 출력
                    - paragraph [ref=e313]: 고정 실행과 현재 허용된 범위로 PDF/CSV를 저장합니다. 실제 고객 자료·승인·지급·외부 공유는 별도입니다.
                  - generic [ref=e314]:
                    - generic [ref=e315]:
                      - text: 출력 범위
                      - combobox "출력 범위" [ref=e316]:
                        - option "전체 고정 문서" [selected]
                        - option "제한 메타정보"
                    - generic [ref=e317]:
                      - text: 파일 형식
                      - combobox "파일 형식" [ref=e318]:
                        - option "PDF" [selected]
                        - option "CSV"
                    - button "고정 출력 저장" [ref=e319] [cursor=pointer]
                    - button "현재 권한으로 출력 다시 조회" [ref=e320] [cursor=pointer]
                    - button "저장 원본 다운로드" [disabled] [ref=e321]
                  - article "고정 서버 보고" [ref=e322]:
                    - heading "고정 경제성 검토" [level=3] [ref=e323]
                    - paragraph [ref=e324]: 기간 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · UTC · 통화 USD
                    - paragraph [ref=e325]: 자료 demo · 합성 의존 · 출력 full
                    - paragraph [ref=e326]: 고정 검토와 선택·투자 승인·지급·실행은 각각 별도 기록입니다. 합성 고정 검토로 승인을 생성하지 않습니다.
                    - generic [ref=e327]:
                      - term [ref=e328]: 고정 실행
                      - definition [ref=e329]: 1388f570-af6e-40da-969a-7ec9bb2911b0
                      - term [ref=e330]: 고정 fingerprint
                      - definition [ref=e331]: 76d17e199cab19b9b6b9399ecc6581e5f66606f254fa7019966bfabc0ed76719
                      - term [ref=e332]: 입력 hash
                      - definition [ref=e333]: d39b19d03431a8c5a807dc4687f7fda9b8d8cc655ede57a3e4d4a423c4255b75
                      - term [ref=e334]: 결과 hash
                      - definition [ref=e335]: 3438bc627ab93d3b381b35fc5fc28144772fbf6a9a93c12c0a8c67c63fa0aca6
                      - term [ref=e336]: 엔진
                      - definition [ref=e337]: enterprise-economic-1.0.0
                      - term [ref=e338]: 출력 projection hash
                      - definition [ref=e339]: 4a4816865c4d2f1cd4cf2bc19873f9a3fa1b54179f767dbce7487ef657350811
                    - group [ref=e340]:
                      - generic "고정 문서·연결 입력·검토 위치" [ref=e341]
                  - link "P01 고정 출력 페이지" [ref=e342] [cursor=pointer]:
                    - /url: /enterprise/synthetic-server/review-output?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&kind=economic&runId=1388f570-af6e-40da-969a-7ec9bb2911b0&fingerprint=76d17e199cab19b9b6b9399ecc6581e5f66606f254fa7019966bfabc0ed76719&returnPath=%2Fenterprise%2Fsynthetic-server%2Fscreens%2Factuals&returnPeriod=%7B%22start%22%3A%222026-10-01T00%3A00%3A00.000Z%22%2C%22end%22%3A%222026-11-01T00%3A00%3A00.000Z%22%2C%22timeZone%22%3A%22UTC%22%7D
            - region "내부 자료 없는 합성 측정 계획" [ref=e343]:
              - heading "내부 자료 없는 합성 측정 계획" [level=2] [ref=e344]
              - generic [ref=e348]:
                - strong [ref=e349]: 브라우저 시연 계획
                - paragraph [ref=e350]: 내부 실적이 없어도 담당·첫 확인일·확인 임계값을 기록합니다. 서버 관측·승인·실현 ROI가 아닙니다.
              - generic [ref=e351]:
                - text: 첫 확인일
                - textbox "첫 확인일" [ref=e352]
              - generic [ref=e353]:
                - text: 자료 담당 역할
                - textbox "자료 담당 역할" [ref=e354]
              - generic [ref=e355]:
                - text: 필수 품질 확인 임계값
                - textbox "필수 품질 확인 임계값" [ref=e356]
              - generic [ref=e357]:
                - text: 유효 결과당 최대 비용 임계값
                - textbox "유효 결과당 최대 비용 임계값" [ref=e358]
              - button "합성 측정 계획 저장" [disabled] [ref=e359]
            - region "서버 실적 확인·정정" [ref=e360]:
              - heading "서버 실적 확인·정정" [level=2] [ref=e361]
              - generic [ref=e365]:
                - strong [ref=e366]: 합성 실적 · 서버 고정 개정
                - paragraph [ref=e367]: 미리보기·검증·확정은 각각 저장 단계입니다. 정정은 새 import와 같은 dataset의 현재 개정·generation으로 저장합니다.
              - generic [ref=e368]:
                - text: 실적 종류
                - combobox "실적 종류" [ref=e369]:
                  - option "결과 완료" [selected]
                  - option "품질 · 공동 판정"
                  - option "공수 · 원단위 시간"
                  - option "청구 · 위의 고정 합성 CSV 경로 이용" [disabled]
              - button "같은 종류의 합성 실적 예시 불러오기" [ref=e370] [cursor=pointer]
              - generic [ref=e371]:
                - text: 실적 JSON 입력
                - textbox "실적 JSON 입력" [ref=e372]: "[{\"kind\":\"outcome\",\"evaluationStage\":\"joint_quality_slo\",\"sourceRecordKey\":\"cross-0\",\"serviceId\":\"00000000-0000-4000-8000-000000001001\",\"definitionRevisionId\":\"00000000-0000-4000-8000-000000001002\",\"populationId\":\"cohort-1\",\"period\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"occurredAt\":\"2026-10-31T00:00:00.000Z\",\"outcomeId\":\"cross-0\",\"attemptNo\":1,\"status\":\"accepted\",\"qualityPassed\":true,\"sloPassed\":true,\"jointBasis\":\"direct_joint\",\"acceptedDraft\":false}]"
              - generic [ref=e373]:
                - text: 실적 코호트 ID
                - textbox "실적 코호트 ID" [ref=e374]: cohort-1
              - paragraph [ref=e375]: 같은 업무·정의·기간·코호트의 확정 실적은 기존 dataset을 조회한 뒤 정정합니다.
              - generic [ref=e376]:
                - text: 합성 실적 파일
                - button "합성 실적 파일" [ref=e377]
              - paragraph [ref=e378]: "선택 파일: 합성 실적 기본 파일 · 합성 JSON 실적 원천 · CSV parser 연결은 별도 검증 범위"
              - generic [ref=e379]:
                - button "서버 실적 미리보기 저장" [ref=e380] [cursor=pointer]
                - button "서버 실적 검증" [disabled] [ref=e381]
                - button "서버 실적 확정 확인" [disabled] [ref=e382]
                - button "서버 import 반려" [disabled] [ref=e383]
  - button "Open Next.js Dev Tools" [ref=e389] [cursor=pointer]
  - alert [ref=e393]
```

# Test source

```ts
  57  |   await expect(
  58  |     billing.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  59  |   ).toBeEnabled()
  60  |   await billingSave(page, '청구 미리보기 저장 확인')
  61  |   await expect(billing.getByTestId('billing-import')).toContainText('previewed')
  62  |   await billingSave(page, '청구 확정·정정 확인')
  63  |   await expect(billing.getByTestId('billing-import')).toContainText('confirmed')
  64  |   const datasets = []
  65  |   for (const kind of ['labor', 'quality'] as const) {
  66  |     await obs.getByLabel('청구 업무 실적 종류', { exact: true }).selectOption(kind)
  67  |     await obs.getByRole('button', { name: '청구 업무 실적 미리보기 저장', exact: true }).click()
  68  |     await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('preview')
  69  |     await obs.getByRole('button', { name: '청구 업무 실적 검증', exact: true }).click()
  70  |     await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('validated')
  71  |     await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
  72  |     await page.getByRole('button', { name: '청구 업무 입력 취소', exact: true }).click()
  73  |     await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
  74  |     await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
  75  |     await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText(kind)
  76  |     await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText(
  77  |       'generation 1',
  78  |     )
  79  |     datasets.push(await obs.getByTestId('billing-native-measurement-dataset').innerText())
  80  |   }
  81  |   await obs.getByRole('button', { name: '청구 업무 가치 초안 저장 확인', exact: true }).click()
  82  |   await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
  83  |   await expect(obs.getByTestId('billing-native-value')).toContainText('draft')
  84  |   await obs
  85  |     .getByRole('button', { name: '현재 청구 업무 성과·가치를 비교 초안에 선택', exact: true })
  86  |     .click()
  87  |   await billing
  88  |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  89  |     .fill('j07-native-invoice-event')
  90  |   await billingSave(page, '청구 비교 범위 고정 확인')
  91  |   await expect(billing.getByTestId('billing-mapping')).toContainText('generation 1')
  92  |   await billing.getByLabel('청구 비교 연결', { exact: true }).selectOption('cost_outcome_value')
  93  |   await billing.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  94  |   await expect(billing.getByTestId('billing-comparison')).toContainText('같은 범위 청구 25 USD')
  95  |   await expect(billing.getByTestId('billing-comparison')).toContainText('saving null')
  96  |   const mappingId = await ref(page, 'billingMapping'),
  97  |     prefix = `billing-native:${org}:${mappingId}`
  98  |   await native.getByRole('button', { name: '청구 native 원장 저장·정정 확인', exact: true }).click()
  99  |   await page.getByRole('button', { name: '청구 결과 저장 취소', exact: true }).click()
  100 |   expect((await stats(request)).counts.billing_native_ledgers).toBe(
  101 |     before.counts.billing_native_ledgers,
  102 |   )
  103 |   await native.getByRole('button', { name: '청구 native 원장 저장·정정 확인', exact: true }).click()
  104 |   await page
  105 |     .getByRole('button', { name: '청구 결과 서버 저장', exact: true })
  106 |     .evaluate((el: HTMLButtonElement) => {
  107 |       el.click()
  108 |       el.click()
  109 |       el.click()
  110 |     })
  111 |   await expect(native.getByTestId('billing-native-ledger')).toContainText('25 USD')
  112 |   const firstLedgerId = await ref(page, `${prefix}:ledger`),
  113 |     firstLedger = await read<BillingNativeLedgerView>(
  114 |       request,
  115 |       `billing-ledger-materializations/${firstLedgerId}?dataMode=demo`,
  116 |     )
  117 |   expect(firstLedger.generation).toBe(1)
  118 |   expect(firstLedger.revision.lines[0]).toMatchObject({
  119 |     cashDate: null,
  120 |     origin: 'organization_record',
  121 |     evidenceLevel: 'assumed',
  122 |     provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
  123 |   })
  124 |   expect((await stats(request)).counts.billing_native_ledgers).toBe(
  125 |     before.counts.billing_native_ledgers + 1,
  126 |   )
  127 |   await native.getByRole('button', { name: '청구 원장의 새 TC 미리보기', exact: true }).click()
  128 |   await expect(native.getByTestId('billing-native-tc-preview')).toContainText('확인 부분 25 USD')
  129 |   await resultSave(page, '청구 새 TC 고정 확인')
  130 |   await expect(native.getByTestId('billing-native-tc')).toContainText('확인 부분 25 USD')
  131 |   const firstTcId = await ref(page, `${prefix}:tc`),
  132 |     firstTc = await read<TcaEvaluationView>(request, `tca-evaluations/${firstTcId}?dataMode=demo`)
  133 |   expect(firstTc.document!.inputManifest.ledgerRevisionId).toBe(firstLedgerId)
  134 |   expect(firstTc.document!.inputManifest.costLineRevisions).toEqual(
  135 |     firstLedger.revision.lines.map((l) => ({ id: l.id, hash: l.payloadHash })),
  136 |   )
  137 |   expect(firstTc.document!.result.total.status).toBe('unknown')
  138 |   const csvResponse = page.waitForResponse(
  139 |     (r) =>
  140 |       r.request().method() === 'POST' && r.url().includes(`/tca-evaluations/${firstTcId}/export`),
  141 |   )
  142 |   await native.getByRole('button', { name: '청구 TC CSV 내려받기', exact: true }).click()
  143 |   const csv = await csvResponse
  144 |   expect(csv.status()).toBe(200)
  145 |   const csvBytes = await csv.body()
  146 |   expect(csvBytes.toString('utf8').split('\n')[0]).toContain('recognitionBasis')
  147 |   expect(csvBytes.toString('utf8')).toContain('period_cost')
  148 |   await resultSave(page, '청구 원장으로 새 경제성 평가 확인')
  149 |   await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 25 USD')
  150 |   const firstEconomicId = await ref(page, `${prefix}:economic`),
  151 |     firstEconomic = await read<ObservationViewDto>(
  152 |       request,
  153 |       `economic-evaluations/${firstEconomicId}?dataMode=demo`,
  154 |     )
  155 |   if (firstEconomic.revision.recordKind !== 'economic_evaluation')
  156 |     throw new Error('native Economic required')
> 157 |   expect(firstEconomic.revision.document).toMatchObject({
      |                                           ^ Error: expect(received).toMatchObject(expected)
  158 |     cost: { status: 'unknown', knownPartial: '25' },
  159 |     outcome: { status: 'calculated', value: '80', confidence: 'assumed' },
  160 |     value: { status: 'unknown' },
  161 |     roi: { status: 'unknown' },
  162 |     syntheticDependency: true,
  163 |   })
  164 |   expect(firstEconomic.revision.document.manifest.costLedgerRevisionId).toBe(firstLedgerId)
  165 |   const reportPanel = page
  166 |     .getByRole('region', { name: '서버 고정 검토 출력 · P01', exact: true })
  167 |     .last()
  168 |   await expect(
  169 |     reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }),
  170 |   ).toBeEnabled()
  171 |   await reportPanel.getByLabel('파일 형식', { exact: true }).selectOption('csv')
  172 |   const created = page.waitForResponse(
  173 |     (r) => r.request().method() === 'POST' && r.url().endsWith('/review-exports'),
  174 |   )
  175 |   await reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  176 |   await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  177 |   const receiptResponse = await created
  178 |   expect(receiptResponse.status()).toBe(201)
  179 |   const receipt = (await receiptResponse.json()) as EnterpriseReviewExportReceipt
  180 |   expect(receipt.fixed.runId).toBe(firstEconomicId)
  181 |   expect(receipt.fixed.fingerprint).toBe(firstEconomic.revision.payloadHash)
  182 |   const firstArtifactResponse = await request.get(
  183 |       `${base}/review-exports/${receipt.id}/download?dataMode=demo`,
  184 |       { headers },
  185 |     ),
  186 |     firstArtifact = await firstArtifactResponse.body()
  187 |   expect(createHash('sha256').update(firstArtifact).digest('hex')).toBe(receipt.contentHash)
  188 |   const countsBeforeRevisit = (await stats(request)).counts
  189 |   await page.reload()
  190 |   await expect(native.getByTestId('billing-native-ledger')).toContainText(firstLedgerId)
  191 |   await expect(page.getByTestId('server-native-economic')).toContainText(firstEconomicId)
  192 |   expect((await stats(request)).counts).toEqual(countsBeforeRevisit)
  193 |   // 같은 dataset에 품질을80→70으로 정정한다. 새 청구30은 별도 current billing mapping을 요구한다.
  194 |   await obs.getByLabel('청구 업무 실적 종류', { exact: true }).selectOption('quality')
  195 |   await obs.getByRole('button', { name: '청구 업무 실적 현재 조회', exact: true }).click()
  196 |   await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText('generation 1')
  197 |   const rows = JSON.parse(await obs.getByLabel('청구 업무 실적 JSON', { exact: true }).inputValue())
  198 |   rows[0].jointPassedCount = '70'
  199 |   await obs.getByLabel('청구 업무 실적 JSON', { exact: true }).fill(JSON.stringify(rows))
  200 |   await obs.getByRole('button', { name: '청구 업무 실적 미리보기 저장', exact: true }).click()
  201 |   await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('preview')
  202 |   await obs.getByRole('button', { name: '청구 업무 실적 검증', exact: true }).click()
  203 |   await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('validated')
  204 |   await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
  205 |   await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
  206 |   await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText('generation 2')
  207 |   await obs
  208 |     .getByRole('button', { name: '현재 청구 업무 성과·가치를 비교 초안에 선택', exact: true })
  209 |     .click()
  210 |   await billing.getByLabel('고정 합성 청구 원문', { exact: true }).selectOption('B-CASH-CORRECTED')
  211 |   await billingSave(page, '청구 미리보기 저장 확인')
  212 |   await expect(billing.getByTestId('billing-import')).toContainText('previewed')
  213 |   await billing.getByLabel('현재 청구 배치 대체를 명시합니다').check()
  214 |   await billingSave(page, '청구 확정·정정 확인')
  215 |   await expect(billing.getByTestId('billing-import')).toContainText('confirmed')
  216 |   await billing
  217 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  218 |     .fill('j07-native-invoice-event')
  219 |   await billingSave(page, '청구 비교 범위 새 개정 확인')
  220 |   await expect(billing.getByTestId('billing-mapping')).toContainText('generation 2')
  221 |   await billing.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  222 |   await expect(billing.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  223 |   await expect(billing.getByTestId('billing-comparison')).toContainText('비용 차이 5 USD')
  224 |   await expect(billing.getByTestId('billing-comparison')).toContainText('saving null')
  225 |   await resultSave(page, '청구 native 원장 저장·정정 확인')
  226 |   await expect(native.getByTestId('billing-native-ledger')).toContainText('generation 2')
  227 |   await expect(native.getByTestId('billing-native-ledger')).toContainText('30 USD')
  228 |   const secondLedgerId = await ref(page, `${prefix}:ledger`),
  229 |     secondLedger = await read<BillingNativeLedgerView>(
  230 |       request,
  231 |       `billing-ledger-materializations/${secondLedgerId}?dataMode=demo`,
  232 |     )
  233 |   expect(secondLedger.ledgerId).toBe(firstLedger.ledgerId)
  234 |   expect(secondLedger.materialization.bindingHash).not.toBe(firstLedger.materialization.bindingHash)
  235 |   await native.getByRole('button', { name: '청구 원장의 새 TC 미리보기', exact: true }).click()
  236 |   await expect(native.getByTestId('billing-native-tc-preview')).toContainText('확인 부분 30 USD')
  237 |   await resultSave(page, '청구 새 TC 고정 확인')
  238 |   await expect(native.getByTestId('billing-native-tc')).toContainText('확인 부분 30 USD')
  239 |   await resultSave(page, '청구 원장으로 새 경제성 평가 확인')
  240 |   await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 30 USD')
  241 |   await expect(page.getByTestId('server-native-economic')).toContainText('성과 calculated · 70')
  242 |   const secondTcId = await ref(page, `${prefix}:tc`),
  243 |     secondTc = await read<TcaEvaluationView>(
  244 |       request,
  245 |       `tca-evaluations/${secondTcId}?dataMode=demo`,
  246 |     ),
  247 |     secondEconomicId = await ref(page, `${prefix}:economic`),
  248 |     secondEconomic = await read<ObservationViewDto>(
  249 |       request,
  250 |       `economic-evaluations/${secondEconomicId}?dataMode=demo`,
  251 |     )
  252 |   expect(secondTc.fingerprint).not.toBe(firstTc.fingerprint)
  253 |   expect(secondEconomicId).not.toBe(firstEconomicId)
  254 |   expect(
  255 |     await read<BillingNativeLedgerView>(
  256 |       request,
  257 |       `billing-ledger-materializations/${firstLedgerId}?dataMode=demo`,
```