# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: billing-scope.spec.ts >> J07 청구 서버 import·명시정정·mapping CAS·현재head 비교·과거보존·재방문·모바일
- Location: test\e2e\enterprise-ui-v6v7\billing-scope.spec.ts:49:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByRole('alert')
Expected substring: "HTTP 403"
Received string:    "VALIDATION_BLOCKED · HTTP 422 · 요청 467be58c-28f6-4ecb-825d-873e2c0c826e · 입력 보존"
Timeout: 30000ms

Call log:
  - Expect "toContainText" getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByRole('alert') with timeout 30000ms
  - waiting for getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByRole('alert')
    58 × locator resolved to <p role="alert">VALIDATION_BLOCKED · HTTP 422 · 요청 467be58c-28f6-…</p>
       - unexpected value "VALIDATION_BLOCKED · HTTP 422 · 요청 467be58c-28f6-4ecb-825d-873e2c0c826e · 입력 보존"

```

```yaml
- alert: VALIDATION_BLOCKED · HTTP 422 · 요청 467be58c-28f6-4ecb-825d-873e2c0c826e · 입력 보존
```

# Test source

```ts
  126 |   expect(first.costComparison).toMatchObject({
  127 |     planned: '25',
  128 |     actual: '25',
  129 |     delta: '0',
  130 |     wholeTca: false,
  131 |   })
  132 |   expect(first.saving).toBeNull()
  133 |   expect(first.lineage.sources[0].parser.artifactHash).toHaveLength(64)
  134 |   const countsAfterBase = (await stats(request)).counts
  135 |   await page.reload()
  136 |   await expect(panel.getByTestId('billing-comparison')).toContainText(first.dataFingerprint)
  137 |   expect((await stats(request)).counts).toEqual(countsAfterBase)
  138 |   await panel.getByLabel('고정 합성 청구 원문', { exact: true }).selectOption('B-CASH-CORRECTED')
  139 |   await open.click()
  140 |   await save.click()
  141 |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  142 |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  143 |   await save.click()
  144 |   await expect(panel.getByRole('alert')).toContainText('HTTP 409')
  145 |   expect((await stats(request)).counts.review_signals).toBe(countsAfterBase.review_signals)
  146 |   await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  147 |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  148 |   await panel.getByLabel('현재 청구 배치 대체를 명시합니다').check()
  149 |   await panel.getByRole('button', { name: '청구 확정·정정 확인', exact: true }).click()
  150 |   await save.evaluate((el: HTMLButtonElement) => {
  151 |     el.click()
  152 |     el.click()
  153 |   })
  154 |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  155 |   expect((await stats(request)).counts.review_signals).toBe(countsAfterBase.review_signals + 1)
  156 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  157 |   await expect(panel.getByTestId('billing-comparison')).toContainText('BILLING_MAPPING_MISSING')
  158 |   expect(await (await request.get(mappingPath, { headers })).json()).toEqual(originalMapping)
  159 |   // 동일 원문 재송은 고정 admission을 재사용하며 GET으로 현재 confirmed 상태를 확인합니다.
  160 |   await open.click()
  161 |   await save.click()
  162 |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  163 |   await panel
  164 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  165 |     .fill('j07-invoice-event-1')
  166 |   await panel.getByRole('button', { name: '청구 비교 범위 새 개정 확인', exact: true }).click()
  167 |   await save.click()
  168 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  169 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  170 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  171 |   await expect(panel.getByTestId('billing-comparison')).toContainText('비용 차이 5 USD')
  172 |   const currentRevision = await page.evaluate(() =>
  173 |       sessionStorage.getItem('enterprise-server-ref:billingMappingRevision'),
  174 |     ),
  175 |     secondResponse = await request.get(
  176 |       `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${currentRevision}&join=cost_only`,
  177 |       { headers },
  178 |     ),
  179 |     second = await secondResponse.json()
  180 |   expect(second.dataFingerprint).not.toBe(first.dataFingerprint)
  181 |   expect(second.saving).toBeNull()
  182 |   expect(second.costComparison.wholeTca).toBe(false)
  183 |   const conflict = await request.get(
  184 |     `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${currentRevision}&join=cost_only&expectedFingerprint=${first.dataFingerprint}`,
  185 |     { headers },
  186 |   )
  187 |   expect(conflict.status()).toBe(409)
  188 |   await panel.getByRole('button', { name: '이전 고정 청구 범위 조회', exact: true }).click()
  189 |   await expect(panel.getByTestId('billing-historical')).toContainText(originalRevision!)
  190 |   expect(await (await request.get(mappingPath, { headers })).json()).toMatchObject({
  191 |     revision: originalMapping.revision,
  192 |   })
  193 |   await panel.getByLabel('청구 비교 연결', { exact: true }).selectOption('cost_outcome_value')
  194 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  195 |   await expect(panel.getByTestId('billing-comparison')).toContainText('OUTCOME_MISSING')
  196 |   await expect(panel.getByTestId('billing-comparison')).toContainText('COUNTERFACTUAL_MISSING')
  197 |   const afterCorrection = (await stats(request)).counts
  198 |   expect(await (await request.get(oldPath, { headers })).json()).toEqual(old)
  199 |   expect(afterCorrection.tca).toBe(before.counts.tca)
  200 |   expect(afterCorrection.baselines).toBe(before.counts.baselines)
  201 |   const confirmed = network.filter((n) => n.path.endsWith('/confirm')).at(-1)!
  202 |   const replay = await request.post(confirmed.path, {
  203 |     headers: { ...headers, Origin: 'http://localhost:3192', 'Idempotency-Key': confirmed.key! },
  204 |     data: confirmed.body,
  205 |   })
  206 |   expect(replay.status()).toBe(200)
  207 |   expect((await stats(request)).counts).toEqual(afterCorrection)
  208 |   await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'removed' } })
  209 |   await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  210 |   await expect(panel.getByRole('alert')).toContainText('HTTP 404')
  211 |   await expect(panel.getByTestId('billing-comparison')).toHaveCount(0)
  212 |   await expect(panel.getByTestId('billing-mapping')).toHaveCount(0)
  213 |   await request.post('/__ui-fixture/control', { headers, data: { memberStatus: 'active' } })
  214 |   await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  215 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  216 |   const billingSourceId = second.lineage.sources[0].source.id
  217 |   expect(
  218 |     (
  219 |       await request.post('/__ui-fixture/billing-control', {
  220 |         headers,
  221 |         data: { sourceId: billingSourceId, process: 'denied' },
  222 |       })
  223 |     ).status(),
  224 |   ).toBe(200)
  225 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
> 226 |   await expect(panel.getByRole('alert')).toContainText('HTTP 403')
      |                                          ^ Error: expect(locator).toContainText(expected) failed
  227 |   await expect(panel.getByTestId('billing-comparison')).toHaveCount(0)
  228 |   await panel.getByRole('button', { name: '이전 고정 청구 범위 조회', exact: true }).click()
  229 |   await expect(panel.getByTestId('billing-historical')).toContainText(originalRevision!)
  230 |   expect((await request.get(mappingPath, { headers })).status()).toBe(200)
  231 |   expect((await request.get(`${base}/billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${currentRevision}`,{headers})).status()).toBe(200)
  232 |   expect(
  233 |     (
  234 |       await request.get(
  235 |         `${base}/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${currentRevision}&join=cost_only`,
  236 |         { headers },
  237 |       )
  238 |     ).status(),
  239 |   ).toBe(403)
  240 |   expect(
  241 |     (
  242 |       await request.post('/__ui-fixture/billing-control', {
  243 |         headers,
  244 |         data: { sourceId: billingSourceId, process: 'allowed' },
  245 |       })
  246 |     ).status(),
  247 |   ).toBe(200)
  248 |   await panel.getByRole('button', { name: '현재 권한으로 청구 다시 조회', exact: true }).click()
  249 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  250 |   await page.setViewportSize({ width: 390, height: 844 })
  251 |   await page.reload()
  252 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  253 |   await page.getByRole('link', { name: '업무·검토 요약', exact: true }).click()
  254 |   await page.waitForURL('**/screens/overview*')
  255 |   await page.goBack()
  256 |   await expect(panel.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  257 |   expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  258 |   await panel.getByTestId('billing-comparison').scrollIntoViewIfNeeded()
  259 |   await page.screenshot({ path: resolve(output, 'comparison-mobile.png') })
  260 |   const final = await stats(request),
  261 |     transport = final.journal.filter((x: { path: string }) => x.path.includes('/billing'))
  262 |   expect(
  263 |     transport.every((x: { transport: string }) => x.transport === 'actual-next-http-webpack'),
  264 |   ).toBe(true)
  265 |   expect(final.counts).toEqual(afterCorrection)
  266 |   await writeFile(
  267 |     resolve(output, 'proof.json'),
  268 |     JSON.stringify(
  269 |       {
  270 |         scope:
  271 |           'synthetic actor/org/CSV/writer; actual compiled Next HTTP production UoW/migrated isolatedDB',
  272 |         first,
  273 |         second,
  274 |         originalMapping,
  275 |         network,
  276 |         before: before.counts,
  277 |         after: final.counts,
  278 |         transport,
  279 |         checks: {
  280 |           cancelNoWrite: true,
  281 |           repeatedClickOnePreview: true,
  282 |           explicitReplacement409: true,
  283 |           correctionSignalOnce: true,
  284 |           oldMappingRevisionUnchanged: true,
  285 |           oldFixedTcaUnchanged: true,
  286 |           newComparisonFingerprint: true,
  287 |           wholeTcaFalseSavingNull: true,
  288 |           missingOutcomeAndCounterfactualUnknown: true,
  289 |           sameKeyConfirmReplay: true,
  290 |           currentMembership404: true,
  291 |           process403PastRead200Recovery: true,
  292 |           revisit: true,
  293 |           back: true,
  294 |           mobile390: true,
  295 |         },
  296 |         remaining:
  297 |           'same-scope quality/value facade and TC/downstream billing lineage not yet integrated; original whole J07 adjudication separate',
  298 |       },
  299 |       null,
  300 |       2,
  301 |     ) + '\n',
  302 |   )
  303 | })
  304 | 
```