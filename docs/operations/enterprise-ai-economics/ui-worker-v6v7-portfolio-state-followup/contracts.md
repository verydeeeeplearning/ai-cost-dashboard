현재 GET 계약은 공통 typed use-case를 직접 import한 wire 변환 타입으로 소비한다. DTO 복제나 새 endpoint는 없다.

- GET /api/organizations/{org}/enterprise/portfolios/{id}/authorizations?dataMode=demo|customer → PortfolioAuthorizationRecord|null.
- GET /api/organizations/{org}/enterprise/portfolios/{id}/budget-links?dataMode=demo|customer → authorization, links, summary. 한도/사용/지급/잔여 distinct Money 문자열; 지급을 사용에 다시 더하지 않는다.
- prior events는 superseded 이력으로 유지, 현재 heads만 action CAS에 사용. linked mappingRevision은 고정 FK이며 최신 head로 대체하지 않는다.
- 두 GET 성공과 같은 원래 approval fingerprint/revision 확인 후 financial state를 publish. 에러/권한회수 시 상세 및 stale 대상 state를 지운다.
- old evaluation.portfolioRevisionId가 현재 revision과 다르면 신규 승인 eligibility 차단. 과거 승인의 조회/원래 대상은 유지.

TC 실제 Next entry 세 흐름은 exported route.ts + production composition/UoW 호출이다. Chromium own TCP fixture는 API를 factory에 직접 dispatch하므로 실제Next HTTP/compiler wrapper 증거로 확대하지 않는다. parent c1b1925f의 새29 route-entry/public p99 10 결과는 이 보고의 재실행 결과가 아니다.
