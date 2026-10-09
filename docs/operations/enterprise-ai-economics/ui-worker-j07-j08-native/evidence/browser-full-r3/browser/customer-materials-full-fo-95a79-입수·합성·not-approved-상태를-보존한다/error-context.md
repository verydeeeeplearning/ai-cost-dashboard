# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: customer-materials-full-followup.spec.ts >> J08 native 견적·가정 매출 선택은 미입수·합성·not_approved 상태를 보존한다
- Location: test\e2e\enterprise-ui-v6v7\customer-materials-full-followup.spec.ts:230:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

# Page snapshot

```yaml
- generic [active] [ref=f2e1]:
  - main [ref=f2e2]:
    - heading "합성 사례에서 빈 검토 입력서 준비" [level=1] [ref=f2e3]
    - generic [ref=f2e7]:
      - strong [ref=f2e8]: 입력서 준비 · 고객 연결 보류
      - paragraph [ref=f2e9]: 기존 application prepare 계약으로 새 식별자와 미입수 목록을 준비합니다. 아래 기록은 이 브라우저의 합성 준비서이며 서버 고객 공간·실적·승인·지급이 아닙니다. 서버 초기 입력서는 별도 확인 버튼으로 저장합니다. 고정 typed 합성 자료의 교체·평가는 아래에서 확인하며 실제 고객 연결은 보류합니다.
    - link "서버 업무 요약으로 돌아가기" [ref=f2e10] [cursor=pointer]:
      - /url: /enterprise/synthetic-server/screens/overview
    - region "복제할 구조의 입력서" [ref=f2e11]:
      - heading "복제할 구조의 입력서" [level=2] [ref=f2e12]
      - generic [ref=f2e13]:
        - text: 합성 구조 선택
        - combobox "합성 구조 선택" [ref=f2e14]:
          - option "PF-Q4"
          - option "B-CASH"
          - option "OPS-MONTH"
          - option "P-PRODUCT" [selected]
      - button "새 빈 검토 입력서 준비 확인" [ref=f2e15] [cursor=pointer]
      - button "브라우저 준비서 다시 조회" [ref=f2e16] [cursor=pointer]
      - paragraph [ref=f2e17]: 브라우저 초안은 서버 초기 입력서와 별도 기록 · CUSTOMER-01~05 보류
    - region "서버 초기 고객 입력서 저장" [ref=f2e18]:
      - heading "서버 초기 고객 입력서 저장" [level=2] [ref=f2e19]
      - generic [ref=f2e23]:
        - strong [ref=f2e24]: 초기 입력서 · 고객 연결 보류
        - paragraph [ref=f2e25]: 합성 구조의 필요한 자료와 역할만 새 서버 공간에 저장합니다. 내부 금액·관측·승인·mock 초안을 복사하지 않습니다. 실제 고객 연결은 보류하며, 고정 typed 자료 교체·새 평가는 아래에서 별도로 확인합니다. 서버 writer가 비활성이면 저장을 거부합니다.
      - paragraph [ref=f2e26]: 선택 구조 P-PRODUCT · customer
      - group "공개 고정 참고자료" [ref=f2e27]:
        - paragraph [ref=f2e29]: 확인한 공개 자료의 포인터만 선택합니다. 가격·성능·환율을 고객 내부 값으로 복사하지 않으며 원문 권리를 승인하지 않습니다.
        - generic [ref=f2e30]:
          - checkbox "공개 고정 참조 · aws-h100-on-demand" [ref=f2e31]
          - text: gpu_price · aws-h100-on-demand · 기준일 2026-09-29 · 권리 unconfirmed · manual_reference_only
          - link "공개 고정 참조 출처" [ref=f2e32] [cursor=pointer]:
            - /url: https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel/US%20East%20(N.%20Virginia)/Linux/index.json
        - generic [ref=f2e33]:
          - text: 공개 고정 참조 목록
          - textbox "공개 고정 참조 목록" [ref=f2e34]: "[]"
        - paragraph [ref=f2e35]: 선택 포인터 0개 · 금액 복제 없음
      - button "새 서버 초기 입력서 저장 확인" [ref=f2e36] [cursor=pointer]
      - button "현재 권한으로 서버 입력서 다시 조회" [ref=f2e37] [cursor=pointer]
      - generic [ref=f2e38]:
        - paragraph [ref=f2e39]: 서버 입력서 0232f348-4e24-4ca9-aecd-a950b60b982a · 개정 c94290fc-c452-40ab-949b-799142758a25 · hash a394a79bbb658c3c560347de24cf6fa428d2f84c6cebc3dc9bf54ff69e97dedf
        - paragraph [ref=f2e40]: customer · connection_deferred · not_evaluated · 고객 연결 CUSTOMER-01~03
        - paragraph [ref=f2e41]: 내부값 0개 · 관측 0개 · 공개 pointer 0개 · 합성 의존 false
        - paragraph [ref=f2e42]: 감사 전용 원본 DEMO-P-PRODUCT-r1 · audit_only · 금액·성과 미산정
        - list [ref=f2e43]:
          - listitem [ref=f2e44]: 고객 상품의 매출·지원·환불 조건이 확인됐나요? · 상품 책임자 · missing · 고객 자료는 미입수이며 실제 연결은 보류 중입니다. · 필요 필드 recognizedRevenue / supportHours / refunds
    - region "고정 자료 부분 교체·새 평가" [ref=f2e45]:
      - heading "고정 자료 부분 교체·새 평가" [level=2] [ref=f2e46]
      - generic [ref=f2e50]:
        - strong [ref=f2e51]: 합성 typed 자료 · 고객 연결 보류
        - paragraph [ref=f2e52]: 초기 원본은 audit_only입니다. 고정 자료 참조만 제출하고 금액·승인·브라우저 mock 값을 복사하지 않습니다. 제출하지 않은 요구는 유지하며 자료 제거는 명시적으로 선택합니다. 미입수·합성 의존·not_approved를 보존합니다.
      - button "초기 입력서·고정 자료 다시 조회" [ref=f2e53] [cursor=pointer]
      - paragraph [ref=f2e54]: 입력서 0232f348-4e24-4ca9-aecd-a950b60b982a · 고객 연결 CUSTOMER-01~05 보류 · 현재 자료 generation 1
      - group "같은 업무·기간" [ref=f2e55]:
        - generic [ref=f2e57]:
          - text: 자료 업무 ID
          - textbox "자료 업무 ID" [ref=f2e58]: 02e98da0-41ac-4822-91e6-dc59797bd136
        - generic [ref=f2e59]:
          - text: 자료 기간 start
          - textbox "자료 기간 start" [ref=f2e60]: 2026-10-01T00:00:00.000Z
        - generic [ref=f2e61]:
          - text: 자료 기간 end
          - textbox "자료 기간 end" [ref=f2e62]: 2026-10-09T02:19:07.101Z
        - generic [ref=f2e63]:
          - text: 자료 기간 timeZone
          - textbox "자료 기간 timeZone" [ref=f2e64]: UTC
      - group "고객 상품의 매출·지원·환불 조건이 확인됐나요? · 상품 책임자" [ref=f2e65]:
        - paragraph [ref=f2e67]: 필요 필드 recognizedRevenue / supportHours / refunds · revenue
        - generic [ref=f2e68]:
          - text: 자료 변경 · revenue
          - combobox "자료 변경 · revenue" [ref=f2e69]:
            - option "미제출 · 기존 유지" [selected]
            - option "고정 자료 교체"
            - option "이 요구의 자료 제거"
      - button "자료 개정 저장 확인" [disabled] [ref=f2e70]
      - generic [ref=f2e71]:
        - text: 새 평가 종류
        - combobox "새 평가 종류" [ref=f2e72]:
          - option "TC Result3" [selected]
          - option "Economic1"
      - button "현재 자료로 새 평가 확인" [ref=f2e73] [cursor=pointer]
      - button "처음 고정 자료·평가 조회" [ref=f2e74] [cursor=pointer]
      - generic [ref=f2e75]:
        - paragraph [ref=f2e76]: 자료 dba59cf2-9b2c-4060-8059-056c6acd5b0a · generation 1 · hash ec0dda1b742161316f666314975969bde577a5ef2143cd96fdf124a5d3d394b7
        - paragraph [ref=f2e77]: customer · 완전성 partial · 합성 의존 true · not_approved
        - paragraph [ref=f2e78]: 미입수 revenue.supportHours · 남은 합성 의존 revenue.supportHours / revenue.recognizedRevenue / revenue.refunds
        - paragraph [ref=f2e79]: 미제출 요구 없음 · 원본 audit_only
        - paragraph [ref=f2e80]: revenue · partial · 제공 recognizedRevenue / refunds · 미입수 supportHours
  - button "Open Next.js Dev Tools" [ref=f2e86] [cursor=pointer]
  - alert [ref=f2e90]
```

# Test source

```ts
  1   | import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
  2   | import { createHash } from 'node:crypto'
  3   | import { mkdir, writeFile } from 'node:fs/promises'
  4   | import { resolve } from 'node:path'
  5   | import type { EnterpriseEvidenceFixtureId } from '@/application/enterprise/evidence-demo-fixtures'
  6   | import type {
  7   |   CustomerReviewMaterialRevision,
  8   |   CustomerReviewEvaluationLink,
  9   | } from '@/domain/enterprise/customer-review-materials'
  10  | import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
  11  | import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
  12  | import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'
  13  | const org = '00000000-0000-4000-8000-000000000201',
  14  |   root = `/api/organizations/${org}/enterprise`,
  15  |   headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' },
  16  |   output = resolve(
  17  |     process.env.ENTERPRISE_UI_REPAIR_OUTPUT ??
  18  |       'output/enterprise-ui-v6v7/j07-j08-full-followup/browser',
  19  |     'customer-materials-full',
  20  |   )
  21  | /** 대형 실행 보류 상태에서는 수집조차 실행하지 않는다. 별도 조율 뒤 전용 서버와 함께 활성화한다. */
  22  | test.skip(
  23  |   process.env.ENTERPRISE_UI_J08_FULL_FOLLOWUP !== 'true',
  24  |   '추가 native fixture·실브라우저 실행 조율 필요',
  25  | )
  26  | async function initial(page: Page, fixture: EnterpriseEvidenceFixtureId, publicPointer = false) {
  27  |   await page.goto('/enterprise/synthetic-server/prepare-customer-review')
  28  |   await page.getByLabel('합성 구조 선택', { exact: true }).selectOption(fixture)
  29  |   const p = page.getByRole('region', { name: '서버 초기 고객 입력서 저장', exact: true })
  30  |   await expect(
  31  |     p.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }),
  32  |   ).toBeEnabled()
  33  |   if (publicPointer)
  34  |     await p
  35  |       .getByRole('checkbox', { name: '공개 고정 참조 · aws-h100-on-demand', exact: true })
  36  |       .check()
  37  |   await p.getByRole('button', { name: '새 서버 초기 입력서 저장 확인', exact: true }).click()
  38  |   await page.getByRole('button', { name: '서버 초기 입력서 생성', exact: true }).click()
  39  |   await expect(p.getByTestId('server-customer-review-initial')).toContainText('not_evaluated')
  40  |   const materials = page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true })
  41  |   await materials
  42  |     .getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true })
  43  |     .click()
  44  |   await expect(materials.getByLabel('자료 업무 ID', { exact: true })).not.toHaveValue('')
  45  |   return materials
  46  | }
  47  | async function save(page: Page, kind: 'material' | 'evaluation') {
  48  |   const p = page.getByRole('region', { name: '고정 자료 부분 교체·새 평가', exact: true })
  49  |   await p
  50  |     .getByRole('button', {
  51  |       name: kind === 'material' ? '자료 개정 저장 확인' : '현재 자료로 새 평가 확인',
  52  |       exact: true,
  53  |     })
  54  |     .click()
  55  |   await page
  56  |     .getByRole('button', {
  57  |       name: kind === 'material' ? '고정 자료 개정 저장' : '새 평가 서버 고정',
  58  |       exact: true,
  59  |     })
  60  |     .click()
  61  |   await expect(
  62  |     p.getByTestId(kind === 'material' ? 'customer-material-fixed' : 'customer-evaluation-fixed'),
  63  |   ).toContainText('not_approved')
  64  | }
  65  | async function ids(page: Page) {
  66  |   return page.evaluate(() => ({
  67  |     review: sessionStorage.getItem('enterprise-server-ref:customerReview')!,
  68  |     material: sessionStorage.getItem('enterprise-server-ref:customerMaterial')!,
  69  |     evaluation: sessionStorage.getItem('enterprise-server-ref:customerEvaluation')!,
  70  |   }))
  71  | }
  72  | async function read<T>(request: APIRequestContext, path: string): Promise<T> {
  73  |   const response = await request.get(`${root}/${path}`, { headers })
> 74  |   expect(response.status()).toBe(200)
      |                             ^ Error: expect(received).toBe(expected) // Object.is equality
  75  |   expect(response.headers()['cache-control']).toContain('no-store')
  76  |   return response.json()
  77  | }
  78  | test('J08 공개 고정 pointer·Economic1·customer CSV·정정 후 과거 manifest를 실제 Next 브라우저로 대조', async ({
  79  |   page,
  80  |   request,
  81  | }) => {
  82  |   await mkdir(output, { recursive: true })
  83  |   const p = await initial(page, 'OPS-MONTH', true)
  84  |   await expect(page.getByTestId('server-customer-review-initial')).toContainText(
  85  |     '내부값 0개 · 관측 0개 · 공개 pointer 1개',
  86  |   )
  87  |   await p.getByLabel('자료 변경 · quality', { exact: true }).selectOption('replace')
  88  |   await p.getByRole('checkbox', { name: 'quality · 합성 기간 비용 10 USD', exact: true }).check()
  89  |   await p
  90  |     .getByRole('checkbox', { name: 'quality · 합성 측정 자료 · 서버 필드 확인', exact: true })
  91  |     .check()
  92  |   await save(page, 'material')
  93  |   const firstIds = await ids(page),
  94  |     firstMaterial = await read<CustomerReviewMaterialRevision>(
  95  |       request,
  96  |       `customer-reviews/${firstIds.review}/material-revisions/${firstIds.material}?dataMode=customer`,
  97  |     )
  98  |   expect(firstMaterial.publicReferences).toEqual([
  99  |     { kind: 'gpu_price', revisionId: 'gpu-prices-2026-10', entryId: 'aws-h100-on-demand' },
  100 |   ])
  101 |   expect(firstMaterial.requirements[0]?.missingFields).toEqual([
  102 |     'qualityPopulation',
  103 |     'reviewMinutes',
  104 |   ])
  105 |   await p.getByLabel('새 평가 종류', { exact: true }).selectOption('economic')
  106 |   await save(page, 'evaluation')
  107 |   const firstEvaluationIds = await ids(page),
  108 |     firstLink = await read<CustomerReviewEvaluationLink>(
  109 |       request,
  110 |       `customer-reviews/${firstIds.review}/evaluations/${firstEvaluationIds.evaluation}?dataMode=customer`,
  111 |     ),
  112 |     firstNative = await read<ObservationViewDto>(
  113 |       request,
  114 |       `economic-evaluations/${firstLink.run.runId}?dataMode=customer`,
  115 |     )
  116 |   expect(firstNative.revision.recordKind).toBe('economic_evaluation')
  117 |   if (firstNative.revision.recordKind !== 'economic_evaluation')
  118 |     throw new Error('Economic native result required')
  119 |   const firstRevision = firstNative.revision
  120 |   expect(firstRevision.document).toMatchObject({
  121 |     cost: { status: 'unknown', knownPartial: '10' },
  122 |     value: { status: 'unknown' },
  123 |     roi: { status: 'unknown' },
  124 |     syntheticDependency: true,
  125 |   })
  126 |   await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 10 USD')
  127 |   const reportPanel = page.getByRole('region', { name: '서버 고정 검토 출력 · P01', exact: true })
  128 |   await expect(
  129 |     reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }),
  130 |   ).toBeEnabled()
  131 |   await reportPanel.getByLabel('파일 형식', { exact: true }).selectOption('csv')
  132 |   const created = page.waitForResponse(
  133 |     (r) => r.request().method() === 'POST' && r.url().endsWith('/review-exports'),
  134 |   )
  135 |   await reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  136 |   await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  137 |   const response = await created
  138 |   expect(response.status()).toBe(201)
  139 |   const receipt = (await response.json()) as EnterpriseReviewExportReceipt
  140 |   expect(receipt).toMatchObject({
  141 |     dataMode: 'customer',
  142 |     artifactFormat: 'csv',
  143 |     fixed: {
  144 |       runId: firstRevision.id,
  145 |       fingerprint: firstRevision.payloadHash,
  146 |       fingerprintBasis: 'revision_payload_hash',
  147 |     },
  148 |     syntheticDependency: true,
  149 |     returnPosition: { path: `/enterprise/${org}/reviews` },
  150 |   })
  151 |   const file = await request.get(
  152 |     `${root}/review-exports/${receipt.id}/download?dataMode=customer`,
  153 |     { headers },
  154 |   )
  155 |   expect(file.status()).toBe(200)
  156 |   const bytes = await file.body()
  157 |   expect(createHash('sha256').update(bytes).digest('hex')).toBe(receipt.contentHash)
  158 |   const href = await reportPanel
  159 |     .getByRole('link', { name: 'P01 고정 출력 페이지', exact: true })
  160 |     .getAttribute('href')
  161 |   expect(new URL(href!, 'http://localhost:3192').searchParams.get('dataMode')).toBe('customer')
  162 |   await page.goto(href!)
  163 |   await expect(
  164 |     page.getByRole('link', { name: '합성 검토 화면으로 돌아가기', exact: true }),
  165 |   ).toBeVisible()
  166 |   const back = await page
  167 |     .getByRole('link', { name: '합성 검토 화면으로 돌아가기', exact: true })
  168 |     .getAttribute('href')
  169 |   expect(new URL(back!, 'http://localhost:3192').searchParams.get('dataMode')).toBe('customer')
  170 |   await page.getByRole('link', { name: '합성 검토 화면으로 돌아가기', exact: true }).click()
  171 |   await expect(page.getByTestId('server-native-economic')).toContainText(firstRevision.id)
  172 |   await p.getByLabel('자료 변경 · quality', { exact: true }).selectOption('replace')
  173 |   await p
  174 |     .getByRole('checkbox', { name: 'quality · 합성 기간 비용 20 USD 정정', exact: true })
```