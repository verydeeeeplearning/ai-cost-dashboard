# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: repair.spec.ts >> 수리 계약: 해지불가 3개월 가정 잔여 지급·전환 누락 의무·과거 고정 보존
- Location: test\e2e\enterprise-ui-v6v7\repair.spec.ts:361:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: '고정 입력 투자 비교 결과', exact: true })
Expected substring: "6,100,000 KRW"
Received string:    "동일 고정 참조 지문 a61e05b41536f4207d449380de90396d8aa739d17945d6b99c84d161302c34d5 · 계산 미리보기 · 승인·지급 기록 없음조직00000000-0000-4000-8000-000000000201자료 모드demo합성 의존예현금유지 현금-3,000,000 KRW유지 지급3,000,000 KRW전환 현금상태미확인사유TRANSITION_SCOPE_UNCONFIRMEDmissingFieldschange확인 부분-3,100,000 KRW전환 지급상태미확인사유TRANSITION_SCOPE_UNCONFIRMEDmissingFieldschange확인 부분3,100,000 KRW전환 증분 지급상태미확인사유REMAINING_OBLIGATIONS_OMITTEDmissingFieldschange확인 부분100,000 KRW기간 비용상태미확인사유RECOGNITION_POLICY_UNCONFIRMEDmissingFieldsrecognitionPolicyRevisionId유지 잔여 의무확인 잔여 의무0 KRW가정 잔여 의무3,000,000 KRW향후 확인 잔여 의무0 KRW향후 가정 잔여 의무3,000,000 KRW전환 잔여 의무확인 잔여 의무0 KRW가정 잔여 의무3,100,000 KRW향후 확인 잔여 의무0 KRW향후 가정 잔여 의무3,100,000 KRW누락 잔여 의무c9b56d93-17fe-4290-a6b2-39d8fd3f9ba5:db927ab8-c85f-4ab3-b600-839aef5a571ec9b56d93-17fe-4290-a6b2-39d8fd3f9ba5:f7fbafa1-c7a6-48fa-bb7b-6decb3655edfc9b56d93-17fe-4290-a6b2-39d8fd3f9ba5:845c6701-dfd4-4ad5-8409-22f0a8388319"
Timeout: 30000ms

Call log:
  - Expect "toContainText" getByRole('region', { name: '고정 입력 투자 비교 결과', exact: true }) with timeout 30000ms
  - waiting for getByRole('region', { name: '고정 입력 투자 비교 결과', exact: true })
    61 × locator resolved to <section aria-label="고정 입력 투자 비교 결과">…</section>
       - unexpected value "동일 고정 참조 지문 a61e05b41536f4207d449380de90396d8aa739d17945d6b99c84d161302c34d5 · 계산 미리보기 · 승인·지급 기록 없음조직00000000-0000-4000-8000-000000000201자료 모드demo합성 의존예현금유지 현금-3,000,000 KRW유지 지급3,000,000 KRW전환 현금상태미확인사유TRANSITION_SCOPE_UNCONFIRMEDmissingFieldschange확인 부분-3,100,000 KRW전환 지급상태미확인사유TRANSITION_SCOPE_UNCONFIRMEDmissingFieldschange확인 부분3,100,000 KRW전환 증분 지급상태미확인사유REMAINING_OBLIGATIONS_OMITTEDmissingFieldschange확인 부분100,000 KRW기간 비용상태미확인사유RECOGNITION_POLICY_UNCONFIRMEDmissingFieldsrecognitionPolicyRevisionId유지 잔여 의무확인 잔여 의무0 KRW가정 잔여 의무3,000,000 KRW향후 확인 잔여 의무0 KRW향후 가정 잔여 의무3,000,000 KRW전환 잔여 의무확인 잔여 의무0 KRW가정 잔여 의무3,100,000 KRW향후 확인 잔여 의무0 KRW향후 가정 잔여 의무3,100,000 KRW누락 잔여 의무c9b56d93-17fe-4290-a6b2-39d8fd3f9ba5:db927ab8-c85f-4ab3-b600-839aef5a571ec9b56d93-17fe-4290-a6b2-39d8fd3f9ba5:f7fbafa1-c7a6-48fa-bb7b-6decb3655edfc9b56d93-17fe-4290-a6b2-39d8fd3f9ba5:845c6701-dfd4-4ad5-8409-22f0a8388319"

```

```yaml
- region "고정 입력 투자 비교 결과":
  - paragraph: 동일 고정 참조 지문 a61e05b41536f4207d449380de90396d8aa739d17945d6b99c84d161302c34d5 · 계산 미리보기 · 승인·지급 기록 없음
  - term: 조직
  - definition: 00000000-0000-4000-8000-000000000201
  - term: 자료 모드
  - definition: demo
  - term: 합성 의존
  - definition: 예
  - term: 현금
  - definition:
    - term: 유지 현금
    - definition: "-3,000,000 KRW"
    - term: 유지 지급
    - definition: 3,000,000 KRW
    - term: 전환 현금
    - definition:
      - term: 상태
      - definition: 미확인
      - term: 사유
      - definition: TRANSITION_SCOPE_UNCONFIRMED
      - term: missingFields
      - definition:
        - list:
          - listitem: change
      - term: 확인 부분
      - definition: "-3,100,000 KRW"
    - term: 전환 지급
    - definition:
      - term: 상태
      - definition: 미확인
      - term: 사유
      - definition: TRANSITION_SCOPE_UNCONFIRMED
      - term: missingFields
      - definition:
        - list:
          - listitem: change
      - term: 확인 부분
      - definition: 3,100,000 KRW
  - term: 전환 증분 지급
  - definition:
    - term: 상태
    - definition: 미확인
    - term: 사유
    - definition: REMAINING_OBLIGATIONS_OMITTED
    - term: missingFields
    - definition:
      - list:
        - listitem: change
    - term: 확인 부분
    - definition: 100,000 KRW
  - term: 기간 비용
  - definition:
    - term: 상태
    - definition: 미확인
    - term: 사유
    - definition: RECOGNITION_POLICY_UNCONFIRMED
    - term: missingFields
    - definition:
      - list:
        - listitem: recognitionPolicyRevisionId
  - term: 유지 잔여 의무
  - definition:
    - term: 확인 잔여 의무
    - definition: 0 KRW
    - term: 가정 잔여 의무
    - definition: 3,000,000 KRW
    - term: 향후 확인 잔여 의무
    - definition: 0 KRW
    - term: 향후 가정 잔여 의무
    - definition: 3,000,000 KRW
  - term: 전환 잔여 의무
  - definition:
    - term: 확인 잔여 의무
    - definition: 0 KRW
    - term: 가정 잔여 의무
    - definition: 3,100,000 KRW
    - term: 향후 확인 잔여 의무
    - definition: 0 KRW
    - term: 향후 가정 잔여 의무
    - definition: 3,100,000 KRW
  - term: 누락 잔여 의무
  - definition:
    - list:
      - listitem: c9b56d93-17fe-4290-a6b2-39d8fd3f9ba5:db927ab8-c85f-4ab3-b600-839aef5a571e
      - listitem: c9b56d93-17fe-4290-a6b2-39d8fd3f9ba5:f7fbafa1-c7a6-48fa-bb7b-6decb3655edf
      - listitem: c9b56d93-17fe-4290-a6b2-39d8fd3f9ba5:845c6701-dfd4-4ad5-8409-22f0a8388319
```

# Test source

```ts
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
  354 |   expect(
  355 |     stats.journal.filter(
  356 |       (entry: { path: string; status: number }) =>
  357 |         entry.path.endsWith('/dependency-inclusions') && entry.status === 201,
  358 |     ).length,
  359 |   ).toBeGreaterThan(0)
  360 | })
  361 | test('수리 계약: 해지불가 3개월 가정 잔여 지급·전환 누락 의무·과거 고정 보존', async ({
  362 |   page,
  363 |   request,
  364 | }) => {
  365 |   await ready(page, 'contracts')
  366 |   await page.getByLabel('계약 종료 시각').fill('2026-12-01T00:00:00Z')
  367 |   await page.getByLabel('해지 조건').selectOption('non_cancellable')
  368 |   for (const [index, at] of [
  369 |     '2026-09-01T00:00:00Z',
  370 |     '2026-10-01T00:00:00Z',
  371 |     '2026-11-01T00:00:00Z',
  372 |   ].entries()) {
  373 |     await click(page, '가정 지급 일정 추가')
  374 |     await page.getByLabel(`지급 시각 · ${index + 1}`, { exact: true }).fill(at)
  375 |     await page.getByLabel(`현금 유출 금액 (음수) · ${index + 1}`, { exact: true }).fill('-1000000')
  376 |   }
  377 |   await click(page, '서버 계약 개정 저장')
  378 |   await expect(page.getByTestId('investment-revision')).toBeVisible()
  379 |   const oldRevision = await page.getByLabel('유지 계약 고정 개정').inputValue(),
  380 |     id = new URL(page.url()).searchParams.get('contract')!
  381 |   await click(page, '계약 유지·전환 잔여 의무 미리보기')
  382 |   await expect(
  383 |     page.getByRole('region', { name: '고정 입력 투자 비교 결과', exact: true }),
  384 |   ).toContainText('3,000,000 KRW')
  385 |   await evidence(page, 'repair-contract-three-months', {
  386 |     confidence: 'hypothesis',
  387 |     obligation: '3000000',
  388 |     customerLegalContract: 'unrun',
  389 |   })
  390 |   for (let i = 3; i > 0; i--) await click(page, `가정 지급 일정 삭제 · ${i}`)
  391 |   await click(page, '서버 계약 개정 저장')
  392 |   await click(page, '현재 고정 개정을 전환 조건으로 사용')
  393 |   await click(page, '계약 유지·전환 잔여 의무 미리보기')
  394 |   const old = await request.get(
  395 |     `${base}/commercial-contracts/${id}?dataMode=demo&revisionId=${oldRevision}`,
  396 |     { headers },
  397 |   )
  398 |   expect(old.status()).toBe(200)
  399 |   expect((await old.json()).revision.paymentEvents.length).toBe(3)
  400 |   await expect(
  401 |     page.getByRole('region', { name: '고정 입력 투자 비교 결과', exact: true }),
  402 |   ).toContainText('3,000,000 KRW')
  403 |   await evidence(page, 'repair-contract-preserved-missing-obligations', { oldRevision })
  404 |   for (const [index, at] of [
  405 |     '2026-09-01T00:00:00Z',
  406 |     '2026-10-01T00:00:00Z',
  407 |     '2026-11-01T00:00:00Z',
  408 |   ].entries()) {
  409 |     await click(page, '가정 지급 일정 추가')
  410 |     await page.getByLabel(`지급 시각 · ${index + 1}`, { exact: true }).fill(at)
  411 |     await page.getByLabel(`현금 유출 금액 (음수) · ${index + 1}`, { exact: true }).fill('-700000')
  412 |   }
  413 |   await click(page, '가정 지급 일정 추가')
  414 |   await page.getByLabel('지급 시각 · 4', { exact: true }).fill('2026-09-01T00:00:00Z')
  415 |   await page.getByLabel('현금 유출 금액 (음수) · 4', { exact: true }).fill('-1000000')
  416 |   const previousRevision = await page.getByTestId('investment-revision').innerText()
  417 |   await click(page, '서버 계약 개정 저장')
  418 |   await expect(page.getByTestId('investment-revision')).not.toHaveText(previousRevision)
  419 |   await click(page, '현재 고정 개정을 전환 조건으로 사용')
  420 |   await click(page, '계약 유지·전환 잔여 의무 미리보기')
  421 |   await expect(
  422 |     page.getByRole('region', { name: '고정 입력 투자 비교 결과', exact: true }),
> 423 |   ).toContainText('6,100,000 KRW')
      |     ^ Error: expect(locator).toContainText(expected) failed
  424 |   await evidence(page, 'repair-contract-original-cash-oracle', {
  425 |     keep: '3000000',
  426 |     newPayments: '2100000',
  427 |     switchCost: '1000000',
  428 |     switch: '6100000',
  429 |     confidence: 'hypothesis',
  430 |   })
  431 | })
  432 | 
```