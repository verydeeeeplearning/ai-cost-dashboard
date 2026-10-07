# 현재 투자 선택 GET과 재방문 계약

`GET /api/organizations/:organizationId/enterprise/portfolios/:portfolioId/current-decision?dataMode=demo`를 연결했다. factory key는 `createEnterpriseInvestmentRoutes().portfolioCurrentDecision`, composition은 기존 `enterpriseInvestmentRoute`다. dataMode는 필수이며 customer는 보호 계약/합성 격리 시험에만 사용한다. duplicate/미등록 query·잘못된 UUID는 400, 없는 조직/대상/다른 mode는 404다. `Cache-Control: private, no-store`를 반환한다.

응답은 저장한 `PortfolioDecisionRecord` 또는 선택 없는 조합의 null이다. id/portfolioRevisionId/evaluationRunId/fingerprint/supersedesRecordId와 원래 선택 이유·후속 조건을 유지한다. disposition은 selected/deferred/validation_requested이며 구형 optional 필드는 원본대로 반환한다. UI는 이 고정 evaluationRunId와 fingerprint로 기존 평가 GET 또는 reviews 보고 GET을 연결할 수 있다. 브라우저의 캐시된 금액·클라이언트 선택 ID를 현재 선택으로 사용하지 않는다.

읽기 Pick에 기존 strict repository의 getCurrentDecision만 추가하고 같은 tx binding을 제공했다. 현재 identity와 고정 평가의 portfolio revision/원천 그래프를 대사한다. 선택 없는 경우에도 현재 portfolio 입력의 자료 권한을 검사한다. 새 read snapshot에서 현재 자격·자료 교집합을 다시 확인한 뒤 응답한다. GET은 선택/승인/예약/감사/멱등 완료를 만들지 않는다. schema/SQL/새 인증/고객 활성화 변경은 없다.

실제 RED에서 handler 부재를 확인했다. 새 인수 4개와 기존 portfolio HTTP/DB 5개, 3파일9시험이 2026-10-07 21:08:12.973~21:08:31.093 UTC에 통과했다. fixture 타입/UoW 교정 뒤 신규4시험도 재확인했다. null·선택→보류→검증 요청의 현재 head·과거 문서 불변·GET 무쓰기·모드/조직/UUID/query·snapshot 이후 실제 membership 회수를 검증했다. 회수 뒤 stale actor가 남아 있어도 두 번째 snapshot에서 404이고 선택 본문을 반환하지 않는다. 최초 fixture의 잘못된 count table 및 snapshot 계측, TypeScript 추론/fixture 오류 로그도 native 경로/hash로 보존했다.

[quality.json](quality.json)은 정확한 UTC·exit·raw log SHA를 기록한다. 전체 타입, 소유6파일 ESLint0경고, 전체arch(1516modules/7625deps)가 통과했다. 실제 Next HTTP bootstrap/브라우저의 현재 선택·S09/P01은 후속 UI 연결이며 이 국소 시험을 전체 E05/180·실고객 판정으로 확대하지 않는다.
