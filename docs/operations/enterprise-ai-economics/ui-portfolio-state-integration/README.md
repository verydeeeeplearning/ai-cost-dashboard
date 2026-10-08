# 현재 승인·예산 UI 후속의 통합 대사

Worker source `5e697df2` → evidence `dc4c663d`를 통합 `5f6d0a13` → `4f5aed4c`에 반영했다. 공통 receiver `24d37646`, `abcad5a5`는 중복 반영하지 않았다. 원래 859개 Git blob과 835개 native artifact(116,952,988 bytes) SHA-256을 모두 검증했다. [원본 보고](../ui-worker-v6v7-portfolio-state-followup/README.md)와 원래 판정 문구를 보존한다.

현재 통합에서 새 client 3 + 실제 Next GET entry 3 = 2개 파일 6시험, 전체 typecheck, owning 5개 TS/TSX ESLint warning0, 지정 Prettier 모두 exit0이다. 독립 GET의 Promise.all, AbortSignal, 현재 승인·개정 비교, mutation 후 재조회, 오래된 승인 target 표시를 검토했다. 원래 browser 31 PASS는 worker baseline ddbd48dd의 증거이며 통합 HEAD의 browser 재실행 또는 실제 Clerk 증거로 확대하지 않는다.

대표 J01·J06·J08의 정확 서버 계약과 남은 공백은 [별도 계약](../ui-j01-j06-j08-server-contract.md)에 기록했다. 원래 compound 기준 14PASS/12FAIL/6UNRUN 및 J 6PASS/3FAIL/1UNRUN은 재분류하지 않았다. 공식180은 96PASS/0FAIL/84PARTIAL이고 최신 전체 gate는 UNRUN이다. J07 production 청구 mapping/admission, J08 복제 저장 API, 최신 전체 browser/품질 판정은 남아 있다.

`native/`는 시험 도구 원본 bytes이고 [artifact manifest](artifact-manifest.json)으로 대사한다.
