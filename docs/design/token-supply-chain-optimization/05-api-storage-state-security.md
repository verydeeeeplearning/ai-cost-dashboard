# API·저장·상태·권한·운영 상세 설계

작성일은 **2026-10-13, revision 2**입니다. [축소 범위](09-enterprise-scope-reduction.md)의 서버 계약입니다. **기존**은 확인한 소스, **확장/신규 제안**은 미구현 계약입니다. 원래 설계는 history/20261013-full-design-v1.zip에 보존합니다. 코드·DDL·운영·고객 연결 완료를 선언하지 않습니다.

## 1. 기존 서버 구성과 변경 경계

Next.js 서버·Clean Architecture·UOW·권한·멱등·개정·hash·job·receipt를 재사용합니다. domain은 순수 계산/불변식, application은 port/use-case, infrastructure는 HTTP·수집·DB입니다. DB 패키지는 src/infrastructure/db 경계를 유지합니다. 새 DW·gateway·agent executor·메시지 브로커는 요구하지 않습니다.

prefix는 /api/organizations/{organizationId}/enterprise이며 organizationId는 UUID, dataMode는 demo/customer입니다. UI slug·feed adapterKind·sourceKind와 구분합니다. assertEnterpriseWriterEnabled·고객 연결 보류를 유지합니다.

| 기존 계약 | 확인한 책임·최소 재사용 | 소스 |
| --- | --- | --- |
| model-costs GET/freeze | 현재 고정 evaluation의 period_cost 모델 비용입니다. strict query/body를 그대로 유지합니다. | [route](../../../src/infrastructure/http/routes/enterprise-decision-model-costs-api.ts) |
| AnalysisJob | 현재 cost_graphs/sensitivity·고정 평가 입력, lease/consumer·실행/취소·receipt·artifact입니다. 새 입력/결과를 얇게 등록합니다. | [job route](../../../src/infrastructure/http/routes/enterprise-decision-analysis-jobs-api.ts), [domain](../../../src/domain/enterprise/analysis-job.ts) |
| 요구 조건 개정 | 기존 /services/:serviceId/outcomes의 kind=requirement·부모/정의 검사·저장·감사입니다. | [HTTP](../../../src/infrastructure/http/routes/enterprise-service-outcomes-api.ts), [use-case](../../../src/application/enterprise/use-cases/service-outcomes.ts) |
| requirement/dataset 저장 | insert/getRequirement·dataset revision·cohort/coverage·정정/권리입니다. | [repository](../../../src/infrastructure/db/repositories/enterprise-measurement-repository.ts), [port](../../../src/application/enterprise/ports/measurement-repository.ts) |
| D01/D03/D04/X01 | 기존 read projection·검토·선택·투자/예산·실행/후속을 유지합니다. | [현재 구현 대조](../../research/token-supply-chain-20261012/11-application-coverage.md) |

model-costs GET은 dataMode/evaluationRunId만 받습니다. freeze는 evaluationRunId/expectedCaseRevisionId/modelSourceManifestHash/expectedProjectionHash와 mode입니다. cash·pipeline·공개 선택을 이 decoder에 넣지 않습니다.

**현재 AnalysisJob 엔티티 schemaVersion=2와 결과 DTO format.version=1은 다른 축입니다.** 현재 DecisionAnalysisFixedInput은 evaluationRunId/fingerprint를 요구하는 닫힌 타입이며 초안 입력을 이미 받는 계약이 아닙니다. 설계의 새 supply-chain 입력/결과는 각각 명시 format/version 또는 strict discriminated branch로 등록합니다. ‘job v2’라는 말로 새 엔티티·기존 schema 교체를 요구하지 않습니다. [현재 result DTO](../../../src/application/enterprise/dtos/decision-analysis-jobs.ts)의 버전과 함께 대조합니다.

## 2. 조회·preview·저장·고정의 구분

| 행동 | 사업 자료 쓰기 | 처리·부작용 |
| --- | --- | --- |
| PUBLIC/회사 view | 없음 | 허용된 snapshot·현재 권한 projection만 읽습니다. 요청 중 원천 재수집·job·신호를 만들지 않습니다. |
| N01 전달 preview | 없음 | 등록 참조·업무 조건·현재 권리를 해석하고 preview hash를 반환합니다. |
| N02 초안 저장 | 대안/안건 개정·감사 | 명시 저장이며 평가·승인·지급·실행을 생성하지 않습니다. |
| 기존 요구 개정 | requirement 새 개정·감사 | 같은 서비스/정의와 부모를 검사합니다. 과거 정의를 수정하지 않습니다. |
| 결과 근거 연결 | 기존 대안의 새 참조/binding 개정 | 등록 fact/dataset/evidence의 동등성을 검사합니다. 새 validation plan/result를 만들지 않습니다. |
| N06 분석 | 내구 job·고정 입력 참조 | 짧은 transaction으로 예약하고 계산은 밖에서 수행합니다. 모델/유료 평가를 호출하지 않습니다. |
| N07 고정 | evaluation/receipt·manifest | 같은 성공 결과를 명시 고정합니다. 선택·승인·실행은 별도입니다. |
| 기존 선택/승인/예산 | 각 기존 사건 | 운영 routing·구매·실지급과 구분합니다. |
| 기존 적용/관측 | 별도 증거 | 현재 회사 사실은 합성입니다. 승인·호출만으로 적용/actual을 만들지 않습니다. |

preview POST도 사업 자료 무쓰기입니다. 보안/요청 로그에 원문·내부 금액을 기본 기록하지 않습니다. F05의 결과 근거·표본·누락·확인 조건은 F02로 연결합니다. 계획 생성·holdout 운영·표본 배정은 선행 조건이 아닙니다.

## 3. 신규 HTTP 계약 4개

아래 네 개만 신규 제안으로 유지합니다. 상대 경로는 기존 prefix 기준입니다. 고정 참조와 서버 검증이 책임이며 실제 고객/공급 실행은 활성화하지 않습니다.

| ID·경로 | 입력·목적 | 결과·권한/동시성 |
| --- | --- | --- |
| API-N01 POST /decision-cases/{caseId}/evidence-transfers/preview | 기존 업무/안건·requirement revision·선택 model_endpoint/gpu_recipe·허용 source/price/측정 조건 refs | 200 조건·위반/누락·allowedConclusions/actions·previewHash. 현재 업무/근거 읽기·무쓰기 |
| API-N02 POST /decision-cases/{caseId}/evidence-transfers | 같은 N01 입력·expectedCaseRevisionId·expectedPreviewHash | 201 새 case/alternative revision·receipt. 현재 편집·멱등·CAS·UOW, 근거/권리/preview 재검사 |
| API-N06 POST /decision-cases/{caseId}/supply-chain-analyses | draft/alternative·requirement/definition·source·cost basis·선택 분석의 고정 참조 | 202 기존 jobId·input fingerprint. typed 새 입력 분기·상한·기대 개정, transaction 밖 계산 |
| API-N07 POST /decision-cases/{caseId}/evaluations/workflow/supply-chain | completedJobId·case/input/result/projection/source의 기대 hash | 201 기존 evaluationRunId·manifest/receipt. 현재 권리·같은 성공 입력/결과·멱등·UOW, 자동 선택/승인 없음 |

API-N03 신규 요구 route와 별도 requirementProfile 집약은 제외합니다. 기존 /services/:serviceId/outcomes, kind=requirement 명령의 명시 버전 확장으로 언어·capability·문맥·정책 참조를 추가합니다. 현행 body를 새 의미로 읽지 않습니다. 기존 저장·measurement.manage 권한·부모/정의 검사·감사를 사용하며 필요한 동시성 검사는 확장 계약에 포함합니다.

API-N04/N05의 신규 validation-plan/result route·집약·운영 상태는 제외합니다. 등록 결과·표본/누락·pack/rubric·같은 recipe/cohort와 확인할 조건은 기존 대안/요구/evidence 개정으로 연결합니다. 이 **참조 binding과 동등성 검사는 신규 확장**입니다. 기존 dataset을 참조할 수 있다는 사실만으로 현재 완성됐다고 쓰지 않습니다. 임의 점수·원문 업로드로 실측을 만들지 않습니다.

조회는 기존 view/job/evidence reader의 필요한 fragment만 확장합니다. 기존 호출자는 기존 DTO를 사용하고 새 계약은 지원 version/format을 명시 선택합니다. 지원하지 않는 버전을 old decoder로 조용히 내리지 않습니다. F04 DAG 설계·F06 예산 곡선/효용 solver·F08 튜닝·F10 scheduler·F16 신규 최적화의 API는 만들지 않습니다.

## 4. 공개 선택→회사 대안의 상세 명령

### 4.1 요청 개념

서버가 등록 source/model/provider/price·선택 측정 행을 해석합니다. 클라이언트의 금액·점수·원문 URL·회사명·source label을 신뢰하지 않습니다. 내부 UUID·원천 stable key·64자 소문자 hex hash의 타입과 상한을 검사합니다.

selection은 model_endpoint/gpu_recipe의 strict union입니다. 모델은 catalog/model/provider option·price revision·성능 snapshot·관측 key·workload 조건을 참조합니다. GPU는 model·benchmark dataset revision·sourceRecordKey·recipe/workload 조건과 필요한 offer/price refs를 참조합니다. 서버는 고정 근거의 precision·부하·칩·전력 경계를 해석합니다. 클라이언트의 평균 처리량·칩 수·단가를 그대로 계산하지 않습니다.

측정 GPU recipe는 구매/임대 offer나 회사 배정이 아닙니다. 가격/offer 미확인이면 구성 전달·설명 가능한 draft는 가능하지만 비용·확보량은 unknown입니다. 모델 품질과 GPU 성능은 별도 근거입니다. 새 branch는 N01/N02에만 적용하며 model-costs body는 유지합니다.

### 4.2 preview 처리 순서

1. 현재 actor·조직 UUID·mode·대상 case/service와 requirement/definition 개정·부모를 검사합니다.
2. 현재 source 권리·존재·publication·선택 참조를 검사합니다. preview hash나 과거 역할은 권한 증명이 아닙니다.
3. model/endpoint·tier/region·price meter·suite/recipe·workload와 등록 결과 refs를 정규화합니다.
4. F02의 능력·업무 품질/SLO·정책을 각각 pass/fail/unknown으로 판정합니다. 공개 지수만으로 업무 합격을 만들지 않습니다.
5. 같은 참조의 selection manifest/preview hash·missingEvidence·허용 결론/명령을 반환합니다.
6. UI는 대상 업무·조건·미확인과 제한된 다음 행동을 보여 줍니다. preview는 대안/평가/선택/승인을 저장하지 않습니다.

value availability와 feasibility·selection 상태는 다른 축입니다. partial은 자료 일부 누락이며 권한 실패가 아닙니다. feasibility는 pass/fail/unknown, selectionStatus는 eligible/excluded/pending_validation입니다. unknown이 있는 검토 packet은 제한을 유지해 고정할 수 있으나 확정 운영 적격·권고로 표시하지 않습니다.

### 4.3 저장 transaction과 충돌

N02는 Idempotency-Key와 같은 입력/expectedPreviewHash를 보냅니다. 현재 권리·조건으로 preview를 다시 계산하고 case head CAS·새 AlternativeRevision·근거 참조·감사를 같은 UOW에 저장합니다. 원천 head가 바뀌어도 허용된 고정 revision의 사용 가능 여부와 현재 권리는 각각 확인합니다.

같은 key/body는 같은 receipt, 같은 key의 다른 body는 충돌입니다. transaction 안에서 외부 API/모델을 호출하지 않습니다. 저장 후 case/alternative revision을 반환하며 분석·검토·승인·지급·runtime을 자동 시작하지 않습니다. 결과 불명확 시 같은 멱등 참조로 확인합니다. 409는 편집을 보존하며 자동 덮어쓰지 않습니다.

## 5. 판단 입력과 계산 결과

### 5.1 초안 고정 입력의 얇은 확장

N06은 기존 evaluationRunId가 없는 초안을 분석할 수 있도록 **새 고정 입력 분기**를 등록합니다. 저장된 case/alternative 개정·requirement/definition·허용 source/price/결과 근거·등록 구성·cost policy/basis·선언 시나리오를 서버에서 읽고 canonical input과 manifest를 고정합니다. draft를 live head로 읽으며 job 중간에 입력이 바뀌게 하지 않습니다.

기존 job 예약·repository·lease·consumer·receipt·artifact registry·UOW를 사용합니다. 새 입력/결과 codec·executor adapter·reader·fingerprint를 같은 version 범위로 보강합니다. 이는 현재 enqueue에 body 몇 개를 넣어 그대로 호출할 수 있다는 뜻이 아닙니다. 현재 fixed-evaluation 입력과 새 draft 입력을 구분해야 합니다.

| 고정 참조 | 의미 |
| --- | --- |
| case/alternative | 대상·기대 개정·기간·등록 model/처리/공급 구성입니다. 임의 DAG 생성은 없습니다. |
| requirement/definition | 같은 업무·집단·rubric/SLO·검수/실패·능력/정책입니다. 새 검증 계획은 없습니다. |
| source/price/result refs | 허용 snapshot·meter·결과 동등성/coverage·rights입니다. |
| cost policy | period_cost/cash·통화/FX·배부·고정/잔여 의무입니다. |
| scenario | 수요·활용률·조건의 선언한 범위입니다. H/A/M curve·자유 수식·새 minimax는 없습니다. |
| engine artifacts | 실제 선택 분석의 등록 version/hash·실행 상한입니다. 16개 독립 executor는 요구하지 않습니다. |

분석은 F01/F02/F03/F07·해당 F09·F11/F12·F14/F15의 필요한 계산만 선택합니다. F07은 등록 RAG/cache 구성 비용, F09는 선언 실시간/batch/예비의 마감·SLO를 포함합니다. 기존 X01의 유한 조합·공유 root·예산·필수 자원/인력 제약·승인은 보존하며 신규 최적 solver는 추가하지 않습니다.

### 5.2 명령 필드와 결과

| 명령 | 필수 입력 | 서버 확인·응답 |
| --- | --- | --- |
| N01 | 지원 contractVersion·dataMode·expectedCaseRevisionId·requirementRevisionId·selection/manifest 기대 hash | source/rights/조건·정규화 preview·missingEvidence/actions입니다. 사업 receipt·대안·평가 없음 |
| N02 | N01 조건·expectedPreviewHash·Idempotency-Key | 재계산·CAS·새 대안/감사·201 receipt입니다. 자동 job/승인 없음 |
| 기존 요구/결과 연결 | 지원 body version·부모/대상 개정·typed 요구 또는 등록 결과 refs | 기존 source/조직/mode·동등성·현재 권리·개정/감사입니다. plan/result 복제 없음 |
| N06 | case/alternative/requirement/definition refs·source manifest·등록 분석·cost policy·시나리오 | canonical draft fixed-input·version·input fingerprint·202 job입니다. 유료 실행 없음 |
| N07 | case 기대 개정·completedJobId·input/result/projection/source 기대 hash·멱등 key | 같은 성공 receipt·engine·고정 refs·현재 권리·새 evaluation/manifest입니다. 자동 선택/승인 없음 |

money/quantity는 단위·기간·통화/basis와 함께 strict 검증합니다. 조직 참조는 같은 scope·부모 관계, 공개 참조는 public-published·현재 이용권을 검사합니다. 근거 권리·구조 검증 실패는 거부하며 숫자 0/빈 목록으로 바꾸지 않습니다. module 요청은 실제 등록한 분석의 schema만 허용합니다. UI 정렬·범례·panel 상태는 입력/후보 범위를 바꾸지 않습니다.

결과는 availability·feasibility·비교 범위·같은 cohort의 분자/분모·원가/현금·누락·제외·원값/근거·graph 또는 동등 목적의 표를 반환합니다. 7개 활성 graph 목적이 7개 신규 차트/엔진을 필수로 뜻하지 않습니다. 원시 trace가 없는 유효 집계도 전체 원가/직접 joint 비교에 사용할 수 있고 원인별 분해만 partial입니다.

N07은 새 평가를 만들고 기존 ID를 수정하지 않습니다. unknown 분석 packet은 제한된 검토용으로 고정할 수 있습니다. 고정 성공과 적격 선택·승인·운영 권고는 별도 policy로 판정합니다. 실제 router/조달/계약/실행을 시작하지 않습니다.

## 6. 저장 책임과 최소 추가 집약

새 요구 profile·applicability registry·ValidationPlan/ValidationResult는 기본 요구에서 제외합니다. 필요한 typed payload·binding·version은 기존 revision 책임에 연결합니다. 의미가 맞지 않는 현행 필드를 재해석하지 않습니다.

| 자료 | 우선 저장 책임·불변성 |
| --- | --- |
| public metric/price/source | 기존 registry/snapshot/publication·source/revision/hash·unit/조건·rights입니다. metric v3는 bounded 소비입니다. |
| workload | 기존 WorkloadRequirementRevision·OutcomeDefinition·service 개정. 언어/능력/문맥/정책만 필요한 확장입니다. |
| 등록 구성 | AlternativeRevision의 model/provider/처리/자원/계약·고정 근거 참조입니다. DAG/tuning catalog는 없습니다. |
| proxy applicability | mapping/Alternative.evidence·같은 manifest의 판정/이유입니다. 업무 실측 quality binding과 구분합니다. |
| 결과 근거 | 기존 fact/MeasurementDataset/evidence와 대안의 typed 참조 binding입니다. 새 동등성/coverage 검사가 필요합니다. |
| analysis fixed-input/job/result | 기존 job/UOW의 명시 입력/결과 format·scope·input hash·artifact·lease·receipt입니다. |
| 평가/선택/투자/예산 | 기존 사건·같은 manifest·expected revision·멱등입니다. |
| 적용/성과 | 기존 execution/outcome/labor/billing/followup의 configuration·기간·cohort·정정입니다. |
| view/graph/table | 재생성 가능한 fragment입니다. scope/mode/manifest/projectionVersion·현재 권리를 검사합니다. |

기존 entity identity·parent·revision/generation·hash·scope 제약을 보존합니다. mode 없는 unique·전역 ID 조회·Cascade 이력 삭제는 도입하지 않습니다. DDL/migration은 후속 구현 계획에서 실제 schema를 대조해 판단하며 이번 문서에서 실행하지 않습니다.

## 7. 비동기 계산과 상태 전이

previewed→draft_saved→analyzing→result_ready→frozen은 각 행동을 설명합니다. 기존 검토→선택→승인/예산→실행 계획→적용 증거→관측은 독립 사건입니다. 이를 한 새 DB enum으로 합치지 않습니다. 별도 validation plan 상태는 없습니다. rights·feasibility·coverage도 job 상태와 다릅니다.

job은 기존 queued/running/completed/failed/cancelled·lease/consumer를 사용합니다. transaction에서 입력 고정·예약/lease를 잡고 계산은 밖에서 수행합니다. 완료 시 lease/CAS·cancel·input hash·현재 처리 권리를 확인합니다. 취소 뒤 늦게 온 결과는 고정하지 않습니다. cache 재사용도 version·scope·고정 입력·현재 권리를 검사합니다.

읽기·preview가 job을 자동 생성하지 않습니다. 회사 source 수집은 요청 transaction 밖의 기존 feed 흐름이며 현재는 synthetic입니다. 검증 계획 선행 생성·유료 평가·모델 실행을 job 단계에 추가하지 않습니다.

## 8. 권한·cache·내보내기

PUBLIC은 허용 public-published 참조만 반환합니다. AA organization 자료를 공개 allowlist로 우회하지 않습니다. access·가공·attributed display/export·raw/retain은 각각 확인합니다. key/권리가 없으면 허용 근거와 unknown으로 비교를 계속합니다.

현재 actor/membership·viewer/editor/budget_approver/admin과 기존 action policy가 원본입니다. 설명용 업무 담당을 새 role로 추가하지 않습니다. customer 보류는 UI뿐 아니라 composition/adapter에도 적용합니다.

제한 금액을 쓰는 차액·순위·좌표·interval·tooltip·count·CSV/print에도 현재 권리를 적용합니다. 금액 글자만 숨겨 역산되게 반환하지 않습니다. 공개/조직/mode cache를 분리하고 조직 응답은 private,no-store입니다. 내부 cache key에는 scope/mode/manifest/version을 포함하고 hit 반환 때도 권리를 확인합니다.

출력은 평가·범위·출처/권리·단위·가정·합성 의존을 포함합니다. 금지/미확인 raw bulk 재배포는 제공하지 않습니다. raw 권리 만료와 결정 보관은 별개지만 식별 가능한 파생 결과에 무제한 권리가 자동 생기지 않습니다.

## 9. 자료의 만료·보존·정정

| 사건 | 처리 |
| --- | --- |
| 새 가격/benchmark 개정 | 새 비교에 사용·기존 packet의 dependency 영향입니다. 당시 값을 덮어쓰지 않습니다. |
| fact 정정/취소 | supersedes·경제 사건 대사·새 projection/기존 work signal입니다. |
| 역할/권리 회수 | 현재 read/command/derived/export를 제한하고 허용 hash/metadata 이력은 보존합니다. |
| raw 보관 기한 | 사용·조회와 처분 책임을 계약에 따라 판단합니다. 일괄 자동 삭제를 승인하지 않습니다. |
| 원자료 소멸 | 원문 누락·재현 범위를 표시합니다. hash만으로 복원하지 않습니다. |
| METR 갱신 중단 | 역사적 coverage입니다. 모델 능력 0/최신 실측으로 승격하지 않습니다. |

F14는 사용하는 고정 dependency의 변경만 기존 안건에 연결합니다. 모든 inventory 갱신이 모든 안건에 신호를 만들지 않습니다. GET/읽음은 신호 해결·선택·승인이 아닙니다. 기존 raw/snapshot·시험 증거·사용자 보관 자료 삭제 금지와 권리상 처분 책임을 함께 지킵니다. 보관 상한·운영 정책은 변경하지 않습니다.

## 10. 오류·입력 상한·운영 예산

| 상황 | 응답 |
| --- | --- |
| field/query/단위/상한 invalid | 400·안전한 사유, 자료 변경 없음 |
| 인증/권한 | 401/403 또는 존재를 숨기는 404, 내부 금액·resource 누출 없음 |
| expected revision/preview/input hash 충돌 | 409·허용 범위 비교·편집 보존 |
| unsupported format/engine/configuration | 422의 지원 오류, old 의미로 fallback 없음 |
| source/관측 일부 누락 | 200 partial/unknown·영향 출력/확인 조건, 권리 실패는 command 거부 |
| quota/일시 실패 | 429/503·Retry-After/backoff, 0/빈 시장 변환 없음 |
| job 처리/실패 | 실제 state·안전한 result/error ref, 과거 결과의 새 입력 표시 금지 |

초기 상한 제안은 후보 20개·선언 시나리오 64개·계열별 표시점 200개/전체 1,000개·preview body 64KiB입니다. DAG node/edge·16개 module 상한은 제거합니다. 현재 model-costs 4,000bytes와 source quota는 유지합니다. 초과는 명시 거부·분할/집계이며 조용히 잘라 전체 분석이라고 표시하지 않습니다.

summary p95 2초·preview p95 3초·job 응답 2초는 측정 전 예산입니다. 실제 달성이 아닙니다. 기존 50업무/동시20 검증과 함께 후속 측정합니다. summary→필요 상세로 조회하고 매 클릭마다 원천 전체를 수집하지 않습니다. graph 대신 표를 써도 같은 payload·원값·근거를 보존합니다.

## 11. 구현 시 확인할 범위

4개 새 HTTP와 기존 요구/결과 연결의 strict version·source/model identity·고정 입력→job→receipt→freeze·UOW/멱등/CAS·public/organization/mode·현재 권리·unknown/0·joint·토큰 포함·cost/cash·정수 칩/전력·old payload 호환을 검증합니다. F02의 능력/정책과 등록 결과 동등성, F07의 전체 원가, 해당 F09 SLO, F11/F12, F14/F15 및 기존 X01의 책임이 남아야 합니다.

[07 수용 기준](07-delivery-traceability-acceptance.md)과 [06 합성 검증](06-synthetic-scenario-and-validation.md)은 active/retired를 구분합니다. 기존 55/180·DWI·품질 gate·BLOCKED/DELIVERED_WITH_LIMITATIONS를 재작성하지 않습니다. 이번 명세는 제품 코드·build·서버·DB·실제 고객/공급 호출·push·배포의 실행 기록이 아닙니다.
