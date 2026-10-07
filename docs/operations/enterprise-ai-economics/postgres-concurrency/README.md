# 실제 PostgreSQL 두 연결 경쟁 검증

2026-10-07 통합 HEAD26bceb4의 production `DrizzleEnterpriseOperatingUnitOfWork`를 PostgreSQL16.15에서 실행했다. Windows Docker의 기존 image만 사용한 임시 컨테이너이며 127.0.0.1:55436만 공개했다. `--rm --pull never`, host volume 없음, 검증 전용 `acdb_integration` DB와 합성 demo 자료를 사용했다. 운영 DB·실제 고객·실제 실행·Clerk 연결 검증은 아니다.

정식0000~0036의37개 migration을 실제 NodePg migrator로 적용하고 모든 journal 시각과 SQL SHA256을 대사했다. public137table, 운영 identity3/revision4/재투입 event1/audit4를 확인했다. 각 writer는 별도 backend PID를 가진 연결을 사용했고, 두 번째 연결이 실제 `pg_stat_activity.wait_event_type='Lock'`에 도달한 뒤 첫 transaction을 commit했다. timeout은 statement10초/idle transaction15초/lock 확인5초로 제한했다.

- 동일 head/generation의 두 수정: 첫 개정과 감사만 commit, 오래된 repeatable-read snapshot은 SQL40001, 새 transaction의 재시도는CAS false. 과거 고정 개정은 동일하게 복원된다.
- 서로 다른 재투입 계획: 같은5200분 원천을4000분씩 예약하면 두 번째 오래된 snapshot은 SQL40001. 새 transaction에서 총8000분 예약은VALIDATION_FAILED이며 해당 identity/revision/event/audit가 모두0건이다. 첫 계획은 고정 복원된다.

실행 명령은 `$env:ENTERPRISE_TEST_POSTGRES_PORT='55436'; pnpm exec vitest run test/integration/db/enterprise/postgres-concurrency.test.ts --reporter=verbose`이다. 2026-10-07T16:19:18Z(KST2026-10-08 01:19:18), exit0, 1파일2시험PASS, 9.04초였다. [원본 출력](green.log)과 [시험 소스](../../../../test/integration/db/enterprise/postgres-concurrency.test.ts)를 함께 보존한다. 포트 설정이 없으면 이 native PostgreSQL 시험은 skip하며 일반 PGlite 회귀 통과를 이 증거로 대체하지 않는다. 시험은 새 임시 DB에서 실행한다.

이 증거는 운영 원장 CAS와 재투입 예약 경쟁의 범위에 한정된다. 독립 PostgreSQL의 예산 승인·동시 CSV/권리회수, 전체11화면 여정, 전체180수용 기준 및 고객 연동은 별도 판정이다.
