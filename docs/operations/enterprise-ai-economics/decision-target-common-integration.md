# 고정 안건 대상 공통 연결

E03-2 leaf `872cfd1`을 `dfb33e5`로 반영하고 `0035_enterprise_decision_targets`에 두 외부 대상 junction, 유형별 복합 FK, 고정 부모 payload·기간·통화 대사, 누락 링크의 deferred guard와 불변 trigger를 등록했다. 스키마 snapshot은 137개 public table이다. 이전 이행 파일은 변경하지 않았다.

`createEnterpriseReadPorts`와 `createEnterpriseTransactionalPorts`는 같은 db/transaction의 `DrizzleDecisionTargetReader`를 `decisionTargets`로 제공한다. 포트의 optional 선언은 기존 service 전용 테스트 어댑터와의 호환성을 위한 것이며, production builder에는 항상 등록한다. 외부 대상의 사용자는 미연결 reader를 허용해서는 안 된다. reader는 현재 권한을 대신 판단하지 않는다.

공통 시험은 정식 migration/journal hash, 같은 쓰기 snapshot의 resource/case 링크, 읽기 snapshot의 조직·mode 격리와 감사 행 불변, 암호화 backup→실제 strict case 복원을 확인한다. 합성 demo 자료를 격리 PGlite에서 실행하며 실고객 인수 증거가 아니다. 기존 service 저장 회귀의 미등록 resource 기대값은 정식0035 이후 `NOT_FOUND`로 바꿨고 잘못된 hash 거부는 유지했다.

수용 전체 판정과 현재 권한·API/browser·독립 PostgreSQL 연결 경쟁은 아직 별도 검증 범위이다. 고객·운영 연결은 현재 승인 범위에 포함하지 않는다.

검증: `pnpm exec vitest run test/integration/db/enterprise/decision-target-common-integration.test.ts test/integration/db/enterprise/decision-repositories.test.ts` 2파일14시험 PASS(exit0, 2026-10-07T15:36:33Z 시작, 13.19초). `pnpm typecheck`, 변경4TS와 기존 저장소시험의 ESLint 경고0, `pnpm lint:arch` 1463모듈/7303의존성, `pnpm db:check` 137table·schema drift 없음, 기존49파일 TC source artifact a57e3c1473717a42e4fb4e4ff3adcac48d598530960df32ed2523a3f136146c1 유지 PASS. 초기 numbered SQL statement 분리와 구형 미등록-target 기대값 실패는 같은14시험으로 고친 뒤 재검증했다. 이 통과 수는 기능/180기준 완료 수로 환산하지 않는다.
