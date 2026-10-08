# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: customer-materials.spec.ts >> J08 품질 일부 제출과 명시 제거는 미입수·합성 의존·과거 평가를 보존한다
- Location: test\e2e\enterprise-ui-v6v7\customer-materials.spec.ts:441:5

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 0

  Array [
-   "qualityPopulation",
    "acceptedOutcomes",
  ]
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
      - button "새 서버 초기 입력서 저장 확인" [ref=e27] [cursor=pointer]
      - button "현재 권한으로 서버 입력서 다시 조회" [ref=e28] [cursor=pointer]
      - generic [ref=e29]:
        - paragraph [ref=e30]: 서버 입력서 987fdf26-6c8f-4baa-8ff1-6bd8365befbf · 개정 145a5ef1-25ca-498c-98f6-0aa7e0561f27 · hash 06ad2197b5aa41ebaeaec83f4682747af91436977d73f600aeca5a165bfdb4bc
        - paragraph [ref=e31]: customer · connection_deferred · not_evaluated · 고객 연결 CUSTOMER-01~03
        - paragraph [ref=e32]: 내부값 0개 · 관측 0개 · 공개 pointer 0개 · 합성 의존 false
        - paragraph [ref=e33]: 감사 전용 원본 DEMO-OPS-MONTH-r1 · audit_only · 금액·성과 미산정
        - list [ref=e34]:
          - listitem [ref=e35]: 같은 모집단에서 품질과 사람 공수를 확인했나요? · 업무 책임자 · missing · 고객 자료는 미입수이며 실제 연결은 보류 중입니다. · 필요 필드 qualityPopulation / acceptedOutcomes / reviewMinutes
    - region "고정 자료 부분 교체·새 평가" [ref=e36]:
      - heading "고정 자료 부분 교체·새 평가" [level=2] [ref=e37]
      - generic [ref=e41]:
        - strong [ref=e42]: 합성 typed 자료 · 고객 연결 보류
        - paragraph [ref=e43]: 초기 원본은 audit_only입니다. 고정 자료 참조만 제출하고 금액·승인·브라우저 mock 값을 복사하지 않습니다. 제출하지 않은 요구는 유지하며 자료 제거는 명시적으로 선택합니다. 미입수·합성 의존·not_approved를 보존합니다.
      - button "초기 입력서·고정 자료 다시 조회" [ref=e44] [cursor=pointer]
      - paragraph [ref=e45]: 입력서 987fdf26-6c8f-4baa-8ff1-6bd8365befbf · 고객 연결 CUSTOMER-01~05 보류 · 현재 자료 generation 1
      - group "같은 업무·기간" [ref=e46]:
        - generic [ref=e48]:
          - text: 자료 업무 ID
          - textbox "자료 업무 ID" [ref=e49]: 27cb791a-9c18-4f32-ba66-1a044cf262e2
        - generic [ref=e50]:
          - text: 자료 기간 start
          - textbox "자료 기간 start" [ref=e51]: 2026-10-01T00:00:00.000Z
        - generic [ref=e52]:
          - text: 자료 기간 end
          - textbox "자료 기간 end" [ref=e53]: 2026-10-08T22:12:23.497Z
        - generic [ref=e54]:
          - text: 자료 기간 timeZone
          - textbox "자료 기간 timeZone" [ref=e55]: UTC
      - group "같은 모집단에서 품질과 사람 공수를 확인했나요? · 업무 책임자" [ref=e56]:
        - paragraph [ref=e58]: 필요 필드 qualityPopulation / acceptedOutcomes / reviewMinutes · quality
        - generic [ref=e59]:
          - text: 자료 변경 · quality
          - combobox "자료 변경 · quality" [ref=e60]:
            - option "미제출 · 기존 유지" [selected]
            - option "고정 자료 교체"
            - option "이 요구의 자료 제거"
      - button "자료 개정 저장 확인" [disabled] [ref=e61]
      - generic [ref=e62]:
        - text: 새 평가 종류
        - combobox "새 평가 종류" [ref=e63]:
          - option "TC Result3" [selected]
          - option "Economic1"
      - button "현재 자료로 새 평가 확인" [ref=e64] [cursor=pointer]
      - button "처음 고정 자료·평가 조회" [ref=e65] [cursor=pointer]
      - generic [ref=e66]:
        - paragraph [ref=e67]: 자료 dcb4bc2e-c937-460e-8a63-30177061e266 · generation 1 · hash 4ccb892c3ddeae5e4366b18822886e4c1ba2667120825325371ca54a87645e96
        - paragraph [ref=e68]: customer · 완전성 partial · 합성 의존 true · not_approved
        - paragraph [ref=e69]: 미입수 quality.qualityPopulation / quality.reviewMinutes · 남은 합성 의존 quality.qualityPopulation / quality.reviewMinutes / quality.acceptedOutcomes
        - paragraph [ref=e70]: 미제출 요구 없음 · 원본 audit_only
        - paragraph [ref=e71]: quality · partial · 제공 acceptedOutcomes · 미입수 qualityPopulation / reviewMinutes
  - button "Open Next.js Dev Tools" [ref=e77] [cursor=pointer]
  - alert [ref=e81]
```

# Test source

```ts
  354 |         headers,
  355 |       })
  356 |     ).json(),
  357 |   ).toEqual(secondEval)
  358 |   await request.post('/__ui-fixture/customer-material-control', {
  359 |     headers,
  360 |     data: { sourceId, purpose: 'process', permission: 'allowed' },
  361 |   })
  362 |   await request.post('/__ui-fixture/customer-material-control', {
  363 |     headers,
  364 |     data: { sourceId, purpose: 'read', permission: 'denied' },
  365 |   })
  366 |   await p.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true }).click()
  367 |   await expect(p.getByRole('alert')).toContainText('HTTP 403')
  368 |   await expect(p.getByTestId('customer-evaluation-fixed')).toHaveCount(0)
  369 |   expect(
  370 |     (
  371 |       await request.get(`${base}/${first.review}/evaluations/${secondEval.id}?dataMode=customer`, {
  372 |         headers,
  373 |       })
  374 |     ).status(),
  375 |   ).toBe(403)
  376 |   await request.post('/__ui-fixture/customer-material-control', {
  377 |     headers,
  378 |     data: { sourceId, purpose: 'read', permission: 'allowed' },
  379 |   })
  380 |   await p.getByRole('button', { name: '초기 입력서·고정 자료 다시 조회', exact: true }).click()
  381 |   await expect(p.getByTestId('customer-evaluation-fixed')).toContainText(secondEval.id)
  382 |   await page.setViewportSize({ width: 390, height: 844 })
  383 |   await page.reload()
  384 |   await expect(p.getByTestId('customer-evaluation-fixed')).toContainText(secondEval.id)
  385 |   await page.getByRole('link', { name: '서버 업무 요약으로 돌아가기', exact: true }).click()
  386 |   await page.waitForURL('**/screens/overview')
  387 |   await page.goBack()
  388 |   await expect(p.getByTestId('customer-evaluation-fixed')).toContainText(secondEval.id)
  389 |   expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  390 |   await p.getByTestId('customer-evaluation-fixed').scrollIntoViewIfNeeded()
  391 |   await page.screenshot({ path: resolve(output, 'material-mobile.png') })
  392 |   const final = await stats(request),
  393 |     transport = final.journal.filter((x: { path: string }) => x.path.startsWith(base))
  394 |   expect(
  395 |     transport.every((x: { transport: string }) => x.transport === 'actual-next-http-webpack'),
  396 |   ).toBe(true)
  397 |   await writeFile(
  398 |     resolve(output, 'replacement-proof.json'),
  399 |     JSON.stringify(
  400 |       {
  401 |         scope:
  402 |           'customer mode synthetic fixed inputs; actual compiled Next/UoW/formal0046 isolatedPGlite; live customer deferred',
  403 |         first: first.value,
  404 |         firstEval,
  405 |         firstNative,
  406 |         externalValue,
  407 |         second: second.value,
  408 |         secondEval,
  409 |         secondNative,
  410 |         network,
  411 |         before: before.counts,
  412 |         after: final.counts,
  413 |         transport,
  414 |         checks: {
  415 |           cancelNoWrite: true,
  416 |           lostMaterialAckSameKeyBodyAfterReload: true,
  417 |           lostEvaluationAckSameKeyBodyAfterReload: true,
  418 |           repeatedClickOneCommand: true,
  419 |           cas409DraftPreserved: true,
  420 |           newNativeResult3: true,
  421 |           oldMaterialLinkRunUnchanged: true,
  422 |           sameKeyReplay: true,
  423 |           otherBody409: true,
  424 |           missingEconomic422NoWrite: true,
  425 |           currentMember404: true,
  426 |           currentSourceProcess422Read200: true,
  427 |           currentSourceRead403Recovery: true,
  428 |           revisit: true,
  429 |           back: true,
  430 |           mobile390: true,
  431 |         },
  432 |         wholeJ08:
  433 |           'Representative partial replacement PASS; original whole compound acceptance not promoted',
  434 |       },
  435 |       null,
  436 |       2,
  437 |     ) + '\n',
  438 |   )
  439 | })
  440 | 
  441 | test('J08 품질 일부 제출과 명시 제거는 미입수·합성 의존·과거 평가를 보존한다', async ({
  442 |   page,
  443 |   request,
  444 | }) => {
  445 |   test.skip(disabled, '활성 합성 writer 전용')
  446 |   test.setTimeout(180000)
  447 |   await mkdir(output, { recursive: true })
  448 |   const p = await create(page, 'OPS-MONTH')
  449 |   await p.getByLabel('자료 변경 · quality', { exact: true }).selectOption('replace')
  450 |   await p.getByLabel('quality · 합성 최종 품질 모집단 1건', { exact: true }).check()
  451 |   await confirm(page, 'material')
  452 |   await expect(p.getByTestId('customer-material-fixed')).toContainText('quality.reviewMinutes')
  453 |   const first = await readMaterial(page, request)
> 454 |   expect(first.value.requirements[0]!.providedFields).toEqual([
      |                                                       ^ Error: expect(received).toEqual(expected) // deep equality
  455 |     'qualityPopulation',
  456 |     'acceptedOutcomes',
  457 |   ])
  458 |   expect(first.value.missingFields).toEqual(['quality.reviewMinutes'])
  459 |   expect(first.value.syntheticDependency).toBe(true)
  460 |   await confirm(page, 'evaluation')
  461 |   await expect(p.getByTestId('customer-evaluation-fixed')).toContainText('synthetic_dependent')
  462 |   const firstEval = await readEvaluation(page, request),
  463 |     firstNative = await native(request, firstEval)
  464 |   expect(firstNative.document?.result.total.status).toBe('unknown')
  465 |   await p.getByLabel('자료 변경 · quality', { exact: true }).selectOption('remove')
  466 |   await confirm(page, 'material')
  467 |   await expect(p.getByTestId('customer-material-fixed')).toContainText('generation 2')
  468 |   const removed = await readMaterial(page, request)
  469 |   expect(removed.value.requirements[0]!.materials).toEqual([])
  470 |   expect(removed.value.requirements[0]!.status).toBe('missing')
  471 |   expect(removed.value.missingFields).toEqual([
  472 |     'quality.qualityPopulation',
  473 |     'quality.acceptedOutcomes',
  474 |     'quality.reviewMinutes',
  475 |   ])
  476 |   expect(removed.value.unsubmittedRequirementKeys).toEqual(['quality'])
  477 |   await confirm(page, 'evaluation')
  478 |   await expect(p.getByTestId('customer-evaluation-fixed')).toContainText('not_approved')
  479 |   const secondEval = await readEvaluation(page, request)
  480 |   expect(secondEval.run.runId).not.toBe(firstEval.run.runId)
  481 |   await p.getByRole('button', { name: '처음 고정 자료·평가 조회', exact: true }).click()
  482 |   await expect(p.getByTestId('customer-material-past')).toContainText(first.value.payloadHash)
  483 |   expect(await native(request, firstEval)).toEqual(firstNative)
  484 |   await writeFile(
  485 |     resolve(output, 'quality-removal-proof.json'),
  486 |     JSON.stringify(
  487 |       {
  488 |         first: first.value,
  489 |         firstEval,
  490 |         firstNative,
  491 |         removed: removed.value,
  492 |         secondEval,
  493 |         checks: {
  494 |           partialQualityProvidedReviewMinutesMissing: true,
  495 |           syntheticDependencyTrue: true,
  496 |           explicitEmptyRemoval: true,
  497 |           unsubmittedMissingMaintained: true,
  498 |           newRun: true,
  499 |           oldNativeRunUnchanged: true,
  500 |           approvalNotApproved: true,
  501 |         },
  502 |         scope: 'synthetic customer-mode typed native sources; no live customer',
  503 |       },
  504 |       null,
  505 |       2,
  506 |     ) + '\n',
  507 |   )
  508 | })
  509 | 
```