# 권한·무결성·동시성 독립 검토

검토일은 2026-10-15입니다. 통합 작업 폴더 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`의 현재 소스와 `output/enterprise-performance-diagnosis-20261015/REPORT.md`를 정적으로 검토했습니다. 제품 코드·테스트·DB·서버를 변경하거나 실행하지 않았습니다. 아래의 시험 항목은 후속 구현의 수용 조건이며, 이번 검토에서 통과한 시험이 아닙니다. Graft MCP의 해당 파일 조회는 색인된 정의가 없다고 반환하여 통합 폴더의 실제 파일과 행을 직접 확인했습니다.

## 결론

`measurement_imports`의 동일 읽기 snapshot 안에서 중복 SELECT와 성공한 파싱·무결성 검증을 재사용하는 안은 조건부로 채택할 수 있습니다. 수명은 요청 전체가 아니라 하나의 명시적인 읽기 snapshot입니다. 상태·세대·검증 해시가 바뀌는 수입 행을 불변 자료로 취급하거나, 저장된 권리 본문을 현재 권리로 취급해서는 안 됩니다.

목록 필터와 페이지 자르기를 SQL로 옮기는 안은 바로 적용할 수 없습니다. 현재 fingerprint는 페이지 밖 항목을 포함한 모든 작업의 **권리 적용 후 DTO와 담당자 선택지 전체**를 해시합니다. 전체 권리·원천 검증을 생략한 페이지 조회는 같은 계약의 최적화가 아닙니다. 페이지 밖 자료의 손상으로 지금은 요청이 실패하는 경우까지 달라집니다. 이 계약을 유지하는 가벼운 전체 투영과 의존 자료의 일괄 조회를 먼저 설계해야 합니다. 모든 의존 관계를 검증할 수 없다면 SQL 페이지화는 후속 단계로 남기는 것이 맞습니다.

고정 요약과 현재 권리를 분리하는 방향은 타당합니다. 다만 고정 요약에는 완전한 원천 의존 목록과 검증 가능한 고정 참조가 있어야 합니다. 제목·안건 링크·금액·그래프·발생 이력·정책 위험·수정 가능 여부는 현재 권리를 적용한 뒤에만 반환합니다. 과거 검증 성공이나 요약의 존재 자체는 접근 허용의 근거가 아닙니다.

## 현재 계약과 보존할 동작

| 계약 | 확인한 근거 | 설계에 주는 제약 |
| --- | --- | --- |
| 두 번의 읽기 snapshot | `src/application/enterprise/use-cases/read-decision-home.ts:178`, `:182`, `:188` | 첫 snapshot과 최종 새 snapshot의 fingerprint를 비교하고 최종 snapshot의 결과만 반환합니다. 두 snapshot을 합치거나 첫 결과를 반환하지 않습니다. |
| DB 격리와 캐시 수명 | `src/infrastructure/db/enterprise-observation-unit-of-work.ts:546`, `:549`, `:580` | `repeatable read read only` 설정 뒤 wrapper를 만들고 `finally`에서 닫습니다. 같은 snapshot 내부의 동일 행 재사용과 새 snapshot의 권리 재조회는 서로 다른 계약입니다. |
| 전체 목록 fingerprint | `src/application/enterprise/use-cases/manage-decision-work-items.ts:343`, `:372`, `:405` | 모든 투영 DTO와 담당자 선택지가 해시 입력입니다. 요약과 coverage도 페이지에 국한되지 않습니다. |
| 표시 권리와 수정 권리 분리 | 같은 파일 `:159`, `:215`, `:216`, `:225` | 원천별 `read` 결과가 complete/partial/restricted를 만들며, `enterprise.write`와 원천의 `process` 검사가 별도로 `canManage`를 결정합니다. `complete === canManage`가 아닙니다. |
| 제한된 원천의 가림 | 같은 파일 `:231`, `:256`, `:267`, `:272` | 일부 원천만 허용돼도 작업 행은 남습니다. 제목·사유·발생 이력·링크용 참조를 현재 규칙대로 가립니다. |
| 링크와 그래프 | `src/application/enterprise/use-cases/read-decision-home.ts:45`, `:60`, `:64`, `:141`, `:151` | complete이며 서비스가 있고, 정확히 하나의 고정 평가가 연결되어야 합니다. 대상 서비스·안건·평가·기간을 대사합니다. 다른 최신 평가로 대체하지 않습니다. |
| 읽기와 계산 가능성 분리 | `src/application/enterprise/use-cases/manage-decision-work-signals.ts:97`, `:104`, `:157` | 원천을 읽을 수 있어도 비교 상태가 calculated가 아니면 comparable=false입니다. 이를 접근 거부와 합치지 않습니다. |
| 응답 저장 금지 | `src/infrastructure/http/routes/enterprise-decision-home-api.ts:48` | HTTP 응답은 `private, no-store`입니다. 서버 공용 결과 캐시나 브라우저 저장 캐시를 이번 최적화에 추가하지 않습니다. |

## 1. measurement_imports 재사용

### Raw SELECT

현재 `getImport`는 `id + organization_id + data_mode`를 조건으로 원행을 읽고 파싱합니다(`src/infrastructure/db/repositories/enterprise-measurement-repository.ts:306`). 일반 SELECT의 SQL 본문과 타입을 구분한 매개변수가 기존 캐시 키입니다(`src/infrastructure/db/readonly-query-snapshot.ts:16`, `:47`, `:52`). `measurement_imports`를 허용 목록에 추가하더라도 이 키와 명시적인 RO wrapper 적용 범위를 유지해야 합니다.

`measurement_imports`는 mutable 테이블입니다. `validateImport`, `rejectImport`, `confirm`은 `state`, `generation`, `validation_hash`를 변경합니다(`src/infrastructure/db/repositories/enterprise-measurement-repository.ts:341`, `:355`, `:463`). 테이블이 mutable하다는 사실만으로 동일 repeatable-read RO snapshot의 재사용을 금지할 필요는 없습니다. 대신 다음 snapshot에서 이전 값을 재사용하지 않아야 합니다.

채택 조건은 다음과 같습니다.

1. 새 허용 대상은 기존 정적 일반 SELECT 규칙만 통과합니다. `FOR UPDATE`·`FOR SHARE`, 함수·세션 값·복수 문장 등 기존 제외 규칙을 유지합니다(`src/infrastructure/db/readonly-query-snapshot.ts:19`).
2. SQL과 매개변수가 다르면 다른 항목입니다. 조직·dataMode·ID 중 하나라도 다른 조회가 같은 캐시 항목을 쓰지 않습니다. raw row cache에는 actor를 억지로 더하지 않아도 되지만, 반환 자료에 권리 판정 결과를 섞어 넣지 않습니다.
3. `rows: []`는 같은 snapshot 안의 정상적인 부재 결과로 재사용할 수 있습니다. 새 snapshot에서는 다시 읽습니다. 부재를 허용이나 기본값 0으로 바꾸지 않습니다.
4. 실행 실패의 Promise는 캐시에서 제거하여 재시도합니다. 현행 rejected Promise 제거 규칙을 보존합니다(`src/infrastructure/db/readonly-query-snapshot.ts:168`).
5. 반환 객체와 Buffer/Uint8Array를 호출자끼리 공유하지 않습니다. 현재 clone 계약을 보존합니다(`src/infrastructure/db/readonly-query-snapshot.ts:70`, `:174`). clone 제거는 별도 소유권·불변성 설계가 없으면 범위에 넣지 않습니다.
6. snapshot 종료 시 폐기하고, 진행 중 Promise가 늦게 완료돼도 결과를 반환하지 않습니다(`src/infrastructure/db/readonly-query-snapshot.ts:148`, `:173`, `:184`).

### 파싱과 무결성 proof

`importRow`는 JSON을 파싱하는 데서 끝나지 않습니다. DB의 mutable 열을 payload 위에 덮어 상태·세대·validationHash를 복원하고, 열과 payload의 일치, 원문 SHA-256·바이트 수·권리 본문 해시, CSV/JSON 재파싱 결과, 고정 결과 정의와 도메인 계약을 검증합니다(`src/infrastructure/db/repositories/enterprise-measurement-repository.ts:253`, `:257`, `:267`, `:277`, `:282`, `:297`). 이 전체 성공 결과만 재사용합니다.

권장 키의 의미는 다음과 같습니다. 실제 구현 표기는 기존 도구의 계약에 맞출 수 있습니다.

```text
RO snapshot token
  + proof namespace / proofKind = measurement_import
  + import 검증 규칙 버전
  + organizationId + dataMode
  + exact row 전체
      id, service_id, definition_revision_id, measurement_kind,
      source_hash, mapping_revision_id, state, generation,
      validation_hash, raw_bytes, payload, created_by, created_at 등
```

기존 `memoReadonlyFixedProof`를 이용하면 수명은 wrapper의 WeakMap에 묶이고, `exactRow`의 타입을 구분한 직렬화와 성공 결과 clone을 이미 제공합니다(`src/infrastructure/db/readonly-query-snapshot.ts:95`, `:113`, `:119`, `:126`, `:134`). 같은 `measurement` namespace를 쓸 경우 `proofKind`를 넣어 dataset proof와 의미를 구분합니다. `parserVersion`은 payload에 포함되지만 검증 구현의 버전도 설계에 명시합니다.

ID, sourceHash, generation, payload가 주장하는 해시만으로 만든 키는 부족합니다. 원문 바이트를 바꾸고 저장 해시를 그대로 둔 손상, 동일 generation에서 payload를 바꾼 손상, 서비스·정의 연결을 바꾼 손상을 가릴 수 있습니다. exactRow에 바이트를 포함하는 비용을 줄이려면 동일 snapshot에서 이미 읽은 원행에 발급한 검증 토큰처럼 **확인된 내용과 수명이 연결된 방식**이 필요합니다. 미검증 sourceHash를 신뢰하는 축약 키로 바꾸지 않습니다.

같은 row에서 proof가 읽는 고정 결과 정의는 동일 snapshot의 DB 자료입니다. snapshot을 넘어 proof를 재사용하면 그 정의나 별도 연결 자료가 바뀌었는지 새로 대사해야 합니다. 현재의 exactRow 키는 이런 요청 간 재사용을 허용하는 증명이 아닙니다.

`getImport`의 성공 결과는 저장 당시의 rights 본문을 포함합니다. 이것은 현재 권리 허용 결과가 아닙니다. 현재 binding 접근은 `requireCurrentRights`와 현재 시각의 용도별 판정을 다시 수행합니다(`src/application/enterprise/workload-result-binding-access.ts:128`, `:132`, `:144`). 고정 packet 검증도 현재 `read/internal_report`를 먼저 확인한 뒤 과거 rights/state를 수치 재현에 사용합니다(`src/application/enterprise/verify-fixed-workload-result-packets.ts:68`, `:70`, `:83`). 이 호출을 import proof 내부로 넣거나 proof hit 때 생략하지 않습니다.

### 쓰기와 실패 경계

쓰기 저장소는 RO token이 없으므로 `memoReadonlyFixedProof`가 기존 검증을 매번 실행해야 합니다(`src/infrastructure/db/readonly-query-snapshot.ts:114`). `lockImport`의 `FOR UPDATE`, expectedGeneration 검사, 검증 해시 비교, 현재 권리 검사와 상태 전이는 유지합니다(`src/infrastructure/db/repositories/enterprise-measurement-repository.ts:312`, `:326`, `:376`, `:379`, `:384`). 목록에서 이미 읽었거나 `canManage=true`였다는 이유로 쓰기 경로의 검사를 줄이지 않습니다.

실패 proof는 실패를 정상 부재나 접근 제한 DTO로 바꾸지 않고 원래 오류로 전달합니다. 기존 rejected Promise 제거를 유지합니다(`src/infrastructure/db/readonly-query-snapshot.ts:128`). 같은 snapshot 안에서 동시 호출은 진행 중 Promise 하나를 공유할 수 있으나, 실패 뒤에는 다시 검증해야 합니다. 잘못된 원문이 수정됐다는 외부 사건을 기다리기 위해 재시도하는 것과 일시적인 의존 조회 실패를 다시 시도하는 것을 구분합니다.

## 2. SQL 필터·페이지화의 위험과 정확한 경계

현재 목록은 최대 500건을 검증한 뒤 정렬·요약·fingerprint를 만들고 필터와 페이지를 적용합니다(`src/infrastructure/db/repositories/decision-workflow-repository.ts:109`, `src/application/enterprise/use-cases/manage-decision-work-items.ts:343`, `:358`, `:365`, `:372`, `:376`, `:385`). 이 순서는 다음 의미를 가집니다.

- `all`은 현재 표시 규칙대로 가려진 제한 작업도 포함합니다. 원천을 읽지 못하는 행을 SQL INNER JOIN이나 WHERE 조건으로 통째로 빼지 않습니다.
- `mine`은 현재 actor의 서버 userId를 기준으로 합니다. cursor나 query의 actor 값을 쓰지 않습니다.
- `unassigned`는 `assigneeUserId IS NULL`만 뜻하지 않습니다. 탈퇴·비활성·삭제 담당자의 `assignee_inactive`도 포함합니다. 현재 선택지는 active membership과 미삭제 user를 조건으로 합니다(`src/infrastructure/db/repositories/decision-work-item-reader.ts:55`, `src/application/enterprise/use-cases/manage-decision-work-items.ts:259`, `:369`).
- `overdue`는 열린 작업의 dueAt이 asOf보다 엄격하게 이전인 경우입니다. resolved/dismissed는 제외하며 같은 시각은 overdue가 아닙니다(`src/domain/enterprise/decision-work-item.ts:54`).
- 정렬은 tier, dueAt(null은 뒤), workItemId 순서입니다. tier의 POLICY_RISK는 complete인 signal에서만 주어집니다. 권리 적용 전 저장 severity만 SQL tier에 쓰면 제한 작업의 순서가 달라지고 가려진 위험 상태가 간접 노출될 수 있습니다(`src/application/enterprise/use-cases/manage-decision-work-items.ts:240`, `:358`).
- summary는 필터 전 전체 목록에 대한 수치이고 coverage도 전체 목록의 complete 여부입니다. 페이지의 `count(*)`로 대신하지 않습니다.
- 모든 DTO와 담당자 이름·역할·선택지 변경이 기존 fingerprint에 영향을 줍니다. workflow의 generation만 모은 해시는 동등하지 않습니다.
- 페이지 밖에서 현재 원천 검증 중 발견한 무결성 손상도 현재는 요청 실패입니다. 페이지 본문만 검증하는 변경은 이 실패 계약을 축소합니다. 성능 개선으로 자동 승인할 수 없습니다.

### 권장 진행 순서

첫 구현에서는 raw SELECT와 같은 snapshot의 proof 재사용을 먼저 적용하고 측정합니다. 두 snapshot과 전체 투영 fingerprint는 유지합니다.

그 다음에는 전체 작업의 작은 descriptor와 원천 의존 목록을 모아 현재 권리·상태·담당자를 일괄 조회하는 설계를 검토합니다. 이 descriptor가 **현재 전체 DTO와 같은 결과 및 오류를 만들 수 있는지**를 기존 경로와 대사합니다. 페이지의 링크·그래프·상세 원문은 뒤에서 로드해도 되지만, 전체 fingerprint·요약·coverage·우선순위의 원천 검증을 대체할 수 있어야 합니다.

SQL에서 ID 후보만 먼저 고른 뒤 현재 권리를 적용하고 충분한 행이 나올 때까지 추가 조회하는 방식도 현재 계약의 직접 대체가 아닙니다. 제한 작업을 계속 표시하는 현행 규칙, 전체 summary, 전체 fingerprint, 페이지 밖 손상 감지를 모두 따로 해결해야 합니다. 새 경량 stamp를 도입하려면 각 DTO 필드와 오류에 영향을 주는 의존 관계를 누락 없이 포괄하는 증거가 선행돼야 합니다.

500건 제한과 담당자 200명 제한을 `LIMIT pageSize`로 숨기지 않습니다. 초과 시 기존 `VALIDATION_REQUIRED`를 유지합니다(`src/infrastructure/db/repositories/decision-workflow-repository.ts:118`, `src/infrastructure/db/repositories/decision-work-item-reader.ts:59`). 상한 확대는 별도 제품 계약입니다.

### Cursor

현재 cursor는 서명된 권한 토큰이 아니라 엄격히 검사하는 탐색 위치입니다. 필드는 organizationId, dataMode, filter, asOf, fingerprint, afterId로 고정되어 있습니다. 정확한 key 집합·문자열 형식·UUID·시각을 검사하고, 현재 전체 fingerprint와 비교한 뒤 afterId가 해당 filtered 목록에 실제 존재하는지 확인합니다(`src/application/enterprise/use-cases/manage-decision-work-items.ts:306`, `:325`, `:375`, `:383`). 홈 HTTP 경로는 cursor 2,000자 제한과 중복 query 거부도 수행합니다(`src/infrastructure/http/routes/enterprise-decision-home-api.ts:21`, `:40`).

SQL keyset에 tier/dueAt 등을 추가하더라도 client가 보낸 정렬 키를 그대로 신뢰하지 않습니다. 서버의 현재 scope·권리·asOf와 동일한 집합에서 afterId의 실제 정렬 키를 확인합니다. 다른 필터·조직·모드·기간의 cursor를 재사용하거나 존재하지 않는 afterId를 보내면 현재 오류 의미를 유지합니다. 동일 집합 내의 다른 유효 afterId를 선택하는 행위는 현행에서도 탐색 위치 변경이며, 이 때문에 추가 권한을 얻어서는 안 됩니다.

asOf는 정렬과 15분 cursor 일관성용 시각입니다. 현재 권리 검사 시각이 아닙니다. 미래 또는 15분 초과 asOf는 `FINGERPRINT_CHANGED`이며(`src/application/enterprise/use-cases/manage-decision-work-items.ts:339`), 최종 snapshot의 `requestNow`로 현재 권리를 다시 확인합니다(`src/application/enterprise/use-cases/read-decision-home.ts:184`). asOf를 권리 검사에 넣으면 오래된 허용 시각으로 만료를 우회할 수 있습니다.

## 3. 고정 요약과 현재 권리 분리

고정 proof가 안전하게 재사용하는 대상은 고정 문서의 형식·버전·해시·참조 연결·계산 재현입니다. 공급망 proof는 저장 행의 hash 열과 payload 대사 외에도 안건, 대안, 분석 결과 receipt와 계산 artifact를 대사합니다(`src/infrastructure/db/repositories/enterprise-evaluation-repository.ts:156`, `:169`, `:196`, `:212`, `:238`). 요약의 해시가 같다는 사실만으로 이 검증을 삭제하지 않습니다.

고정 요약에 필요한 내용은 검증된 evaluation format/version, evaluation ID, caseRevisionId와 대상 service, 고정 fingerprint와 입력/결과 hash, 등록 계산 artifact, 고정 기간, 고정 요약 값, 그리고 표시 필드별 원천 의존 목록입니다. 별도 저장을 도입할 경우 그 요약이 현재 증명된 고정 문서와 일치함을 검증할 계약이 필요합니다. 홈 GET에서 요약을 INSERT/UPDATE하는 방식은 RO 경계를 바꿉니다. 새 저장 구조 없이 같은 snapshot 안에서 계산한 메모리 projection부터 시작할 수 있습니다.

현재 권리 단계는 매 최종 새 snapshot에서 수행합니다.

1. 현재 사용자·조직 membership·role·action과 데이터 종류 접근을 확인합니다.
2. 현재 source control의 상태, currentRightsRevisionId와 rights 원문의 scope/source 연결을 확인합니다. null head나 잘못된 연결은 허용이 아닙니다(`src/infrastructure/db/enterprise-observation-unit-of-work.ts:72`, `:75`, `:81`).
3. 해당 경로가 요구하는 `read`, `process`, `internal_report`와 시각·보존 조건을 확인합니다. read-only 화면이라는 이유로 기존 report 조건을 빼거나, 단순 read에 process를 추가하지 않습니다.
4. 원천별 허용 결과로 complete/partial/restricted, 비교 가능성, canManage를 따로 만듭니다. 현재의 isolated reference reader도 유지하여 한 원천의 실패가 다른 원천의 참조 모음을 오염시키지 않습니다(`src/application/enterprise/use-cases/manage-decision-work-items.ts:165`, `:200`, `src/infrastructure/db/enterprise-observation-unit-of-work.ts:91`).
5. 표시를 허용한 데이터만 최종 DTO에 넣고, 그 DTO로 전체 fingerprint·summary·coverage를 만듭니다. caseLinks와 trend는 최종 snapshot에서만 만듭니다.

첫 snapshot 이후 권리가 회수되거나 담당자가 탈퇴한 경우, 새 snapshot의 변경된 DTO 때문에 fingerprint가 달라지면 `FINGERPRINT_CHANGED`를 반환합니다. 과거 DTO와 새 권리 결과를 합쳐 200 응답을 만들지 않습니다. 목록 자체는 그대로여도 그래프 접근만 회수된 경우에는 현행 catch 범위에 따라 그래프를 unavailable로 돌리고 과거 금액을 남기지 않습니다(`src/application/enterprise/use-cases/read-decision-home.ts:161`, `test/unit/application/enterprise/read-decision-home.test.ts:124`, `:141`).

두 번째 snapshot이 시작된 이후 commit된 권리 변경은 그 repeatable-read snapshot에서 보이지 않을 수 있습니다. 이번 설계의 보장은 **최종 새 snapshot에서 보이는 현재 권리**입니다. 응답 송신 직전까지 실시간 회수를 보장한다고 표현하지 않습니다. 이를 강화하려면 별도 격리·동시성 계약이 필요합니다.

## 4. 형식 탐색·ID 충돌·오류 분류

현재 observation reference는 TCA, economic, legacy/workflow, supply-chain 순으로 확인하고, `target_revision`은 이어서 서비스·안건·대안 등도 확인합니다(`src/infrastructure/db/enterprise-observation-unit-of-work.ts:256`, `:269`, `:277`, `:295`, `:335`). 평가 형식별 탐색을 줄일 때 아래 조건이 필요합니다.

- 캐시 키는 최소한 snapshot + scope + reference kind + ID + authoritative format/version입니다. 평가 ID 하나만으로 전역 성공·실패·허용 결과를 캐시하지 않습니다. 다른 테이블의 UUID 공간은 자동으로 하나가 되지 않습니다.
- SQL의 format 열은 라우팅 힌트입니다. format 열·payload 형식·schema version·engine version·안건·대상 서비스가 대사되기 전에는 검증 성공이 아닙니다. 저장소의 typed verifier를 유지합니다(`src/infrastructure/db/repositories/enterprise-evaluation-repository.ts:247`, `:268`, `:424`).
- 신규 형식 참조는 검증된 discriminator로 직접 읽을 수 있으나, 기존 참조에서 형식을 추정하거나 첫 null을 최종 부재로 처리하지 않습니다. legacy fallback을 유지하고 미지원 형식과 실제 부재를 구분합니다.
- 형식별 조회의 정상 null은 같은 snapshot에서 음수 캐시할 수 있습니다. 무결성 실패·미지원 schema·계산 artifact 부재를 null로 바꿔 다음 형식이나 최신 평가를 대신 선택하지 않습니다.
- 같은 raw ID가 여러 논리 대상에 유효할 수 있는 상황을 시험합니다. 기존 우선순위를 바꾸려면 그 의미 변경을 설계에 명시해야 합니다. SQL UNION 후 `LIMIT 1`처럼 암묵적으로 하나를 고르는 방식은 피합니다.
- 현재 홈 link는 관련 평가를 모아 정확히 한 건일 때만 사용합니다. 여러 평가가 연결되면 null이며 임의의 최신값을 고르지 않습니다(`src/application/enterprise/use-cases/read-decision-home.ts:46`, `:60`).

`NOT_FOUND/FORBIDDEN/EVIDENCE_ACCESS_REVOKED/VALIDATION_REQUIRED/VALIDATION_BLOCKED`의 표시 제한은 현행 허용 범위에서만 사용합니다. `INTEGRITY_VIOLATION`, `FINGERPRINT_CHANGED`, 미지원 schema/artifact, DB·parser 장애를 포괄 catch로 숨기지 않습니다. 정상 부재, 접근 제한, 계산 미확인, 손상, 시스템 장애는 서로 다른 상태입니다.

## 5. 구현 전 고정할 수용 조건

| 구분 | 최소한 확인할 입력과 기대 결과 |
| --- | --- |
| Raw 재사용 | 같은 SQL·매개변수의 동시·순차 getImport는 snapshot당 원조회 1회입니다. 다른 조직·mode·ID·매개변수 타입은 섞이지 않습니다. |
| 파싱 재사용 | 같은 exactRow의 parser/hash/domain 검증은 snapshot당 1회입니다. state/generation/validationHash 또는 bytes/payload가 바뀐 새 snapshot은 다시 검증합니다. |
| 손상 검출 | 같은 ID·sourceHash·generation을 유지하고 raw bytes, records/errors, rights payloadHash, 정의 참조, 서비스 열을 각각 바꾸면 기존과 같은 무결성 오류입니다. |
| 수명과 실패 | rejected Promise는 제거하고, 다음 호출은 재검증합니다. snapshot 종료 뒤 호출과 지연 완료 결과는 거부합니다. 반환 배열·객체·Buffer를 고쳐도 다음 조회 결과가 오염되지 않습니다. |
| 쓰기 | RO getImport 결과와 proof가 lockImport/CAS를 대신하지 않습니다. preview→validated→confirmed/rejected 전이, stale generation, 검증 hash 불일치, 회수된 현재 권리가 기존과 동일하게 처리됩니다. |
| 권리 | 첫/둘째 snapshot 사이 read 회수, process만 회수, report만 회수, null rights head, access_restricted, 만료 시각 경계, membership 탈퇴를 나누어 확인합니다. |
| 부분 제한·unknown | 일부 source만 허용하면 제목 가림·occurrence null·허용 source만 표시·정책 위험 비노출·link/trend 비노출·canManage 규칙이 같습니다. 읽기 허용이나 comparable 미확인이면 match=undetermined와 수정 제한을 유지합니다. |
| 전체 집합 계약 | 1건 페이지에서도 페이지 밖 개정·권리·담당자 변경과 손상을 검출합니다. 전체 summary/coverage/fingerprint와 500/200 초과 오류가 같습니다. |
| 페이지 의미 | null dueAt, dueAt=asOf, overdue, terminal, POLICY_RISK, 동일 정렬 키, 탈퇴 담당자, 필터별 0건, 마지막 페이지가 기존 경로와 같은 순서·요약·다음 cursor를 만듭니다. |
| Cursor 변조 | 잘못된 JSON·추가/누락 key·중복 query·다른 org/mode/filter·미존재 afterId·미래/15분 초과 asOf·변경 fingerprint를 거부합니다. 유효한 위치 변경도 권한을 넓히지 않습니다. |
| 형식과 충돌 | workflow/supply-chain/legacy 혼합, 평가와 다른 참조 테이블의 동일 ID, 거짓 format 열, 미지원 version, 여러 연결 평가, 고정 artifact 부재를 각각 확인합니다. |
| 무쓰기 | 홈 GET의 두 snapshot에서 INSERT/UPDATE/DELETE/DDL과 seed·요약 갱신·감사 쓰기가 새로 생기지 않습니다. 응답의 `private, no-store`를 유지합니다. |

기존 근거가 있는 시험은 `test/unit/infrastructure/db/readonly-query-snapshot.test.ts:98`, `:113`, `:135`, `:149`, `:171`, `test/unit/infrastructure/db/supply-chain-fixed-proof-snapshot.test.ts:90`, `:119`, `test/unit/application/enterprise/read-decision-home.test.ts:85`, `:108`, `:117`, `:124`, `:141`, `test/integration/http/enterprise/decision-work-items.test.ts:195`, `:364`, `test/integration/http/enterprise/decision-home.test.ts:17`입니다. 이 소스의 존재를 이번 변경의 실행 통과로 보고하지 않습니다.

## 검토 범위의 한계

이번 검토는 현재 소스와 진단 보고서의 계약을 확인한 설계 검토입니다. DB 격리의 운영 PostgreSQL 동작, 실제 고객 자료, 권리 회수 경쟁의 실행 재현, 성능 감소량은 검증하지 않았습니다. 제품 Agent 판단·모델 호출 경로를 변경하거나 실행하지 않아 Agent trace 검증을 수행하지 않았습니다. 최종 설계 초안이 작성되면 전체 fingerprint를 실제로 어떻게 보존하는지와 snapshot 간 재사용 여부를 다시 대사해야 합니다.
## 통합 설계 초안 추가 검토

`docs/design/DESIGN_enterprise-home-performance.md`의 2026-10-15 초안을 추가로 읽었습니다. 3절의 전체 DTO fingerprint, 4.1의 snapshot 수명, 4.2의 mutable 열·정확한 원행·검증판과 현재 권리 분리, 4.3의 전체 투영 보존을 채택한 방향은 현재 계약과 맞습니다. importRow가 읽는 결과 정의는 exactRow 외부 의존이지만 동일 RO snapshot 안에서 strict reader로 확인되므로 현 수명에서는 이를 memo 키에 별도로 직렬화하지 않아도 됩니다. snapshot 간 재사용으로 확대할 때에는 그 전제가 사라집니다.

다음 세 항목은 초안에 더 분명히 적는 것을 권고합니다. 이 평가는 제품 코드의 신규 결함 판정이 아니라 설계와 수용 기준의 누락 검토입니다.

| 우선순위 | 초안의 절 | 보강할 내용 | 근거 |
| --- | --- | --- | --- |
| P1 | 3절, 4.3, 8절 HP-11/14 | 페이지 밖의 정상 개정·권리 변경뿐 아니라 페이지 밖 raw payload/관계 손상도 현재 전체 검증에서는 요청 실패입니다. batch에서 이를 건너뛰지 않는 반례를 추가합니다. | `src/application/enterprise/use-cases/manage-decision-work-items.ts:346`, `:190`, `src/infrastructure/db/repositories/decision-workflow-repository.ts:120`, `:131` |
| P2 | 3절, 8절 HP-08/12 | asOf는 정렬 pin이고 현재 권리 시각은 새 snapshot의 requestNow입니다. 15분 cursor 안에서 read/report/process 만료가 일어나는 경우를 구분합니다. 최종 repeatable-read snapshot 이후 commit된 회수까지 보장한다고 표현하지 않습니다. | `src/application/enterprise/use-cases/manage-decision-work-items.ts:339`, `src/application/enterprise/use-cases/read-decision-home.ts:184`, `src/application/enterprise/workload-result-binding-access.ts:136`, `src/infrastructure/db/enterprise-observation-unit-of-work.ts:549` |
| P2 | 8절 HP-13 | workflow/supply-chain은 같은 평가 테이블의 PK 공간을 사용합니다. 충돌 시험은 TCA/economic/evaluation/service/case 등 서로 다른 참조 테이블의 같은 UUID로 표현하고, 거짓 format/미지원 version 시험을 별도로 씁니다. | `src/infrastructure/db/repositories/enterprise-evaluation-repository.ts:234`, `:415`, `src/infrastructure/db/enterprise-observation-unit-of-work.ts:256`, `:335` |

그 밖에 첫 구현 P1/P2를 막는 설계 결함은 이번 정적 검토에서 찾지 못했습니다. 채택 방향의 타당성과 실제 구현·실행 통과는 별개입니다.