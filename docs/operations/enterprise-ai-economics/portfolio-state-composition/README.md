# 현재 승인·예약 중앙 구성과 실제 Next 진입점

독립 leaf `e810a4ae`를 `ddbd48dd`로 통합하고 source/native53개의 원래 Git bytes를 확인했다. 중앙 구성의 `enterpriseInvestmentStateRoute`에 `portfolioCurrentAuthorization`, `portfolioBudgetLinksRead`를 등록했고 두 기존 wrapper의 GET을 그 함수에 연결했다. POST와 mutation은 보존했다.

실제 Next route.ts export → 실제 중앙 구성 → 정식 migration PGlite/UoW/strict reader의 새3 + leaf26 = 29PASS다. 승인 없음의 null, 원래 evaluation/fingerprint, USD 합성 한도1000만/사용400만/지급100만/잔여600만과 고정 mapping identity, 중복 query/타 조직/다른 mode/인증 부재, GET 전후 audit/승인/link/예산/현금/멱등 행 수 불변을 확인했다. 계보 권리 검사는 leaf의 실제 고정 evidence fixture를 유지했다.

합성 actor와 시험 DB resolver만 주입했다. factory/중앙 구성은 대체하지 않았다. Web Request/Response로 실제 export를 호출한 증거이며 live Next TCP/compiler API·Clerk·실제 고객 검증으로 확대하지 않는다. 전체type/scopedlintwarning0/format/architecture/기존engine artifacts도 PASS다. 동시 G04 작업의 중간 타입·린트 실패 로그를 보존하고 마지막 성공을 별도로 기록했다. [native manifest](artifact-manifest.json)를 따른다.

정확 GET 계약은 [worker 보고서](../portfolio-state-read/README.md)에 있다. `/baseline-mapping-revisions/:id`는 기존 고정 조회를 계속 사용한다. UI 최종 재방문·권리 회수·모바일/취소·뒤로가기 판정은 해당 worker가 이어 검증한다. 공식180은96PASS/0FAIL/84PARTIAL 유지, latest whole gate와55 전체는 미완료다.
