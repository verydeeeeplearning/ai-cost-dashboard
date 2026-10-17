# P0~P2 1차 최적화 독립 코드 검토

2026-10-15, 통합 폴더 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`에서 지정한 변경 전 파일과 현재 제품 파일 두 개의 차이를 읽었습니다. 권리·무결성·캐시 수명·실패·mutable 행 경계에 집중했습니다. 제품 코드·테스트·DB·서버를 실행하거나 변경하지 않았으며, 진행 중인 벤치마크에는 관여하지 않았습니다. 이 파일만 작성했습니다.

## 판정

**이번 두 제품 변경에서 수정이 필요한 actionable 결함은 찾지 못했습니다.** 변경 범위는 `measurement_imports`를 기존 RO 일반 SELECT 캐시에 포함하는 것과, `getImport`의 기존 `importRow` 호출을 같은 RO snapshot의 성공 proof로 재사용하는 것뿐입니다. 원래 무결성 검증과 쓰기·현재 권리 검사를 삭제하거나 오류를 성공으로 바꾸는 변경은 없습니다.

이 판정은 지정한 변경의 정적 검토입니다. 성능 목표 달성, 전체 품질 게이트 통과, 운영 PostgreSQL의 권리 회수 경쟁까지 검증했다는 뜻은 아닙니다.

## 검토한 변경

| 현재 파일 | 변경 전 원문 | 확인한 차이 |
| --- | --- | --- |
| `src/infrastructure/db/readonly-query-snapshot.ts:40` | `output/enterprise-home-first-optimization-20261015/readonly-query-snapshot.before.ts` | 기존 명시 테이블 허용 목록에 `measurement_imports`만 추가했습니다. SQL 적격성·키·clone·실패 제거·close 동작은 같습니다. |
| `src/infrastructure/db/repositories/enterprise-measurement-repository.ts:306` | `output/enterprise-home-first-optimization-20261015/enterprise-measurement-repository.before.ts` | 부재는 기존처럼 null을 반환합니다. 존재하는 row는 `measurement` namespace에서 `kind=measurement_import/1`, 조직·모드·전체 row를 키로 기존 `importRow` 성공 결과를 재사용합니다. |

## 보존된 경계와 근거

1. **같은 snapshot에서만 재사용합니다.** raw cache와 proof는 `createReadonlyQuerySnapshot`이 만든 wrapper에 묶입니다. proof의 WeakMap은 wrapper DB 객체로 조회하며 원본 DB나 쓰기 저장소에는 token이 없어 `load()`를 그대로 실행합니다(`src/infrastructure/db/readonly-query-snapshot.ts:95`, `:113`, `:115`). `close()`에서 active와 proof active를 내리고 두 Map을 비웁니다(`:184`). 두 제품 변경은 이 수명을 넓히지 않습니다.

2. **mutable 열과 실제 바이트가 proof 키에 포함됩니다.** `getImport`는 SQL이 반환한 row 전체를 전달합니다(`src/infrastructure/db/repositories/enterprise-measurement-repository.ts:315`). 따라서 state, generation, validation_hash, raw_bytes, payload, 정의·서비스·매핑 참조와 작성 메타데이터가 누락되지 않습니다. `parameterKey`는 바이트를 실제 base64 내용으로 구분하며 객체 key를 정렬합니다(`src/infrastructure/db/readonly-query-snapshot.ts:59`, `:61`). ID나 row가 주장하는 hash만을 신뢰하는 키로 축소하지 않았습니다. `kind=measurement_import/1`은 기존 dataset proof와 검증 종류를 구분합니다. parserVersion은 payload 안에 포함되며 이 변경은 검증 함수를 추가로 주입하거나 서로 다른 구현을 같은 snapshot에 연결하지 않습니다.

3. **원래 importRow 검증을 그대로 실행합니다.** DB mutable 열을 payload 위에 덮어 상태·세대·validationHash를 복원하고(`src/infrastructure/db/repositories/enterprise-measurement-repository.ts:257`), 열과 payload 대사·원문 SHA-256·크기·권리 문서 hash를 확인합니다(`:267`, `:277`, `:279`). 원문 parser 재실행과 records/errors 비교(`:284`, `:293`), 결과 정의 조회와 도메인 조건(`:297`, `:300`)도 최초 성공 proof의 필수 과정입니다. 외부 의존인 결과 정의는 같은 RO snapshot의 고정 참조이며, 새 snapshot에는 proof가 이어지지 않습니다.

4. **현재 접근 권리의 허용 여부를 proof로 저장하지 않습니다.** 재사용한 `importRow`가 확인하는 rights는 저장된 권리 본문의 hash와 연결입니다. 현재 actor, 현재 source control, 목적별 read/process/internal_report, retention·현재 시각, capability, canManage 결과를 이 memo 안에 넣지 않았습니다. 두 제품 diff에는 이러한 호출 경로의 삭제나 우회가 없습니다. 기존 호출자의 현재 권리 확인은 계속 필요하며, 고정 import proof 성공이 현재 허용을 뜻하지 않습니다.

5. **잠금과 쓰기 상태 전이는 직접 다시 검증합니다.** `lockImport`는 여전히 scope를 제한한 `FOR UPDATE`와 직접 `importRow`를 사용합니다(`src/infrastructure/db/repositories/enterprise-measurement-repository.ts:324`). 일반 SQL 캐시는 `for`가 있는 문장을 제외합니다(`src/infrastructure/db/readonly-query-snapshot.ts:23`). validate의 expectedGeneration 검사(`enterprise-measurement-repository.ts:338`), confirm의 세대·상태·validationHash·현재 권리 검사(`:387`, `:390`, `:395`)는 변경되지 않았습니다. 이전 RO 결과가 쓰기 CAS나 권리 검사를 대신하지 않습니다.

6. **실패와 종료를 정상 성공으로 숨기지 않습니다.** raw 실행 실패와 proof 실패는 각 Map에서 제거합니다(`src/infrastructure/db/readonly-query-snapshot.ts:128`, `:168`). 진행 중 Promise는 같은 snapshot 안에서만 공유하며, 종료 뒤 늦게 완료된 결과도 active 검사로 거부합니다(`:133`, `:173`). `getImport`의 예외를 null로 바꾸는 catch가 추가되지 않았습니다.

7. **호출자 변조를 분리합니다.** raw cache와 fixed proof는 기존 clone을 유지합니다(`src/infrastructure/db/readonly-query-snapshot.ts:126`, `:134`, `:166`, `:174`). 파싱 결과의 records나 rights를 한 호출자가 바꿔도 이후 검증 결과가 오염되는 공유 객체로 바꾸지 않았습니다.

8. **조직·모드와 부재를 구분합니다.** raw SQL은 여전히 `id + organization_id + data_mode`를 조건으로 합니다(`src/infrastructure/db/repositories/enterprise-measurement-repository.ts:308`). 정확한 SQL과 타입을 구분하는 매개변수가 raw 키이고(`src/infrastructure/db/readonly-query-snapshot.ts:47`), proof에도 organizationId와 dataMode가 있습니다. 정상 부재 row는 null이며 임의의 기본 객체나 0을 만들지 않습니다.

## 회귀 소스와 기존 실행 기록 확인

추가 시험을 읽어 다음 검증 의도를 확인했습니다.

| 시험 근거 | 확인 범위 |
| --- | --- |
| `test/unit/infrastructure/db/readonly-query-snapshot.test.ts:7` | measurement_imports의 동시 raw 조회 공유, 다른 조직·모드, 새 snapshot, FOR UPDATE와 원본 DB 비공유입니다. |
| `test/integration/db/enterprise/measurement-repository.test.ts:384` | 실제 격리 DB 트랜잭션의 중복 getImport에서 원 SELECT 1회입니다. |
| 같은 파일 `:411` | parser 실행 1회, 반환 records 변조 분리, preview 이후 새 snapshot의 validated/generation=1, 쓰기 원본의 매번 파싱입니다. |
| 같은 파일 `:440` | bytes/records/rights/parser/state의 손상된 저장 응답을 새 wrapper에서 거부하고 정상 새 snapshot으로 돌아갑니다. 실제 DB 보호를 해제하지 않은 대역 응답 시험임을 주석과 구현이 밝힙니다. |
| 같은 파일 `:314`의 현재 권리 회수 시험 | RO getImport 재사용 이후에도 회수된 process 권리로 confirm이 거부되고 dataset이 생기지 않습니다. |
| `test/unit/infrastructure/db/readonly-fixed-proof-snapshot.test.ts:47` | 기존 공통 helper가 실패 뒤 load를 다시 실행하고 close·새 snapshot·원본 DB 수명을 구분합니다. 새 import 손상 시험의 같은 오류 2회만으로 재검증 실횟수를 증명한다고 확대하지 않습니다. |

기존 `output/enterprise-home-first-optimization-20261015/green-regression.log`에서 **8개 파일·44개 시험 통과** 종료 요약을 읽었습니다. 같은 폴더의 `typecheck.log`와 `architecture.log`도 읽었으며, 계층 로그에는 dependency violation 없음이 기록되어 있습니다. 이 검토자가 시험이나 정적 명령을 재실행한 것은 아닙니다. 대상 lint·서식 통과는 부모 실행자의 보고이며 이번 읽기 검토에서 별도 로그를 확인하지 않았습니다.

## 남은 미검증과 비차단 사항

- 원문 크기에 따른 exactRow의 바이트 base64 키 생성과 clone 메모리 비용은 정적 코드로 판정할 수 없습니다. 진행 중인 벤치마크의 CPU·RSS·지연 결과로 판단해야 합니다. SELECT·parser 횟수 감소만으로 성능 완료를 선언하지 않습니다.
- 변경은 홈의 두 snapshot, 전체 목록 fingerprint·summary·마스킹·canManage 구현을 건드리지 않습니다. 해당 경로의 실행 동등성은 부모가 수행한 회귀와 비교 출력 근거로 확인해야 합니다.
- 손상 응답 시험은 저장소 반환 경계의 대역입니다. 운영 DB의 trigger를 우회해 실제 자료를 변조했다거나 실제 고객 권리 경쟁을 재현한 시험으로 기록하지 않습니다.
- 최종 repeatable-read snapshot이 시작된 이후 commit된 권리 회수까지 즉시 반영하는 보장은 이 변경이 추가하지 않습니다. 기존 snapshot 계약을 유지합니다.
- 제품 Agent 모델 판단·도구 선택 경로를 변경하거나 실행한 검토가 아닙니다. 모델 trace를 새로 만들거나 Agent 동작 검증 완료로 표시하지 않았습니다.

## 검토 시점 파일 해시

SHA-256이며 제품 현재본은 변경 전 원문과 직접 비교했습니다.

| 파일 | SHA-256 |
| --- | --- |
| 현재 readonly-query-snapshot.ts | `6127cfe1c8a6d46d1def09e38e14cac9b19840e0210cd70dfdbd6d3d4d5dcff2` |
| 현재 enterprise-measurement-repository.ts | `7608691c40939a8c85bb4d64d3817c2a2bc90f3722c6472044a0f68aba5d14ba` |
| readonly-query-snapshot.before.ts | `6b81ed8bba62d759f072d17960954d4a0f593df91e7f7f550d1a424ed1caf43c` |
| enterprise-measurement-repository.before.ts | `dadf0e6d27a4400d33255f7852bd8263352c55235a92f49c0ff2e7a423bf6bab` |