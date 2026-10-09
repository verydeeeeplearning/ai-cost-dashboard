# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: counter-shared-native.spec.ts >> actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단
- Location: test\e2e\enterprise-ui-v6v7\counter-shared-native.spec.ts:31:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByTestId('billing-mapping')
Expected substring: "generation 2"
Timeout: 30000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByTestId('billing-mapping') with timeout 30000ms
  - waiting for getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }).getByTestId('billing-mapping')

```

```yaml
- link "본문으로 이동":
  - /url: "#main-content"
- navigation "전사 의사결정 메뉴":
  - text: AI 비용 의사결정 대시보드
  - link "전사 현황":
    - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
  - link "업무·안건":
    - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
  - link "대안·비용":
    - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
  - link "자원·계약":
    - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
  - link "투자·승인":
    - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
  - link "실적·근거":
    - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
  - button "메뉴 접기" [expanded]
- banner:
  - heading "실적 정정" [level=1]
  - text: 합성 시연 데이터
  - paragraph: 합성 자료 · 로컬 서버 고정 개정
  - term: 조직
  - definition: 00000000-0000-4000-8000-000000000201
  - term: 업무
  - definition: 월간 합성 문의 업무 · d9ad1a81-7754-4d57-9c6f-8bb018031ed1
  - term: 기간
  - definition: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
  - term: 기준 대안
  - definition: a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
  - text: 금액 기준
  - combobox "금액 기준" [disabled]:
    - option "현금 기준"
    - option "기간 비용 기준" [selected]
  - text: 비용 화면에서 경계 개정 후 전환 표시 통화
  - combobox "표시 통화" [disabled]:
    - option "KRW" [selected]
  - text: 편집 중
  - button "검토안 고정" [disabled]
  - text: 화면별 서버 저장 버튼을 이용합니다.
- main:
  - strong: 전용 로컬 서버 저장
  - paragraph: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
  - navigation "서버 11개 화면":
    - link "업무·검토 요약":
      - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "대안 비교":
      - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "업무 정의·요구 조건":
      - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "비용·경제성":
      - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "운영 공수·수요·재투입":
      - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "공유 자원":
      - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "계약 조건":
      - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "투자 조합":
      - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "고정 검토·선택":
      - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "실적 정정":
      - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
    - link "상품 조건":
      - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=851ed485-4143-4c7b-b11f-ad0108549e67&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=a6558ad4-b31a-8c9d-8a5c-3fec32d1f1d2
  - strong: 전용 로컬 HTTP·격리 DB
  - paragraph: 기존 typed handler와 현재 DB 권한을 사용하는 합성 시험입니다. 실제 고객 연동·Clerk 로그인·운영 DB 검증은 포함하지 않습니다.
  - link "11개 합성 시연 화면 열기":
    - /url: /enterprise/demo
  - navigation "상세 보기":
    - button "TC 고정"
    - button "실적·경제성"
  - region "합성 청구 · 제한범위 비교":
    - heading "합성 청구 · 제한범위 비교" [level=2]
    - strong: 선택한 API 비용 · 전체 절감액 미산정
    - paragraph: 서버 고정 합성 CSV를 미리보기·확정하고 명시한 원장 행과 비교합니다. 내부 공수·품질 실적은 아래의 별도 입력 흐름이며, 같은 범위의 성과·편익 참조가 연결되기 전에는 미확인입니다. 고객 파일과 공급업체 계정은 연결하지 않습니다.
    - alert: COMPARISON_SCOPE_MISMATCH · HTTP 422 · 요청 a118e289-db75-48d3-8eac-c05c9ed60593 · 입력 보존
    - text: 고정 합성 청구 원문
    - combobox "고정 합성 청구 원문":
      - option "B-CASH-BASE" [selected]
      - option "B-CASH-CORRECTED"
      - option "B-CASH-PARTIAL"
      - option "B-CASH-TAX-CREDIT"
    - paragraph: openai · enterprise-demo-account · 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · invoiced_cost · 합성 원문 SHA a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9 · parser billing-csv/1 / 93bfcbfc41f810e6acf10f27ae073d8a7bce6fb8a1c375d402e13996a82a4003
    - button "청구 미리보기 저장 확인"
    - button "현재 권한으로 청구 다시 조회"
    - button "같은 청구 요청 재시도"
    - group "같은 엔진의 고정 TC 반사실 선택":
      - text: 같은 엔진의 고정 TC 반사실 선택
      - checkbox "고정 TC 반사실 연결" [checked]
      - text: 고정 TC 반사실 연결
      - strong: 차이 설명 · 합성 고정 실행
      - paragraph: 미선택 단계는 미산정과 잔차를 유지합니다. 고정 실행의 비용 차이를 실현 절감이나 인과 효과로 표시하지 않습니다.
      - text: 재현 고정 TC 실행 ID
      - textbox "재현 고정 TC 실행 ID": 851c1b10-1d5a-497c-abd0-031e3f7f0040
      - text: 범위 단계 고정 TC 실행 ID
      - textbox "범위 단계 고정 TC 실행 ID": c737a290-fc75-45c0-b895-ddd14d06bb06
      - text: 범위 단계 선택 비용행 개정 ID · 선택 입력
      - textbox "범위 단계 선택 비용행 개정 ID · 선택 입력": 9aaf95ae-47a9-4247-852a-2881e3e0c75f
      - text: 수요 단계 고정 TC 실행 ID
      - textbox "수요 단계 고정 TC 실행 ID"
      - text: 수요 단계 선택 비용행 개정 ID · 선택 입력
      - textbox "수요 단계 선택 비용행 개정 ID · 선택 입력"
      - text: 모델 구성 단계 고정 TC 실행 ID
      - textbox "모델 구성 단계 고정 TC 실행 ID"
      - text: 모델 구성 단계 선택 비용행 개정 ID · 선택 입력
      - textbox "모델 구성 단계 선택 비용행 개정 ID · 선택 입력"
      - text: 가격 단계 고정 TC 실행 ID
      - textbox "가격 단계 고정 TC 실행 ID"
      - text: 가격 단계 선택 비용행 개정 ID · 선택 입력
      - textbox "가격 단계 선택 비용행 개정 ID · 선택 입력"
      - text: 운영 단계 고정 TC 실행 ID
      - textbox "운영 단계 고정 TC 실행 ID"
      - text: 운영 단계 선택 비용행 개정 ID · 선택 입력
      - textbox "운영 단계 선택 비용행 개정 ID · 선택 입력"
      - text: 환율 단계 고정 TC 실행 ID
      - textbox "환율 단계 고정 TC 실행 ID"
      - text: 환율 단계 선택 비용행 개정 ID · 선택 입력
      - textbox "환율 단계 선택 비용행 개정 ID · 선택 입력"
      - text: 세금·크레딧 단계 고정 TC 실행 ID
      - textbox "세금·크레딧 단계 고정 TC 실행 ID"
      - text: 세금·크레딧 단계 선택 비용행 개정 ID · 선택 입력
      - textbox "세금·크레딧 단계 선택 비용행 개정 ID · 선택 입력"
    - button "반사실 고정 실행 현재 읽기 확인"
    - button "이전 고정 청구 범위 조회"
    - button "매핑의 고정 경제성 결과 조회" [disabled]
  - region "내부 자료 없는 합성 측정 계획":
    - heading "내부 자료 없는 합성 측정 계획" [level=2]
    - strong: 브라우저 시연 계획
    - paragraph: 내부 실적이 없어도 담당·첫 확인일·확인 임계값을 기록합니다. 서버 관측·승인·실현 ROI가 아닙니다.
    - text: 첫 확인일
    - textbox "첫 확인일"
    - text: 자료 담당 역할
    - textbox "자료 담당 역할"
    - text: 필수 품질 확인 임계값
    - textbox "필수 품질 확인 임계값"
    - text: 유효 결과당 최대 비용 임계값
    - textbox "유효 결과당 최대 비용 임계값"
    - button "합성 측정 계획 저장" [disabled]
  - region "서버 실적 확인·정정":
    - heading "서버 실적 확인·정정" [level=2]
    - strong: 합성 실적 · 서버 고정 개정
    - paragraph: 미리보기·검증·확정은 각각 저장 단계입니다. 정정은 새 import와 같은 dataset의 현재 개정·generation으로 저장합니다.
    - text: 실적 종류
    - combobox "실적 종류":
      - option "결과 완료" [selected]
      - option "품질 · 공동 판정"
      - option "공수 · 원단위 시간"
      - option "청구 · 위의 고정 합성 CSV 경로 이용" [disabled]
    - button "같은 종류의 합성 실적 예시 불러오기"
    - text: 실적 JSON 입력
    - textbox "실적 JSON 입력": "[{\"kind\":\"outcome\",\"evaluationStage\":\"joint_quality_slo\",\"sourceRecordKey\":\"cross-0\",\"serviceId\":\"00000000-0000-4000-8000-000000001001\",\"definitionRevisionId\":\"00000000-0000-4000-8000-000000001002\",\"populationId\":\"cohort-1\",\"period\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"occurredAt\":\"2026-10-31T00:00:00.000Z\",\"outcomeId\":\"cross-0\",\"attemptNo\":1,\"status\":\"accepted\",\"qualityPassed\":true,\"sloPassed\":true,\"jointBasis\":\"direct_joint\",\"acceptedDraft\":false}]"
    - text: 실적 코호트 ID
    - textbox "실적 코호트 ID": cohort-1
    - paragraph: 같은 업무·정의·기간·코호트의 확정 실적은 기존 dataset을 조회한 뒤 정정합니다.
    - text: 합성 실적 파일
    - button "합성 실적 파일"
    - paragraph: "선택 파일: 합성 실적 기본 파일 · 합성 JSON 실적 원천 · CSV parser 연결은 별도 검증 범위"
    - button "서버 실적 미리보기 저장"
    - button "서버 실적 검증" [disabled]
    - button "서버 실적 확정 확인" [disabled]
    - button "서버 import 반려" [disabled]
- alert
```

# Test source

```ts
  26  | }
  27  | async function save(page: Page, name: string, confirm: string) {
  28  |   await page.getByRole('button', { name, exact: true }).click()
  29  |   await page.getByRole('button', { name: confirm, exact: true }).click()
  30  | }
  31  | test('actuals: 실제 Next 고정 반사실 선택·CAS·정정·재방문·현재process 차단', async ({
  32  |   page,
  33  |   request,
  34  | }) => {
  35  |   test.setTimeout(600000)
  36  |   await mkdir(output, { recursive: true })
  37  |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  38  |   const writes: { path: string; key: string | null; body: unknown }[] = []
  39  |   page.on('request', (r) => {
  40  |     if (r.method() === 'POST' && r.url().includes('/billing-scope-mappings'))
  41  |       writes.push({
  42  |         path: new URL(r.url()).pathname,
  43  |         key: r.headers()['idempotency-key'] ?? null,
  44  |         body: r.postDataJSON(),
  45  |       })
  46  |   })
  47  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  48  |   const panel = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true })
  49  |   await expect(
  50  |     panel.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  51  |   ).toBeEnabled()
  52  |   await save(page, '청구 미리보기 저장 확인', '청구 단계 저장')
  53  |   await expect(panel.getByTestId('billing-import')).toContainText('previewed')
  54  |   await save(page, '청구 확정·정정 확인', '청구 단계 저장')
  55  |   await expect(panel.getByTestId('billing-import')).toContainText('confirmed')
  56  |   await panel.getByLabel('고정 TC 반사실 연결', { exact: true }).check()
  57  |   await panel.getByLabel('재현 고정 TC 실행 ID', { exact: true }).fill(seed.counterRunId)
  58  |   for (const factor of factors)
  59  |     await panel
  60  |       .getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true })
  61  |       .fill(seed.counterRunId)
  62  |   await panel
  63  |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  64  |     .fill('counter-shared-event')
  65  |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  66  |   await page.getByRole('button', { name: '청구 저장 취소', exact: true }).click()
  67  |   expect(writes).toHaveLength(0)
  68  |   await panel.getByRole('button', { name: '청구 비교 범위 고정 확인', exact: true }).click()
  69  |   await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click({ clickCount: 3 })
  70  |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 1')
  71  |   expect(writes).toHaveLength(1)
  72  |   const mappingId = await ref(page, 'billingMapping'),
  73  |     revisionId = await ref(page, 'billingMappingRevision')
  74  |   const original = await get<BillingMappingView>(
  75  |     request,
  76  |     `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  77  |   )
  78  |   expect(original.revision.schemaVersion).toBe(2)
  79  |   expect(original.revision.counterfactual?.steps.map((s) => s.factor)).toEqual([
  80  |     'scope',
  81  |     'demand',
  82  |     'model_mix',
  83  |     'price',
  84  |     'operations',
  85  |     'fx',
  86  |     'tax_credits',
  87  |   ])
  88  |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  89  |   await expect(panel.getByTestId('billing-comparison')).toContainText('비용 차이 0 USD')
  90  |   await expect(panel.getByTestId('billing-variance-known')).toBeVisible()
  91  |   const counts = (await stats(request)).counts
  92  |   await page.reload()
  93  |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
  94  |     seed.counterRunId,
  95  |   )
  96  |   expect((await stats(request)).counts).toEqual(counts)
  97  |   await page.goto('/enterprise/synthetic-server/screens/resources')
  98  |   await page.goBack()
  99  |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toHaveValue(
  100 |     seed.counterRunId,
  101 |   )
  102 |   // 정정 초안은 미선택 suffix를 명시하고 새 개정만 만든다.
  103 |   await save(page, '청구 미리보기 저장 확인', '청구 단계 저장')
  104 |   await panel
  105 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  106 |     .fill('counter-shared-event')
  107 |   for (const factor of factors.slice(1)) {
  108 |     await panel.getByLabel(factor + ' 단계 고정 TC 실행 ID', { exact: true }).fill('')
  109 |     await panel
  110 |       .getByLabel(factor + ' 단계 선택 비용행 개정 ID · 선택 입력', { exact: true })
  111 |       .fill('')
  112 |   }
  113 |   await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  114 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
  115 |   const historicalMapping = await get<BillingMappingView>(
  116 |     request,
  117 |     `billing-scope-mappings/${mappingId}?dataMode=demo&revisionId=${revisionId}`,
  118 |   )
  119 |   expect(historicalMapping.revision).toEqual(original.revision)
  120 |   expect(historicalMapping.generation).toBe(2)
  121 |   await panel.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  122 |   await expect(panel.getByTestId('billing-comparison')).toContainText('미산정')
  123 |   await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.wrongRunId)
  124 |   await save(page, '청구 비교 범위 새 개정 확인', '청구 단계 저장')
  125 |   await expect(panel.getByRole('alert')).toContainText('COMPARISON_SCOPE_MISMATCH · HTTP 422')
> 126 |   await expect(panel.getByTestId('billing-mapping')).toContainText('generation 2')
      |                                                      ^ Error: expect(locator).toContainText(expected) failed
  127 |   expect((await stats(request)).counts.billing_mapping_revisions).toBe(2)
  128 |   await panel.getByLabel('범위 단계 고정 TC 실행 ID', { exact: true }).fill(seed.counterRunId)
  129 |   const comparison = await (
  130 |     await request.get(
  131 |       base +
  132 |         `/billing-scope-comparisons?dataMode=demo&mappingRevisionId=${revisionId}&join=cost_only`,
  133 |       { headers },
  134 |     )
  135 |   ).json()
  136 |   const sourceId = comparison.lineage.sources[0].source.id
  137 |   await request.post('/__ui-fixture/billing-control', {
  138 |     headers,
  139 |     data: { sourceId, process: 'denied' },
  140 |   })
  141 |   const replay = await request.post(writes[0]!.path, {
  142 |     headers: { ...headers, Origin: 'http://localhost:3192', 'Idempotency-Key': writes[0]!.key! },
  143 |     data: writes[0]!.body,
  144 |   })
  145 |   expect(replay.status(), await replay.text()).toBe(403)
  146 |   await page.setViewportSize({ width: 390, height: 844 })
  147 |   await expect(panel.getByLabel('재현 고정 TC 실행 ID', { exact: true })).toBeVisible()
  148 |   await page.screenshot({ path: resolve(output, 'actuals-mobile.png'), fullPage: true })
  149 |   await writeFile(
  150 |     resolve(output, 'actuals-evidence.json'),
  151 |     JSON.stringify(
  152 |       {
  153 |         seed,
  154 |         original,
  155 |         comparison,
  156 |         writes,
  157 |         processReplayStatus: replay.status(),
  158 |         stats: await stats(request),
  159 |       },
  160 |       null,
  161 |       2,
  162 |     ),
  163 |   )
  164 | })
  165 | test('resources: 실제 Next 3M 공유 원천→.6/.3 배부→native TC·CSV·정정·모바일', async ({
  166 |   page,
  167 |   request,
  168 | }) => {
  169 |   test.setTimeout(600000)
  170 |   await mkdir(output, { recursive: true })
  171 |   const seed = await (await request.get('/__ui-fixture/counter-shared-seed')).json()
  172 |   const nativeWrites: { path: string; key: string | null; body: unknown }[] = []
  173 |   page.on('request', (r) => {
  174 |     if (r.method() === 'POST' && new URL(r.url()).pathname === base + '/shared-resource-ledgers')
  175 |       nativeWrites.push({
  176 |         path: new URL(r.url()).pathname,
  177 |         key: r.headers()['idempotency-key'] ?? null,
  178 |         body: r.postDataJSON(),
  179 |       })
  180 |   })
  181 |   await page.goto('/enterprise/synthetic-server/screens/resources')
  182 |   const resource = page.getByRole('region', { name: '서버 공유 자원', exact: true })
  183 |   await expect(
  184 |     resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }),
  185 |   ).toBeEnabled()
  186 |   await resource.getByRole('button', { name: '공유 원천 비용 행 추가', exact: true }).click()
  187 |   await resource.getByLabel('공유 원천 금액 · 1', { exact: true }).fill('3000000')
  188 |   await resource.getByRole('button', { name: '서버 자원 개정 저장', exact: true }).click()
  189 |   await expect(resource.getByTestId('investment-revision')).toContainText('세대 1')
  190 |   await resource
  191 |     .getByRole('combobox', { name: '배부 업무 A 고정 개정', exact: true })
  192 |     .selectOption(seed.firstServiceRevisionId)
  193 |   await resource
  194 |     .getByRole('combobox', { name: '배부 업무 B 고정 개정', exact: true })
  195 |     .selectOption(seed.secondServiceRevisionId)
  196 |   await resource.getByLabel('배부 비율 · 업무 B', { exact: true }).fill('0.3')
  197 |   await resource.getByRole('button', { name: '공유 비용 배부 개정 저장', exact: true }).click()
  198 |   await expect(resource.getByTestId('allocation-revision')).toContainText('세대 1')
  199 |   const poolId = await ref(page, 'resource'),
  200 |     allocationId = await ref(page, `allocationRevision-${poolId}`)
  201 |   const boundary = await (
  202 |     await request.post('/__ui-fixture/shared-boundary', {
  203 |       headers,
  204 |       data: { allocationRevisionId: allocationId },
  205 |     })
  206 |   ).json()
  207 |   const native = page.getByRole('region', { name: '공유 배부 native 원장·새 TC', exact: true })
  208 |   await native
  209 |     .getByLabel('공유 원장 고정 비용 경계 ID', { exact: true })
  210 |     .fill(boundary.boundaryRevisionId)
  211 |   await native.getByRole('button', { name: '공유 배부 native 원장 미리보기', exact: true }).click()
  212 |   await expect(native.getByTestId('shared-resource-original')).toContainText('3,000,000 KRW')
  213 |   await expect(native.getByTestId('shared-resource-unallocated')).toContainText('300,000 KRW')
  214 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  215 |   await page.getByRole('button', { name: '공유 배부 저장 취소', exact: true }).click()
  216 |   expect(nativeWrites).toHaveLength(0)
  217 |   const before = (await stats(request)).counts
  218 |   await native.getByRole('button', { name: '공유 배부 원장 고정 확인', exact: true }).click()
  219 |   await page
  220 |     .getByRole('button', { name: '공유 배부 서버 저장', exact: true })
  221 |     .click({ clickCount: 3 })
  222 |   await expect(native.getByTestId('shared-native-ledger')).toContainText('현재 선택과 일치')
  223 |   expect(
  224 |     (await stats(request)).journal.filter(
  225 |       (r: { method: string; path: string }) =>
  226 |         r.method === 'POST' && r.path === base + '/shared-resource-ledgers',
```