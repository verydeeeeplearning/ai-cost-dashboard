# DWI-45 고정 평가 검증 재사용 경계

2026-10-12 고정 평가 검증의 반복 비용을 줄이기 위한 변경입니다. 실제 성능 효과는 다음 PG 측정 전까지 미확정입니다. 현재 권리·목적·retention·시간 판단은 재사용 대상에 넣지 않습니다.

## 고정 검증과 현재 접근의 분리

| 경로 | 재사용하는 부분 | 매 호출 유지하는 부분 |
|---|---|---|
| `DrizzleEnterpriseEvaluationRepository.getWorkflowById` | 정확한 저장 row의 workflow 문서 파싱, case/alternative 고정 hash, 고정 TCA/경계와 연결 행 대사, 저장 엔진 재현 | `EnterpriseDecisions.readWorkflowEvaluationInSnapshot`의 actor 접근과 `workflowInputs`의 현재 원천·목적 검증 |
| `DrizzleTcaEvaluationRepository.getById/findByInputHash` | 정확한 row의 문서 파싱, 고정 경계·원장·정의, 과거 evidence binding 및 processing-rights pin, projection/support binding과 산술 재현 | `TcaEvaluations.readForDecision`, `requireTcaLedgerReadAccess`, `requireTcaEvidenceAccess`의 현재 actor·원천 권리·목적·합성/범위 검증 |
| D03/승인·예산 옵션 | 위 저장소 고정 검증만 공유 | `ReadDecisionReview`, `ReadDecisionPortfolio`, `EnterpriseInvestmentPlans.readEvaluationInSnapshot`, 옵션 action별 현재 권리·최신 head·긍정 승인 전제 검사 |

`readTcaEvidenceBindings`는 과거 고정 binding을 읽으며 현재 철회·권리는 신규 계산과 projection에서 별도 검사한다고 명시합니다. 저장소 `verify`는 고정 processing-rights ID/hash를 대사합니다. `legacyPlanReplayDependencies(..., 'integrity')`는 고정 원문만 재현하며 현재 철회는 process/report 호출에서 검사합니다. 원장 read의 evidence 참조 검증은 writing=false이며 현재 처리 권리 검사는 쓰기 분기에 남아 있습니다. capture의 raw expiry 이벤트 대사는 같은 DB snapshot의 고정 상태를 확인할 뿐 현재 시각의 허용 판단을 재사용하지 않습니다.

`EnterpriseDecisions.readWorkflowEvaluation`의 두 RO snapshot은 그대로 유지합니다. 각 snapshot에서 `workflowInputs`가 `clock.now()`를 사용해 원천 검증과 `TcaEvaluations.readForDecision`을 다시 호출합니다. `requireTcaEvidenceAccess`의 `requireCurrentRights`와 모델·fact·전력 원천 목적 검증은 memo 바깥에 있습니다. 공개·UUID 근거 권리의 면제, read/process/report 목적 혼합은 추가하지 않았습니다.

## snapshot과 원문 식별

- 명시 READ ONLY 설정 뒤 생성한 database proxy만 WeakMap token을 받습니다. 읽기 factory가 쓰기 tx에서 재사용돼도 원본 database에는 token이 없어 검증 callback을 매번 실행합니다.
- namespace는 workflow/TCA/provider/measurement로 제한하며 전체 raw row와 payload를 타입을 보존해 직렬화합니다. ID나 주장 hash만 같은 변조 본문은 이전 검증을 재사용하지 않습니다. Date·bytes·undefined·bigint는 서로 구분합니다.
- 반환 결과는 prototype/중첩 값을 복사합니다. 병렬 동일 요청은 하나의 고정 검증을 기다리지만 반환 객체를 공유하지 않습니다.
- 실패는 제거합니다. 종료된 snapshot은 접근을 거부하고 새 snapshot은 다시 검증합니다. 세션·volatile·잠금 등 비순수 SQL은 raw cache와 고정 검증 memo를 함께 비웁니다.
- current actor/purpose/시간 판정과 쓰기 검증의 성공을 캐시하지 않습니다. 고정 hash·엔진·artifact·저장 문서는 변경하지 않습니다.

## 검증 상태

`dwi45-fixed-proof-red-14`: 새 helper 부재 반례 2건 실패. `dwi45-fixed-proof-green-15`: 기존 raw-cache 포함 8건 통과. `dwi45-proof-unit-20`: 변조 본문·현재 권리 별도 호출·실패 제거·반환 복사·종료/새 snapshot·쓰기 passthrough·세션 SQL 무효화 포함 10건 통과입니다. 실제 PG에서 현재 권리 회수·조회 무쓰기와 성능을 함께 확인하는 후속 시험은 대기 중입니다.

## actor 원본 행 재사용의 추가 경계

실제 actor reader가 같은 RO RR snapshot 안에서 조회하는 users/organizations/memberships의 단순 SELECT만 raw cache 허용 목록에 추가합니다. 원본 조회도 같은 snapshot의 동일 행을 보므로 결과를 복사해 재사용합니다. 현재 actor의 roles/deleted_at 등을 action별 guard에 넣는 판단은 매번 실행합니다. read 허용과 approve 거부를 같은 raw 행으로 따로 검사하는 단위 반례를 유지합니다. 시각·목적 판단 자체를 저장하지 않으며 새 RO snapshot은 새 DB 행을 읽습니다. 세션·volatile SQL 무효화와 쓰기 passthrough는 그대로입니다.

`dwi45-actor-raw-red-24`: 새 반례 1건 실패. `dwi45-actor-raw-green-25`: raw/proof 반례 11건 통과입니다. raw actor 행 재사용의 실제 성능 효과는 다음 PG 측정 전까지 미확정입니다.

## 공급 revision·측정 dataset의 추가 고정 파싱

`DrizzleProviderOfferingRepository`의 private get은 table·scope·전체 raw row를 키로 하여 `decodeProviderRevision`의 schema/row/hash 대사만 재사용합니다. `getApplication`과 `getFrozenInput`에서 호출하는 owner/current offering head, parent, proof(writing=false), fixed 검증은 memo 밖에 남겨 둡니다. current head의 schema 검사 횟수가 매 호출 유지되는 실제 repository 단위 반례를 확인했습니다. writing=true의 `new Date`와 현재 process 검증은 변경하지 않습니다.

`DrizzleEnterpriseMeasurementRepository.getDatasetRevision`은 scope와 정확한 raw row에 대해 schema/hash·고정 outcome definition의 의미를 검증합니다. `currentDataset`의 current_revision_id 조회와 소비자의 현재 read/process/report·retention/시간 접근은 memo 밖에 유지합니다. actor27에서 반복 48회가 확인된 `measurement_dataset_revisions` 단순 SELECT만 raw 허용 목록에 추가했습니다.

`dwi45-hydration-red-30`은 repository 반복 파싱 2건 실패, `dwi45-dataset-raw-red-31`은 raw SELECT를 포함한 3건 실패를 확인했습니다. `dwi45-hydration-green-32`는 관련 persistence/RO 반례 4파일 21건 통과, format33·scoped lint34도 통과했습니다. 실제 PG의 추가 효과와 seed 준비 비용은 아직 미검증이며 브라우저 검증 종료 뒤 별도 측정합니다.


## 고정 입력 snapshot과 참조의 명시적 단일 조회

`getByLedgerWithReferences`와 `getByBoundaryWithReferences`는 하나의 호출에서 저장 행 대사와 고정 입력 전체 재현을 마친 뒤 snapshot과 자료 참조를 함께 반환합니다. 검증 결과를 저장소 인스턴스나 쓰기 transaction에 cache하지 않습니다. 다음 호출은 DB를 다시 읽고 검증합니다. 기존 getByLedger/getByBoundary와 requiredReferences도 유지하며, 새 optional 포트가 없는 adapter는 기존 두 호출로 검증합니다.

TCA decision-input-access, workspace 원천 신선도, materialize의 기존 snapshot 재전송 경로에서 바로 이어지는 중복 검증만 이 호출로 바꿨습니다. currentAccess/requireTcaEvidenceAccess의 현재 actor·권리·목적 검사는 반환한 참조를 사용해 매번 수행합니다. materialize가 새로운 snapshot을 저장하는 분기에는 insert 이후 requiredReferences 재검증을 그대로 유지합니다. 기존 다른 호출자는 변경하지 않았습니다.

RED45에서 신규 batch 호출 기대 2회가 실제 0회여서 실패했고 기존 18건은 통과했습니다. GREEN46은 19건 통과했습니다. 추가 권한 회수 반례의 첫 정상 요청은 billing 권한을 가진 fixture에 contract 참조를 넣어 GREEN48에서 거부됐습니다. 실제 billing 참조로 fixture를 수정했으며 이 실패 로그도 보존합니다. 고정 지문 변경은 batch 반환 경로에서도 INTEGRITY_VIOLATION으로 닫도록 반례를 추가했습니다. 실제 PG 성능 효과는 다음 슬롯에서 별도 측정합니다.


## 단일 호출의 source별 fact batch

DB repository의 getFacts는 조직·자료 모드·source를 SQL 조건으로 고정하고, 요청 identity를 중복 제거한 뒤 최대 500개씩 조회합니다. 기존 parseFactRow로 본문 hash와 관계형 열을 대사하며 parent_present도 기존 getFact와 같은 조건으로 읽습니다. 반환 행이 다른 조직·모드·source이거나 요청에 없는 identity이거나 중복된 identity이면 거부합니다. 행 순서와 무관하게 요청 순서를 복원하며 누락은 null을 반환합니다. 이를 소비하는 고정 snapshot과 v1 TCA fact 검증은 필수 pin이 null이면 거부합니다.

재사용 범위는 하나의 validate 호출의 preload뿐입니다. 다음 호출은 다시 조회하고, 현재 권리·목적·시각 판단을 cache하지 않습니다. 각 pin의 기대 hash·recordId·ingestedAt 상한 검사는 조회를 모은 뒤에도 유지합니다. v2 TCA 입력 검증 경로와 mapping/billing repository는 변경하지 않았습니다.

RED55는 getFacts 부재로 실패했습니다. GREEN56의 본문 변조는 기존 DECISION_FACT_HASH_MISMATCH를 반환했으며, 시험도 이 기존 오류를 보존하도록 수정했습니다. GREEN59는 다른 조직 반례의 UUID 형식이 잘못돼 Zod에서 거부됐고 정상 UUID로 수정했습니다. GREEN61은 관련 3파일 31건을 통과했습니다. source/조직/모드 혼입, DB 중복 identity, 요청 중복·순서·누락, 501개 identity 분할과 비용 입력 누락 거부를 확인했습니다. 실제 PG 효과는 다음 준비 측정으로 확인합니다.


## 원장 한 조회의 native fact 일괄 검증

getLedgerRevision은 저장 원장·항목 행과 고정 hash를 먼저 대사합니다. 그 뒤 같은 boundary와 모든 항목의 정확한 직렬화 본문을 키로 잡고 native fact 입력을 한 번에 검증합니다. 각 항목의 나머지 근거·모델·공급 입력·전력·지원료 검증은 그대로 수행합니다. 개별 항목의 native fact 검증만 이 한 호출의 정확한 키가 일치하면 중복하지 않습니다.

검증 전에 키를 고정하므로 검증 이후 line·boundary·source·hash가 달라지면 원래 개별 검증을 다시 호출합니다. 이 Set은 한 getLedgerRevision 호출의 지역 변수이며 다음 조회나 쓰기 명령과 공유하지 않습니다. 쓰기 검증은 이 proof가 있어도 생략하지 않습니다. 저장 원장 hash, 실제 관계형 행 대사, 항목 개수 및 caller의 현재 권리 검사는 유지합니다.

RED65에는 기존 fixture가 11항목인데 10으로 기대한 시험 오류가 포함됐습니다. 이를 고친 RED66에서 전체 검증 기대 1회와 실제 개별 검증 11회의 차이를 확인했습니다. GREEN67은 관련 3파일 33건 통과입니다. 다음 조회의 재검증, line·boundary·source·hash 변경의 개별 재검증, 관계형 원시 열 변조와 항목 누락 거부를 확인했습니다. 실제 PG 준비 비용과 화면 p95 효과는 아직 재측정 전입니다.


## 청구 materialization 부재 조회의 단일 호출 batch

verifyLines는 조직·자료 모드별로 명시된 고정 line ID를 묶고 기존 JSONB contains 조건을 최대 500개씩 한 SELECT에 담습니다. 조회 부재 결과를 저장하지 않아 다음 호출은 다시 DB를 읽습니다. sourceFact 유무나 태그만 보고 materialization 조회를 생략하지 않습니다. 실제 matching proof에는 원래 load·checkLine·ancestor 순환 검증을 적용합니다. 여러 matching proof가 있으면 임의로 하나를 고르지 않고 각각 검증합니다.

고정 proof가 없으면서 sourceLineKey가 billing:으로 시작하거나 billing_ 태그가 있으면 기존처럼 거부합니다. verifyLedger의 고정 청구 원장이 없는 분기와 saveLedgerRevision의 바로 연속된 line 검증에만 이 batch를 사용합니다. 기존 단일 verifyLine, positive proof 재현 및 현재 권리를 확인하는 호출자 경로는 유지합니다. 쓰기 transaction 전체 cache나 새 DDL은 없습니다.

RED72에서 verifyLines 부재를 확인했습니다. GREEN75는 관련 4파일 43건 통과이며 lint76도 통과했습니다. 단위 시험은 실제 matching proof의 load/checkLine 호출과 ancestor 전달, 검증 오류 전파, 부재 태그 거부, 다른 조직, missing proof, 다음 호출 재조회, 501 ID 분할을 확인합니다. 이 시험의 matching proof는 호출 경계 mock이며 실제 청구 원천의 양수 SQL 검증을 대체하지 않습니다. 앞선 v7의 ledger batch는 실제 PG에서 단독 측정하지 않았으며, 결합 patch v8의 후속 측정과 구분합니다.


조직 UUID의 대소문자는 domain.assertSameEnterpriseScope의 기존 계약대로 동일 조직으로 비교합니다. fact batch가 이를 문자열의 정확한 대소문자 비교로 새로 거부하는 반례를 RED79에서 확인했고, UUID 비교만 기존 계약에 맞춰 GREEN80의 관련 3파일 37건을 통과했습니다. 다른 조직·모드·source 거부는 유지하며 source ID와 source record identity의 대소문자는 바꾸지 않습니다. format81/lint82도 통과했습니다.


### v11 서비스 입력 매핑 조회 경계

`ReadDecisionServiceInputs.execute`의 첫 read callback 지역 Map만 사용합니다. key는 scope 전체와 sourceId/serviceKey의 canonical 배열이며 저장한 것은 repository current Promise입니다. 원천 종류별 `requireReadAccess`, lineage/fact 조회, 대상 개정 검증, 결과 hash, 마지막 fresh snapshot의 현재 권리·service head 검사를 공유하지 않습니다. 기존 validatedMappings 대상 검사 범위는 유지합니다. 내부 쓰기 call site가 없고 execute 종료 시 Map을 버리므로 쓰기 tx 전체·다음 호출·다음 snapshot 캐시가 아닙니다. 실패한 Promise도 현재 요청을 실패시키며 다음 execute에서 새 조회합니다. 매핑이 null이어도 같은 요청의 부재만 공유하며 다음 요청의 새 매핑을 확인합니다.

RED87 중복 조회 2건 실패, GREEN92 30건 통과, FORMAT91 통과입니다. 다른 키 시험의 정렬 기대 실패 GREEN89는 제품 결함으로 기록하지 않으며 원본 로그를 보존합니다. 현재 권리 회수 시험은 네 번째 guard 호출에서 실패해 결과를 반환하지 않습니다. 같은 정상 조회는 guard 5회와 별도 readSnapshot 2회를 유지합니다.


### v12 fact 고정 decode와 warm 본문 대사

`DrizzleDecisionFactRepository.parseFactRow`는 readonly token이 있는 database와 writable=false일 때만 exact raw row를 `fact` namespace로 공유합니다. 순수 `decodeFactRow`의 schema/hash·관계열·고정시각 대사만 포함하며 각 public 호출의 scopeCheck, 요청 identity, getFacts의 반환 scope/source/중복/순서, getFact의 parentPresent 반환은 기존 위치에서 계속 실행합니다. 원래 DB/write tx는 token이 없어 검증을 재수행하고 writable=true는 명시적으로 우회합니다. helper는 exact row 전체(본문·열·Date 포함)를 키로 clone하여 원본·반환값 변조를 분리하며 실패 eviction과 close/new snapshot 경계를 기존대로 유지합니다.

새 fact 시험은 반환 missingFields 배열 변조가 다음 값에 섞이지 않음, 같은ID/hash 주장 아래 raw 본문 변경 거부와 실패 재검증, 조직/고정열/ingestedAt 변조 거부, 새snapshot·일반write 저장소 재검증을 확인합니다. 현재권리 판정은 포함하지 않습니다. warm projection helper는 workspace basis/table, job input/result, review fixed evaluation/body, options fixed portfolio/evaluation, followup fixed comparison/pins만 비교합니다. current role/state/time을 통째로 deepEqual하지 않으며 현재 접근 거부 반례는 profile의 별도 마지막 단계로 유지합니다.


### v14 대안 관계 행 batch와 raw execute 수명 경계

개인 checkpoint에 decision-case repository/RO helper/기존 RO unit의 변경 전 바이트와 hash를 보존하고 listAlternativeRevisions의8개 호출자를 읽었습니다. 목록의 고정 alternative revision IDs에 대해 components/classification_refs/cost_refs를 조직·mode 조건으로 각각 한 번 조회해 지역 bundle로 넘깁니다. readAlternative의 원래 payload schema/hash/metadata·관계 행 대사, 현재 case/target/policy와 각 component 원천 조회는 계속 실행합니다. 본문 검증값이나 권리 판단은 memo하지 않으며 snapshot을 합치지 않습니다. 빈 목록은 child 조회0회입니다. parent revision ID로 나누므로 같은 entity와 같은 component ID의 서로 다른 revision이 섞이지 않습니다. 단일 getAlternativeRevision 경로는 기존 관계 SELECT를 유지합니다.

RED105은 개별 조회와 목록의 값/표시순서/ID/metadata 동등성을 통과하면서 child SELECT6회가3회 기대에 실패했습니다. 최종 GREEN109는 다른 org/mode·목록 id/case/duplicate/metadata, 누락·변조·중복 child, 다음 조회의 component 원천 거부를 포함해5파일49건을 통과했습니다. 현재 원천 거부 unit은 FixedReferenceReader의 현재 거부를 모사한 호출 경계이며 실제 PG 권한 회수 시험으로 승격하지 않습니다.

P3 raw execute 반례 RED104은 cached/uncached 지연 Promise가 close 뒤 rows를 반환해2건 실패했습니다. 두 분기의 await 직후 active 재검사만 추가해 GREEN106을 통과했고 기존 codec/clone/실패 eviction/금지 SQL·write passthrough 의미는 유지했습니다. 현재4개 fact call은 모두 await하므로 실제 제품의 권리 우회 증거는 없습니다. 이 변경은 snapshot 수명 방어 경계입니다.
