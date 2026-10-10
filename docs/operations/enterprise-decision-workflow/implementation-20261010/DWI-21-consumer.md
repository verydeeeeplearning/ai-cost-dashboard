# DWI-21 로컬 분석 queue 소비자

상태는 `in_progress`입니다. 저장된 대기 분석을 브라우저의 run POST 없이 소비하는 보호 tick과 유한한 로컬 호출기를 추가했습니다. 기존 작업의 계산·lease·receipt·현재 권리 검사를 재사용합니다. 운영 스케줄이나 고객 모드의 자동 처리를 활성화한 기록은 아닙니다.

## 서버 소비 계약

`POST /api/organizations/{organizationId}/enterprise/analysis-jobs/tick`은 `{dataMode:"demo",limit?:1..20,cursor?:UUID|null}`를 받습니다. 기본 한도는 4입니다. 인증한 사용자, 같은 origin, 현재 조직의 `enterprise.write`, 기존 `decision_evaluations` writer 설정을 검사합니다. caller가 `requestedBy`를 입력하거나 금액·원천 URL·엔진을 전달하는 계약은 없습니다. Next 경로는 POST만 export하며 GET 실행은 추가하지 않았습니다.

`ConsumeDecisionAnalysisJobs.tick`은 현재 DB에서 확인한 사용자 UUID로 `listRunnable`을 호출합니다. SQL 목록은 같은 조직/demo와 해당 사용자가 접수한 작업만 포함합니다. queued 또는 running 중 서버 시각에 `availableAt`이 도래하고 유효 lease가 없는 작업을 최대 20개 읽습니다. 다른 사용자의 권리를 가진 관리자 역할로 원래 요청자의 작업을 대신 처리하지 않습니다.

발견한 작업은 기존 `DecisionAnalysisJobs.run`으로 직렬 처리합니다. 신규 작업·대체 계산기·lease 저장소를 만들지 않습니다. 점유와 완료 때 현재 조직·전체 원천 처리권을 다시 확인하고, 기존 30초 lease·generation·3회 최대 시도·지수 backoff·취소·원자적 감사/receipt를 유지합니다. 목록 조회는 점유를 보장하지 않으며 다른 소비자가 먼저 처리한 상태는 run의 CAS와 lease 규칙이 판단합니다.

응답은 `status`, `syntheticDependency:true`, `scanned/completed/pending/blocked/conflicts`, `cursor`입니다. `processed`는 발견한 묶음의 실행을 시도했다는 뜻이며 완료 수는 `completed`를 봐야 합니다. 금액·결과 원문·source ID·오류 원문·lease 소유 토큰은 반환하지 않습니다. cursor는 로그인한 사용자가 접수한 마지막 발견 job의 UUID일 뿐이며 권한을 부여하지 않습니다. 응답은 `private, no-store`입니다.

## 금지 작업 뒤의 진행

처리권이 거부된 작업은 기존 run의 claim 전에 거부되므로 queued로 남을 수 있습니다. 같은 앞 묶음만 매번 찾으면 뒤 작업이 막힙니다. 이를 해결하려고 작업이나 source를 삭제하거나 권리를 바꾸지 않습니다.

SQL은 UUID 순서로 정렬하고 전달한 cursor보다 큰 자신의 작업을 찾습니다. 끝의 빈 페이지에서는 같은 read snapshot에서 시작으로 돌아갑니다. 로컬 호출기는 응답 cursor를 메모리에서 다음 tick에 전달합니다. 금지 작업 4개와 그 뒤의 허용 작업 1개를 한도 4로 소비하는 반례에서 첫 tick은 blocked 4, 다음 tick은 completed 1이며 끝에서는 다시 시작을 확인합니다. cursor가 없으면 첫 페이지에서 시작합니다. 영구 cursor·환경 설정·새 migration은 없습니다.

## 로컬 호출기

```text
pnpm exec tsx scripts/decision-analysis-consumer.ts --origin http://127.0.0.1:<로컬 시연 포트> --organization-id <시연 조직 UUID> --ticks 60 --interval-ms 60000
```

기존 `decision-feed-poll`의 옵션 검사를 재사용합니다. 루프백 주소만 받고 자격증명 URL·경로·query·fragment·redirect를 거부합니다. ticks는 1~1000, 간격은 1000~86400000ms입니다. idle이나 blocked도 유한한 다음 주기로 이어가며, 전송/409/429/5xx 오류는 연속 3회로 제한합니다. 인증·권한·조직 은폐·입력 거부 등 다른 4xx 응답은 즉시 중단합니다. 실제 서버 시간과 기존 run이 재시도·lease 만료를 판단하며 호출기가 임의로 시간을 전진시키지 않습니다.

토큰은 기존 `ENTERPRISE_DEMO_SESSION_TOKEN`에서 읽어 Bearer 헤더에만 넣습니다. 명령 인자나 로그에 토큰을 출력하지 않습니다. 로그는 호출 횟수와 고정 상태만 기록합니다. 이 작업에서 사용자의 토큰·계정·환경 파일을 발급하거나 설정하지 않았습니다. 고객 모드 자동 처리는 거부합니다.

## 검증 증거

`dwi21-consumer-green-05`에서 5개 파일·19개 시험을 통과했습니다. 새 consumer 3개 파일의 12개 시험과 기존 job/receipt 재현 회귀 7개를 포함합니다. 최초 RED의 반환 route와 readonly binding 부재, HTTP 직접 factory의 GET/validation/조직 은폐 응답 기대 수정, cursor 추가에 따른 시험 수정도 보존했습니다.

- 격리 SQL에 queued를 접수하고, 새 loopback HTTP 서버의 실제 Route Handler에 호출기 3회/실제 1초 간격을 연결했습니다. queued→completed/attempt 1/receipt 1, 다음 두 tick idle를 확인했습니다.
- 같은 서버에 별도 `node --import tsx scripts/decision-analysis-consumer.ts` 프로세스를 실행했습니다. 합성 세션만 child process에 전달했고 실제 POST 3회가 두 번째 queued 작업을 완료했습니다. 브라우저와 클라이언트 run POST는 이 흐름에 없습니다. 로그에 토큰이 없는 것도 확인했습니다.
- 유효 lease의 SQL 목록 제외, 시험 시계를 31초 전진한 뒤 만료 lease 발견, 기존 작업을 attempt 2로 이어받아 한 번 완료하는 경계를 확인했습니다. 이 시계 시험은 실제 30초 대기 성능 측정이 아닙니다.
- 요청자·조직·demo 범위, cursor 제외 조건, 취소 제외, source 처리권 거부 뒤 다른 작업 진행, 경합 집계와 integrity 오류 전파, GET/고객 mode/교차 origin/현재 조직 권한 회수의 write 0을 확인했습니다.
- 기존 회귀는 늦은 worker의 중복 완료 차단, 유한 재시도·최대 시도, 취소, 저장 실패의 receipt/완료 개정/감사 rollback, 잘못된 수치의 실제 보관 엔진 재현 거부를 확인합니다.

SQL은 PGlite입니다. HTTP 서버는 시험이 port 0으로 만든 Node loopback bridge이며 실제 Next 배포 서버의 네트워크 실행을 대신하지 않습니다. 기존 로컬 PostgreSQL 프로세스가 존재하는 것은 읽기 전용으로 확인했지만 재사용할 전용 격리 harness를 찾지 못해 임의 DB 주소로 연결하지 않았습니다. 실제 PostgreSQL 다중 연결 경합·운영 cron·상시 서비스 등록·전체 품질 gate와 UI 통합 완료는 이 증거에 포함하지 않습니다. 사용자 시연 서버 3192/3193, 기존 자료, 운영 환경·DB를 변경하지 않았습니다.

정확한 파일 hash와 실행 목록은 [result.json](DWI-21-consumer/result.json)에 기록합니다. 공통 UoW의 readonly binding과 기존 job factory의 tick 연결, 클라이언트 통합과 전체 품질 검사는 root 소유입니다. 이 문서는 국소 구현과 격리 소비 증거만 기록합니다.
