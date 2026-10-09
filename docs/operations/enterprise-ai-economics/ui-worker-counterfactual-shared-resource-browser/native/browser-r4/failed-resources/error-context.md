# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: counter-shared-native.spec.ts >> resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:165:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "restricted"
Received: "available"
```

# Page snapshot

```yaml
- generic [active] [ref=f3e1]:
  - generic [ref=f3e2]:
    - link "본문으로 이동" [ref=f3e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f3e4]:
      - button "전사 메뉴" [ref=f3e5]
      - generic [ref=f3e8]: 공유 자원
    - generic [ref=f3e9]:
      - banner [ref=f3e10]:
        - generic [ref=f3e11]:
          - generic [ref=f3e12]:
            - heading "공유 자원" [level=1] [ref=f3e13]
            - generic [ref=f3e14]: 합성 시연 데이터
          - paragraph [ref=f3e15]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=f3e16]:
            - generic [ref=f3e17]:
              - term [ref=f3e18]: 조직
              - definition [ref=f3e19]: 00000000-0000-4000-8000-000000000201
            - generic [ref=f3e20]:
              - term [ref=f3e21]: 업무
              - definition [ref=f3e22]: 월간 합성 문의 업무 · cb938481-44c6-451f-9779-da451416430d
            - generic [ref=f3e23]:
              - term [ref=f3e24]: 기간
              - definition [ref=f3e25]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=f3e26]:
              - term [ref=f3e27]: 기준 대안
              - definition [ref=f3e28]: a9361240-0e2d-8540-86e3-27e1e456053a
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
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "대안 비교" [ref=f3e47] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "업무 정의·요구 조건" [ref=f3e48] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "비용·경제성" [ref=f3e49] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "운영 공수·수요·재투입" [ref=f3e50] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "공유 자원" [ref=f3e51] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "계약 조건" [ref=f3e52] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "투자 조합" [ref=f3e53] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "고정 검토·선택" [ref=f3e54] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "실적 정정" [ref=f3e55] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
            - link "상품 조건" [ref=f3e56] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=8a86bc83-43de-4b9a-b353-7ccd1143992b&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a9361240-0e2d-8540-86e3-27e1e456053a
          - region "서버 공유 자원" [ref=f3e57]:
            - heading "서버 공유 자원" [level=2] [ref=f3e58]
            - generic [ref=f3e62]:
              - strong [ref=f3e63]: 합성 가정 · 서버 고정 개정
              - paragraph [ref=f3e64]: 미확인 원천 비용과 가용량을 0으로 확정하지 않습니다.
            - generic [ref=f3e65]:
              - text: 자원 이름
              - textbox "자원 이름" [ref=f3e66]: 합성 공유 GPU
            - generic [ref=f3e67]:
              - generic [ref=f3e68]:
                - text: 자원 가용량 가정
                - textbox "자원 가용량 가정" [ref=f3e69]
              - paragraph [ref=f3e70]: 기간 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · gpu_hour · KRW · 모집단 synthetic-support · 가용량 미입력은 미확인입니다.
              - group "공유 원천 비용 1" [ref=f3e71]:
                - generic [ref=f3e73]:
                  - text: 공유 원천 금액 · 1
                  - textbox "공유 원천 금액 · 1" [ref=f3e74]: "3000000"
                - generic [ref=f3e75]:
                  - text: 원천 비용 기준 · 1
                  - combobox "원천 비용 기준 · 1" [ref=f3e76]:
                    - option "현금"
                    - option "기간 비용" [selected]
                    - option "확정 지급 가정"
                    - option "증분"
                    - option "회피 가능 가정"
                - paragraph [ref=f3e77]: 원천 사건 22ee3e6e-5db4-4779-be10-d0ff95f77181 · 합성 가정. 배부 변화는 원천 전체 비용을 제거하지 않습니다.
              - button "공유 원천 비용 행 추가" [ref=f3e78] [cursor=pointer]
            - button "서버 자원 개정 저장" [ref=f3e79] [cursor=pointer]
            - button "현재 권한으로 자원 다시 조회" [ref=f3e80] [cursor=pointer]
            - paragraph [ref=f3e81]: 고정 개정 4e5059c1-c66d-4167-9277-9869baa2bf12 · 세대 1 · 합성 공유 GPU
            - paragraph [ref=f3e82]: 가용량 미확인 · 원천 비용 1행
            - region "공유 배부·한 업무 중단 검토" [ref=f3e83]:
              - heading "공유 배부·한 업무 중단 검토" [level=2] [ref=f3e84]
              - generic [ref=f3e88]:
                - strong [ref=f3e89]: 배부와 조직 비용을 구분합니다
                - paragraph [ref=f3e90]: 같은 공유 원천의 배부를 정정합니다. 한 업무 배부가 감소해도 공유 원천 총비용을 절감으로 표시하지 않습니다.
              - generic [ref=f3e91]:
                - text: 배부 업무 A 고정 개정
                - combobox "배부 업무 A 고정 개정" [ref=f3e92]:
                  - option "같은 기간 업무 선택"
                  - option "월간 합성 문의 업무 · 8a86bc83-43de-4b9a-b353-7ccd1143992b"
                  - option "공유 배부 합성 업무 A · 2015c72c-2055-4497-abaa-668eab3c67bd" [selected]
                  - option "공유 배부 합성 업무 B · 3904e3bd-ff8b-4d47-b4b6-f221301fa0fc"
              - generic [ref=f3e93]:
                - text: 배부 비율 · 업무 A
                - textbox "배부 비율 · 업무 A" [ref=f3e94]: "0.5"
              - generic [ref=f3e95]:
                - text: 배부 업무 B 고정 개정
                - combobox "배부 업무 B 고정 개정" [ref=f3e96]:
                  - option "같은 기간의 다른 업무 선택"
                  - option "월간 합성 문의 업무 · 8a86bc83-43de-4b9a-b353-7ccd1143992b"
                  - option "공유 배부 합성 업무 B · 3904e3bd-ff8b-4d47-b4b6-f221301fa0fc" [selected]
              - generic [ref=f3e97]:
                - text: 배부 비율 · 업무 B
                - textbox "배부 비율 · 업무 B" [ref=f3e98]: "0.3"
              - button "공유 비용 배부 개정 저장" [ref=f3e99] [cursor=pointer]
              - button "업무 중단 · A 가정 배부 초안 변경" [ref=f3e100] [cursor=pointer]
              - button "업무 중단 · B 가정 배부 초안 변경" [ref=f3e101] [cursor=pointer]
              - paragraph [ref=f3e102]: 배부 고정 개정 0e8acacc-2561-4d3b-9d03-08cc3a1be04b · 세대 2
              - region "고정 공유 비용 배부 가로 스크롤" [ref=f3e103]:
                - table "고정 공유 비용 배부" [ref=f3e104]:
                  - rowgroup [ref=f3e105]:
                    - row [ref=f3e106]:
                      - columnheader "업무 고정 개정" [ref=f3e107]
                      - columnheader "배부 금액" [ref=f3e108]
                  - rowgroup [ref=f3e109]:
                    - row [ref=f3e110]:
                      - rowheader "업무 고정 개정 2015c72c-2055-4497-abaa-668eab3c67bd" [ref=f3e111]
                      - cell "배부 금액 1500000 KRW" [ref=f3e112]
                    - row [ref=f3e113]:
                      - rowheader "업무 고정 개정 3904e3bd-ff8b-4d47-b4b6-f221301fa0fc" [ref=f3e114]
                      - cell "배부 금액 900000 KRW" [ref=f3e115]
              - paragraph [ref=f3e116]: 원천 합계 3000000 KRW · 미배분 600000
              - region "공유 배부 native 원장·새 TC" [ref=f3e117]:
                - heading "공유 배부 native 원장·새 TC" [level=2] [ref=f3e118]
                - generic [ref=f3e122]:
                  - strong [ref=f3e123]: 합성 고정 배부 · 실제 절감 미확인
                  - paragraph [ref=f3e124]: 기존 고정 배부와 비용 경계를 선택합니다. 저장은 새 고정 원장을 만들며 원천과 과거 TC를 변경하지 않습니다. 처리·읽기 권한은 서버가 다시 확인합니다.
                - paragraph [ref=f3e125]: 선택 배부 고정 개정 0e8acacc-2561-4d3b-9d03-08cc3a1be04b
                - paragraph [ref=f3e126]: 비용 원장 화면에서 배부 정책에 위 고정 개정 ID를 입력하고 저장한 뒤 경계를 가져옵니다. 같은 기간·통화·업무 범위의 고정 경계 ID를 직접 입력할 수도 있습니다.
                - button "편집 원장의 선택 배부 경계 가져오기" [ref=f3e127] [cursor=pointer]
                - generic [ref=f3e128]:
                  - text: 공유 원장 고정 비용 경계 ID
                  - textbox "공유 원장 고정 비용 경계 ID" [ref=f3e129]: b6d0e01c-6e0e-4351-823c-824fb045efe6
                - button "공유 배부 native 원장 미리보기" [ref=f3e130] [cursor=pointer]
                - button "공유 배부 원장 고정 확인" [disabled] [ref=f3e131]
                - button "공유 고정 원장 현재 읽기 조회" [ref=f3e132] [cursor=pointer]
                - region "고정 공유 원천과 배부 상세" [ref=f3e133]:
                  - paragraph [ref=f3e134]: 원천 자원 고정 개정 4e5059c1-c66d-4167-9277-9869baa2bf12 · 배부 고정 개정 0e8acacc-2561-4d3b-9d03-08cc3a1be04b
                  - paragraph [ref=f3e135]: 조직 원천 총액 3,000,000 KRW
                  - region "서버 고정 공유 원천 배부 가로 스크롤" [ref=f3e136]:
                    - table "서버 고정 공유 원천 배부" [ref=f3e137]:
                      - rowgroup [ref=f3e138]:
                        - row [ref=f3e139]:
                          - columnheader "업무 고정 개정" [ref=f3e140]
                          - columnheader "해당 업무 배부액" [ref=f3e141]
                      - rowgroup [ref=f3e142]:
                        - row [ref=f3e143]:
                          - rowheader "업무 고정 개정 2015c72c-2055-4497-abaa-668eab3c67bd" [ref=f3e144]
                          - cell "해당 업무 배부액 1,500,000 KRW" [ref=f3e145]
                        - row [ref=f3e146]:
                          - rowheader "업무 고정 개정 3904e3bd-ff8b-4d47-b4b6-f221301fa0fc" [ref=f3e147]
                          - cell "해당 업무 배부액 900,000 KRW" [ref=f3e148]
                  - paragraph [ref=f3e149]: 미배분 600,000 KRW
                  - paragraph [ref=f3e150]: 용량 unknown · 기술 SLO 검증 미완료
                  - generic [ref=f3e154]:
                    - strong [ref=f3e155]: 비용 책임과 조직 지출은 별도
                    - paragraph [ref=f3e156]: 원천은 조직 합계에 한 번만 포함합니다. 배부 감소로 실현 절감 주장 불가 · 인력이나 남는 계약 부담을 자동 제거하지 않습니다.
                - paragraph [ref=f3e157]: 선택 업무 TC 비용 1,500,000 KRW · 누락 없음
                - paragraph [ref=f3e158]: 고정 원장 be73db35-b7a4-4f93-a1c1-3ed3b68ba06c / 2d708891044176eb14833ca09597e6b1c4b4b4be73ccc6c987ddd01bb91aebc0 · 현재 선택과 일치
                - button "공유 원장 새 TC 미리보기" [ref=f3e159] [cursor=pointer]
                - button "공유 원장 새 TC 고정 확인" [disabled] [ref=f3e160]
                - paragraph [ref=f3e161]: 고정 TC 실행 37c87316-7211-4b34-8c1d-5c23b9d71a0e · 원장 be73db35-b7a4-4f93-a1c1-3ed3b68ba06c · 현재 고정 원장
                - paragraph [ref=f3e162]: 비용 기준 period_cost · 포함 범위 확인 · 누락 0개 · 합성 의존 있음
                - paragraph [ref=f3e163]: 총비용 1,500,000 KRW
                - paragraph [ref=f3e164]: 고정 기간 TCA 분자 / Goodput 분모 · 같은 고정 정의·기간의 유효 결과당 비용
                - paragraph [ref=f3e165]: Goodput unknown · OUTCOME_NOT_MEASURED
                - paragraph [ref=f3e166]: 유효 결과당 단가 미산정 · OUTCOME_NOT_MEASURED
                - paragraph [ref=f3e167]: 미배분 해당 없음 · NO_COMPONENTS · 실현 절감 주장 불가
                - button "총비용 근거 상세" [ref=f3e168] [cursor=pointer]
                - region "서버 고정 TC 비용 행 가로 스크롤" [ref=f3e169]:
                  - table "서버 고정 TC 비용 행" [ref=f3e170]:
                    - rowgroup [ref=f3e171]:
                      - row [ref=f3e172]:
                        - columnheader "고정 행" [ref=f3e173]
                        - columnheader "비용" [ref=f3e174]
                        - columnheader "총비용 포함" [ref=f3e175]
                        - columnheader "근거" [ref=f3e176]
                    - rowgroup [ref=f3e177]:
                      - row [ref=f3e178]:
                        - rowheader "고정 행 shared:0e8acacc-2561-4d3b-9d03-08cc3a1be04b:2015c72c-2055-4497-abaa-668eab3c67bd d3626803-f14f-4075-9b1f-788d9982f4e5" [ref=f3e179]: 고정 행 shared:0e8acacc-2561-4d3b-9d03-08cc3a1be04b:2015c72c-2055-4497-abaa-668eab3c67bdd3626803-f14f-4075-9b1f-788d9982f4e5
                        - cell "비용 1,500,000 KRW" [ref=f3e180]
                        - cell "총비용 포함 포함" [ref=f3e181]
                        - cell [ref=f3e182]:
                          - text: 근거
                          - button "근거 상세 · shared:0e8acacc-2561-4d3b-9d03-08cc3a1be04b:2015c72c-2055-4497-abaa-668eab3c67bd" [ref=f3e183] [cursor=pointer]
                - button "공유 TC 현재 읽기 조회" [ref=f3e184] [cursor=pointer]
                - button "공유 고정 TC 서버 CSV 받기" [ref=f3e185] [cursor=pointer]
              - group "조직 비용 비교 원천 1 · synthetic-shared-cost-1" [ref=f3e186]:
                - generic [ref=f3e188]:
                  - text: 원천 범위 · 1
                  - combobox "원천 범위 · 1" [ref=f3e189]:
                    - option "공유 원천 유지" [selected]
                    - option "직접비"
              - button "공유 원천 유지·배부 변화 미리보기" [ref=f3e190] [cursor=pointer]
  - button "Open Next.js Dev Tools" [ref=f3e196] [cursor=pointer]
  - alert [ref=f3e200]
```

# Test source

```ts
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
  213 |   expect(
  214 |     (await stats(request)).journal.filter(
  215 |       (r: { method: string; path: string }) =>
  216 |         r.method === 'POST' && r.path === base + '/shared-resource-ledgers',
  217 |     ),
  218 |   ).toHaveLength(1)
  219 |   const prefix = `shared-native:00000000-0000-4000-8000-000000000201:demo:${poolId}`,
  220 |     ledgerId = await ref(page, prefix + ':ledger')
  221 |   const original = await get<SharedResourceNativeView>(
  222 |     request,
  223 |     `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  224 |   )
  225 |   expect(original.allocation.original).toMatchObject({
  226 |     status: 'calculated',
  227 |     value: { amount: '3000000' },
  228 |   })
  229 |   expect(
  230 |     original.allocation.allocations
  231 |       .map((a) => (a.cost.status === 'calculated' ? a.cost.value.amount : null))
  232 |       .sort(),
  233 |   ).toEqual(['1800000', '900000'])
  234 |   expect(original.allocation.capacityStatus).toBe('unknown')
  235 |   expect(original.allocation.realizedSavings).toBe(false)
  236 |   await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  237 |   await expect(native.getByTestId('tc-preview-total')).toContainText('1,800,000 KRW')
  238 |   await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  239 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  240 |   const tcId = await ref(page, prefix + ':tc'),
  241 |     tc = await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)
  242 |   const downloaded = page.waitForEvent('download')
  243 |   await native.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기', exact: true }).click()
  244 |   const download = await downloaded,
  245 |     path = await download.path()
  246 |   if (!path) throw new Error('CSV file required')
  247 |   const csv = await readFile(path)
  248 |   await writeFile(resolve(output, 'shared-native.csv'), csv)
  249 |   const counts = (await stats(request)).counts
  250 |   await page.reload()
  251 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  252 |   expect((await stats(request)).counts).toEqual(counts)
  253 |   await resource.getByLabel('배부 비율 · 업무 A', { exact: true }).fill('0.5')
  254 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  255 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 2')
  256 |   await expect(
  257 |     native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }),
  258 |   ).toBeDisabled()
  259 |   expect(
  260 |     await get<SharedResourceNativeView>(
  261 |       request,
  262 |       `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  263 |     ),
  264 |   ).toEqual(original)
  265 |   expect(await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)).toEqual(tc)
  266 |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  267 |   await page.goBack()
  268 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  269 |   const newAllocationId = await ref(page, `allocationRevision-${poolId}`)
  270 |   const correctedBoundary = await (
  271 |     await request.post('/__ui-fixture/shared-boundary', {
  272 |       headers,
  273 |       data: { allocationRevisionId: newAllocationId },
  274 |     })
  275 |   ).json()
  276 |   await native
  277 |     .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
  278 |     .fill(correctedBoundary.boundaryRevisionId)
  279 |   await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  280 |   await expect(native.getByTestId('shared-resource-unallocated')).toContainText('600,000 KRW')
  281 |   await save(page, '공유 배부 원장 고정 확인', '공유 배부 서버 저장')
  282 |   await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  283 |   await expect(native.getByTestId('tc-preview-total')).toContainText('1,500,000 KRW')
  284 |   await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  285 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,500,000 KRW')
  286 |   expect(
  287 |     await get<SharedResourceNativeView>(
  288 |       request,
  289 |       `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  290 |     ),
  291 |   ).toEqual(original)
  292 |   expect(await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)).toEqual(tc)
  293 |   await page.setViewportSize({ width: 390, height: 844 })
  294 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  295 |   await page.screenshot({ path: resolve(output, 'resources-mobile.png'), fullPage: true })
  296 |   await request.post('/__ui-fixture/control', { headers, data: { role: 'viewer' } })
  297 |   const masked = await get<TcaEvaluationView>(
  298 |     request,
  299 |     `tca-evaluations/${await ref(page, prefix + ':tc')}?dataMode=demo`,
  300 |   )
> 301 |   expect(masked.access).toBe('restricted')
      |                         ^ Error: expect(received).toBe(expected) // Object.is equality
  302 |   expect(masked.document).toBeNull()
  303 |   await native.getByRole('button', { name: '공유 TC 현재 읽기 조회', exact: true }).click()
  304 |   await expect(native).toContainText('고정 TC 상세 제한')
  305 |   await expect(native.getByTestId('tc-fixed-total')).toHaveCount(0)
  306 |   await expect(native.getByTestId('shared-resource-original')).toHaveCount(0)
  307 |   await expect(
  308 |     native.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기', exact: true }),
  309 |   ).toBeDisabled()
  310 |   await page.screenshot({
  311 |     path: resolve(output, 'resources-restricted-mobile.png'),
  312 |     fullPage: true,
  313 |   })
  314 |   await request.post('/__ui-fixture/control', { headers, data: { role: 'admin' } })
  315 |   await writeFile(
  316 |     resolve(output, 'resources-evidence.json'),
  317 |     JSON.stringify(
  318 |       {
  319 |         boundary,
  320 |         original,
  321 |         tc,
  322 |         csvHash: createHash('sha256').update(csv).digest('hex'),
  323 |         csvFilename: download.suggestedFilename(),
  324 |         masked,
  325 |         correctedBoundary,
  326 |         before,
  327 |         after: await stats(request),
  328 |       },
  329 |       null,
  330 |       2,
  331 |     ),
  332 |   )
  333 | })
  334 | 
```