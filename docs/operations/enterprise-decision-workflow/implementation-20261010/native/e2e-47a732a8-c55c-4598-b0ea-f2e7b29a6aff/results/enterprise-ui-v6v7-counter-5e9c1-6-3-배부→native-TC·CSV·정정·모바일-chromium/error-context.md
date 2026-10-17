# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\counter-shared-native.spec.ts >> resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:198:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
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
  125 |   await expect(panel.getByRole('alert')).toContainText('COMPARISON_SCOPE_MISMATCH · HTTP 422')
  126 |   await expect(panel.getByTestId('billing-mapping')).toHaveCount(0)
  127 |   await expect(panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true })).toHaveValue(
  128 |     seed.wrongRunId,
  129 |   )
  130 |   const afterRejectedMapping = await get<BillingMappingView>(
  131 |     request,
  132 |     `billing-scope-mappings/${mappingId}?dataMode=demo`,
  133 |   )
  134 |   expect(afterRejectedMapping.generation).toBe(2)
  135 |   expect(afterRejectedMapping.revision.id).toBe(await ref(page, 'billingMappingRevision'))
  136 |   expect(
  137 |     (
  138 |       await get<BillingMappingView>(
  139 |         request,
  140 |         `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  141 |       )
  142 |     ).revision,
  143 |   ).toEqual(original.revision)
  144 |   expect((await stats(request)).counts.billing_mapping_revisions).toBe(2)
  145 |   await page.reload()
  146 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  147 |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
  148 |     seed.counterRunId,
  149 |   )
  150 |   const comparison = await (
  151 |     await request.get(
  152 |       base +
  153 |         `/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${revisionId}&join=cost_only`,
  154 |       { headers },
  155 |     )
  156 |   ).json()
  157 |   const sourceId = comparison.lineage.sources[0].source.id
  158 |   await request.post('/__ui-fixture/billing-control', {
  159 |     headers,
  160 |     data: { sourceId, process: 'denied' },
  161 |   })
  162 |   const replay = await request.post(writes[0]!.path, {
  163 |     headers: { ...headers, Origin: 'http://localhost:3192', 'Idempotency-Key': writes[0]!.key! },
  164 |     data: writes[0]!.body,
  165 |   })
  166 |   expect(replay.status(), await replay.text()).toBe(422)
  167 |   expect((await replay.json()).code).toBe('VALIDATION_BLOCKED')
  168 |   expect((await stats(request)).counts.billing_mapping_revisions).toBe(2)
  169 |   expect(
  170 |     (
  171 |       await get<BillingMappingView>(
  172 |         request,
  173 |         `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  174 |       )
  175 |     ).revision,
  176 |   ).toEqual(original.revision)
  177 |   await page.setViewportSize({ width: 390, height: 844 })
  178 |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toBeVisible()
  179 |   await page.screenshot({ path: resolve(output, 'actuals-mobile.png'), fullPage: true })
  180 |   await writeFile(
  181 |     resolve(output, 'actuals-evidence.json'),
  182 |     JSON.stringify(
  183 |       {
  184 |         seed,
  185 |         original,
  186 |         historicalMapping,
  187 |         afterRejectedMapping,
  188 |         comparison,
  189 |         writes,
  190 |         processReplayStatus: replay.status(),
  191 |         stats: await stats(request),
  192 |       },
  193 |       null,
  194 |       2,
  195 |     ),
  196 |   )
  197 | })
  198 | test('resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일', async ({
  199 |   page,
  200 |   request,
  201 | }) => {
  202 |   test.setTimeout(600000)
  203 |   await mkdir(output, { recursive: true })
> 204 |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
      |                ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  205 |   const nativeWrites: { path: string; key: string | null; body: unknown }[] = []
  206 |   page.on('request', (r) => {
  207 |     if (r.method() === 'POST' && new URL(r.url()).pathname === base + '/shared-resource-ledgers')
  208 |       nativeWrites.push({
  209 |         path: new URL(r.url()).pathname,
  210 |         key: r.headers()['idempotency-key'] ?? null,
  211 |         body: r.postDataJSON(),
  212 |       })
  213 |   })
  214 |   await page.goto('/enterprise/synthetic-server/screens/resources')
  215 |   const resource = page.getByRole('region', { name: '서버 공유 자원', exact: true })
  216 |   await expect(
  217 |     resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }),
  218 |   ).toBeEnabled()
  219 |   await resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }).click()
  220 |   await resource.getByLabel('공유 원천 금액 · 1', { exact: true }).fill('3000000')
  221 |   await resource.getByRole('button', { name: '서버 자원 개정 저장', exact: true }).click()
  222 |   await expect(resource.getByTestId('investment-revision')).toContainText('세대 1')
  223 |   await resource
  224 |     .getByRole('combobox', { name: '배부 업무 A 고정 개정', exact: true })
  225 |     .selectOption(seed.firstServiceRevisionId)
  226 |   await resource
  227 |     .getByRole('combobox', { name: '배부 업무 B 고정 개정', exact: true })
  228 |     .selectOption(seed.secondServiceRevisionId)
  229 |   await resource.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  230 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  231 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 1')
  232 |   const poolId = await ref(page, 'resource'),
  233 |     allocationId = await ref(page, `allocationRevision-${poolId}`)
  234 |   const boundary = await (
  235 |     await request.post('/__ui-fixture/shared-boundary', {
  236 |       headers,
  237 |       data: { allocationRevisionId: allocationId },
  238 |     })
  239 |   ).json()
  240 |   const native = page.getByRole('region', { name: '공유 배부 native 원장·새 TC', exact: true })
  241 |   await native
  242 |     .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
  243 |     .fill(boundary.boundaryRevisionId)
  244 |   await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  245 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  246 |   await expect(native.getByTestId('shared-resource-unallocated')).toContainText('300,000 KRW')
  247 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  248 |   await page.getByRole('button', { name: '공유 배부 저장 취소', exact: true }).click()
  249 |   expect(nativeWrites).toHaveLength(0)
  250 |   const before = (await stats(request)).counts
  251 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  252 |   await page
  253 |     .getByRole('button', { name: '공유 배부 서버 저장', exact: true })
  254 |     .click({ clickCount: 3 })
  255 |   await expect(native.getByTestId('shared-native-ledger')).toContainText('현재 선택과 일치')
  256 |   expect(
  257 |     (await stats(request)).journal.filter(
  258 |       (r: { method: string; path: string }) =>
  259 |         r.method === 'POST' && r.path === base + '/shared-resource-ledgers',
  260 |     ),
  261 |   ).toHaveLength(1)
  262 |   const prefix = `shared-native:00000000-0000-4000-8000-000000000201:demo:${poolId}`,
  263 |     ledgerId = await ref(page, prefix + ':ledger')
  264 |   const original = await get<SharedResourceNativeView>(
  265 |     request,
  266 |     `shared-resource-ledgers/${ledgerId}?dataMode=demo`,
  267 |   )
  268 |   expect(original.allocation.original).toMatchObject({
  269 |     status: 'calculated',
  270 |     value: { amount: '3000000' },
  271 |   })
  272 |   expect(
  273 |     original.allocation.allocations
  274 |       .map((a) => (a.cost.status === 'calculated' ? a.cost.value.amount : null))
  275 |       .sort(),
  276 |   ).toEqual(['1800000', '900000'])
  277 |   expect(original.allocation.capacityStatus).toBe('unknown')
  278 |   expect(original.allocation.realizedSavings).toBe(false)
  279 |   await native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }).click()
  280 |   await expect(native.getByTestId('tc-preview-total')).toContainText('1,800,000 KRW')
  281 |   await save(page, '공유 원장 새 TC 고정 확인', '공유 배부 서버 저장')
  282 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  283 |   const tcId = await ref(page, prefix + ':tc'),
  284 |     tc = await get<TcaEvaluationView>(request, `tca-evaluations/${tcId}?dataMode=demo`)
  285 |   const downloaded = page.waitForEvent('download')
  286 |   await native.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기', exact: true }).click()
  287 |   const download = await downloaded,
  288 |     path = await download.path()
  289 |   if (!path) throw new Error('CSV file required')
  290 |   const csv = await readFile(path)
  291 |   await writeFile(resolve(output, 'shared-native.csv'), csv)
  292 |   const counts = (await stats(request)).counts
  293 |   await page.reload()
  294 |   await expect(native.getByTestId('tc-fixed-total')).toContainText('1,800,000 KRW')
  295 |   expect((await stats(request)).counts).toEqual(counts)
  296 |   await resource.getByLabel('배부 비율 · 업무 A', { exact: true }).fill('0.5')
  297 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  298 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 2')
  299 |   await expect(
  300 |     native.getByRole('button', { name: '공유 원장 새 TC 미리보기', exact: true }),
  301 |   ).toBeDisabled()
  302 |   expect(
  303 |     await get<SharedResourceNativeView>(
  304 |       request,
```