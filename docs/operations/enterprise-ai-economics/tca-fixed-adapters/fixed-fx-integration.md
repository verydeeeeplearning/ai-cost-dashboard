# 고정 공개 환율과 원통화 저장

`0036_tca_fixed_fx`는 기존 이행을 수정하지 않고 고정 FX FK와 서버 환율 검사를 추가한다. reference_revisions의 선택한 불변 ID를 strict reader가 원문 구조·canonical SHA256·scope·논리 키·provider·공표 시각과 대사한다. 원장의 경계와 각 행은 같은 환율 ID, 원통화, 보고 통화와 rate를 가져야 한다. 환율 없는 외화 금액, 자기 해시만 맞춘 다른 rate, 다른 조직 reference, 고정 원문 hash 위조는 거부한다. SQL 직접 삽입도 같은 조건을 검사한다. 이전 E02 evidence/capture/권리/applicability guard는 유지한다.

기본 organization_fx_policies와 최신 public 환율은 저장된 원장을 바꾸지 않는다. 합성 API 원금 10 USD와 고정 rate 1355.05의 저장/복원 값은 13550.5 KRW다. 이 시험의 기타 비용 분류는 'API 원통화 환산만 검증하는 합성 경계 범위 밖'으로 명시했으며 제품의 전체 TCA가 완성됐다는 증거로 사용하지 않는다. public FX payload는 기존 ECB 저장 형식의 fixture이며 외부 실시간 조회를 실행하지 않았다.

공통 read port의 readFxReference는 production builder에 연결한다. 현재 TC 접근은 고정 FX의 조직 scope를 함께 검사할 계약을 갖는다. 자료 mode가 없는 구형 조직 환율은 분류 연결 없이 새 TC 원장에 채택할 수 없다. 조직 환율 분류·공유 자원 배부·engine projection 저장은 아직 후속 구현 범위이며 이 문서가 E03-3 전체 완료를 선언하지 않는다.

2026-10-07T15:44:29Z 시작의 정식 이행 시험: `pnpm exec vitest run test/integration/db/tca-fixed-fx.test.ts test/integration/enterprise/lineage-fixed-records.test.ts test/integration/http/enterprise-tca.test.ts` 3파일23시험 PASS, exit0, 99.33초. FX4, 기존 원장/고정 source chain13, TC HTTP6이다. fixture는 unnumbered DDL fallback을 제거하고 정식0036 함수가 없으면 실패한다. SQL23514와 앱 VALIDATION_FAILED/NOT_FOUND/INTEGRITY_VIOLATION을 직접 대사했다.

전체 typecheck, 9개 소유 TS ESLint 경고0, Prettier, lint:arch(1465모듈/7318의존성), db:check(137table/schema drift 없음), TC source artifact49파일 a57e3c1473717a42e4fb4e4ff3adcac48d598530960df32ed2523a3f136146c1 유지 PASS. 초기 4개 UNSUPPORTED 실패와 이후 검증 경계/ORM cause 기대값 교정은 같은 시험으로 재검증했다. 고객·운영·실인증·독립 PostgreSQL 경쟁은 실행하지 않았다.
