# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: counter-shared-native.spec.ts >> actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:31:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByRole('alert')
Expected substring: "400"
Received string:    "COMPARISON_SCOPE_MISMATCH · HTTP 422 · 요청 de6ec6c2-831b-4549-92ec-5e76cb095b29 · 입력 보존"
Timeout: 30000ms

Call log:
  - Expect "toContainText" getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByRole('alert') with timeout 30000ms
  - waiting for getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByRole('alert')
    56 × locator resolved to <p role="alert">COMPARISON_SCOPE_MISMATCH · HTTP 422 · 요청 de6ec6c…</p>
       - unexpected value "COMPARISON_SCOPE_MISMATCH · HTTP 422 · 요청 de6ec6c2-831b-4549-92ec-5e76cb095b29 · 입력 보존"

```

```yaml
- alert: COMPARISON_SCOPE_MISMATCH · HTTP 422 · 요청 de6ec6c2-831b-4549-92ec-5e76cb095b29 · 입력 보존
```

# Test source

```ts
  25  |   return page.evaluate((n) => sessionStorage.getItem('enterprise-server-ref:' + n)!, name)
  26  | }
  27  | async function save(page: Page, name: string, confirm: string) {
  28  |   await page.getByRole('button', { name, exact: true }).click()
  29  |   await page.getByRole('button', { name: confirm, exact: true }).click()
  30  | }
  31  | test('actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단', async ({
  32  |   page,
  33  |   request,
  34  | }) => {
  35  |   test.setTimeout(600000)
  36  |   await mkdir(output, { recursive: true })
  37  |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  38  |   const writes: { path: string; key: string | null; body: unknown }[] = []
  39  |   page.on('request', (r) => {
  40  |     if (r.method() === 'POST' && r.url().includes('/billing-scope-mappings'))
  41  |       writes.push({
  42  |         path: new URL(r.url()).pathname,
  43  |         key: r.headers()['idempotency-key'] ?? null,
  44  |         body: r.postDataJSON(),
  45  |       })
  46  |   })
  47  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  48  |   const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true })
  49  |   await expect(
  50  |     panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  51  |   ).toBeEnabled()
  52  |   await save(page, '청구 미리보기 저장 확인', '청구 단계 저장')
  53  |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  54  |   await save(page, '청구 확정·정정 확인', '청구 단계 저장')
  55  |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  56  |   await panel.getByLabel('고정 TC 반사실 연결', { exact: true }).check()
  57  |   await panel.getByLabel('재현 고정 TC 실행 ID', { exact: true }).fill(seed.counterRunId)
  58  |   for (const factor of factors)
  59  |     await panel
  60  |       .getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true })
  61  |       .fill(seed.counterRunId)
  62  |   await panel
  63  |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  64  |     .fill('counter-shared-event')
  65  |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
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
> 125 |   await expect(panel.getByRole('alert')).toContainText('400')
      |                                          ^ Error: expect(locator).toContainText(expected) failed
  126 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  127 |   expect((await stats(request)).counts.billing_mapping_revisions).toBe(2)
  128 |   await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.counterRunId)
  129 |   const comparison = await (
  130 |     await request.get(
  131 |       base +
  132 |         `/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${revisionId}&join=cost_only`,
  133 |       { headers },
  134 |     )
  135 |   ).json()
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
```