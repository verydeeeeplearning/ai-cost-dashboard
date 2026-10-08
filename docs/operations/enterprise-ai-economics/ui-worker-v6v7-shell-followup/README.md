# UI shell·기준 전환·독립 예산 후속 증거

구현 커밋 `26a63eb025c5e75543ffc14d2ab32167582f1bbf` · 전용 worktree `enterprise-ui-v6v7` · 원래 기준 `999283eca01c348a1128c31aa399008a3f7a1b0b` · 직전 보고 `c7761a265096ac21c8e453069ea46e9638dfd718`. 공통 제품 API·DB·auth·SQL·root는 수정하지 않았다. parent가 소유권을 준 shell 두 파일과 기존 소유 leaf/client/DTO/fixture만 변경했다.

## 실행 결과

- 원래 26개 browser 기대치 모두 **PASS**. 기존 mobile menu와 grouped J01/J03/J04/J05/J06 조작 포트 실패 2건을 해소했다.
- 새 4개는 **3 PASS / 1 FAIL**. 전체 **29 PASS / 1 FAIL**. 유일한 FAIL은 TC full CSV의 `recognitionBasis` 열 누락이다. 새 기대치를 삭제하거나 완화하지 않았다.
- 실제 11화면×320/390/768/1440/1920의 55 viewport 계측 PASS. 실제 Chrome native200%/DPR2/viewport절반/CSSzoom불변11화면 PASS.
- 소유 23파일105회귀, typecheck, lint:arch(1587 modules/8104 dependencies), 해당 ESLint(max warnings0), 해당 Prettier PASS. 전체 lint/format은 이번 미실행이며 이전 global format FAIL을 그대로 보존한다.
- 원래 수용 문구를 유지한 표는 **14 PASS / 12 FAIL / 6 UNRUN**. UX02만 이번 실제 증거로 승격했다. J01~J10은 **6 PASS / 3 FAIL / 1 UNRUN** 유지. 조작 포트 browser GREEN을 전체 여정/180기준 완료로 확대하지 않는다.

## 제품 변경과 실제 증거

1. Mobile Escape/current-link/close는 opener로 focus를 복원한다. <=1023가<=700 closed-menu display를 덮던 CSS cascade를 수정했다. 320/390에서 닫힌 navigation hidden·키보드·다른 경로·뒤로가기를 확인했다.
2. Shell 표시 포트는 기존 typed DTO의 Pick으로 조직/업무/기간/통화/기준 대안을 표시한다. 소유8화면 consumer는 연결했고 comparison5너비/context query 링크/reload를 확인했다. known TC ledger/run GET 참조를 링크에 보존한다. Query 표시값을 권한이나 금액의 원본으로 사용하지 않는다. common root 초기 문맥·11화면 보조 nav·current area는 제안 패치만 준비했다.
3. TC header 기준 전환은 confirmation cancel 시 DB 쓰기 없이 원래 기준을 유지한다. confirm은 실제 CAS ledger/new boundary를 저장한다. 새 preview/freeze fingerprint와 과거 고정 GET 불변·재방문을 확인했다. 없는 cashDate는 `CASH_DATE_UNCONFIRMED`이며 0원으로 채우지 않는다. 새 기준 TC 고정 전에는 이전 CSV를 차단한다. 실제 CSV fingerprint/행은 같은 고정 결과를 따르지만 기준 열 자체가 없으므로 최종 strict 검사는 FAIL이다.
4. 독립 프로젝트 예산은 기존 production BudgetBaseline F1/F2 계약을 소비한다. 취소 무쓰기·2클릭1baseline·현재 head CAS409·현재 read/revisit PASS. 원래 project calculation run 승인으로, Enterprise full_tca 투자 승인/예약/연결/실제 지급과 별도다. 과거 "BudgetBaseline API 없음" 설명을 정정했다.

## 통합 담당이 적용할 공통 연결

[정확 계약](contracts.md), [root consumer 제안](common-root-consumer.patch), [TC CSV 기준 열 제안](common-tca-csv-basis.patch). 두 패치의 `git apply --check`는 own checkpoint에서 PASS이며 **미적용**이다. source SHA256도 별도 보존했다. 적용 뒤 공통 소유 시험과 browser를 재검증해야 한다.

기존 current 투자 승인/예산 link read·고정 mapping, unknown ledger lookup, billed usage/cost, commercial report/CSV, actual redeployment reader, thin Next API composition 검증은 남았다. 전체 상세는 [남은 연결](remaining-dependencies.json)을 따른다. 실제 고객 연결·새 auth/credentials·운영 DB·모델 호출·외부 발송·push/merge/deploy는 범위 밖이다.

## 증거와 보존

- [browser 전체 결과](browser-results-summary.json), [원본 JSON](evidence/full-r1/browser-results.json), [최종 quality](verification-results.json), [변경 15파일](changed-files.txt), [소스 hash](source-manifest.json).
- [mobile 추가 proof](evidence/full-r1/shell-context/mobile.json), [context5너비](evidence/full-r1/shell-context/context.json), [TC old/new boundary/result/CSV](evidence/full-r1/shell-context/basis.json), [실제 현금 CSV](evidence/full-r1/shell-context/cash-result.csv), [독립 예산 proof](evidence/full-r1/project-budget/proof.json).
- [수용 기준 CSV](criterion-results.csv), [여정 CSV](journey-results.csv). acceptance/oracle 문구는 변경하지 않았다. 이전 보고의 PASS도 보존했다.
- 신규 raw 증거 **466개 / 83.59 MiB**를 source output과 SHA256으로 비교했다. 실패 screenshot/error/trace와 environmental launch 실패도 보존했다. native persistent profile/cache만 제외한다.
- 첫 targeted 실행은 fixture 준비 전 ECONNREFUSED와 일시적인 디스크 부족에 의한 Chrome launch 실패다. 제품 RED로 해석하지 않는다. 확인 시 여유 공간14GiB 이상으로 복구돼 다른 세션/DB/캐시를 삭제하지 않았다.
- [이전 보고 보존](prior-report-preservation.json): Git blob exact bytes로1487개 파일 모두 동일. 원래 browser oracle 파일도 동일하다.
- [정상 종료 journal](evidence/server/server-journal.json):446actual factory requests; 자신의3192 fixture 정상 종료 및 listener0. UUID 격리 DB는 보존했다. Next가 자동 추가한 tsconfig include는 기존 blob으로 복원했다.

이 증거는 synthetic actor/data를 실제 Chromium/Next page와 localhost TCP production handler/UoW/migrated PGlite로 확인한 것이다. Next thin API wrapper, 실인증/고객 운영 인수, durable TC export 재전송을 증명하지 않는다.
