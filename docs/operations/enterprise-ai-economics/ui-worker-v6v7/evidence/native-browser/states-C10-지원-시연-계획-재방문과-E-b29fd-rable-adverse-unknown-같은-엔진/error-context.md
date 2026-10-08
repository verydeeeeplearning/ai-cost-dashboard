# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: states.spec.ts >> C10 지원 시연 계획 재방문과 EE-UX09 상품 favorable/adverse/unknown 같은 엔진
- Location: test\e2e\enterprise-ui-v6v7\states.spec.ts:218:5

# Error details

```
Error: expect(locator).toHaveValue(expected) failed

Locator:  getByLabel('자료 담당 역할')
Expected: "검증 담당"
Received: ""
Timeout:  30000ms

Call log:
  - Expect "toHaveValue" getByLabel('자료 담당 역할') with timeout 30000ms
  - waiting for getByLabel('자료 담당 역할')
    62 × locator resolved to <input value="" maxlength="200"/>
       - unexpected value ""

```

```yaml
- textbox "자료 담당 역할"
```

# Test source

```ts
  128 |     const body = await page.locator('body').innerText()
  129 |     expect(body).not.toContain('10000000')
  130 |     expect(body).not.toContain('54500000')
  131 |     expect(body).not.toContain('18700000')
  132 |     expect(body).toContain('고객 값을 합성 값으로 대신 채우지 않습니다')
  133 |     await evidence(page, route.endsWith('commercial') ? 'normal-commercial' : 'normal-customer', {
  134 |       syntheticAmountInjected: false,
  135 |       customerConnectionOnHold: true,
  136 |     })
  137 |   }
  138 | })
  139 | 
  140 | test('V6 UX12 새 탭 재방문 복원·C10 내부 자료 없는 측정 계획·UX14 충돌 복구 원래 oracle', async ({
  141 |   page,
  142 |   request,
  143 | }) => {
  144 |   await ready(page, 'actuals')
  145 |   await expect(page.getByRole('button', { name: 'TC 고정', exact: true })).toBeVisible()
  146 |   await page.getByRole('button', { name: 'TC 고정', exact: true }).click()
  147 |   await expect(page.getByRole('button', { name: '서버 TC 미리보기', exact: true })).toBeVisible()
  148 |   await evidence(page, 'tab-selected-TC')
  149 |   await page.reload()
  150 |   await expect(page.getByRole('button', { name: 'TC 고정', exact: true })).toBeVisible()
  151 |   const restored =
  152 |     (await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).count()) > 0
  153 |   await fact(page, 'UX12', 'view-tab-reload-restoration', restored, {
  154 |     selectedBefore: 'TC 고정',
  155 |     afterReload: await page.getByRole('button').allTextContents(),
  156 |   })
  157 |   await evidence(page, 'tab-reloaded')
  158 |   await fact(
  159 |     page,
  160 |     'C10',
  161 |     'missing-input-measurement-plan',
  162 |     (await page.getByRole('button', { name: /측정 계획.*저장/ }).count()) > 0,
  163 |     {
  164 |       actualButtons: await page.getByRole('button').allTextContents(),
  165 |       oracle: '내부 자료 미확보에서도 J1 공개자료 4화면·고정과 J8 측정 계획·임계값',
  166 |     },
  167 |   )
  168 |   await ready(page, 'operations')
  169 |   await page.getByRole('button', { name: '운영 공수 개정 저장', exact: true }).click()
  170 |   await expect(page.getByTestId('operating-revision')).toBeVisible()
  171 |   const recordId = new URL(page.url()).searchParams.get('model')!,
  172 |     base = `/api/organizations/${org}/enterprise/operating-models/${recordId}`
  173 |   const current = await (await request.get(`${base}?dataMode=demo`, { headers })).json()
  174 |   const bootstrap = await (await request.get('/__ui-fixture/bootstrap')).json()
  175 |   const updated = await request.post(`${base}/revisions`, {
  176 |     headers: {
  177 |       ...headers,
  178 |       Origin: 'http://127.0.0.1:3192',
  179 |       'Idempotency-Key': 'v6-conflict-' + Date.now(),
  180 |     },
  181 |     data: {
  182 |       dataMode: 'demo',
  183 |       fields: {
  184 |         ...bootstrap.operatingFields,
  185 |         kind: undefined,
  186 |         assisted: { ...bootstrap.operatingFields.assisted, acceptedFraction: '0.65' },
  187 |       },
  188 |       expectedRevisionId: current.revision.id,
  189 |       expectedGeneration: current.identity.generation,
  190 |     },
  191 |   })
  192 |   expect(updated.status(), await updated.text()).toBe(201)
  193 |   await page.getByLabel('수용 비율').fill('0.62')
  194 |   await page.getByRole('button', { name: '운영 공수 개정 저장', exact: true }).click()
  195 |   await expect(page.locator('p[role=alert]')).toContainText('409')
  196 |   await expect(page.getByLabel('수용 비율')).toHaveValue('0.62')
  197 |   await evidence(page, 'state-conflict', {
  198 |     staleRevision: current.revision.id,
  199 |     newRevision: await updated.json(),
  200 |   })
  201 |   await fact(
  202 |     page,
  203 |     'UX14',
  204 |     'conflict-specific-recovery',
  205 |     (await page.getByRole('button', { name: /최신 개정과 비교|내 초안으로 새 개정/ }).count()) > 0,
  206 |     {
  207 |       error: await page.locator('p[role=alert]').innerText(),
  208 |       draftPreserved: true,
  209 |       buttons: await page.getByRole('button').allTextContents(),
  210 |     },
  211 |   )
  212 |   await page.getByRole('button', { name: '현재 권한으로 운영 다시 조회', exact: true }).click()
  213 |   await expect(page.getByTestId('operating-revision')).toBeVisible()
  214 |   await expect(page.getByLabel('수용 비율')).toHaveValue('0.62')
  215 |   await evidence(page, 'state-conflict-restored')
  216 | })
  217 | 
  218 | test('C10 지원 시연 계획 재방문과 EE-UX09 상품 favorable/adverse/unknown 같은 엔진', async ({
  219 |   page,
  220 | }) => {
  221 |   await page.goto('/enterprise/demo/services/support/actuals')
  222 |   await expect(page.getByLabel('첫 확인일')).toBeVisible()
  223 |   await page.getByLabel('첫 확인일').fill('2026-11-01')
  224 |   await page.getByLabel('자료 담당 역할').fill('검증 담당')
  225 |   await page.getByRole('button', { name: '시연 측정 계획 저장', exact: true }).click()
  226 |   await expect(page.getByText('저장된 시연 계획:', { exact: false })).toContainText('2026-11-01')
  227 |   await page.reload()
> 228 |   await expect(page.getByLabel('자료 담당 역할')).toHaveValue('검증 담당')
      |                                             ^ Error: expect(locator).toHaveValue(expected) failed
  229 |   await evidence(page, 'C10-demo-plan', {
  230 |     storage: 'synthetic browser persistence, server/customer planning unrun',
  231 |   })
  232 |   await ready(page, 'product')
  233 |   await page.getByLabel('완료당 가격 가정').fill('1100')
  234 |   await page.getByLabel('상품 원가 가정').fill('20000000')
  235 |   await page.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  236 |   await page.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  237 |   await expect(
  238 |     page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }),
  239 |   ).toBeEnabled()
  240 |   await page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }).click()
  241 |   await expect(page.getByTestId('commercial-preview')).toContainText('범위 차익 -1300000')
  242 |   await evidence(page, 'EE-UX09-adverse')
  243 |   await page.getByLabel('상품 원가 가정').fill('2000000')
  244 |   await page.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  245 |   await expect(
  246 |     page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }),
  247 |   ).toBeEnabled()
  248 |   await page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }).click()
  249 |   await expect(page.getByTestId('commercial-preview')).toContainText('범위 차익 16700000')
  250 |   await evidence(page, 'EE-UX09-favorable')
  251 |   await page.getByLabel('합성 범위의 완전 원가 가정 확인').uncheck()
  252 |   await page.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  253 |   await expect(
  254 |     page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }),
  255 |   ).toBeEnabled()
  256 |   await page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }).click()
  257 |   await expect(page.getByTestId('commercial-preview')).toContainText('미산정')
  258 |   await evidence(page, 'EE-UX09-unknown')
  259 | })
  260 | 
```