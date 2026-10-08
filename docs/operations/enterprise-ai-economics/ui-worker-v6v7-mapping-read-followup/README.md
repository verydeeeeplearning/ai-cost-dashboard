# 기존 고정 예산 매핑 UI 후속 증거

구현 커밋 `c118dd4935131534f826b89444708390a153ddb8` · 전용 worktree `enterprise-ui-v6v7` · branch `codex/windows-enterprise-ui-v6v7`. 기존 소유 UI/client/시험 5파일만 변경했다. 공통 API·DB·auth·SQL·root 및 다른 worktree는 수정하지 않았다.

- **실제 브라우저 신규 1개 PASS**: 기존 mapping GET·고정 해시/선택기간/기준/해석 표시·명시적 기준선 참조 적용·재방문 현재 GET·회원 회수404 상세숨김. Desktop 및390×844 mobile screenshot을 보존했다. 조회/참조 적용/재방문 전후 tracked DB count·audit·completed key는 불변이고 Enterprise 승인/예약/link를 생성하지 않았다.
- **소유24파일107시험 PASS**, typecheck·lint:arch(1587modules/8104dependencies)·해당 ESLint(maxwarnings0)·해당 Prettier PASS. 원래30browser 전체는 이번 미실행이며 직전 **29PASS/1FAIL(TC CSV 기준 열)**을 유지한다. 전체 lint/format 및 Next API wrapper도 이번 미실행이다.
- 수용 기준은 **14PASS/12FAIL/6UNRUN**, J01~J10은 **6PASS/3FAIL/1UNRUN**으로 유지했다. J06/EE-UX-03에 부분 조회 증거만 추가했다. 새 조회 시험의 GREEN을 전체 투자 승인·예산 연결 여정이나180기준 완료로 확대하지 않았다.
- 신규 raw 증거 **31파일/1502231bytes**를 source output과 SHA256·exactbytes로 비교해 보존했다. 이전 보고 **1974파일**도 Git blob과 exactbytes 일치다. 처음 fixture 근거 유형422와 client cache assertion 실패를 지우지 않았다. 해당 cache option 기대는 client 계약에 없어 바로잡고 서버의 실제 no-store 응답 검증은 유지했다.
- 전용3192 fixture를 정상 종료하고 listener0을 재확인했다. 격리 DB `C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-ui-v6v7\.data\ui-v6v7\de6781a4-d14c-4624-a87b-4da67dca11c6`는 보존했다. Next가 자동 추가한 tsconfig 내용은 기존HEADblob으로 복원했다.

[변경5파일](changed-files.txt), [정확 기존 계약·이전 제안 정정](contracts.md), [최종 검증](verification-results.json), [실제 mapping proof](evidence/browser-r3/baseline-mapping/proof.json), [mobile](evidence/browser-r3/baseline-mapping/mobile.png), [factory journal](evidence/server/server-journal.json), [수용 기준](criterion-results.csv), [J여정](journey-results.csv), [증거 hash](artifact-manifest.json), [기존 보고 보존](prior-report-preservation.json).

통합 담당의 root/TC CSV 수리 및 기존 portfolio authorizations/budget-links GET typed projection을 받은 뒤 원래30browser와 새mapping1개, 원래32기준/J여정을 검증한다. [남은 의존성](remaining-dependencies.json)을 따른다. 현재 증거는 synthetic actor/data + 실제 Chromium/Next page + localhost TCP production factory/UoW/migrated PGlite에 한정된다.
