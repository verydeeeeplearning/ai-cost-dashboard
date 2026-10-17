# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\states.spec.ts >> C10 지원 시연 계획 재방문과 EE-UX09 상품 favorable/adverse/unknown 같은 엔진
- Location: test\e2e\enterprise-ui-v6v7\states.spec.ts:222:5

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

```
Error: locator.fill: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByLabel('완료당 가격 가정')

```

# Page snapshot

```yaml
- generic [active] [ref=f2e1]:
  - generic [ref=f2e3]:
    - link "본문으로 이동" [ref=f2e4] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f2e7]:
      - generic [ref=f2e8]: AI 비용 의사결정 대시보드
      - generic [ref=f2e9]:
        - link "전사 현황" [ref=f2e10] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview
        - link "업무·안건" [ref=f2e15] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service
        - link "대안·비용" [ref=f2e20] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison
        - link "자원·계약" [ref=f2e26] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources
        - link "투자·승인" [ref=f2e32] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio
        - link "실적·근거" [ref=f2e37] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals
      - button "메뉴 접기" [expanded] [ref=f2e42] [cursor=pointer]
    - generic [ref=f2e46]:
      - banner [ref=f2e47]:
        - generic [ref=f2e48]:
          - generic [ref=f2e49]:
            - heading "상품 조건" [level=1] [ref=f2e50]
            - generic [ref=f2e51]: 합성 시연 데이터
          - paragraph [ref=f2e52]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=f2e53]:
          - generic [ref=f2e54]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=f2e55]:
              - option "기준 미확인" [selected]
              - option "현금 기준"
              - option "기간 비용 기준"
            - generic [ref=f2e56]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=f2e57]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=f2e58]:
              - option "통화 미확인" [selected]
        - generic [ref=f2e59]: 편집 중
        - button "검토안 고정" [disabled] [ref=f2e62]
        - generic [ref=f2e63]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f2e64]:
        - generic [ref=f2e65]:
          - generic [ref=f2e69]:
            - strong [ref=f2e70]: 전용 로컬 서버 저장
            - generic [ref=f2e71]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f2e72]:
            - link "업무·검토 요약" [ref=f2e73] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=f2e74] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=f2e75] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=f2e76] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=f2e77] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=f2e78] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=f2e79] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=f2e80] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=f2e81] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=f2e82] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=f2e83] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - alert [ref=f2e84]: 지정한 전용 localhost 합성 서버가 필요합니다.
  - alert [ref=f2e85]
```

# Test source

```ts
  137 |       syntheticAmountInjected: false,
  138 |       customerConnectionOnHold: true,
  139 |     })
  140 |   }
  141 | })
  142 | 
  143 | test('V6 UX12 새 탭 재방문 복원·C10 내부 자료 없는 측정 계획·UX14 충돌 복구 원래 oracle', async ({
  144 |   page,
  145 |   request,
  146 | }) => {
  147 |   await ready(page, 'actuals')
  148 |   await expect(page.getByRole('tab', { name: 'TC 고정', exact: true })).toBeVisible()
  149 |   await page.getByRole('tab', { name: 'TC 고정', exact: true }).click()
  150 |   await expect(page.getByRole('button', { name: '서버 TC 미리보기', exact: true })).toBeVisible()
  151 |   await evidence(page, 'tab-selected-TC')
  152 |   await page.reload()
  153 |   await expect(page.getByRole('tab', { name: 'TC 고정', exact: true })).toBeVisible()
  154 |   const restored =
  155 |     (await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).count()) > 0
  156 |   await fact(page, 'UX12', 'view-tab-reload-restoration', restored, {
  157 |     selectedBefore: 'TC 고정',
  158 |     afterReload: await page.getByRole('button').allTextContents(),
  159 |   })
  160 |   await evidence(page, 'tab-reloaded')
  161 |   await page.getByRole('tab', { name: '실적·경제성', exact: true }).click()
  162 |   await fact(
  163 |     page,
  164 |     'C10',
  165 |     'missing-input-measurement-plan',
  166 |     (await page.getByRole('button', { name: /측정 계획.*저장/ }).count()) > 0,
  167 |     {
  168 |       actualButtons: await page.getByRole('button').allTextContents(),
  169 |       oracle: '내부 자료 미확보에서도 J1 공개자료 4화면·고정과 J8 측정 계획·임계값',
  170 |     },
  171 |   )
  172 |   await ready(page, 'operations')
  173 |   await page.getByRole('button', { name: '운영 공수 개정 저장', exact: true }).click()
  174 |   await expect(page.getByTestId('operating-revision')).toBeVisible()
  175 |   const recordId = new URL(page.url()).searchParams.get('model')!,
  176 |     base = `/api/organizations/${org}/enterprise/operating-models/${recordId}`
  177 |   const current = await (await request.get(`${base}?dataMode=demo`, { headers })).json()
  178 |   const bootstrap = await (await request.get('/__ui-fixture/bootstrap')).json()
  179 |   const updated = await request.post(`${base}/revisions`, {
  180 |     headers: {
  181 |       ...headers,
  182 |       Origin: 'http://127.0.0.1:3192',
  183 |       'Idempotency-Key': 'v6-conflict-' + Date.now(),
  184 |     },
  185 |     data: {
  186 |       dataMode: 'demo',
  187 |       fields: {
  188 |         ...bootstrap.operatingFields,
  189 |         kind: undefined,
  190 |         assisted: { ...bootstrap.operatingFields.assisted, acceptedFraction: '0.65' },
  191 |       },
  192 |       expectedRevisionId: current.revision.id,
  193 |       expectedGeneration: current.identity.generation,
  194 |     },
  195 |   })
  196 |   expect(updated.status(), await updated.text()).toBe(201)
  197 |   await page.getByLabel('수용 비율').fill('0.62')
  198 |   await page.getByRole('button', { name: '운영 공수 개정 저장', exact: true }).click()
  199 |   await expect(page.locator('p[role=alert]')).toContainText('409')
  200 |   await expect(page.getByLabel('수용 비율')).toHaveValue('0.62')
  201 |   await evidence(page, 'state-conflict', {
  202 |     staleRevision: current.revision.id,
  203 |     newRevision: await updated.json(),
  204 |   })
  205 |   await fact(
  206 |     page,
  207 |     'UX14',
  208 |     'conflict-specific-recovery',
  209 |     (await page.getByRole('button', { name: /최신 개정과 비교|내 초안으로 새 개정/ }).count()) > 0,
  210 |     {
  211 |       error: await page.locator('p[role=alert]').innerText(),
  212 |       draftPreserved: true,
  213 |       buttons: await page.getByRole('button').allTextContents(),
  214 |     },
  215 |   )
  216 |   await page.getByRole('button', { name: '현재 권한으로 운영 다시 조회', exact: true }).click()
  217 |   await expect(page.getByTestId('operating-revision')).toBeVisible()
  218 |   await expect(page.getByLabel('수용 비율')).toHaveValue('0.62')
  219 |   await evidence(page, 'state-conflict-restored')
  220 | })
  221 | 
  222 | test('C10 지원 시연 계획 재방문과 EE-UX09 상품 favorable/adverse/unknown 같은 엔진', async ({
  223 |   page,
  224 | }) => {
  225 |   await page.goto('/enterprise/demo/services/support/actuals')
  226 |   await expect(page.getByLabel('첫 확인일')).toBeVisible()
  227 |   await page.getByLabel('첫 확인일').fill('2026-11-01')
  228 |   await page.getByLabel('자료 담당 역할').fill('검증 담당')
  229 |   await page.getByRole('button', { name: '시연 측정 계획 저장', exact: true }).click()
  230 |   await expect(page.getByText('저장된 시연 계획:', { exact: false })).toContainText('2026-11-01')
  231 |   await page.reload()
  232 |   await expect(page.getByText('저장된 시연 계획:', { exact: false })).toContainText('검증 담당')
  233 |   await evidence(page, 'C10-demo-plan', {
  234 |     storage: 'synthetic browser persistence, server/customer planning unrun',
  235 |   })
  236 |   await ready(page, 'product')
> 237 |   await page.getByLabel('완료당 가격 가정').fill('1100')
      |                                      ^ Error: locator.fill: Test timeout of 30000ms exceeded.
  238 |   await page.getByLabel('상품 원가 가정').fill('20000000')
  239 |   await page.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  240 |   await page.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  241 |   await expect(
  242 |     page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }),
  243 |   ).toBeEnabled()
  244 |   await page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }).click()
  245 |   await expect(page.getByTestId('commercial-preview')).toContainText('범위 차익 -1300000')
  246 |   await evidence(page, 'EE-UX09-adverse')
  247 |   await page.getByLabel('상품 원가 가정').fill('2000000')
  248 |   await page.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  249 |   await expect(
  250 |     page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }),
  251 |   ).toBeEnabled()
  252 |   await page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }).click()
  253 |   await expect(page.getByTestId('commercial-preview')).toContainText('범위 차익 16700000')
  254 |   await evidence(page, 'EE-UX09-favorable')
  255 |   await page.getByLabel('합성 범위의 완전 원가 가정 확인').uncheck()
  256 |   await page.getByRole('button', { name: '상품 조건 개정 저장', exact: true }).click()
  257 |   await expect(
  258 |     page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }),
  259 |   ).toBeEnabled()
  260 |   await page.getByRole('button', { name: '서버 상품 조건 미리보기', exact: true }).click()
  261 |   await expect(page.getByTestId('commercial-preview')).toContainText('미산정')
  262 |   await evidence(page, 'EE-UX09-unknown')
  263 | })
  264 | 
```