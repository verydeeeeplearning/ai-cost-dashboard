# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: billing-native-full.spec.ts >> J07 같은 청구 업무 공수·품질/가치→native 원장→새 TC/Economic/CSV·정정·과거 보고 불변
- Location: test\e2e\enterprise-ui-v6v7\billing-native-full.spec.ts:37:5

# Error details

```
TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
Call log:
  - waiting for getByRole('region', { name: '청구 업무의 합성 실적·가치 입력', exact: true }).getByLabel('청구 업무 실적 종류', { exact: true })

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
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
        - link "업무·안건" [ref=e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
        - link "대안·비용" [ref=e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
        - link "자원·계약" [ref=e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
        - link "투자·승인" [ref=e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
        - link "실적·근거" [ref=e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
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
              - definition [ref=e56]: 월간 합성 문의 업무 · c80313ca-f184-499f-8240-d612603cc0d8
            - generic [ref=e57]:
              - term [ref=e58]: 기간
              - definition [ref=e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=e60]:
              - term [ref=e61]: 기준 대안
              - definition [ref=e62]: 0bc295a9-4a09-8cdc-8225-9a965b7caf9b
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
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "대안 비교" [ref=e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "업무 정의·요구 조건" [ref=e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "비용·경제성" [ref=e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "운영 공수·수요·재투입" [ref=e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "공유 자원" [ref=e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "계약 조건" [ref=e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "투자 조합" [ref=e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "고정 검토·선택" [ref=e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "실적 정정" [ref=e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
            - link "상품 조건" [ref=e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=ce6180b0-241e-4a56-baf0-916910ddd624&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=0bc295a9-4a09-8cdc-8225-9a965b7caf9b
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
                - paragraph [ref=e119]: 청구 import 4cf1c725-4c4e-4d94-b62c-90e0555e1f5d · confirmed · complete · 원문 a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9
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
                - paragraph [ref=e143]: 서버 admission 90467bcc-318d-44e8-9a04-46dbe6c06ae3 · source 753bdd3a-e9d3-41aa-8fe1-9eed68962e8b · capture 0149026f-bea5-46d4-aa2f-86b20ca822e5 · 합성 의존 true
                - generic [ref=e144]:
                  - text: 청구 사건 ID · synthetic-invoice-1
                  - textbox "청구 사건 ID · synthetic-invoice-1" [ref=e145]
                - generic [ref=e146]:
                  - text: 비교 구성 요소
                  - combobox "비교 구성 요소" [ref=e147]:
                    - option "charge만" [selected]
                    - option "charge·tax·credit"
                - group "같은 업무·기간의 고정 성과·가치 연결" [ref=e148]:
                  - paragraph [ref=e150]: 고정 개정 ID를 명시적으로 선택합니다. 서버가 업무·기간·정의·근거를 대조하며 미입력은 미산정으로 유지합니다. 연결 초안은 저장된 매핑을 변경하지 않습니다.
                  - generic [ref=e151]:
                    - text: 청구 업무 성과 자료 개정 ID
                    - textbox "청구 업무 성과 자료 개정 ID" [ref=e152]
                  - generic [ref=e153]:
                    - text: 청구 업무 가치 개정 ID 목록
                    - textbox "청구 업무 가치 개정 ID 목록" [ref=e154]
                  - generic [ref=e155]:
                    - text: 청구 업무 고정 경제성 개정 ID
                    - textbox "청구 업무 고정 경제성 개정 ID" [ref=e156]
                - button "청구 비교 범위 고정 확인" [disabled] [ref=e157]
              - button "이전 고정 청구 범위 조회" [ref=e158] [cursor=pointer]
              - button "매핑의 고정 경제성 결과 조회" [disabled] [ref=e159]
              - region "청구 업무의 합성 실적·가치 입력" [ref=e160]:
                - heading "청구 업무의 합성 실적·가치 입력" [level=2] [ref=e161]
                - generic [ref=e165]:
                  - strong [ref=e166]: 같은 업무·정의·기간
                  - paragraph [ref=e167]: 업무 12008a25-652d-47b7-bf4a-0d35424e2c2f · 정의 aff4d0ba-215f-4e22-a96f-c4472d948c43. 기간 운영의 합성 공수·공동 품질·결과를 따로 고정합니다. 미래 코호트 완료나 실제 절감·재무 확인으로 표시하지 않습니다.
                - generic [ref=e168]:
                  - text: 청구 업무 실적 종류
                  - combobox "청구 업무 실적 종류" [ref=e169]:
                    - option "결과" [selected]
                    - option "공수"
                    - option "공동 품질·SLO"
                - generic [ref=e170]:
                  - text: 청구 업무 실적 JSON
                  - textbox "청구 업무 실적 JSON" [ref=e171]: "[ { \"serviceId\": \"12008a25-652d-47b7-bf4a-0d35424e2c2f\", \"definitionRevisionId\": \"aff4d0ba-215f-4e22-a96f-c4472d948c43\", \"populationId\": \"cohort-1\", \"period\": { \"start\": \"2026-10-01T00:00:00.000Z\", \"end\": \"2026-11-01T00:00:00.000Z\", \"timeZone\": \"UTC\" }, \"occurredAt\": \"2026-10-01T00:00:00.000Z\", \"kind\": \"outcome\", \"evaluationStage\": \"joint_quality_slo\", \"sourceRecordKey\": \"billing-outcome-1\", \"outcomeId\": \"billing-ticket-1\", \"attemptNo\": 1, \"status\": \"accepted\", \"qualityPassed\": true, \"sloPassed\": true, \"jointBasis\": \"direct_joint\", \"acceptedDraft\": false } ]"
                - button "청구 업무 실적 현재 조회" [ref=e172] [cursor=pointer]
                - button "청구 업무 실적 미리보기 저장" [ref=e173] [cursor=pointer]
                - button "청구 업무 실적 검증" [disabled] [ref=e174]
                - button "청구 업무 실적 확정·정정 확인" [disabled] [ref=e175]
                - generic [ref=e176]:
                  - text: 청구 업무 가치 가정 (USD)
                  - textbox "청구 업무 가치 가정 (USD)" [ref=e177]: "40"
                - button "청구 업무 가치 초안 저장 확인" [ref=e178] [cursor=pointer]
                - button "현재 청구 업무 성과·가치를 비교 초안에 선택" [disabled] [ref=e179]
            - region "내부 자료 없는 합성 측정 계획" [ref=e180]:
              - heading "내부 자료 없는 합성 측정 계획" [level=2] [ref=e181]
              - generic [ref=e185]:
                - strong [ref=e186]: 브라우저 시연 계획
                - paragraph [ref=e187]: 내부 실적이 없어도 담당·첫 확인일·확인 임계값을 기록합니다. 서버 관측·승인·실현 ROI가 아닙니다.
              - generic [ref=e188]:
                - text: 첫 확인일
                - textbox "첫 확인일" [ref=e189]
              - generic [ref=e190]:
                - text: 자료 담당 역할
                - textbox "자료 담당 역할" [ref=e191]
              - generic [ref=e192]:
                - text: 필수 품질 확인 임계값
                - textbox "필수 품질 확인 임계값" [ref=e193]
              - generic [ref=e194]:
                - text: 유효 결과당 최대 비용 임계값
                - textbox "유효 결과당 최대 비용 임계값" [ref=e195]
              - button "합성 측정 계획 저장" [disabled] [ref=e196]
            - region "서버 실적 확인·정정" [ref=e197]:
              - heading "서버 실적 확인·정정" [level=2] [ref=e198]
              - generic [ref=e202]:
                - strong [ref=e203]: 합성 실적 · 서버 고정 개정
                - paragraph [ref=e204]: 미리보기·검증·확정은 각각 저장 단계입니다. 정정은 새 import와 같은 dataset의 현재 개정·generation으로 저장합니다.
              - generic [ref=e205]:
                - text: 실적 종류
                - combobox "실적 종류" [ref=e206]:
                  - option "결과 완료" [selected]
                  - option "품질 · 공동 판정"
                  - option "공수 · 원단위 시간"
                  - option "청구 · 위의 고정 합성 CSV 경로 이용" [disabled]
              - button "같은 종류의 합성 실적 예시 불러오기" [ref=e207] [cursor=pointer]
              - generic [ref=e208]:
                - text: 실적 JSON 입력
                - textbox "실적 JSON 입력" [ref=e209]: "[{\"kind\":\"outcome\",\"evaluationStage\":\"joint_quality_slo\",\"sourceRecordKey\":\"cross-0\",\"serviceId\":\"00000000-0000-4000-8000-000000001001\",\"definitionRevisionId\":\"00000000-0000-4000-8000-000000001002\",\"populationId\":\"cohort-1\",\"period\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"occurredAt\":\"2026-10-31T00:00:00.000Z\",\"outcomeId\":\"cross-0\",\"attemptNo\":1,\"status\":\"accepted\",\"qualityPassed\":true,\"sloPassed\":true,\"jointBasis\":\"direct_joint\",\"acceptedDraft\":false}]"
              - generic [ref=e210]:
                - text: 실적 코호트 ID
                - textbox "실적 코호트 ID" [ref=e211]: cohort-1
              - paragraph [ref=e212]: 같은 업무·정의·기간·코호트의 확정 실적은 기존 dataset을 조회한 뒤 정정합니다.
              - generic [ref=e213]:
                - text: 합성 실적 파일
                - button "합성 실적 파일" [ref=e214]
              - paragraph [ref=e215]: "선택 파일: 합성 실적 기본 파일 · 합성 JSON 실적 원천 · CSV parser 연결은 별도 검증 범위"
              - generic [ref=e216]:
                - button "서버 실적 미리보기 저장" [ref=e217] [cursor=pointer]
                - button "서버 실적 검증" [disabled] [ref=e218]
                - button "서버 실적 확정 확인" [disabled] [ref=e219]
                - button "서버 import 반려" [disabled] [ref=e220]
  - button "Open Next.js Dev Tools" [ref=e226] [cursor=pointer]
  - alert [ref=e230]
```

# Test source

```ts
  1   | import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { resolve } from 'node:path'
  4   | import { createHash } from 'node:crypto'
  5   | import type { BillingNativeLedgerView } from '@/infrastructure/api-client/enterprise-billing-ledger-api-client'
  6   | import type { TcaEvaluationView } from '@/application/tca/evaluations'
  7   | import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
  8   | import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
  9   | const org = '00000000-0000-4000-8000-000000000201',
  10  |   base = `/api/organizations/${org}/enterprise`,
  11  |   headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  12  |   output = resolve(
  13  |     process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/j07-j08-native/browser',
  14  |     'billing-native',
  15  |   )
  16  | test.skip(process.env.ENTERPRISE_UI_J07_NATIVE !== 'true', '전용 same-service native fixture 필요')
  17  | async function read<T>(request: APIRequestContext, path: string): Promise<T> {
  18  |   const r = await request.get(base + '/' + path, { headers })
  19  |   expect(r.status(), await r.text()).toBe(200)
  20  |   expect(r.headers()['cache-control']).toContain('no-store')
  21  |   return r.json()
  22  | }
  23  | async function stats(request: APIRequestContext) {
  24  |   return (await request.get('/__ui-fixture/stats', { headers })).json()
  25  | }
  26  | async function ref(page: Page, name: string) {
  27  |   return page.evaluate((n) => sessionStorage.getItem(`enterprise-server-ref:${n}`)!, name)
  28  | }
  29  | async function billingSave(page: Page, name: string) {
  30  |   await page.getByRole('button', { name, exact: true }).click()
  31  |   await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click()
  32  | }
  33  | async function resultSave(page: Page, name: string) {
  34  |   await page.getByRole('button', { name, exact: true }).click()
  35  |   await page.getByRole('button', { name: '청구 결과 서버 저장', exact: true }).click()
  36  | }
  37  | test('J07 같은 청구 업무 공수·품질/가치→native 원장→새 TC/Economic/CSV·정정·과거 보고 불변', async ({
  38  |   page,
  39  |   request,
  40  | }) => {
  41  |   test.setTimeout(600000)
  42  |   await mkdir(output, { recursive: true })
  43  |   const before = await stats(request),
  44  |     commands: { path: string; key: string | null; body: unknown }[] = []
  45  |   page.on('request', (r) => {
  46  |     if (r.method() === 'POST' && r.url().includes('/enterprise/'))
  47  |       commands.push({
  48  |         path: new URL(r.url()).pathname,
  49  |         key: r.headers()['idempotency-key'] ?? null,
  50  |         body: r.postDataJSON(),
  51  |       })
  52  |   })
  53  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  54  |   const billing = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }),
  55  |     obs = page.getByRole('region', { name: '청구 업무의 합성 실적·가치 입력', exact: true }),
  56  |     native = page.getByRole('region', { name: '청구 원장 고정·새 TC·경제성', exact: true })
  57  |   await expect(
  58  |     billing.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  59  |   ).toBeEnabled()
  60  |   await billingSave(page, '청구 미리보기 저장 확인')
  61  |   await expect(billing.getByTestId('billing-import')).toContainText('previewed')
  62  |   await billingSave(page, '청구 확정·정정 확인')
  63  |   await expect(billing.getByTestId('billing-import')).toContainText('confirmed')
  64  |   const datasets = []
  65  |   for (const kind of ['labor', 'quality'] as const) {
> 66  |     await obs.getByLabel('청구 업무 실적 종류', { exact: true }).selectOption(kind)
      |                                                          ^ TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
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
  157 |   expect(firstEconomic.revision.document).toMatchObject({
  158 |     cost: { status: 'unknown', knownPartial: '25' },
  159 |     outcome: { status: 'calculated', value: '80', confidence: 'assumed' },
  160 |     value: { status: 'unknown' },
  161 |     roi: { status: 'unknown' },
  162 |     syntheticDependency: true,
  163 |   })
  164 |   expect(firstEconomic.revision.document.manifest.costLedgerRevisionId).toBe(firstLedgerId)
  165 |   const reportPanel = page
  166 |     .getByRole('region', { name: '서버 고정 검토 출력 · P01', exact: true })
```