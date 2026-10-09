# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: customer-materials-full-followup.spec.ts >> J08 native 견적·가정 매출 선택은 미입수·합성·not_approved 상태를 보존한다
- Location: test\e2e\enterprise-ui-v6v7\customer-materials-full-followup.spec.ts:229:5

# Error details

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
    "approvalState": "not_approved",
-   "completeness": "partial",
+   "completeness": "unknown",
    "syntheticDependency": true,
  }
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
          - option "B-CASH" [selected]
          - option "OPS-MONTH"
          - option "P-PRODUCT"
      - button "새 빈 검토 입력서 준비 확인" [ref=e15] [cursor=pointer]
      - button "브라우저 준비서 다시 조회" [ref=e16] [cursor=pointer]
      - paragraph [ref=e17]: 브라우저 초안은 서버 초기 입력서와 별도 기록 · CUSTOMER-01~05 보류
    - region "서버 초기 고객 입력서 저장" [ref=e18]:
      - heading "서버 초기 고객 입력서 저장" [level=2] [ref=e19]
      - generic [ref=e23]:
        - strong [ref=e24]: 초기 입력서 · 고객 연결 보류
        - paragraph [ref=e25]: 합성 구조의 필요한 자료와 역할만 새 서버 공간에 저장합니다. 내부 금액·관측·승인·mock 초안을 복사하지 않습니다. 실제 고객 연결은 보류하며, 고정 typed 자료 교체·새 평가는 아래에서 별도로 확인합니다. 서버 writer가 비활성이면 저장을 거부합니다.
      - paragraph [ref=e26]: 선택 구조 B-CASH · customer
      - group "공개 고정 참고자료" [ref=e27]:
        - paragraph [ref=e29]: 확인한 공개 자료의 포인터만 선택합니다. 가격·성능·환율을 고객 내부 값으로 복사하지 않으며 원문 권리를 승인하지 않습니다.
        - generic [ref=e30]:
          - checkbox "공개 고정 참조 · aws-h100-on-demand" [ref=e31]
          - text: gpu_price · aws-h100-on-demand · 기준일 2026-09-29 · 권리 unconfirmed · manual_reference_only
          - link "공개 고정 참조 출처" [ref=e32] [cursor=pointer]:
            - /url: https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel/US%20East%20(N.%20Virginia)/Linux/index.json
        - generic [ref=e33]:
          - text: 공개 고정 참조 목록
          - textbox "공개 고정 참조 목록" [ref=e34]: "[]"
        - paragraph [ref=e35]: 선택 포인터 0개 · 금액 복제 없음
      - button "새 서버 초기 입력서 저장 확인" [ref=e36] [cursor=pointer]
      - button "현재 권한으로 서버 입력서 다시 조회" [ref=e37] [cursor=pointer]
      - generic [ref=e38]:
        - paragraph [ref=e39]: 서버 입력서 45869977-2970-437a-80d9-13425344a2c0 · 개정 767846db-3890-4945-8858-3119179f4bef · hash 62d186a8aabf5525588b1c9c19266c6ca363e14ec6fc30cb6dbf018951962788
        - paragraph [ref=e40]: customer · connection_deferred · not_evaluated · 고객 연결 CUSTOMER-01~03
        - paragraph [ref=e41]: 내부값 0개 · 관측 0개 · 공개 pointer 0개 · 합성 의존 false
        - paragraph [ref=e42]: 감사 전용 원본 DEMO-B-CASH-r1 · audit_only · 금액·성과 미산정
        - list [ref=e43]:
          - listitem [ref=e44]: 실제 현금·기간 원가·남은 계약 의무는 어떻게 다른가요? · 계약 책임자 · missing · 고객 자료는 미입수이며 실제 연결은 보류 중입니다. · 필요 필드 paymentEvents / servicePeriod / terminationTerms
    - region "고정 자료 부분 교체·새 평가" [ref=e45]:
      - heading "고정 자료 부분 교체·새 평가" [level=2] [ref=e46]
      - generic [ref=e50]:
        - strong [ref=e51]: 합성 typed 자료 · 고객 연결 보류
        - paragraph [ref=e52]: 초기 원본은 audit_only입니다. 고정 자료 참조만 제출하고 금액·승인·브라우저 mock 값을 복사하지 않습니다. 제출하지 않은 요구는 유지하며 자료 제거는 명시적으로 선택합니다. 미입수·합성 의존·not_approved를 보존합니다.
      - button "초기 입력서·고정 자료 다시 조회" [ref=e53] [cursor=pointer]
      - paragraph [ref=e54]: 입력서 45869977-2970-437a-80d9-13425344a2c0 · 고객 연결 CUSTOMER-01~05 보류 · 현재 자료 generation 1
      - group "같은 업무·기간" [ref=e55]:
        - generic [ref=e57]:
          - text: 자료 업무 ID
          - textbox "자료 업무 ID" [ref=e58]: ccbe46f1-15f1-4527-847c-686ca6cac0f0
        - generic [ref=e59]:
          - text: 자료 기간 start
          - textbox "자료 기간 start" [ref=e60]: 2026-10-01T00:00:00.000Z
        - generic [ref=e61]:
          - text: 자료 기간 end
          - textbox "자료 기간 end" [ref=e62]: 2026-10-09T02:07:27.251Z
        - generic [ref=e63]:
          - text: 자료 기간 timeZone
          - textbox "자료 기간 timeZone" [ref=e64]: UTC
      - group "실제 현금·기간 원가·남은 계약 의무는 어떻게 다른가요? · 계약 책임자" [ref=e65]:
        - paragraph [ref=e67]: 필요 필드 paymentEvents / servicePeriod / terminationTerms · contract
        - generic [ref=e68]:
          - text: 자료 변경 · contract
          - combobox "자료 변경 · contract" [ref=e69]:
            - option "미제출 · 기존 유지" [selected]
            - option "고정 자료 교체"
            - option "이 요구의 자료 제거"
      - button "자료 개정 저장 확인" [disabled] [ref=e70]
      - generic [ref=e71]:
        - text: 새 평가 종류
        - combobox "새 평가 종류" [ref=e72]:
          - option "TC Result3" [selected]
          - option "Economic1"
      - button "현재 자료로 새 평가 확인" [ref=e73] [cursor=pointer]
      - button "처음 고정 자료·평가 조회" [ref=e74] [cursor=pointer]
      - generic [ref=e75]:
        - paragraph [ref=e76]: 자료 753f2021-1a1c-4bad-af92-d0edc61f5819 · generation 1 · hash 0944a126abd6419e748513a505a73f6435b5cc8d68d492a5e66ed44cb5d7917d
        - paragraph [ref=e77]: customer · 완전성 unknown · 합성 의존 true · not_approved
        - paragraph [ref=e78]: 미입수 contract.paymentEvents / contract.servicePeriod / contract.terminationTerms · 남은 합성 의존 contract.paymentEvents / contract.servicePeriod / contract.terminationTerms
        - paragraph [ref=e79]: 미제출 요구 없음 · 원본 audit_only
        - paragraph [ref=e80]: contract · missing · 제공 없음 · 미입수 paymentEvents / servicePeriod / terminationTerms
  - button "Open Next.js Dev Tools" [ref=e86] [cursor=pointer]
  - alert [ref=e90]
```

# Test source

```ts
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
  239 |     const p = await initial(page, fixture)
  240 |     await p.getByLabel(`자료 변경 · ${key}`, { exact: true }).selectOption('replace')
  241 |     await p.getByRole('checkbox', { name: `${key} · ${candidate}`, exact: true }).check()
  242 |     await save(page, 'material')
  243 |     const saved = await ids(page),
  244 |       material = await read<CustomerReviewMaterialRevision>(
  245 |         request,
  246 |         `customer-reviews/${saved.review}/material-revisions/${saved.material}?dataMode=customer`,
  247 |       ),
  248 |       need = material.requirements.find((n) => n.key === key)!
> 249 |     expect(material).toMatchObject({
      |                      ^ Error: expect(received).toMatchObject(expected)
  250 |       completeness: 'partial',
  251 |       syntheticDependency: true,
  252 |       approvalState: 'not_approved',
  253 |     })
  254 |     if (key === 'contract') {
  255 |       expect(need.providedFields).toEqual([])
  256 |       expect(need.missingFields).toEqual(['paymentEvents', 'servicePeriod', 'terminationTerms'])
  257 |     } else {
  258 |       expect(need.providedFields).toContain('recognizedRevenue')
  259 |       expect(need.providedFields).toContain('refunds')
  260 |       expect(need.missingFields).toEqual(['supportHours'])
  261 |     }
  262 |     evidence.push({ fixture, key, material })
  263 |     await page.reload()
  264 |     await expect(page.getByTestId('customer-material-fixed')).toContainText(material.id)
  265 |   }
  266 |   await writeFile(resolve(output, 'quote-revenue.json'), JSON.stringify(evidence, null, 2))
  267 | })
  268 | 
```