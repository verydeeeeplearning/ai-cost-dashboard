# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: counter-shared-native.spec.ts >> resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:165:5

# Error details

```
TimeoutError: page.waitForEvent: Timeout 30000ms exceeded while waiting for event "download"
=========================== logs ===========================
waiting for event "download"
============================================================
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
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "업무·안건" [ref=e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "대안·비용" [ref=e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "자원·계약" [ref=e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "투자·승인" [ref=e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
        - link "실적·근거" [ref=e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
      - button "메뉴 접기" [expanded] [ref=e39] [cursor=pointer]
    - generic [ref=e43]:
      - banner [ref=e44]:
        - generic [ref=e45]:
          - generic [ref=e46]:
            - heading "공유 자원" [level=1] [ref=e47]
            - generic [ref=e48]: 합성 시연 데이터
          - paragraph [ref=e49]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=e50]:
            - generic [ref=e51]:
              - term [ref=e52]: 조직
              - definition [ref=e53]: 00000000-0000-4000-8000-000000000201
            - generic [ref=e54]:
              - term [ref=e55]: 업무
              - definition [ref=e56]: 월간 합성 문의 업무 · b1bc394e-7129-4715-8bd6-27b328e70e48
            - generic [ref=e57]:
              - term [ref=e58]: 기간
              - definition [ref=e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=e60]:
              - term [ref=e61]: 기준 대안
              - definition [ref=e62]: fcf1ccbb-7438-81db-8741-72ab6284694c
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
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "대안 비교" [ref=e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "업무 정의·요구 조건" [ref=e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "비용·경제성" [ref=e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "운영 공수·수요·재투입" [ref=e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "공유 자원" [ref=e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "계약 조건" [ref=e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "투자 조합" [ref=e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "고정 검토·선택" [ref=e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "실적 정정" [ref=e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
            - link "상품 조건" [ref=e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=83a602b5-2035-4e1e-858d-fb83e29077c5&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=fcf1ccbb-7438-81db-8741-72ab6284694c
          - region "서버 공유 자원" [ref=e94]:
            - heading "서버 공유 자원" [level=2] [ref=e95]
            - generic [ref=e99]:
              - strong [ref=e100]: 합성 가정 · 서버 고정 개정
              - paragraph [ref=e101]: 미확인 원천 비용과 가용량을 0으로 확정하지 않습니다.
            - generic [ref=e102]:
              - text: 자원 이름
              - textbox "자원 이름" [ref=e103]: 합성 공유 GPU
            - generic [ref=e104]:
              - generic [ref=e105]:
                - text: 자원 가용량 가정
                - textbox "자원 가용량 가정" [ref=e106]
              - paragraph [ref=e107]: 기간 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · gpu_hour · KRW · 모집단 synthetic-support · 가용량 미입력은 미확인입니다.
              - group "공유 원천 비용 1" [ref=e108]:
                - generic [ref=e110]:
                  - text: 공유 원천 금액 · 1
                  - textbox "공유 원천 금액 · 1" [ref=e111]: "3000000"
                - generic [ref=e112]:
                  - text: 원천 비용 기준 · 1
                  - combobox "원천 비용 기준 · 1" [ref=e113]:
                    - option "현금"
                    - option "기간 비용" [selected]
                    - option "확정 지급 가정"
                    - option "증분"
                    - option "회피 가능 가정"
                - paragraph [ref=e114]: 원천 사건 9142dae6-56cb-4dc8-9acb-7443e23a536a · 합성 가정. 배부 변화는 원천 전체 비용을 제거하지 않습니다.
              - button "공유 원천 비용 행 추가" [ref=e115] [cursor=pointer]
            - button "서버 자원 개정 저장" [ref=e116] [cursor=pointer]
            - button "현재 권한으로 자원 다시 조회" [ref=e117] [cursor=pointer]
            - paragraph [ref=e118]: 고정 개정 eee1dcb5-9a68-42e0-80df-9598a58af628 · 세대 1 · 합성 공유 GPU
            - paragraph [ref=e119]: 가용량 미확인 · 원천 비용 1행
            - region "공유 배부·한 업무 중단 검토" [ref=e120]:
              - heading "공유 배부·한 업무 중단 검토" [level=2] [ref=e121]
              - generic [ref=e125]:
                - strong [ref=e126]: 배부와 조직 비용을 구분합니다
                - paragraph [ref=e127]: 같은 공유 원천의 배부를 정정합니다. 한 업무 배부가 감소해도 공유 원천 총비용을 절감으로 표시하지 않습니다.
              - generic [ref=e128]:
                - text: 배부 업무 A 고정 개정
                - combobox "배부 업무 A 고정 개정" [ref=e129]:
                  - option "같은 기간 업무 선택"
                  - option "월간 합성 문의 업무 · 83a602b5-2035-4e1e-858d-fb83e29077c5"
                  - option "공유 배부 합성 업무 A · ec99317b-6fa4-437b-8cc9-31516efdf691" [selected]
                  - option "공유 배부 합성 업무 B · 521b8c5b-c0ab-4ff0-8e1b-920a528f2230"
              - generic [ref=e130]:
                - text: 배부 비율 · 업무 A
                - textbox "배부 비율 · 업무 A" [ref=e131]: "0.6"
              - generic [ref=e132]:
                - text: 배부 업무 B 고정 개정
                - combobox "배부 업무 B 고정 개정" [ref=e133]:
                  - option "같은 기간의 다른 업무 선택"
                  - option "월간 합성 문의 업무 · 83a602b5-2035-4e1e-858d-fb83e29077c5"
                  - option "공유 배부 합성 업무 B · 521b8c5b-c0ab-4ff0-8e1b-920a528f2230" [selected]
              - generic [ref=e134]:
                - text: 배부 비율 · 업무 B
                - textbox "배부 비율 · 업무 B" [ref=e135]: "0.3"
              - button "공유 비용 배부 개정 저장" [ref=e136] [cursor=pointer]
              - button "업무 중단 · A 가정 배부 초안 변경" [ref=e137] [cursor=pointer]
              - button "업무 중단 · B 가정 배부 초안 변경" [ref=e138] [cursor=pointer]
              - paragraph [ref=e139]: 배부 고정 개정 bad63c77-e12c-4ac7-b805-4aa526ffde67 · 세대 1
              - region "고정 공유 비용 배부 가로 스크롤" [ref=e140]:
                - table "고정 공유 비용 배부" [ref=e141]:
                  - rowgroup [ref=e142]:
                    - row [ref=e143]:
                      - columnheader "업무 고정 개정" [ref=e144]
                      - columnheader "배부 금액" [ref=e145]
                  - rowgroup [ref=e146]:
                    - row [ref=e147]:
                      - rowheader "521b8c5b-c0ab-4ff0-8e1b-920a528f2230" [ref=e148]
                      - cell "900000 KRW" [ref=e149]
                    - row [ref=e150]:
                      - rowheader "ec99317b-6fa4-437b-8cc9-31516efdf691" [ref=e151]
                      - cell "1800000 KRW" [ref=e152]
              - paragraph [ref=e153]: 원천 합계 3000000 KRW · 미배분 300000
              - region "공유 배부 native 원장·새 TC" [ref=e154]:
                - heading "공유 배부 native 원장·새 TC" [level=2] [ref=e155]
                - generic [ref=e159]:
                  - strong [ref=e160]: 합성 고정 배부 · 실제 절감 미확인
                  - paragraph [ref=e161]: 기존 고정 배부와 비용 경계를 선택합니다. 저장은 새 고정 원장을 만들며 원천과 과거 TC를 변경하지 않습니다. 처리·읽기 권한은 서버가 다시 확인합니다.
                - paragraph [ref=e162]: 선택 배부 고정 개정 bad63c77-e12c-4ac7-b805-4aa526ffde67
                - paragraph [ref=e163]: 비용 원장 화면에서 배부 정책에 위 고정 개정 ID를 입력하고 저장한 뒤 경계를 가져옵니다. 같은 기간·통화·업무 범위의 고정 경계 ID를 직접 입력할 수도 있습니다.
                - button "편집 원장의 선택 배부 경계 가져오기" [ref=e164] [cursor=pointer]
                - generic [ref=e165]:
                  - text: 공유 원장 고정 비용 경계 ID
                  - textbox "공유 원장 고정 비용 경계 ID" [ref=e166]: 23e07552-8804-4940-ba2f-ddbbdb7db5f0
                - button "공유 배부 native 원장 미리보기" [ref=e167] [cursor=pointer]
                - button "공유 배부 원장 고정 확인" [disabled] [ref=e168]
                - button "공유 고정 원장 현재 읽기 조회" [ref=e169] [cursor=pointer]
                - region "고정 공유 원천과 배부 상세" [ref=e170]:
                  - paragraph [ref=e171]: 원천 자원 고정 개정 eee1dcb5-9a68-42e0-80df-9598a58af628 · 배부 고정 개정 bad63c77-e12c-4ac7-b805-4aa526ffde67
                  - paragraph [ref=e172]: 조직 원천 총액 3,000,000 KRW
                  - region "서버 고정 공유 원천 배부 가로 스크롤" [ref=e173]:
                    - table "서버 고정 공유 원천 배부" [ref=e174]:
                      - rowgroup [ref=e175]:
                        - row [ref=e176]:
                          - columnheader "업무 고정 개정" [ref=e177]
                          - columnheader "해당 업무 배부액" [ref=e178]
                      - rowgroup [ref=e179]:
                        - row [ref=e180]:
                          - rowheader "521b8c5b-c0ab-4ff0-8e1b-920a528f2230" [ref=e181]
                          - cell "900,000 KRW" [ref=e182]
                        - row [ref=e183]:
                          - rowheader "ec99317b-6fa4-437b-8cc9-31516efdf691" [ref=e184]
                          - cell "1,800,000 KRW" [ref=e185]
                  - paragraph [ref=e186]: 미배분 300,000 KRW
                  - paragraph [ref=e187]: 용량 unknown · 기술 SLO 검증 미완료
                  - generic [ref=e191]:
                    - strong [ref=e192]: 비용 책임과 조직 지출은 별도
                    - paragraph [ref=e193]: 원천은 조직 합계에 한 번만 포함합니다. 배부 감소로 실현 절감 주장 불가 · 인력이나 남는 계약 부담을 자동 제거하지 않습니다.
                - paragraph [ref=e194]: 선택 업무 TC 비용 1,800,000 KRW · 누락 없음
                - paragraph [ref=e195]: 고정 원장 40a58d03-2828-4075-9be8-310bc61b4ecf / ec4173479a3edd0532e819161879f64c63c995d438d649470d2367dec4562bb3 · 현재 선택과 일치
                - button "공유 원장 새 TC 미리보기" [ref=e196] [cursor=pointer]
                - button "공유 원장 새 TC 고정 확인" [disabled] [ref=e197]
                - paragraph [ref=e198]: 고정 TC 실행 ed3207ae-3c7b-4a54-af00-522e6d1001bb · 원장 40a58d03-2828-4075-9be8-310bc61b4ecf · 현재 고정 원장
                - paragraph [ref=e199]: 비용 기준 period_cost · 포함 범위 확인 · 누락 0개 · 합성 의존 있음
                - paragraph [ref=e200]: 총비용 1,800,000 KRW
                - paragraph [ref=e201]: 고정 기간 TCA 분자 / Goodput 분모 · 같은 고정 정의·기간의 유효 결과당 비용
                - paragraph [ref=e202]: Goodput unknown · OUTCOME_NOT_MEASURED
                - paragraph [ref=e203]: 유효 결과당 단가 미산정 · OUTCOME_NOT_MEASURED
                - paragraph [ref=e204]: 미배분 해당 없음 · NO_COMPONENTS · 실현 절감 주장 불가
                - button "총비용 근거 상세" [ref=e205] [cursor=pointer]
                - region "서버 고정 TC 비용 행 가로 스크롤" [ref=e206]:
                  - table "서버 고정 TC 비용 행" [ref=e207]:
                    - rowgroup [ref=e208]:
                      - row [ref=e209]:
                        - columnheader "고정 행" [ref=e210]
                        - columnheader "비용" [ref=e211]
                        - columnheader "총비용 포함" [ref=e212]
                        - columnheader "근거" [ref=e213]
                    - rowgroup [ref=e214]:
                      - row [ref=e215]:
                        - rowheader "shared:bad63c77-e12c-4ac7-b805-4aa526ffde67:ec99317b-6fa4-437b-8cc9-31516efdf691 1b5c6468-d7d4-4b16-87e0-7420a928a992" [ref=e216]: shared:bad63c77-e12c-4ac7-b805-4aa526ffde67:ec99317b-6fa4-437b-8cc9-31516efdf6911b5c6468-d7d4-4b16-87e0-7420a928a992
                        - cell "1,800,000 KRW" [ref=e217]
                        - cell "포함" [ref=e218]
                        - cell [ref=e219]:
                          - button "근거 상세 · shared:bad63c77-e12c-4ac7-b805-4aa526ffde67:ec99317b-6fa4-437b-8cc9-31516efdf691" [ref=e220] [cursor=pointer]
                - button "공유 TC 현재 읽기 조회" [ref=e221] [cursor=pointer]
                - button "공유 고정 TC 서버 CSV 받기" [ref=e222] [cursor=pointer]
                - paragraph [ref=e223]: 서버 CSV tca-ed3207ae-3c7b-4a54-af00-522e6d1001bb.csv
              - group "조직 비용 비교 원천 1 · synthetic-shared-cost-1" [ref=e224]:
                - generic [ref=e226]:
                  - text: 원천 범위 · 1
                  - combobox "원천 범위 · 1" [ref=e227]:
                    - option "공유 원천 유지" [selected]
                    - option "직접비"
              - button "공유 원천 유지·배부 변화 미리보기" [ref=e228] [cursor=pointer]
  - button "Open Next.js Dev Tools" [ref=e234] [cursor=pointer]
  - alert [ref=e238]
```

# Test source

```ts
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
  221 |     value: { amount: '3000000' },
  222 |   })
  223 |   expect(
  224 |     original.allocation.allocations
  225 |       .map((a) => (a.cost.status === 'calculated' ? a.cost.value.amount : null))
  226 |       .sort(),
  227 |   ).toEqual(['1800000', '900000'])
  228 |   expect(original.allocation.capacityStatus).toBe('unknown')
  229 |   expect(original.allocation.realizedSavings).toBe(false)
  230 |   await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  231 |   await expect(native.getByTestId('tc-preview-total')).toContainText('1,800,000 KRW')
  232 |   await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  233 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  234 |   const tcId = await ref(page, prefix + ':tc'),
  235 |     tc = await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)
> 236 |   const downloaded = page.waitForEvent('download')
      |                           ^ TimeoutError: page.waitForEvent: Timeout 30000ms exceeded while waiting for event "download"
  237 |   await native.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기', exact: true }).click()
  238 |   const download = await downloaded,
  239 |     path = await download.path()
  240 |   if (!path) throw new Error('CSV file required')
  241 |   const csv = await readFile(path)
  242 |   await writeFile(resolve(output, 'shared-native.csv'), csv)
  243 |   const counts = (await stats(request)).counts
  244 |   await page.reload()
  245 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  246 |   expect((await stats(request)).counts).toEqual(counts)
  247 |   await resource.getByLabel('배부 비율 · 업무 A', { exact: true }).fill('0.5')
  248 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  249 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 2')
  250 |   await expect(
  251 |     native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }),
  252 |   ).toBeDisabled()
  253 |   expect(
  254 |     await get<SharedResourceNativeView>(
  255 |       request,
  256 |       `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  257 |     ),
  258 |   ).toEqual(original)
  259 |   expect(await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)).toEqual(tc)
  260 |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  261 |   await page.goBack()
  262 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  263 |   const newAllocationId = await ref(page, `allocationRevision-${poolId}`)
  264 |   const correctedBoundary = await (
  265 |     await request.post('/__ui-fixture/shared-boundary', {
  266 |       headers,
  267 |       data: { allocationRevisionId: newAllocationId },
  268 |     })
  269 |   ).json()
  270 |   await native
  271 |     .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
  272 |     .fill(correctedBoundary.boundaryRevisionId)
  273 |   await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  274 |   await expect(native.getByTestId('shared-resource-unallocated')).toContainText('600,000 KRW')
  275 |   await save(page, '공유 배부 원장 고정 확인', '공유 배부 서버 저장')
  276 |   await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  277 |   await expect(native.getByTestId('tc-preview-total')).toContainText('1,500,000 KRW')
  278 |   await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  279 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,500,000 KRW')
  280 |   expect(
  281 |     await get<SharedResourceNativeView>(
  282 |       request,
  283 |       `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  284 |     ),
  285 |   ).toEqual(original)
  286 |   expect(await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)).toEqual(tc)
  287 |   await page.setViewportSize({ width: 390, height: 844 })
  288 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  289 |   await page.screenshot({ path: resolve(output, 'resources-mobile.png'), fullPage: true })
  290 |   await request.post('/__ui-fixture/control', { headers, data: { role: 'viewer' } })
  291 |   const masked = await get<TcaEvaluationView>(
  292 |     request,
  293 |     `tca-evaluations/${await ref(page, prefix + ':tc')}?dataMode=demo`,
  294 |   )
  295 |   expect(masked.access).toBe('restricted')
  296 |   expect(masked.document).toBeNull()
  297 |   await native.getByRole('button', { name: '공유 TC 현재 읽기 조회', exact: true }).click()
  298 |   await expect(native).toContainText('고정 TC 상세 제한')
  299 |   await expect(native.getByTestId('tc-fixed-total')).toHaveCount(0)
  300 |   await expect(native.getByTestId('shared-resource-original')).toHaveCount(0)
  301 |   await expect(
  302 |     native.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기', exact: true }),
  303 |   ).toBeDisabled()
  304 |   await page.screenshot({
  305 |     path: resolve(output, 'resources-restricted-mobile.png'),
  306 |     fullPage: true,
  307 |   })
  308 |   await request.post('/__ui-fixture/control', { headers, data: { role: 'admin' } })
  309 |   await writeFile(
  310 |     resolve(output, 'resources-evidence.json'),
  311 |     JSON.stringify(
  312 |       {
  313 |         boundary,
  314 |         original,
  315 |         tc,
  316 |         csvHash: createHash('sha256').update(csv).digest('hex'),
  317 |         csvFilename: download.suggestedFilename(),
  318 |         masked,
  319 |         correctedBoundary,
  320 |         before,
  321 |         after: await stats(request),
  322 |       },
  323 |       null,
  324 |       2,
  325 |     ),
  326 |   )
  327 | })
  328 | 
```