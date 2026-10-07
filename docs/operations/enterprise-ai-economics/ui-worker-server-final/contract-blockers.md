# 통합 의존성

- portfolio selection 현재 read detail: common `EnterpriseInvestments.readEvaluation`/`portfolioEvaluationRead`는 evaluation만 반환한다. `PortfolioDecisionRecord` detail GET 또는 current fixed projection이 필요하다. UI는 POST 결과만 표시하고 금액/원문을 browser cache로 복원하지 않는다.
- E05-6 listing/cursor/fixed report/server P01: 다른 worker 소유이며 root 연결 후 같은 projection으로 통합 검증한다. 기존 demo A4 P01만 PASS다.
- query/auth/composition/container: integrator 소유. localhost synthetic-session은 실제 Clerk·고객 연결 증거가 아니다.
- operating actual executionReader null: 실제 실행·실현 성과는 미실행. planned 합성 사건의 저장을 실제 운영 배정으로 확대하지 않는다.
- 이전 TC process replay422 blocker: 이번 bb91 공통 기준의 전용9브라우저에서403 PASS로 해소. 과거 실패 보고서는 수정하지 않았다.
