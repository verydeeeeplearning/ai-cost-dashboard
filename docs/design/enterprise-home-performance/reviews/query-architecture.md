# 조회 구조·Clean Architecture 독립 검토

검토일은 2026-10-15입니다. 이 문서는 현재 소스와 기존 진단 자료를 읽고 작성한 설계 검토입니다. 제품 소스·시험·DB·서버를 변경하거나 실행하지 않았습니다. 지연 감소와 새 설계의 동작은 아직 검증하지 않았습니다.

## 판단

우선 적용 후보는 `measurement_imports`의 **같은 읽기 snapshot 내부 SQL 재사용**입니다. 이어서 수입 원문의 파싱·해시 대사도 정확한 행을 키로 삼아 같은 snapshot 안에서 재사용할 수 있습니다. 이 두 변경에는 DB migration이나 저장 요약 테이블이 필요하지 않습니다.

현재 목록 계약을 유지하면서 단순히 SQL에서 페이지를 먼저 자를 수는 없습니다. 현재 fingerprint는 작업 개정 목록이 아니라 **전체 작업의 권한 적용 후 DTO, 담당자 후보, 기준 시각**을 해시합니다. 원천이 제한된 작업도 마스킹해서 목록과 전체 집계에 남습니다. 전체 결과를 값까지 같게 유지하려면 페이지 밖 작업의 투영 결과도 계산하거나, 그와 동등한 결과를 만든다는 근거가 필요합니다.

따라서 중기는 전체 투영의 반복 비용을 줄이는 배치 조회와 고정 검증 재사용을 먼저 설계하는 것이 맞습니다. 페이지 밖 상세 검증을 생략하는 단계와 영속 요약은 아래 선행조건을 해결하기 전까지 보류합니다. 이는 최적화 전체의 보류가 아니라, 기존 의미를 바꾸는 최적화의 적용 경계를 정한 것입니다.

## 확인한 근거와 한계

- `output/enterprise-performance-diagnosis-20261015/REPORT.md`와 `sql-profile-keys.json`에서 홈 재현의 limit 25는 반환 3건·logger 259회이며, limit 1은 반환 1건·249회입니다. `measurement_imports`는 limit 25에서 서로 다른 매개변수 조합 3개가 각각 15회, 합계 45회입니다. 두 읽기 snapshot은 독립된 캐시를 사용합니다.
- 위 수치는 실제 route factory·저장소를 별도 합성 PGlite DB에서 실행한 진단입니다. 실제 시연 서버의 SQL trace, 운영 PostgreSQL의 실행계획, 운영 락·인덱스 비용은 아닙니다. DB 엔진 변경이나 인덱스 추가의 근거로 충분하지 않습니다.
- `HANDOFF.md` 상단은 2026-10-14 UI/UX 검증에서 성능 목표를 제외한 이력과 기존 실패를 보존합니다. 이번 성능 설계가 과거 전체 품질 판정이나 고객 연결 보류를 변경하지 않습니다.
- 한국어 문장은 `C:/Users/aquap/.codex/skills/korean-plain-writing/SKILL.md`를 적용했습니다. 아래 판단은 코드 읽기 근거이며 실행 검증 결과가 아닙니다.

## 보존해야 할 목록 계약

### 집계 대상과 마스킹

`manage-decision-work-items.ts:343`은 `scan()`으로 얻은 현재 작업 전체를 `project()`에 통과시킵니다. `project()`는 허용된 접근 제한을 만났을 때 해당 작업을 제거하지 않습니다. 제목·사유·원천·관리 가능 여부를 제한한 DTO를 반환합니다. 따라서 `aggregateScope`와 `summary.scope`의 이름이 `authorized_work_items`라고 해서 SQL에서 원천 권한을 만족하는 행만 골라야 한다는 뜻으로 해석하면 안 됩니다.

| 항목 | 현재 계산 | 잘못 바꾸기 쉬운 점 |
| --- | --- | --- |
| `summary.all` | 마스킹 작업을 포함한 전체 `all.length`입니다. | 원천 접근 가능한 작업 수만 세면 값이 달라집니다. |
| `summary.mine` | 전체 DTO 중 담당자 ID가 현재 actor ID와 같은 수입니다. | 페이지의 내 작업 수를 전체 집계로 쓰면 안 됩니다. |
| `summary.unassigned` | `assignmentStatus !== 'assigned'`인 수입니다. | 담당자 ID가 null인 작업뿐 아니라 비활성 담당자 작업도 포함합니다. |
| `summary.overdue` | 전체 DTO 중 `priority.tier === 0`인 수입니다. | 기한이 지난 종료 작업은 제외됩니다. 제한된 원천 작업은 기한 조건을 만족하면 포함될 수 있습니다. |
| `coverage.complete` | 전체 DTO가 모두 `sourcesVisibility === 'complete'`인지 확인합니다. | 현재 페이지만 완전하다고 전체 coverage를 true로 바꾸면 안 됩니다. |
| `coverage.maximumScanned` | 현재 500입니다. | 무제한 탐색이나 조용한 잘라내기는 다른 계약입니다. |

근거는 `manage-decision-work-items.ts:215`, `:251`, `:365`, `:403` 및 `decision-workflow-repository.ts:109`입니다. 현재 저장소는 501건을 읽어 500건 초과를 명시적으로 거부합니다. 501번째를 버리고 성공시키는 설계는 같지 않습니다.

### 현재 권리가 바꾸는 값과 순서

`project()`의 `complete`는 알려진 원천 수와 현재 접근 가능한 원천 수를 비교한 결과입니다. 제한 여부는 단순 표시 색상이 아닙니다.

- `title`과 `reason`은 제한 안내로 바뀝니다.
- `sources`, `serviceId`, `targetRevisionId`, `occurrence`가 달라지거나 비워집니다. 검토 요청에는 `reviewTarget()`의 별도 연결 검증도 있습니다.
- `policyRisk`는 원천이 complete이고 저장 신호가 major·matched일 때만 반영됩니다. 따라서 권리 회수로 complete가 깨지면 우선순위 tier가 달라질 수 있습니다. 현재의 `sourceEligible`과 저장 `match`를 임의로 같은 개념으로 합쳐서는 안 됩니다.
- `dueAt` 자체는 마스킹하지 않습니다. 기한 초과 tier 0은 원천 완전성과 독립적으로 상태·기한·asOf로 계산합니다.
- `canManage`는 현재 write 권한과 process 목적의 원천 접근까지 확인한 값입니다. read 허용 결과만으로 대신할 수 없습니다.
- 담당자의 현재 멤버십은 `assignmentStatus`, unassigned 집계, 담당자 후보와 fingerprint에 영향을 줍니다.

정렬은 **tier 오름차순 → 기한 오름차순(null은 마지막) → workItemId의 `localeCompare`**입니다. `workflow.list()`의 updatedAt 내림차순 목록을 재사용하면 정렬 계약이 달라집니다. SQL UUID 정렬·문자열 정렬이 현재 `localeCompare`와 같다는 가정도 고정 UUID 자료로 먼저 대사해야 합니다.

근거는 `manage-decision-work-items.ts:194`, `:215`, `:240`, `:256`, `:358`과 `src/domain/enterprise/decision-work-item.ts`의 `workItemPriority()`입니다. 기존 통합 시험도 권리 변경 뒤 partial 마스킹·occurrence 제거·POLICY_RISK 제거·canManage false와 이전 fingerprint 거부를 확인합니다(`test/integration/http/enterprise/decision-work-items.test.ts:363`).

### fingerprint와 cursor

현재 fingerprint는 다음 식입니다(`manage-decision-work-items.ts:372`).

```text
SHA-256(canonicalJson({ scope, asOf, all: 정렬한 전체 DTO, options: 담당자 후보 }))
```

즉 `state`, 개정 ID, 권리 head만 모은 해시와 같은 값이 아닙니다. 페이지 밖 제목·사유·원천 가시성·canManage 또는 담당자 이름이 바뀌어도 fingerprint가 달라질 수 있습니다. fingerprint와 직접 연결되는 전체 DTO를 만들지 않고, 더 작은 revision 벡터를 해시해 대체하면 현재 알고리즘과 의미가 달라집니다. 동등한 변화 감지를 목표로 하더라도 기존 cursor 호환과 해시 형식 전환을 별도로 정해야 합니다.

cursor는 scope·filter·asOf·fingerprint·afterId를 담고, 15분 이내 asOf를 유지합니다. 현재 필터 결과에서 afterId를 찾지 못해도 `FINGERPRINT_CHANGED`입니다. 페이지별 재조회에서 권리 변경으로 tier가 바뀌는데 이전 afterId만 믿으면 누락·중복이 생길 수 있습니다. SQL 페이지를 먼저 읽고 권리를 적용하면 빈 페이지, 잘못된 nextCursor와 summary도 생길 수 있습니다.

`ReadDecisionHome.execute()`는 두 snapshot에서 같은 asOf로 전체 fingerprint를 비교합니다. 첫 snapshot의 caseLinks·trend를 재사용하는 구조는 아닙니다. 최종 snapshot에서 목록과 링크·추세를 구성한 결과를 반환합니다(`read-decision-home.ts:174`). 이 검사를 없애거나 두 snapshot을 하나로 합치는 변경은 성능상 단순 정리가 아니라 동시 변경·현재 권리 계약의 변경입니다.

## 안전한 최소 변경

### 1. `measurement_imports`의 읽기 snapshot SQL 재사용

`readonly-query-snapshot.ts:40`의 허용 테이블 목록에 `measurement_imports`를 추가하는 것이 가장 작은 후보입니다. SQL+매개변수 타입·값이 같을 때만 재사용하고, 기존의 오류 제거·종료 후 접근 거부·반환값 복사·함수/잠금/다중 문장 제외는 유지합니다.

이 테이블은 불변 테이블이 아닙니다. `validateImport()`, `rejectImport()`, `confirm()`이 state·generation·validation_hash를 바꿉니다(`enterprise-measurement-repository.ts:319`, `:345`, `:369`). 그러나 실제 `readSnapshot()`은 repeatable read read only를 먼저 설정한 뒤 wrapper를 만들고, 끝나면 폐기합니다(`enterprise-observation-unit-of-work.ts:546`). **같은 snapshot에서 같은 원시 행을 재사용할 수 있다는 판단**과 **요청 사이에 수입 기록이 불변이라는 판단**을 구분해야 합니다.

기존 두 snapshot 사이 공유, 쓰기 저장소의 원본 DB 공유, `FOR UPDATE` 결과 캐시는 제안하지 않습니다. 관측된 45회가 세 ID×두 snapshot 수준으로 줄어드는 것을 확인하되, 캐시 reset과 호출 흐름을 포함한 실제 logger로 확인해야 합니다. 수치 감소나 지연 개선율을 현재 확정할 수는 없습니다.

### 2. 수입 기록의 파싱·고정 검증 재사용

SQL 결과를 재사용해도 `getImport()`는 호출 때마다 `importRow()`를 실행합니다. `importRow()`는 raw bytes 해시, 원문 파싱, records/errors의 canonical 비교, 결과 정의 연결과 스키마 조건을 다시 검사합니다(`enterprise-measurement-repository.ts:253`). SQL 캐시만으로 이 CPU 비용은 없어지지 않습니다.

후속 후보는 `getImport()`에서 `memoReadonlyFixedProof()`를 사용해 **수입 검증이라는 작업 종류, scope, 정확한 row 전체**를 키로 삼는 것입니다. ID나 `sourceHash`만으로 키를 만들면 state·generation·validationHash·payload·raw bytes의 차이를 숨길 수 있습니다. 결과 정의 등 참조 대사도 같은 snapshot 안에서 수행해야 합니다. 기존 `lockImport()`·쓰기·현재 권리 판단은 이 검증 캐시로 옮기지 않습니다. 기존 fixed proof와 namespace가 충돌하지 않도록 검증 종류를 키에 명시합니다.

이 변경 뒤에도 각 사용 목적과 현재 권리는 호출할 때마다 판단해야 합니다. `memoReadonlyFixedProof()`의 주석도 고정 본문·참조의 무결성 재사용과 현재 권리·purpose·retention 판단을 구분합니다(`readonly-query-snapshot.ts:97`).

### 3. 적용 전후의 국소 검증

필요한 새 검증은 단순 구현 복제가 아니라 변경의 경계를 확인해야 합니다.

1. 같은 snapshot의 중복·동시 `getImport`는 한 SQL과 한 고정 검증을 공유하고, 수정한 반환 객체가 다른 호출에 영향을 주지 않아야 합니다.
2. scope/dataMode/ID가 다르면 공유하지 않아야 합니다. snapshot을 닫은 뒤 호출과 늦은 결과 반환은 거부해야 합니다.
3. 두 snapshot 사이 import 상태·멤버십·근거 권리 변경은 새 조회에 반영돼야 합니다. 쓰기 트랜잭션과 `FOR UPDATE`는 우회하지 않아야 합니다.
4. 원문·payload·연결 변조는 기존과 같은 `INTEGRITY_VIOLATION`으로 실패해야 합니다. 실패한 검증을 성공 캐시로 남기지 않아야 합니다.
5. 같은 합성 요청의 items·summary·coverage·fingerprint·links·trend·status/error를 이전 구현과 대사하고, SELECT 횟수·파싱 횟수·canonical/clone 시간·응답 시간·메모리를 따로 기록해야 합니다.

## 중기 설계: 계약을 유지하며 반복 비용 줄이기

### 우선 실행 가능한 구조

목록 작성은 다음 책임으로 나눌 수 있습니다. 이는 내부 설계이며 API 응답·fingerprint 알고리즘은 당장 바꾸지 않습니다.

1. **원본 묶음 읽기:** 현재 작업 identity/revision, signal, 담당자 후보와 필요한 고정 참조를 같은 snapshot에서 묶어 읽습니다. 500건·200명 상한과 데이터 모드·조직 격리를 그대로 지킵니다.
2. **고정 검증:** 중복 참조를 정확한 키로 모아 한 번씩 스키마·원문·관계·계산을 검증합니다. 기존 평가 repository의 검증을 우회하지 않고, 동일 validator를 단건·배치 경로에서 공유합니다.
3. **현재 접근 투영:** 각 작업·각 원천·각 purpose의 권리·retention·현재 멤버십을 적용해 현재와 같은 DTO를 만듭니다. 특정 원천의 접근 실패가 다른 원천을 오염시키지 않도록 `isolated()`의 reference 수집 경계를 유지합니다.
4. **집계·해시·페이지 구성:** 현재 전체 DTO의 정렬, summary, coverage, canonical fingerprint, cursor 검사를 그대로 수행합니다. caseLinks·trend는 현재와 같이 선택된 페이지에서만 구성합니다.
5. **두 snapshot 재검증:** 첫 결과 pin과 최종 snapshot의 투영을 같은 asOf로 비교합니다. 이 단계는 별도 계약 개정 전까지 보존합니다.

이 구조는 여전히 작업 수에 비례하는 현재 권리 투영을 수행합니다. 대신 전체 참조 그래프를 작업마다 반복 읽고 재현하는 비용을 줄입니다. `Promise.all()`로 기존 순차 루프만 바꾸는 것은 배치 조회가 아닙니다. 같은 DB 연결의 병렬 실행 효과를 입증하지 못하며, reference collector의 가변 상태와 오류 순서·메모리에도 영향을 줄 수 있습니다.

`ObservationReferenceReader.isolated()`는 새 collector를 만들되 같은 snapshot DB를 사용합니다(`enterprise-observation-unit-of-work.ts:89`). 이를 없애고 원천 전체를 하나의 collector에 합쳐 한 번에 허가하면, 읽을 수 있는 원천만 남기는 partial 처리가 통째로 forbidden 처리될 수 있습니다. 고정 데이터의 로딩을 공유해도 판단과 reference 집합은 원천별로 분리해야 합니다.

### 포트와 계층 경계

- 애플리케이션은 `ObservationReadPorts`와 별도 reader 포트의 타입에 의존합니다. SQL·Drizzle·PGlite 타입을 use-case DTO나 도메인에 넘기지 않습니다.
- 새 배치 포트는 `getMany...`와 같이 scope·ID 집합·필요한 검증 결과를 타입으로 정합니다. 임의 SQL 조건 문자열이나 애플리케이션 콜백을 repository에 전달하지 않습니다.
- `DrizzleDecisionWorkItemReader`는 현재 `DrizzleDecisionWorkflowRepository.currentWorkItems()`에 위임합니다. 일반 `workflow.list()`는 updatedAt 순이므로 현재 우선순위 페이지의 대체 포트가 아닙니다.
- 고정 자료의 검증은 repository/검증 어댑터에서 기존 규칙을 공유하고, actor/purpose/current time에 따른 판단과 마스킹은 기존 애플리케이션 정책을 공유합니다. 인프라에서 `canManage=true`를 저장해 권한 판단의 정본으로 삼지 않습니다.
- readSnapshot 내부의 loader·memo는 그 callback의 수명에 묶습니다. 전역 Map, React/Next 요청 캐시 또는 프로세스 단위 캐시로 넓히지 않습니다. 현재 결과가 actor에 따라 달라지는 점도 키 설계에 반영해야 합니다.
- 최종 조립은 `server-container.ts`와 현재 UoW 구성 경로에 연결합니다. 다른 계층에서 별도 DB 연결을 열면 동일 snapshot 보장이 깨집니다.

### 아직 보류하는 페이지 우선 조회

첫 snapshot에서 revision ID 목록만 읽고 최종 snapshot의 페이지 상세만 확인하는 설계는 현재 전체 fingerprint와 같지 않습니다. 적용하려면 다음 중 어느 계약을 선택할지 먼저 정해야 합니다.

- **현재 계약 그대로:** 전체 DTO와 정확히 같은 canonical 입력을 저렴하게 만들 수 있는 조회·권리 투영을 구현합니다. 필드별 의존성·예외·시간 조건·current head를 모두 대사해 이전 구현과 값까지 같은 fingerprint를 증명해야 합니다. 이 경우에도 목록 fingerprint는 전체 항목을 보아야 하므로 완전한 O(page size) 요청이라고 표현할 수 없습니다.
- **명시적 새 계약:** 목록 일관성 토큰을 revision/권리/담당자 버전 벡터 등으로 정의하고, 현재 `all` DTO 해시와의 차이, 오류·무효화 범위, cursor 버전 전환, 기존 cursor 처리, API·클라이언트 변경을 설계합니다. 이는 단순 성능 패치의 범위를 넘으며 별도 판단이 필요합니다.

두 경우 모두 제한된 작업의 존재·마스킹·순위·summary·coverage와 페이지 밖 변화의 무효화 정책을 명시해야 합니다. 단순한 `WHERE permitted=true LIMIT n`, 원시 dueAt 정렬, `COUNT(*)` 집계만으로 계약을 보존했다고 판정할 수 없습니다.

## migration과 저장 요약 판단

| 선택지 | 지금 필요 여부 | 판단 근거 |
| --- | --- | --- |
| RO SQL·고정 검증 재사용 | 필요합니다. 우선 검토 후보입니다. | 기존 테이블·기존 wrapper·기존 memo만으로 구현할 수 있습니다. |
| scoped 배치 읽기와 내부 투영 분리 | 중기 후보입니다. | 기존 포트와 adapter 확장으로 시작할 수 있고 migration이 선행 조건은 아닙니다. |
| 목록용 새 인덱스 | 지금은 결정할 근거가 부족합니다. | 기존 PK·scope 인덱스와 `ix_workflow_list`가 있으며, 관측 지연의 원인이 인덱스라는 실행계획이 없습니다. |
| 영속 목록 요약·read model | 지금은 필수가 아닙니다. | 현재 계산·권리·fingerprint 계약의 의존성이 크고 무효화 정책이 정해지지 않았습니다. |
| 평가 메타데이터 형식 조회 | 국소 중기 후보입니다. | 형식 없는 참조 탐색을 줄일 여지는 있으나, 형식 조회를 검증·현재 권리 허가로 취급해서는 안 됩니다. |

기존 스키마는 `drizzle/0024_enterprise_outcomes_measurements.sql`의 `measurement_imports` PK·scope 인덱스와 `drizzle/0055_enterprise_decision_workflow.sql:54`의 목록 인덱스를 이미 가집니다. 인덱스가 이미 있다는 사실만으로 원하는 새 쿼리에 충분하다고 확정하지도 않습니다. 새 쿼리가 정해진 뒤 허용된 환경의 실행계획과 실제 비용으로 판단해야 합니다.

영속 read model을 선택한다면 최소한 원본 scope·workflow revision/hash·signal version/hash·참조 평가 format/ID/hash·검증 버전·의존 참조 manifest를 묶어야 합니다. 현재 actor 허가, 현재 canManage, 만료 후 권리, asOf별 overdue를 정적인 정본으로 저장하면 안 됩니다. 생성은 원본 publish와 같은 트랜잭션 또는 명시적 지연/일관성 계약을 사용하고, 과거 자료 backfill·누락·정정·버전 불일치·변조·재구축·관측·롤백을 설계해야 합니다. GET이 누락 요약을 생성하거나 원본을 고쳐 쓰는 방식은 현재 무쓰기 계약과 충돌합니다.

## 피해야 할 최적화 가정

| 가정 | 현재 소스에서 확인한 반례 |
| --- | --- |
| limit을 1로 줄이면 한 작업만 검증합니다. | `listInSnapshot()`은 전체 project 이후 slice합니다. 진단에서도 SQL은 259→249회입니다. |
| 원천 제한 작업은 집계에서 빼도 됩니다. | project는 마스킹 DTO를 반환하고 summary는 전체 DTO를 셉니다. |
| revision ID의 해시가 현재 fingerprint입니다. | 전체 정렬 DTO와 담당자 options·asOf를 해시합니다. |
| 불변 평가 ID면 읽을 때 재현을 생략할 수 있습니다. | `getSupplyChainById()`는 실제 row·안건·대안·분석 결과를 대사하고 `reproduceSupplyChainAtArtifact()`를 실행합니다. 생략은 현재 무결성 보증의 변경입니다. |
| SQL 캐시만 넣으면 수입 파싱 비용도 없어집니다. | getImport는 캐시 행을 받더라도 importRow를 다시 호출합니다. |
| SQL cache hit가 높으면 더 줄일 비용이 없습니다. | 현재 clone과 정확한 키 생성·canonical 비교 비용이 남습니다. 반대로 clone 삭제는 반환값 격리를 깨뜨립니다. |
| 캐시를 요청 간 공유하면 두 snapshot 비용을 안전하게 반으로 줄입니다. | measurement_imports 상태·현재 권리·멤버십과 정확한 row 확인을 다른 snapshot에서 다시 해야 합니다. |
| 기존 대안 N+1을 새로 고쳐야 합니다. | 현재 validateSupplyChain은 이미 listAlternativeRevisions를 사용합니다(`enterprise-evaluation-repository.ts:176`). |
| 함수가 있는 SELECT도 전부 캐시하면 됩니다. | 현재 classifier는 함수·잠금·세션 값·다중 문장을 보수적으로 제외합니다. currentWorkItems의 to_jsonb는 snapshot당 1회 reset이며, 이것만으로 반복 지연의 주원인이라고 할 수 없습니다. |
| 전체 검증을 Promise.all로 감싸면 같은 결과로 빨라집니다. | 동일 트랜잭션 연결, 원천별 collector, 오류 순서와 메모리 상한의 계약을 별도로 확인해야 합니다. |

## 설계 승인 전에 닫아야 할 항목

최소 변경은 범위와 검증 조건이 구체적이므로 구현 계획에 옮길 수 있습니다. 전체 투영의 배치화도 현재 API를 유지하는 별도 단계로 계획할 수 있습니다. 다음 세 항목은 페이지 우선 또는 영속 요약을 구현하기 전에 닫아야 합니다.

1. fingerprint를 정확히 보존할지, 버전 있는 새 토큰 계약으로 개정할지 결정해야 합니다. 해시 알고리즘을 바꾸면서 기존 cursor가 호환된다고 가정하지 않습니다.
2. 제한된 작업과 원천의 현재 마스킹·순위·집계·coverage에 대한 필드별 의존성을 정리해야 합니다. 개정 ID가 같아도 달라지는 시간·멤버십·권리·retention 입력을 포함해야 합니다.
3. 페이지 밖 데이터 변조·권리 회수·담당자 변경·기한 경과와 두 snapshot 사이 변경에서 이전 구현과 같은 성공/오류를 내는지 검증해야 합니다. 순수 read 경로와 저장 경로의 원자성·CAS·멱등성 검증은 구분합니다.

이 검토에서는 DB migration을 승인하거나 성능 목표 달성을 판정하지 않습니다. 지금 확인한 것은 변경 가능한 최소 경계와, 현재 목록 계약 때문에 별도 설계가 필요한 중기 경계입니다.

## 통합 설계 초안 후속 검토

`docs/design/DESIGN_enterprise-home-performance.md`의 2026-10-15 초안을 읽었습니다. 최소 변경과 현재 전체 투영 유지, 페이지 우선·영속 요약 보류라는 방향에 동의합니다. 설계를 막는 근본 결함은 찾지 않았으며, 구현자가 잘못 해석할 수 있는 다음 세 항목의 보완을 요청했습니다.

| 우선순위 | 대상 절 | 보완 사항 |
| --- | --- | --- |
| P1 | 4.3·HP-10 | `observationReferences.isolated()`의 원천별 reference 수집·판단 경계를 명시해야 합니다. 고정 데이터 로딩은 공유할 수 있지만 모든 reference를 합쳐 한 번에 허가하면, 현재 부분 접근 가능한 DTO가 통째로 거부될 수 있습니다. |
| P2 | 3절 두 snapshot·HP-11 | 두 snapshot에서 비교하는 것은 `workItems.fingerprint`이며 caseLinks/trend 전체 해시가 아닙니다. 페이지 밖 변화도 all/options에 영향을 주어야 현재 fingerprint가 바뀝니다. 권리 head만 바뀌고 유효 투영은 같은 경우까지 감지한다고 보증해서는 안 됩니다. |
| P2 | 3절 정렬·HP-12 | tier ASC → dueAt ASC(null last) → workItemId.localeCompare, inactive 담당자도 포함하는 unassigned, 종료상태를 제외하는 overdue를 명시하면 SQL 대체 구현의 의미 차이를 줄일 수 있습니다. |

위 항목은 부모에게 전달했으며 통합 설계 문서는 직접 수정하지 않았습니다. 후속 반영과 실제 구현·검증 완료를 이 문서로 대신하지 않습니다.
