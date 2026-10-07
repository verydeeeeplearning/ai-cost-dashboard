# Windows UI 서버 연결 인계

UI 소유 TC Input7/Result3, 실적 import·dataset, Economic1 어댑터와 실제 Next 브라우저 화면을 전용 localhost3188 합성 서버에 연결했습니다. 실제 handler·current access·번호 migration·production UoW·격리 PGlite를 사용했습니다. 업무 자료와 actor는 합성 fixture입니다. 기존 11화면의 browser 저장과 고객 인증·운영 API 조립의 완료 여부를 구분합니다.

worktree는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-ui-server`, branch는 `codex/windows-enterprise-ui-server`, 기준선은 `a6d35e6c039c0c316928844defcf4602f690766d`입니다. 통합 9be412f의 명시 승인된 product2blob은 별도 커밋 `772b4b444ab93cbd723989c3672880afa5a8f882`로 보존했습니다. 기존 enterprise-ui HEAD `19a6349c12faf1862b18a9b997889fa5c014290f`와 다른 worktree/원본 Desktop은 수정하지 않았습니다. 공통 root/shell/nav/auth/query/container/UoW/schema/SQL/공식표를 구현 변경하지 않았습니다.

## 구현

- `/enterprise/synthetic-server`의 TC 고정 화면은 shared TcaEvaluationView를 그대로 읽고 현재 restricted projection에서 금액·원문·근거를 제거합니다. preview와 freeze, native 취소, 현재 권한 재조회, full/restricted POST CSV를 구분합니다. unknown/부분합을 0으로 표시하지 않습니다.
- 실적은 JSON 파일·코호트 입력→서버 preview→validate receipt→fresh GET→확정 순서입니다. 정정은 새 import와 같은 dataset ID/기대 개정/generation입니다. dataset GET에 없는 generation은 고정 revisionNo로 구성합니다. 새 dataset과 동일 기간/코호트 정정을 구분합니다. 파일 선택은 기존 import 검증을 무효화합니다.
- Economic1은 고정 원장·실적·편익 revision과 투자 가정으로 실행합니다. ROI basis `investment_assumption`과 편익 `assumed`/합성 표시를 유지합니다. 같은 명령 키 재전송/현재 process 회수403/복원 후 동일 결과를 검증했습니다.
- 동기 중복 요청 guard, AbortSignal, stable 명령 키, 오류 시 private 결과 제거와 입력 유지, 같은 요청 재시도를 연결했습니다. URL에는 고정 UUID만 보존하고 업무 결과를 localStorage에 복제하지 않습니다. 새로고침/뒤로가기는 현재 GET projection을 읽습니다.
- 공통 GET download를 변경하지 않고 own POST CSV 클라이언트로401 갱신·현재403·취소·파일 headers를 처리합니다. full 권한 부족 시 restricted로 자동 전환하지 않습니다. export는 idempotencyExempt이며 durable 파일 재전송으로 판정하지 않습니다.

## 검증과 경계

| 검사 | 결과 |
| --- | --- |
| UI·demo 저장·서버 adapter owning | 21파일/103시험 PASS(기존91+신규12) |
| 기존 11화면 Chromium | 18시험 PASS; 11×7해상도, 실제 Chrome200%, P01 A4 PDF |
| 서버 연결 Chromium | 9시험 중8PASS/1FAIL/0skipped |
| 서버 계약 실패 | TC process 회수 success replay가403 대신422 VALIDATION_BLOCKED |
| typecheck·scoped ESLint·Prettier·lint:arch | 최종 상태 verification-results.json |

서버 실브라우저 증거는 TC 미리보기 저장 없음/취소/반복 클릭1row/재방문/뒤로가기/모바일/CSV 지문·행 일치, 역할·read 회수 masked view, cached full CSV403/지문 불일치409, 실적 확정·CAS 정정·과거 개정 불변·read403 제거/복원, Economic1 replay 권리 검사, 503·감사 실패 rollback·같은 키/body 재시도, withdrawal 후 TC warning+과거 실적·경제성 GET/비회원404입니다. 실제 저장 개수·멱등 키/본문 hash/응답 hash/no-store는 [최종 서버 기록](evidence/final-server-stats.json)에 있습니다.

실패를403→422로 기대값 변경하거나 skip하지 않았습니다. 실제 [요청·응답](evidence/tc-process-contract.json), [trace](evidence/tc-process-contract-trace.zip), [원로그](evidence/browser-server.log)를 보존했습니다. backend의 수리 또는 계약 정정이 필요합니다. 나머지 시험은 독립 실행하여 실패가 증거를 가리지 않습니다.

[180기준표](criterion-results.csv)는 이전12pass를 보존하고168unrun을 유지합니다. 전체55작업·180기준/고객 인수 완료로 확대하지 않습니다. 원문 oracle 전체가 아닌 TC/실적/Economic1의 국소 증거는 관련 행과 [흐름별 상태](flow-results.csv)에 추가했습니다. [11화면 상태](screen-results.csv)와 [기존18시험 원결과](evidence/demo-browser-results.json)는 browser demo 저장을 명시합니다.

[계약 의존성](contract-blockers.md): operations/S03/TC artifact 새 공통 파일의 선택 반영, investments typed JSON projection, 기존11화면의 공통 server query/auth 조립, 서버 P01/PDF는 unrun입니다. 이 checkout의0033/UoW checkpoint 부재를 blocker로 보지 않으며 최종 leaf 파일만 없는 상태입니다. 공개 기술 자료는 기존 bundled 공개 자료를 그대로 읽고 합성 값으로 대체하지 않았습니다. 고객 운영/인사 배정/실승인/지급/실모델 호출/외부 발송/push/merge/배포는 보류 범위를 지켰습니다.

## 재검증

```powershell
# 프로세스 환경의 customer DB/Clerk 값을 비운 뒤 전용3188 harness만 실행
pnpm exec tsx --tsconfig test/support/enterprise-ui-server-tsconfig.json test/support/enterprise-ui-server.ts
pnpm exec playwright test --config test/support/enterprise-ui-server-playwright.config.ts
pnpm exec playwright test --config test/support/enterprise-ui-server-demo-playwright.config.ts
pnpm typecheck
pnpm lint:arch
```

원천 withdrawal은 불변이므로 서버 suite 마지막에 실행합니다. 재실행 시 자신의 harness만 종료하고 새 격리 DB로 시작합니다. 기존 DB/다른 서비스는 변경하지 않습니다. dependencies는 기존 pnpm lock을 사용하여 offline/frozen 설치했습니다. 전역 safe.directory/보안 설정/credentials는 변경하지 않았습니다.

[변경 파일](changed-files.txt)과 [Git 정규화 증거 hash](evidence-manifest.json)에 소유 산출물을 정리했습니다. 기존 보고서 [UI r2](../ui-worker-followup/README.md)를 보존하고 공식 진행표는 읽기만 했습니다.
