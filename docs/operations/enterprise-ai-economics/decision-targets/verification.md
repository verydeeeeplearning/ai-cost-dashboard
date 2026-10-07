# E03-2 typed DecisionTarget 저장 leaf 검증

기준선 9db75a8bf5fc7d9106ec1f44404f73b02ac2be61, branch codex/windows-enterprise-decision-targets, 전용 worktree C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-decision-targets. 원본 Desktop, observations 및 다른 worktree를 수정하지 않았습니다. HEAD에는 본 leaf 로컬 커밋만 추가합니다. 정확한 최종 SHA는 최종 인계 메시지 및 git rev-parse HEAD를 기준으로 합니다.

## 결과와 산출물

service 외 resource/contract/portfolio의 안건 target 및 alternative component를 typed 불변 링크에 저장합니다. 기존 service JSON·schemaVersion·해시·DB 컬럼과 생성자 API를 보존합니다. 공개 가격을 새 mock 자료로 치환하지 않았습니다. 신규 contract fixture는 synthetic_fixture를 사용하는 demo hypothesis이며 실제 견적·체결 계약으로 표시하지 않습니다.

- port: src/application/enterprise/ports/decision-target-reader.ts.
- strict parser: src/infrastructure/persistence/decision-target-schema.ts.
- adapter: src/infrastructure/db/repositories/decision-target-reader.ts.
- typed 링크 helper: src/infrastructure/db/repositories/decision-target-storage.ts.
- 소유권 이관 받은 기존 저장소: src/infrastructure/db/repositories/decision-case-repository.ts.
- 신규 leaf schema: src/infrastructure/db/schema/enterprise-decision-targets.ts.
- 전용 fixture: test/support/enterprise-decision-targets.ts.
- 전용 시험: test/integration/db/enterprise/decision-target-repository.test.ts.
- 통합 계약: integration-contract.md. 예약한 0035에 반영할 unnumbered SQL: decision-targets.sql.

현재 scope·고정 ID만 reader에 전달하며 최신 head fallback이나 중첩 transaction을 만들지 않습니다. portfolio choice → 고정 안건/대안 → typed target 그래프의 순환을 검사합니다. 기간·통화·scope·revision은 domain parser, typed metadata/JSON 대사, FK/SQL guard로 검증합니다. 경제성 재계산 또는 현재 접근 권한을 이 reader가 판단했다고 주장하지 않습니다.

## 실제 검증

입력은 합성 자료, DB/SQL 실행은 actual isolated PGlite입니다. 신규 전용 29개 + 기존 회귀27개 = 6개 파일56개 PASS, exit0. verified-command.json은 정확한 명령·UTC·종료코드, verified-results.json은 개별 결과, verified.log는 출력입니다.

실행 파일과 통과 수:

| owning 시험 파일 | PASS |
| --- | ---: |
| decision-target-repository.test.ts | 29 |
| decision-repositories.test.ts | 12 |
| investment-portfolios.test.ts | 2 |
| investment-resources.test.ts | 4 |
| investment-contracts.test.ts | 2 |
| measurement-repository.test.ts | 7 |

| leaf 검증 | 결과 | 실제 기대값·증거 |
| --- | --- | --- |
| resource/contract/portfolio 및 service 혼합 왕복 | PASS / actual DB | 저장한 revision/alternative와 조회값 동일, 외부 typed target 3행 |
| 다른 org/mode/entity | PASS / actual DB | 각 유형 reader null, 저장 NOT_FOUND, identity/revision rollback |
| 각 외부 유형의 currency/period/timezone | PASS / actual DB | 3×3 조건 불일치 VALIDATION_FAILED, 신규 case revision 0행 |
| 정확한 component target | PASS / actual DB | 안건 외 대상 NOT_FOUND, transaction rollback |
| head 이동 후 과거 참조 | PASS / actual DB | resource 최신 USD 개정과 별개로 과거 KRW revision ID 유지 |
| strict parser | PASS | 미지원 필드·중복 유형·누락 revision 거부; full case를 scope로 전달해도 scope 두 필드만 투영 |
| raw SQL 대상 위조·복합 FK | PASS / actual DB | 23503/23514; 이 fixture의 user trigger 우회 후에도 각 유형 실제 FK가 다른 entity/org/mode 차단 |
| 불변 행 | PASS / actual DB | 두 외부 링크 table UPDATE/DELETE/TRUNCATE 거부 |
| 누락 링크 / 외부 구성 | PASS / actual DB | case 링크 또는 alternative의 typed component/링크 생략은 commit 23514, 관련 행 rollback |
| payload와 hash 동시 위조 | PASS / actual DB | 고정 typed junction과 다르면 INTEGRITY_VIOLATION |
| portfolio 재귀 target | PASS / actual DB | choice의 고정 case가 자기 portfolio를 참조하는 손상 graph를 재귀 순환 오류로 거부 |
| 파일 DB 재개방 | PASS / actual file DB | .data/decision-targets/<UUID>에서 close/reopen 후 고정 case/alternative 동일 |
| leaf schema와 SQL | PASS / actual DB | column 집합·PK/CK/FK/index 이름 대사 |
| 타입·lint·architecture·format | PASS | pnpm typecheck, 소유 TS8파일 ESLint --max-warnings=0, pnpm lint:arch, 지정 Prettier check exit0 |

최종 전체 실행에서 matrix9개 이름의 Vitest 보간이 undefined로 출력된 표시 문제를 바로잡았고, 제품 코드 변경 없이 그9개만 named-matrix-command.json의 명령으로 재확인합니다. 이 필터 실행에서 나머지20개는 skipped이며 9개를 추가 구현/통과 수로 더하지 않습니다. 전체56개 결과와 명시적 유형별9개 결과를 함께 확인합니다.

RED는 baseline의 기존 저장소에서 외부 target 왕복3개가 UNSUPPORTED_SCHEMA_VERSION으로 실패했습니다(red-command/results/log). 이후 준비 중 실패 기록도 보존합니다: green-first는 full scope spread로 strict DTO 추가 필드를 거부해3개 FAIL, green은 신규20개 PASS와 구형 DB unsupported 오류 기준1개 FAIL(DDL readiness gate로 해결), green-hardened는 schema column 순서만 다른 대사1개 FAIL(열 집합 대사로 해결). 각 기록은 그 당시의 결과이며 최종 PASS를 대체하지 않습니다. 일부 초기 terminal 로그의 한국어 encoding은 깨졌지만 JSON reporter의 개별 시험명이 원본 증거입니다. 최종 verified/named-matrix 출력은 UTF-8로 기록합니다.

## 수용 기준·미실행

acceptance-evidence.csv는 계획의 E03-2 주/보조 연결7개를 원문 그대로 읽어 leaf 증거와 전체 기준 상태를 구분합니다. 이 저장 leaf만으로 P01/P05/P08/UX09/EE-FLOW-01/02/05 전체 통과를 선언하지 않습니다. 공식 계획·진행 원장 및 수용 status는 수정하지 않았습니다.

UNRUN: 실제 현재 권한/교차 capability/API route 및 HTTP/browser 흐름, PostgreSQL 독립 연결 경합, numbered0035 실제 migration 등록/공통 index·journal 대사, 통합 Quality Gate 전체(build/coverage/E2E/audit 등), 실제 고객 CUSTOMER-01~05, 운영 DB·실인증·고객 연결·배포. 고객 mode 기존 회귀 입력도 합성 fixture이며 고객 관측/승인 증거가 아닙니다.

## 통합 담당 다음 작업

1. decision-targets.sql을 예약0035에 반영하고 leaf schema 두 export를 공통 schema index 및 migration snapshot/journal에 등록합니다.
2. createEnterpriseReadPorts(db) / createEnterpriseTransactionalPorts(db)에 decisionTargets: new DrizzleDecisionTargetReader(db)를 같은 snapshot/tx로 추가합니다.
3. target 유형별 current-access scope/권한 교집합 projection, 고정 reference.require dispatcher를 연결합니다.
4. service 외 target API 작성/조회 명령과 UI 흐름의 통합 증거를 추가합니다.

공통 UoW/current-access/composition/server-container, numbered SQL/journal/index, FX adapter 및0036 이후 SQL, UI/demo, 공식 진행 기록은 모두 통합/해당 소유자의 범위로 유지했습니다. 작업을 막는 외부 blocker는 없습니다. 이 leaf는 부모의 최종 통합·인수를 대신하지 않습니다.
