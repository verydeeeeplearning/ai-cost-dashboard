# 최종 움직임·모바일 CSS 검토

| Before | After | Why |
| --- | --- | --- |
| 작은 화면에서 초점을 받은 본문 바로가기가 왼쪽 메뉴를 덮습니다. RED의 남은 메뉴 누름 공간은44×6px였습니다. | `src/presentation/components/app-shell.module.css:98`에서700px이하에 `left:auto; right:12px`를 적용합니다. | 메뉴와 바로가기의 초점·누름 영역을 분리합니다. 위치 변경에 transition을 추가하지 않아 키보드 초점에 애니메이션을 만들지 않습니다. |
| baseline의 움직임 감소는 transition·animation을 꺼도 기존 버튼active의 `scale(0.97)`은 남습니다. | `src/presentation/styles/tokens.css:380`에서 움직임 감소의 버튼active에 `transform:none!important`를 적용합니다. | 기존 전환 중단 규칙에 눌림 크기 변화 제거를 더합니다. 버튼의 색·테두리·초점 피드백을 제거하는 변경은 아닙니다. |
| 본문 바로가기는 `translateY(-200%)`로 숨기고 초점에 `transform:none`으로 즉시 표시합니다. | `app-shell.module.css:91`·94행의 즉시 표시는 유지합니다. | 키보드 탐색에 새 움직임을 넣지 않습니다. `left/right`도 애니메이션 대상이 아닙니다. |

## 검토 판정

**Approve**입니다. 이번 두 CSS 변경은 확인한 장애를 최소 범위로 수리하며 새 움직임·타이밍·키프레임을 만들지 않습니다. 새로운 움직임의 회귀나 움직임 감소 설정 위반을 찾지 않았습니다.

지정된 [애니메이션 검토 스킬](C:/Users/aquap/.agents/skills/review-animations/SKILL.md)과 [기준표](C:/Users/aquap/.agents/skills/review-animations/STANDARDS.md)를 읽었습니다. 검토는 pass3 뒤 모바일 바로가기 CSS와 현재UIX의 움직임 감소 변경에 한정합니다. 한국어 쉬운 문장 기준도 적용했습니다.

접근성 측면에서 새skipLink 위치는 초점 표시를 유지하며, 버튼active의 움직임 감소 override는 기존 정상mode 눌림에 영향을 주지 않습니다. 실제 override 위치는 `screens.module.css`가 아니라 `tokens.css:380~382`입니다. `screens.module.css`에는 현재 animation·transition·transform 선언이 없습니다.

baseline의 정상mode 버튼transition과 전역 전환 중단 규칙은 기존 내용입니다. 이번delta가 새로 넣은 정상mode 애니메이션으로 판정하지 않습니다. 전체 제품의 기존 움직임을 재설계하거나 전체keyboard동작의 무애니메이션을 보증하는 검토도 아닙니다.

## 소스와 브라우저 증거

검토한 현재 소스 SHA-256은 다음과 같습니다.

- `app-shell.module.css`: `98b479ca1afe04ed983163e3ef9bc790fab109a15e3401e099c901647262d105`
- `tokens.css`: `aa855a3a5b0d492307a2d95bd58d06f9451a2ab2e3fe731a13b718262c2f3c1f`
- `screens.module.css`: `f3defc2519fb93b30b86c7065f9b3e5427ed84662f9728cd923b08a975bd1bd0`

부모 실행의 `run-540c7c2a-e19a-4c3d-a423-25d3ceefe486/browser-target-focus-02`는1실패·1통과, exit1입니다. 로그는 초점이 생긴skipLink가 전사메뉴를 일부가린 axe `target-size` 위반을 구체적으로 기록합니다. 후속 `run-8d4e5c4f-a5f5-4d00-9808-ad7935952283/green-mobile-target-01`은2통과, exit0입니다. 시험은320·390px에서 메뉴44px 크기, 처음과Tab탐색 뒤 target-size 위반0건을 검사합니다.

움직임 감소는 `run-8f89f2eb-c230-4faf-ab46-e79c178e8928/browser-layout-02`의3통과·exit0 로그와 `visual.spec.ts:81~94`의 실제브라우저 assertion을 확인했습니다. D02에서 `reducedMotion:reduce`를 적용하고 마우스를 누른 상태의 transform이none이며 media조건이true임을 검사합니다. 같은시험의키보드Enter·Escape와초점복귀도 확인합니다. source-manifest의tokens해시는 현재와 일치합니다.

GREEN8d4의source-manifest에는app-shell파일이 없습니다. 따라서2통과는 해당시점 실제브라우저 실행증거로, 위app-shell해시는 현재소스 읽기의증거로 구분합니다. 후속 owned-source-files.json은app-shell을포함하고, run-5377db54-3d21-4247-b630-e7d8a0b73719의source-manifest는현재app-shell해시98b479…를기록합니다. 이후해시연결을확인했지만 과거GREEN에소급해서해시가있었다고주장하지않습니다. 새브라우저실행의통과도이번검토에서가정하지않습니다.

리뷰어는제품을 수정하거나시험·서버·빌드를 실행하지 않았습니다. 프레임별 움직임·모든입력장치·모든화면크기·전체접근성 통과를 주장하지 않습니다. 이전코드검토·실제고객/운영/push보류와 기존자료를보존하며 이번파일만새로 작성했습니다.

**Approve — 지정한 움직임 감소 변경과 후속 모바일 CSS의 코드 검토를 승인합니다.**

