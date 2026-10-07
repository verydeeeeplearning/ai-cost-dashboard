# 업무 매핑 공통 저장 연결

2026-10-07 Windows 로컬 검증. 기반 f10fced(typed leaf f25dddce 통합), 원본 Desktop 파일은 수정하지 않았다.

별도 DrizzleWorkloadMappingUnitOfWork가 등록·분할·서비스·고정 근거·현재 접근·감사·멱등 포트를 같은 repeatable-read transaction에 결합한다. readSnapshot은 등록/조회/근거 검사4개와 정책 조회3개만 노출한다. 고객 연동과 운영 DB는 사용하지 않았다.

0034는 등록 proof와 분할 정책/개정/배분4개 table을 추가한다. 고정 scenario head는 scenario_id와 revision_id의 복합 FK로 같은 시나리오인지 확인한다. payload SHA256/column metadata/원천 입력 hash/현재 등록 시점 head/선언 수량/단위/기간/모집단, 정책 보존식·고정 서비스 기간·payload allocations·실제 배분 행·binding 정책을 대사한다. 정책 identity는 generation0/null head로 시작하고 scope/source를 바꿀 수 없으며 선형 parent와 번호·head 시각을 검사한다. 개정 update/delete/truncate를 금지한다. worker의 최종 identity trigger16행도 포함했다.

원천 테이블2개 정의를 enterprise-workload-sources.ts로 옮겨 schema 순환 import를 제거했다. 기존 table/column/export 의미는 유지했다. schema index/journal/0034_snapshot은135table이며 strict backup reader에 등록 proof/정책 개정 대사를 연결했다. 번호 없는 worker DDL을 추가 보호가 있는0034 대신 실행하지 않는다.

## 검증 증거

- 신규 common3 + 기존 typed repository2/domain4/business service11 = 4파일20시험 PASS (14:46:51 UTC 시작,20.26초). 실제 migrated PGlite이며 자료는 demo 합성이다.
- 순환 분리 후 common3/typed2 + 관측 교차17 = 3파일22시험 PASS (14:50:51 UTC 시작,111.40초). 등록·감사 원자 저장, 원문 불변, 조직/mode 격리, raw SQL 자기일치 수량 위조23514, 감사 오류 rollback, 암호화 로컬 복원을 확인했다.
- 전체 typecheck, 변경9TS ESLint warning0, Prettier, lint:arch, db:check135table/no schema drift PASS. SQL 강화를 만들며 실제 컬럼 두 곳을 잘못 참조한 실패를 확인하고 서비스 payload의 timeZone 및 binding owner를 읽도록 교정했다. 최종 schema 순환 import도 제거했다.

HTTP composition/Next10경로, 현재권리 HTTP 전체, S02/S03 브라우저, PG 독립session 경합, 고객/운영은 후속 범위다. 55작업·180제품 기준을 완료로 올리지 않는다. worker 최종636128d는 이 공통 연결 뒤 별도로 통합한다.
