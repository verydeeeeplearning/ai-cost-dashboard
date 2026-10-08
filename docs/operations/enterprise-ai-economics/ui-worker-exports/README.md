# S09/P01 서버 저장 출력 UI 인계

S09의 고정 실행을 P01과 저장 PDF/CSV로 연결했습니다. 공통 receipt와 문서 DTO를 import하며 PDF를 문자열로 바꾸지 않습니다. 서버가 저장한 원본 bytes의 SHA-256·fixed fingerprint·projection hash·output policy를 대사한 뒤 내려받습니다. 전체/제한 출력은 명시 선택이고403을 제한 파일로 자동 변경하지 않습니다.

## 기준과 소유권

- worktree: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-ui-exports`
- branch: `codex/windows-enterprise-ui-exports`
- baseline: `67d350fb6e62fa9898d7fa9010862173c1f0ddc3`
- 변경은 UI/adapter7파일과 소유 시험/fixture7파일, 이 보고 폴더입니다. [변경 파일](changed-files.txt)을 사용합니다. 공통 API/DB/SQL/schema/root/shell와 다른 worktree는 변경하지 않았습니다.
- 실제 데이터는 합성입니다. HTTP handler·production UoW·migration·현재 DB 권리 검사·PGlite·Chromium과 파일 저장/다운로드는 실제 실행했습니다. 실제 고객·실인증·운영 인수와 구분합니다.

## 실제 결과

- 새 브라우저5건 모두PASS, 기존11화면320px·뒤로가기 회귀1건PASS입니다. [native 새 결과](evidence/browser-results.json), [native 회귀 결과](evidence/legacy-mobile-results.json)를 보존했습니다.
- adapter 관련3파일26시험PASS이며 typecheck·해당lint0warning·format·lint:arch(1531modules/7718dependencies)·로컬 `pnpm build`가 PASS입니다. [검증 결과](verification-results.json)와 [품질 로그](evidence/quality/)를 사용합니다.
- PF-Q4 A+C+S의 현금10000000KRW와7800분=130시간이 화면·실제 A4 PDF·CSV에 일치합니다. 직접비 참고·품질 미확인·승인 별도를 유지합니다. [실제 PDF](evidence/outputs/pf-q4-full.pdf), [추출/대사](evidence/outputs/pdf-content-check.json), [첫 페이지](evidence/outputs/pdf-page-1.png)를 보존했습니다.
- PDF는 6페이지/90302bytes이며 SHA-256은 `419f5d742f1bd752a266133a699cae80831b07c83e3353318c5333e8d5b6eca8`입니다. renderer 중지 후 재방문 다운로드와 동일 DB 재개방 다운로드가 같은 bytes입니다. 재개방은 network 서버와 별도의 in-process 공통 HTTP handler/production repository 검증입니다. writer=false·rendererCalls=0, receipt/artifact/audit/completed-key 수는7/7/27/12로 조회 전후 같습니다. [재개방 증거](evidence/outputs/reopened-original.json)를 사용합니다.
- 현재 internal_report 권리 회수에서 receipt GET·download·성공 replay403, private 화면 제거와 입력 보존을 확인했습니다. 제한 CSV는 권리를 회복해도 같은 제한 bytes/hash입니다.503·감사500 rollback·같은 명령 재시도, 저장 취소·반복 클릭·Escape·320/390도 실제 확인했습니다.
- S09 decision 고정 run/fingerprint가 P01 CSV와 일치합니다. receipt의 scope/period/filter/selection을 검토 URL로 복원합니다. stale fingerprint GET/create는409이고 receipt/artifact 수가 늘지 않습니다. [국소14흐름](flow-results.csv), [화면 회귀 범위](screen-results.csv)를 사용합니다.

## 판정 범위와 복구 기록

[180기준](criterion-results.csv)은 이전 UI 보고의12PASS/168UNRUN을 그대로 보존하고 국소 증거만 추가했습니다. 이번6개 browser 실행을 전체55작업·180기준·고객 인수로 확대하지 않습니다. [남은 통합 경계](contract-blockers.md)에 문서군·실인증·공유·운영·성능·사용자 인쇄의 미실행을 기록했습니다.

이전4PASS/1FAIL은 테스트의 경로 전환 대기와 cached receipt/stale URL fixture 문제를 수정하기 전 기록입니다. 최초 missing adapter RED와 해당 lint/arch 실패도 [RED](evidence/red/)에 보존했습니다. Windows 재시작 뒤13개 미커밋 파일과 이전 결과를 보존하고,3188 listener가 없는 것을 확인한 뒤 이 checkout의 서버1개만 실행했습니다. 최종5건은 모두통과입니다. [복구 preflight](recovery-preflight.json), [종료 확인](evidence/server-exit.json)을 사용합니다. `pnpm build`는 서버 종료 후 실행했습니다.

native browser start는 `2026-10-08T00:06:09.133Z`이며 확인 tool clock은2026-10-08 00:18:13UTC입니다. fixture clock은2026-11-01T00:00:00Z이고 PF-Q4기간은2026-10-01~2027-01-01UTC, decision의 기간은 해당 고정 문서에서 가져옵니다. 실행 시각과 합성 효력 시각을 섞지 않습니다.

## 재현

```powershell
pnpm exec tsx --tsconfig test/support/enterprise-ui-server-tsconfig.json test/support/enterprise-ui-export-server.ts
pnpm exec playwright test --config test/support/enterprise-ui-export-playwright.config.ts
pnpm exec playwright test --config test/support/enterprise-ui-final-playwright.config.ts --grep '11개 실제 서버 화면'
# 자신의 harness 종료와3188 listener 부재 확인 후, 최신01-pdf.json이 가리키는 같은 전용 DB를 다시 읽습니다.
pnpm exec tsx --tsconfig test/support/enterprise-ui-server-tsconfig.json test/support/enterprise-ui-export-reopen.ts
```

서버를 중복 실행하거나 다른 프로세스를 종료하지 않습니다. DB는 `.data/ui-exports` 아래만 사용합니다. 원본 실행 자료는 `output/enterprise-ui-exports`와 복구 전 backup에 남겼습니다. 이 보고의 `.gitattributes`는 보고 폴더만 `-text`로 지정해 CSV/JSON/PDF 원본 bytes와 manifest hash를 보존합니다. [manifest](evidence-manifest.json)는 자기 파일을 제외한 보고 산출물을 SHA-256으로 기록합니다.
