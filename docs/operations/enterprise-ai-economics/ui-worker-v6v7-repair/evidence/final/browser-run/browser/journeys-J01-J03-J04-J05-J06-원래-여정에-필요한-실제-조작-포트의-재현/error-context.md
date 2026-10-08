# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: journeys.spec.ts >> J01/J03/J04/J05/J06 원래 여정에 필요한 실제 조작 포트의 재현
- Location: test\e2e\enterprise-ui-v6v7\journeys.spec.ts:155:5

# Error details

```
Error: EE-UX-01: organization-period-context

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: EE-UX-04: cash-period-switch

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

```
Error: J06: independent-approval-controls

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [active] [ref=f3e1]:
  - generic [ref=f3e2]:
    - link "본문으로 이동" [ref=f3e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f3e4]:
      - generic [ref=f3e5]: AI 비용 의사결정 대시보드
      - generic [ref=f3e6]:
        - link "전사 현황" [ref=f3e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview
        - link "업무·안건" [ref=f3e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service
        - link "대안·비용" [ref=f3e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison
        - link "자원·계약" [ref=f3e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources
        - link "투자·승인" [ref=f3e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio
        - link "실적·근거" [ref=f3e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals
      - button "메뉴 접기" [expanded] [ref=f3e39] [cursor=pointer]
    - generic [ref=f3e43]:
      - banner [ref=f3e44]:
        - generic [ref=f3e45]:
          - generic [ref=f3e46]:
            - heading "투자 조합" [level=1] [ref=f3e47]
            - generic [ref=f3e48]: 합성 시연 데이터
          - paragraph [ref=f3e49]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=f3e50]:
          - generic [ref=f3e51]:
            - text: 금액 기준
            - combobox "금액 기준" [ref=f3e52]:
              - option "현금 기준" [selected]
          - generic [ref=f3e53]:
            - text: 표시 통화
            - combobox "표시 통화" [ref=f3e54]:
              - option "KRW" [selected]
        - generic [ref=f3e55]: 편집 중
        - button "검토안 고정" [disabled] [ref=f3e58]
        - generic [ref=f3e59]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f3e60]:
        - generic [ref=f3e61]:
          - generic [ref=f3e65]:
            - strong [ref=f3e66]: 전용 로컬 서버 저장
            - paragraph [ref=f3e67]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f3e68]:
            - link "업무·검토 요약" [ref=f3e69] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=f3e70] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=f3e71] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=f3e72] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=f3e73] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=f3e74] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=f3e75] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=f3e76] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=f3e77] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=f3e78] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=f3e79] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - region "서버 투자 조합" [ref=f3e80]:
            - heading "서버 투자 조합" [level=2] [ref=f3e81]
            - generic [ref=f3e85]:
              - strong [ref=f3e86]: 합성 가정 · 서버 고정 개정
              - paragraph [ref=f3e87]: 고정 대안 평가를 참조합니다. 선택은 승인·예산 연결과 별도입니다.
            - generic [ref=f3e88]:
              - text: 조합 이름
              - textbox "조합 이름" [ref=f3e89]: PF-Q4 A/B+C+S 합성 조합
            - generic [ref=f3e90]:
              - generic [ref=f3e91]:
                - text: 조합 목적
                - textbox "조합 목적" [ref=f3e92]: P01 고정 현금 1천만원·130시간·품질 미확인·승인 전
              - group "고정 후보 1 · 56d64302-cf75-455e-b454-156cfc16f69f" [ref=f3e93]:
                - generic [ref=f3e95]:
                  - checkbox "선택 안건 · 후보 1" [checked] [ref=f3e96]
                  - text: 선택 안건 · 후보 1
                - generic [ref=f3e97]:
                  - text: 검토 고정 개정 · 후보 1
                  - textbox "검토 고정 개정 · 후보 1" [ref=f3e98]: b8730995-0b22-8b51-8d54-86d44d1e8c3d
                - generic [ref=f3e99]:
                  - text: 대안 고정 개정 · 후보 1
                  - textbox "대안 고정 개정 · 후보 1" [ref=f3e100]: aef62a26-6cf2-880b-8ed6-a374eebe4a55
                - generic [ref=f3e101]:
                  - text: 평가 실행 · 후보 1
                  - textbox "평가 실행 · 후보 1" [ref=f3e102]: b8706e14-0f13-8348-8f47-8d6ae3aec3da
                - generic [ref=f3e103]:
                  - text: 평가 지문 · 후보 1
                  - textbox "평가 지문 · 후보 1" [ref=f3e104]: 63f04731f20c82bf773add95c497ab6c9d621038444ef515aafadd6197815755
                - generic [ref=f3e105]:
                  - text: 시작 시각 · 후보 1
                  - textbox "시작 시각 · 후보 1" [ref=f3e106]: 2026-10-01T00:00:00Z
                - generic [ref=f3e107]:
                  - text: 준비 시각 · 후보 1
                  - textbox "준비 시각 · 후보 1" [ref=f3e108]: 2026-10-01T00:00:00Z
                - generic [ref=f3e109]:
                  - text: 적용 규모 · 후보 1
                  - textbox "적용 규모 · 후보 1" [ref=f3e110]: "1"
                - generic [ref=f3e111]:
                  - text: 공수 역할 · 후보 1
                  - textbox "공수 역할 · 후보 1" [ref=f3e112]: engineer
                - generic [ref=f3e113]:
                  - text: 선행 후보 · 1
                  - listbox "선행 후보 · 1" [ref=f3e114]:
                    - option "후보 2 · 0cb94a43-1c51-4854-a748-a6f15eba7116" [ref=f3e115]
                    - option "후보 3 · 8799e86e-4070-49b2-aa0e-b4dfad08f392" [ref=f3e116]
                    - option "후보 4 · 1569c1f0-9eb0-48bd-9416-4381ec493f22" [ref=f3e117]
              - group "고정 후보 2 · 0cb94a43-1c51-4854-a748-a6f15eba7116" [ref=f3e118]:
                - generic [ref=f3e120]:
                  - checkbox "선택 안건 · 후보 2" [ref=f3e121]
                  - text: 선택 안건 · 후보 2
                - generic [ref=f3e122]:
                  - text: 검토 고정 개정 · 후보 2
                  - textbox "검토 고정 개정 · 후보 2" [ref=f3e123]: 841ffe21-3bd4-8ec1-8147-a5fe2944aa22
                - generic [ref=f3e124]:
                  - text: 대안 고정 개정 · 후보 2
                  - textbox "대안 고정 개정 · 후보 2" [ref=f3e125]: bc28f183-57bb-80b4-8966-4fa69846b895
                - generic [ref=f3e126]:
                  - text: 평가 실행 · 후보 2
                  - textbox "평가 실행 · 후보 2" [ref=f3e127]: 19339512-b113-8446-831c-4bf8533b22f4
                - generic [ref=f3e128]:
                  - text: 평가 지문 · 후보 2
                  - textbox "평가 지문 · 후보 2" [ref=f3e129]: a47ee141ced425ffa39c3bd04557fd83ed3a01d102a1502c86061c796625bd5e
                - generic [ref=f3e130]:
                  - text: 시작 시각 · 후보 2
                  - textbox "시작 시각 · 후보 2" [ref=f3e131]: 2026-10-01T00:00:00Z
                - generic [ref=f3e132]:
                  - text: 준비 시각 · 후보 2
                  - textbox "준비 시각 · 후보 2" [ref=f3e133]: 2026-10-01T00:00:00Z
                - generic [ref=f3e134]:
                  - text: 적용 규모 · 후보 2
                  - textbox "적용 규모 · 후보 2" [ref=f3e135]: "1"
                - generic [ref=f3e136]:
                  - text: 공수 역할 · 후보 2
                  - textbox "공수 역할 · 후보 2" [ref=f3e137]: engineer
                - generic [ref=f3e138]:
                  - text: 선행 후보 · 2
                  - listbox "선행 후보 · 2" [ref=f3e139]:
                    - option "후보 1 · 56d64302-cf75-455e-b454-156cfc16f69f" [ref=f3e140]
                    - option "후보 3 · 8799e86e-4070-49b2-aa0e-b4dfad08f392" [ref=f3e141]
                    - option "후보 4 · 1569c1f0-9eb0-48bd-9416-4381ec493f22" [ref=f3e142]
              - group "고정 후보 3 · 8799e86e-4070-49b2-aa0e-b4dfad08f392" [ref=f3e143]:
                - generic [ref=f3e145]:
                  - checkbox "선택 안건 · 후보 3" [checked] [ref=f3e146]
                  - text: 선택 안건 · 후보 3
                - generic [ref=f3e147]:
                  - text: 검토 고정 개정 · 후보 3
                  - textbox "검토 고정 개정 · 후보 3" [ref=f3e148]: b086ed40-814a-866d-87b3-e95cf2e4402a
                - generic [ref=f3e149]:
                  - text: 대안 고정 개정 · 후보 3
                  - textbox "대안 고정 개정 · 후보 3" [ref=f3e150]: fa87d6e4-eead-895c-8417-e71a67875513
                - generic [ref=f3e151]:
                  - text: 평가 실행 · 후보 3
                  - textbox "평가 실행 · 후보 3" [ref=f3e152]: 841bc742-083f-81c6-86c2-698575d6bfcf
                - generic [ref=f3e153]:
                  - text: 평가 지문 · 후보 3
                  - textbox "평가 지문 · 후보 3" [ref=f3e154]: 4aae31e8b44fde6b2239f785cf0aa7000d56e4a7a9740e74e1253d3362568dd4
                - generic [ref=f3e155]:
                  - text: 시작 시각 · 후보 3
                  - textbox "시작 시각 · 후보 3" [ref=f3e156]: 2026-10-01T00:00:00Z
                - generic [ref=f3e157]:
                  - text: 준비 시각 · 후보 3
                  - textbox "준비 시각 · 후보 3" [ref=f3e158]: 2026-10-01T00:00:00Z
                - generic [ref=f3e159]:
                  - text: 적용 규모 · 후보 3
                  - textbox "적용 규모 · 후보 3" [ref=f3e160]: "1"
                - generic [ref=f3e161]:
                  - text: 공수 역할 · 후보 3
                  - textbox "공수 역할 · 후보 3" [ref=f3e162]: engineer
                - generic [ref=f3e163]:
                  - text: 선행 후보 · 3
                  - listbox "선행 후보 · 3" [ref=f3e164]:
                    - option "후보 1 · 56d64302-cf75-455e-b454-156cfc16f69f" [ref=f3e165]
                    - option "후보 2 · 0cb94a43-1c51-4854-a748-a6f15eba7116" [ref=f3e166]
                    - option "후보 4 · 1569c1f0-9eb0-48bd-9416-4381ec493f22" [selected] [ref=f3e167]
              - group "고정 후보 4 · 1569c1f0-9eb0-48bd-9416-4381ec493f22" [ref=f3e168]:
                - generic [ref=f3e170]:
                  - checkbox "선택 안건 · 후보 4" [checked] [ref=f3e171]
                  - text: 선택 안건 · 후보 4
                - generic [ref=f3e172]:
                  - text: 검토 고정 개정 · 후보 4
                  - textbox "검토 고정 개정 · 후보 4" [ref=f3e173]: 3b1bd8cb-649a-8c91-894c-8a8a93a1dd1a
                - generic [ref=f3e174]:
                  - text: 대안 고정 개정 · 후보 4
                  - textbox "대안 고정 개정 · 후보 4" [ref=f3e175]: 58e9fc4a-9032-8bfe-8085-1021e6040c32
                - generic [ref=f3e176]:
                  - text: 평가 실행 · 후보 4
                  - textbox "평가 실행 · 후보 4" [ref=f3e177]: cc650bfa-0d81-88c6-83ab-35db977532ef
                - generic [ref=f3e178]:
                  - text: 평가 지문 · 후보 4
                  - textbox "평가 지문 · 후보 4" [ref=f3e179]: 992073087ed40b771177da9fec225f8c17988cdbe544b4fb15af8c84901b73fa
                - generic [ref=f3e180]:
                  - text: 시작 시각 · 후보 4
                  - textbox "시작 시각 · 후보 4" [ref=f3e181]: 2026-10-01T00:00:00Z
                - generic [ref=f3e182]:
                  - text: 준비 시각 · 후보 4
                  - textbox "준비 시각 · 후보 4" [ref=f3e183]: 2026-10-01T00:00:00Z
                - generic [ref=f3e184]:
                  - text: 적용 규모 · 후보 4
                  - textbox "적용 규모 · 후보 4" [ref=f3e185]: "1"
                - generic [ref=f3e186]:
                  - text: 공수 역할 · 후보 4
                  - textbox "공수 역할 · 후보 4" [ref=f3e187]: engineer
                - generic [ref=f3e188]:
                  - text: 선행 후보 · 4
                  - listbox "선행 후보 · 4" [ref=f3e189]:
                    - option "후보 1 · 56d64302-cf75-455e-b454-156cfc16f69f" [ref=f3e190]
                    - option "후보 2 · 0cb94a43-1c51-4854-a748-a6f15eba7116" [ref=f3e191]
                    - option "후보 3 · 8799e86e-4070-49b2-aa0e-b4dfad08f392" [ref=f3e192]
              - button "새 고정 후보 입력" [ref=f3e193] [cursor=pointer]
              - paragraph [ref=f3e194]: 선행 후보는 미리보기·명시적 포함을 거쳐 새 조합 개정에 반영합니다. 누락 후보를 자동 구매·승인하지 않습니다.
              - generic [ref=f3e195]:
                - text: cash 예산 가정 한도 · 1
                - textbox "cash 예산 가정 한도 · 1" [ref=f3e196]: "10000000"
              - generic [ref=f3e197]:
                - text: 공수 한도 분 · engineer
                - textbox "공수 한도 분 · engineer" [ref=f3e198]: "9600"
            - button "서버 조합 개정 저장" [ref=f3e199] [cursor=pointer]
            - button "현재 권한으로 조합 다시 조회" [ref=f3e200] [cursor=pointer]
            - paragraph [ref=f3e201]: 고정 개정 e19183d9-c938-4eb8-85be-1ad40a1953d5 · 세대 1 · PF-Q4 A/B+C+S 합성 조합
            - region "선행 검토·독립 투자 승인·예산 연결" [ref=f3e202]:
              - heading "선행 검토·독립 투자 승인·예산 연결" [level=2] [ref=f3e203]
              - button "누락 선행 후보 포함 미리보기" [ref=f3e204] [cursor=pointer]
              - generic [ref=f3e208]:
                - strong [ref=f3e209]: 선택과 승인·예산은 별도입니다
                - paragraph [ref=f3e210]: 미확인·직접비만 확인한 고정 평가를 승인하지 않습니다. 합성 승인·예산 기록은 실제 집행·지급·고객 효과가 아닙니다.
              - generic [ref=f3e211]:
                - text: 투자 승인 비용 기준
                - combobox "투자 승인 비용 기준" [ref=f3e212]:
                  - option "현금" [selected]
                  - option "기간 비용"
                  - option "확정 지급 가정"
              - generic [ref=f3e213]:
                - text: 투자 승인 한도 가정
                - textbox "투자 승인 한도 가정" [ref=f3e214]
              - generic [ref=f3e215]:
                - text: 투자 승인 이유
                - textbox "투자 승인 이유" [ref=f3e216]
              - generic [ref=f3e217]:
                - text: 투자 승인 후속 조건
                - textbox "투자 승인 후속 조건" [ref=f3e218]
              - button "독립 투자 승인 확인" [disabled] [ref=f3e219]
              - paragraph [ref=f3e220]: 승인 보류 · 선택된 완전 비용·필수 조건 확인 전입니다. unknown/direct_only를 full_tca로 바꾸지 않습니다.
              - generic [ref=f3e221]:
                - text: 예산 예약 가정 금액
                - textbox "예산 예약 가정 금액" [ref=f3e222]
              - button "승인 한도에서 예산 가정 예약" [disabled] [ref=f3e223]
              - generic [ref=f3e224]:
                - text: 예산 기준선 ID
                - textbox "예산 기준선 ID" [ref=f3e225]
              - generic [ref=f3e226]:
                - text: 예산 프로젝트 ID
                - textbox "예산 프로젝트 ID" [ref=f3e227]: 54b306a9-b363-4890-b338-3613c27d17f8
              - generic [ref=f3e228]:
                - text: 기간·비용 기준 매핑 고정 개정
                - textbox "기간·비용 기준 매핑 고정 개정" [ref=f3e229]
              - button "예산 기준선 독립 연결" [disabled] [ref=f3e230]
              - button "예산 예약 해제" [disabled] [ref=f3e231]
            - button "서버 조합 미리보기" [ref=f3e232] [cursor=pointer]
            - button "서버 조합 고정 저장" [ref=f3e233] [cursor=pointer]
            - paragraph [ref=f3e234]: 미리보기 지문 c2cdac7afb6ff940a6406f123fe32bea690cecbefb2a2c21c6e9348389d0792b · 고정 전
            - region "저장 전 서버 조합 결과" [ref=f3e235]:
              - paragraph [ref=f3e236]: 상태 unknown · 비용 범위 direct_only · 합성 의존 true · 지문 c2cdac7afb6ff940a6406f123fe32bea690cecbefb2a2c21c6e9348389d0792b
              - paragraph [ref=f3e237]: 기간 2026-10-01T00:00:00Z ~ 2027-01-01T00:00:00Z · KRW
              - region "조합 미리보기 비용 가로 스크롤" [ref=f3e238]:
                - table "조합 미리보기 비용" [ref=f3e239]:
                  - rowgroup [ref=f3e240]:
                    - row [ref=f3e241]:
                      - columnheader "비용 기준" [ref=f3e242]
                      - columnheader "같은 고정 입력의 비용" [ref=f3e243]
                  - rowgroup [ref=f3e244]:
                    - row [ref=f3e245]:
                      - rowheader "cash" [ref=f3e246]
                      - cell "10,000,000 KRW" [ref=f3e247]
                    - row [ref=f3e248]:
                      - rowheader "period_cost" [ref=f3e249]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e250]
                    - row [ref=f3e251]:
                      - rowheader "commitment" [ref=f3e252]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e253]
                    - row [ref=f3e254]:
                      - rowheader "incremental" [ref=f3e255]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e256]
                    - row [ref=f3e257]:
                      - rowheader "avoidable" [ref=f3e258]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e259]
              - paragraph [ref=f3e260]: engineer 공수 7,800분 · 130시간
              - region "조합 미리보기 제약 가로 스크롤" [ref=f3e261]:
                - table "조합 미리보기 제약" [ref=f3e262]:
                  - rowgroup [ref=f3e263]:
                    - row [ref=f3e264]:
                      - columnheader "고정 제약" [ref=f3e265]
                      - columnheader "판정" [ref=f3e266]
                      - columnheader "사유" [ref=f3e267]
                  - rowgroup [ref=f3e268]:
                    - row [ref=f3e269]:
                      - rowheader "1569c1f0-9eb0-48bd-9416-4381ec493f22" [ref=f3e270]
                      - cell "unknown" [ref=f3e271]
                      - cell "QUALITY_REQUIREMENT_UNCONFIRMED" [ref=f3e272]
                    - row [ref=f3e273]:
                      - rowheader "31e5b324-6ff1-4a86-9576-d012266d7eba" [ref=f3e274]
                      - cell "unknown" [ref=f3e275]
                      - cell "QUALITY_UNCONFIRMED" [ref=f3e276]
                    - row [ref=f3e277]:
                      - rowheader "56d64302-cf75-455e-b454-156cfc16f69f" [ref=f3e278]
                      - cell "unknown" [ref=f3e279]
                      - cell "QUALITY_REQUIREMENT_UNCONFIRMED" [ref=f3e280]
                    - row [ref=f3e281]:
                      - rowheader "709fc763-750f-4cda-8547-c2186d704d0d" [ref=f3e282]
                      - cell "feasible" [ref=f3e283]
                      - cell "같은 기준 확인" [ref=f3e284]
                    - row [ref=f3e285]:
                      - rowheader "85bd729a-d1bb-4f5f-a1d3-218195380b6e" [ref=f3e286]
                      - cell "unknown" [ref=f3e287]
                      - cell "QUALITY_UNCONFIRMED" [ref=f3e288]
                    - row [ref=f3e289]:
                      - rowheader "8799e86e-4070-49b2-aa0e-b4dfad08f392" [ref=f3e290]
                      - cell "unknown" [ref=f3e291]
                      - cell "QUALITY_REQUIREMENT_UNCONFIRMED" [ref=f3e292]
                    - row [ref=f3e293]:
                      - rowheader "cb937995-5579-430f-b24d-612fe3c5e5f2" [ref=f3e294]
                      - cell "unknown" [ref=f3e295]
                      - cell "QUALITY_UNCONFIRMED" [ref=f3e296]
                    - row [ref=f3e297]:
                      - rowheader "deb13ffe-6db2-4599-a4d1-6dee363938d5" [ref=f3e298]
                      - cell "feasible" [ref=f3e299]
                      - cell "같은 기준 확인" [ref=f3e300]
              - paragraph [ref=f3e301]: 누락 선행 없음 · 자동 승인·구매 없음
              - group [ref=f3e302]:
                - generic "고정 후보·중복 제거 원천 확인" [ref=f3e303]
              - paragraph [ref=f3e304]: 최적 조합·실현 ROI·실측 기술 SLO로 해석하지 않습니다. 품질 미확인은 승인 보류 조건입니다.
            - region "고정 서버 조합 결과" [ref=f3e305]:
              - paragraph [ref=f3e306]: 상태 unknown · 비용 범위 direct_only · 합성 의존 true · 지문 c2cdac7afb6ff940a6406f123fe32bea690cecbefb2a2c21c6e9348389d0792b
              - paragraph [ref=f3e307]: 기간 2026-10-01T00:00:00Z ~ 2027-01-01T00:00:00Z · KRW
              - region "고정 조합 비용 가로 스크롤" [ref=f3e308]:
                - table "고정 조합 비용" [ref=f3e309]:
                  - rowgroup [ref=f3e310]:
                    - row [ref=f3e311]:
                      - columnheader "비용 기준" [ref=f3e312]
                      - columnheader "같은 고정 입력의 비용" [ref=f3e313]
                  - rowgroup [ref=f3e314]:
                    - row [ref=f3e315]:
                      - rowheader "cash" [ref=f3e316]
                      - cell "10,000,000 KRW" [ref=f3e317]
                    - row [ref=f3e318]:
                      - rowheader "period_cost" [ref=f3e319]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e320]
                    - row [ref=f3e321]:
                      - rowheader "commitment" [ref=f3e322]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e323]
                    - row [ref=f3e324]:
                      - rowheader "incremental" [ref=f3e325]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e326]
                    - row [ref=f3e327]:
                      - rowheader "avoidable" [ref=f3e328]
                      - cell "미산정 · COST_SCOPE_UNCONFIRMED" [ref=f3e329]
              - paragraph [ref=f3e330]: engineer 공수 7,800분 · 130시간
              - region "고정 조합 제약 가로 스크롤" [ref=f3e331]:
                - table "고정 조합 제약" [ref=f3e332]:
                  - rowgroup [ref=f3e333]:
                    - row [ref=f3e334]:
                      - columnheader "고정 제약" [ref=f3e335]
                      - columnheader "판정" [ref=f3e336]
                      - columnheader "사유" [ref=f3e337]
                  - rowgroup [ref=f3e338]:
                    - row [ref=f3e339]:
                      - rowheader "1569c1f0-9eb0-48bd-9416-4381ec493f22" [ref=f3e340]
                      - cell "unknown" [ref=f3e341]
                      - cell "QUALITY_REQUIREMENT_UNCONFIRMED" [ref=f3e342]
                    - row [ref=f3e343]:
                      - rowheader "31e5b324-6ff1-4a86-9576-d012266d7eba" [ref=f3e344]
                      - cell "unknown" [ref=f3e345]
                      - cell "QUALITY_UNCONFIRMED" [ref=f3e346]
                    - row [ref=f3e347]:
                      - rowheader "56d64302-cf75-455e-b454-156cfc16f69f" [ref=f3e348]
                      - cell "unknown" [ref=f3e349]
                      - cell "QUALITY_REQUIREMENT_UNCONFIRMED" [ref=f3e350]
                    - row [ref=f3e351]:
                      - rowheader "709fc763-750f-4cda-8547-c2186d704d0d" [ref=f3e352]
                      - cell "feasible" [ref=f3e353]
                      - cell "같은 기준 확인" [ref=f3e354]
                    - row [ref=f3e355]:
                      - rowheader "85bd729a-d1bb-4f5f-a1d3-218195380b6e" [ref=f3e356]
                      - cell "unknown" [ref=f3e357]
                      - cell "QUALITY_UNCONFIRMED" [ref=f3e358]
                    - row [ref=f3e359]:
                      - rowheader "8799e86e-4070-49b2-aa0e-b4dfad08f392" [ref=f3e360]
                      - cell "unknown" [ref=f3e361]
                      - cell "QUALITY_REQUIREMENT_UNCONFIRMED" [ref=f3e362]
                    - row [ref=f3e363]:
                      - rowheader "cb937995-5579-430f-b24d-612fe3c5e5f2" [ref=f3e364]
                      - cell "unknown" [ref=f3e365]
                      - cell "QUALITY_UNCONFIRMED" [ref=f3e366]
                    - row [ref=f3e367]:
                      - rowheader "deb13ffe-6db2-4599-a4d1-6dee363938d5" [ref=f3e368]
                      - cell "feasible" [ref=f3e369]
                      - cell "같은 기준 확인" [ref=f3e370]
              - paragraph [ref=f3e371]: 누락 선행 없음 · 자동 승인·구매 없음
              - group [ref=f3e372]:
                - generic "고정 후보·중복 제거 원천 확인" [ref=f3e373]
              - paragraph [ref=f3e374]: 최적 조합·실현 ROI·실측 기술 SLO로 해석하지 않습니다. 품질 미확인은 승인 보류 조건입니다.
            - paragraph [ref=f3e375]: 고정 평가 c9d88da1-5d87-443e-88cd-74a3b50f2e65 · 지문 c2cdac7afb6ff940a6406f123fe32bea690cecbefb2a2c21c6e9348389d0792b
            - button "고정 조합 선택 기록" [ref=f3e376] [cursor=pointer]
            - button "서버 조합 CSV 받기" [ref=f3e377] [cursor=pointer]
            - paragraph [ref=f3e378]: 선택 c89f156b-7d0f-453b-92db-9c6b36d35daa · selected · 승인·예산 연결 전
  - button "Open Next.js Dev Tools" [ref=f3e384] [cursor=pointer]
  - alert [ref=f3e388]
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { randomUUID } from 'node:crypto'
  4   | import type { OperatingServerView } from '@/infrastructure/api-client/enterprise-operations-api-client'
  5   | const headers = { Authorization: 'Bearer synthetic-session' }
  6   | const org = '00000000-0000-4000-8000-000000000201'
  7   | const base = `/api/organizations/${org}/enterprise`
  8   | const root = '/enterprise/synthetic-server/screens'
  9   | const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/final'}/evidence`
  10  | async function control(request: APIRequestContext, data: unknown) {
  11  |   const r = await request.post('/__ui-fixture/control', { headers, data })
  12  |   expect(r.status()).toBe(200)
  13  | }
  14  | async function stats(request: APIRequestContext) {
  15  |   const r = await request.get('/__ui-fixture/stats', { headers })
  16  |   expect(r.status()).toBe(200)
  17  |   return r.json()
  18  | }
  19  | async function click(page: Page, name: string) {
  20  |   const b = page.getByRole('button', { name, exact: true })
  21  |   await expect(b).toBeEnabled()
  22  |   await b.click()
  23  | }
  24  | async function ready(page: Page, screen: string, query = '') {
  25  |   await page.goto(`${root}/${screen}${query}`)
  26  |   await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  27  |   await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
  28  |     0,
  29  |   )
  30  | }
  31  | async function evidence(
  32  |   page: Page,
  33  |   request: APIRequestContext,
  34  |   name: string,
  35  |   details: unknown = null,
  36  | ) {
  37  |   await mkdir(output, { recursive: true })
  38  |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  39  |   await writeFile(
  40  |     `${output}/${name}.json`,
  41  |     JSON.stringify(
  42  |       {
  43  |         baseline: '999283eca01c348a1128c31aa399008a3f7a1b0b',
  44  |         mode: 'synthetic',
  45  |         url: page.url(),
  46  |         body: await page.locator('body').innerText(),
  47  |         controls: await page.locator('input,select,button').evaluateAll((els) =>
  48  |           els.map((el) => ({
  49  |             tag: el.tagName,
  50  |             label: el.getAttribute('aria-label'),
  51  |             text: el.textContent,
  52  |             value:
  53  |               el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : null,
  54  |           })),
  55  |         ),
  56  |         stats: await stats(request),
  57  |         details,
  58  |       },
  59  |       null,
  60  |       2,
  61  |     ),
  62  |   )
  63  | }
  64  | async function fact(page: Page, id: string, name: string, pass: boolean, details: unknown) {
  65  |   await mkdir(output, { recursive: true })
  66  |   await writeFile(
  67  |     `${output}/${name}-assertion.json`,
  68  |     JSON.stringify({ id, pass, details, url: page.url() }, null, 2),
  69  |   )
> 70  |   expect.soft(pass, `${id}: ${name}`).toBe(true)
      |                                       ^ Error: J06: independent-approval-controls
  71  | }
  72  | test.afterEach(async ({ request }) => {
  73  |   await control(request, {
  74  |     role: 'admin',
  75  |     memberStatus: 'active',
  76  |     permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
  77  |     failure: false,
  78  |   })
  79  | })
  80  | 
  81  | test.afterEach(async ({ request }) => {
  82  |   await control(request, { permissions: { read: 'allowed', process: 'allowed' }, failure: false })
  83  | })
  84  | test('J02 정확 공수 260/3→−80시간과 J13 수요·J14 계획 저장의 actual HTTP 참조', async ({
  85  |   page,
  86  |   request,
  87  | }) => {
  88  |   await ready(page, 'operations')
  89  |   await click(page, '운영 공수 개정 저장')
  90  |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  91  |   const recordId = new URL(page.url()).searchParams.get('model')!
  92  |   const read = async (revisionId?: string): Promise<OperatingServerView> => {
  93  |     const r = await request.get(
  94  |       `${base}/operating-models/${recordId}?dataMode=demo${revisionId ? `&revisionId=${revisionId}` : ''}`,
  95  |       { headers },
  96  |     )
  97  |     expect(r.status()).toBe(200)
  98  |     return r.json()
  99  |   }
  100 |   const q70 = await read()
  101 |   await evidence(page, request, 'J02-q70', { q70, oracleHours: '260/3' })
  102 |   await page.getByLabel('수용 비율').fill('0.6')
  103 |   await click(page, '운영 공수 개정 저장')
  104 |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 -4800분')
  105 |   const q60 = await read()
  106 |   expect(q60.revision.parentRevisionId).toBe(q70.revision.id)
  107 |   expect((await read(q70.revision.id)).revision).toEqual(q70.revision)
  108 |   await evidence(page, request, 'J02-q60', {
  109 |     q60,
  110 |     oracleHours: '-80',
  111 |     oldRead: await read(q70.revision.id),
  112 |   })
  113 |   await page.getByLabel('수용 비율').fill('0.7')
  114 |   await click(page, '운영 공수 개정 저장')
  115 |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  116 |   await click(page, '고정 운영 개정 민감도 미리보기')
  117 |   await expect(page.getByRole('table', { name: '서버 운영 민감도' })).toBeVisible()
  118 |   await page.getByLabel('수요 한도').fill('18000')
  119 |   await click(page, '수요 정책 개정 저장')
  120 |   await expect(page.getByTestId('demand-revision')).toContainText('대기 2000')
  121 |   const demandId = new URL(page.url()).searchParams.get('demand')!,
  122 |     r = await request.get(`${base}/demand-policies/${demandId}?dataMode=demo`, { headers })
  123 |   expect(r.status()).toBe(200)
  124 |   await evidence(page, request, 'EE-UX13-demand', { demand: await r.json() })
  125 |   await click(page, '재투입 계획 저장')
  126 |   await click(page, '재투입 계획 사건 저장')
  127 |   await expect(page.getByRole('table', { name: '서버 재투입 사건' })).toContainText('planned')
  128 |   const planId = new URL(page.url()).searchParams.get('redeployment')!,
  129 |     plan = await request.get(`${base}/redeployment-plans/${planId}?dataMode=demo`, { headers })
  130 |   expect(plan.status()).toBe(200)
  131 |   await evidence(page, request, 'EE-UX14-plan', { plan: await plan.json() })
  132 |   await page.getByLabel('재투입 계획 분').fill('5201')
  133 |   await click(page, '재투입 계획 사건 저장')
  134 |   await expect(page.locator('p[role=alert]')).toBeVisible()
  135 |   await expect(page.getByLabel('재투입 계획 분')).toHaveValue('5201')
  136 |   await evidence(page, request, 'EE-UX14-overallocation')
  137 |   // 현재 UI는 overflowDisposition=queued, stage=planned만 편집한다. 나머지 원래 oracle은 미통과다.
  138 |   await fact(
  139 |     page,
  140 |     'EE-UX-13',
  141 |     'demand-rejection-fallback-controls',
  142 |     (await page.getByLabel('초과 처리 방식').count()) > 0,
  143 |     { queuedObserved: true, editableOverflow: false },
  144 |   )
  145 |   await fact(
  146 |     page,
  147 |     'EE-UX-14',
  148 |     'redeployment-role-stage-controls',
  149 |     (await page.getByLabel('재투입 단계').count()) > 0 &&
  150 |       (await page.getByLabel('대상 업무').count()) > 0,
  151 |     { plannedObserved: true, allocationRejected: true },
  152 |   )
  153 | })
  154 | 
  155 | test('J01/J03/J04/J05/J06 원래 여정에 필요한 실제 조작 포트의 재현', async ({ page, request }) => {
  156 |   await ready(page, 'comparison')
  157 |   await click(page, '서버 대안 평가 미리보기')
  158 |   await expect(
  159 |     page.getByRole('button', { name: '서버 대안 평가 고정 저장', exact: true }),
  160 |   ).toBeEnabled()
  161 |   await evidence(page, request, 'J01-preview')
  162 |   await fact(
  163 |     page,
  164 |     'EE-UX-06',
  165 |     'amount-source-drawer',
  166 |     (await page.getByRole('button', { name: /금액 근거|원천 비용 상세/ }).count()) > 0,
  167 |     { tableDetails: await page.getByRole('table').allTextContents() },
  168 |   )
  169 |   await fact(
  170 |     page,
```