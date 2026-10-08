# 공급자 P01~P06 전체 oracle 후속 독립검증

제품 기준선은 `6ce5a8d612d54b3ffd58130df6550f7328a1b3ac`입니다. `acceptance-task-map.csv`의 원문 oracle를 `05-current-delivery-scope.md`와 대사했습니다. 현재05는 공개 고정자료와 현실적인 합성 입력의 산술·저장·상태·권한 검증을 요구합니다. CUSTOMER-01~05 보류는 이번 합성 반례의 면제 사유가 아닙니다.

전체 기준 판정은 **PASS 0 / PARTIAL 4 / FAIL 2 / UNRUN 0**입니다. owning 시험은 **8개 중 PASS 6 / FAIL 2**, exit 1입니다. GAP를 증명하는 시험의 PASS는 기준 전체의 PASS가 아닙니다. 제품·공통 fixture·schema·migration·공식 원장·기존 42개 파일을 수정하지 않았습니다.

| 기준 | 원문 concrete_oracle                                                                          | 판정    | 확인한 실제 경로와 남은 차이                                                                                                                                                                                                                      |
| ---- | --------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01  | 같은 GPU 이름이라도 공급자·지역·SKU가 다른 상품은 서로 다른 대안과 가격 개정을 갖는다.        | PARTIAL | 실제 AWS us-east-1 / AWS ap-northeast-1 / Azure koreacentral H100 가격을 다른 대안 ID로 저장·읽었다. 독립 ProviderOfferingRevision/priceRevisionIds 모델과 영속화 경로는 없다.                                                                    |
| P02  | 평가 적용과 기술 측정 적용이 별도 상태로 저장되고 한 상태 변경이 다른 상태를 승격하지 않는다. | PARTIAL | 실제 DB 적용 target 제약에 provider_offering이 없고 저장 schema는 assessmentApplicability/technicalMeasurementApplicability를 거절한다. 두 상태 변경 독립성은 실행할 제품 계약이 없다.                                                            |
| P03  | 평가 없는 공급자는 미확인이며 0점·최하 등급·자동 최하 순위가 생성되지 않는다.                 | PARTIAL | 실제 공급자형 대안 저장·preview에서 grade/score/rank가 없고 qualityRatio는 null이다. 이는 명시적 공급자 평가 unknown 모델이 있다는 증거가 아니다. 공급자 평가 상태와 그 순위 처리 경로는 없다.                                                    |
| P04  | 지원 포함 범위가 다른 두 견적은 공통 범위 확인 전 완전한 동일 총액 순위가 없다.               | FAIL    | full_tca 입력에 서로 다른 지원 포함 조건을 보존해도 비교 허용 gate가 fullTca=true를 부여했다. 실제 순위 출력은 구현되어 있지 않다. 이번 실패는 완전 비용 비교 허용 gate의 위반이며 생성된 순위를 관측했다는 주장이 아니다.                        |
| P05  | 공개 계산기 기본값은 참고·가정이며 실제 공급자 견적 또는 체결 계약 상태로 등록되지 않는다.    | FAIL    | 공개 calculator를 흉내 낸 합성 fixture만 근거로 customer형 로컬 reviseContract가 quote를 저장·읽었다. hypothesis 저장과 executed 거절은 양성 대조군에서 통과했다.                                                                                 |
| P06  | 공급자 평가 갱신 후 기존 실행·승인의 가격·금액·해시가 동일하고 새 평가는 새 근거를 고정한다.  | PARTIAL | 실제 preview→freeze→select→readEvaluation은 동작했다. manifest에 독립 priceRevisionIds/operationalAssessmentRevisionIds가 없고 선택은 승인이 아니다. editorial assessment 변경 및 과거 승인/신규 평가 고정 전체 oracle를 실행할 제품 계약이 없다. |

## P04 RED의 입력과 실제 값

`test/support/enterprise-evidence-provider-full-oracle.ts`의 `providerSupportCase`는 기존 타입에 맞는 실제 `AlternativeRevision`을 만든다. 두 대안 모두 `costCoverage=full_tca`, 비용 경계·결과 정의·요구 개정 존재, 비용 calculated, missingCostFields=[]이다. 원래 지원 포함 범위를 동일하게 정규화하지 않고 assumptions의 `supportPlan`과 `includedServiceIds`에 보존했다. 비용은 각각 **99,440,000 KRW / 124,972,000 KRW**이며 원문 입력과 계산 문서는 로그의 `P04_RED_ACTUAL`에 있다.

동일한 business-hours 지원 조건의 양성 대조군에서는 두 후보의 fullTca=true를 확인했다. 반례는 business-hours-support included / 24x7-support included와 각각의 포함 서비스 목록이 다르다. 기대는 둘째 대안의 fullTca=false이며 실제는 **fullTca=true, directCostComparison=true, comparability=assumed, differences=[]**다. 첫 RED assertion에서 실패했으므로 뒤의 directCostComparison=false assertion은 도달하지 않았다.

실제 경로는 application `evaluateDecision` → domain `evaluateDecisionCase`다. `src/domain/enterprise/decision-evaluation.ts:89`의 비교 함수는 지원 조건을 검사하지 않고 `:285`에서 일반 full_tca 완전성과 비교 상태만으로 허용한다. 전용 supportPlan 타입/ProviderOffering 모델이 없어 지원 입력은 generic assumptions에 보존된다. 이 한계를 숨기거나 전용 공급상품 비교 기능이 존재한다고 판정하지 않았다.

## P05 RED의 입력과 실제 값

`createInvestmentFixture('USD','customer')`를 사용한 격리 PGlite에서 실제 capability·UoW·도메인 검증·Drizzle repository·DB read 경로를 실행했다. calculator 예시는 fixtureId=`synthetic-calculator-default-v1`, sourceKind=`synthetic_fixture`, syntheticDependency=true, 예시 금액 **99,440 USD**다. 공개 가격 파일이나 실제 calculator 수입으로 가장하지 않았다. 계약 입력의 유일한 근거는 public/synthetic_fixture이고 조직 공급자 견적 근거가 없다.

기대는 quote 승격 거절 또는 hypothesis 유지다. 제품은 **dataMode=customer, status=quote, executedAt=null**인 개정을 저장하고 동일하게 읽었다. 실제 개정 ID와 payloadHash는 JSON 및 `P05_RED_ACTUAL` 로그에 있다. 예시 금액은 원천 시나리오에 보존했으며 paymentEvents=[]이므로 해당 금액의 계약 현금 흐름 저장까지 주장하지 않는다. 실제 고객 연결이나 실제 고객 견적은 사용하지 않았다.

양성 대조군은 같은 참고 근거의 hypothesis 저장을 허용하고 executed 시도를 거절했다. 실패 후 계약 개정 수는 한 개 증가, 현금 사건은 0개였다. `commercial-contract.ts:38`는 quote를 허용하되 `:47`의 조직 계약 근거 요구는 executed에만 적용한다. `enterprise-commercial-contract-repository.ts:63`의 실제 근거 검증 분기를 public-only quote가 통과하지 않고 `:130`에서 빈 binding으로 저장한다.

## 고정 자료와 실행 증거

공개 입력은 수정하지 않은 `src/infrastructure/reference-data/gpu-prices/2026-10.json`이다. H100의 AWS us-east-1 6.88 USD/GPU-hour, AWS ap-northeast-1 8.6, Azure koreacentral 16.5915를 선택했다. **46,720 GPU-hour**는 명시적인 합성 사용량이며 고객 사용량이 아니다. 저장된 일반 대안이 syntheticDependency=false를 반환해도 이를 실제 고객 관측으로 분류하지 않았다. 실제 공개 154행 벤치마크 검증은 기존 V2 파일에 보존하며 이번 공급자 시험은 가격 파일을 실제로 읽고 고객 모양 입력만 합성한다.

- owning 명령: `pnpm exec vitest run --project db test/integration/db/enterprise/evidence-provider-full-oracle.test.ts --reporter verbose`
- 보존 wrapper: PowerShell `2>&1 | Tee-Object -FilePath .data/evidence-acceptance-v1-v2-followup/provider/owning-test-red.log; exit $LASTEXITCODE`
- 결과: Vitest 5.0.2, 8개 중 6 PASS/2 FAIL, exit 1, 13.26초, 시작 12:18:26.
- Node v22.20.0 / pnpm 10.29.2. 실제 PGlite와 제품 domain/application/repository를 사용했고 네트워크·provider API·모델 호출·실제 고객 원문은 사용하지 않았다.
- scoped ESLint: 신규 TS 두 파일, exit 0. scoped Prettier: 소유 파일 4개, 최종 결과는 JSON의 verification에 기록한다.
- 전체 typecheck/arch는 부모 통합 소유다. API/브라우저/실제 순위/실제 고객 E2E는 이 실행에서 검증하지 않았다.

`provider-findings.json`에는 원문 criterion 행, exact expected/actual, 실제 관측 snapshot, 입력·소스·시험·실행 로그 SHA-256, 명령·상태·남은 차이를 고정한다. 두 RED는 완화하거나 skip하지 않았다. P01/P02/P03/P06의 모델 공백과 P04/P05 결함을 해소한 뒤 전체 oracle를 다시 검증해야 한다.

## 제안 계약 patch와 반례의 의미

이 절은 구현 제안이며 제품을 수정한 결과가 아니다. 재현 RED를 그대로 유지한 채 부모가 제품 수정을 조율한다.

- P01/P02/P03: ProviderOfferingRevision에 provider·region·SKU·supportPlan·includedServiceIds·독립 priceRevisionIds를 고정하고, 운영 평가와 기술 측정의 적용 개정·상태·사유를 따로 저장한다. 평가 없음은 명시적 unknown으로 반환하며 점수/최하 순위를 만들지 않는다.
- P04: 공급상품의 지원/포함서비스를 typed scope로 받아 공통 비용 범위가 검토·확인되지 않으면 conditions_differ 또는 scope unknown을 반환하고 fullTca 허용을 막는다. 임의 문자열만 같다고 완전 비용 범위를 확인한 것으로 취급하지 않는다. 부분 직접 비용 비교와 완전 총액 비교의 허용을 구분한다. 이번 입력의 support는 고객 상담 업무의 인건비가 아니라 공급자의 기술 지원 계약 조건이고, includedServiceIds는 GPU·storage 및 해당 지원 패키지의 포함 목록이다.
- P05: quote 상태에 별도 고정 공급자 견적 근거와 그 검토 상태를 요구한다. 공개 calculator/user_assumption/synthetic_fixture만 있으면 hypothesis를 유지하거나 명시적 검증 오류를 반환한다. executed의 기존 엄격한 근거 요건은 보존한다. 합성 시연 견적은 실제견적 상태와 구분되는 계약으로 다룬다.
- P06: operational assessment를 append-only 개정으로 저장하고 고정 실행/승인 manifest에 상품·독립가격·적용관계·평가 개정 ID/hash를 포함한다. 새 editorial assessment 채택으로 새 실행을 만들되 과거 실행/승인 금액·hash는 갱신하지 않는다.

P04 비용 단위는 2026-09 기간의 KRW이며 두 후보에 동일한 기간·통화·업무 결과 10,000 item·assumed 품질/SLO·7,200 human-minute·비용경계를 적용했다. 금액은 합성 입력이다. 공급자 지원 범위만 서로 다르게 선언하고 실제 제품 evaluator에 전달했다. GPU-hour나 공개 단가로 변환된 실견적이라고 표시하지 않는다.

P05의 status는 문서와 제품 도메인에서 가정/견적/체결 상태를 구분한다. `docs/design/tca-clustermax/03-provider-comparison.md` §5는 계약 문서가 없으면 ‘공시 기반 비용 추정’이라 부르고 “공식 계산기의 기본 금액을 시장 견적으로 저장하지 않는다”고 요구한다. `docs/design/enterprise-ai-economics/02-domain-and-state.md` §6의 CommercialContractRevision은 실제 또는 가정한 구매 조건을 상태와 근거 개정으로 구분한다. 따라서 이번 RED는 견적 상태의 근거 분류 누락이고, 실제 체결이나 지급이 발생했다는 주장이 아니다.
