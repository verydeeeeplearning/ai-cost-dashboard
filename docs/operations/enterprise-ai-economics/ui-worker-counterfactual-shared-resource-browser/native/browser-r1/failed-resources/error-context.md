# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: counter-shared-native.spec.ts >> resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:155:5

# Error details

```
TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
Call log:
  - waiting for getByRole('region', { name: '서버 공유 자원', exact: true }).getByLabel('배부 업무 B 고정 개정', { exact: true })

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
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
        - link "업무·안건" [ref=e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
        - link "대안·비용" [ref=e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
        - link "자원·계약" [ref=e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
        - link "투자·승인" [ref=e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
        - link "실적·근거" [ref=e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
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
              - definition [ref=e56]: 월간 합성 문의 업무 · 94001efd-e451-4df7-8bab-72ab5f7974bd
            - generic [ref=e57]:
              - term [ref=e58]: 기간
              - definition [ref=e59]: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
            - generic [ref=e60]:
              - term [ref=e61]: 기준 대안
              - definition [ref=e62]: 84aea31d-2660-8f1e-826e-50c97c9e1727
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
              - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "대안 비교" [ref=e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "업무 정의·요구 조건" [ref=e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "비용·경제성" [ref=e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "운영 공수·수요·재투입" [ref=e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "공유 자원" [ref=e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "계약 조건" [ref=e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "투자 조합" [ref=e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "고정 검토·선택" [ref=e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "실적 정정" [ref=e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
            - link "상품 조건" [ref=e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=a9c9bc2a-c422-415c-807e-56a097353823&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=84aea31d-2660-8f1e-826e-50c97c9e1727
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
                - paragraph [ref=e114]: 원천 사건 527a28c6-fc80-4c8d-97fd-cc9adcf3e5e6 · 합성 가정. 배부 변화는 원천 전체 비용을 제거하지 않습니다.
              - button "공유 원천 비용 행 추가" [ref=e115] [cursor=pointer]
            - button "서버 자원 개정 저장" [ref=e116] [cursor=pointer]
            - button "현재 권한으로 자원 다시 조회" [ref=e117] [cursor=pointer]
            - paragraph [ref=e118]: 고정 개정 ed85c008-ae74-4d0f-b061-da35b0b0b9c5 · 세대 1 · 합성 공유 GPU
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
                  - option "월간 합성 문의 업무 · a9c9bc2a-c422-415c-807e-56a097353823" [selected]
                  - option "공유 배부 합성 업무 B · fab97711-1922-411d-8375-ed21387b4fa7"
              - generic [ref=e130]:
                - text: 배부 비율 · 업무 A
                - textbox "배부 비율 · 업무 A" [ref=e131]: "0.6"
              - generic [ref=e132]:
                - text: 배부 업무 B 고정 개정
                - combobox "배부 업무 B 고정 개정" [ref=e133]:
                  - option "같은 기간의 다른 업무 선택" [selected]
                  - option "공유 배부 합성 업무 B · fab97711-1922-411d-8375-ed21387b4fa7"
              - generic [ref=e134]:
                - text: 배부 비율 · 업무 B
                - textbox "배부 비율 · 업무 B" [ref=e135]: "0.4"
              - button "공유 비용 배부 개정 저장" [disabled] [ref=e136]
              - button "업무 중단 · A 가정 배부 초안 변경" [ref=e137] [cursor=pointer]
              - button "업무 중단 · B 가정 배부 초안 변경" [ref=e138] [cursor=pointer]
              - group "조직 비용 비교 원천 1 · synthetic-shared-cost-1" [ref=e139]:
                - generic [ref=e141]:
                  - text: 원천 범위 · 1
                  - combobox "원천 범위 · 1" [ref=e142]:
                    - option "공유 원천 유지" [selected]
                    - option "직접비"
              - button "공유 원천 유지·배부 변화 미리보기" [disabled] [ref=e143]
  - button "Open Next.js Dev Tools" [ref=e149] [cursor=pointer]
  - alert [ref=e153]
```

# Test source

```ts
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
  119 |   const comparison = await (
  120 |     await request.get(
  121 |       base +
  122 |         `/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${revisionId}&join=cost_only`,
  123 |       { headers },
  124 |     )
  125 |   ).json()
  126 |   const sourceId = comparison.lineage.sources[0].source.id
  127 |   await request.post('/__ui-fixture/billing-control', {
  128 |     headers,
  129 |     data: { sourceId, process: 'denied' },
  130 |   })
  131 |   const replay = await request.post(writes[0]!.path, {
  132 |     headers: { ...headers, Origin: 'http://localhost:3192', 'Idempotency-Key': writes[0]!.key! },
  133 |     data: writes[0]!.body,
  134 |   })
  135 |   expect(replay.status(), await replay.text()).toBe(403)
  136 |   await page.setViewportSize({ width: 390, height: 844 })
  137 |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toBeVisible()
  138 |   await page.screenshot({ path: resolve(output, 'actuals-mobile.png'), fullPage: true })
  139 |   await writeFile(
  140 |     resolve(output, 'actuals-evidence.json'),
  141 |     JSON.stringify(
  142 |       {
  143 |         seed,
  144 |         original,
  145 |         comparison,
  146 |         writes,
  147 |         processReplayStatus: replay.status(),
  148 |         stats: await stats(request),
  149 |       },
  150 |       null,
  151 |       2,
  152 |     ),
  153 |   )
  154 | })
  155 | test('resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일', async ({
  156 |   page,
  157 |   request,
  158 | }) => {
  159 |   test.setTimeout(600000)
  160 |   await mkdir(output, { recursive: true })
  161 |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  162 |   await page.goto('/enterprise/synthetic-server/screens/resources')
  163 |   const resource = page.getByRole('region', { name: '서버 공유 자원', exact: true })
  164 |   await expect(
  165 |     resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }),
  166 |   ).toBeEnabled()
  167 |   await resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }).click()
  168 |   await resource.getByLabel('공유 원천 금액 · 1', { exact: true }).fill('3000000')
  169 |   await resource.getByRole('button', { name: '서버 자원 개정 저장', exact: true }).click()
  170 |   await expect(resource.getByTestId('investment-revision')).toContainText('세대 1')
  171 |   await resource
  172 |     .getByLabel('배부 업무 B 고정 개정', { exact: true })
> 173 |     .selectOption(seed.secondServiceRevisionId)
      |      ^ TimeoutError: locator.selectOption: Timeout 30000ms exceeded.
  174 |   await resource.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  175 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  176 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 1')
  177 |   const poolId = await ref(page, 'resource'),
  178 |     allocationId = await ref(page, `allocationRevision-${poolId}`)
  179 |   const boundary = await (
  180 |     await request.post('/__ui-fixture/shared-boundary', {
  181 |       headers,
  182 |       data: { allocationRevisionId: allocationId },
  183 |     })
  184 |   ).json()
  185 |   const native = page.getByRole('region', { name: '공유 배부 native 원장·새 TC', exact: true })
  186 |   await native
  187 |     .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
  188 |     .fill(boundary.boundaryRevisionId)
  189 |   await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  190 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  191 |   await expect(native.getByTestId('shared-resource-unallocated')).toContainText('300,000 KRW')
  192 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  193 |   await page.getByRole('button', { name: '공유 배부 저장 취소', exact: true }).click()
  194 |   const before = (await stats(request)).counts
  195 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  196 |   await page
  197 |     .getByRole('button', { name: '공유 배부 서버 저장', exact: true })
  198 |     .click({ clickCount: 3 })
  199 |   await expect(native.getByTestId('shared-native-ledger')).toContainText('현재 선택과 일치')
  200 |   const prefix = `shared-native:00000000-0000-4000-8000-000000000201:demo:${poolId}`,
  201 |     ledgerId = await ref(page, prefix + ':ledger')
  202 |   const original = await get<SharedResourceNativeView>(
  203 |     request,
  204 |     `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  205 |   )
  206 |   expect(original.allocation.original).toMatchObject({
  207 |     status: 'calculated',
  208 |     value: { amount: '3000000' },
  209 |   })
  210 |   expect(
  211 |     original.allocation.allocations
  212 |       .map((a) => (a.cost.status === 'calculated' ? a.cost.value.amount : null))
  213 |       .sort(),
  214 |   ).toEqual(['1800000', '900000'])
  215 |   expect(original.allocation.capacityStatus).toBe('unknown')
  216 |   expect(original.allocation.realizedSavings).toBe(false)
  217 |   await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  218 |   await expect(native.getByTestId('tc-preview-total')).toContainText('1,800,000 KRW')
  219 |   await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  220 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  221 |   const tcId = await ref(page, prefix + ':tc'),
  222 |     tc = await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)
  223 |   const downloaded = page.waitForEvent('download')
  224 |   await native.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기', exact: true }).click()
  225 |   const download = await downloaded,
  226 |     path = await download.path()
  227 |   if (!path) throw new Error('CSV file required')
  228 |   const csv = await readFile(path)
  229 |   await writeFile(resolve(output, 'shared-native.csv'), csv)
  230 |   const counts = (await stats(request)).counts
  231 |   await page.reload()
  232 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  233 |   expect((await stats(request)).counts).toEqual(counts)
  234 |   await resource.getByLabel('배부 비율 · 업무 A', { exact: true }).fill('0.5')
  235 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  236 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 2')
  237 |   await expect(
  238 |     native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }),
  239 |   ).toBeDisabled()
  240 |   expect(
  241 |     await get<SharedResourceNativeView>(
  242 |       request,
  243 |       `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  244 |     ),
  245 |   ).toEqual(original)
  246 |   expect(await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)).toEqual(tc)
  247 |   await page.setViewportSize({ width: 390, height: 844 })
  248 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  249 |   await page.screenshot({ path: resolve(output, 'resources-mobile.png'), fullPage: true })
  250 |   await writeFile(
  251 |     resolve(output, 'resources-evidence.json'),
  252 |     JSON.stringify(
  253 |       {
  254 |         boundary,
  255 |         original,
  256 |         tc,
  257 |         csvHash: createHash('sha256').update(csv).digest('hex'),
  258 |         csvFilename: download.suggestedFilename(),
  259 |         before,
  260 |         after: await stats(request),
  261 |       },
  262 |       null,
  263 |       2,
  264 |     ),
  265 |   )
  266 | })
  267 | 
```