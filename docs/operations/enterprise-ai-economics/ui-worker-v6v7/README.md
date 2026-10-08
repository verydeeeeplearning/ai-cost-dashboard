# V6/V7 독립 UI 검증 인계

원래 32개 기준의 판정은 **4 PASS / 20 FAIL / 8 UNRUN**입니다. 원래 J01~J10는 **2 PASS / 7 FAIL / 1 UNRUN**입니다. 실제 저장·정정·권리 경계의 성공 증거와 현재 조작 포트의 실패를 함께 보존했습니다. 11개 화면·55 viewport 계측을 여정 완료로 환산하지 않았으며 공식 180 기준표와 진행 원장은 변경하지 않았습니다.

## 기준과 소유권

- worktree: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-ui-v6v7`
- branch: `codex/windows-enterprise-ui-v6v7`
- baseline: `999283eca01c348a1128c31aa399008a3f7a1b0b` (확정 4100210의 출력 CSS 교정 후속)
- 변경: 새 owning e2e 3개·fixture/server/config 3개와 이 보고서 폴더. 제품 `src/`, 공통 shell/query/API/DB/SQL/schema와 다른 worktree는 수정하지 않았습니다.
- 데이터는 합성입니다. Chromium·HTTP production handler·UoW·numbered migration·PGlite·현재 DB 권리는 실제 실행했습니다. currentActor는 로컬 합성 세션이며 실제 고객/Clerk/운영 인수는 미실행입니다. 공개 단가는 기존 고정 release를 그대로 읽고 기준일/verification을 보존했습니다.

## 결과와 증거

[원래 oracle](original-oracles.json)의 문구/소유 작업은 변경하지 않았습니다. [32개 판정 CSV](criterion-results.csv), [JSON](criterion-results.json), [J01~J10](journey-results.csv), [실제 run/API trace](journey-traces.json), [원래 S01~S11 route](screen-results.csv)를 사용합니다. 각 FAIL의 missing port는 UI 조작의 실패이며 API 엔진 산술이 실패했다고 확대하지 않습니다. [증거 manifest](evidence-manifest.json)에 원시 381파일·68,498,964 bytes의 SHA-256을 보존했고, [기준 파일 manifest](source-manifest.json)에 baseline Git bytes와 checkout bytes를 구분했습니다. [변경 파일](changed-files.txt)은 소유 범위만 나열합니다.

- 320/390/768/1440/1920 ×11 화면의 55 body/document 넘침 검사는 PASS입니다. [matrix](evidence/browser/layout-matrix.json)에 실제 width가 있습니다.
- CSS zoom2·회색조·95자 한국어 이름의 실제 저장·고정 KRW 비용 행은 PASS입니다. [확대](evidence/browser/zoom-matrix.json), [한국어](evidence/browser/long-korean.png), [고정 금액](evidence/browser/zoom-fixed-money.png)을 보존했습니다. CSS 확대에서 header가 글자 단위로 줄바꿈되는 모습도 남깁니다. Headless Ctrl+Equal은 확대되지 않아 native toolbar 200%는 **UNRUN**입니다. CSS 결과만으로 U04 전체를 PASS로 바꾸지 않았습니다.
- TC 취소/Enter·Escape/focus return/반복 클릭1회 저장/deep link/reload/back의 고정 fingerprint와 DB count 보존을 확인했습니다. invalid -1은422를 반환하지만 필드 오류/마지막 유효값 복원·reset/undo·비용 상태별 행동이 부족합니다.
- q70/q60은5200분=260/3시간/−4800분=−80시간이며 모델·가격·재처리 가정과 q70 과거 개정은 불변입니다. [J02](evidence/browser/J02-q60.json)에 현재/과거 actual read가 있습니다. 금전 손익분기·실제 급여 절감은 만들지 않습니다.
- 결과 실적의 preview→validate→confirm/취소/반복 클릭/정정 generation2와 새 Economic1 실행·과거 dataset/economic 불변을 확인했습니다. [정정](evidence/browser/J07-corrected.json)은 outcome-only이며 API 청구·공수 종류의 UI entry가 없어 J07 전체는 FAIL입니다.
- 상품의 adverse/favorable/unknown은 같은 고정 개정 엔진에서 −1300000/16700000/COST_INCOMPLETE로 반환됐습니다. [actual API](evidence/browser/commercial-scenario-api-checks.json)는 observedRevenue=null/support unknown/incremental null을 보존합니다. 상품 동일 run의 report/CSV는 UNRUN입니다.
- current read 회수는 금액·원문 제거, withdrawn 과거 read는 같은 fingerprint+warning, 타 조직은404, 합성503/실제CAS409는 초안 보존/현재 조회 복구가 됩니다. 외부 collector/실인증 검증으로 확대하지 않습니다.
- 기존 S09/P01 export/share는 [재사용 출처](reuse.json)의 actual 고정 bytes/CSV/PDF/현재권리/fingerprint409/공유취소 증거만 재사용했습니다. 이번 DB의 receipt/artifact/share count는0이며 새 출력 저장을 했다고 주장하지 않습니다.

## native 실행과 품질

최종13 owning browser는3 PASS/10 FAIL이었습니다. U04의 이름을 메타 영역에서 찾은 locator와 계획의 새 입력 칸을 저장 기록으로 오해한 기대값만 고쳐 해당2시험을 고유 output에서 순차 재실행해 PASS했습니다. 최신 시험별 결과는 **5 PASS/8 FAIL**이며 제품 RED8을 보존합니다. [native summary](browser-results-summary.json), [13시험 원본](evidence/native/browser-results.json), [확대 재검증](evidence/native/final-u04-results.json), [계획/시나리오 재검증](evidence/native/final-plan-scenarios-results.json)을 사용합니다.

초기 identifier에 한국어를 넣은422, 100자 name 한계를 넘긴 입력, 같은 Playwright output을 동시에 사용한 trace 충돌, Windows cmd의 grep pipe 실패는 owning 진단 오류로 기록했습니다. 해당 trace는 제품 판정에 사용하지 않았습니다. 첫 기록은 [진단 로그](evidence/diagnostics/)와 worktree의 `output/enterprise-ui-v6v7`에 보존하며, final 단일 worker·새 UUID DB 기록과 구분합니다.

전체 typecheck/전체 lint(0error·기존58warning+own diagnostic probe1warning)/architecture1544modules·7777dependencies는 PASS입니다. 마지막 코드 typecheck와 owning lint0warning/format도 PASS입니다. 전체 `pnpm format:check`는 RED입니다. 기존 baseline full-regression JSON4개와 새 원시 output/보고 JSON의 형식 경고400개를 원본 로그에 유지했습니다. 원시 증거를 재작성하거나 공통 ignore 설정을 바꾸지 않았습니다. [품질 원본](evidence/quality/), [검증 결과](verification-results.json)를 사용합니다. test-only 변화이므로 별도 제품 build/coverage를 추가 완료로 기록하지 않았습니다.

자기3192 서버는 승인된 fixture shutdown POST200으로 정상 종료했습니다. 최종 `.data/ui-v6v7`의 UUID DB와 첫 진단 DB/output은 보존했습니다. 다른 프로세스/DB/원본·Desktop은 건드리지 않았습니다. [종료 직전](evidence/server-before-close.json), [실제 journal](evidence/server-journal.json)을 사용합니다.

## 남은 연결

[구체 재현과 typed 필드](failures-and-dependencies.md)를 부모/통합 담당의 다음 구현 입력으로 전달합니다. **UX09 자동 원장 bridge는 진행 중인 선행 작업이며 구현하지 않았습니다.** 고객 연결/새 인증/외부 발송/실제 모델 호출/운영 DB/main push·merge·배포는 하지 않았습니다. 이 커밋은 검증 인계이며 제품 전체 수용 완료가 아닙니다.
