# UI J06 연결과 prepare·실제 Next HTTP 증거

구현 `b0459377b0b0a1643d685c4ab0749028d0de341c`를 전용 `codex/windows-enterprise-ui-v6v7` branch에서 로컬 커밋했습니다. 공통 code checkpoint는 `ddbd48ddd41d9ed704928b517e9b42772d67308a`입니다. 공통 root/shell/nav/인증/query/composition/API등록/SQL/공식 진행표는 수정하지 않았습니다. 부모는 이 구현 커밋과 후속 보고 커밋만 수신합니다. 이전 receiving 두 커밋은 공통 blob 수신용이므로 cherry-pick하지 않습니다.

J06은 native project BudgetBaseline과 투자 한도의 독립 승인, 사용자가 선택한 원래 period 및 canonical evidence를 고정하는 매핑 작성, 예약·연결과 현재 read까지 이어집니다. 승인 변경·지급을 자동 생성하지 않습니다. J08은 서버 복제가 아닌 브라우저 준비서만 구현했습니다. 새 UUID/감사 전용 derivedFrom/빈 내부값·관측·공개 참조/미입수 질문·역할을 유지하고 일부 mock 입력은 별도 초안으로 기록합니다. 확인된 공개 가격을 가상 가격으로 대체하지 않았습니다.

owning 27파일 115시험 PASS, 실제 Chromium UI 회귀3 PASS, 실제 compiled Next HTTP3 PASS입니다. Next는 test-only resolver/actor/config 주입과 격리 migrated PGlite를 사용합니다. 실제 고객/Clerk/운영 DB 검증이 아닙니다. full J06 UI API는 owning TCP production factory이며 actual Next wrapper 전체 mutation 여정으로 확대하지 않습니다. TC/portfolio/ledger wrapper HTTP 증거는 별도입니다.

소유 source typecheck·해당 lint/format·lint:arch는 PASS입니다. **실제 Next 생성 타입을 포함한 typecheck는 공통 `params?` 계약 오류9개로 FAIL**입니다. build는 UNRUN입니다. [계약 인계](contract-proposals.md)와 [검증 결과](verification-results.json)에 정확한 범위를 기록했습니다.

원래32 수용 문구와10 여정 oracle를 정확히 보존했습니다. 복합32 기준은14 PASS/12 FAIL/6 UNRUN을 유지했습니다. J06 원문 합성 oracle만 새 native linked 증거와 이전 stale 승인 증거로 PASS로 갱신했고 여정은7 PASS/2 FAIL/1 UNRUN입니다. J01 공개 API2후보, J07 billing scope 비교, J08 서버 clone/자료 혼합은 미완료입니다. 전체55작업·180기준 완료나 고객 인수로 확대하지 않습니다.

기존 보고2875파일은 Git blob과 byte가 동일합니다. 새 raw 증거157파일/7819139byte도 원본 그대로 복사하고 SHA-256을 기록했습니다. RED·실패한 config/Origin/fixture/typed 반환/actor 번들 시험과 공통 타입 실패를 삭제하지 않았습니다. 초기115 owning 결과는 제품 코드 변경 후 유지되며 최종 후속은 테스트 헬퍼·시험 오류 정정만 했습니다. 과거31 representative browser/55widths/11 native200% 전체 검증은 이번에 재실행하지 않았고 기존 증거를 보존했습니다.

전용3192 서버는 정상 종료했으며 DB·기존 output/cache는 보존합니다. source commit19개 파일 및 raw 실행 경로는 [contract-sources](contract-sources.json), [native manifest](native-evidence-manifest.json)에 있습니다. 운영 DB·실인증·새 credential·외부발송·실제 모델호출·push·merge·배포는 수행하지 않았습니다.
