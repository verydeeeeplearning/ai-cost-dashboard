# Economic1 재전송 권리 수리

기준선 `550dbc8` 교차검증의 실제 실패(17개 중 16 PASS/1 FAIL)는 기존 보고서·로그로 보존합니다. 통합 `b1333cd` 뒤 수리는 평가 생성과 멱등 재전송의 고정 입력 접근 검사를 `EvaluateEconomicValue.authorizedInputs`로 공유합니다. 재전송은 현재 조직 역할, billing/measurement/value 접근, 측정 원천 read/process/internal_report, 비용행 근거 처리 권리, 편익 근거의 현재 접근을 같은 transaction에서 확인합니다. 저장 결과를 재계산하거나 성공 멱등 응답을 교체하지 않습니다.

기존 실패 시험을 강화하여 성공 replay → 실제 E02 process 회수 → 동일 키403 → 저장 response_body JSONB text와 상태 불변 → 과거 GET 결과 동일 → 권리 복원 → 원래 성공 replay까지 대사했습니다. 감사·원장·개정 건수도 재전송 전후 같습니다. 기존 withdrawn/read 회수·실제 등록 감사 SQL 실패 rollback·백업 위조 거부·measurement replace·reviewData·revenue 경계도 유지됩니다.

검증 명령 `pnpm test -- test/integration/http/enterprise/observation-cross-workflows.test.ts test/integration/db/enterprise/observation-economic-evaluation.test.ts`는 2파일21시험 PASS, exit0, 130.08초입니다. 시작 시각 Vitest 22:19:12 KST는 2026-10-07 13:19:12 UTC입니다. `pnpm typecheck`와 변경3파일 ESLint `--max-warnings 0`도 exit0입니다. 변경 시험 Prettier 적용 완료입니다.

E02 권리 reader·관측 UoW·등록 감사·numbered migration은 실제 제품 코드와 로컬 disk PGlite를 사용했습니다. 사용자·원천·금액은 합성 demo fixture입니다. 독립 worker의 수리 후 재검증, PostgreSQL 독립 세션 경쟁, 11화면 서버 여정, 실제 고객 연결은 이 보고서의 증거 범위 밖입니다. 전체180기준 완료로 승격하지 않습니다.
