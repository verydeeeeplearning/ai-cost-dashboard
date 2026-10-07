# UI 최종 서버 연결 인계

11개 서버 화면에 공통 typed 저장·조회 계약을 연결했다. 전용 localhost3188의 실제 HTTP handler·현재 권리·production UoW·번호 migration·격리 disk PGlite를 사용하며 업무 자료와 actor는 합성이다. 원본 Desktop과 다른 worktree, 공통 제품 파일·공식 진행표는 수정하지 않았다.

worktree는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-ui-server-final`, branch는 `codex/windows-enterprise-ui-server-final`이다. 시작 기준 `a355e3f`의 소유 변경을 로컬 checkpoint로 보존한 뒤 부모가 전달한 공통 `bb91b460af4b9fe96468335ce1f6e9ffc20e3d01` 위로 옮겼다. 공통 source blob의 UI 독자 수정은 없다. 최종 로컬 SHA는 인계 응답과 Git HEAD를 따른다.

## 구현과 증거

- `/enterprise/synthetic-server/screens/<screenId>`에 업무 요약·대안·정의/요구·TC·운영·자원·계약·조합·검토·실적·상품의 11개 화면을 연결했다. [화면별 실제 흐름과 제한](screen-results.csv), [흐름 pass/unrun](flow-results.csv)을 따른다. 이는 localhost 합성 검증 공간이며 운영 root/auth/query 조립의 완료 판정과 구분한다.
- S03은 정의와 요구 조건을 고정하고 CAS로 업무를 활성화한다. 취소는 저장하지 않는다. 정의 정정은 이전 서비스 head·실적·평가를 변경하지 않는다. 작업량 등록·명시 분할·binding 정정은 실제 프로젝트/시나리오 inputHash, 고정 applicability, 현재 CAS를 사용한다.
- S04는 `TcaLedgerEdit/View`를 import하는 원장 adapter로 수동 API 가정을 저장·정정·재조회한다. 새 서버 boundary/ledger ID·hash를 Input7에 전달해 Result3 preview→freeze→GET→CSV에 연결했다. 500만 원 가정을 600만 원으로 정정한 뒤 이전 고정 TC 지문·CSV를 보존했다. 현재 engineArtifactHash와 historical 기록 없음 표시를 구분한다. 자동 청구·원천 엔진 투영·조직 FX의 공통 미완성 범위를 완료로 확대하지 않는다.
- S05의 공수 0.7→0.6→0.7, 수요 한도 18,000→19,000, planned 재투입 사건, 민감도와 저장값 복원을 확인했다. API 단가는 기존 공개 고정 `2026-06-workbook`의1/5 USD를 사용하며 발행 기준·출처·unverified를 표시한다. 인건비0.4 USD/분·추가10 USD는 합성 가정이다. 실제 executionReader는 null이며 실제 실행으로 승격하지 않는다.
- S06/S07/S08은 typed resource/contract/portfolio DTO를 JSON wire 타입으로 투영하며 별도 DTO를 복제하지 않는다. 자원 미확인 가용량·비용을 0으로 확정하지 않는다. 계약은 hypothesis/해지 unknown/지급0건이며 실제 DB에 적재한 공개 고정 릴리스를 참조한다. 이 공개 참조는 조직 계약 원문·현재 source 권리·체결 증거가 아니다. 조합 preview/freeze/선택/고정 GET/CSV와 승인·예산 연결을 구분한다.
- S10 standalone 서버 화면의 실제 실적 preview→validate receipt→confirm과 같은 dataset CAS 정정·과거 값 보존, Economic1 현재 process replay를 다시 검증했다. S11은 segment/plan 저장, 가격1100 정정·재방문 복원, 완전 원가 가정의 조건부 예상매출18,700,000 KRW/범위차익-1,300,000을 확인했다. 예상매출과 실제 실현 성과를 구분한다.
- 브라우저에는 참조 ID/hash만 보존한다. 금액·원문·권한은 현재 GET에서 다시 받는다. 오류는 private 결과를 제거하고 입력을 유지하며, 재조회 전 신규 identity 중복 저장을 막는다. AbortSignal·동기 반복클릭 guard·명령별 stable key를 유지한다. full CSV 권한 부족 시 restricted로 자동 전환하지 않는다. TC와 조합 export는 idempotencyExempt이며 durable 재전송 파일 증거가 아니다.
- 실제 320px 화면의 메뉴 가독성을 보정했고 운영 공수의 모바일 저장·재방문, 11화면 넘침·뒤로가기, 기존 200%·키보드·focus·P01 A4 demo PDF를 확인했다. 공통 shell/nav 파일은 기준 버전 그대로다.

## 검증 판정

소유 24파일114시험, 새 서버6브라우저, standalone 실제 서버9브라우저, 기존 demo18브라우저가 PASS했다. 추가 모바일 저장1시험은 같은 정의의 보강 재실행이며 unique33개에 더하지 않는다. typecheck·소유 ESLint warning0·Prettier·architecture1494modules7496dependencies violation0이 PASS했다. 명령·원결과·실행 경계는 [검증 기록](verification-results.json), [증거 hash](evidence-manifest.json)에 있다.

[이전 UI 서버 보고](../ui-worker-server/README.md)의 TC process 회수 replay422 실패는 보존한다. 이번 공통 수리 기준에서는403을 확인했다([원응답](evidence/server/tc-process-contract.json)); 기대값을 바꾸거나 skip하지 않았다. 상품의 recordKind 경로 검사와 계약 근거 dataType의 초기422도 실제 원인을 수정했다. 최종 시험은 모두 PASS이며 전체 coverage/build·운영 인증·고객 인수 완료를 주장하지 않는다.

[180기준표](criterion-results.csv)는 이전12pass·168unrun을 그대로 보존하고 국소 실제 합성 HTTP/DB 증거만 추가한다. 화면별 pass는 표에 명시한 흐름의 판정이며 전체55작업/180기준·고객 검증 판정이 아니다. 기존 demo P01 인쇄는 [PDF](evidence/demo/P01-frozen-review.pdf)이며 서버 P01 고정 보고는 별도 미실행이다.

## 남은 통합 의존성

1. 조합 `portfolioEvaluationRead`는 고정 evaluation만 반환한다. 현재 read를 다시 확인하는 `PortfolioDecisionRecord` detail GET/projection이 필요하다. 기존 선택 POST 응답은 표시하고 ID만 보존하므로 재방문 선택 상세를 브라우저 캐시로 복원하지 않는다. 필요한 필드는 common record의 id/portfolioRevisionId/evaluationRunId/fingerprint/disposition/selectedChoiceIds/reason/followUpConditions다. 현 계약의 선택 상세 재방문은 unrun이다.
2. E05-6 enterprise listing/cursor/고정 report는 다른 worker 소유다. 이번 요약은 현재 read 업무 첫20개와 기존 고정 leaf GET만 소비한다. 서버 P01/보고서·CSV 전체 동일 projection 대사는 이 계약 후 통합한다.
3. 실제 제품 query/auth/composition/container 등록은 integrator 소유다. 새 UI leaf·client adapter를 기존 production 화면에 조립하는 최종 연결과 실인증은 이 localhost 증거에 포함하지 않는다. 고객 연결·실제 모델 호출·실승인/지급·운영 DB/credentials·발송·push/merge/배포는 보류했다.

## 재현

```powershell
pnpm exec tsx --conditions=react-server test/support/enterprise-ui-server.ts
pnpm exec playwright test --config test/support/enterprise-ui-final-playwright.config.ts
pnpm exec playwright test --config test/support/enterprise-ui-server-demo-playwright.config.ts
pnpm exec playwright test --config test/support/enterprise-ui-server-playwright.config.ts
pnpm typecheck
pnpm lint:arch
```

각 harness 시작은 자신의 `.data/ui-server-final/UUID`에 새 DB를 만든다. withdrawal은 불변이므로 standalone 서버9시험을 마지막에 실행하고 재실행은 자신의 서버·새 격리DB만 사용한다. lockfile/전역 설정·보안 설정 변경은 없다. [변경 파일](changed-files.txt)과 새 소유 보고서만 최종 커밋에 포함한다.
