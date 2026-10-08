# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: repair.spec.ts >> 수리 독립 승인: 완전 비용 고정 참조·취소·선택·승인·예약·해제·현재 재조회·과거 승인 불변
- Location: test\e2e\enterprise-ui-v6v7\repair.spec.ts:266:5

# Error details

```
TimeoutError: locator.fill: Timeout 30000ms exceeded.
Call log:
  - waiting for getByLabel(/예산 가정 한도/).first()

```

# Page snapshot

```yaml
- generic [active] [ref=f3e1]:
  - generic [ref=f3e2]:
    - link "본문으로 이동" [ref=f3e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f3e4]:
      - button "전사 메뉴" [ref=f3e5]
      - generic [ref=f3e8]: 투자 조합
    - generic [ref=f3e9]:
      - banner [ref=f3e10]:
        - generic [ref=f3e11]:
          - generic [ref=f3e12]:
            - heading "투자 조합" [level=1] [ref=f3e13]
            - generic [ref=f3e14]: 합성 시연 데이터
          - paragraph [ref=f3e15]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=f3e16]:
            - generic [ref=f3e17]:
              - term [ref=f3e18]: 조직
              - definition [ref=f3e19]: 00000000-0000-4000-8000-000000000201
            - generic [ref=f3e20]:
              - term [ref=f3e21]: 업무
              - definition [ref=f3e22]: 월간 합성 문의 업무 · 1ae671ea-fa3a-4dba-aea3-c011c54187b5
            - generic [ref=f3e23]:
              - term [ref=f3e24]: 기간
              - definition [ref=f3e25]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=f3e26]:
              - term [ref=f3e27]: 기준 대안
              - definition [ref=f3e28]: 66be73d4-4f56-8ee1-85a9-9af1140550d3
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
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "대안 비교" [ref=f3e47] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "업무 정의·요구 조건" [ref=f3e48] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "비용·경제성" [ref=f3e49] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "운영 공수·수요·재투입" [ref=f3e50] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "공유 자원" [ref=f3e51] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "계약 조건" [ref=f3e52] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "투자 조합" [ref=f3e53] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "고정 검토·선택" [ref=f3e54] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "실적 정정" [ref=f3e55] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
            - link "상품 조건" [ref=f3e56] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a3c06070-6303-41fb-b44c-e179641c182f&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=66be73d4-4f56-8ee1-85a9-9af1140550d3
          - region "서버 투자 조합" [ref=f3e57]:
            - heading "서버 투자 조합" [level=2] [ref=f3e58]
            - generic [ref=f3e62]:
              - strong [ref=f3e63]: 합성 가정 · 서버 고정 개정
              - paragraph [ref=f3e64]: 고정 대안 평가를 참조합니다. 선택은 승인·예산 연결과 별도입니다.
            - generic [ref=f3e65]:
              - text: 조합 이름
              - textbox "조합 이름" [ref=f3e66]: 수리 정상 승인 합성 조합
            - generic [ref=f3e67]:
              - generic [ref=f3e68]:
                - text: 조합 목적
                - textbox "조합 목적" [ref=f3e69]: 완전 비용 fixed refs
              - group "고정 후보 1 · ad4dbf8c-2dbb-4d9b-9940-be947c084aa8" [ref=f3e70]:
                - generic [ref=f3e72]:
                  - checkbox "선택 안건 · 후보 1" [checked] [ref=f3e73]
                  - text: 선택 안건 · 후보 1
                - generic [ref=f3e74]:
                  - text: 검토 고정 개정 · 후보 1
                  - textbox "검토 고정 개정 · 후보 1" [ref=f3e75]: 6ebd58c3-26f4-84ab-8e68-2427c92d0977
                - generic [ref=f3e76]:
                  - text: 대안 고정 개정 · 후보 1
                  - textbox "대안 고정 개정 · 후보 1" [ref=f3e77]: 7a2e068d-f073-821d-887d-cbcbf9d855d0
                - generic [ref=f3e78]:
                  - text: 평가 실행 · 후보 1
                  - textbox "평가 실행 · 후보 1" [ref=f3e79]: 03dd029d-d896-8abf-8bef-39491badc07f
                - generic [ref=f3e80]:
                  - text: 평가 지문 · 후보 1
                  - textbox "평가 지문 · 후보 1" [ref=f3e81]: 0ad84d8fee2eb1270823d07954e7eb534f69b0f491785b3aecca9dcbfc7b6f0b
                - generic [ref=f3e82]:
                  - text: 시작 시각 · 후보 1
                  - textbox "시작 시각 · 후보 1" [ref=f3e83]: 2026-10-01T00:00:00.000Z
                - generic [ref=f3e84]:
                  - text: 준비 시각 · 후보 1
                  - textbox "준비 시각 · 후보 1" [ref=f3e85]: 2026-10-01T00:00:00.000Z
                - generic [ref=f3e86]:
                  - text: 적용 규모 · 후보 1
                  - textbox "적용 규모 · 후보 1" [ref=f3e87]: "1"
                - generic [ref=f3e88]:
                  - text: 공수 역할 · 후보 1
                  - textbox "공수 역할 · 후보 1" [ref=f3e89]: operator
                - generic [ref=f3e90]:
                  - text: 선행 후보 · 1
                  - listbox "선행 후보 · 1" [ref=f3e91]
              - button "새 고정 후보 입력" [ref=f3e92] [cursor=pointer]
              - paragraph [ref=f3e93]: 선행 후보는 미리보기·명시적 포함을 거쳐 새 조합 개정에 반영합니다. 누락 후보를 자동 구매·승인하지 않습니다.
            - button "서버 조합 개정 저장" [ref=f3e94] [cursor=pointer]
            - button "현재 권한으로 조합 다시 조회" [ref=f3e95] [cursor=pointer]
            - paragraph [ref=f3e96]: 고정 개정 cc74e72c-e554-47f5-b673-e74fd766f7c4 · 세대 1 · 수리 정상 승인 합성 조합
            - region "선행 검토·독립 투자 승인·예산 연결" [ref=f3e97]:
              - heading "선행 검토·독립 투자 승인·예산 연결" [level=2] [ref=f3e98]
              - button "누락 선행 후보 포함 미리보기" [ref=f3e99] [cursor=pointer]
              - generic [ref=f3e103]:
                - strong [ref=f3e104]: 선택과 승인·예산은 별도입니다
                - paragraph [ref=f3e105]: 미확인·직접비만 확인한 고정 평가를 승인하지 않습니다. 합성 승인·예산 기록은 실제 집행·지급·고객 효과가 아닙니다.
              - generic [ref=f3e106]:
                - text: 투자 승인 비용 기준
                - combobox "투자 승인 비용 기준" [ref=f3e107]:
                  - option "현금" [selected]
                  - option "기간 비용"
                  - option "확정 지급 가정"
              - generic [ref=f3e108]:
                - text: 투자 승인 한도 가정
                - textbox "투자 승인 한도 가정" [ref=f3e109]
              - generic [ref=f3e110]:
                - text: 투자 승인 이유
                - textbox "투자 승인 이유" [ref=f3e111]
              - generic [ref=f3e112]:
                - text: 투자 승인 후속 조건
                - textbox "투자 승인 후속 조건" [ref=f3e113]
              - button "독립 투자 승인 확인" [disabled] [ref=f3e114]
              - paragraph [ref=f3e115]: 합성 투자 승인 57347be3-67e4-40f1-9c4c-ee747028d599 · period_cost · 2000 KRW · 합성 완전 비용 1000을 확인한 독립 승인
              - button "현재 권한으로 승인·예산 다시 조회" [ref=f3e116] [cursor=pointer]
              - region "현재 투자 승인·예산 상태" [ref=f3e117]:
                - paragraph [ref=f3e118]: 현재 서버 조회 · 조직/모드와 고정 평가·근거의 현재 읽기 권리를 확인했습니다.
                - paragraph [ref=f3e119]: 승인 한도 2000 KRW · 한도 사용 0 KRW · 실제 지급 기록 0 KRW · 남은 한도 2000 KRW
                - region "고정 예산 사건과 현재 배정 가로 스크롤" [ref=f3e120]:
                  - table "고정 예산 사건과 현재 배정" [ref=f3e121]:
                    - rowgroup [ref=f3e122]:
                      - row [ref=f3e123]:
                        - columnheader "고정 사건" [ref=f3e124]
                        - columnheader "배정" [ref=f3e125]
                        - columnheader "상태" [ref=f3e126]
                        - columnheader "금액" [ref=f3e127]
                        - columnheader "원래 기준선" [ref=f3e128]
                        - columnheader "고정 기간 매핑" [ref=f3e129]
                    - rowgroup [ref=f3e130]:
                      - row [ref=f3e131]:
                        - cell "고정 사건 5020d5fe-b721-4cdd-889f-f0070d3f102d" [ref=f3e132]
                        - cell "배정 ffa7fd04-5deb-4bec-8af6-cc9262ea7563" [ref=f3e133]
                        - cell "상태 released" [ref=f3e134]
                        - cell "금액 1000 KRW" [ref=f3e135]
                        - cell "원래 기준선 연결 없음" [ref=f3e136]
                        - cell "고정 기간 매핑 매핑 없음" [ref=f3e137]
                      - row [ref=f3e138]:
                        - cell "고정 사건 8c597c06-c861-410b-866f-e22a83895676" [ref=f3e139]
                        - cell "배정 ffa7fd04-5deb-4bec-8af6-cc9262ea7563" [ref=f3e140]
                        - cell "상태 superseded" [ref=f3e141]
                        - cell "금액 1000 KRW" [ref=f3e142]
                        - cell "원래 기준선 연결 없음" [ref=f3e143]
                        - cell "고정 기간 매핑 매핑 없음" [ref=f3e144]
                - generic [ref=f3e145]:
                  - text: 현재 예산 배정 선택
                  - combobox "현재 예산 배정 선택" [ref=f3e146]:
                    - option "새 배정 준비 · 기존 사건 변경 없음"
                    - option "ffa7fd04-5deb-4bec-8af6-cc9262ea7563 · released · 1000 KRW" [selected]
                - paragraph [ref=f3e147]: superseded 사건은 이력으로 남습니다. 현재 reserved·linked만 한도 사용에 반영하며 지급은 별도로 표시합니다.
              - generic [ref=f3e148]:
                - text: 예산 예약 가정 금액
                - textbox "예산 예약 가정 금액" [ref=f3e149]
              - button "승인 한도에서 예산 가정 예약" [disabled] [ref=f3e150]
              - generic [ref=f3e151]:
                - text: 예산 기준선 ID
                - textbox "예산 기준선 ID" [ref=f3e152]
              - generic [ref=f3e153]:
                - text: 예산 프로젝트 ID
                - textbox "예산 프로젝트 ID" [ref=f3e154]: 7fda3c6a-7ee5-4261-bfe3-749824b199fc
              - generic [ref=f3e155]:
                - text: 기간·비용 기준 매핑 고정 개정
                - textbox "기간·비용 기준 매핑 고정 개정" [ref=f3e156]
              - button "현재 권한으로 기간·비용 매핑 조회" [disabled] [ref=f3e157]
              - button "예산 기준선 독립 연결" [disabled] [ref=f3e158]
              - button "예산 예약 해제" [disabled] [ref=f3e159]
              - paragraph [ref=f3e160]: 예산 기록 5020d5fe-b721-4cdd-889f-f0070d3f102d · released · baseline 재승인 현재 조회는 승인하지 않음 · 실제 지급 기록 별도
            - region "독립 프로젝트 예산 기준선" [ref=f3e161]:
              - heading "독립 프로젝트 예산 기준선" [level=2] [ref=f3e162]
              - generic [ref=f3e166]:
                - strong [ref=f3e167]: 합성 원래 계획 예산 · 투자 승인과 별도
                - paragraph [ref=f3e168]: 기존 프로젝트의 완료·완전 계산 run을 독립 예산으로 승인합니다. Enterprise 완전 비용 투자 승인이나 예약·연결을 대신하지 않습니다. 실제 지급·고객 승인이 아닙니다.
              - paragraph [ref=f3e169]: 고정 프로젝트 7fda3c6a-7ee5-4261-bfe3-749824b199fc
              - generic [ref=f3e170]:
                - text: 예산 승인 원래 계산 run ID
                - textbox "예산 승인 원래 계산 run ID" [ref=f3e171]
              - generic [ref=f3e172]:
                - text: 예산 승인 이유
                - textbox "예산 승인 이유" [ref=f3e173]
              - button "독립 예산 승인 확인" [disabled] [ref=f3e174]
              - button "현재 권한으로 예산 기준선 다시 조회" [ref=f3e175] [cursor=pointer]
              - region "고정 프로젝트 예산 기준선 가로 스크롤":
                - table "고정 프로젝트 예산 기준선":
                  - rowgroup [ref=f3e176]:
                    - row [ref=f3e177]:
                      - columnheader "기준선" [ref=f3e178]
                      - columnheader "상태" [ref=f3e179]
                      - columnheader "원래 run" [ref=f3e180]
                      - columnheader "원래 계산 금액" [ref=f3e181]
                      - columnheader "승인 이유" [ref=f3e182]
                  - rowgroup
            - button "서버 조합 미리보기" [ref=f3e183] [cursor=pointer]
            - button "서버 조합 고정 저장" [disabled] [ref=f3e184]
            - region "고정 서버 조합 결과" [ref=f3e185]:
              - paragraph [ref=f3e186]: 상태 feasible · 비용 범위 full_tca · 합성 의존 true · 지문 db459580fe4854120122cc5f3f27495a2f0698692edab0a396f3f41b9d05156f
              - paragraph [ref=f3e187]: 기간 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · KRW
              - region "고정 조합 비용 가로 스크롤" [ref=f3e188]:
                - table "고정 조합 비용" [ref=f3e189]:
                  - rowgroup [ref=f3e190]:
                    - row [ref=f3e191]:
                      - columnheader "비용 기준" [ref=f3e192]
                      - columnheader "같은 고정 입력의 비용" [ref=f3e193]
                  - rowgroup [ref=f3e194]:
                    - row [ref=f3e195]:
                      - rowheader "비용 기준 cash" [ref=f3e196]
                      - cell "같은 고정 입력의 비용 미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e197]
                    - row [ref=f3e198]:
                      - rowheader "비용 기준 period_cost" [ref=f3e199]
                      - cell "같은 고정 입력의 비용 1,000 KRW" [ref=f3e200]
                    - row [ref=f3e201]:
                      - rowheader "비용 기준 commitment" [ref=f3e202]
                      - cell "같은 고정 입력의 비용 미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e203]
                    - row [ref=f3e204]:
                      - rowheader "비용 기준 incremental" [ref=f3e205]
                      - cell "같은 고정 입력의 비용 미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e206]
                    - row [ref=f3e207]:
                      - rowheader "비용 기준 avoidable" [ref=f3e208]
                      - cell "같은 고정 입력의 비용 미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e209]
              - paragraph [ref=f3e210]: operator 공수 40분 · 0.666666666667시간
              - region "고정 조합 제약 가로 스크롤":
                - table "고정 조합 제약":
                  - rowgroup [ref=f3e211]:
                    - row [ref=f3e212]:
                      - columnheader "고정 제약" [ref=f3e213]
                      - columnheader "판정" [ref=f3e214]
                      - columnheader "사유" [ref=f3e215]
                  - rowgroup
              - paragraph [ref=f3e216]: 누락 선행 없음 · 자동 승인·구매 없음
              - group [ref=f3e217]:
                - generic "고정 후보·중복 제거 원천 확인" [ref=f3e218]
              - paragraph [ref=f3e219]: 최적 조합·실현 ROI·실측 기술 SLO로 해석하지 않습니다. 품질 미확인은 승인 보류 조건입니다.
            - paragraph [ref=f3e220]: 고정 평가 059bb247-4232-4110-bee2-3ffdc6d9c982 · 지문 db459580fe4854120122cc5f3f27495a2f0698692edab0a396f3f41b9d05156f
            - button "고정 조합 선택 기록" [ref=f3e221] [cursor=pointer]
            - button "서버 조합 CSV 받기" [ref=f3e222] [cursor=pointer]
            - paragraph [ref=f3e223]: 선택 ad6188fb-b47e-42d0-846c-dc38c7d9fdd6 · selected · 승인·예산 연결 전
  - button "Open Next.js Dev Tools" [ref=f3e229] [cursor=pointer]
  - alert [ref=f3e233]
```

# Test source

```ts
  244 |   await page.getByLabel('제거 가능성 가정 · 2').selectOption('yes')
  245 |   await click(page, '공유 원천 유지·배부 변화 미리보기')
  246 |   await expect(page.getByRole('region', { name: '고정 입력 투자 비교 결과' })).toContainText(
  247 |     '9,000,000 KRW',
  248 |   )
  249 |   await expect(page.getByRole('region', { name: '고정 입력 투자 비교 결과' })).toContainText(
  250 |     '7,000,000 KRW',
  251 |   )
  252 |   await expect(page.getByRole('region', { name: '고정 입력 투자 비교 결과' })).toContainText(
  253 |     '2,000,000 KRW',
  254 |   )
  255 |   await evidence(page, 'repair-resource-allocation-source-removal')
  256 |   await page.reload()
  257 |   await expect(page.getByRole('table', { name: '고정 공유 비용 배부' })).toContainText('1800000')
  258 |   await expect(
  259 |     page
  260 |       .getByRole('table', { name: '고정 공유 비용 배부' })
  261 |       .getByRole('cell', { name: '0 KRW', exact: true }),
  262 |   ).toBeVisible()
  263 |   await expect(page.getByText('원천 합계', { exact: false })).toContainText('미배분 1200000')
  264 | })
  265 | 
  266 | test('수리 독립 승인: 완전 비용 고정 참조·취소·선택·승인·예약·해제·현재 재조회·과거 승인 불변', async ({
  267 |   page,
  268 |   request,
  269 | }) => {
  270 |   const seed = await (await request.get('/__ui-fixture/repair-portfolio')).json()
  271 |   await ready(page, `portfolio?portfolio=${seed.portfolio.identity.id}`)
  272 |   await expect(page.getByTestId('investment-revision')).toContainText(seed.portfolio.revision.id)
  273 |   await click(page, '서버 조합 미리보기')
  274 |   await click(page, '서버 조합 고정 저장')
  275 |   await click(page, '조합 고정 취소')
  276 |   await expect(page.getByTestId('portfolio-fingerprint')).toHaveCount(0)
  277 |   await click(page, '서버 조합 고정 저장')
  278 |   await click(page, '조합 고정 저장 확인')
  279 |   await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  280 |   await click(page, '고정 조합 선택 기록')
  281 |   await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
  282 |   await page.getByLabel('투자 승인 비용 기준').selectOption('period_cost')
  283 |   await page.getByLabel('투자 승인 한도 가정').fill('2000')
  284 |   await page.getByLabel('투자 승인 이유').fill('합성 완전 비용 1000을 확인한 독립 승인')
  285 |   await click(page, '독립 투자 승인 확인')
  286 |   await click(page, '투자 승인 취소')
  287 |   await expect(page.getByTestId('investment-authorization')).toHaveCount(0)
  288 |   await click(page, '독립 투자 승인 확인')
  289 |   await click(page, '합성 투자 승인 저장')
  290 |   await expect(page.getByTestId('investment-authorization')).toContainText('period_cost · 2000 KRW')
  291 |   await page.getByLabel('예산 예약 가정 금액').fill('1000')
  292 |   await click(page, '승인 한도에서 예산 가정 예약')
  293 |   await expect(page.getByTestId('investment-budget-link')).toContainText('reserved')
  294 |   await evidence(page, 'repair-selected-authorized-reserved', {
  295 |     source: 'same UUID DB actual fixed full_tca synthetic refs',
  296 |   })
  297 |   await click(page, '예산 예약 해제')
  298 |   await expect(page.getByTestId('investment-budget-link')).toContainText('released')
  299 |   const portfolioId = seed.portfolio.identity.id,
  300 |     authorizationUrl = `${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`,
  301 |     budgetUrl = `${base}/portfolios/${portfolioId}/budget-links?dataMode=demo`,
  302 |     beforeReload = await (await request.get('/__ui-fixture/stats', { headers })).json()
  303 |   await page.reload()
  304 |   await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
  305 |   const authorizationRead = await request.get(authorizationUrl, { headers }),
  306 |     budgetRead = await request.get(budgetUrl, { headers })
  307 |   expect(authorizationRead.status()).toBe(200)
  308 |   expect(budgetRead.status()).toBe(200)
  309 |   expect(authorizationRead.headers()['cache-control']).toContain('no-store')
  310 |   expect(budgetRead.headers()['cache-control']).toContain('no-store')
  311 |   const head = await authorizationRead.json(),
  312 |     state = await budgetRead.json()
  313 |   expect(state.authorization).toEqual(head)
  314 |   expect(head.limit).toEqual({ amount: '2000', currency: 'KRW' })
  315 |   expect(state.summary.limitUsed.amount).toBe('0')
  316 |   expect(state.summary.remaining.amount).toBe('2000')
  317 |   expect(state.links.some((link: { status: string }) => link.status === 'superseded')).toBe(true)
  318 |   expect(state.links.some((link: { status: string }) => link.status === 'released')).toBe(true)
  319 |   await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  320 |   await expect(page.getByTestId('investment-budget-link')).toContainText('released')
  321 |   await expect(page.getByTestId('investment-budget-summary')).toContainText('남은 한도 2000 KRW')
  322 |   expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
  323 |     beforeReload.counts,
  324 |   )
  325 |   await page.setViewportSize({ width: 390, height: 844 })
  326 |   await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  327 |   await evidence(page, 'repair-approval-revisit-current-read', {
  328 |     head,
  329 |     state,
  330 |     noCachedFinancialApproval: true,
  331 |     readNoWrite: true,
  332 |     mobile: { width: 390, height: 844 },
  333 |   })
  334 |   await page.goto(`${root}/comparison`)
  335 |   await page.goBack()
  336 |   await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  337 |   expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
  338 |     beforeReload.counts,
  339 |   )
  340 |   // 새 편집 개정과 URL에 남은 과거 고정 평가를 승인 대상으로 혼동하지 않는다.
  341 |   await page
  342 |     .getByLabel(/예산 가정 한도/)
  343 |     .first()
> 344 |     .fill('3001')
      |      ^ TimeoutError: locator.fill: Timeout 30000ms exceeded.
  345 |   await click(page, '서버 조합 개정 저장')
  346 |   await expect(page.getByTestId('investment-revision')).not.toContainText(head.portfolioRevisionId)
  347 |   await page.reload()
  348 |   await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  349 |   await page.getByLabel('투자 승인 한도 가정').fill('2000')
  350 |   await page
  351 |     .getByLabel('투자 승인 이유')
  352 |     .fill('새 편집 개정은 아직 고정 평가를 선택하지 않았습니다.')
  353 |   await expect(
  354 |     page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  355 |   ).toBeDisabled()
  356 |   expect(await (await request.get(authorizationUrl, { headers })).json()).toEqual(head)
  357 |   await evidence(page, 'repair-current-edit-preserves-approval', {
  358 |     head,
  359 |     pastAuthorizationUnchanged: true,
  360 |     staleEvaluationApprovalBlocked: true,
  361 |   })
  362 |   const removed = await request.post('/__ui-fixture/control', {
  363 |     headers,
  364 |     data: { memberStatus: 'removed' },
  365 |   })
  366 |   expect(removed.status()).toBe(200)
  367 |   await click(page, '현재 권한으로 승인·예산 다시 조회')
  368 |   await expect(page.getByTestId('investment-authorization')).toHaveCount(0)
  369 |   await expect(page.getByTestId('investment-budget-summary')).toHaveCount(0)
  370 |   await expect(
  371 |     page.getByRole('region', { name: '현재 투자 승인·예산 상태', exact: true }),
  372 |   ).toHaveCount(0)
  373 |   expect((await request.get(authorizationUrl, { headers })).status()).toBe(404)
  374 |   expect((await request.get(budgetUrl, { headers })).status()).toBe(404)
  375 |   expect(
  376 |     (
  377 |       await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
  378 |     ).status(),
  379 |   ).toBe(200)
  380 |   await click(page, '현재 권한으로 승인·예산 다시 조회')
  381 |   await expect(page.getByTestId('investment-authorization')).toContainText(head.id)
  382 |   await evidence(page, 'repair-current-approval-access-restored', {
  383 |     headId: head.id,
  384 |     removedDetailsHidden: true,
  385 |     currentReadRestored: true,
  386 |   })
  387 | })
  388 | 
  389 | test('수리 P01: A+C+S 1000만·130시간 → B+C+S 1100만·150시간과 선행 명시 포함', async ({
  390 |   page,
  391 |   request,
  392 | }) => {
  393 |   await ready(page, 'portfolio')
  394 |   await click(page, '서버 조합 개정 저장')
  395 |   await click(page, '서버 조합 미리보기')
  396 |   const result = page.getByRole('region', { name: '저장 전 서버 조합 결과', exact: true })
  397 |   await expect(result).toContainText('10,000,000 KRW')
  398 |   await expect(result).toContainText('130시간')
  399 |   await evidence(page, 'repair-p01-ACS', {
  400 |     cash: '10000000',
  401 |     personHours: '130',
  402 |     quality: 'unknown',
  403 |     costScope: 'direct_only',
  404 |   })
  405 |   await page.getByLabel('선택 안건 · 후보 1', { exact: true }).uncheck()
  406 |   await page.getByLabel('선택 안건 · 후보 2', { exact: true }).check()
  407 |   await click(page, '서버 조합 개정 저장')
  408 |   await click(page, '서버 조합 미리보기')
  409 |   await expect(result).toContainText('11,000,000 KRW')
  410 |   await expect(result).toContainText('150시간')
  411 |   await expect(result).toContainText('violated')
  412 |   await expect(
  413 |     page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  414 |   ).toBeDisabled()
  415 |   await evidence(page, 'repair-p01-BCS', {
  416 |     cash: '11000000',
  417 |     personHours: '150',
  418 |     approval: 'blocked',
  419 |   })
  420 |   await page.getByLabel('선택 안건 · 후보 4', { exact: true }).uncheck()
  421 |   const previousRevision = await page.getByTestId('investment-revision').innerText()
  422 |   await click(page, '서버 조합 개정 저장')
  423 |   await expect(page.getByTestId('investment-revision')).not.toHaveText(previousRevision)
  424 |   const revision = await page.getByTestId('investment-revision').innerText()
  425 |   const portfolioId = new URL(page.url()).searchParams.get('portfolio')!
  426 |   const currentResponse = await request.get(`${base}/portfolios/${portfolioId}?dataMode=demo`, {
  427 |     headers,
  428 |   })
  429 |   expect(currentResponse.status()).toBe(200)
  430 |   const prerequisiteId = (await currentResponse.json()).revision.choices[3].id
  431 |   await click(page, '누락 선행 후보 포함 미리보기')
  432 |   await expect(page.getByText('추가될 선행 후보', { exact: false })).toContainText(
  433 |     `추가될 선행 후보 ${prerequisiteId}`,
  434 |   )
  435 |   expect(await page.getByTestId('investment-revision').innerText()).toBe(revision)
  436 |   await click(page, '선행 후보 명시적 포함 저장')
  437 |   await expect(page.getByLabel('선택 안건 · 후보 4', { exact: true })).toBeChecked()
  438 |   expect(await page.getByTestId('investment-revision').innerText()).not.toBe(revision)
  439 |   await evidence(page, 'repair-p01-explicit-dependency-inclusion')
  440 |   const stats = await (await request.get('/__ui-fixture/stats', { headers })).json()
  441 |   expect(
  442 |     stats.journal.filter(
  443 |       (entry: { path: string; status: number }) =>
  444 |         entry.path.endsWith('/dependency-inclusions') && entry.status === 201,
```