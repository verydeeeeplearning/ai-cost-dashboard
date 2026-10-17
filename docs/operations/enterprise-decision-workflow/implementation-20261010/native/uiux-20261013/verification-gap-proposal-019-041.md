# UXA-019·041 검증 공백 보강 제안

2026-10-14 읽기 전용 조사입니다. 한국어 문체 스킬을 읽고 적용했습니다. coverage573a83d5와 제품·시험·runner177개 동결을 유지했습니다. 이 문서 외 파일을 수정하지 않았으며 시험·서버·빌드·formatter·QA를 실행하지 않았습니다. 아래 코드는 부모가 종료 뒤 검토·적용할 제안입니다.

## 1. UXA-019: 독립적인 고정 개정 기대값

원 조건은 빈 조합에서 허용된 4개 후보를 이름으로 선택해 저장·미리보기·고정하고, caseRevisionId/alternativeRevisionId/evaluationRunId/evaluationFingerprint 네 참조가 서버에 저장됨을 실제 Next+SQL에서 확인하는 것입니다.

현재 `test/e2e/uiux/integration.spec.ts:18~53`은 selected.caseRevisionId를 optional로 선언하고 채우지 않습니다. 저장 POST 응답에서도 나머지 3개만 비교합니다. `test/support/uiux-next-server.ts:162~198`의 후보 생성은 각 안건 개정을 만든 뒤 legacy 평가를 고정하지만 bootstrap.portfolioCandidates에는 caseId/evaluationRunId/fingerprint만 제공합니다. 첫 후보는 :339에서 동일 고정 평가의 clone ID로 대체됩니다. 따라서 최신 안건 head를 기대 개정으로 쓰면 안 됩니다.

**권장 원천은 저장 전에 따로 읽은 기존 legacy 고정 평가 GET입니다.**

```text
GET /api/organizations/{fixture.scope.organizationId}/enterprise/decision-cases/{candidate.caseId}/evaluations/{candidate.evaluationRunId}?dataMode=demo
```

EnterpriseDecisionApiClient.readEvaluation와 StoredDecisionEvaluation 계약은 id/caseRevisionId/document.fingerprint를 제공합니다. 이 GET은 portfolio 저장 응답과 독립적으로 고정 개정 기대값을 반환합니다. J01의 서로 다른 legacy 4안건에 한정하며 workflow/supply-chain에 이 endpoint를 일반화하지 않습니다.

### J01의 정확한 보강 diff

`integration.spec.ts`에서 selected의 caseRevisionId를 필수로 바꾸고 다음 블록을 candidate를 고른 직후, UI 안건 선택 전에 추가합니다.

```ts
const expectedResponse = await request.get(
  `/api/organizations/${fixture.scope.organizationId}/enterprise/decision-cases/${candidate.caseId}/evaluations/${candidate.evaluationRunId}?dataMode=demo`,
)
expect(expectedResponse.status()).toBe(200)
expect(expectedResponse.headers()['cache-control']).toContain('no-store')
const expected = await expectedResponse.json() // StoredDecisionEvaluation 타입을 붙입니다.
expect(expected.id).toBe(candidate.evaluationRunId)
expect(expected.document.format).toBe('ai-cost-dashboard/decision-evaluation')
expect(expected.document.fingerprint).toBe(candidate.fingerprint)
expect(expected.caseRevisionId).toMatch(/^[a-f0-9-]{36}$/)
```

기존 selected.push에 `caseRevisionId: expected.caseRevisionId`를 넣습니다. 저장 POST의 choices 비교 loop에는 다음을 추가하고 기존 3개 비교는 유지합니다.

```ts
expect(choice.caseRevisionId).toBe(selected[index]!.caseRevisionId)
```

**같은 DB에서 다시 읽은 저장값도 네 참조 전체를 확인합니다.** POST 검증 직후 다음을 추가합니다.

```ts
const persistedResponse = await request.get(
  `/api/organizations/${fixture.scope.organizationId}/enterprise/portfolios/${body.identity.id}?dataMode=demo`,
)
expect(persistedResponse.status()).toBe(200)
const persisted = await persistedResponse.json()
expect(persisted.revision.id).toBe(body.revision.id)
expect(persisted.revision.choices.map((choice) => ({
  caseRevisionId: choice.caseRevisionId,
  alternativeRevisionId: choice.alternativeRevisionId,
  evaluationRunId: choice.evaluationRunId,
  evaluationFingerprint: choice.evaluationFingerprint,
}))).toEqual(selected)
```

원래 selected의 필드 순서는 비교 의미에 영향을 주지 않습니다. 타입은 기존 StoredDecisionEvaluation/InvestmentServerView를 사용합니다. 선택한 alternativeRevisionId가 같은 고정 개정에 포함되는지도 강화하려면 `caseRead?revisionId=expected.caseRevisionId`에서 alternatives의 ID/caseRevisionId를 대조합니다. 최신 head를 읽거나 저장 결과로 기대값을 채우지 않습니다.

stored-reference-proof에는 caseRevisionId까지 채운 selected와 persisted.revision.choices, revisionId를 기록합니다. `/__fixture/witness`의 sameDatabase=true와 기존 decisions 수 불변, POST201·choices4·selected4·preview/freeze·reload의 참조 복원을 모두 유지합니다. 새 fixture·DB 컬럼·평가 재생성은 필요하지 않습니다.

## 2. UXA-041: 두 대안과 같은 서버 projection의 상세

원 조건은 서로 다른 대안 2개의 요약에서 근거 보기를 선택했을 때, 선택한 대안과 같은 projectionHash의 상세만 열리는 것입니다. 현재 J07(:190~215)은 첫 버튼 클릭과 dialog 존재만 확인합니다.

현재 `token-supply-chain-demo-journey.ts:424~456`은 `현행 구성`과 해당 업무의 `등록 공급안`을 baseline/change 두 후보로 만듭니다. J07의 fixture.cases[0]도 이 기존 고정 시나리오입니다. 새 가상 대안을 생성하지 않고 서버가 실제 반환한 두 row를 검증합니다.

### 실제 계약과 상세 구조

DecisionWorkspaceApiClient.readSupplyChain은 다음 GET을 사용합니다.

```text
GET /api/organizations/{organizationId}/enterprise/views/decision-cases/{caseId}
    ?dataMode=demo&evaluationRunId={supplyChainEvaluationId}&contractVersion=token-supply-chain/1
```

응답은 StoredSupplyChainEvaluation입니다. document.result는 SupplyChainComparisonDto의 context/rows/projectionHash를 담고, document.inputManifest.receipt.projectionHash도 있습니다. route는 private/no-store입니다. **별도 drawer 상세 HTTP endpoint는 없습니다.** 화면이 받은 이 DTO에서 선택한 row를 열어 상세를 표시합니다.

`decision-supply-chain-comparison.tsx:84~106`은 선택 상태에 projectionHash와 alternativeRevisionId를 담고 현재 projection과 일치할 때만 row를 찾습니다. :173의 요약 버튼은 `${row.name} 조건과 근거 보기`, :524의 dialog 제목은 `${row.name} · 조건과 근거`입니다. 기존 상세의 :666~675에는 `고정 참조와 재현 식별자`와 `표·상세 projection: {value.projectionHash}`가 있습니다. 이 기존 표시를 시험이 읽는 것이며 제품에 새 구현 정보나 hash를 노출하는 변경을 제안하지 않습니다.

### J07 보강 코드 제안

기존 page.goto 바로 전에 실제 화면 읽기 응답을 기다리는 아래 promise를 설치합니다. 기존 goto와 세 요약 region 검증은 유지합니다.

```ts
const loadedPromise = page.waitForResponse((response) => {
  const url = new URL(response.url())
  return response.request().method() === 'GET' &&
    url.pathname === `/api/organizations/${fixture.scope.organizationId}/enterprise/views/decision-cases/${target.caseId}` &&
    url.searchParams.get('evaluationRunId') === target.supplyChainEvaluationId &&
    url.searchParams.get('contractVersion') === 'token-supply-chain/1' &&
    url.searchParams.get('dataMode') === 'demo'
})
```

기존 첫 버튼 클릭을 다음 블록으로 바꿉니다. fixed는 StoredSupplyChainEvaluation 타입을 사용합니다.

```ts
const loaded = await loadedPromise
expect(loaded.status()).toBe(200)
expect(loaded.headers()['cache-control']).toContain('no-store')
const fixed = await loaded.json()
expect(fixed.id).toBe(target.supplyChainEvaluationId)
expect(fixed.caseRevisionId).toBe(target.caseRevisionId)
expect(fixed.document.fingerprint).toBe(target.supplyChainFingerprint)
const projection = fixed.document.result
expect(projection.context.caseId).toBe(target.caseId)
expect(projection.context.caseRevisionId).toBe(target.caseRevisionId)
expect(projection.projectionHash).toMatch(/^[a-f0-9]{64}$/)
expect(projection.projectionHash).toBe(fixed.document.inputManifest.receipt.projectionHash)
expect(projection.rows.length).toBeGreaterThanOrEqual(2)
const rows = projection.rows.slice(0, 2)
expect(new Set(rows.map((row) => row.alternativeRevisionId)).size).toBe(2)
expect(new Set(rows.map((row) => row.name)).size).toBe(2)

const proof = []
for (const row of rows) {
  await next.getByRole('button', { name: `${row.name} 조건과 근거 보기`, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: `${row.name} · 조건과 근거`, exact: true })
  await expect(dialog).toBeVisible()
  const refs = dialog.locator('details').filter({
    has: page.locator('summary').filter({ hasText: '고정 참조와 재현 식별자' }),
  })
  await refs.locator('summary').click()
  await expect(refs).toContainText(`표·상세 projection: ${projection.projectionHash}`)
  // 아래의 서버 판정·원값 검증을 이 row와 dialog에 적용합니다.
  proof.push({
    alternativeRevisionId: row.alternativeRevisionId,
    name: row.name,
    projectionHash: projection.projectionHash,
    eligibility: row.eligibility,
    costCoverage: row.costCoverage,
    cost: row.cost,
    checks: row.checks,
    requiredConstraints: row.requiredConstraints,
  })
  await page.screenshot({ path: testInfo.outputPath(`d02-basis-${row.alternativeRevisionId}.png`), fullPage: true })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
}
expect(proof[0].projectionHash).toBe(proof[1].projectionHash)
```

기존 fixture.cases 항목(:441~447)에 caseRevisionId가 이미 있어 위 검증에 사용할 수 있습니다. 이름이 중복되면 이름만으로 대안을 선택했다고 통과시키지 않고 먼저 실패시킵니다. fixture를 바꾸지 않습니다. 이 화면에는 상세 요청이 없으므로 가짜 요청 matcher나 신규 상세 endpoint를 추가하지 않습니다.

### 같은 row의 서버 판정을 직접 확인할 assertion

proof에 서버 값만 저장하면 부족합니다. 위 loop의 주석 위치에 다음을 추가합니다.

```ts
const eligibilityLabel = {
  eligible: '해당 조건에서 확인',
  excluded: '필수 조건 미충족',
  pending_validation: '조건 확인 필요',
} as const
const coverageLabel = {
  direct_only: '직접비 범위', full_tca: '전체 TCA 범위', unknown: '비용 범위 미확인',
} as const
const conditionLabel = {
  quality: '품질', slo: 'SLO', capability: '능력·언어', policy: '정책',
} as const
const checkLabel = { pass: '충족', fail: '미충족', unknown: '미확인' } as const
await expect(dialog).toContainText(`${eligibilityLabel[row.eligibility]} · ${coverageLabel[row.costCoverage]}`)
for (const check of row.checks) {
  await expect(dialog).toContainText(`${conditionLabel[check.condition]} ${checkLabel[check.state]}`)
  await expect(dialog).toContainText(check.reason)
}
await expect(dialog.locator('[data-status]').first()).toHaveAttribute('data-status', row.cost.status)
```

requiredConstraints도 서버 kind의 `예산/품질/공수`, status의 `충족/미충족/미확인`, required의 `필수/참고`를 대응시켜 확인합니다. 값이 없다는 이유로 가짜 제약을 넣지 않습니다. calculated 비용은 기존 MoneyAmount의 title과 서버 row.cost.value의 금액·통화 전체 표시를 비교합니다. 표시 정합에는 기존 formatMoneyFull을 사용할 수 있지만 이는 원값과 표시의 연결 확인이며 수식·반올림의 독립 검증을 대신하지 않습니다. unknown/knownPartial은 부분값으로 유지하며 fail/0으로 바꾸지 않습니다.

두 번째 상세를 열기 전에 첫 dialog가 닫혔음을 확인하고, 두 상세 모두 실제 수신 응답의 같은 hash를 사용했음을 직접 비교합니다. projection 교체 시 닫기라는 기존 UI 단위시험도 유지합니다. 위 보강이 현재 권리 교집합·명령 권한 검증을 대체하지 않습니다.

## 3. 원 조건→assertion→증거

| 원 조건 | 보강 assertion | 제출 증거 |
| --- | --- | --- |
| UXA-019 정확한 네 고정 참조 | 별도 고정 평가 GET의 caseRevisionId; POST 및 저장 재GET의 네 참조 전체 비교 | selected·persisted·revisionId·sameDatabase witness |
| UXA-019 복사 없는 선택·저장·고정 | 기존 selectOption·POST201·preview/freeze·reload 유지 | 기존 원문 지문과 저장·복원 화면 |
| UXA-041 서로 다른 대안 2개 | 서로 다른 서버 altID/name과 이름별 summary action/dialog | altID별 2개 capture와 proof |
| UXA-041 같은 projection의 상세만 표시 | 실제 수신 응답/receipt hash 정합 및 두 drawer의 기존 hash 문구 일치 | GET metadata·두 altID/hash 대사 |
| UXA-041 서버 판정 값과 상세 연결 | eligibility/coverage/checks/constraints/cost.status의 실제 UI assertion | 원 row 및 해당 상세의 업무 판정 |

대상은 원칙적으로 `test/e2e/uiux/integration.spec.ts` 하나입니다. 새 endpoint·fixture·migration·engine·pin·가격/금액 추정·고객 연결은 필요하지 않습니다. 기존 timeout·권리·unknown/0·부분/전체 비용·성능 제한을 완화하지 않습니다.

현재 verified_local 기록을 이 제안만으로 재승인하지 않습니다. 부모가 실제 적용·Next+SQL 실행 뒤 직접 증거를 확보해야 UXA-019/041의 verificationNotes/evidence를 갱신할 수 있습니다. 이전 불완전 증거와 원 조건은 보존합니다.

조사 시점 SHA256: integration.spec.ts `6d6f6b9038cb50474185234eef68766f7f4f8b6a40fa569992d6c6bddfb4e455`; uiux-next-server.ts `e4800d5e378683ef645421b7bcbb6f093643c0f1015306e6c5da9a801eefe5b6`; decision-supply-chain-comparison.tsx `fcffd1f8cf518fc12aa68745fec7cefca31fdd61d9839f11b606baa99e8a03dc`입니다.

## 4. UXA-035: 서로 다른 고정 평가의 혼합을 구별하는 추가 보강

원 기준 UXA-035는 “선택 평가와 비교 평가가 다른 경우, 각 근거를 열었을 때 각각의 고정 이름·기간·참조를 표시하고 혼합하지 않는다”입니다. 이번 검토는 이 기준의 직접 oracle만 다루며 전체 의미 감사를 반복하지 않았습니다.

### 현재 이름 시험의 구별 한계

`test/e2e/uiux/names.spec.ts:158~292`의 X01 시험은 실제 비교 분기를 실행합니다. 하지만 다음 문제가 있습니다.

- `uiux-next-server.ts:229~240`은 같은 portfolio revision·preview를 두 번 freeze합니다. 평가 ID는 다르지만 document.fingerprint는 같음을 명시적으로 assert합니다.
- names.spec.ts의 rename은 평가 이름만 slot0/1로 나누고, 두 평가의 caseName/alternativeName은 같은 두 배열을 사용합니다.
- 비교 drawer에서 같은 후보 이름과 같은 fingerprint를 확인하므로 선택 평가의 내용을 잘못 열어도 구별하지 못할 수 있습니다. 비교 URL ID 확인만으로 실제 drawer의 자료 선택을 증명할 수 없습니다.
- `if (comparison)` 조건은 원래 이름 스트레스 시험의 제한 표시를 위한 분기입니다. UXA-035의 직접 양성 증거에서는 비교 평가가 없으면 조건을 통과로 건너뛰면 안 됩니다.

현재 둘의 기간도 같은 고정 revision에서 나오므로, 실제 같은 기간을 다른 표시 기간으로 바꾸는 transport 주입은 권하지 않습니다. 기존 이름 스트레스의 ID/pin/document 보존 검사는 유지하고, 그것만으로 실제 서로 다른 고정 자료의 대상 정합을 주장하지 않습니다.

### 최소 권장안: 전용 실제 고정 pair와 별도 UXA-035 시험

기존 비교 pair의 동일지문 assert는 다른 fixture의 계약이므로 보존합니다. 이름 스트레스 fixture를 억지로 바꾸지 않고, 같은 격리 DB의 기존 candidateChoices 네 개로 **전용 portfolio 하나의 실제 두 개정·두 고정 평가**를 추가하는 안을 권장합니다. 제품 계산·저장 함수만 사용하고 JSON의 fingerprint나 payloadHash를 직접 쓰지 않습니다.

1. `uiux-next-server.ts`에서 candidateChoices 네 개를 만든 뒤 기존 `callRoute(createEnterpriseInvestmentRoutes(deps).portfolioCreate, ...)` 패턴으로 새 이름의 전용 portfolio를 생성합니다. fields는 기존 finalSeed.portfolioFields를 사용하되 choices는 앞 두 개, selectedChoiceIds는 그 두 choice의 실제 ID입니다. 예: `합성 대상 구분 · 서울 검토`처럼 명시적인 fixture 이름입니다. 기존 bootstrap wire 필드를 도메인 서비스에 직접 넣지 않고 정상 route parser로 변환합니다.
2. 반환한 실제 revision.id/generation으로 preview→freeze합니다. first identity/revision/evaluation ID·fingerprint·서버 원문을 기록합니다.
3. 같은 portfolio의 새 개정을 기존 `portfolioRevise` route로 저장합니다. portfolioId는 위 실제 identity.id, expectedRevisionId/generation은 현재 반환값입니다. 고정 이름은 `합성 대상 구분 · 싱가포르 검토`, choices는 나머지 두 개의 실제 고정 후보, selectedChoiceIds도 그 실제 ID입니다. 빈 의존이나 자원 참조로 임의 초기화하지 않습니다. 원래 candidateChoices의 참조·기간·일정·정책을 그대로 유지합니다.
4. 새 revision으로 preview→freeze합니다. 두 evaluation.id·portfolioRevisionId·fingerprint가 다름을 assert합니다. 앞뒤 caseRevisionId/alternativeRevisionId의 집합도 실제로 서로 다름을 확인합니다. 금액이 우연히 같아도 이 분리 oracle은 유효합니다.
5. 전용 pair의 portfolioId·first/second 평가 ID+fingerprint·두 display와 choices를 bootstrap의 새로운 명시적인 fixture 필드에 제공합니다. 기존 fixture.s/기존 comparisonFrozen/선택 사건/승인·예산 기록은 변경하지 않습니다. 전용 pair는 고정만 만들고 투자 선택·승인·지급을 만들지 않습니다.

현재 내부 쓰기 계약은 `InvestmentEdit<PortfolioFields> {scope,entityId?,expectedRevisionId?,expectedGeneration?,fields}`이며 route가 wire를 변환해 `revisePortfolio(context,input)`로 전달합니다. `enterprise-investments-api.ts:756~757`에 portfolioCreate/portfolioRevise가 있습니다. preview의 대상은 `{scope,portfolioId,revisionId}`, freeze는 여기에 expectedGeneration/previewFingerprint를 받습니다. 이 실제 반환값을 연쇄로 사용합니다. 기존 고정 문서를 복사해 ID/hash만 바꾸거나, 이름 변경 뒤 기존 payloadHash를 그대로 보관하는 방식은 제외합니다.

**기간은 우선 두 실제 개정의 같은 원 기간을 보존합니다.** 원 조건은 기간이 반드시 서로 달라야 한다고 요구하지 않습니다. 이 경우 기간 자체는 혼합 오류의 구별 oracle이 아니며, 서로 다른 이름·고정 개정·서로 다른 후보 참조·서버 생성 fingerprint로 혼합을 구별하고 기간은 각각의 서버 원문과 일치하는지 확인합니다. 기간까지 다른 양성이 필요하다면 기존 고정 후보의 기간을 label-only로 바꾸지 않습니다. 모든 안건·대안·구성의 기간을 명시한 새 합성 입력을 정상 create→evaluate→freeze로 만들어 포트폴리오 범위 검증을 통과시키는 별도 fixture 작업이 필요합니다. 이를 이번 최소안의 숨은 선행으로 추가하지 않습니다.

### 직접 assertion 제안

전용 UXA-035 시험은 기존 names.spec.ts의 transport rename route를 설치하지 않는 독립 test로 둡니다. 실제 서버 view에 두 고정 선택 쌍을 명시해 읽고 그것을 기대값으로 고정합니다.

```ts
const params = new URLSearchParams({
  dataMode: 'demo',
  evaluationId: pair.first.id,
  fingerprint: pair.first.fingerprint,
  comparisonEvaluationId: pair.second.id,
  comparisonFingerprint: pair.second.fingerprint,
})
const expectedResponse = await request.get(`${endpoint}?${params}`)
expect(expectedResponse.status()).toBe(200)
expect(expectedResponse.headers()['cache-control']).toContain('no-store')
const expected = await expectedResponse.json() // DecisionPortfolioView
expect(expected.evaluation.id).toBe(pair.first.id)
expect(expected.comparison.evaluation.id).toBe(pair.second.id)
const first = expected.evaluation
const second = expected.comparison.evaluation
expect(first.document.fingerprint).not.toBe(second.document.fingerprint)
expect(first.portfolioRevisionId).not.toBe(second.portfolioRevisionId)
expect(first.display.portfolioName).not.toBe(second.display.portfolioName)
expect(first.choices.map((choice) => choice.caseRevisionId)).not.toEqual(
  second.choices.map((choice) => choice.caseRevisionId),
)
```

위 endpoint는 기존 `views/portfolios/{pair.portfolioId}`입니다. 각 선택의 ID와 fingerprint는 부모 fixture가 정상 freeze에서 받은 값을 사용합니다. 서버 view의 manifest.portfolioRevisionId와 선택 evaluation.portfolioRevisionId, display.period와 g08.period 정합도 먼저 대사합니다. 서로 다른 평가의 원문 전체를 바꿔치기하는 route.fulfill을 넣지 않습니다.

그 후 X01에 같은 params로 진입하고 각각의 region에서 근거를 엽니다.

- 선택 region은 `선택한 고정 조합`, 비교 region은 `명시적으로 선택한 비교 조합`입니다.
- 두 selector의 선택값·표시 이름은 first/second의 ID/display.portfolioName을 각각 확인합니다. 페이지 전체에서 두 이름이 존재하는 것만 확인하지 않습니다.
- 각각의 `고정 원천·제약 근거 보기`를 눌러 `고정 조합 원천과 조건` drawer를 엽니다.
- 해당 drawer에서 정확한 서버 document.fingerprint를 확인하고, 다른 쪽 fingerprint가 없는지 확인합니다. 두 hash는 실제로 다르므로 이 부정 assertion이 혼합을 구별합니다.
- `고정 후보 의존과 배제` table에 해당 choices의 실제 frozen caseName/alternativeName이 표시되고, 반대쪽의 서로 다른 이름은 없는지 확인합니다.
- 각 row의 기존 `고정 참조` 상세를 열어 실제 choice.id/caseRevisionId/evaluationRunId/evaluationFingerprint를 확인합니다. 다른 쪽의 서로 다른 caseRevisionId는 없어야 합니다. alternativeRevisionId는 API 원문·pin 대사와 이름의 연결에서 확인하며 UI에 새 구현 필드를 추가하지 않습니다.
- drawer의 실제 기간·시간대·통화는 해당 `g08.period/g08.currency`와 비교합니다. 두 기간이 같다면 다른 기간 부재 assertion을 만들지 않습니다.
- 실제 값이 다른 비용/공수 항목이 있다면 각 서버 result/g08 원값에 대한 표시를 추가 확인할 수 있습니다. 차이가 없는 금액을 다른 값으로 만들지 않고, 금액 차이를 필수 성공 조건으로 강제하지 않습니다.
- 첫 drawer를 닫은 뒤 둘째를 열고, 첫 대상의 서로 다른 fingerprint/참조가 남지 않음을 확인합니다. selected/comparison URL의 두 ID+fingerprint 쌍도 유지합니다.

결과 proof에는 두 actual revision/evaluation ID, 서버 생성 fingerprint, 실제 display.period/portfolioName, choice별 네 참조, 원문 비용 상태와 각 drawer의 직접 assertion 결과를 연결합니다. 조회 전후 witness의 결정·승인·예산 counts도 유지합니다.

### 이름 스트레스 시험과 원 기준 연결

| 기존 검증 | 유지/추가할 역할 |
| --- | --- |
| UXA058 100자 이름 transport stress | 긴 이름 읽기·줄바꿈·viewport, 원 document/pin 불변을 계속 검증합니다. 실제 저장 이름 변경 증거로 표시하지 않습니다. |
| UXA035 전용 actual pair | 정상 생성한 서로 다른 두 고정 자료의 이름·기간·참조·hash가 올바른 drawer에 연결되는지 검증합니다. |
| 원래 비교 URL 및 현재 접근 | 두 고정 ID+fingerprint 쌍·private/no-store·현재 권리 교집합을 유지합니다. |

신규 fixture 저장은 현재 허용된 합성 검증 DB에서만 수행할 계획입니다. 운영 DB·고객 연결·가격 수집·engine/pin 변경은 제안하지 않습니다. 소스177 동결 중에는 fixture나 시험을 실제 수정하지 않았습니다. 기존 동일지문 pair의 실행 증거는 보존하고, 서로 다른 실제 pair의 직접 oracle이 통과한 뒤에만 UXA-035의 verificationNotes/evidence를 보완합니다.

추가 조사 시점 names.spec.ts SHA256는 `cdbe75c3cd08be750ccc784e4002afd6d6dcb3c57f11d3778efb7644fd4a5f83`입니다.
