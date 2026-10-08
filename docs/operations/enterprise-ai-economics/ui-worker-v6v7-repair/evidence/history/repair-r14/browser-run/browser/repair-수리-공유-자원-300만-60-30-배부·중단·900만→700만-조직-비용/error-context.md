# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: repair.spec.ts >> 수리 공유 자원: 300만 60/30 배부·중단·900만→700만 조직 비용
- Location: test\e2e\enterprise-ui-v6v7\repair.spec.ts:202:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('table', { name: '고정 공유 비용 배부' })
Expected substring: "900000"
Received string:    "업무 고정 개정배부 금액2648a7f4-7eaa-4a9f-b904-cb54bcfa26671800000 KRW69de2ee0-a231-4d48-868c-a672794054980 KRW"
Timeout: 30000ms

Call log:
  - Expect "toContainText" getByRole('table', { name: '고정 공유 비용 배부' }) with timeout 30000ms
  - waiting for getByRole('table', { name: '고정 공유 비용 배부' })
    61 × locator resolved to <table aria-label="고정 공유 비용 배부" class="screens-module__Rtglhq__table">…</table>
       - unexpected value "업무 고정 개정배부 금액2648a7f4-7eaa-4a9f-b904-cb54bcfa26671800000 KRW69de2ee0-a231-4d48-868c-a672794054980 KRW"

```

```yaml
- table "고정 공유 비용 배부":
  - rowgroup:
    - row "업무 고정 개정 배부 금액":
      - columnheader "업무 고정 개정"
      - columnheader "배부 금액"
  - rowgroup:
    - row "2648a7f4-7eaa-4a9f-b904-cb54bcfa2667 1800000 KRW":
      - rowheader "2648a7f4-7eaa-4a9f-b904-cb54bcfa2667"
      - cell "1800000 KRW"
    - row "69de2ee0-a231-4d48-868c-a67279405498 0 KRW":
      - rowheader "69de2ee0-a231-4d48-868c-a67279405498"
      - cell "0 KRW"
```

# Test source

```ts
  153 |     await click(page, '같은 종류의 합성 실적 예시 불러오기')
  154 |     await click(page, '서버 실적 미리보기 저장')
  155 |     await click(page, '서버 실적 검증')
  156 |     await expect(page.getByRole('region', { name: '서버 실적 import' })).toContainText(
  157 |       '검증 오류 0건',
  158 |     )
  159 |     await click(page, '서버 실적 확정 확인')
  160 |     await click(page, '실적 확정 취소')
  161 |     await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toHaveCount(0)
  162 |     await click(page, '서버 실적 확정 확인')
  163 |     await click(page, '실적 확정 저장')
  164 |     const saved = page.getByRole('region', { name: '서버 확정 실적', exact: true })
  165 |     await expect(saved).toContainText(`자료 종류 ${kind}`)
  166 |     const oldRevision = new URL(page.url()).searchParams.get('datasetRevision')!
  167 |     const old = await (
  168 |       await request.get(`${base}/measurement-datasets/${oldRevision}?dataMode=demo`, { headers })
  169 |     ).json()
  170 |     await page.reload()
  171 |     await expect(page.getByLabel('실적 종류')).toHaveValue(kind)
  172 |     await expect(saved).toContainText(oldRevision)
  173 |     const text = JSON.parse(await page.getByLabel('실적 JSON 입력').inputValue())
  174 |     if (kind === 'labor') text[1].value.quantity = '900'
  175 |     else text[0].jointPassedCount = '85'
  176 |     await page.getByLabel('실적 JSON 입력').fill(JSON.stringify(text))
  177 |     await click(page, '서버 실적 미리보기 저장')
  178 |     await click(page, '서버 실적 검증')
  179 |     await click(page, '서버 실적 정정 확인')
  180 |     await click(page, '실적 확정 저장')
  181 |     await expect(saved).toContainText('revision 2')
  182 |     const before = await (
  183 |       await request.get(`${base}/measurement-datasets/${oldRevision}?dataMode=demo`, { headers })
  184 |     ).json()
  185 |     expect(before.revision).toEqual(old.revision)
  186 |     await evidence(page, `repair-${kind}-corrected`, { oldRevision, oldRows: old.revision.records })
  187 |   }
  188 |   await page.getByLabel('첫 확인일').fill('2026-11-01')
  189 |   await page.getByLabel('자료 담당 역할').fill('품질 확인 담당')
  190 |   await page.getByLabel('필수 품질 확인 임계값').fill('0.9')
  191 |   await page.getByLabel('유효 결과당 최대 비용 임계값').fill('0.001')
  192 |   await click(page, '합성 측정 계획 저장')
  193 |   await page.reload()
  194 |   await expect(page.getByText('저장된 브라우저 합성 측정 계획:', { exact: false })).toContainText(
  195 |     '품질 확인 담당',
  196 |   )
  197 |   await evidence(page, 'repair-measurement-plan-revisit', {
  198 |     planStorage: 'browser only',
  199 |     billing: 'unrun: missing strict typed API',
  200 |   })
  201 | })
  202 | test('수리 공유 자원: 300만 60/30 배부·중단·900만→700만 조직 비용', async ({ page, request }) => {
  203 |   const bootstrap = await (await request.get('/__ui-fixture/bootstrap')).json()
  204 |   const created = await request.post(`${base}/services`, {
  205 |     headers: { ...headers, Origin: 'http://127.0.0.1:3192', 'Idempotency-Key': randomUUID() },
  206 |     data: {
  207 |       dataMode: 'demo',
  208 |       name: '동일 기간 합성 배부 업무 B',
  209 |       purpose: '배부 검증',
  210 |       ownerRole: 'operator',
  211 |       consumerScope: '합성',
  212 |       organizationalUnitId: null,
  213 |       effectivePeriod: bootstrap.resourceFields.period,
  214 |     },
  215 |   })
  216 |   expect(created.status(), await created.text()).toBe(201)
  217 |   const serviceB = await created.json()
  218 |   await ready(page, 'resources')
  219 |   for (const amount of ['3000000', '2000000', '4000000']) {
  220 |     await click(page, '공유 원천 비용 행 추가')
  221 |     await page
  222 |       .getByLabel(`공유 원천 금액 · ${await page.getByLabel(/공유 원천 금액/).count()}`, {
  223 |         exact: true,
  224 |       })
  225 |       .fill(amount)
  226 |   }
  227 |   await click(page, '서버 자원 개정 저장')
  228 |   await expect(page.getByTestId('investment-revision')).toBeVisible()
  229 |   await page.getByLabel('배부 업무 B 고정 개정').selectOption(serviceB.revision.id)
  230 |   await page.getByLabel('배부 비율 · 업무 A', { exact: true }).fill('0.6')
  231 |   await page.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  232 |   await click(page, '공유 비용 배부 개정 저장')
  233 |   await expect(page.getByRole('table', { name: '고정 공유 비용 배부' })).toContainText('1800000')
  234 |   await expect(page.getByRole('table', { name: '고정 공유 비용 배부' })).toContainText('900000')
  235 |   await expect(page.getByText('원천 합계', { exact: false })).toContainText('미배분 300000')
  236 |   await click(page, '업무 중단 · B 가정 배부 초안 변경')
  237 |   await click(page, '공유 비용 배부 개정 저장')
  238 |   await page.getByLabel('원천 범위 · 2').selectOption('direct')
  239 |   await page.getByLabel('직접비 제거 가정 · 2', { exact: true }).check()
  240 |   await page.getByLabel('제거 가능성 가정 · 2').selectOption('yes')
  241 |   await click(page, '공유 원천 유지·배부 변화 미리보기')
  242 |   await expect(page.getByRole('region', { name: '고정 입력 투자 비교 결과' })).toContainText(
  243 |     '9,000,000 KRW',
  244 |   )
  245 |   await expect(page.getByRole('region', { name: '고정 입력 투자 비교 결과' })).toContainText(
  246 |     '7,000,000 KRW',
  247 |   )
  248 |   await expect(page.getByRole('region', { name: '고정 입력 투자 비교 결과' })).toContainText(
  249 |     '2,000,000 KRW',
  250 |   )
  251 |   await evidence(page, 'repair-resource-allocation-source-removal')
  252 |   await page.reload()
> 253 |   await expect(page.getByRole('table', { name: '고정 공유 비용 배부' })).toContainText('900000')
      |                                                                  ^ Error: expect(locator).toContainText(expected) failed
  254 | })
  255 | 
  256 | test('수리 독립 승인: 완전 비용 고정 참조·취소·선택·승인·예약·해제·재조회 보류', async ({
  257 |   page,
  258 |   request,
  259 | }) => {
  260 |   const seed = await (await request.get('/__ui-fixture/repair-portfolio')).json()
  261 |   await ready(page, `portfolio?portfolio=${seed.portfolio.identity.id}`)
  262 |   await expect(page.getByTestId('investment-revision')).toContainText(seed.portfolio.revision.id)
  263 |   await click(page, '서버 조합 미리보기')
  264 |   await click(page, '서버 조합 고정 저장')
  265 |   await click(page, '조합 고정 취소')
  266 |   await expect(page.getByTestId('portfolio-fingerprint')).toHaveCount(0)
  267 |   await click(page, '서버 조합 고정 저장')
  268 |   await click(page, '조합 고정 저장 확인')
  269 |   await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  270 |   await click(page, '고정 조합 선택 기록')
  271 |   await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
  272 |   await page.getByLabel('투자 승인 비용 기준').selectOption('period_cost')
  273 |   await page.getByLabel('투자 승인 한도 가정').fill('2000')
  274 |   await page.getByLabel('투자 승인 이유').fill('합성 완전 비용 1000을 확인한 독립 승인')
  275 |   await click(page, '독립 투자 승인 확인')
  276 |   await click(page, '투자 승인 취소')
  277 |   await expect(page.getByTestId('investment-authorization')).toHaveCount(0)
  278 |   await click(page, '독립 투자 승인 확인')
  279 |   await click(page, '합성 투자 승인 저장')
  280 |   await expect(page.getByTestId('investment-authorization')).toContainText('period_cost · 2000 KRW')
  281 |   await page.getByLabel('예산 예약 가정 금액').fill('1000')
  282 |   await click(page, '승인 한도에서 예산 가정 예약')
  283 |   await expect(page.getByTestId('investment-budget-link')).toContainText('reserved')
  284 |   await evidence(page, 'repair-selected-authorized-reserved', {
  285 |     source: 'same UUID DB actual fixed full_tca synthetic refs',
  286 |   })
  287 |   await click(page, '예산 예약 해제')
  288 |   await expect(page.getByTestId('investment-budget-link')).toContainText('released')
  289 |   await page.reload()
  290 |   await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
  291 |   await expect(page.getByTestId('investment-authorization')).toHaveCount(0)
  292 |   await expect(
  293 |     page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  294 |   ).toBeDisabled()
  295 |   await expect(page.getByText(/현재 승인 상세 GET 계약 연결 전/)).toBeVisible()
  296 |   await evidence(page, 'repair-approval-revisit-current-read-pending', {
  297 |     currentAuthorizationRead: 'unrun: shared projection pending',
  298 |     noCachedFinancialApproval: true,
  299 |   })
  300 | })
  301 | 
  302 | test('수리 P01: A+C+S 1000만·130시간 → B+C+S 1100만·150시간과 선행 명시 포함', async ({
  303 |   page,
  304 |   request,
  305 | }) => {
  306 |   await ready(page, 'portfolio')
  307 |   await click(page, '서버 조합 개정 저장')
  308 |   await click(page, '서버 조합 미리보기')
  309 |   const result = page.getByRole('region', { name: '저장 전 서버 조합 결과', exact: true })
  310 |   await expect(result).toContainText('10,000,000 KRW')
  311 |   await expect(result).toContainText('130시간')
  312 |   await evidence(page, 'repair-p01-ACS', {
  313 |     cash: '10000000',
  314 |     personHours: '130',
  315 |     quality: 'unknown',
  316 |     costScope: 'direct_only',
  317 |   })
  318 |   await page.getByLabel('선택 안건 · 후보 1', { exact: true }).uncheck()
  319 |   await page.getByLabel('선택 안건 · 후보 2', { exact: true }).check()
  320 |   await click(page, '서버 조합 개정 저장')
  321 |   await click(page, '서버 조합 미리보기')
  322 |   await expect(result).toContainText('11,000,000 KRW')
  323 |   await expect(result).toContainText('150시간')
  324 |   await expect(result).toContainText('violated')
  325 |   await expect(
  326 |     page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  327 |   ).toBeDisabled()
  328 |   await evidence(page, 'repair-p01-BCS', {
  329 |     cash: '11000000',
  330 |     personHours: '150',
  331 |     approval: 'blocked',
  332 |   })
  333 |   await page.getByLabel('선택 안건 · 후보 4', { exact: true }).uncheck()
  334 |   const previousRevision = await page.getByTestId('investment-revision').innerText()
  335 |   await click(page, '서버 조합 개정 저장')
  336 |   await expect(page.getByTestId('investment-revision')).not.toHaveText(previousRevision)
  337 |   const revision = await page.getByTestId('investment-revision').innerText()
  338 |   const portfolioId = new URL(page.url()).searchParams.get('portfolio')!
  339 |   const currentResponse = await request.get(`${base}/portfolios/${portfolioId}?dataMode=demo`, {
  340 |     headers,
  341 |   })
  342 |   expect(currentResponse.status()).toBe(200)
  343 |   const prerequisiteId = (await currentResponse.json()).revision.choices[3].id
  344 |   await click(page, '누락 선행 후보 포함 미리보기')
  345 |   await expect(page.getByText('추가될 선행 후보', { exact: false })).toContainText(
  346 |     `추가될 선행 후보 ${prerequisiteId}`,
  347 |   )
  348 |   expect(await page.getByTestId('investment-revision').innerText()).toBe(revision)
  349 |   await click(page, '선행 후보 명시적 포함 저장')
  350 |   await expect(page.getByLabel('선택 안건 · 후보 4', { exact: true })).toBeChecked()
  351 |   expect(await page.getByTestId('investment-revision').innerText()).not.toBe(revision)
  352 |   await evidence(page, 'repair-p01-explicit-dependency-inclusion')
  353 |   const stats = await (await request.get('/__ui-fixture/stats', { headers })).json()
```