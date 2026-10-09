# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: customer-materials-full-followup.spec.ts >> J08 공개 고정 pointer·Economic1·customer CSV·정정 후 과거 manifest를 실제 Next 브라우저로 대조
- Location: test\e2e\enterprise-ui-v6v7\customer-materials-full-followup.spec.ts:78:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 201
Received: 422
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - main [ref=e2]:
    - heading "합성 사례에서 빈 검토 입력서 준비" [level=1] [ref=e3]
    - generic [ref=e7]:
      - strong [ref=e8]: 입력서 준비 · 고객 연결 보류
      - paragraph [ref=e9]: 기존 application prepare 계약으로 새 식별자와 미입수 목록을 준비합니다. 아래 기록은 이 브라우저의 합성 준비서이며 서버 고객 공간·실적·승인·지급이 아닙니다. 서버 초기 입력서는 별도 확인 버튼으로 저장합니다. 고정 typed 합성 자료의 교체·평가는 아래에서 확인하며 실제 고객 연결은 보류합니다.
    - link "서버 업무 요약으로 돌아가기" [ref=e10] [cursor=pointer]:
      - /url: /enterprise/synthetic-server/screens/overview
    - region "복제할 구조의 입력서" [ref=e11]:
      - heading "복제할 구조의 입력서" [level=2] [ref=e12]
      - generic [ref=e13]:
        - text: 합성 구조 선택
        - combobox "합성 구조 선택" [ref=e14]:
          - option "PF-Q4"
          - option "B-CASH"
          - option "OPS-MONTH" [selected]
          - option "P-PRODUCT"
      - button "새 빈 검토 입력서 준비 확인" [ref=e15] [cursor=pointer]
      - button "브라우저 준비서 다시 조회" [ref=e16] [cursor=pointer]
      - paragraph [ref=e17]: 브라우저 초안은 서버 초기 입력서와 별도 기록 · CUSTOMER-01~05 보류
    - region "서버 초기 고객 입력서 저장" [ref=e18]:
      - heading "서버 초기 고객 입력서 저장" [level=2] [ref=e19]
      - generic [ref=e23]:
        - strong [ref=e24]: 초기 입력서 · 고객 연결 보류
        - paragraph [ref=e25]: 합성 구조의 필요한 자료와 역할만 새 서버 공간에 저장합니다. 내부 금액·관측·승인·mock 초안을 복사하지 않습니다. 실제 고객 연결은 보류하며, 고정 typed 자료 교체·새 평가는 아래에서 별도로 확인합니다. 서버 writer가 비활성이면 저장을 거부합니다.
      - paragraph [ref=e26]: 선택 구조 OPS-MONTH · customer
      - group "공개 고정 참고자료" [ref=e27]:
        - paragraph [ref=e29]: 확인한 공개 자료의 포인터만 선택합니다. 가격·성능·환율을 고객 내부 값으로 복사하지 않으며 원문 권리를 승인하지 않습니다.
        - generic [ref=e30]:
          - checkbox "공개 고정 참조 · aws-h100-on-demand" [checked] [ref=e31]
          - text: gpu_price · aws-h100-on-demand · 기준일 2026-09-29 · 권리 unconfirmed · manual_reference_only
          - link "공개 고정 참조 출처" [ref=e32] [cursor=pointer]:
            - /url: https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel/US%20East%20(N.%20Virginia)/Linux/index.json
        - generic [ref=e33]:
          - text: 공개 고정 참조 목록
          - textbox "공개 고정 참조 목록" [ref=e34]: "[ { \"kind\": \"gpu_price\", \"revisionId\": \"gpu-prices-2026-10\", \"entryId\": \"aws-h100-on-demand\" } ]"
        - paragraph [ref=e35]: 선택 포인터 1개 · 금액 복제 없음
      - button "새 서버 초기 입력서 저장 확인" [ref=e36] [cursor=pointer]
      - button "현재 권한으로 서버 입력서 다시 조회" [ref=e37] [cursor=pointer]
      - generic [ref=e38]:
        - paragraph [ref=e39]: 서버 입력서 b34e3900-45ef-4000-a44a-b662b9823651 · 개정 a1451820-f92d-4785-a9b3-c695eeb3f2fa · hash 2347f01d55882c52c5ea3fd17d92e78eccc3a27a032461e4381b18506c5ec331
        - paragraph [ref=e40]: customer · connection_deferred · not_evaluated · 고객 연결 CUSTOMER-01~03
        - paragraph [ref=e41]: 내부값 0개 · 관측 0개 · 공개 pointer 1개 · 합성 의존 false
        - paragraph [ref=e42]: 감사 전용 원본 DEMO-OPS-MONTH-r1 · audit_only · 금액·성과 미산정
        - list "저장된 공개 고정 참조" [ref=e43]:
          - listitem [ref=e44]: "{\"kind\":\"gpu_price\",\"entryId\":\"aws-h100-on-demand\",\"revisionId\":\"gpu-prices-2026-10\"} · manual_reference_only"
        - list [ref=e45]:
          - listitem [ref=e46]: 같은 모집단에서 품질과 사람 공수를 확인했나요? · 업무 책임자 · missing · 고객 자료는 미입수이며 실제 연결은 보류 중입니다. · 필요 필드 qualityPopulation / acceptedOutcomes / reviewMinutes
    - region "고정 자료 부분 교체·새 평가" [ref=e47]:
      - heading "고정 자료 부분 교체·새 평가" [level=2] [ref=e48]
      - generic [ref=e52]:
        - strong [ref=e53]: 합성 typed 자료 · 고객 연결 보류
        - paragraph [ref=e54]: 초기 원본은 audit_only입니다. 고정 자료 참조만 제출하고 금액·승인·브라우저 mock 값을 복사하지 않습니다. 제출하지 않은 요구는 유지하며 자료 제거는 명시적으로 선택합니다. 미입수·합성 의존·not_approved를 보존합니다.
      - button "초기 입력서·고정 자료 다시 조회" [ref=e55] [cursor=pointer]
      - paragraph [ref=e56]: 입력서 b34e3900-45ef-4000-a44a-b662b9823651 · 고객 연결 CUSTOMER-01~05 보류 · 현재 자료 generation 1
      - group "같은 업무·기간" [ref=e57]:
        - generic [ref=e59]:
          - text: 자료 업무 ID
          - textbox "자료 업무 ID" [ref=e60]: ccbe46f1-15f1-4527-847c-686ca6cac0f0
        - generic [ref=e61]:
          - text: 자료 기간 start
          - textbox "자료 기간 start" [ref=e62]: 2026-10-01T00:00:00.000Z
        - generic [ref=e63]:
          - text: 자료 기간 end
          - textbox "자료 기간 end" [ref=e64]: 2026-10-09T02:07:27.251Z
        - generic [ref=e65]:
          - text: 자료 기간 timeZone
          - textbox "자료 기간 timeZone" [ref=e66]: UTC
      - group "같은 모집단에서 품질과 사람 공수를 확인했나요? · 업무 책임자" [ref=e67]:
        - paragraph [ref=e69]: 필요 필드 qualityPopulation / acceptedOutcomes / reviewMinutes · quality
        - generic [ref=e70]:
          - text: 자료 변경 · quality
          - combobox "자료 변경 · quality" [ref=e71]:
            - option "미제출 · 기존 유지" [selected]
            - option "고정 자료 교체"
            - option "이 요구의 자료 제거"
      - button "자료 개정 저장 확인" [disabled] [ref=e72]
      - generic [ref=e73]:
        - text: 새 평가 종류
        - combobox "새 평가 종류" [ref=e74]:
          - option "TC Result3"
          - option "Economic1" [selected]
      - button "현재 자료로 새 평가 확인" [ref=e75] [cursor=pointer]
      - button "처음 고정 자료·평가 조회" [ref=e76] [cursor=pointer]
      - generic [ref=e77]:
        - paragraph [ref=e78]: 자료 61a3f370-3ea0-4f00-8a7c-1a6bcc1995dc · generation 1 · hash 0681c069478c75d5f39c1ed0f93728d2322991302af9dd5d4bed8da2420ef6b1
        - paragraph [ref=e79]: customer · 완전성 partial · 합성 의존 true · not_approved
        - paragraph [ref=e80]: 미입수 quality.qualityPopulation / quality.reviewMinutes · 남은 합성 의존 quality.qualityPopulation / quality.reviewMinutes / quality.acceptedOutcomes
        - paragraph [ref=e81]: 미제출 요구 없음 · 원본 audit_only
        - paragraph [ref=e82]: quality · partial · 제공 acceptedOutcomes · 미입수 qualityPopulation / reviewMinutes
      - generic [ref=e83]:
        - paragraph [ref=e84]: 평가 link 27caa3d7-a959-468f-a677-273a4cf18624 · 새 run b4e0c84d-1188-4911-af30-197d5b5b24b3 · economic · ai-cost-dashboard/economic-evaluation/1
        - paragraph [ref=e85]: synthetic_dependent · not_approved · 상태 partial · 합성 의존 true
        - paragraph [ref=e86]: 입력 hash bda39c5e1736e0c834fb4e054bc4456942cbf997abc7a07de1f860312b9326e4 · 결과 hash ec0ea42fc91fb1ce8afa323d6484a4f8610addcd4a9f859a2ccf17103e93e2ed · material manifest 0681c069478c75d5f39c1ed0f93728d2322991302af9dd5d4bed8da2420ef6b1
        - paragraph [ref=e87]: 미입수 quality.qualityPopulation / quality.reviewMinutes · 다음 입력 quality.qualityPopulation / quality.reviewMinutes
      - region "서버 고정 경제성 결과" [ref=e88]:
        - heading "서버 고정 경제성 결과" [level=2] [ref=e89]
        - generic [ref=e93]:
          - strong [ref=e94]: 고정 입력과 계산 상태
          - paragraph [ref=e95]: 자료 모드 customer · 합성 의존 true. 비용·성과·가치·ROI는 각각의 서버 상태로 표시합니다. 이 조회는 승인·지급을 실행하지 않습니다.
        - generic [ref=e96]:
          - paragraph [ref=e97]: run b4e0c84d-1188-4911-af30-197d5b5b24b3 · 업무 ccbe46f1-15f1-4527-847c-686ca6cac0f0 · 기간 2026-10-01T00:00:00.000Z~2026-10-09T02:07:27.251Z · UTC
          - paragraph [ref=e98]: 비용 unknown · LEDGER_INPUTS_MISSING · 알려진 부분 10 USD · 미입수 category.ai_seats / category.compute / category.facility_energy / category.data_search / category.platform / category.personnel / category.security_controls / category.model_development / category.change_management / category.maintenance_support
          - paragraph [ref=e99]: 성과 calculated · 1
          - paragraph [ref=e100]: 가치 unknown · COST_INCOMPLETE · 근거 미확인
          - paragraph [ref=e101]: ROI unknown · VALUE_UNKNOWN · 근거 미확인
          - paragraph [ref=e102]: 입력 hash bda39c5e1736e0c834fb4e054bc4456942cbf997abc7a07de1f860312b9326e4 · 결과 hash ec0ea42fc91fb1ce8afa323d6484a4f8610addcd4a9f859a2ccf17103e93e2ed · 고정 개정 지문 4a98f29202a75deebdf2a0095bc76a7d935593843a85747e813919e36a8bc1fd
          - paragraph [ref=e103]: 원장 aef451db-3abb-4c26-97e7-d623bf29a578 · 60ae17dab4fff9b0c61c0df480a1ed5fe0f0ba89c38653f4f0438734bb5fc1c5 · 경계 7a0586f4-1eb0-4a7f-9a49-0d831106bf20 · 1b0dca7c96a1846ae1718ec4bcfa237c13fb659d9b4ff5b1c88f3693699545c1
          - paragraph [ref=e104]: 성과 자료 9e640b2a-5b03-4df7-9a91-5b4e6d6df761 · f36e77843797c763ef3e21cd606a9ada86a3e7b93c02d0014f45350c841c99ff · 정의 2db775d2-c633-40fc-9a73-ad03340962af · 89ad676f01dbb7b771bb06d537a13888b3171e2afed4137fa1aa6b996096e6d9
          - paragraph [ref=e105]: 가치 개정 없음 · 투자 가정 미입력 · 제한 COST_INCOMPLETE / ROI_INVESTMENT_ASSUMPTION
      - region "서버 고정 검토 출력 · P01" [ref=e106]:
        - heading "서버 고정 검토 출력 · P01" [level=2] [ref=e107]
        - generic [ref=e108]:
          - generic [ref=e112]:
            - strong [ref=e113]: 합성 자료 · 서버 저장 출력
            - paragraph [ref=e114]: 고정 실행과 현재 허용된 범위로 PDF/CSV를 저장합니다. 실제 고객 자료·승인·지급·외부 공유는 별도입니다.
          - alert [ref=e115]: VALIDATION_FAILED · HTTP 422 · 요청 090cac63-a8aa-49c8-855a-c3f39714aedf · 입력 보존
          - generic [ref=e116]:
            - generic [ref=e117]:
              - text: 출력 범위
              - combobox "출력 범위" [ref=e118]:
                - option "전체 고정 문서" [selected]
                - option "제한 메타정보"
            - generic [ref=e119]:
              - text: 파일 형식
              - combobox "파일 형식" [ref=e120]:
                - option "PDF"
                - option "CSV" [selected]
            - button "고정 출력 저장" [ref=e121] [cursor=pointer]
            - button "현재 권한으로 출력 다시 조회" [ref=e122] [cursor=pointer]
            - button "저장 원본 다운로드" [disabled] [ref=e123]
            - button "같은 요청 다시 시도" [ref=e124] [cursor=pointer]
          - link "P01 고정 출력 페이지" [ref=e125] [cursor=pointer]:
            - /url: /enterprise/synthetic-server/review-output?organizationId=00000000-0000-4000-8000-000000000201&dataMode=customer&kind=economic&runId=b4e0c84d-1188-4911-af30-197d5b5b24b3&fingerprint=4a98f29202a75deebdf2a0095bc76a7d935593843a85747e813919e36a8bc1fd&returnPath=%2Fenterprise%2Fsynthetic-server%2Fprepare-customer-review&returnPeriod=%7B%22start%22%3A%222026-10-01T00%3A00%3A00.000Z%22%2C%22end%22%3A%222026-10-09T02%3A07%3A27.251Z%22%2C%22timeZone%22%3A%22UTC%22%7D
  - button "Open Next.js Dev Tools" [ref=e131] [cursor=pointer]
  - alert [ref=e135]
```

# Test source

```ts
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
  74  |   expect(response.status()).toBe(200)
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
> 138 |   expect(response.status()).toBe(201)
      |                             ^ Error: expect(received).toBe(expected) // Object.is equality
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
  149 |   })
  150 |   const file = await request.get(
  151 |     `${root}/review-exports/${receipt.id}/download?dataMode=customer`,
  152 |     { headers },
  153 |   )
  154 |   expect(file.status()).toBe(200)
  155 |   const bytes = await file.body()
  156 |   expect(createHash('sha256').update(bytes).digest('hex')).toBe(receipt.contentHash)
  157 |   const href = await reportPanel
  158 |     .getByRole('link', { name: 'P01 고정 출력 페이지', exact: true })
  159 |     .getAttribute('href')
  160 |   expect(new URL(href!, 'http://localhost:3192').searchParams.get('dataMode')).toBe('customer')
  161 |   await page.goto(href!)
  162 |   await expect(
  163 |     page.getByRole('link', { name: '저장 당시 검토 위치로 돌아가기', exact: true }),
  164 |   ).toBeVisible()
  165 |   const back = await page
  166 |     .getByRole('link', { name: '저장 당시 검토 위치로 돌아가기', exact: true })
  167 |     .getAttribute('href')
  168 |   expect(new URL(back!, 'http://localhost:3192').searchParams.get('dataMode')).toBe('customer')
  169 |   await page.getByRole('link', { name: '저장 당시 검토 위치로 돌아가기', exact: true }).click()
  170 |   await expect(page.getByTestId('server-native-economic')).toContainText(firstRevision.id)
  171 |   await p.getByLabel('자료 변경 · quality', { exact: true }).selectOption('replace')
  172 |   await p
  173 |     .getByRole('checkbox', { name: 'quality · 합성 기간 비용 20 USD 정정', exact: true })
  174 |     .check()
  175 |   await p
  176 |     .getByRole('checkbox', { name: 'quality · 합성 측정 자료 · 서버 필드 확인', exact: true })
  177 |     .check()
  178 |   await save(page, 'material')
  179 |   await p.getByLabel('새 평가 종류', { exact: true }).selectOption('economic')
  180 |   await save(page, 'evaluation')
  181 |   await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 20 USD')
  182 |   const nextIds = await ids(page),
  183 |     nextLink = await read<CustomerReviewEvaluationLink>(
  184 |       request,
  185 |       `customer-reviews/${nextIds.review}/evaluations/${nextIds.evaluation}?dataMode=customer`,
  186 |     )
  187 |   expect(nextLink.run.runId).not.toBe(firstLink.run.runId)
  188 |   expect(nextLink.run.inputHash).not.toBe(firstLink.run.inputHash)
  189 |   expect(
  190 |     await read<CustomerReviewMaterialRevision>(
  191 |       request,
  192 |       `customer-reviews/${firstIds.review}/material-revisions/${firstIds.material}?dataMode=customer`,
  193 |     ),
  194 |   ).toEqual(firstMaterial)
  195 |   expect(
  196 |     await read<ObservationViewDto>(
  197 |       request,
  198 |       `economic-evaluations/${firstRevision.id}?dataMode=customer`,
  199 |     ),
  200 |   ).toEqual(firstNative)
  201 |   const report = await read<EnterpriseReviewReport>(
  202 |     request,
  203 |     `reviews/economic/${firstRevision.id}?dataMode=customer&projection=full&expectedFingerprint=${firstRevision.payloadHash}`,
  204 |   )
  205 |   expect(report.document).toEqual(firstRevision.document)
  206 |   await page.setViewportSize({ width: 390, height: 844 })
  207 |   await page.reload()
  208 |   await expect(page.getByTestId('server-native-economic')).toContainText(nextLink.run.runId)
  209 |   await page.screenshot({ path: resolve(output, 'public-economic-mobile.png'), fullPage: true })
  210 |   await writeFile(
  211 |     resolve(output, 'public-economic.json'),
  212 |     JSON.stringify(
  213 |       {
  214 |         fixture: 'synthetic_customer_mode',
  215 |         publicPointer: 'actual_fixed_bundle',
  216 |         firstMaterial,
  217 |         firstLink,
  218 |         firstNative,
  219 |         receipt,
  220 |         nextLink,
  221 |         report,
  222 |         csvHash: receipt.contentHash,
  223 |       },
  224 |       null,
  225 |       2,
  226 |     ),
  227 |   )
  228 | })
  229 | test('J08 native 견적·가정 매출 선택은 미입수·합성·not_approved 상태를 보존한다', async ({
  230 |   page,
  231 |   request,
  232 | }) => {
  233 |   await mkdir(output, { recursive: true })
  234 |   const evidence = []
  235 |   for (const [fixture, key, candidate] of [
  236 |     ['B-CASH', 'contract', '합성 견적 · 체결·지급 미확인'],
  237 |     ['P-PRODUCT', 'revenue', '합성 가정 매출 · 인식 7 USD·환불 2 USD'],
  238 |   ] as const) {
```