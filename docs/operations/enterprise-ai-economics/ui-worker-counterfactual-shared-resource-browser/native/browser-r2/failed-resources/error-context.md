# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: counter-shared-native.spec.ts >> resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:161:5

# Error details

```
SyntaxError: Unexpected token 'S', "SYNTHETIC_"... is not valid JSON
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
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
        - link "업무·안건" [ref=e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
        - link "대안·비용" [ref=e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
        - link "자원·계약" [ref=e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
        - link "투자·승인" [ref=e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
        - link "실적·근거" [ref=e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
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
              - definition [ref=e56]: 월간 합성 문의 업무 · 5efa12ea-6fcd-4664-8408-2c839d4422a2
            - generic [ref=e57]:
              - term [ref=e58]: 기간
              - definition [ref=e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=e60]:
              - term [ref=e61]: 기준 대안
              - definition [ref=e62]: 6ca2e5b2-09a8-8fd8-87e8-0996943167a5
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
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "대안 비교" [ref=e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "업무 정의·요구 조건" [ref=e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "비용·경제성" [ref=e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "운영 공수·수요·재투입" [ref=e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "공유 자원" [ref=e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "계약 조건" [ref=e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "투자 조합" [ref=e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "고정 검토·선택" [ref=e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "실적 정정" [ref=e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
            - link "상품 조건" [ref=e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=fc7d681c-8ed9-424f-976a-32d113ea22c9&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=6ca2e5b2-09a8-8fd8-87e8-0996943167a5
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
                - paragraph [ref=e114]: 원천 사건 5e324675-0472-4631-997f-742775395f9b · 합성 가정. 배부 변화는 원천 전체 비용을 제거하지 않습니다.
              - button "공유 원천 비용 행 추가" [ref=e115] [cursor=pointer]
            - button "서버 자원 개정 저장" [ref=e116] [cursor=pointer]
            - button "현재 권한으로 자원 다시 조회" [ref=e117] [cursor=pointer]
            - paragraph [ref=e118]: 고정 개정 6a750e26-5f4c-40cd-ab60-14623d7e9bbf · 세대 1 · 합성 공유 GPU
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
                  - option "월간 합성 문의 업무 · fc7d681c-8ed9-424f-976a-32d113ea22c9" [selected]
                  - option "공유 배부 합성 업무 B · 1feeba74-81d6-419b-8527-fe2869d4ff0d"
              - generic [ref=e130]:
                - text: 배부 비율 · 업무 A
                - textbox "배부 비율 · 업무 A" [ref=e131]: "0.6"
              - generic [ref=e132]:
                - text: 배부 업무 B 고정 개정
                - combobox "배부 업무 B 고정 개정" [ref=e133]:
                  - option "같은 기간의 다른 업무 선택"
                  - option "공유 배부 합성 업무 B · 1feeba74-81d6-419b-8527-fe2869d4ff0d" [selected]
              - generic [ref=e134]:
                - text: 배부 비율 · 업무 B
                - textbox "배부 비율 · 업무 B" [ref=e135]: "0.3"
              - button "공유 비용 배부 개정 저장" [ref=e136] [cursor=pointer]
              - button "업무 중단 · A 가정 배부 초안 변경" [ref=e137] [cursor=pointer]
              - button "업무 중단 · B 가정 배부 초안 변경" [ref=e138] [cursor=pointer]
              - paragraph [ref=e139]: 배부 고정 개정 f16a0ae1-2f0a-456f-bb28-6ee53124116b · 세대 1
              - region "고정 공유 비용 배부 가로 스크롤" [ref=e140]:
                - table "고정 공유 비용 배부" [ref=e141]:
                  - rowgroup [ref=e142]:
                    - row [ref=e143]:
                      - columnheader "업무 고정 개정" [ref=e144]
                      - columnheader "배부 금액" [ref=e145]
                  - rowgroup [ref=e146]:
                    - row [ref=e147]:
                      - rowheader "1feeba74-81d6-419b-8527-fe2869d4ff0d" [ref=e148]
                      - cell "900000 KRW" [ref=e149]
                    - row [ref=e150]:
                      - rowheader "fc7d681c-8ed9-424f-976a-32d113ea22c9" [ref=e151]
                      - cell "1800000 KRW" [ref=e152]
              - paragraph [ref=e153]: 원천 합계 3000000 KRW · 미배분 300000
              - region "공유 배부 native 원장·새 TC" [ref=e154]:
                - heading "공유 배부 native 원장·새 TC" [level=2] [ref=e155]
                - generic [ref=e159]:
                  - strong [ref=e160]: 합성 고정 배부 · 실제 절감 미확인
                  - paragraph [ref=e161]: 기존 고정 배부와 비용 경계를 선택합니다. 저장은 새 고정 원장을 만들며 원천과 과거 TC를 변경하지 않습니다. 처리·읽기 권한은 서버가 다시 확인합니다.
                - paragraph [ref=e162]: 선택 배부 고정 개정 f16a0ae1-2f0a-456f-bb28-6ee53124116b
                - paragraph [ref=e163]: 비용 원장 화면에서 배부 정책에 위 고정 개정 ID를 입력하고 저장한 뒤 경계를 가져옵니다. 같은 기간·통화·업무 범위의 고정 경계 ID를 직접 입력할 수도 있습니다.
                - button "편집 원장의 선택 배부 경계 가져오기" [ref=e164] [cursor=pointer]
                - generic [ref=e165]:
                  - text: 공유 원장 고정 비용 경계 ID
                  - textbox "공유 원장 고정 비용 경계 ID" [ref=e166]: 00000000-0000-4000-8000-000000000003
                - button "공유 배부 native 원장 미리보기" [ref=e167] [cursor=pointer]
                - button "공유 배부 원장 고정 확인" [disabled] [ref=e168]
                - button "공유 고정 원장 현재 읽기 조회" [disabled] [ref=e169]
                - button "공유 원장 새 TC 미리보기" [disabled] [ref=e170]
                - button "공유 원장 새 TC 고정 확인" [disabled] [ref=e171]
                - button "공유 TC 현재 읽기 조회" [disabled] [ref=e172]
                - button "공유 고정 TC 서버 CSV 받기" [disabled] [ref=e173]
              - group "조직 비용 비교 원천 1 · synthetic-shared-cost-1" [ref=e174]:
                - generic [ref=e176]:
                  - text: 원천 범위 · 1
                  - combobox "원천 범위 · 1" [ref=e177]:
                    - option "공유 원천 유지" [selected]
                    - option "직접비"
              - button "공유 원천 유지·배부 변화 미리보기" [ref=e178] [cursor=pointer]
  - button "Open Next.js Dev Tools" [ref=e184] [cursor=pointer]
  - alert [ref=e188]
```

# Test source

```ts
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
  107 |   for (const factor of factors.slice(1))
  108 |     await panel.getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true }).fill('')
  109 |   await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  110 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  111 |   expect(
  112 |     await get<BillingMappingView>(
  113 |       request,
  114 |       `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  115 |     ),
  116 |   ).toEqual(original)
  117 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  118 |   await expect(panel.getByTestId('billing-comparison')).toContainText('미산정')
  119 |   await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.wrongRunId)
  120 |   await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  121 |   await expect(panel.getByRole('alert')).toContainText('400')
  122 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  123 |   expect((await stats(request)).counts.billing_mapping_revisions).toBe(2)
  124 |   await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.counterRunId)
  125 |   const comparison = await (
  126 |     await request.get(
  127 |       base +
  128 |         `/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${revisionId}&join=cost_only`,
  129 |       { headers },
  130 |     )
  131 |   ).json()
  132 |   const sourceId = comparison.lineage.sources[0].source.id
  133 |   await request.post('/__ui-fixture/billing-control', {
  134 |     headers,
  135 |     data: { sourceId, process: 'denied' },
  136 |   })
  137 |   const replay = await request.post(writes[0]!.path, {
  138 |     headers: { ...headers, Origin: 'http://localhost:3192', 'Idempotency-Key': writes[0]!.key! },
  139 |     data: writes[0]!.body,
  140 |   })
  141 |   expect(replay.status(), await replay.text()).toBe(403)
  142 |   await page.setViewportSize({ width: 390, height: 844 })
  143 |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toBeVisible()
  144 |   await page.screenshot({ path: resolve(output, 'actuals-mobile.png'), fullPage: true })
  145 |   await writeFile(
  146 |     resolve(output, 'actuals-evidence.json'),
  147 |     JSON.stringify(
  148 |       {
  149 |         seed,
  150 |         original,
  151 |         comparison,
  152 |         writes,
  153 |         processReplayStatus: replay.status(),
  154 |         stats: await stats(request),
  155 |       },
  156 |       null,
  157 |       2,
  158 |     ),
  159 |   )
  160 | })
  161 | test('resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일', async ({
  162 |   page,
  163 |   request,
  164 | }) => {
  165 |   test.setTimeout(600000)
  166 |   await mkdir(output, { recursive: true })
  167 |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  168 |   await page.goto('/enterprise/synthetic-server/screens/resources')
  169 |   const resource = page.getByRole('region', { name: '서버 공유 자원', exact: true })
  170 |   await expect(
  171 |     resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }),
  172 |   ).toBeEnabled()
  173 |   await resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }).click()
  174 |   await resource.getByLabel('공유 원천 금액 · 1', { exact: true }).fill('3000000')
  175 |   await resource.getByRole('button', { name: '서버 자원 개정 저장', exact: true }).click()
  176 |   await expect(resource.getByTestId('investment-revision')).toContainText('세대 1')
  177 |   await resource
  178 |     .getByRole('combobox', { name: '배부 업무 B 고정 개정', exact: true })
  179 |     .selectOption(seed.secondServiceRevisionId)
  180 |   await resource.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  181 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  182 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 1')
  183 |   const poolId = await ref(page, 'resource'),
  184 |     allocationId = await ref(page, `allocationRevision-${poolId}`)
> 185 |   const boundary = await (
      |                    ^ SyntaxError: Unexpected token 'S', "SYNTHETIC_"... is not valid JSON
  186 |     await request.post('/__ui-fixture/shared-boundary', {
  187 |       headers,
  188 |       data: { allocationRevisionId: allocationId },
  189 |     })
  190 |   ).json()
  191 |   const native = page.getByRole('region', { name: '공유 배부 native 원장·새 TC', exact: true })
  192 |   await native
  193 |     .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
  194 |     .fill(boundary.boundaryRevisionId)
  195 |   await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  196 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  197 |   await expect(native.getByTestId('shared-resource-unallocated')).toContainText('300,000 KRW')
  198 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  199 |   await page.getByRole('button', { name: '공유 배부 저장 취소', exact: true }).click()
  200 |   const before = (await stats(request)).counts
  201 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  202 |   await page
  203 |     .getByRole('button', { name: '공유 배부 서버 저장', exact: true })
  204 |     .click({ clickCount: 3 })
  205 |   await expect(native.getByTestId('shared-native-ledger')).toContainText('현재 선택과 일치')
  206 |   const prefix = `shared-native:00000000-0000-4000-8000-000000000201:demo:${poolId}`,
  207 |     ledgerId = await ref(page, prefix + ':ledger')
  208 |   const original = await get<SharedResourceNativeView>(
  209 |     request,
  210 |     `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  211 |   )
  212 |   expect(original.allocation.original).toMatchObject({
  213 |     status: 'calculated',
  214 |     value: { amount: '3000000' },
  215 |   })
  216 |   expect(
  217 |     original.allocation.allocations
  218 |       .map((a) => (a.cost.status === 'calculated' ? a.cost.value.amount : null))
  219 |       .sort(),
  220 |   ).toEqual(['1800000', '900000'])
  221 |   expect(original.allocation.capacityStatus).toBe('unknown')
  222 |   expect(original.allocation.realizedSavings).toBe(false)
  223 |   await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  224 |   await expect(native.getByTestId('tc-preview-total')).toContainText('1,800,000 KRW')
  225 |   await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  226 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  227 |   const tcId = await ref(page, prefix + ':tc'),
  228 |     tc = await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)
  229 |   const downloaded = page.waitForEvent('download')
  230 |   await native.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기', exact: true }).click()
  231 |   const download = await downloaded,
  232 |     path = await download.path()
  233 |   if (!path) throw new Error('CSV file required')
  234 |   const csv = await readFile(path)
  235 |   await writeFile(resolve(output, 'shared-native.csv'), csv)
  236 |   const counts = (await stats(request)).counts
  237 |   await page.reload()
  238 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  239 |   expect((await stats(request)).counts).toEqual(counts)
  240 |   await resource.getByLabel('배부 비율 · 업무 A', { exact: true }).fill('0.5')
  241 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  242 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 2')
  243 |   await expect(
  244 |     native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }),
  245 |   ).toBeDisabled()
  246 |   expect(
  247 |     await get<SharedResourceNativeView>(
  248 |       request,
  249 |       `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  250 |     ),
  251 |   ).toEqual(original)
  252 |   expect(await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)).toEqual(tc)
  253 |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  254 |   await page.goBack()
  255 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  256 |   const newAllocationId = await ref(page, `allocationRevision-${poolId}`)
  257 |   const correctedBoundary = await (
  258 |     await request.post('/__ui-fixture/shared-boundary', {
  259 |       headers,
  260 |       data: { allocationRevisionId: newAllocationId },
  261 |     })
  262 |   ).json()
  263 |   await native
  264 |     .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
  265 |     .fill(correctedBoundary.boundaryRevisionId)
  266 |   await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  267 |   await expect(native.getByTestId('shared-resource-unallocated')).toContainText('600,000 KRW')
  268 |   await save(page, '공유 배부 원장 고정 확인', '공유 배부 서버 저장')
  269 |   await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  270 |   await expect(native.getByTestId('tc-preview-total')).toContainText('1,500,000 KRW')
  271 |   await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  272 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,500,000 KRW')
  273 |   expect(
  274 |     await get<SharedResourceNativeView>(
  275 |       request,
  276 |       `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  277 |     ),
  278 |   ).toEqual(original)
  279 |   expect(await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)).toEqual(tc)
  280 |   await page.setViewportSize({ width: 390, height: 844 })
  281 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  282 |   await page.screenshot({ path: resolve(output, 'resources-mobile.png'), fullPage: true })
  283 |   await request.post('/__ui-fixture/control', { headers, data: { role: 'viewer' } })
  284 |   const masked = await get<TcaEvaluationView>(
  285 |     request,
```