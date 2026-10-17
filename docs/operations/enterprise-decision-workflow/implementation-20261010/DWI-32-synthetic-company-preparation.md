# DWI-32 합성 기업의 고정 설정 준비

이 기록은 명시 prepare POST로 합성 기업의 실행 설정과 매출 mapping을 저장하고 복원하는 묶음입니다. 실제 고객 연결·배포·구매·실현 편익을 확인한 기록이 아닙니다. 후속 검증은 저장된 실행 fact를 정상 계획·적용 증거·범위·비교로 연결하는 자동 producer와 정상 유지 구간의 이력 adapter를 확인합니다.

## 저장과 조회

- `createSyntheticCompanySettingsRoutes`가 GET `/api/organizations/:organizationId/enterprise/synthetic-company-settings`와 POST `.../prepare`를 제공합니다.
- 입력은 demo mode, 고정 case·select decision·evaluation·fingerprint·alternative와 서버 profile key입니다. 임의 JSON·원천 수치·source ID 입력은 받지 않습니다.
- 기본 profile key는 `company/customer-support/1`입니다. 명시 API 선택과 단일 service target, 정상 external key mapping의 정확한 service revision·기간을 대사합니다. `customer-support`와 기존 합성 시연의 `support`는 서버가 명시한 원천 key입니다. 원천 숫자나 단계 이름으로 역할·대안을 추론하지 않습니다.
- case가 고정한 complete 성과 정의가 있으면 그 개정을 사용합니다. 없을 때만 서버 정책에 따른 정의를 정상 `ServiceOutcomes.save`로 저장합니다. 비용 변화와 품질 비율 조건은 정상 `Observations.revise`와 monitor 등록 경로를 사용합니다.
- 설정은 기존 E02의 source·rights·state·native capture·evidence에 저장합니다. 신규 DDL은 없습니다. 설정 본문에는 profile hash, 고정 coverage/cohort/monitor, feed binding과 `PreparedSyntheticCommercialFeed`를 보존합니다.
- scope와 고정 선택을 검증한 뒤 deterministic slot의 transaction advisory lock을 잡습니다. 현재 case/선택 head를 다시 대사하며 같은 slot의 설정 변경은 충돌로 거부합니다. 설정과 mapping, monitor, 감사, 멱등 완료는 같은 transaction에 저장됩니다.
- GET은 현재 read 권리·source state·원문 보존·hash·고정 평가를 확인합니다. 두 snapshot 사이에 현재 권리와 동일 자료를 재검사합니다. GET이나 factory 재시작이 설정을 생성하지 않습니다.

## 고정 commercial 범위의 재사용

`ManageSyntheticCommercialBinding`은 조직·mode·service·성과 정의·기간·단위의 정확한 범위로 E02 source와 mapping UUID를 결정합니다. 정상 prepare helper의 optional identity를 사용하며 기존 정상 E02 검사를 생략하지 않습니다. 회사의 select decision을 다시 기록해도 같은 commercial 범위의 mapping은 재사용합니다. 회사 설정 자체는 각 선택의 불변 기록으로 남습니다.

`createSyntheticCompanyCommercialResolver`는 X02의 고정 plan에서 받은 definition·기간·단위로 해당 mapping만 읽습니다. 최신 설정이나 첫 후보를 선택하지 않습니다. 다른 단위·기간·정의는 같은 binding으로 대체하지 않습니다. 내부 업무에 매출 확인을 필수로 추가하지 않습니다.

## 검증 기록

- RED: `dwi32-company-sql-red-01`. 아직 없는 route factory 때문에 실패했습니다.
- 실제 SQL GREEN: `dwi32-company-sql-green-06`, 1 fixture·1 시험, 81.96초. 명시 API 선택부터 기본 회사 template, E02 저장, monitor 등록, 재시작 복원, GET 0 write를 확인했습니다.
- 반례: 임의 본문·중복 query·다른 fingerprint/alternative·profile 변경·현재 권리 회수·선택 head 변경을 거부합니다. 감사 insert 실패 때 source/capture/audit를 모두 rollback하고 같은 key/body 재시도는 성공합니다.
- 두 동시 POST가 서로 다른 멱등 key를 사용해도 같은 evidence를 반환하며 source와 capture는 각각 1개만 추가됩니다.
- 재선택은 다른 설정 evidence를 만들고 동일 commercial mapping을 보존합니다. exact X02 resolver는 정상 binding을 반환하고 다른 단위는 null입니다.
- `dwi32-company-final-arch-01`은 통과했습니다. 최종 type/lint 기록은 이어 확인합니다. 당시 type 실패의 회사 시험 count row 타입은 수정했고 병렬 model3 변경의 오류는 해당 담당자에게 전달했습니다.

기존 0~76 SQL·snapshot과 배포된 engine source는 이 묶음에서 변경하지 않았습니다. 위 시험은 현실적인 합성 자료를 정상 저장 경로로 처리한 검증이며 고객 연동 완료를 뜻하지 않습니다.

## 실행 사실과 부분 사용료 비교 후속 검증

POST `.../sync`는 같은 고정 선택의 설정을 정상 prepare로 저장하거나 기존 설정을 재사용합니다. 적용 사실이 없으면 `prepared_waiting_for_observation`입니다. 저장된 execution fact가 있으면 정상 실행 계획과 관측, typed 적용 범위, 비교 명령을 같은 transaction에서 수행합니다. 승인·기한·설정 준비는 적용 증거를 만들지 않습니다. scheduler의 source-arrival hook도 부모 transaction을 사용합니다.

응답의 `sourceRefresh`는 `source_refreshed`와 `received_facts_only`를 구분합니다. `collectedAt`은 저장된 원천 checkpoint의 `updatedAt`이며, 자료 소비 시각으로 대체하지 않습니다. 통합 원천의 전체 cursor에는 9개 fact kind가 포함됩니다. 전체 수집 권한이 없으면 이미 받은 자료만 소비하며 kind를 잘라 cursor를 넘기지 않습니다. 전체 수집은 해당 권한을 가진 scheduler의 책임입니다. 비용·품질·공수·실행에 필요한 읽기 권리는 별도로 검사하므로 그 실패를 수집 생략이나 성공으로 바꾸지 않습니다.

사용료 계획은 서버가 사전에 선언한 합성 가정입니다. 실제 사용료에서 역산하지 않습니다. 원래 전체 비용 계획은 보존하고 `model_api_usage_only` 부분 범위의 조정 원장과 실적 원장을 별도로 고정합니다. 원래 v2 입력 snapshot을 다른 boundary/ledger에 붙이지 않습니다. 새 E02 `synthetic-company-cost-scope/1` 근거가 원본 snapshot·파생 boundary·ledger·회사 설정의 정확한 ID/hash를 연결하며 현재 목적별 권리와 원문 보존을 확인합니다. D04의 고정 비교 조회는 계획 금액, 선언·채택 시각, E02 근거 hash와 부분 범위를 반환합니다. 전체 비용 절감이나 편익 달성으로 승격하지 않습니다.

과거 설정에 사용료 계획이 없으면 기존 본문·hash를 유지합니다. 현재 template에 새 계획이 생겼다는 이유로 과거 설정의 채택 사실을 만들지 않습니다. 새 선택으로 정상 준비한 설정만 새 계획을 보존합니다. 원천의 정의·cohort·기간·공수 역할이 고정 설정과 맞지 않으면 품질·공수 값은 unknown으로 남습니다. 원천 권리 실패와 계산 불가를 구분합니다.

- `dwi32-execution-producer-sql-green-05`: 기존 자동 producer의 실제 저장·rollback·재사용 검증입니다.
- `dwi32-execution-producer-scoped-sql-red-01`: v2 snapshot을 다른 범위로 해석하려는 경로가 무결성 검사에서 거부되었습니다. 기존 검사를 완화하지 않고 전용 E02 binding으로 분리했습니다.
- 후속 GREEN 시도 01~04에서 정상 E02 원천 위치·method·TCA 검증 ID 순서를 대사했습니다. `dwi32-execution-producer-scoped-sql-green-05`는 1 fixture·1 시험으로 통과했습니다. wrapper 총 74.44초, Vitest 65.88초입니다.
- 정상 partial 60/100→coverage→부분 사용료 비교 calculated, 원래 평가 fingerprint 보존, D04 두 snapshot 조회 0 write, late hydrate 403 시 evidence/capture/coverage/comparison/audit 전체 rollback, 같은 403 key 재전송, 정상 반복의 동일 기록 재사용을 확인했습니다.
- `dwi32-cost-scope-unit-02`: 비용 범위 접근 반례 4건 통과입니다.
- `dwi32-settings-compat-unit-01`: 과거 설정에 계획 자동 채택 금지와 고정 대상·기채택 금액 변경 충돌 3건 통과입니다.
- `dwi32-continuity-consumer-green-02`, `dwi32-monitor-readside-unit-01`: 저장된 권리·보존 중단 이력이 있거나 연속 구간을 입증할 이력이 없으면 undetermined로 리셋합니다. 같은 경제 sample은 정상 유지 시간을 늘리지 않습니다. 리셋 이후 실제 새 관측의 충분한 정상 구간은 다시 해제할 수 있습니다.

후속 묶음에서도 기존 0~77 SQL·snapshot과 engine artifact는 변경하지 않았습니다. 전체 품질 명령과 실제 Next 제품 화면 확인은 통합 담당 기록에서 이어 확인합니다. C의 scoped SQL은 브라우저 검증이 아니며 실제 source-refreshed 전체9kind 수집·source-arrival 새평가·품질/공수 일치 원천의 화면 양수 검증을 대체하지 않습니다.


### 2026-10-12 새 회사 원천과 고정 설정 2의 검증 중간 기록

기본 준비 경로는 `company/customer-support/2`와 독립 `commerce-decision-facts/3` 원천을 사용합니다. 과거 설정 1과 원천 1·2의 본문, 고정 평가, 매핑 개정 hash는 보존합니다. 새 원천은 명시한 1000건 모집단과 품질 정의, 원천 역할 key를 공급합니다. 기존 1000건 자료를 100건 모집단으로 재해석하지 않습니다. 기존 지원 시연의 매핑 전환은 서버 template의 최초 개정, 이유, 기간, 업무 개정, 배분 및 전체 hash가 모두 일치할 때만 정상 매핑 명령으로 수행합니다. 사용자 매핑이나 수정된 매핑은 충돌로 거부합니다.

`dwi32-company-profile2-sql-green-06`에서 실제 HTTP 명령의 `source_refreshed`, 정상 실행·관측·coverage 및 품질 계획 0.95와 관측 0.93까지 확인했습니다. 같은 시험은 공수의 선언 역할을 얻지 못해 전체 실패했습니다. 당시 공수를 0으로 보완하거나 성공으로 표시하지 않았습니다. 고정 평가의 analysis model과 정확한 operating pin에서 현재 권리를 검사한 선언 역할을 읽도록 수정했습니다.

`dwi32-company-profile2-sql-green-07`은 수정 후 시험이지만 초기 공용 공개 원천 권리 등록 단계에서 실패했습니다. 새 ECOS 공식 SPA의 fragment가 기존 권리 위치 검증에 맞지 않았습니다. 담당자가 원문을 보존하고 권리 근거를 허용된 불투명 문서 식별자로 수정했습니다. 이 실행을 공수 양수나 새 자동 평가의 완료 증거로 사용하지 않습니다.

`dwi32-company-v3-source-unit-03`은 1파일 2건 PASS입니다. 동일 경제 source identity의 재생성 보존, 업무·기간 격리, 전체 배치와 7개씩 읽은 페이지의 완전 일치, 잘못된 cursor 거부를 검증했습니다. 실제 SQL의 공수 양수, 새 자동 평가 생성, 과거 선택·평가 보존 assertion은 다음 직렬 SQL에서 확인합니다. 전체 타입·빌드 및 브라우저 검증은 통합 담당자가 관리합니다. 과거 source manifest는 당시 검증 범위의 기록으로 보존하며 새 원천의 최종 manifest와 혼용하지 않습니다.


### 2026-10-12 설정 2의 정상 자동 경로 GREEN09

`dwi32-company-profile2-sql-green-09`는 1fixture 1시험 PASS입니다. Vitest는 111.21초, guard를 포함한 runner는 119.61초입니다. 정상 공개 원천 권리 등록부터 전체 원천 수집 권한이 있는 actor의 `source_refreshed`, 실행 plan·관측·typed coverage·비교 저장, 동일 case의 새 workflow 평가 한 건 추가까지 통과했습니다. 기존 선택·평가 fingerprint와 매핑 최초 개정 hash는 변경하지 않았습니다. 명시 서버 template과 일치하는 mapping만 정상 개정으로 해제하며 사용자 mapping은 충돌로 거부합니다.

회사 정책은 operating model에 실제 선언된 단일 `operator`를 명시 등록합니다. 역할 alias와 단계 이름으로 추론하지 않습니다. `dwi32-company-role-policy-red-03` 실패 뒤 `dwi32-company-role-policy-green-03`의 2파일 4건이 통과했습니다. settings에 저장한 원천 `support-reviewer`와 고정 역할 `operator`의 대응도 SQL에서 대사합니다. 현재 권리·operating hash·고정 model manifest를 검사한 결과만 채택합니다.

독립 기대값은 품질 계획 950/1000=0.95와 원천 직접 joint 통과 930/1000=0.93, 공수의 사전 고정 review-only 계획 12,000분과 동일 역할 관측 9,000분의 비교입니다. 감소 공수는 3,000분이고 현금 절감은 null입니다. 사용료 부분 계획은 전체 원래 비용 계획과 분리하며 전체 비용 절감으로 승격하지 않습니다. 받은 사실만 소비하는 경로, 고정 자료 재사용, 늦은 403의 모든 DB 부작용 rollback과 같은 key의 403 replay도 같은 SQL 시험에 포함합니다.

raw source의 partial 표시를 숫자와 배치 종료로 완료 cohort에 승격하지 않는 capture eligibility를 추가했습니다. `dwi32-company-quality-closure-red-01` 실패 뒤 `dwi32-company-quality-closure-green-01` 2파일 3건이 통과했습니다. 모집단 1000을 100으로 바꾸거나 joint 통과 관측이 없으면 완료로 판정하지 않습니다.

최종 C source snapshot은 `dwi32-company-profile2-source-manifest-20261012.csv`입니다. 과거 scoped GREEN05 manifest는 당시 상태로 보존합니다. 공유 파일은 기록 당시 참조 hash이며 다른 담당자의 후속 편집을 동결하지 않습니다. SQL 로딩 뒤 응답 cast만 실제 DTO로 고친 변경은 런타임을 바꾸지 않았고 통합 type에서 따로 확인합니다. SQL fixture는 종료됐습니다. 새 설정 2의 실제 브라우저 단일 새로고침 여정, 통합 빌드·전체 회귀는 통합 담당자의 후속 검증입니다. 독립 scheduler tick의 같은 여정을 명시 sync 시험으로 대체했다고 기록하지 않습니다.
