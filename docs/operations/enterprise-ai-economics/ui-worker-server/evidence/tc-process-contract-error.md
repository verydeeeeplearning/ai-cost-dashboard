# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: server.spec.ts >> TC process 회수 성공 replay의 계약403 확인
- Location: test\e2e\enterprise-ui-server\server.spec.ts:168:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 403
Received: 422
```

# Test source

```ts
  93  |   )
  94  |   expect((await stats(request)).counts.tca).toBe(before.tca + 1)
  95  |   const fingerprint = await page.getByTestId('tca-fingerprint').innerText(),
  96  |     url = page.url(),
  97  |     runId = new URL(url).searchParams.get('tcaRun')!
  98  |   const result = await request.get(`${base}/tca-evaluations/${runId}?dataMode=demo`, { headers }),
  99  |     document = (await result.json()).document
  100 |   expect(document.fingerprint).toBe(fingerprint)
  101 |   const downloading = page.waitForEvent('download')
  102 |   await page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true }).click()
  103 |   const download = await downloading
  104 |   const csv = await readFile((await download.path())!, 'utf8')
  105 |   expect(csv).toContain(fingerprint)
  106 |   for (const row of document.result.rows) {
  107 |     expect(csv).toContain(row.lineRevisionId)
  108 |     if (row.cost.status === 'calculated') expect(csv).toContain(row.cost.value.amount)
  109 |   }
  110 |   expect(await page.getByLabel('서버 CSV 본문').inputValue()).toBe(csv.replaceAll('\r\n', '\n'))
  111 |   await page.reload()
  112 |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(fingerprint)
  113 |   await page.getByRole('link', { name: '11개 합성 시연 화면 열기' }).click()
  114 |   await expect(page).toHaveURL(/\/enterprise\/demo$/)
  115 |   await page.waitForLoadState('networkidle')
  116 |   await page.goBack()
  117 |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(fingerprint)
  118 |   await evidence(page, request, 'tc-fixed-mobile')
  119 | })
  120 | test('TC 현재 역할·read 회수 금액 제거와 제한 메타 CSV', async ({ page, request }) => {
  121 |   const s = await stats(request),
  122 |     runId = s.initialRunId
  123 |   await ready(page, root + '?tcaRun=' + runId)
  124 |   const fp = await page.getByTestId('tca-fingerprint').innerText()
  125 |   await control(request, { role: 'viewer' })
  126 |   await page.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  127 |   await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
  128 |     '현재 접근 제한',
  129 |   )
  130 |   await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).not.toBeVisible()
  131 |   await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeDisabled()
  132 |   const getting = page.waitForEvent('download')
  133 |   await page.getByRole('button', { name: '서버 제한 메타 CSV 받기', exact: true }).click()
  134 |   const restricted = await readFile((await (await getting).path())!, 'utf8')
  135 |   expect(restricted).toContain('ACCESS_RESTRICTED')
  136 |   expect(restricted).not.toContain('54500000')
  137 |   expect(restricted).not.toContain('synthetic-set')
  138 |   await evidence(page, request, 'tc-role-masked')
  139 |   await control(request, { role: 'admin', permissions: { read: 'denied', process: 'denied' } })
  140 |   await page.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  141 |   await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
  142 |     'EVIDENCE_ACCESS_REVOKED',
  143 |   )
  144 |   await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).not.toBeVisible()
  145 |   await control(request, { permissions: { read: 'allowed', process: 'allowed' } })
  146 |   await page.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  147 |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(fp)
  148 | })
  149 | test('TC cached 전체 CSV는 서버 current 역할을 다시 확인하고 지문 불일치는409', async ({
  150 |   page,
  151 |   request,
  152 | }) => {
  153 |   const s = await stats(request),
  154 |     runId = s.initialRunId
  155 |   await ready(page, root + '?tcaRun=' + runId)
  156 |   const mismatch = await request.post(`${base}/tca-evaluations/${runId}/export`, {
  157 |     headers: { ...headers, Origin: 'http://127.0.0.1:3188' },
  158 |     data: { dataMode: 'demo', expectedFingerprint: 'f'.repeat(64), projection: 'full' },
  159 |   })
  160 |   expect(mismatch.status()).toBe(409)
  161 |   await control(request, { role: 'viewer' })
  162 |   await page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true }).click()
  163 |   await expect(page.locator('main').getByRole('alert')).toContainText('HTTP 403')
  164 |   await expect(page.getByRole('region', { name: '서버 CSV 확인' })).not.toBeVisible()
  165 |   await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).not.toBeVisible()
  166 |   await evidence(page, request, 'tc-cached-export-denied')
  167 | })
  168 | test('TC process 회수 성공 replay의 계약403 확인', async ({ request }) => {
  169 |   const s = await stats(request)
  170 |   const scenario = s.bootstrap.scenario,
  171 |     fresh = await request.post(`${base}/tca-evaluations/preview`, {
  172 |       headers: { ...headers, Origin: 'http://127.0.0.1:3188' },
  173 |       data: { scenario },
  174 |     })
  175 |   expect(fresh.status()).toBe(200)
  176 |   const key = 'ui-tca-process-replay-' + Date.now(),
  177 |     body = { scenario, previewFingerprint: (await fresh.json()).fingerprint }
  178 |   const saved = await request.post(`${base}/tca-evaluations`, {
  179 |     headers: { ...headers, Origin: 'http://127.0.0.1:3188', 'Idempotency-Key': key },
  180 |     data: body,
  181 |   })
  182 |   expect(saved.status()).toBe(201)
  183 |   await control(request, { permissions: { process: 'denied' } })
  184 |   const replay = await request.post(`${base}/tca-evaluations`, {
  185 |     headers: { ...headers, Origin: 'http://127.0.0.1:3188', 'Idempotency-Key': key },
  186 |     data: body,
  187 |   })
  188 |   await mkdir('output/enterprise-ui-server/evidence', { recursive: true })
  189 |   await writeFile(
  190 |     'output/enterprise-ui-server/evidence/tc-process-contract.json',
  191 |     JSON.stringify({ status: replay.status(), response: await replay.json(), key, body }, null, 2),
  192 |   )
> 193 |   expect(replay.status()).toBe(403)
      |                           ^ Error: expect(received).toBe(expected) // Object.is equality
  194 | })
  195 | test('실적 실제 preview·validate·cancel·confirm·CAS 정정과 과거 개정 보존', async ({
  196 |   page,
  197 |   request,
  198 | }) => {
  199 |   await page.setViewportSize({ width: 390, height: 844 })
  200 |   await ready(page)
  201 |   await page.getByRole('button', { name: '실적·경제성', exact: true }).click()
  202 |   await upload(page, request, 'ui-measurement-one')
  203 |   await previewValidate(page)
  204 |   const before = (await stats(request)).counts
  205 |   await page.getByRole('button', { name: '서버 실적 확정 확인', exact: true }).click()
  206 |   await page.getByRole('button', { name: '실적 확정 취소', exact: true }).click()
  207 |   expect((await stats(request)).counts).toEqual(before)
  208 |   await confirm(page)
  209 |   expect((await stats(request)).counts.datasets).toBe(before.datasets + 1)
  210 |   const firstId = new URL(page.url()).searchParams.get('datasetRevision')!,
  211 |     first = await (
  212 |       await request.get(`${base}/measurement-datasets/${firstId}?dataMode=demo`, { headers })
  213 |     ).json()
  214 |   await upload(page, request, 'ui-measurement-correction', 'rejected')
  215 |   await page.getByRole('button', { name: '서버 실적 미리보기 저장', exact: true }).click()
  216 |   await expect(page.getByRole('button', { name: '서버 실적 검증', exact: true })).toBeEnabled()
  217 |   await page.getByRole('button', { name: '서버 실적 검증', exact: true }).click()
  218 |   await expect(page.getByRole('button', { name: '서버 실적 정정 확인', exact: true })).toBeEnabled()
  219 |   await page.getByRole('button', { name: '서버 실적 정정 확인', exact: true }).click()
  220 |   await page
  221 |     .getByRole('button', { name: '실적 확정 저장', exact: true })
  222 |     .evaluate((button: HTMLButtonElement) => {
  223 |       button.click()
  224 |       button.click()
  225 |     })
  226 |   await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toContainText(
  227 |     'revision 2',
  228 |   )
  229 |   expect((await stats(request)).counts.datasets).toBe(before.datasets + 2)
  230 |   const correctedId = new URL(page.url()).searchParams.get('datasetRevision')!,
  231 |     corrected = await (
  232 |       await request.get(`${base}/measurement-datasets/${correctedId}?dataMode=demo`, { headers })
  233 |     ).json()
  234 |   expect(corrected.revision.entityId).toBe(first.revision.entityId)
  235 |   expect(corrected.revision.parentRevisionId).toBe(firstId)
  236 |   expect(
  237 |     (
  238 |       await (
  239 |         await request.get(`${base}/measurement-datasets/${firstId}?dataMode=demo`, { headers })
  240 |       ).json()
  241 |     ).revision,
  242 |   ).toEqual(first.revision)
  243 |   await page.reload()
  244 |   await expect(page.getByRole('button', { name: '서버 TC 미리보기', exact: true })).toBeEnabled()
  245 |   await page.getByRole('button', { name: '실적·경제성', exact: true }).click()
  246 |   await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toContainText(
  247 |     correctedId,
  248 |   )
  249 |   await evidence(page, request, 'measurement-correction-mobile')
  250 | })
  251 | test('Economic1 동일 명령 replay·process 회수403·복원 후 고정 동일 결과', async ({
  252 |   page,
  253 |   request,
  254 | }) => {
  255 |   await ready(page)
  256 |   await page.getByRole('button', { name: '실적·경제성', exact: true }).click()
  257 |   await upload(page, request, 'ui-economic-one')
  258 |   await previewValidate(page)
  259 |   await confirm(page)
  260 |   const before = (await stats(request)).counts
  261 |   await page.getByRole('button', { name: '서버 경제성 고정 평가', exact: true }).click()
  262 |   await expect(page.getByRole('region', { name: '서버 고정 경제성' })).toContainText(
  263 |     'investment_assumption',
  264 |   )
  265 |   expect((await stats(request)).counts.economic).toBe(before.economic + 1)
  266 |   const fixedId = new URL(page.url()).searchParams.get('economicRun')!,
  267 |     fixed = await (
  268 |       await request.get(`${base}/economic-evaluations/${fixedId}?dataMode=demo`, { headers })
  269 |     ).json()
  270 |   expect(fixed.revision.document.roi.basis).toBe('investment_assumption')
  271 |   await page.getByRole('button', { name: '서버 경제성 고정 평가', exact: true }).click()
  272 |   await expect(page.getByRole('region', { name: '서버 고정 경제성' })).toContainText(fixedId)
  273 |   expect((await stats(request)).counts.economic).toBe(before.economic + 1)
  274 |   await control(request, { permissions: { process: 'denied' } })
  275 |   await page.getByRole('button', { name: '서버 경제성 고정 평가', exact: true }).click()
  276 |   await expect(page.locator('main').getByRole('alert')).toContainText('EVIDENCE_ACCESS_REVOKED')
  277 |   await expect(page.getByRole('region', { name: '서버 고정 경제성' })).not.toBeVisible()
  278 |   expect((await stats(request)).counts.economic).toBe(before.economic + 1)
  279 |   await control(request, { permissions: { process: 'allowed' } })
  280 |   await page.getByRole('button', { name: '같은 서버 요청 재시도', exact: true }).click()
  281 |   await expect(page.getByRole('region', { name: '서버 고정 경제성' })).toContainText(fixedId)
  282 |   expect(
  283 |     (
  284 |       await (
  285 |         await request.get(`${base}/economic-evaluations/${fixedId}?dataMode=demo`, { headers })
  286 |       ).json()
  287 |     ).revision,
  288 |   ).toEqual(fixed.revision)
  289 |   const events = (await stats(request)).journal.filter(
  290 |     (e: { path: string; method: string }) =>
  291 |       e.path.endsWith('/economic-evaluations') && e.method === 'POST',
  292 |   )
  293 |   expect(events.slice(-4).map((e: { status: number }) => e.status)).toEqual([201, 201, 403, 201])
```