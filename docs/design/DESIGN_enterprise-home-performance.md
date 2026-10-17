# Enterprise 홈 성능 최적화 설계

2026-10-15 남은 P3·P4 구현과 같은 Next webpack 생산 비교를 진행했습니다. [실행 계획](../plans/PLAN_enterprise-home-completion.md)과 [결과](../operations/enterprise-home-completion-20261015/README.md)에 안건·대안·평가·서비스 배치, 고정 검증 재사용, StrictMode 요청 공유와 146개 회귀를 기록합니다. 3개 합성 작업의 SQL은 186→102회, 실제 브라우저 새로고침 p50/p95는 888/1223→462/730ms입니다. 25/50/500개·501거부와 동시 요청의 기능 검증, 새 합성 DB의 3201 복원도 마쳤습니다. 동시20 batch 속도는 악화됐으며 운영 PG·Clerk·DWI-45와 프로젝트 전체 품질 완료로 확대하지 않습니다. 아래 남은 구현 표기는 이전 시점의 이력입니다.

2026-10-15 후속 목록 배치 요청으로 P3 중 등록 결과·등록 scenario의 네 evidence 테이블을 일괄 조회했습니다. [배치 계획](../plans/PLAN_enterprise-home-batch-optimization.md)과 [결과](../operations/enterprise-home-batch-optimization-20261015/README.md)에 SQL 220→186회, 75개 회귀, 배치가 적용된 홈의 현재 원천 제한·페이지 대조와 400회 응답 동일성을 기록했습니다. 실제 브라우저 약 1.29초와 반복 기준선에서 일관된 지연 개선을 확인하지 못했습니다. case/evaluation/service 전체 배치·운영 성능 목표는 남아 있습니다.

2026-10-15 후속 요청의 P0~P2 1차 구현·집중 회귀·전후 비교를 마쳤습니다. [실행 계획](../plans/PLAN_enterprise-home-first-optimization.md)과 [최종 결과](../operations/enterprise-home-first-optimization-20261015/README.md)를 따릅니다. SELECT·parser 감소와 큰 원문 반복 읽기의 개선은 확인했으나 일반 홈 지연의 일관된 개선과 전체 성능 목표는 확인하지 못했습니다. 아래 설계 작성 당시의 미구현 표기는 시점별 이력입니다.

작성일: 2026-10-15. 상태: 설계안입니다. 이번 요청은 설계 문서 작성과 독립 검토이며, 제품 코드 수정·성능 재시험·빌드·DB 변경은 수행하지 않습니다.

대상은 `/enterprise/{organizationId}/decision-home`과 해당 화면의 `GET /api/organizations/{organizationId}/enterprise/views/decision-home`입니다. 실제 작업 폴더는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다. 2026-10-14 UI/UX 완료 범위에서 제외했던 성능 작업을 이 문서로 자동 재개하거나, 기존 시험 결과를 변경하지 않습니다.

## 1. 설계 결론

첫 구현 단위는 **같은 읽기 전용 트랜잭션 안의 측정자료 조회와 검증 재사용**입니다. 다음 단위는 **현재 목록의 의미를 보존하는 관련 자료 일괄 조회**입니다. 기존 조회 캐시와 고정 무결성 검증 캐시를 사용하며, 첫 단계에는 새 DB 테이블이나 마이그레이션이 필요하지 않습니다.

홈의 처리 비용을 줄이되, `DecisionHomeDto`, 전체 목록 집계, 우선순위, 권한에 따른 표시 제한, 두 snapshot 사이의 변경 감지는 유지합니다. 목록을 먼저 25건으로 자르거나 평가 검증을 상세 화면으로 옮기는 방식은 현재 계약과 같지 않으므로 이번 기본 설계에 채택하지 않습니다. 저장 요약과 새로운 페이지 계약은 별도 후속 설계 후보입니다.

## 2. 근거와 현재 측정의 한계

진단 원본은 [성능·DB 조회 보고서](../../output/enterprise-performance-diagnosis-20261015/REPORT.md), [매개변수 조합별 SQL 계측](../../output/enterprise-performance-diagnosis-20261015/sql-profile-keys.json), [재현 스크립트](../../output/enterprise-performance-diagnosis-20261015/probe.ts)입니다. 당시 통합 HEAD는 `ca176a641ec14bd0edee45ea78e32f881e7f7d38`이며, 계측에는 해당 폴더의 미커밋 파일도 사용했습니다. 실제 구현 전에는 영향 파일의 현재 원문과 해시로 기준선을 다시 고정합니다.

| 구분 | 확인한 값 | 해석 |
| --- | --- | --- |
| 실제 3201 시연 서버의 홈 API | 1,407 / 1,322 / 1,357ms, 3건 반환 | 합성 인증·개발 Next 서버의 세 번 호출입니다. p95가 아닙니다. |
| 별도 메모리 PGlite의 같은 3개 합성 업무 | SELECT 257회 + 설정 2회 | 실제 route factory·저장소의 Drizzle logger 계수입니다. 기존 서버의 SQL 스트림이나 wire 전체 계수가 아닙니다. |
| 측정자료 수입 기록 조회 | 매개변수 조합 3개, 각각 15회, 합계 45회 | 서로 다른 원천 45개가 아니라 같은 3개를 반복 조회했습니다. |
| 반환 limit 1 | SQL logger 249회, SELECT 247회 | 전체 목록 검증을 먼저 수행하므로 한 건만 반환해도 대부분의 비용이 남습니다. |
| 후속 별도 재현 지연 | limit 25에서 약 590 / 560ms, limit 1에서 약 526ms | Next·Clerk·브라우저가 제외됐습니다. 실제 서버 지연과 빼서 차이의 원인을 확정하지 않습니다. |
| CPU 샘플 | 깊은 복사 약 64ms, canonical JSON 정리 관련 약 97ms | 한 번의 샘플입니다. profiler 시작 비용 약 209ms는 요청 병목에서 제외했습니다. |
| 기존 캐시 | 한 요청에서 raw hit 1,439회, fixed proof hit 144회 | 캐시는 작동합니다. 남은 중복과 키 생성·복사·파싱 비용을 구분해야 합니다. |

이번 설계 작성에서는 새로운 성능 측정을 수행하지 않습니다. DB 실행계획·잠금·인덱스가 원인이라는 결론도 아직 없습니다. 과거 검토에서 제안한 개별 대안 조회의 일괄 전환은 현재 `validateSupplyChain`에 이미 반영돼 있어 신규 작업으로 중복 등록하지 않습니다.

## 3. 반드시 보존할 현재 동작

근거는 [홈 유스케이스](../../src/application/enterprise/use-cases/read-decision-home.ts), [작업 목록 유스케이스](../../src/application/enterprise/use-cases/manage-decision-work-items.ts), [응답 DTO](../../src/application/enterprise/dtos/decision-home.ts)입니다.

| 계약 | 보존할 동작 |
| --- | --- |
| 조직·모드·사용자 | 조직 UUID, demo/customer, 현재 사용자·조직 멤버십으로 범위를 검사합니다. 고객 모드의 합성 시험을 실제 고객 연동으로 기록하지 않습니다. |
| 제한된 작업 | `partial`·`restricted` 작업을 단순 삭제하지 않습니다. 현재 마스킹 DTO와 summary.all 포함 여부를 그대로 대조합니다. |
| 표시와 관리 권한 | 제목·사유·연결 업무·발생 정보·sourcesVisibility·canManage를 같은 입력에서 같은 결과로 반환합니다. read 허용이 process·write 허용을 뜻하지 않습니다. |
| 정렬 | `priority.tier ASC → dueAt ASC(null last) → workItemId.localeCompare` 순서입니다. priority는 현재 접근 가능한 신호와 고정 asOf에도 의존합니다. 일반 workflow.list의 updatedAt 정렬로 대체하지 않습니다. |
| 집계 | all/mine/unassigned/overdue 및 coverage.complete는 현재 전체 투영 목록을 기준으로 합니다. unassigned에는 담당자 ID가 null인 경우와 비활성 담당자가 포함됩니다. overdue는 `priority.tier === 0`이며 기한이 지난 종료 작업은 제외합니다. |
| fingerprint | 조직·모드·asOf·전체 투영 DTO all·담당자 후보 options의 해시입니다. ID나 revision 목록만의 해시로 축소하지 않습니다. |
| 두 snapshot | 첫 목록과 두 번째 목록의 workItems.fingerprint 대조를 유지합니다. caseLinks/trend 전체를 해시하는 계약은 아닙니다. 첫 snapshot의 현재 권리 결과를 두 번째로 전달하지 않습니다. |
| 시각과 최신성 | asOf는 정렬·cursor의 기준 시각이며, 현재 권리는 두 번째 snapshot에 전달한 requestNow 시각으로 확인합니다. 두 번째 snapshot이 관측하지 못한 이후 commit까지 즉시 반영한다고 보장하지 않습니다. |
| cursor | 조직·모드·필터·asOf·fingerprint·afterId 연결, 최대 15분 유효 범위와 만료·변경 오류를 유지합니다. |
| 제한·오류 | 현재 전체 작업 500건 상한, 요청 limit 1~50, 미지원 버전·변조·현재 권리 철회 오류를 보존합니다. 모르는 값은 null·사유로 유지합니다. |
| 페이지 밖 손상 | 현재 전체 투영이 읽는 페이지 밖 원문·관계가 손상돼 요청이 실패하는 동작도 보존합니다. 이번 batch 최적화로 손상된 자료를 건너뛰지 않습니다. |
| 조회 무쓰기 | GET에서 감사·업무·평가·측정자료·요약 테이블을 새로 쓰지 않습니다. HTTP의 `private, no-store`를 유지합니다. |

`aggregateScope='authorized_work_items'`라는 이름만으로 제한된 작업이 결과에서 제거된다고 해석하면 안 됩니다. 현재 코드는 근거 접근 제한을 DTO에 반영하고, 그 DTO를 집계·정렬·fingerprint에 사용합니다. 이 차이 때문에 `WHERE 권한 허용 → LIMIT 25`만 적용하는 최적화는 동등하지 않습니다.

## 4. 채택하는 처리 구조

```mermaid
flowchart TD
  A[홈 GET과 현재 사용자 확인] --> B[첫 읽기 전용 snapshot]
  B --> C[현재 전체 목록 투영과 fingerprint]
  C --> D[첫 snapshot 캐시 폐기]
  D --> E[두 번째 읽기 전용 snapshot]
  E --> F[현재 권리와 전체 목록을 다시 확인]
  F --> G[현재 계약대로 정렬·집계·페이지 선택]
  G --> H[반환 항목의 검증된 연결과 추세 구성]
  H --> I[두 fingerprint 대조]
  I --> J[응답과 두 번째 snapshot 캐시 폐기]
```

각 snapshot 안에서 같은 자료와 동일한 순수 검증 결과만 재사용합니다. 중기에는 같은 의미의 전체 투영을 만들 때 필요한 원천을 일괄 조회합니다. 이 구조는 DB 왕복과 반복 처리를 줄이는 설계이며, 현재 fingerprint 계약하에서 전체 작업 수에 대한 의존이 완전히 사라진다고 주장하지 않습니다.

### 4.1. 측정자료의 raw SELECT 재사용

변경 후보는 [readonly-query-snapshot](../../src/infrastructure/db/readonly-query-snapshot.ts)과 [측정 저장소](../../src/infrastructure/db/repositories/enterprise-measurement-repository.ts)입니다. 기존 일반 SELECT 캐시의 명시 테이블 허용 목록에 `measurement_imports`를 추가하는 방식을 먼저 검증합니다. 캐시 키는 기존의 정확한 SQL과 타입을 구분하는 전체 매개변수 조합을 사용합니다.

`measurement_imports`는 고정 행이 아닙니다. state·generation·validation_hash가 바뀔 수 있으므로 전역·TTL·snapshot 간 재사용은 하지 않습니다. `getImport`의 일반 SELECT에만 이점이 있으며, `FOR UPDATE`, 쓰기 트랜잭션, 원본 DB 경로에는 적용되지 않아야 합니다.

읽기 snapshot에서는 같은 행을 다시 읽어도 같은 상태를 보므로 최초 결과를 재사용할 수 있습니다. 새 snapshot에서는 DB에서 다시 읽어 변경된 상태를 반영합니다. 함수·세션 SQL의 기존 캐시 초기화, 실패 제거, 종료 후 접근 차단, 반환 객체 분리도 유지합니다.

3건 fixture에서 수입 자료의 고유 조회 키가 3개이고 snapshot이 2개라면 **45회에서 최대 6회 수준**을 기대할 수 있습니다. 이는 해당 fixture의 확인 목표이며 지연 개선 보장이나 모든 fixture의 절대 SQL 예산이 아닙니다.

### 4.2. 수입 기록의 파싱·무결성 검증 재사용

`getImport`는 raw SELECT 뒤 `importRow`를 호출합니다. 이 함수는 스키마 파싱, 열과 payload 대조, 원문 SHA-256·길이, 권리 문서 해시, 원문 parser 재실행, 정규화 records/errors 비교, 결과 정의 참조와 도메인 조건까지 검사합니다. SQL 결과만 캐시하면 이 검사들은 계속 반복됩니다.

기존 `memoReadonlyFixedProof`를 사용하되, `measurement` namespace 안에서 수입 기록과 dataset을 구분하는 명시 종류를 키에 포함합니다. 설계상 키 재료는 다음과 같습니다. 실제 필드 이름은 구현 시 기존 타입에 맞춥니다.

```text
읽기 전용 snapshot의 DB token
  + namespace = measurement
  + kind = measurement_import
  + organizationId + dataMode
  + 실제 조회한 전체 row(payload, raw_bytes, state, generation,
    validation_hash, 참조 ID·hash·작성 메타데이터 포함)
  + parserVersion 및 해당 구현의 검증판 식별
```

ID·sourceHash·호출자가 주장한 fingerprint만으로 키를 만들지 않습니다. 결과 정의는 같은 snapshot의 실제 참조를 기존 검증 경로로 확인합니다. 서로 다른 결과 정의 본문·개정이나 검증판이 같은 memo 결과를 소비하지 않는지 반례로 검증합니다.

재사용 대상은 시각·사용자 권한과 독립적인 위의 고정 검증입니다. 현재 원천 권리, 목적별 read/process/internal_report, retention·시간 판단, 현재 멤버십, canManage와 capability 판단은 호출 경로에서 계속 수행합니다. mutable import를 영구 불변 문서로 바꾸는 설계가 아닙니다.

첫 구현은 raw 재사용과 proof 재사용을 별도 변경으로 측정합니다. proof 키에 원문 바이트를 포함하면 키 직렬화와 복사 메모리가 증가할 수 있으므로, parser 실행 수 감소만으로 개선을 선언하지 않습니다. 소형·대형 원문에서 CPU와 peak RSS를 확인하고, 비용이 커지면 해당 proof 변경만 분리해 재검토합니다.

### 4.3. 전체 목록의 의미를 유지하는 일괄 조회

4.1~4.2 이후에도 목표에 미달하면 snapshot 안에서 반복 조회되는 업무·안건·대안·평가·신호·측정·근거 참조를 종류와 scope별로 중복 제거합니다. 필요한 고유 참조를 일괄 조회하고, 같은 strict decoder와 무결성 검증을 거쳐 기존 유스케이스에 공급합니다. N개의 DTO를 만들기 위해 같은 참조를 N번 다시 복원하는 일을 줄입니다.

애플리케이션 계층에 필요한 좁은 batch read port를 정의하고, SQL·Drizzle 구현은 `src/infrastructure/db`에 둡니다. 도메인은 외부 패키지나 DB 캐시를 알지 않습니다. 기존 port에 필요한 복수 ID read를 추가할지 별도 포트를 둘지는 사용처를 확인해 더 작은 변경으로 결정합니다.

배치 결과는 조직·모드·평가 형식·참조 ID를 구분하고, 누락·중복·범위 불일치를 기존 오류로 처리합니다. 빈 결과로 실패를 덮거나 raw payload를 검증된 도메인 객체로 간주하지 않습니다. 한 snapshot 안의 조회 수는 고유 참조 수와 배치 분할에 따라 관리하며, 한 DB 연결에 무제한 `Promise.all`을 적용하지 않습니다.

현재 `observationReferences.isolated()`가 만드는 원천별 reference 수집·판단 경계를 유지합니다. 같은 원문 로딩은 공유할 수 있지만, 서로 다른 원천의 reference를 합쳐 권한을 한 번만 판정하면 현재 partial 결과가 전체 거부로 바뀔 수 있습니다. 배치와 권한 정책을 분리하고 HP-10에서 이 반례를 확인합니다.

투영 all, options, 정렬, 집계와 fingerprint는 계속 기존 순서로 계산합니다. 개선 경로와 기존 경로를 같은 입력·asOf·권리 상태에서 비교하는 시험으로 동등성을 확인합니다. 제품 GET에서 두 경로를 동시에 실행해 비용을 두 배로 만드는 방식은 사용하지 않습니다.

### 4.4. 브라우저의 중복 요청과 대기

[현재 조직 hook](../../src/app/use-platform-organization.ts)은 각 사용처에서 `/api/me`를 요청하며, 진단 방문에서는 두 번의 GET을 관찰했습니다. 요청 중복의 원인이 여러 hook 구독인지 개발 모드의 effect 동작인지 먼저 분리합니다. 첫 응답에서 provisioned가 false일 때의 기존 POST는 단순 중복 GET과 구분합니다.

개선이 필요하면 기존 세션 서비스 안에서 동일 사용자·세션의 진행 중인 GET만 공유합니다. 세션·사용자 변경, 조직 변경 이벤트, reload와 로그아웃에서 결과를 무효화하고 이전 세션 응답을 화면에 적용하지 않습니다. 브라우저에 표시된 권한으로 서버 권한 검사를 대체하지 않습니다.

홈 데이터 GET 전의 계정·조직 gate는 현재 계약을 유지합니다. 인증을 생략한 선행 요청이나 오래된 권한을 사용한 화면 표시를 성능 개선으로 계산하지 않습니다. 이 작업은 DB 최적화와 분리해 SQL·서버 지연 개선과 사용자 대기 감소를 각각 측정합니다.

## 5. 후속 후보와 채택 조건

| 후보 | 이번 판단 | 채택하기 전 필요한 근거 |
| --- | --- | --- |
| 첫 snapshot 삭제·두 snapshot 통합 | 기본안에서 제외합니다. | 페이지 밖 변경·권리 회수·cursor 변경 감지가 동등하다는 증명이 필요합니다. |
| SQL에서 먼저 필터·정렬·LIMIT | 그대로 적용하지 않습니다. | 제한된 DTO 포함, 신호별 현재 권리, options·summary·전체 fingerprint를 같은 의미로 계산하는 설계가 필요합니다. |
| 고정 평가 요약을 새 테이블에 저장 | 후속 후보입니다. | 요약·원문·engine/parser·권리 참조의 고정 연결, 같은 쓰기 tx, 구형 자료 복원, 정정·철회 반영과 현재 read 권리 확인을 정의해야 합니다. GET 쓰기는 금지합니다. |
| 페이지 전용 fingerprint/cursor v2 | 별도 계약 개정 후보입니다. | 전체 목록 변경 감지의 의미가 바뀌므로 API 버전·오래된 cursor 처리·호환·기존 화면 동작을 먼저 결정해야 합니다. |
| 평가 형식을 알고 직접 조회 | 형식 pin이 있는 경로에 한정한 후보입니다. | 형식 pin이 없는 기존 참조의 탐색 우선순위와 테이블 간 UUID 충돌 의미를 보존해야 합니다. |
| 캐시 반환의 깊은 복사 제거 | 근거가 부족합니다. | Decimal·Date·Buffer·중첩 객체의 독립성과 호출자 변조 방지를 유지하는 대안이 필요합니다. |
| `to_jsonb` 등 함수 SQL 캐시 허용 | 우선순위가 낮습니다. | 현재 캐시 reset의 실비용과 순수 함수 허용 범위를 별도 검증해야 합니다. 일반 함수 허용으로 확대하지 않습니다. |
| DB 인덱스·연결 수 증설·외부 캐시 | 현재 병목 근거가 없습니다. | 실제 PostgreSQL 실행계획·지연·pool 대기·메모리 계측 뒤 판단합니다. |

## 6. 구현 순서와 종료 기준

아래는 모두 미구현 작업입니다. 각 단계는 계획 원본과 연결한 뒤 RED 실패 확인 → GREEN 최소 변경 → REFACTOR 순서로 수행합니다. 단계가 끝날 때마다 같은 조건의 기준선·변경본과 실패 이력을 함께 보존합니다.

| 단계 | 작업 | 주요 파일·책임 | 다음 단계로 진행하는 조건 |
| --- | --- | --- | --- |
| P0 기준선 고정 | 현 소스 해시, fixture·시각·권리·DB/runtime, 계측 유무 기준선과 정상/제한 결과를 고정합니다. | 기존 진단 probe·성능 counter·회귀 fixture | 현재 응답과 SQL·CPU·메모리의 재현 근거가 있습니다. |
| P1 raw 조회 재사용 | measurement_imports를 같은 RO snapshot에서 재사용합니다. | readonly-query-snapshot과 해당 반례 시험 | 새 snapshot·쓰기·잠금·scope 경계가 통과하고 실제 반복 SELECT가 감소합니다. |
| P2 순수 검증 재사용 | importRow 검증을 정확한 row·검증판별로 재사용합니다. | enterprise-measurement-repository, fixed-proof 시험 | parser/hash 검증 감소, 변조 거부, 현재 권리 확인 유지와 메모리 비용을 확인합니다. |
| P3 목록 일괄 조회 | 고유 참조의 batch read와 기존 all 투영을 연결합니다. | application ports/use-case, DB repositories, UoW·구성 루트 | 마스킹·집계·정렬·전체 fingerprint가 기존 경로와 같고 자료 증가 시 조회 수가 개선됩니다. |
| P4 화면·생산 환경 측정 | 필요하면 진행 중 /api/me GET을 공유하고 같은 소스의 생산 빌드를 측정합니다. | 세션 서비스·조직 hook·홈 브라우저 여정 | 세션 전환·reload·오류 복구가 유지되고 실제 콘텐츠 확인까지의 시간이 개선됩니다. |

P1/P2가 충분한 효과를 내면 P3/P4의 변경 필요성을 측정 결과로 다시 판단합니다. 성능 때문에 현재 오류를 성공으로 바꾸거나, 상한·시간 제한·기존 목표를 완화하지 않습니다. 코드 변경 이후 프로젝트의 필수 품질 명령과 해당 단계 종료 게이트를 실행하고, 남은 실패·외부 환경 의존은 별도로 기록합니다.

## 7. 측정 설계와 성능 목표

### 7.1. 다른 측정 계약을 혼합하지 않습니다

| 측정 묶음 | 조건·목표 | 이 문서에서의 상태 |
| --- | --- | --- |
| 현재 홈 진단 | 합성 3건, 개발 서버와 별도 PGlite route factory | 위 2절의 관측값만 있습니다. 신규 p95 합격선이 아닙니다. |
| DWI-45 | 실제 PG, 50업무·12개월 일별 자료·동시 20조회, D01~D04 warm p95 1초 이내 | [기존 운영 기록](../operations/enterprise-decision-workflow/implementation-20261010/review-portfolio-20261011/DWI-45-performance-next.md)의 미완료 상태를 유지합니다. |
| 공급망 별도 성능 | 50업무, summary 2초 / preview 3초 / job 접수 2초, 총 동시 20 | [이전 성능 검토](../../output/token-supply-chain-final-quality-20261013/performance-final-review.md)의 약 70~72초, [이후 2026-10-13 측정](../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-1791863107176-0a647b4a-f0e0-43ee-a087-3d8d325c1957.json)의 약 62.22 / 62.46 / 63.85초 모두 실패입니다. 현재 소스의 새 측정이나 홈 단독 성능으로 표현하지 않습니다. |

첫 구현의 수용은 같은 3건 fixture의 출력 동등성·중복 감소와 처리 비용 감소입니다. 작은 fixture의 성공을 DWI-45나 공급망 부하 목표 달성으로 합산하지 않습니다. 새로운 고객 SLA나 별도 수치 목표는 이 설계에서 확정하지 않습니다.

### 7.2. 기록할 지표

- 요청별 식별자, endpoint·필터·limit·상태·반환 건수·합성 의존·소스 해시를 연결합니다.
- elapsed와 queue/pool 대기, driver가 관측한 질의 전체 시간, PostgreSQL 서버 실행 시간, decode/parser/hash/proof/key/clone 시간을 가능한 범위에서 분리합니다. 측정하지 못한 구간을 다른 구간으로 대체하지 않으며 중첩 시간은 합산하지 않습니다.
- SQL 서명별 callback·고유 매개변수 조합 수, cache hit/miss/reset, 고정 검증 실제 실행·재사용 수를 구분합니다. bind 값과 원문 bytes를 로그에 남기지 않습니다.
- CPU time, peak RSS, heap·외부 메모리, 원문 bytes·응답 JSON UTF-8 bytes·브라우저 전송 bytes, 오류·timeout·취소·종료 결과를 함께 기록합니다. 동시 batch CPU를 각 요청의 CPU로 중복 귀속하지 않습니다.
- SQL·CPU 상세 계측 실행과 지연 판정용 저계측 실행을 분리합니다. profiler 시작·seed·migration·첫 컴파일을 warm latency에 섞지 않습니다.
- SQL counter는 기존 512개 서명·1,024자 preview의 bounded counter를 우선 재사용합니다. 자료 증가 시험에서 요청별 모든 SQL 문자열을 배열에 누적하지 않습니다. overflow는 누락 사실과 함께 기록합니다.

### 7.3. 단계별 실험

3건 재현에서 출력·반복 제거를 먼저 확인하고, 필요할 때 총 작업을 25/50/500건으로 증가시킵니다. 총 작업 수·페이지 크기·원문 크기·365일 rich 자료·평가 형식 비율은 독립된 부하 축입니다. 500개 작업 모두에 365일 rich 자료를 만들겠다는 뜻이 아닙니다. 서로 다른 참조가 많은 경우와 동일 근거를 공유하는 경우, 큰 raw_bytes와 제한된 원천을 구분하며 501번째 작업의 기존 제한 오류는 별도 경계 시험으로 확인합니다.

각 규모는 동시 1로 시작하고 2→5→10→20으로 단계적으로 증가시킵니다. 단계별 준비·메모리·정합성이 확인될 때만 다음 단계로 진행합니다. 기존 요청 수·업무 수를 줄인 시험은 별도 smoke 결과이며 최종 목표 통과가 아닙니다.

작은 반복 표본의 p50/p95를 운영 안정성으로 확대하지 않습니다. 본 비교는 warm-up 제외 후 endpoint별 사전에 정한 100개 이상 시도를 같은 조건의 독립 block에서 반복하는 제안입니다. 총 시도·완료·오류·timeout·취소 수, 지연 분포·최댓값을 함께 보고하고, 실패·미완료가 있으면 성공만 추가해 표본을 채우거나 성능 수용 PASS를 내지 않습니다. 관측 변동과 계측 비용보다 작은 차이는 효과 미확정으로 남깁니다.

동시 요청의 SQL 귀속은 request/snapshot ID와 비동기 실행 문맥으로 연결합니다. seed와 GET을 별도 구간으로 계수하고, 원천 배열 reset이 다른 요청의 계수를 지우지 않게 합니다. PGlite의 동일 프로세스 실행과 실제 PostgreSQL pool 환경은 각각 보고합니다.

기존 저장 guard의 최신 상한은 120,000,000,000바이트, 최소 여유 16GiB, 실행당 새 디스크 DB 최대 8개·각 512MiB, 서버 예약 1GiB입니다. 실행 전 최신 인계·guard·살아 있는 프로세스와 예약을 다시 확인합니다. 각 실행의 최대 wall 시간·Node/PG RSS·CPU 예산·sampling 및 출력량 상한도 환경에 맞춰 기록하고, 한도를 정하지 않은 채 더 큰 단계로 진행하지 않습니다.

timeout·OOM·상한 초과·정합성 실패가 생기면 새 요청 투입을 멈추고, 진행 중 요청과 소유한 client/pool/server의 종료를 확인합니다. 종료 실패도 근거로 남깁니다. 대규모 실행은 직렬로 조정하며 기존 자료 삭제나 상한 변경을 선행 조건으로 만들지 않습니다. 소유하지 않은 3201 서버와 다른 실행은 종료하지 않습니다.

## 8. 회귀 수용 기준

현재 [raw snapshot 시험](../../test/unit/infrastructure/db/readonly-query-snapshot.test.ts), [fixed proof 시험](../../test/unit/infrastructure/db/readonly-fixed-proof-snapshot.test.ts), [홈 SQL·HTTP 시험](../../test/integration/http/enterprise/decision-home.test.ts)을 우선 확장합니다. 실제 모델을 호출하는 제품 Agent 변경이 아닌 DB·조회 최적화이므로, 모델 trace를 새로 만들지 않습니다. 실제 HTTP→유스케이스→snapshot→저장소→응답의 실행 근거는 후속 구현에서 수집합니다.

| ID | 수용 기준 | 확인 경로 |
| --- | --- | --- |
| HP-01 | 같은 snapshot·동일 SQL·동일 타입 매개변수는 한 번 실행하고 새 snapshot은 다시 읽습니다. | raw cache 단위 + 실제 SQL 계측 |
| HP-02 | 조직·demo/customer·다른 ID·parser/검증판·다른 row/bytes/state/generation은 다른 검증으로 처리합니다. | 키 충돌·변조 반례 |
| HP-03 | 원문·records·errors·정의·권리 문서 해시 변조를 기존처럼 거부합니다. | 실제 저장소·SQL 변조 반례 |
| HP-04 | FOR UPDATE·쓰기·일반 DB 호출에는 RO 결과를 공유하지 않습니다. | 상태 전환·정정·쓰기 경계 회귀 |
| HP-05 | 검증 실패를 성공이나 영구 negative cache로 저장하지 않고, 실패 뒤 재검증합니다. | 실패·재시도 반례 |
| HP-06 | 정상 진행 중인 동일 호출은 공유합니다. close 뒤 늦은 완료는 거부하고, volatile/session SQL reset 뒤 새 호출은 재조회·재검증합니다. | in-flight 공유·지연 완료·close/reset 경계 |
| HP-07 | 반환 객체의 Buffer·Date·Decimal·중첩 자료를 변경해도 다른 호출 결과가 바뀌지 않습니다. | 반환 독립성 회귀 |
| HP-08 | 두 snapshot 사이 membership·권리·retention·현재 개정 변경을 기존처럼 반영합니다. 최종 snapshot의 관측 이후 commit까지 보장하지 않습니다. | 두 DB 연결/결정론 interleaving |
| HP-09 | read는 허용되지만 process/write가 거부되는 경우 canManage·명령 거부가 유지됩니다. | 목적별 권리·capability 회귀 |
| HP-10 | partial/restricted의 마스킹·순서·summary·coverage가 기존 결과와 같습니다. | 혼합 권리 fixture의 동등성 |
| HP-11 | 페이지 밖 변화가 all/options의 투영에 영향을 줄 때 기존 전체 fingerprint 변경을 감지합니다. 유효 투영이 같은 권리 head 변경을 무조건 새 fingerprint로 만들지 않습니다. caseLinks/trend는 두 번째 snapshot의 별도 접근 검증을 유지합니다. | limit 1/25·다음 페이지 회귀 |
| HP-12 | all/mine/unassigned/overdue·동일 기한·종료 상태·cursor 변조/만료를 보존합니다. 15분 안의 유효 cursor여도 asOf로 권리 시각을 되돌리지 않으며 현재 시각의 목적별 권리 만료를 적용합니다. | 순서·집계·pagination·만료 경계 회귀 |
| HP-13 | 구형/워크플로/공급망 혼합, TCA·economic·decision 평가 등 서로 다른 참조 테이블의 같은 UUID, 미지원 format에서 기존 탐색 의미를 보존합니다. workflow/supply-chain은 같은 평가 테이블의 PK를 공유한다는 제약을 전제로 합니다. | 혼합 형식·충돌 fixture |
| HP-14 | batch 누락·중복·다른 scope·페이지 안팎의 원문·관계 변조를 숨기지 않고 기존 무결성 오류로 처리합니다. | batch strict decoder·페이지 밖 손상 반례 |
| HP-15 | GET 전후 실제 업무·평가·감사·측정·receipt의 상태·개수가 같으며 RO transaction 설정·금지 쓰기 0·no-store를 유지합니다. 쓰고 지워서 개수만 맞춘 동작은 허용하지 않습니다. | 실제 SQL·HTTP 무쓰기 |
| HP-16 | 권한 회수·401/403/404·409/422 뒤 UI 자료 정리, 새로고침·탭·뒤로가기·필터 복원을 유지합니다. | 기존 홈 브라우저 여정 |
| HP-17 | /api/me 공유를 도입할 때 세션 전환·로그아웃·조직 변경·reload·늦은 응답의 격리가 유지됩니다. | hook·브라우저 비동기 경계 |
| HP-18 | 변경 전후 동일 소스 범위·입력·출력으로 SQL·CPU·메모리·지연을 대조하고 모든 실패도 보존합니다. | 고유 실행 보고서·원문 manifest |

## 9. 배포·복구와 완료 보고

P1/P2는 DB schema 변경 없이 분리 가능한 커밋으로 구성합니다. 이 문서는 기존 dirty tree를 reset하거나 3201 시연 서버를 재시작하는 지시가 아닙니다. P3의 포트·저장소 변경은 기존 경로로 되돌릴 수 있도록 별도 커밋으로 유지하고, GET 무쓰기 조건을 지킵니다.

정합성·권리 오류가 생기면 해당 최적화 변경을 복구하고 원본 재현 자료를 보존합니다. SQL이 줄었더라도 CPU·RSS나 p95가 악화하면 해당 비용을 확인한 뒤 다음 단계를 결정합니다. 배포·push·운영 설정·고객 연결은 기존 명시 승인 규칙을 따릅니다.

최종 보고에는 소스 manifest·runtime·DB·fixture·실제/대역 경계, 요청 및 snapshot 증거 경로, 기대·실제 응답, SQL/proof/parser 수, CPU·RSS·지연·실패·복구를 기록합니다. 기준을 충족한 단계와 DWI-45·공급망 부하 목표의 남은 미검증을 구분합니다. 시험 개수만으로 기능·성능 전체 완료를 선언하지 않습니다.

## 10. 독립 검토와 반영 기록

조회 구조, 권한·무결성, 측정·회귀의 세 관점으로 서로 다른 서브에이전트가 현재 소스와 진단을 읽고 독립 검토서를 작성했습니다. 세 에이전트 모두 통합 초안도 다시 검토했습니다. 제품 구현·시험·DB·서버 실행을 수행한 검토는 아닙니다.

| 관점 | 독립 검토 | 현재 설계의 주요 판단 |
| --- | --- | --- |
| 조회 구조·계층 | [조회 구조 검토](enterprise-home-performance/reviews/query-architecture.md) | 전체 fingerprint와 마스킹 DTO를 보존하는 batch 최적화를 기본안으로 정합니다. |
| 권한·무결성·동시성 | [권한·무결성 검토](enterprise-home-performance/reviews/rights-integrity.md) | mutable import도 정확한 RO snapshot 안에서만 재사용하며 현재 권리를 공유하지 않습니다. |
| 측정·회귀·사용자 체감 | [측정·검증 검토](enterprise-home-performance/reviews/measurement-validation.md) | 개발 서버·별도 DB·과거 부하 시험의 경계와 실패 목표를 구분합니다. |

| 초안 검토에서 확인한 문제 | 최종 반영 |
| --- | --- |
| 원천별 reference 수집을 합치면 partial 결과가 전체 거부로 바뀔 수 있습니다. | 4.3절에 isolated 경계를 유지하고 데이터 로딩만 공유하도록 명시했습니다. |
| fingerprint를 모든 권리 head·링크·추세의 변경 감지로 확대하면 현재보다 강한 보증이 됩니다. | 3절·HP-11을 실제 all/options 투영과 workItems.fingerprint 비교로 한정했습니다. |
| 단순 정렬·집계·페이지화는 비활성 담당자·종료 작업·권리 적용 우선순위를 바꿀 수 있습니다. | 3절에 정렬·미배정·기한 초과의 정확한 의미를 추가했습니다. |
| 페이지 밖 자료 손상, 정렬 시각과 현재 권리 시각, 참조 테이블 간 ID 충돌이 누락될 수 있습니다. | 3절과 HP-08/11/12/13/14에 오류·시각·참조 경계를 추가했습니다. |
| 70~72초를 최신 공급망 결과로 읽을 수 있습니다. | 7.1절에 이후 62~64초 실패 JSON도 연결하고 현재 기준선과 구분했습니다. |
| 성공 표본만의 p95, 동시성 급증, 계측 비용·메모리 상한 누락이 잘못된 완료 판정을 만들 수 있습니다. | 7.2~7.3절과 HP-06/15에 전체 시도·오류·중간 단계·실행 한도·무쓰기를 추가했습니다. |
| 독립 검토에서 브라우저 지연 1.5/2.5초와 자원 악화 10% 기준을 새로 제안했습니다. | 기존 합의가 아니므로 이번 기본안의 확정 목표로 채택하지 않았습니다. 기존 목표와 실제 사용자 완료 시간의 측정은 유지합니다. |

현재 구현 완료로 판정한 항목은 없습니다. 남은 설계 결정은 P3의 구체 batch 포트 범위, 원문 크기에 따른 proof 키·복사 비용, /api/me 중복의 실제 호출 원인입니다. P0~P2 이후 계측으로 결정하며, 미결을 이유로 권한·변경 감지를 축소하지 않습니다.

## 11. 공식 기준과 연결 문서

- [PostgreSQL Repeatable Read](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-REPEATABLE-READ): 같은 트랜잭션 snapshot의 읽기 성질을 확인하는 공식 기준입니다. 이를 두 snapshot 사이의 최신 권리 보장으로 확대하지 않습니다.
- [Next.js 생산 점검 지침](https://nextjs.org/docs/app/guides/production-checklist): 생산 빌드와 start에서 측정하는 공식 기준입니다. 로컬 설치본 `node_modules/next/dist/docs/01-app/02-guides/production-checklist.md`도 확인했습니다.
- [현재 고객 연결 범위](../plans/enterprise-ai-economics/05-current-delivery-scope.md), [최신 인계](../../HANDOFF.md), [기존 공급망 계획](../plans/PLAN_token-supply-chain-optimization.md): 합성 자료·저장 한도·기존 성능 목표와 보류 범위를 판단하는 원본입니다.
