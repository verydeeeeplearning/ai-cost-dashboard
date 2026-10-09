# J07·J08 native UI 후속 인수인계

J07과 J08 추가 복합 여정 3개는 실제 Chromium에서 PASS입니다. 제품 빌드는 컴파일 성공 후 **통합 소유 portfolio GET 타입으로 FAIL**했습니다. 소유 UI 코드는 완료했고, 공통 수리 적용·제품 빌드 재실행은 통합 담당의 후속 작업입니다.

- 소스 커밋: `94d483a1fe9833fb286193663f42bc90d6174213` · 23개 파일.
- 브랜치: `codex/windows-enterprise-ui-v6v7` · 전용 checkout `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-ui-v6v7`.
- 통합 수신 전용 커밋 `cac5897940eae6aedb9ffbf15e2bb4d65893af23`은 다시 pick하지 않습니다. native 청구 계약은 `543d446f2d0cd85e86ab15a712d7936900b4ab3a`입니다.

J07은 같은 청구 업무에 합성 공수·품질 자료와 가치 초안을 실제 저장하고, native 기간 비용 원장 25→30 USD, 품질 80→70 정정, 새 TC/Input7/Result3·Economic1·CSV를 연결했습니다. 취소·반복 클릭1회·재방문no-write·멱등 replay·현재 source process422/과거read200·현재 membership404/자식 결과 clear·복구·390px/뒤로가기를 확인했습니다. 이전 원장·TC·Economic은 deepEqual, 이전 보고 CSV는 실제 다운로드 버퍼 byteEqual입니다. TC engineArtifactHash는 고정 실행에 포함됐습니다. 전체 비용·편익·ROI는 unknown, 비교 wholeTca:false/saving:null, 현금 일자는 null을 유지합니다.

J08은 실제 번들의 공개 고정 pointer `gpu-prices-2026-10/aws-h100-on-demand`를 보존했습니다. 일부 기간 비용10→20 USD·새 Economic·customer CSV/P01·정정 후 과거 manifest·모바일, native 견적과 가정 매출7 USD/환불2 USD를 확인했습니다. 견적은 미체결/지급없음/필수값 미입수 unknown, 매출은 지원 공수 미입수 partial이며 syntheticDependency/not_approved를 유지합니다. 초기 입력서를 바꾸면 이전 자료·평가는 화면에서 지우며 고정 서버 개정은 삭제하지 않습니다.

보고 서버의 허용 경로는 그대로입니다. 서버 receipt에는 정식 조직 `/enterprise/{org}/reviews`를 저장하고, 같은 scope/run/fingerprint를 확인한 합성 UI 복귀 링크를 별도로 제공합니다. 화면에 두 경로의 의미를 명시했습니다. 실제 조직 경로의 운영 인증·배포 인수로 확대하지 않습니다.

owning40파일/152시험, typecheck(noEmit/incremental=false), 소유 lint23파일, lint:arch, format PASS입니다. [검증 결과](verification-results.json)에 명령과 증거가 있습니다. J08 최종 PASS 2개는 `browser-full-r5`, J07 최종 PASS 1개는 `browser-j07-r6`입니다. 한 실행 전체 GREEN이었다고 기록하지 않습니다. 과거 실패·trace·화면·로그는 [실패 분류](preserved-failures.json)와 원본 증거에 보존했습니다.

실제 transport는 webpack compiled Next/router/proxy/factory/native 계산/UoW/formal0047 SQL입니다. PGlite는 부모가 승인한 **memory fixture**입니다. 입력·actor/token/org/권리 조절·고객 모드 자료는 합성입니다. 물리 DB 재오픈·파일 재전송 durability, 실제 고객/Clerk/외부 공급업체·모델 호출·운영 DB·PostgreSQL2세션·배포·고객 인수는 미실행/보류입니다. TC CSV는 idempotencyExempt로 durable 재전송 증거가 아닙니다. TC 원본 CSV는 응답 JSON의 텍스트를 UTF-8로 복원해 원래 bytes SHA256과 일치함을 확인했습니다. Economic CSV 원본 버퍼는 브라우저 안에서 비교했고 raw 파일은 trace에 없어서 재생성하지 않았습니다.

기존 DB와 보고서를 삭제/자동 정리하지 않았습니다. 실행 전 C 여유 공간과 누적4GiB 가드를 확인했고, 빌드는 별도 경로에서5초 간격으로 가드를 확인했습니다. 최대 관측 누적량은 `2448075766`B입니다. 가드의 검사 주기보다 세밀한 OS quota를 주장하지 않습니다. R3 종료 helper 오류는 당시 정확한 own PID만 종료했으며 증거를 남겼고, 이후 R4~R8은 정상 종료했습니다. 다른 worktree·공통 수동 제품 파일을 수정하지 않았습니다. Next가 자동 추가한 tsconfig include는 diff를 보존한 뒤 HEAD bytes로 복원했습니다.

원32기준/10여정 문구·판정 원본은 `original-*.csv`로 byteEqual 보존했습니다. 새 기준표는 original_status와 historical_* 열로 이전 문구·근거를 별도로 유지하며 J07/J08/C10의 mock 범위 판정과 근거만 추가했습니다. 원14PASS/12FAIL/6UNRUN 및 여정8PASS/1FAIL/1UNRUN을 삭제하지 않습니다. 이번 표는15PASS/12FAIL/5UNRUN, 여정10PASS이며 새 실행 외 상태는 이전 증거를 상속합니다. 전체55작업/180기준 완료 판정은 하지 않습니다.

제품 빌드 수리 대상은 `src/infrastructure/http/routes/enterprise-investment-state-api.ts`의 `bindEnterpriseInvestmentStateRoute` 반환 타입 한 곳입니다. 두 Next GET export(authorizations/budget-links)가 optional params를 반환하여 TS2344가 발생했습니다. 기존 `src/infrastructure/http/route.ts`의 **NextRouteHandler**를 import하고 반환 annotation을 바꾸는 [최소 patch](evidence/integration-next-get-type-proposal.patch)를 준비했습니다. `git apply --check`만 PASS이고 적용·수리 후 build는 UNRUN입니다. 통합 소유 파일이라 UI가 직접 적용하지 않았습니다.

요청했던 root·TC CSV·portfolio GET의 정확한 SHA, typed 파일, 반환 경로는 [계약 인수인계](existing-and-native-contracts.json)에 있습니다. 이 세 계약의 부재 요청은 이미 철회했고, 새 native 청구 계약을 실제 UI에 연결했습니다. 현재 도구에는 다른 스레드에 직접 전달할 대상이 없어 상위에 대한 전달은 이 로컬 보고와 turn 종료 시 플랫폼 알림을 사용합니다.
