# DWI-21 분석 작업 저장·실행

## 구현 범위

기존 `enterprise_decision_workflow_records`와 불변 revision 저장 책임을 재사용합니다. 기존 schemaVersion 1의 analysis_job은 보존하고, 실제 실행 상태를 나타내는 schemaVersion 2를 추가했습니다. 0065는 완료 결과를 한 번 저장하는 `enterprise_analysis_job_results`와 상태 전이 제약을 추가합니다.

접수 입력은 고정 평가와 케이스 개정, 분석 종류, 비교 평가, 매개변수만 받습니다. 원천 금액이나 URL을 클라이언트에서 받지 않습니다. 서버가 고정 평가·TCA·ledger·전체 입력 snapshot을 조회해 source manifest와 엔진·정책을 고정합니다. 같은 actor와 commandId를 다시 요청하면 기존 작업을 반환하고, 요청 의미가 바뀌면 거부합니다.

계산은 transaction 밖에서 실행합니다. queued 작업이나 lease가 만료된 running 작업은 30초 lease와 새 owner·generation으로 가져옵니다. 완료는 owner·generation·만료 시각을 다시 확인한 뒤 revision과 결과 receipt를 같은 transaction에 저장합니다. 늦게 끝난 이전 실행과 취소 뒤의 실행은 결과를 게시하지 못합니다. 일시 오류는 1초·2초 뒤 재시도하며 최대 3회 실행합니다.

접수·시작·완료는 현재 처리 권한을, 조회는 현재 읽기 권한을 검사합니다. source manifest 전체 권한을 다시 확인하며, 권한이 철회되면 계산이 끝났어도 저장을 거부합니다. GET은 쓰기 없이 상태와 결과를 반환합니다. 접수·완료·실패·취소의 감사 기록은 상태 전이와 같은 transaction에 남깁니다.

결과는 strict 중첩 schema와 해시를 검사하고, 고정 inputManifest를 실제 보관 엔진으로 재현해 계산 결과까지 비교합니다. 현재 f411bb7041a360d53e017bc5c2f7becc0036b573dd048d585bc7204e6fd499f4 및 보관 b03f 엔진 재현은 registry 담당 구현을 사용합니다.

## 검증

- `dwi21-jobs-db-green`: PGlite 기반 실제 SQL 6건 통과. 실제 G01/G02 계산 저장, command 재요청, lease 회수와 이전 실행 차단, bounded retry, 실행 중 취소, receipt 저장 오류의 전체 rollback, 계산 후 권한 철회를 확인했습니다.
- `dwi21-jobs-math-final`: repository 단위 시험 1건 통과. 금액 변조 뒤 모든 해시를 다시 만들어도 실제 엔진 재현이 결과를 거부합니다. 저장 어댑터만 fault fixture이며 계산은 실제 함수를 사용합니다.
- 초기 `dwi21-jobs-sql-red`는 같은 PGlite client에서 concurrent enqueue를 실행하다 중단했습니다. 이를 기능 RED 성공 근거로 사용하지 않습니다. `dwi21-jobs-sql-green`은 5건 통과와 기본 5초 제한에 걸린 1건을 기록했습니다. DB suite 위치와 조기 실패 전달을 수정한 뒤 6건 모두 통과했습니다.
- root의 `dwi21-http-green-05`와 브라우저 검증은 별도 통합 근거입니다. 작업 접수·완료·새로고침 복원과 GET 쓰기 0을 확인했다는 root 보고를 받았습니다. 이 기록은 worker의 독립 시험과 구분합니다.

원본 시험 기록은 `native/`에 보존합니다. 전체 type/lint/format/arch/db 및 브라우저 통합 검사는 root가 관리합니다.

## 남은 범위

실제 PostgreSQL의 다중 client 경쟁 검증과 운영 적용은 남아 있습니다. 현재 UI가 POST 실행·재개를 요청하며, 서버 cron이나 자율 consumer는 구현 완료 범위에 포함하지 않습니다. sensitivity는 고정 economic model을 확보하기 전까지 VALIDATION_REQUIRED로 막습니다. 임의 입력으로 완료 결과를 만들지 않습니다. 실제 고객 연결과 운영 배포도 수행하지 않았으므로 DWI-21 전체 완료로 표시하지 않습니다.

## 후속 로컬 소비 연결

2026-10-11에 [서버 queue 소비자와 유한한 로컬 CLI](DWI-21-consumer.md)를 추가했습니다. 위 기록의 클라이언트 run 의존 범위를 보완하며, 보호 tick이 기존 run·lease·현재 권리 검사를 재사용합니다. 실제 loopback HTTP와 별도 CLI 프로세스의 소비 증거는 후속 문서에 구분합니다. 운영 스케줄과 실제 PostgreSQL 경쟁 검증은 여전히 미완료이며 DWI-21은 `in_progress`를 유지합니다. 고정 G05 모델 연결과 UI 변경의 통합 기록은 root가 관리합니다.
