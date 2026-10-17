# DWI-33·34 실행 후 비교와 가치 확인의 최소 계약

2026-10-11 읽기 전용 조사와 담당 간 조율 결과입니다. 이 문서는 구현 완료 증거가 아닙니다. 현재 0074와 지급 분류 소스는 수정하지 않았습니다. 제품 변경은 앞선 승인·분류 통합을 마친 뒤 진행합니다. 후속 0075는 DWI-33·34 백엔드에 예약했으며 실제 테이블·범위는 구현 전에 확정합니다.

## 기존 코드의 재사용과 남은 연결

| 책임 | 재사용할 실제 코드 | 남은 부분 |
| --- | --- | --- |
| 비용 비교 | `actuals-comparison.ts`의 `compareActualCost`, 기존 `billing-scope-comparison.ts` | 실행 시점·적용 범위·동일 cohort를 원래 계획과 별도 조정 기준·실적 원장에 연결한 고정 packet이 없습니다. |
| 결과·품질 | `measurement-dataset.ts`, `measurement.ts`, `EnterpriseMeasurementRepository`, 정상 measurement import API | 고정 dataset은 이미 모집단·cohort·완결·부분 범위·관측 종료 시각을 보존합니다. 실행 계획과 특정 비교를 연결하는 책임이 없습니다. |
| 공수 | `LaborMeasurement`, `laborTimeChange`, 운영 모델의 고정 노무 dataset | 같은 기간·cohort·역할·단위의 계획 대비 실적 연결과 부분 누락 상태가 필요합니다. 시간 감소를 현금 감소로 바꾸지 않습니다. |
| 실행 증거 | `ManageDecisionExecution`, 불변 `execution_observation` v1 | `partial`와 설명문에는 적용 비율이 없습니다. 적용 대상·실제 적용 수·시점·관측 자료를 별도 고정 문서로 결합해야 합니다. |
| 가치·검토 | `realized-value.ts`, `EvaluateEconomicValue`, `Observations.revise/read`, 기존 관측 API | 합성 재무 확정 거부와 명시된 주장 집합의 중복 대사는 있습니다. 안건·비교·cohort에 대한 귀속 등록과 여러 안건에 걸친 동일 효과 확인은 없습니다. |
| 재배치 | `validateRedeploymentPlan`, `EnterpriseOperations`, 기존 operating 저장소 | 단계와 원천 공수의 중복 배정 방어를 재사용합니다. 실제 운영 proof는 현재 `observed`·비합성만 허용하므로 demo proof를 고객 실적으로 승격하지 않습니다. |
| 검토 조건 | `evaluateReviewCondition`, `ManageDecisionWorkSignals.capture` | `DrizzleObservationReferenceReader.reviewData`는 현재 완료 건수·유효 결과와 근거 상태만 연결합니다. 실행 비교의 cost/labor/quality sample은 실제 미연결입니다. |

Graft MCP의 해당 파일 API 조회는 `no definitions indexed`를 반환했습니다. 통합 폴더의 실제 소스와 `rg` 결과로 위 책임을 확인했습니다. 다른 checkout의 그래프 결과를 구현 상태로 사용하지 않았습니다.

## DWI-33의 고정 비교 문서

새 문서는 원래 선택·평가를 보존하면서 비교 가능한 범위를 별도로 고정합니다. 조회에서 실행 설명문을 읽어 비율을 추정하거나 원래 계획의 비용·기간을 덮어쓰지 않습니다.

최소 입력은 다음 고정 참조입니다.

- 조직·mode·안건 개정·선택 사건·원래 평가와 지문입니다.
- 실행 계획 개정과 실행 관측 개정·hash입니다. 실제 적용 시각과 적용 수·대상 수는 합성 원천의 명시적 고정 자료에서 받습니다. `partial`나 `applied`라는 상태만으로 비율을 만들지 않습니다.
- 비교 기간·시간대·population/cohort·결과 단위와 정의·닫힘·관측 종료 시각입니다.
- 원래 계획 원장/TCA 결과와 별도 조정 기준 원장/TCA 결과입니다. 실제 적용 기간·수요·비율을 반영하는 조정 자료는 기존 정상 계산 API로 별도 작성합니다. 전체 TCA를 일수나 적용 비율로 일괄 곱하지 않습니다. 약정·고정 비용·선납과 소비 비용은 기존 인식 규칙을 유지합니다.
- 실적 원장과 표현 종류·완전성, 결과/품질 dataset, 공수 dataset의 명시 revision·hash입니다. 아직 도착하지 않은 자료는 `null`과 이유로 보존합니다.
- 원천 event/command key, 정책 버전, 자료의 관측 시각과 수집 시각, 합성 의존과 현재 권리를 확인할 원천 참조입니다.

`OutcomeDefinitionRevision` 자체가 기간과 모집단에 묶여 있습니다. 다른 기간의 dataset에 같은 definition ID를 억지로 넣으면 기존 검증을 위반합니다. 최소 구현은 같은 관측 기간·cohort에 맞춘 조정 기준과 실적의 정의를 명시적으로 고정합니다. 서로 다른 역사적 기간을 직접 비교하려면 결과 정의의 의미 일치 정책도 별도 근거로 고정해야 합니다. 이를 자동으로 같다고 간주하지 않습니다.

원가 비교에는 현재 `compareActualCost`의 동일 범위·통화·인식 기준·기간, 표현 혼합과 경제 사건 중복 방어를 그대로 사용합니다. 결과에는 `summarizeOutcomeMeasurements`, 공수에는 역할·단위·cohort를 검증한 노무 행과 `laborTimeChange`를 재사용합니다. 각 축은 독립적으로 calculated/unknown과 제한 사유를 제공합니다. 청구가 늦어도 이미 있는 공수·품질을 지우지 않으며 누락 비용을 0원으로 표시하지 않습니다.

새 비교 POST는 원천 pin을 hydrate하고 검증한 뒤 결과를 계산해 불변 문서에 저장합니다. GET은 저장 결과와 현재 제한을 투영합니다. 같은 입력을 다시 읽을 때 임의로 최신 dataset이나 원장을 주입하지 않습니다. 실행 증거의 정정·실패·롤백이 비교 범위를 무효화하면 현재 제한을 별도로 제공합니다. 롤백을 가로지르는 기간의 결과를 일괄 비례 배분하지 않습니다.

후속 최소 API 제안입니다. 아직 구현한 경로는 아닙니다.

- POST `/decision-cases/:caseId/follow-up-comparisons`: 합성 feed가 위 고정 참조를 저장합니다. 금액·결과 건수·노무 시간을 별도로 수동 재입력하는 화면은 만들지 않습니다.
- GET 같은 경로: 정확한 선택/평가에 속한 비교 후보의 ID·시각·hash·자료 상태를 제공합니다.
- GET `/follow-up-comparisons/:comparisonId`: 같은 비교 원문과 고정 결과를 제공합니다.
- D04 GET `/views/decision-cases/:caseId/follow-up`: 기존 계획의 `decisionRecordId`를 유지하고 선택적 `comparisonId`로 같은 자료를 복원합니다. 미선택·미실행·부분·실패·롤백·누락을 구분합니다.

소유 파일 제안은 `domain/enterprise/decision-followup-comparison.ts`, DTO/port/관리 use-case와 기존 observations·execution reader의 최소 연결입니다. 저장은 비교 문서 하나의 append와 고정 참조 대사를 우선합니다. 0075의 실제 스키마는 현재 통합 검증 이후 확정합니다. 기존 순수 엔진·보관 artifact·옛 관측 형식은 수정하지 않습니다.

## DWI-24와 공유할 sample 계약

DWI-33/34 담당과 DWI-24 담당이 읽기 전용으로 조율했습니다. 비교 산술은 consumer에서 다시 계산하지 않습니다. 비교가 저장한 지표와 검증 결과만 다음 계약으로 전달합니다.

`comparisonId/hash`, `metric`, `value:string|null`, `unit`, `period`, `cohort/population/정의 pin`, `status/reasonCodes`, `실행 계획·관측·적용 범위 pin`, `syntheticDependency`, 현재 read/process 권리를 확인할 원천 참조가 필요합니다. consumer는 calculated이며 monitor target·조건·정책의 cohort/period/unit에 맞는 값만 기존 `evaluateReviewCondition`에 전달합니다. partial/unknown·cohort 불일치는 undetermined입니다. 영향이 크다는 임의 판단으로 severity를 major로 올리지 않습니다.

시각과 중복 키는 다음처럼 분리합니다.

- `observedAt`은 자료의 실제 관측 시각입니다. cost는 고정 실제 원천 fact의 `observedAt`, 결과·노무는 해당 고정 dataset의 관측 종료 시각을 근거로 합니다. 자료에 신뢰할 관측 시각이 없으면 unknown이며 조회·문서 수집 시각으로 채우지 않습니다.
- `generatedAt/createdAt`은 비교 결과의 생성·수집 시각입니다. 실행의 실제 적용 시각과도 구분합니다.
- `economicSampleKey`는 지표·실제 관측 범위·실적 원천 ID/hash·cohort 관측 종료·원천 event key로 정합니다. 새 comparison ID나 생성·조회 시각은 이 키를 바꾸지 않습니다. 기준안이 바뀌어도 동일 실적의 신선성이 갱신된 것으로 취급하지 않습니다.
- producer command/event pin은 명령 재전송을 막는 별도 키입니다. 같은 자료를 새 문서로 다시 저장해 정상 24시간의 새 관측 증거를 만들 수 없습니다. 과거에 닫힌 기간의 값이 현재 monitor window에 맞는지도 판정해야 합니다.

monitor target/condition/policy와 기존 발생 원인은 고정합니다. 새 comparison을 `causeRevisionId`로 치환해 매번 새 안건을 만들지 않습니다. 새 sample ID/hash는 별도 발생 근거로 보존합니다. 명시 비교 저장 또는 실제 자료 확정 명령의 같은 transaction hook, 또는 durable event consumer가 캡처를 수행합니다. GET의 쓰기는 0건입니다.

## DWI-34의 가치 귀속과 후속 검토

운영 시간 확보, 계획·배정·실행·관측의 재배치, 현금 감소, 잠재 인력 가치와 재무 확인을 분리합니다. 합성 dataset의 import 확인은 실제 고객 관측이나 재무 확정을 뜻하지 않습니다. `ValueClaimRevision`과 기존 검토 전이를 재사용하고 demo/합성/잠재 인력의 finance_confirmed 요청은 기존 방어 규칙으로 거부합니다.

새로 필요한 최소 책임은 비교 문서와 기존 가치 주장 revision의 귀속 연결입니다. 안건마다 새 임의 effect key를 만들지 않고 같은 원천 성과·cohort·기간에서 공유할 효과 key를 고정합니다. 대표 귀속과 제외를 명시하고 같은 효과를 여러 안건의 편익으로 더하지 않습니다. D04 한 화면이 선택한 주장 집합만 검사해서 전역 중복을 놓치지 않도록 같은 효과의 다른 현재 귀속도 조회·권한 검사해야 합니다. 실제 저장 구조는 비교 문서와 함께 0075 범위에서 협의합니다.

후속 조건은 기존 `ReviewConditionRevision`·`ReviewSignalRevision`과 source·policy key를 재사용합니다. DWI-24의 typed sample reader가 cost/labor/quality를 공급하고 한 원천·관측 revision·정책에 대한 반복 캡처는 기존 작업과 발생 이력을 재사용합니다. 조건 도달만으로 새 선택·투자 승인·재무 확정을 만들지 않습니다. 사용자가 D01 후속 검토에서 새 안건으로 이동해도 이전 결정·관측·비교를 보존합니다.

## 구현 때 먼저 만들 시험

신규 파일은 제안이며 아직 작성·실행하지 않았습니다.

| 시험 파일 제안 | 필요한 반례 |
| --- | --- |
| `test/unit/domain/enterprise/decision-followup-cohort.test.ts` | 한 달 지연·중간 부분 적용·명시 수요 변화·모집단 변경·같은 결과 정의의 기간 불일치·다른 통화/원가 표현·청구 지연·공수 누락·롤백 구간·정정 증거입니다. 원래 계획 불변과 축별 unknown을 검사합니다. |
| `test/unit/application/enterprise/decision-followup-comparison.test.ts` | 고정 참조/hash·현재 read/process 회수·새 snapshot의 시각·GET 0write·새 dataset의 임의 latest 주입 거부·같은 실적의 새 comparison 저장이 sample 신선성을 갱신하지 않는 경우입니다. |
| `test/integration/http/enterprise/decision-followup-comparisons.test.ts` | 합성 feed의 정상 source→import 확인→실행 증거→별도 비교 저장→후보/명시 pin→새로고침·입력 충돌·잘못된 범위·멱등·감사 rollback·현재 권리 회수입니다. |
| `test/unit/domain/enterprise/decision-value-followup.test.ts` | 합성 잠재 가치를 finance_confirmed로 요청·같은 성과의 여러 안건 귀속·재배치 단계 합산·불완전 비용/관측·동일 정책의 반복 조건 도달입니다. |
| `test/integration/http/enterprise/decision-value-followup.test.ts` | 기존 가치 검토 API의 상태·권한, 귀속 등록의 중복 제한과 원문 보존, 동일 비교 sample의 작업 중복 방지, D01로 전달할 고정 후속 참조입니다. |

기존 회귀 파일은 `observation-economics.test.ts`, `measurement.test.ts`, `redeployment-plan.test.ts`, `decision-execution-plan.test.ts`, `enterprise-observations.test.ts`, `enterprise/decision-execution-plans.test.ts`, `enterprise/acceptance-observation-followup.test.ts`, `enterprise/observation-cross-workflows.test.ts`, `enterprise/decision-work-signal-store.test.ts`, `enterprise/observation-economic-evaluation.test.ts`, `enterprise/measurement-repository.test.ts`, `billing-actuals.test.ts`를 우선합니다. 실제 SQL 시험은 fixture와 migration을 고정한 뒤 다른 담당과 직렬로 실행합니다.

이 조사에서는 시험과 migration·제품 코드를 실행하거나 변경하지 않았습니다. 고객 연결·운영 DB·push·배포도 수행하지 않았습니다. 전체 DWI-33/34 완료로 표시하지 않습니다.
