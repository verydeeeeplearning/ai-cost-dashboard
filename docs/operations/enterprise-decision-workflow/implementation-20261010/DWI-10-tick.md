# DWI-10 자동 주기 호출 연결

2026-10-11 기존 [합성 실행·재개 HTTP](DWI-10-http.md)에 자동 주기 진입점과 제한된 로컬 호출기를 연결했습니다. DWI-10은 계속 `in_progress`입니다. 자동 공급 이후 새 평가·화면 최신성까지 연결한 완료 기록은 아닙니다. 최종 검증은 [실행 결과](DWI-10-tick/result.json)를 따릅니다.

## 자동 호출과 재개

`POST /api/organizations/{organizationId}/enterprise/fact-feeds/sync-runs/tick`은 `{ "dataMode": "demo" }`만 받습니다. 현재 인증·조직·자료군 관리 권한, 같은 origin, 기존 합성 writer 설정을 검사합니다. 사용자가 원천 자료나 `through`, 명령 UUID를 입력할 필요가 없습니다. GET에는 수집이나 실행 생성 쓰기를 추가하지 않았습니다.

서버는 기존 `DecisionFeedSyncRuns`와 `SyntheticDecisionFeedSyncRunner`를 재사용합니다. 현재 서버 시각에서 합성 공급 구간을 정하고 원천의 `nextAttemptAt`이 도래했을 때만 실행을 저장합니다. 수동 시연이 먼저 전진시킨 시점은 되돌리지 않습니다. 생성기의 유효 구간은 2026-04-01~2027-04-30 UTC이며, 마지막 구간의 backlog를 처리한 후에는 빈 새 실행을 계속 만들지 않습니다.

| 저장 상태 | 다음 자동 호출 |
| --- | --- |
| queued | 저장된 실행을 점유하고 수집합니다. |
| running, 유효 lease | 같은 실행을 반환하며 추가 수집자를 만들지 않습니다. |
| running, 만료 lease | 기존 120초 lease·세대·최대 3회 규칙으로 이어받습니다. |
| failed, 시도 3회 미만 | 기존 60초 주기를 기다린 뒤 같은 실행을 재개합니다. |
| failed, 시도 소진 | `exhausted`를 반환합니다. 자동 호출이 새 명령을 무한 생성하지 않습니다. |
| completed | 원천의 주기·backoff·backlog·영구 오류를 조회한 뒤 다음 실행 여부를 결정합니다. |

응답 `status`는 `processed`, `waiting`, `blocked`, `exhausted`, `outside_window`입니다. 실행 중이면 HTTP 202이며 나머지 정상 상태 응답은 HTTP 200입니다. `processed`는 한 실행을 처리했다는 의미이고 모든 자료의 최신성·평가 성공을 뜻하지 않습니다. 실행의 `outcome`과 원천 상태 조회를 함께 사용합니다. `syntheticDependency: true`와 `private, no-store`를 유지하며 내부 lease 소유 토큰·request hash·오류 원문은 반환하지 않습니다.

새 자동 실행은 관측한 직전 실행 ID를 생성 transaction에서 다시 검사합니다. 그 사이 다른 실행이 생성되면 충돌로 반환합니다. 호출기는 다음 주기에 저장 상태를 다시 읽습니다. 부분 수집 뒤 연결이 끊겨도 기존 checkpoint·receipt·사실을 사용하므로 원천을 다시 입력하지 않습니다. 조회 직후와 응답 직전에도 현재 관리 권한을 확인합니다.

## 로컬 시연 호출기

`scripts/decision-feed-poll.ts`는 설치된 `tsx`와 Node 표준 API만 사용합니다. 한 번의 실행에서 기본 60회, 60초 간격으로 tick을 직렬 호출합니다. `--ticks`는 1~1000, `--interval-ms`는 1000~86400000 범위이며 무한 루프나 운영 스케줄을 등록하지 않습니다.

```text
pnpm exec tsx scripts/decision-feed-poll.ts --origin http://127.0.0.1:3000 --organization-id <시연 조직 UUID> --ticks 60 --interval-ms 60000
```

호출할 현재 로컬 서버와 기존 로그인 토큰이 필요합니다. 토큰은 `ENTERPRISE_DEMO_SESSION_TOKEN` 환경변수에서 읽고 Bearer 헤더에만 넣습니다. 명령 인자·로그·문서에 토큰을 넣지 않습니다. 이 변경에서는 토큰을 발급하거나 환경 파일을 수정하지 않았습니다. 조직 UUID는 운영자의 한 번의 실행 설정이며 일반 사용자에게 원천 UUID 입력 화면을 추가하지 않습니다.

호출기는 루프백 host만 받으며 URL의 자격증명·경로·query·fragment를 거부합니다. redirect를 따르지 않습니다. 요청 제한 시간은 30초이며 전송 오류·HTTP 409/429/5xx는 최대 연속 3회까지 다음 주기에 재시도합니다. HTTP 인증·권한·입력 거부, `blocked`·`exhausted`·`outside_window`는 중단합니다. 응답에 합성 의존 표시가 없거나 상태가 알 수 없는 값이면 성공으로 기록하지 않습니다. 로그에는 호출 횟수와 고정 상태만 기록합니다.

## 검증과 남은 범위

신규 HTTP 7개·호출기 6개와 기존 수집 회귀 24개를 합쳐 4개 파일·37개 시험이 통과했습니다. 타입·변경 lint/format·계층 검사도 통과했습니다. 최초 tick 미구현 실패, 공통 UoW가 편집 중이던 실행의 실패, fixture의 조직 권한과 HTTP 오류 코드 기대 수정, 실제 CJS/tsx 진입 오류와 수정 기록을 모두 보존합니다.

전용 HTTP/PGlite 시험은 서버 시각 기반 공급, 같은 주기 재전송, 다음 기간 정정 자료, 빈 확인의 자료 기준일 보존, queued 재개, 중복 lease, 만료 lease, 유한한 오류 재시도와 시도 소진, 권한·조직·mode·origin·writer 경계, 영구 오류와 생성기 구간 종료를 확인합니다. 로컬 호출기 함수를 실제 Route Handler에 연결해 여러 주기의 HTTP 요청과 SQL checkpoint 갱신도 확인합니다. 각 대기에서 시험 시계를 전진시키므로 실제 분 단위 대기 시간의 성능 측정은 아닙니다.

호출기 단위 시험은 입력 제한, 요청 계약, 오류 중단·재시도와 비밀 값 미출력을 확인합니다. HTTP 시험은 실제 Request/Response와 PGlite를 사용하며 새 Next 서버의 네트워크 수신이나 실제 PostgreSQL 다중 연결 검증을 대신하지 않습니다.

운영 cron·상시 worker·실제 고객 연결·시연 서버 3192/3193·운영 환경과 DB를 변경하지 않았습니다. 새 migration도 없습니다. 실제 서버에서 호출기 실행, 새 평가와 영향 안건·신호, D01/D02 화면과 지연·실패 여정, 전체 빌드·브라우저·실제 PostgreSQL 경합 검증이 남아 있습니다.
