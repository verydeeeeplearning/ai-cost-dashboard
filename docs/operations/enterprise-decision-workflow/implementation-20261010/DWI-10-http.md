# DWI-10 합성 갱신 실행·상태 HTTP 연결

2026-10-10 기존 [갱신 서비스](DWI-10-synchronization.md)를 서버 구성과 실제 Route Handler에 연결했습니다. 실행 요청은 SQL에 먼저 저장하고 수집은 트랜잭션 밖에서 처리합니다. 이번 변경의 기준 commit은 `e32781bb`이며 [검증 결과](DWI-10-http/result.json)를 따릅니다. DWI-10 상태는 계속 `in_progress`입니다.

## 1 실행과 저장 경계

`DecisionFeedSyncRuns`는 기존 Enterprise UoW·현재 권한·감사와 새 실행 저장소를 사용합니다. `SyntheticDecisionFeedSyncRunner`는 기존 생성기와 `SyncDecisionFactFeeds`를 조합합니다. `enterprise-composition.ts`에서 구성하고 Next의 얇은 route 4개에 연결했습니다. 공통 Mutation Route의 전체 트랜잭션 대신 기존 공개 수집 API와 같은 실행 ID 기반 방식을 사용합니다.

1. 인증·origin·strict body·UUID 명령 키와 현재 조직/자료군 관리 권한을 검사합니다.
2. 짧은 transaction에서 명령·정규화한 요청 hash·생성기/정책 버전·감사를 저장합니다. 같은 actor·scope·명령 키의 같은 요청은 기존 실행을 반환합니다.
3. 짧은 transaction에서 현재 실행의 lease·세대·시도 횟수를 확정하고 감사를 남깁니다.
4. transaction 밖에서 합성 feed를 수집합니다. 개별 batch의 사실·receipt·checkpoint·audit는 기존 수집 계약으로 각각 저장합니다.
5. 같은 lease 소유자와 세대만 종료 결과를 저장합니다. 완료·실패와 감사는 함께 저장하며 현재 권한을 다시 확인합니다.

수집한 일부 batch가 저장된 뒤 실행이 중단될 수 있습니다. 재개는 저장된 checkpoint에서 시작하므로 기존 사실을 지우거나 다시 입력하지 않습니다. 전체 multi-source 작업을 하나의 원자적 거래라고 표시하지 않습니다.

## 2 HTTP 계약

기본 경로는 `/api/organizations/{organizationId}/enterprise/fact-feeds`입니다. 현재 HTTP 계약은 `dataMode: demo`만 허용합니다. 실제 고객 연결과 자격증명·고객 URL·원천 파일 수입은 열지 않았습니다.

| Method·경로 | 입력 | 응답·동작 |
| --- | --- | --- |
| GET 기본 경로 | query `dataMode=demo`만 허용 | 원천 상태·자료군별 시각·마지막 실행 참조. 수집/업무 쓰기 없음 |
| POST `/sync-runs` | UUID `Idempotency-Key`, body `dataMode`, ISO `through`, 선택적 `retryFailed` | 새 실행은 201, 기존 종료 실행은 200, 처리 중인 실행은 202. 같은 키의 다른 내용은 409 |
| GET `/sync-runs/{runId}` | query `dataMode=demo` | 저장한 실행 상태·시도·요청 경계·결과 receipt 참조 |
| POST `/sync-runs/{runId}/resume` | body `dataMode: demo` | 실행 ID와 lease로 재개. 완료 실행은 다시 수집하지 않음. 이미 처리 중이면 202 |

응답은 `private, no-store`입니다. 실행 응답은 `syntheticDependency: true`를 포함하고 내부 requestHash·leaseOwner는 제외합니다. runId·receiptIds는 프로그램 간 참조이며 사용자가 직접 복사해 입력하는 화면을 요구하지 않습니다. `through`는 합성 시점 제어 값이며 고객의 사용량·청구·공수를 수동 입력하는 필드가 아닙니다.

POST의 인증·같은 origin 검사는 기존 래퍼를 사용합니다. 실행의 멱등 계약은 `enterprise_feed_sync_runs`가 담당하므로 공통 응답 멱등 래퍼의 장시간 transaction을 사용하지 않습니다. 완료 요청의 replay도 현재 관리 권한을 검사하고, GET은 등록한 9개 자료군의 현재 읽기 권한을 확인합니다. 과거 actor의 역할을 권한 근거로 재사용하지 않습니다.

## 3 실행 상태와 실패 처리

| 상태 | 의미와 다음 동작 |
| --- | --- |
| queued | 요청과 감사가 저장됐고 아직 실행을 점유하지 않은 상태 |
| running | 120초 lease가 있는 상태. 같은 실행의 중복 호출은 다른 실행자를 만들지 않음 |
| completed | 해당 실행의 처리가 끝난 상태. 원천 결과는 checked/backlog/source_error로 별도 표시 |
| failed | 실행기 오류 또는 시도 소진. 기존 원천 사실과 receipt는 보존 |

lease 세대와 시도 횟수는 함께 증가하며 최대 3회입니다. 유효 lease를 다른 호출이 빼앗을 수 없습니다. 만료 후 새 세대가 처리한 결과를 오래된 실행자가 덮어쓸 수 없습니다. 세 번째 실행도 중단됐다면 만료 후 failed로 종료해 다음 갱신 요청을 막지 않습니다. 재개 시 원래 생성기·정책 버전이 지원되지 않으면 실행 실패로 기록하며 현재 생성기로 조용히 대체하지 않습니다.

같은 조직·mode에서 queued/running은 하나만 존재할 수 있습니다. 새 요청은 마지막 요청보다 과거 합성 시점으로 되돌아갈 수 없습니다. 과거 완료 기록은 계속 읽을 수 있습니다. 실행기 오류의 원문·endpoint·stack은 응답에 넣지 않고 고정 오류 코드만 반환합니다.

`completed`는 수집 실행의 처리 종료입니다. 모든 자료가 최신이거나 평가·선택·승인·실행 성과가 완료됐다는 의미가 아닙니다. 빈 수집 성공도 원천 자료 기준일을 전진시키지 않습니다. 자료군별 freshness는 마지막 사건의 경과와 등록 정책을 설명하며 드문 실행 사건이 오래됐다는 사실만으로 통신 장애나 경제적 결론을 확정해서는 안 됩니다.

## 4 합성 구성과 시계

서버 구성은 seed `server-decision-demo/1`, 생성기 `commerce-decision-facts/1`, 정책 `synthetic-monthly-feed/1`, integrated 프로필을 사용합니다. 하나의 논리 연결에 세 업무·9개 자료군을 담습니다. source와 fact는 조직·mode로 격리되며 서버를 재생성해도 같은 식별 규칙을 사용합니다.

요청 경계는 2026-04-01~2027-04-30 UTC의 합성 구간으로 제한합니다. batch 500행·실행당 최대 8개 batch, 주기 60초와 자료 경과 기준 35일은 현재 월별 합성 fixture의 정책입니다. 실제 고객의 운영 주기·SLA가 아닙니다. 공개 참조는 DWI-11~16의 별도 평가 입력에서 연결하며 이 실행기가 가상의 공개 가격을 발행하지 않습니다.

실행의 createdAt·updatedAt·lease는 실제 서버 Clock을 사용합니다. 원천의 through·수집 확인 시각은 합성 시점입니다. GET은 현재 시각과 선택된 합성 시점 중 이후 값을 기준으로 오래됨을 계산합니다. 조회 중 다른 요청이 합성 시점을 전진시켰을 때에만 새 경계로 한 번 재조회하고, 계속 변하면 충돌로 반환합니다. 일반 데이터 무결성 오류나 권한 오류를 숨기지 않습니다.

## 5 DB와 보존

`0060_decision_feed_sync_runs`는 실행 요청 테이블 1개를 추가합니다. 기존 0000~0059·원문·고정 평가·receipt는 수정하지 않습니다. schema/snapshot은 176개 테이블입니다. 현재 적용은 격리 PGlite 시험뿐이며 운영 DB에는 적용하지 않았습니다.

SQL은 요청 hash, 단일 활성 실행, 시점 역행 금지, lease 세대·시도·전이, 같은 조직/mode의 receipt 참조를 검사합니다. 요청의 식별·시각·생성기/정책은 변경할 수 없으며 완료 결과의 수정·삭제·truncate도 막습니다. 기존 사실 저장소와 새 실행 저장소는 PostgreSQL 드라이버의 Date 객체를 문자열로 다시 바꾸지 않고 ISO로 변환해 밀리초를 보존합니다.

## 6 검증 범위

신규 HTTP/SQL 12개와 Date 반환형 단위 시험 2개, 기존 수집·사슬·배부·감사를 합쳐 7개 파일·69개 시험이 통과했습니다. 타입·변경 lint/format·계층·DB 정합성도 통과했습니다. 실패한 초기 HTTP 문맥 복사·감사 validator·경과 시각·시도 소진·Date 정밀도·조회 경합 시험은 RED 및 수정 이력으로 보존합니다.

같은 명령의 replay, 다른 내용 재사용, 현재 권한 회수, 재생성한 서버 구성, 실행 중단/재개, lease 만료·오래된 완료, 시도 소진, 엄격한 입력·origin·writer 비활성, 감사 rollback, 완료 기록 불변과 hash 위조를 확인했습니다. 요청 생성과 source 실행 사이에 transaction이 열려 있지 않은 것도 확인했습니다.

HTTP 검증은 실제 Request/Response를 사용하는 Route Handler와 PGlite 저장소의 통합 시험입니다. 새 Next 서버의 네트워크 수신·브라우저 검증이나 실제 PostgreSQL 다중 연결 시험으로 대신 표시하지 않습니다. Date 시험도 드라이버 반환형을 재현한 단위 시험이며 실제 PG 실행 증거는 아닙니다.

## 7 남은 작업

- 주기 실행을 호출할 로컬/운영 실행기와 합성 시연 제어를 연결합니다. 현재는 실행기 클래스·HTTP 명령과 재개 경로가 등록된 상태이며 새 cron이나 상시 worker를 활성화하지 않았습니다.
- DWI-16의 새 고정 평가, DWI-08·24의 영향 안건·신호를 연결합니다.
- DWI-23·26의 실제 D02/D01과 새로고침·자료 지연·계산 실패를 검증하고 H09/H10을 닫습니다.
- 실제 PostgreSQL 경합, 전체 coverage·빌드·브라우저·복원 검증을 마칩니다.

신규 writer는 `ENTERPRISE_SYNTHETIC_FEED_WRITES_ENABLED=true`일 때만 열립니다. 실제 환경 값은 변경하지 않았습니다. 테스트에서는 의존성을 명시적으로 활성화했습니다. 실제 고객 연결·운영 push·운영 migration·사용자 시연 서버 변경은 수행하지 않았으며 전체 48개 구현 목표는 계속 진행 중입니다.
