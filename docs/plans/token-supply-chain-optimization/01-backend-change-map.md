# Token Supply Chain 백엔드 변경 지도

작성일은 2026-10-13입니다. **모두 planned입니다.** [범위 원본](../../design/token-supply-chain-optimization/scope-decisions.json), [05](../../design/token-supply-chain-optimization/05-api-storage-state-security.md)의 개정 2·64개 기준을 파일에 연결합니다.

핵심9·HTTP4·기존 X01을 유지합니다. 검증 운영/DAG/curve/튜닝/scheduler/minimax와 조건부 원천·고객/키 활성화는 제외합니다. 합성 회사·고정 공개 참조와 24GiB·증거/미커밋·ZIP을 보존합니다.

## 1. 조사에서 확인한 구현 경계

Graft는 NO GRAPH/wiring sync를 함께 반환했고 job은 미색인이었습니다. 빌드하지 않고 실제 파일을 판단 원본으로 읽었습니다.

- 기존 requirement HTTP/저장/감사는 존재합니다. quality binding은 정의 key 매핑이며 결과 동등성은 새 확장입니다.
- N01은 exempt POST+readSnapshot(read only·쓰기 포트 없음)을 재사용합니다.
- job normalize/sameRequest/latest/SQL 재현은 evaluationRunId 필수입니다. 초안 union이 필요하고 entity schemaVersion=2와 result format.version=1은 다릅니다.
- workflow의 evaluation은 nullable입니다. schema1·평가 format/engine CHECK는 §5에서 대조합니다.
- 고정 InferenceX 표본 reader는 rights=unconfirmed입니다. 이를 권리 완료로 승격하지 않습니다.

## 2. 경로 표기와 현존 파일

경로는 저장소 루트 기준 별칭으로 표기합니다. **제안** 파일은 아직 없습니다.

| 별칭 | 경로 |
| --- | --- |
| A / AU / AP / AD | src/application/enterprise / 그 아래 use-cases / ports / dtos |
| D | src/domain/enterprise |
| P | src/infrastructure/persistence |
| H | src/infrastructure/http/routes |
| R | src/infrastructure/db/repositories |
| S | src/infrastructure/db/schema |
| I | src/infrastructure/enterprise |
| C | src/infrastructure/api-client |
| T | test |
| TH / TD / TA | test/integration/http/enterprise / test/integration/db/enterprise / test/integration/application/enterprise |
| TI / TU / TE | test/unit/infrastructure / test/unit/application/enterprise / test/unit/domain/enterprise |

| 책임 | 실제 파일·호출 연결 |
| --- | --- |
| API 진입/구성 | src/infrastructure/config/server-container.ts → H/enterprise-composition.ts의 enterpriseDependencies → route factory. 여기서 의존성을 조립합니다. |
| 안건/대안 | D/decision-case.ts·alternative.ts → AU/decisions.ts → AP/decision-case-repository.ts → R/decision-case-repository.ts → S/enterprise-decisions.ts. case/child CAS 저장입니다. |
| 요구/측정 | D/workload-requirement.ts·outcome-definition.ts·measurement-dataset.ts → AU/service-outcomes.ts → AP/measurement-repository.ts → R/enterprise-measurement-repository.ts → S/enterprise-measurements.ts, codec P/enterprise-measurement-schema.ts. |
| 품질 근거 | AD/decision-service-quality-binding.ts·AP/decision-service-quality-bindings.ts·AU/decision-service-quality-bindings.ts 및 hydrate-decision-service-quality.ts → P/decision-service-quality-binding-schema.ts → R/decision-service-quality-binding-repository.ts. 정의 매핑을 보존합니다. |
| 공개 근거 | AP/public-source-profiles.ts·public-gpu-cost-access.ts·public-fixed-fx.ts, I/public-gpu-cost-access.ts·fixed-public-observation-reader.ts. 성능은 src/application/reference-data/model-performance-snapshot.ts와 src/infrastructure/reference-data/model-performance-snapshot-schema.ts·published-model-performance-repository.ts를 사용합니다. |
| job 실행 | D/analysis-job.ts → AP/decision-analysis-executor.ts·decision-analysis-jobs.ts → AU/run-decision-analysis-job.ts·resolve-decision-analysis-job.ts·consume-decision-analysis-jobs.ts → P/decision-analysis-job-schema.ts·decision-workflow-schema.ts → R/decision-workflow-repository.ts·decision-analysis-job-repository.ts. |
| 결과/고정 | AD/decision-analysis-jobs.ts·decision-workflow-evaluation.ts, AP/enterprise-evaluation-repository.ts → P/decision-workflow-evaluation-schema.ts → R/enterprise-evaluation-repository.ts → S/enterprise-decisions.ts. I/decision-analysis-engine-registry.ts·decision-workflow-engine-registry.ts가 고정 artifact를 재현합니다. |
| read/UOW | AP/enterprise-unit-of-work.ts → src/infrastructure/db/enterprise-unit-of-work.ts. AU/read-decision-workspace.ts·read-decision-review.ts·read-decision-followup.ts·read-decision-home.ts·read-decision-analysis-status.ts가 읽기 경로입니다. |
| 사용/청구 | D/decision-fact.ts·decision-cost-reconciliation.ts, AP/decision-fact-feed.ts, AU/ingest-decision-facts.ts·read-decision-cost-reconciliation.ts, P/decision-fact-schema.ts, R/decision-fact-repository.ts, I/synthetic-decision-fact-feed.ts. billing/outcome 집계·정정·coverage를 재사용합니다. |
| 호출자 | C/decision-workspace-api-client.ts·decision-analysis-api-client.ts·enterprise-decision-api-client.ts·enterprise-service-outcomes-api-client.ts → 기존 HTTP. 새 메서드를 추가하고 기존 modelCosts는 유지합니다. |

## 3. 단계별 변경 작업 지도

BC는 계획 묶음, A는 TSC-A 기준입니다. **RED 실패→GREEN 최소 연결→REFACTOR 중복/회귀** 순서입니다. 기존 시험은 확장하고 제안 시험은 반례만 작성합니다. 실행하지 않습니다.

| 작업·상태 | 단계·기준 | 변경과 완료 연결 | 시험 1~3개·RED→GREEN→REFACTOR |
| --- | --- | --- | --- |
| BC01 planned | DP1; A004/A065/A072 | D의 job/요구/대안, A DTO/ports, P codec와 S 제약을 대조해 §5의 version/저장 선택을 고정합니다. | TI/persistence/decision-workflow-schema.test.ts, TD/decision-workflow-storage.test.ts. 미래 format/단위·mode 거부→old/new 분기→old hash/재현 유지 |
| BC02 planned | DP1; A005~008/A018/A020/A049~052 | 기존 ServiceOutcomes·measurement codec/repo에 능력/정책을 확장합니다. 결과 ref의 pack/cohort/config·표본/누락·동등성은 대안의 typed binding이며 정의 매핑을 재해석하지 않습니다. | TH/service-outcomes-api.test.ts, TA/decision-service-quality-bindings.test.ts, TD/measurement-repository.test.ts. 다른 집단·회수 권리·부모 충돌→같은 결과 연결→공통 검사 재사용 |
| BC03 planned | DP1; A001~004/A025~031/A075 | 공개 선택 resolver와 bounded v3/v2 소비를 연결합니다. 기존 source/가격/GPU proof·합성 billing/outcome을 재사용하며 trace 없는 원가는 허용·driver만 partial입니다. | TI/reference-data/model-performance-snapshot-schema.test.ts, TE/decision-cost-reconciliation.test.ts, TD/decision-fact-ingestion.test.ts. token/청구 중복·trace 누락으로 부당 차단→집계/coverage→meter/대사 공유 |
| BC04 planned | DP2; A009/A011/A052/A065/A068 | 제안 evidence-transfers DTO/use-case/route의 N01. readSnapshot에서 case/요구·model/GPU·source/price/rights를 확인해 preview를 반환합니다. | 제안 TU/evidence-transfers.test.ts, 제안 TH/supply-chain-api.test.ts. writer 접근·임의 URL/금액·GPU=offer 거부→두 branch→N02와 해석 공유 |
| BC05 planned | DP2; A010/A011/A067/A069 | N02는 동일 선택을 재검사해 EnterpriseDecisions.revise/prepare/save와 case CAS·대안/참조·audit/멱등 receipt를 한 UOW로 저장합니다. | 제안 TH/supply-chain-api.test.ts, TI/db/decision-case-child-batch.test.ts. head/hash/key 충돌·child 실패→저장/재조회→기존 경로 수렴·rollback |
| BC06 planned | DP1→DP2; A072/A073/A079 | D/analysis-job.ts·A DTO/ports·P/job/workflow codec, normalize/sameRequest·revision anchor·R/latest/getResult/SQL 재현에 draft union을 등록합니다. old 평가 lookup은 유지합니다. | TD/decision-analysis-jobs.test.ts, TD/decision-analysis-job-concurrency.test.ts. null anchor 오해·변조 fingerprint/result→draft replay/round trip→lease/hash 공유 |
| BC07 planned | DP2; N06·A026/A033~039/A041~048/A073 | ResolveDecisionAnalysisJob의 새 branch/제안 resolver가 등록 recipe·선언 시나리오만 비교합니다. hydrate/계산은 transaction 밖, 예약/완료에 권리 재검사합니다. | TH/decision-analysis-jobs.test.ts, 제안 TU/supply-chain-comparison.test.ts. 취소/늦은 성공·권리 회수·joint/전력/unknown 오류→동일 원값→기존 TCA/goodput/cash 재사용 |
| BC08 planned | DP2; N07·A012/A020/A051/A067/A072 | 제안 고정 use-case가 성공 receipt·expected hashes·권리/case CAS를 검사해 evaluation/audit/멱등을 저장합니다. §5로 format 손실/DDL를 판정합니다. | 제안 TH/supply-chain-api.test.ts, TD/decision-workflow-restore.test.ts. 다른 job/hash·거짓 완료·경합→고정/재현→manifest/권리 공유·old freeze 유지 |
| BC09 planned | DP3; A053~060/A070/A074/A076 | read-workspace/review/followup/home/status와 DTO/reader의 필요한 fragment만 확장합니다. F14 dependency·F15 동등 actual, 기존 X01 공유 root·한도/필수 인력을 보존합니다. | TU/read-decision-followup.test.ts, TD/decision-model-cost-access.test.ts. expected 덮어쓰기·TTL/권리 cache·역산→같은 범위/partial→projection 공유 |
| BC10 planned | DP2 진입→DP4 회귀; A065~080·현재64 | factory·composition·Next wrapper/client·wire는 각 API의 I08/N01·I09/N02·I10/N06·I11/N07에서 함께 연결합니다. DP4까지 미루지 않습니다. DP4는 연결된 실제 진입점의 SQL/HTTP·기존 query/body 전체 회귀입니다. | T/integration/http/enterprise-next-route-entry.test.ts, 제안 TH/supply-chain-api.test.ts, TD/decision-workflow-references.test.ts. wrapper 누락·slug/UUID·old 추가field→app→factory→UOW→reader→공통 오류/취소 공유 |

fixture는 T/support/decision-workflow.ts·decision-workflow-postgres.ts·decision-facts.ts·enterprise-measurements.ts·decision-workspace-browser-fixture.ts를 최소 확장합니다. BC03은 데이터/계산 계획과 통합하며 중복 작업으로 세지 않습니다.

## 4. 신규 HTTP 네 개의 계약과 진입점

제안: H/enterprise-supply-chain-api.ts, AD/supply-chain-comparison.ts, 부족한 source 선택 의미의 AP/supply-chain-selection-reader.ts, N01/N02 공통 AU/evidence-transfers.ts, N07의 AU/freeze-supply-chain-evaluation.ts입니다.

| API | caller·strict 입력·trust | 결과·transaction·실패 경계 |
| --- | --- | --- |
| N01 | PUBLIC→workspace client. contractVersion/mode·expected case/requirement·model_endpoint/gpu_recipe·selection manifest. source/price/offer·정책·현재 권리는 서버가 해석합니다. | 200 조건/previewHash·feasibility/누락/actions. exempt POST 인증/origin/body limit+readSnapshot. 업무/멱등/audit/job/신호 쓰기·재수집 없음. 등록 참조/권리 실패와 unknown을 구분합니다. |
| N02 | N01 화면→workspace client. 같은 선택·expectedPreviewHash/case·멱등 key. browser 금액/품질은 사실이 아닙니다. | 201 case/alternative/receipt. revalidate→CAS→참조/대안→audit/멱등 완료를 한 UOW에 저장합니다. key/body·권리·child 실패는 부분 저장 없음. 자동 분석/승인/지급 없음. |
| N06 | D02→analysis client. case/alternative/requirement/definition·source manifest·cost policy·등록 분석/시나리오. 기존 평가 enqueue와 분리합니다. | 202 job/input fingerprint. 기존 UUID command key·actor natural key replay/CAS/audit 재사용. hydrate/계산은 transaction 밖, 예약/완료는 짧은 UOW와 현재 권리. 취소·lease 실패는 고정 금지입니다. |
| N07 | D02→workspace client. completedJobId·expected case/input/source/result/projection hashes·멱등 key. | 201 evaluation/manifest/receipt. 성공 상태·현재 권리·same scope/부모와 case CAS 검증 후 평가/audit/멱등을 한 UOW에 저장합니다. 실패는 rollback, unknown은 검토용이며 추천/선택/승인/actual 생성 없음. |

**제안 wrapper**는 src/app/api/organizations/[organizationId]/enterprise/decision-cases/[caseId]/의 evidence-transfers/preview/route.ts, evidence-transfers/route.ts, supply-chain-analyses/route.ts, evaluations/workflow/supply-chain/route.ts입니다. 기존 analysis-jobs/route.ts·evaluations/workflow/model-costs/route.ts처럼 nodejs/force-dynamic/composition만 연결합니다. 기존 services/[serviceId]/outcomes/route.ts는 유지합니다.

UUID·mode·unit·source key·상한과 파생 차액/순위의 현재 권리를 검사합니다. scope 밖 cache 공유·error/log의 비밀/SQL/원문 노출은 금지하며 기존 PlatformError로 매핑합니다.

## 5. SQL 재사용과 migration 필요 결정

BC01의 결과로 typed payload·HTTP format·DB entity schema를 따로 결정합니다. 새 table을 먼저 만들거나 JSONB라는 이유로 무조건 migration-free라고 판정하지 않습니다.

| 대상 | 현행 제약·최소 선택·물리 변경 조건 |
| --- | --- |
| requirement | S/enterprise-measurements.ts는 ck_requirement_version=1입니다. 같은 entity의 bounded typed/HTTP 버전 확장을 우선합니다. entity schemaVersion 변경이면 CHECK 확장, P/repo hash·부모/정의 대사가 필요합니다. old bytes는 유지합니다. |
| case/alternative | S/enterprise-decisions.ts의 두 revision schema=1·P strict·child 대사입니다. 기존 evidence로 선택/결과 refs를 표현할 수 있는지 확인합니다. 자유 assumptions에 숨기지 않습니다. 새 version/index/FK 필요 때만 제약을 확장합니다. |
| draft job | S/enterprise-decision-workflow.ts는 evaluation nullable·case 필수·analysis_job schema2 허용입니다. 컬럼 추가 없이 저장 가능성이 있으나 D/P·latest/reader의 uuid 필수 분기를 바꿔 SQL round trip해야 합니다. fake 평가를 먼저 만들지 않습니다. |
| job result | S/enterprise-analysis-jobs.ts는 JSONB·완료 revision FK·hash입니다. codec/재현/insertResult dispatch를 확장하고 기존 else=sensitivity로 새 결과를 읽지 않습니다. resultRef·완료/hash 대사를 유지합니다. |
| N07 evaluation | ck_enterprise_evaluation_format은 version1·두 기존 format/engine만 허용합니다. manifest/receipt/단위/적격성을 잃지 않는 기존 workflow projection부터 확인합니다. 새 format/engine이면 CHECK·repo codec/replay/readers를 함께 확장하는 최소 migration이 필요합니다. old format 위장은 금지입니다. |

물리 변경은 DDL·old 행 복원/혼합 reader·FK/권한·rollback과 Drizzle 검증 계획으로 결정합니다. 운영 DB/push는 별도 명시 동의이며 migration 번호·적용일은 임의 배정하지 않습니다. ValidationPlan/요구 profile·DW table은 추가하지 않습니다.

## 6. 기존 계약과 보호 조건의 종료 기준

기존 model-costs GET은 dataMode/evaluationRunId strict query, freeze는 현재 평가/case/source/projection fields·**maxBodyBytes=4000**·period_cost입니다. 새 selection/cash/pipeline/contractVersion을 old body에 넣지 않습니다. 새 decoder는 명시 format으로 분기하며 unsupported를 구버전으로 읽지 않습니다.

read-decision-analysis-status와 analysisJobs.latest는 평가 기준입니다. draft 조회 branch/DTO capability를 추가하고 기존 GET은 보존합니다. 완료 lease/generation·cancel·input hash·현재 process 권리·result 재현과 N07 기대 hashes를 대사합니다.

source→typed→전체 원가/직접 joint·적격성→표→job/freeze→재조회/actual을 확인합니다. token/credit·기간/통화/basis·unknown/0·원가/cash·칩/전력·권리/immutable를 보존합니다.

이번에는 읽기 조사와 계획 작성만 했습니다. 코드·시험·build·서버·SQL·고객/공급 API·key·push·운영 변경은 실행하지 않았습니다. binding·초안/freeze는 구현 반례·SQL/HTTP 증거가 필요합니다.
