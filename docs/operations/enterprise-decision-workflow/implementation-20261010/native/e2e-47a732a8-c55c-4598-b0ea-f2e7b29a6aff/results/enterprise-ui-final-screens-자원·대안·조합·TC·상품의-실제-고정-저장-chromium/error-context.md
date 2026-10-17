# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-final\screens.spec.ts >> 자원·대안·조합·TC·상품의 실제 고정 저장
- Location: test\e2e\enterprise-ui-final\screens.spec.ts:112:5

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.fill: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByLabel('자원 이름')

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e3]:
    - link "본문으로 이동" [ref=e4] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=e7]:
      - generic [ref=e8]: AI 비용 의사결정 대시보드
      - generic [ref=e9]:
        - link "전사 현황" [ref=e10] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview
        - link "업무·안건" [ref=e15] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service
        - link "대안·비용" [ref=e20] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison
        - link "자원·계약" [ref=e26] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources
        - link "투자·승인" [ref=e32] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio
        - link "실적·근거" [ref=e37] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals
      - button "메뉴 접기" [expanded] [ref=e42] [cursor=pointer]
    - generic [ref=e46]:
      - banner [ref=e47]:
        - generic [ref=e48]:
          - generic [ref=e49]:
            - heading "공유 자원" [level=1] [ref=e50]
            - generic [ref=e51]: 합성 시연 데이터
          - paragraph [ref=e52]: 합성 자료 · 로컬 서버 고정 개정
        - generic [ref=e53]:
          - generic [ref=e54]:
            - text: 금액 기준
            - combobox "금액 기준" [disabled] [ref=e55]:
              - option "기준 미확인" [selected]
              - option "현금 기준"
              - option "기간 비용 기준"
            - generic [ref=e56]: 비용 화면에서 경계 개정 후 전환
          - generic [ref=e57]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=e58]:
              - option "통화 미확인" [selected]
        - generic [ref=e59]: 편집 중
        - button "검토안 고정" [disabled] [ref=e62]
        - generic [ref=e63]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=e64]:
        - generic [ref=e65]:
          - generic [ref=e69]:
            - strong [ref=e70]: 전용 로컬 서버 저장
            - generic [ref=e71]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=e72]:
            - link "업무·검토 요약" [ref=e73] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=e74] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=e75] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=e76] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=e77] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=e78] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=e79] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=e80] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=e81] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=e82] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=e83] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - alert [ref=e84]: 지정한 전용 localhost 합성 서버가 필요합니다.
  - alert [ref=e85]
```

# Test source

```ts
  15  |   actuals: '실적 정정',
  16  |   product: '상품 조건',
  17  | }
  18  | async function evidence(page: Page, request: APIRequestContext, name: string) {
  19  |   await mkdir('output/enterprise-ui-final/evidence', { recursive: true })
  20  |   await page.screenshot({ path: `output/enterprise-ui-final/evidence/${name}.png`, fullPage: true })
  21  |   const r = await request.get('/__ui-fixture/stats', { headers })
  22  |   expect(r.status()).toBe(200)
  23  |   await writeFile(
  24  |     `output/enterprise-ui-final/evidence/${name}.json`,
  25  |     JSON.stringify(await r.json(), null, 2),
  26  |   )
  27  | }
  28  | async function open(page: Page, id: keyof typeof names) {
  29  |   await page.goto(root + id)
  30  |   await expect(page.getByRole('heading', { name: names[id], exact: true, level: 1 })).toBeVisible()
  31  |   await expect(page.getByRole('navigation', { name: '서버 11개 화면' })).toBeVisible()
  32  | }
  33  | const click = async (page: Page, name: string) => {
  34  |   const button = page.getByRole('button', { name, exact: true })
  35  |   await expect(button).toBeEnabled()
  36  |   await button.click()
  37  | }
  38  | const control = async (request: APIRequestContext, data: unknown) => {
  39  |   const r = await request.post('/__ui-fixture/control', { headers, data })
  40  |   expect(r.status()).toBe(200)
  41  | }
  42  | test('업무 정의·요구 조건·활성화·작업량 매핑의 실제 저장과 정정', async ({ page, request }) => {
  43  |   await open(page, 'overview')
  44  |   await expect(page.getByRole('table', { name: '실제 서버 업무 목록' })).toBeVisible()
  45  |   await evidence(page, request, 'S01-overview')
  46  |   await open(page, 'service')
  47  |   await expect(page.getByTestId('service-revision')).toBeVisible()
  48  |   const initialGeneration = Number(
  49  |     (await page.getByTestId('service-revision').innerText()).match(/세대 (\d+)/)![1],
  50  |   )
  51  |   await page.getByLabel('업무 이름', { exact: true }).fill('서버 브라우저 문의 업무')
  52  |   await click(page, '업무 개정 저장')
  53  |   await expect(page.getByTestId('service-revision')).toContainText(`세대 ${initialGeneration + 1}`)
  54  |   await click(page, '완료 정의 고정 저장')
  55  |   await expect(page.getByTestId('definition-revision')).toContainText('개정 1')
  56  |   await click(page, '요구 조건 고정 저장')
  57  |   const beforeActivation = await page.getByTestId('service-revision').innerText()
  58  |   await click(page, '고정 조건으로 업무 활성화')
  59  |   await click(page, '활성화 취소')
  60  |   await expect(page.getByRole('dialog')).toBeHidden()
  61  |   await expect(page.getByTestId('service-revision')).toHaveText(beforeActivation)
  62  |   await click(page, '고정 조건으로 업무 활성화')
  63  |   await click(page, '활성화 저장 확인')
  64  |   await expect(page.getByTestId('service-revision')).toContainText('상태 active')
  65  |   const adopted = await page.getByTestId('service-revision').innerText()
  66  |   await page.getByLabel('완료 규칙', { exact: true }).fill('완료 검수와 중복 제거를 확인한 문의')
  67  |   await click(page, '완료 정의 고정 저장')
  68  |   await expect(page.getByTestId('definition-revision')).toContainText('개정 2')
  69  |   await expect(page.getByTestId('service-revision')).toHaveText(adopted)
  70  |   await click(page, '합성 작업량 고정 등록')
  71  |   await click(page, '분할 정책 개정 저장')
  72  |   await expect(page.getByTestId('split-revision')).toContainText('미배분 5000')
  73  |   await click(page, '고정 정책으로 업무 매핑 저장')
  74  |   await expect(page.getByTestId('binding-revision')).toContainText('업무 배분 15000')
  75  |   await page.getByLabel('업무 배분 비율').fill('0.5')
  76  |   await click(page, '분할 정책 개정 저장')
  77  |   await expect(page.getByTestId('split-revision')).toContainText('세대 2')
  78  |   await click(page, '고정 정책으로 업무 매핑 저장')
  79  |   await expect(page.getByTestId('binding-revision')).toContainText('미배분 10000')
  80  |   await page.reload()
  81  |   await expect(page.getByTestId('binding-revision')).toContainText('세대 2')
  82  |   await expect(page.getByLabel('업무 배분 비율')).toHaveValue('0.5')
  83  |   await evidence(page, request, 'S03-service-mapping')
  84  | })
  85  | 
  86  | test('운영 공수·수요·재투입의 실제 저장과 정정', async ({ page, request }) => {
  87  |   await open(page, 'operations')
  88  |   await click(page, '운영 공수 개정 저장')
  89  |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  90  |   await page.getByLabel('수용 비율').fill('0.6')
  91  |   await click(page, '운영 공수 개정 저장')
  92  |   await expect(page.getByTestId('operating-revision')).toContainText('순공수 -4800분')
  93  |   await page.getByLabel('수용 비율').fill('0.7')
  94  |   await click(page, '운영 공수 개정 저장')
  95  |   await expect(page.getByTestId('operating-revision')).toContainText('세대 3')
  96  |   await click(page, '고정 운영 개정 민감도 미리보기')
  97  |   await expect(page.getByRole('table', { name: '서버 운영 민감도' })).toBeVisible()
  98  |   await click(page, '수요 정책 개정 저장')
  99  |   await expect(page.getByTestId('demand-revision')).toContainText('대기 2000')
  100 |   await page.getByLabel('수요 한도').fill('19000')
  101 |   await click(page, '수요 정책 개정 저장')
  102 |   await expect(page.getByTestId('demand-revision')).toContainText('대기 1000')
  103 |   await click(page, '재투입 계획 저장')
  104 |   await click(page, '재투입 계획 사건 저장')
  105 |   await expect(page.getByRole('table', { name: '서버 재투입 사건' })).toContainText('planned')
  106 |   await page.reload()
  107 |   await expect(page.getByTestId('operating-revision')).toContainText('세대 3')
  108 |   await expect(page.getByLabel('수요 한도')).toHaveValue('19000')
  109 |   await evidence(page, request, 'S05-operations')
  110 | })
  111 | 
  112 | test('자원·대안·조합·TC·상품의 실제 고정 저장', async ({ page, request }) => {
  113 |   for (const [id, kind, label] of [['resources', '자원', '자원 이름']] as const) {
  114 |     await open(page, id)
> 115 |     await page.getByLabel(label).fill(`브라우저 합성 ${kind}`)
      |                                  ^ Error: locator.fill: Test timeout of 30000ms exceeded.
  116 |     const button = page.getByRole('button', { name: `서버 ${kind} 개정 저장`, exact: true })
  117 |     await expect(button).toBeEnabled()
  118 |     await button.evaluate((node: HTMLElement) => {
  119 |       node.click()
  120 |       node.click()
  121 |     })
  122 |     await expect(page.getByTestId('investment-revision')).toContainText('세대 1')
  123 |     await page.getByLabel(label).fill(`정정 합성 ${kind}`)
  124 |     await click(page, `서버 ${kind} 개정 저장`)
  125 |     await expect(page.getByTestId('investment-revision')).toContainText('세대 2')
  126 |     await page.reload()
  127 |     await expect(page.getByTestId('investment-revision')).toContainText(`정정 합성 ${kind}`)
  128 |     await evidence(page, request, id === 'resources' ? 'S06-resource' : 'S07-contract')
  129 |   }
  130 |   await open(page, 'comparison')
  131 |   await click(page, '서버 대안 평가 미리보기')
  132 |   await click(page, '서버 대안 평가 고정 저장')
  133 |   await click(page, '평가 고정 취소')
  134 |   await expect(page.getByTestId('decision-fingerprint')).toHaveCount(0)
  135 |   await click(page, '서버 대안 평가 고정 저장')
  136 |   await click(page, '대안 평가 고정 저장 확인')
  137 |   await expect(page.getByTestId('decision-fingerprint')).toBeVisible()
  138 |   await evidence(page, request, 'S02-comparison')
  139 |   await open(page, 'reviews')
  140 |   await expect(page.getByTestId('decision-fingerprint')).toBeVisible()
  141 |   await click(page, '고정 평가에 보류 기록 저장')
  142 |   await expect(page.getByTestId('decision-record')).toContainText('defer')
  143 |   await page.reload()
  144 |   await expect(page.getByTestId('decision-record')).toContainText('defer')
  145 |   await evidence(page, request, 'S09-review')
  146 |   await open(page, 'portfolio')
  147 |   await click(page, '서버 조합 개정 저장')
  148 |   await expect(page.getByTestId('investment-revision')).toContainText('세대 1')
  149 |   await click(page, '서버 조합 미리보기')
  150 |   await click(page, '서버 조합 고정 저장')
  151 |   await click(page, '조합 고정 취소')
  152 |   await expect(page.getByTestId('portfolio-fingerprint')).toHaveCount(0)
  153 |   await click(page, '서버 조합 고정 저장')
  154 |   await click(page, '조합 고정 저장 확인')
  155 |   await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  156 |   await click(page, '고정 조합 선택 기록')
  157 |   await expect(page.getByTestId('portfolio-selection')).toContainText('승인·예산 연결 전')
  158 |   await page.reload()
  159 |   await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  160 |   await click(page, '서버 조합 CSV 받기')
  161 |   await expect(page.getByLabel('서버 조합 CSV 본문')).toContainText('fingerprint')
  162 |   await evidence(page, request, 'S08-portfolio')
  163 |   await open(page, 'economics')
  164 |   await click(page, '비용 가정 원장 개정 저장')
  165 |   await expect(page.getByTestId('editable-ledger-revision')).toContainText('세대 1')
  166 |   await click(page, '서버 TC 미리보기')
  167 |   await click(page, '서버 TC 고정 저장')
  168 |   await click(page, '고정 저장 확인')
  169 |   await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  170 |   await expect(page.getByTestId('engine-artifact-hash')).toHaveText(/^[a-f0-9]{64}$/)
  171 |   await click(page, '서버 전체 CSV 받기')
  172 |   await expect(page.getByLabel('서버 CSV 본문')).toContainText(
  173 |     await page.getByTestId('tca-fingerprint').innerText(),
  174 |   )
  175 |   const oldFingerprint = await page.getByTestId('tca-fingerprint').innerText()
  176 |   await page.getByLabel('월간 API 비용 가정').fill('6000000')
  177 |   await click(page, '비용 가정 원장 개정 저장')
  178 |   await expect(page.getByTestId('editable-ledger-revision')).toContainText('세대 2')
  179 |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(oldFingerprint)
  180 |   await page.reload()
  181 |   await expect(page.getByTestId('editable-ledger-revision')).toContainText('세대 2')
  182 |   await expect(page.getByLabel('월간 API 비용 가정')).toHaveValue('6000000')
  183 |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(oldFingerprint)
  184 |   await click(page, '서버 전체 CSV 받기')
  185 |   await expect(page.getByLabel('서버 CSV 본문')).toContainText(oldFingerprint)
  186 |   await evidence(page, request, 'S04-tca-csv')
  187 |   await open(page, 'actuals')
  188 |   await expect(page.getByRole('region', { name: '서버 실적 확인·정정', exact: true })).toBeVisible()
  189 |   await evidence(page, request, 'S10-actuals')
  190 |   await open(page, 'product')
  191 |   await click(page, '상품 조건 개정 저장')
  192 |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 1')
  193 |   await page.getByLabel('완료당 가격 가정').fill('1100')
  194 |   await click(page, '상품 조건 개정 저장')
  195 |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 2')
  196 |   await click(page, '서버 상품 조건 미리보기')
  197 |   await expect(page.getByTestId('commercial-preview')).toBeVisible()
  198 |   await page.reload()
  199 |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 2')
  200 |   await expect(page.getByLabel('완료당 가격 가정')).toHaveValue('1100')
  201 |   await page.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  202 |   await click(page, '상품 조건 개정 저장')
  203 |   await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 3')
  204 |   await click(page, '서버 상품 조건 미리보기')
  205 |   await expect(page.getByTestId('commercial-preview')).toContainText('예상 매출 18700000 KRW')
  206 |   await expect(page.getByTestId('commercial-preview')).toContainText('범위 차익 -1300000')
  207 |   await evidence(page, request, 'S11-product')
  208 | })
  209 | test('현재 권리 회수·복원과 서버 실패는 화면 결과를 지우고 입력을 유지한다', async ({
  210 |   page,
  211 |   request,
  212 | }) => {
  213 |   await open(page, 'operations')
  214 |   await click(page, '운영 공수 개정 저장')
  215 |   await expect(page.getByTestId('operating-revision')).toBeVisible()
```