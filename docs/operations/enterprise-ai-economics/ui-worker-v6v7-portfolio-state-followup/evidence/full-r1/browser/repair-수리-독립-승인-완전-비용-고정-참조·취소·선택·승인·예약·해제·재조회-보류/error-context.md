# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: repair.spec.ts >> 수리 독립 승인: 완전 비용 고정 참조·취소·선택·승인·예약·해제·재조회 보류
- Location: test\e2e\enterprise-ui-v6v7\repair.spec.ts:266:5

# Error details

```
Error: expect(locator).toHaveCount(expected) failed

Locator:  getByTestId('investment-authorization')
Expected: 0
Received: 1
Timeout:  30000ms

Call log:
  - Expect "toHaveCount" getByTestId('investment-authorization') with timeout 30000ms
  - waiting for getByTestId('investment-authorization')
    62 × locator resolved to 1 element
       - unexpected value "1"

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
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
        - link "업무·안건" [ref=f1e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
        - link "대안·비용" [ref=f1e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
        - link "자원·계약" [ref=f1e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
        - link "투자·승인" [ref=f1e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
        - link "실적·근거" [ref=f1e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
      - button "메뉴 접기" [expanded] [ref=f1e39] [cursor=pointer]
    - generic [ref=f1e43]:
      - banner [ref=f1e44]:
        - generic [ref=f1e45]:
          - generic [ref=f1e46]:
            - heading "투자 조합" [level=1] [ref=f1e47]
            - generic [ref=f1e48]: 합성 시연 데이터
          - paragraph [ref=f1e49]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=f1e50]:
            - generic [ref=f1e51]:
              - term [ref=f1e52]: 조직
              - definition [ref=f1e53]: 00000000-0000-4000-8000-000000000201
            - generic [ref=f1e54]:
              - term [ref=f1e55]: 업무
              - definition [ref=f1e56]: 월간 합성 문의 업무 · 3ddab4b6-1897-4ad9-a97d-c87fdb97db07
            - generic [ref=f1e57]:
              - term [ref=f1e58]: 기간
              - definition [ref=f1e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=f1e60]:
              - term [ref=f1e61]: 기준 대안
              - definition [ref=f1e62]: 45472cb6-18ed-8c1b-8720-c5a138e11854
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
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "대안 비교" [ref=f1e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "업무 정의·요구 조건" [ref=f1e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "비용·경제성" [ref=f1e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "운영 공수·수요·재투입" [ref=f1e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "공유 자원" [ref=f1e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "계약 조건" [ref=f1e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "투자 조합" [ref=f1e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "고정 검토·선택" [ref=f1e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "실적 정정" [ref=f1e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
            - link "상품 조건" [ref=f1e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=1958852c-1d58-4f17-ad2f-18e187c411f9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=45472cb6-18ed-8c1b-8720-c5a138e11854
          - region "서버 투자 조합" [ref=f1e94]:
            - heading "서버 투자 조합" [level=2] [ref=f1e95]
            - generic [ref=f1e99]:
              - strong [ref=f1e100]: 합성 가정 · 서버 고정 개정
              - paragraph [ref=f1e101]: 고정 대안 평가를 참조합니다. 선택은 승인·예산 연결과 별도입니다.
            - generic [ref=f1e102]:
              - text: 조합 이름
              - textbox "조합 이름" [ref=f1e103]: 수리 정상 승인 합성 조합
            - generic [ref=f1e104]:
              - generic [ref=f1e105]:
                - text: 조합 목적
                - textbox "조합 목적" [ref=f1e106]: 완전 비용 fixed refs
              - group "고정 후보 1 · 62218be5-7bc9-45eb-bed2-c4777bac2d7f" [ref=f1e107]:
                - generic [ref=f1e109]:
                  - checkbox "선택 안건 · 후보 1" [checked] [ref=f1e110]
                  - text: 선택 안건 · 후보 1
                - generic [ref=f1e111]:
                  - text: 검토 고정 개정 · 후보 1
                  - textbox "검토 고정 개정 · 후보 1" [ref=f1e112]: 4b8372fa-c228-8bf8-8554-1b694be4e210
                - generic [ref=f1e113]:
                  - text: 대안 고정 개정 · 후보 1
                  - textbox "대안 고정 개정 · 후보 1" [ref=f1e114]: 5bd58f5e-f44c-8ca8-8828-6c46030194a2
                - generic [ref=f1e115]:
                  - text: 평가 실행 · 후보 1
                  - textbox "평가 실행 · 후보 1" [ref=f1e116]: 4df342f4-7e64-8320-82a4-ef6a40bfc219
                - generic [ref=f1e117]:
                  - text: 평가 지문 · 후보 1
                  - textbox "평가 지문 · 후보 1" [ref=f1e118]: ba069934cb15e2321a8d6afa1ca8a22e2fe2cbd6b70431d747a5442654091b84
                - generic [ref=f1e119]:
                  - text: 시작 시각 · 후보 1
                  - textbox "시작 시각 · 후보 1" [ref=f1e120]: 2026-10-01T00:00:00.000Z
                - generic [ref=f1e121]:
                  - text: 준비 시각 · 후보 1
                  - textbox "준비 시각 · 후보 1" [ref=f1e122]: 2026-10-01T00:00:00.000Z
                - generic [ref=f1e123]:
                  - text: 적용 규모 · 후보 1
                  - textbox "적용 규모 · 후보 1" [ref=f1e124]: "1"
                - generic [ref=f1e125]:
                  - text: 공수 역할 · 후보 1
                  - textbox "공수 역할 · 후보 1" [ref=f1e126]: operator
                - generic [ref=f1e127]:
                  - text: 선행 후보 · 1
                  - listbox "선행 후보 · 1" [ref=f1e128]
              - button "새 고정 후보 입력" [ref=f1e129] [cursor=pointer]
              - paragraph [ref=f1e130]: 선행 후보는 미리보기·명시적 포함을 거쳐 새 조합 개정에 반영합니다. 누락 후보를 자동 구매·승인하지 않습니다.
            - button "서버 조합 개정 저장" [ref=f1e131] [cursor=pointer]
            - button "현재 권한으로 조합 다시 조회" [ref=f1e132] [cursor=pointer]
            - paragraph [ref=f1e133]: 고정 개정 62c980fb-7ec0-485b-8342-e186ccc0528e · 세대 1 · 수리 정상 승인 합성 조합
            - region "선행 검토·독립 투자 승인·예산 연결" [ref=f1e134]:
              - heading "선행 검토·독립 투자 승인·예산 연결" [level=2] [ref=f1e135]
              - button "누락 선행 후보 포함 미리보기" [ref=f1e136] [cursor=pointer]
              - generic [ref=f1e140]:
                - strong [ref=f1e141]: 선택과 승인·예산은 별도입니다
                - paragraph [ref=f1e142]: 미확인·직접비만 확인한 고정 평가를 승인하지 않습니다. 합성 승인·예산 기록은 실제 집행·지급·고객 효과가 아닙니다.
              - generic [ref=f1e143]:
                - text: 투자 승인 비용 기준
                - combobox "투자 승인 비용 기준" [ref=f1e144]:
                  - option "현금" [selected]
                  - option "기간 비용"
                  - option "확정 지급 가정"
              - generic [ref=f1e145]:
                - text: 투자 승인 한도 가정
                - textbox "투자 승인 한도 가정" [ref=f1e146]
              - generic [ref=f1e147]:
                - text: 투자 승인 이유
                - textbox "투자 승인 이유" [ref=f1e148]
              - generic [ref=f1e149]:
                - text: 투자 승인 후속 조건
                - textbox "투자 승인 후속 조건" [ref=f1e150]
              - button "독립 투자 승인 확인" [disabled] [ref=f1e151]
              - paragraph [ref=f1e152]: 합성 투자 승인 e953dabb-b749-4ff4-8abd-8e76c0980504 · period_cost · 2000 KRW · 합성 완전 비용 1000을 확인한 독립 승인
              - button "현재 권한으로 승인·예산 다시 조회" [ref=f1e153] [cursor=pointer]
              - region "현재 투자 승인·예산 상태" [ref=f1e154]:
                - paragraph [ref=f1e155]: 현재 서버 조회 · 조직/모드와 고정 평가·근거의 현재 읽기 권리를 확인했습니다.
                - paragraph [ref=f1e156]: 승인 한도 2000 KRW · 한도 사용 0 KRW · 실제 지급 기록 0 KRW · 남은 한도 2000 KRW
                - region "고정 예산 사건과 현재 배정 가로 스크롤" [ref=f1e157]:
                  - table "고정 예산 사건과 현재 배정" [ref=f1e158]:
                    - rowgroup [ref=f1e159]:
                      - row [ref=f1e160]:
                        - columnheader "고정 사건" [ref=f1e161]
                        - columnheader "배정" [ref=f1e162]
                        - columnheader "상태" [ref=f1e163]
                        - columnheader "금액" [ref=f1e164]
                        - columnheader "원래 기준선" [ref=f1e165]
                        - columnheader "고정 기간 매핑" [ref=f1e166]
                    - rowgroup [ref=f1e167]:
                      - row [ref=f1e168]:
                        - cell "cd89ac39-32b1-4729-a147-ed41a03f580e" [ref=f1e169]
                        - cell "d04a001b-8b11-4f53-a018-29820d0530f1" [ref=f1e170]
                        - cell "superseded" [ref=f1e171]
                        - cell "1000 KRW" [ref=f1e172]
                        - cell "연결 없음" [ref=f1e173]
                        - cell "매핑 없음" [ref=f1e174]
                      - row [ref=f1e175]:
                        - cell "cdc73447-2a9b-4f47-8022-76623d3e0bde" [ref=f1e176]
                        - cell "d04a001b-8b11-4f53-a018-29820d0530f1" [ref=f1e177]
                        - cell "released" [ref=f1e178]
                        - cell "1000 KRW" [ref=f1e179]
                        - cell "연결 없음" [ref=f1e180]
                        - cell "매핑 없음" [ref=f1e181]
                - generic [ref=f1e182]:
                  - text: 현재 예산 배정 선택
                  - combobox "현재 예산 배정 선택" [ref=f1e183]:
                    - option "새 배정 준비 · 기존 사건 변경 없음"
                    - option "d04a001b-8b11-4f53-a018-29820d0530f1 · released · 1000 KRW" [selected]
                - paragraph [ref=f1e184]: superseded 사건은 이력으로 남습니다. 현재 reserved·linked만 한도 사용에 반영하며 지급은 별도로 표시합니다.
              - generic [ref=f1e185]:
                - text: 예산 예약 가정 금액
                - textbox "예산 예약 가정 금액" [ref=f1e186]
              - button "승인 한도에서 예산 가정 예약" [disabled] [ref=f1e187]
              - generic [ref=f1e188]:
                - text: 예산 기준선 ID
                - textbox "예산 기준선 ID" [ref=f1e189]
              - generic [ref=f1e190]:
                - text: 예산 프로젝트 ID
                - textbox "예산 프로젝트 ID" [ref=f1e191]: 39ad6242-08d4-4123-8ff9-578cba8fa01f
              - generic [ref=f1e192]:
                - text: 기간·비용 기준 매핑 고정 개정
                - textbox "기간·비용 기준 매핑 고정 개정" [ref=f1e193]
              - button "현재 권한으로 기간·비용 매핑 조회" [disabled] [ref=f1e194]
              - button "예산 기준선 독립 연결" [disabled] [ref=f1e195]
              - button "예산 예약 해제" [disabled] [ref=f1e196]
              - paragraph [ref=f1e197]: 예산 기록 cdc73447-2a9b-4f47-8022-76623d3e0bde · released · baseline 재승인 현재 조회는 승인하지 않음 · 실제 지급 기록 별도
            - region "독립 프로젝트 예산 기준선" [ref=f1e198]:
              - heading "독립 프로젝트 예산 기준선" [level=2] [ref=f1e199]
              - generic [ref=f1e203]:
                - strong [ref=f1e204]: 합성 원래 계획 예산 · 투자 승인과 별도
                - paragraph [ref=f1e205]: 기존 프로젝트의 완료·완전 계산 run을 독립 예산으로 승인합니다. Enterprise 완전 비용 투자 승인이나 예약·연결을 대신하지 않습니다. 실제 지급·고객 승인이 아닙니다.
              - paragraph [ref=f1e206]: 고정 프로젝트 39ad6242-08d4-4123-8ff9-578cba8fa01f
              - generic [ref=f1e207]:
                - text: 예산 승인 원래 계산 run ID
                - textbox "예산 승인 원래 계산 run ID" [ref=f1e208]
              - generic [ref=f1e209]:
                - text: 예산 승인 이유
                - textbox "예산 승인 이유" [ref=f1e210]
              - button "독립 예산 승인 확인" [disabled] [ref=f1e211]
              - button "현재 권한으로 예산 기준선 다시 조회" [ref=f1e212] [cursor=pointer]
              - region "고정 프로젝트 예산 기준선 가로 스크롤" [ref=f1e213]:
                - table "고정 프로젝트 예산 기준선" [ref=f1e214]:
                  - rowgroup [ref=f1e215]:
                    - row [ref=f1e216]:
                      - columnheader "기준선" [ref=f1e217]
                      - columnheader "상태" [ref=f1e218]
                      - columnheader "원래 run" [ref=f1e219]
                      - columnheader "원래 계산 금액" [ref=f1e220]
                      - columnheader "승인 이유" [ref=f1e221]
                  - rowgroup [ref=f1e222]:
                    - row [ref=f1e223]:
                      - rowheader "5fe26232-939f-45ca-bc53-599bc002bf7c" [ref=f1e224]
                      - cell "approved" [ref=f1e225]
                      - cell "e5edb2d5-78cc-44b5-aaac-2ef9c4558d90" [ref=f1e226]
                      - cell "1744731.744 USD" [ref=f1e227]
                      - cell "독립 합성 원래 계획 예산 검토" [ref=f1e228]
                    - row [ref=f1e229]:
                      - rowheader "5965deab-2e7b-4c92-b460-647dc4ff5bd8" [ref=f1e230]
                      - cell "superseded" [ref=f1e231]
                      - cell "e5edb2d5-78cc-44b5-aaac-2ef9c4558d90" [ref=f1e232]
                      - cell "1744731.744 USD" [ref=f1e233]
                      - cell "합성 mapping read fixture의 독립 원래 계획 기준선" [ref=f1e234]
              - paragraph [ref=f1e235]: 합성 예산 기준선 5fe26232-939f-45ca-bc53-599bc002bf7c · approved · e5edb2d5-78cc-44b5-aaac-2ef9c4558d90 · 790e23ace52d298a3aa160e8bf79cdfe1bbcc8060d4f91694f95a43c68c349b7
            - button "서버 조합 미리보기" [ref=f1e236] [cursor=pointer]
            - button "서버 조합 고정 저장" [disabled] [ref=f1e237]
            - region "고정 서버 조합 결과" [ref=f1e238]:
              - paragraph [ref=f1e239]: 상태 feasible · 비용 범위 full_tca · 합성 의존 true · 지문 8464a16ee431edffc6008145bbe3332b88a939a0d88efbcee577555f7cd66aaa
              - paragraph [ref=f1e240]: 기간 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · KRW
              - region "고정 조합 비용 가로 스크롤" [ref=f1e241]:
                - table "고정 조합 비용" [ref=f1e242]:
                  - rowgroup [ref=f1e243]:
                    - row [ref=f1e244]:
                      - columnheader "비용 기준" [ref=f1e245]
                      - columnheader "같은 고정 입력의 비용" [ref=f1e246]
                  - rowgroup [ref=f1e247]:
                    - row [ref=f1e248]:
                      - rowheader "cash" [ref=f1e249]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f1e250]
                    - row [ref=f1e251]:
                      - rowheader "period_cost" [ref=f1e252]
                      - cell "1,000 KRW" [ref=f1e253]
                    - row [ref=f1e254]:
                      - rowheader "commitment" [ref=f1e255]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f1e256]
                    - row [ref=f1e257]:
                      - rowheader "incremental" [ref=f1e258]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f1e259]
                    - row [ref=f1e260]:
                      - rowheader "avoidable" [ref=f1e261]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f1e262]
              - paragraph [ref=f1e263]: operator 공수 40분 · 0.666666666667시간
              - region "고정 조합 제약 가로 스크롤" [ref=f1e264]:
                - table "고정 조합 제약" [ref=f1e265]:
                  - rowgroup [ref=f1e266]:
                    - row [ref=f1e267]:
                      - columnheader "고정 제약" [ref=f1e268]
                      - columnheader "판정" [ref=f1e269]
                      - columnheader "사유" [ref=f1e270]
                  - rowgroup
              - paragraph [ref=f1e271]: 누락 선행 없음 · 자동 승인·구매 없음
              - group [ref=f1e272]:
                - generic "고정 후보·중복 제거 원천 확인" [ref=f1e273]
              - paragraph [ref=f1e274]: 최적 조합·실현 ROI·실측 기술 SLO로 해석하지 않습니다. 품질 미확인은 승인 보류 조건입니다.
            - paragraph [ref=f1e275]: 고정 평가 c549e0c4-fd70-4209-8ef9-5186cfef659e · 지문 8464a16ee431edffc6008145bbe3332b88a939a0d88efbcee577555f7cd66aaa
            - button "고정 조합 선택 기록" [ref=f1e276] [cursor=pointer]
            - button "서버 조합 CSV 받기" [ref=f1e277] [cursor=pointer]
            - paragraph [ref=f1e278]: 선택 58907e7e-ad0b-40f5-a118-d8b8886602b2 · selected · 승인·예산 연결 전
  - button "Open Next.js Dev Tools" [ref=f1e284] [cursor=pointer]
  - alert [ref=f1e288]
```

# Test source

```ts
  201 |   await evidence(page, 'repair-measurement-plan-revisit', {
  202 |     planStorage: 'browser only',
  203 |     billing: 'unrun: missing strict typed API',
  204 |   })
  205 | })
  206 | test('수리 공유 자원: 300만 60/30 배부·중단·900만→700만 조직 비용', async ({ page, request }) => {
  207 |   const bootstrap = await (await request.get('/__ui-fixture/bootstrap')).json()
  208 |   const created = await request.post(`${base}/services`, {
  209 |     headers: { ...headers, Origin: 'http://127.0.0.1:3192', 'Idempotency-Key': randomUUID() },
  210 |     data: {
  211 |       dataMode: 'demo',
  212 |       name: '동일 기간 합성 배부 업무 B',
  213 |       purpose: '배부 검증',
  214 |       ownerRole: 'operator',
  215 |       consumerScope: '합성',
  216 |       organizationalUnitId: null,
  217 |       effectivePeriod: bootstrap.resourceFields.period,
  218 |     },
  219 |   })
  220 |   expect(created.status(), await created.text()).toBe(201)
  221 |   const serviceB = await created.json()
  222 |   await ready(page, 'resources')
  223 |   for (const amount of ['3000000', '2000000', '4000000']) {
  224 |     await click(page, '공유 원천 비용 행 추가')
  225 |     await page
  226 |       .getByLabel(`공유 원천 금액 · ${await page.getByLabel(/공유 원천 금액/).count()}`, {
  227 |         exact: true,
  228 |       })
  229 |       .fill(amount)
  230 |   }
  231 |   await click(page, '서버 자원 개정 저장')
  232 |   await expect(page.getByTestId('investment-revision')).toBeVisible()
  233 |   await page.getByLabel('배부 업무 B 고정 개정').selectOption(serviceB.revision.id)
  234 |   await page.getByLabel('배부 비율 · 업무 A', { exact: true }).fill('0.6')
  235 |   await page.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  236 |   await click(page, '공유 비용 배부 개정 저장')
  237 |   await expect(page.getByRole('table', { name: '고정 공유 비용 배부' })).toContainText('1800000')
  238 |   await expect(page.getByRole('table', { name: '고정 공유 비용 배부' })).toContainText('900000')
  239 |   await expect(page.getByText('원천 합계', { exact: false })).toContainText('미배분 300000')
  240 |   await click(page, '업무 중단 · B 가정 배부 초안 변경')
  241 |   await click(page, '공유 비용 배부 개정 저장')
  242 |   await page.getByLabel('원천 범위 · 2').selectOption('direct')
  243 |   await page.getByLabel('직접비 제거 가정 · 2', { exact: true }).check()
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
  266 | test('수리 독립 승인: 완전 비용 고정 참조·취소·선택·승인·예약·해제·재조회 보류', async ({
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
  299 |   await page.reload()
  300 |   await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
> 301 |   await expect(page.getByTestId('investment-authorization')).toHaveCount(0)
      |                                                              ^ Error: expect(locator).toHaveCount(expected) failed
  302 |   await expect(
  303 |     page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  304 |   ).toBeDisabled()
  305 |   await expect(page.getByText(/현재 승인 상세 GET 계약 연결 전/)).toBeVisible()
  306 |   await evidence(page, 'repair-approval-revisit-current-read-pending', {
  307 |     currentAuthorizationRead: 'unrun: shared projection pending',
  308 |     noCachedFinancialApproval: true,
  309 |   })
  310 | })
  311 | 
  312 | test('수리 P01: A+C+S 1000만·130시간 → B+C+S 1100만·150시간과 선행 명시 포함', async ({
  313 |   page,
  314 |   request,
  315 | }) => {
  316 |   await ready(page, 'portfolio')
  317 |   await click(page, '서버 조합 개정 저장')
  318 |   await click(page, '서버 조합 미리보기')
  319 |   const result = page.getByRole('region', { name: '저장 전 서버 조합 결과', exact: true })
  320 |   await expect(result).toContainText('10,000,000 KRW')
  321 |   await expect(result).toContainText('130시간')
  322 |   await evidence(page, 'repair-p01-ACS', {
  323 |     cash: '10000000',
  324 |     personHours: '130',
  325 |     quality: 'unknown',
  326 |     costScope: 'direct_only',
  327 |   })
  328 |   await page.getByLabel('선택 안건 · 후보 1', { exact: true }).uncheck()
  329 |   await page.getByLabel('선택 안건 · 후보 2', { exact: true }).check()
  330 |   await click(page, '서버 조합 개정 저장')
  331 |   await click(page, '서버 조합 미리보기')
  332 |   await expect(result).toContainText('11,000,000 KRW')
  333 |   await expect(result).toContainText('150시간')
  334 |   await expect(result).toContainText('violated')
  335 |   await expect(
  336 |     page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  337 |   ).toBeDisabled()
  338 |   await evidence(page, 'repair-p01-BCS', {
  339 |     cash: '11000000',
  340 |     personHours: '150',
  341 |     approval: 'blocked',
  342 |   })
  343 |   await page.getByLabel('선택 안건 · 후보 4', { exact: true }).uncheck()
  344 |   const previousRevision = await page.getByTestId('investment-revision').innerText()
  345 |   await click(page, '서버 조합 개정 저장')
  346 |   await expect(page.getByTestId('investment-revision')).not.toHaveText(previousRevision)
  347 |   const revision = await page.getByTestId('investment-revision').innerText()
  348 |   const portfolioId = new URL(page.url()).searchParams.get('portfolio')!
  349 |   const currentResponse = await request.get(`${base}/portfolios/${portfolioId}?dataMode=demo`, {
  350 |     headers,
  351 |   })
  352 |   expect(currentResponse.status()).toBe(200)
  353 |   const prerequisiteId = (await currentResponse.json()).revision.choices[3].id
  354 |   await click(page, '누락 선행 후보 포함 미리보기')
  355 |   await expect(page.getByText('추가될 선행 후보', { exact: false })).toContainText(
  356 |     `추가될 선행 후보 ${prerequisiteId}`,
  357 |   )
  358 |   expect(await page.getByTestId('investment-revision').innerText()).toBe(revision)
  359 |   await click(page, '선행 후보 명시적 포함 저장')
  360 |   await expect(page.getByLabel('선택 안건 · 후보 4', { exact: true })).toBeChecked()
  361 |   expect(await page.getByTestId('investment-revision').innerText()).not.toBe(revision)
  362 |   await evidence(page, 'repair-p01-explicit-dependency-inclusion')
  363 |   const stats = await (await request.get('/__ui-fixture/stats', { headers })).json()
  364 |   expect(
  365 |     stats.journal.filter(
  366 |       (entry: { path: string; status: number }) =>
  367 |         entry.path.endsWith('/dependency-inclusions') && entry.status === 201,
  368 |     ).length,
  369 |   ).toBeGreaterThan(0)
  370 | })
  371 | test('수리 계약: 해지불가 3개월 가정 잔여 지급·전환 누락 의무·과거 고정 보존', async ({
  372 |   page,
  373 |   request,
  374 | }) => {
  375 |   await ready(page, 'contracts')
  376 |   await page.getByLabel('계약 종료 시각').fill('2026-12-01T00:00:00Z')
  377 |   await page.getByLabel('해지 조건').selectOption('non_cancellable')
  378 |   for (const [index, at] of [
  379 |     '2026-09-01T00:00:00Z',
  380 |     '2026-10-01T00:00:00Z',
  381 |     '2026-11-01T00:00:00Z',
  382 |   ].entries()) {
  383 |     await click(page, '가정 지급 일정 추가')
  384 |     await page.getByLabel(`지급 시각 · ${index + 1}`, { exact: true }).fill(at)
  385 |     await page.getByLabel(`현금 유출 금액 (음수) · ${index + 1}`, { exact: true }).fill('-1000000')
  386 |   }
  387 |   await click(page, '서버 계약 개정 저장')
  388 |   await expect(page.getByTestId('investment-revision')).toBeVisible()
  389 |   const oldRevision = await page.getByLabel('유지 계약 고정 개정').inputValue(),
  390 |     id = new URL(page.url()).searchParams.get('contract')!
  391 |   await click(page, '계약 유지·전환 잔여 의무 미리보기')
  392 |   await expect(
  393 |     page.getByRole('region', { name: '고정 입력 투자 비교 결과', exact: true }),
  394 |   ).toContainText('3,000,000 KRW')
  395 |   await evidence(page, 'repair-contract-three-months', {
  396 |     confidence: 'hypothesis',
  397 |     obligation: '3000000',
  398 |     customerLegalContract: 'unrun',
  399 |   })
  400 |   for (let i = 3; i > 0; i--) await click(page, `가정 지급 일정 삭제 · ${i}`)
  401 |   await click(page, '서버 계약 개정 저장')
```