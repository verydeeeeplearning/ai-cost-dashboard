# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\customer-materials.spec.ts >> J08 부분 원장 교체·새 TC·과거 불변·응답유실·CAS 초안·현재권한·모바일
- Location: test\e2e\enterprise-ui-v6v7\customer-materials.spec.ts:137:5

# Error details

```
SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

# Test source

```ts
  44  |       e.click()
  45  |     })
  46  |   else await page.getByRole('button', { name: save, exact: true }).click()
  47  | }
  48  | async function readMaterial(page: Page, request: APIRequestContext) {
  49  |   const ids = await page.evaluate(() => ({
  50  |     review: sessionStorage.getItem('enterprise-server-ref:customerReview'),
  51  |     material: sessionStorage.getItem('enterprise-server-ref:customerMaterial'),
  52  |   }))
  53  |   const response = await request.get(
  54  |     `${base}/${ids.review}/material-revisions/${ids.material}?dataMode=customer`,
  55  |     { headers },
  56  |   )
  57  |   expect(response.status()).toBe(200)
  58  |   expect(response.headers()['cache-control']).toContain('no-store')
  59  |   return { review: ids.review!, value: (await response.json()) as CustomerReviewMaterialRevision }
  60  | }
  61  | async function readEvaluation(page: Page, request: APIRequestContext) {
  62  |   const ids = await page.evaluate(() => ({
  63  |     review: sessionStorage.getItem('enterprise-server-ref:customerReview'),
  64  |     evaluation: sessionStorage.getItem('enterprise-server-ref:customerEvaluation'),
  65  |   }))
  66  |   const response = await request.get(
  67  |     `${base}/${ids.review}/evaluations/${ids.evaluation}?dataMode=customer`,
  68  |     { headers },
  69  |   )
  70  |   expect(response.status()).toBe(200)
  71  |   return (await response.json()) as CustomerReviewEvaluationLink
  72  | }
  73  | async function native(request: APIRequestContext, link: CustomerReviewEvaluationLink) {
  74  |   const response = await request.get(
  75  |     `/api/organizations/${org}/enterprise/tca-evaluations/${link.run.runId}?dataMode=customer`,
  76  |     { headers },
  77  |   )
  78  |   expect(response.status()).toBe(200)
  79  |   return (await response.json()) as TcaEvaluationView
  80  | }
  81  | 
  82  | test('J08 자료 writer 비활성 actual Next 422는 native 자료·평가를 만들지 않는다', async ({
  83  |   page,
  84  |   request,
  85  | }) => {
  86  |   test.skip(!disabled, '비활성 writer 격리 프로세스 전용')
  87  |   await mkdir(output, { recursive: true })
  88  |   const before = await stats(request),
  89  |     b = before.bootstrap as ServerWorkspaceBootstrap,
  90  |     c = b.customerMaterials!,
  91  |     id = crypto.randomUUID()
  92  |   await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  93  |   await expect(
  94  |     page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true }),
  95  |   ).toContainText('초기 원본은 audit_only')
  96  |   const responses = []
  97  |   for (const [path, body] of [
  98  |     [
  99  |       'material-revisions',
  100 |       {
  101 |         serviceId: c.serviceId,
  102 |         period: c.period,
  103 |         expectedRevisionId: null,
  104 |         expectedGeneration: 0,
  105 |         changes: [{ requirementKey: 'investment', references: [c.candidates[0]!.reference] }],
  106 |       },
  107 |     ],
  108 |     ['evaluations', { materialRevisionId: id, expectedGeneration: 1, evaluationKind: 'tca' }],
  109 |   ] as const) {
  110 |     const response = await request.post(`${base}/${id}/${path}`, {
  111 |       headers: {
  112 |         ...headers,
  113 |         Origin: 'http://localhost:3192',
  114 |         'Idempotency-Key': crypto.randomUUID(),
  115 |       },
  116 |       data: body,
  117 |     })
  118 |     expect(response.status()).toBe(422)
  119 |     expect(response.headers()['x-ui-test-transport']).toBe('actual-next-http-webpack')
  120 |     responses.push({ path, status: response.status(), body: await response.json() })
  121 |   }
  122 |   expect((await stats(request)).counts).toEqual(before.counts)
  123 |   await writeFile(
  124 |     resolve(output, 'disabled-proof.json'),
  125 |     JSON.stringify(
  126 |       {
  127 |         before: before.counts,
  128 |         after: (await stats(request)).counts,
  129 |         responses,
  130 |         scope: 'Synthetic writer off; actual compiled Next HTTP',
  131 |       },
  132 |       null,
  133 |       2,
  134 |     ) + '\n',
  135 |   )
  136 | })
  137 | test('J08 부분 원장 교체·새 TC·과거 불변·응답유실·CAS 초안·현재권한·모바일', async ({
  138 |   page,
  139 |   request,
  140 | }) => {
  141 |   test.skip(disabled, '활성 합성 writer 전용')
  142 |   test.setTimeout(300000)
  143 |   await mkdir(output, { recursive: true })
> 144 |   const before = await stats(request),
      |                  ^ SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
  145 |     p = await create(page, 'PF-Q4'),
  146 |     network: { path: string; key: string | undefined; body: unknown }[] = []
  147 |   page.on('request', (r) => {
  148 |     if (
  149 |       r.method() === 'POST' &&
  150 |       r.url().includes('/customer-reviews/') &&
  151 |       (r.url().endsWith('/material-revisions') || r.url().endsWith('/evaluations'))
  152 |     )
  153 |       network.push({
  154 |         path: new URL(r.url()).pathname,
  155 |         key: r.headers()['idempotency-key'],
  156 |         body: r.postDataJSON(),
  157 |       })
  158 |   })
  159 |   await p.getByLabel('자료 변경 · investment', { exact: true }).selectOption('replace')
  160 |   await p.getByLabel('investment · 합성 증분 현금 10 USD', { exact: true }).check()
  161 |   await p.getByRole('button', { name: '자료 개정 저장 확인', exact: true }).click()
  162 |   const beforeCancel = await stats(request)
  163 |   await page.getByRole('button', { name: '자료·평가 저장 취소', exact: true }).click()
  164 |   expect((await stats(request)).counts).toEqual(beforeCancel.counts)
  165 |   let lostMaterial: CustomerReviewMaterialRevision | null = null
  166 |   await page.route('**/material-revisions', async (route) => {
  167 |     const response = await route.fetch()
  168 |     expect(response.status()).toBe(201)
  169 |     lostMaterial = await response.json()
  170 |     await route.fulfill({
  171 |       status: 503,
  172 |       contentType: 'application/json',
  173 |       body: JSON.stringify({ code: 'SYNTHETIC_LOST_ACK' }),
  174 |     })
  175 |   })
  176 |   await confirm(page, 'material', true)
  177 |   await expect(p.getByRole('alert')).toContainText('HTTP 503')
  178 |   expect(network).toHaveLength(1)
  179 |   const afterLostMaterial = await stats(request)
  180 |   expect(afterLostMaterial.counts.customer_materials).toBe(
  181 |     beforeCancel.counts.customer_materials + 1,
  182 |   )
  183 |   await page.unroute('**/material-revisions')
  184 |   await page.reload()
  185 |   await expect(
  186 |     p.getByRole('button', { name: '같은 자료·평가 명령 재시도', exact: true }),
  187 |   ).toBeEnabled()
  188 |   await p.getByRole('button', { name: '같은 자료·평가 명령 재시도', exact: true }).click()
  189 |   await expect(p.getByTestId('customer-material-fixed')).toContainText('generation 1')
  190 |   expect(network[1]!.key).toBe(network[0]!.key)
  191 |   expect(network[1]!.body).toEqual(network[0]!.body)
  192 |   expect((await stats(request)).counts).toEqual(afterLostMaterial.counts)
  193 |   const first = await readMaterial(page, request)
  194 |   expect(first.value).toEqual(lostMaterial)
  195 |   expect(first.value).toMatchObject({
  196 |     dataMode: 'customer',
  197 |     generation: 1,
  198 |     approvalState: 'not_approved',
  199 |     syntheticDependency: true,
  200 |     completeness: 'partial',
  201 |   })
  202 |   expect(first.value.missingFields).toEqual([
  203 |     'investment.investmentLimit',
  204 |     'investment.dependencies',
  205 |   ])
  206 |   expect(first.value.requirements[0]!.providedFields).toEqual(['incrementalCash'])
  207 |   let lostEval: CustomerReviewEvaluationLink | null = null
  208 |   await page.route('**/evaluations', async (route) => {
  209 |     const response = await route.fetch()
  210 |     expect(response.status()).toBe(201)
  211 |     lostEval = await response.json()
  212 |     await route.fulfill({
  213 |       status: 503,
  214 |       contentType: 'application/json',
  215 |       body: JSON.stringify({ code: 'SYNTHETIC_LOST_ACK' }),
  216 |     })
  217 |   })
  218 |   await confirm(page, 'evaluation', true)
  219 |   await expect(p.getByRole('alert')).toContainText('HTTP 503')
  220 |   const afterLostEval = await stats(request)
  221 |   expect(afterLostEval.counts.customer_evaluations).toBe(
  222 |     afterLostMaterial.counts.customer_evaluations + 1,
  223 |   )
  224 |   expect(afterLostEval.counts.tca).toBe(afterLostMaterial.counts.tca + 1)
  225 |   await page.unroute('**/evaluations')
  226 |   await page.reload()
  227 |   await expect(
  228 |     p.getByRole('button', { name: '같은 자료·평가 명령 재시도', exact: true }),
  229 |   ).toBeEnabled()
  230 |   await p.getByRole('button', { name: '같은 자료·평가 명령 재시도', exact: true }).click()
  231 |   await expect(p.getByTestId('customer-evaluation-fixed')).toContainText('not_approved')
  232 |   const firstEval = await readEvaluation(page, request),
  233 |     firstNative = await native(request, firstEval)
  234 |   expect(firstEval).toEqual(lostEval)
  235 |   expect(firstNative.document?.result.total).toMatchObject({
  236 |     status: 'unknown',
  237 |     knownPartial: { amount: '10', currency: 'USD' },
  238 |   })
  239 |   expect((await stats(request)).counts).toEqual(afterLostEval.counts)
  240 |   expect(network[3]!.key).toBe(network[2]!.key)
  241 |   expect(network[3]!.body).toEqual(network[2]!.body)
  242 |   const b = before.bootstrap as ServerWorkspaceBootstrap,
  243 |     c = b.customerMaterials!,
  244 |     ref20 = c.candidates[1]!.reference
```