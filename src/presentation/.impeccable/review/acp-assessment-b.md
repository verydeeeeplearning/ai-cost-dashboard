# Assessment B — ACP D02 detector와 browser 근거

독립 Assessment B입니다. Assessment A나 부모의 이전 디자인 판단은 읽지 않았습니다. 한국어 문서는 korean-plain-writing 기준을 적용했습니다.

## CLI detector

- cwd: src/presentation
- 대상: enterprise/decision-workspace-screen.tsx, enterprise/enterprise-shell.tsx, components/acp-header-tools.tsx
- 실행 횟수: 1회
- exit: 0
- JSON 원문: []
- finding count: 0, rule count: 0, file:line: 없음, false-positive: 없음
- 원문/표준 오류/exit/요약은 acp-b-detector.json, acp-b-detector.stderr.txt, acp-b-detector-exit.txt, acp-b-detector-summary.json에 보존했습니다.
- ignore 목록은 해당 cwd에 없었습니다. Detector 범위는 TSX 3개이며 CSS나 모든 접근성을 검증한 결과가 아닙니다.

## Browser 관측

A 완료 후 허가 메시지를 받고 자신의 새 IAB 탭을 생성했습니다. 최초 createBrowserTab은 30초 timeout과 kernel reset으로 실패했습니다. getState로 생성된 탭이 없음을 확인하고 재시도해 탭 1을 생성했습니다. 기존 탭은 사용하지 않았습니다.

D02 URL은 부모가 제공한 localhost:3198 고정 합성 평가입니다. Desktop 1280×720 light에서 안건명, 조직 문맥, 합성 상태, 고정 비교의 기간 원가·KRW, 평가와 선택·승인의 구분, 불완전 비용 경고, 비용·품질 패널을 관측했습니다. 문서 scrollWidth 1265 / innerWidth 1280으로 페이지 가로 넘침은 없었습니다. 정상 텍스트 이름과 aria 상태가 AX에 나타납니다.

Light/Dark를 실제 UI의 다크 모드/라이트 모드 버튼으로 전환했습니다. 양쪽 테마 모두 내용·상태·주요 액션을 시각 확인했습니다. 최초 light 상태로 복원했습니다. 색상 대비 수치의 전수 검사는 하지 않았습니다.

320×720 dark/light에서 mobile 셸과 도움말을 확인했습니다. 문서 scrollWidth 305 / innerWidth 320으로 페이지 가로 넘침은 관측되지 않았습니다. 사이드 메뉴는 전사 메뉴로 접히고 상단 도구는 알림·도움말·테마로 축소됩니다. 비용 그래프는 대안명→막대→금액→불확실성 문구를 세로로 배치해 금액이 잘리지 않았습니다. 비용 근거 버튼의 포커스 테두리를 실제 screenshot으로 관측했습니다. 첫 10개 visible 버튼은 높이 44px 이상이었습니다. 모든 버튼을 전수검사한 것은 아닙니다.

키보드: desktop 사용 가이드를 Enter로 열면 H2 사용 가이드에 초점이 갑니다. Escape로 닫으면 원래 사용 가이드 버튼으로 복원됩니다. Mobile 도움말은 Enter로 열리고 Escape로 닫힙니다. 비용 근거를 Enter로 열면 닫기 버튼에 초점이 갑니다. 처음에는 '같은 평가의 근거와 현재 권한을 확인하고 있습니다.'가 보였으며 이후 실제 비용 근거가 도착했습니다. 이를 영구 loading 결함으로 판정하지 않습니다. Escape로 닫으면 현행 상담 지원 비용 근거로 초점이 복원됩니다.

Console error/warn은 관측한 조회마다 []였습니다. Overlay console finding이 아닙니다.

## 수동 관측의 개선 후보

[P2] 비용의 불확실성과 비교 불가 사유는 중요한 판단 본문이지만 small의 computed fontSize가 13.3333px입니다. '평가 저장과 선택·승인은 별도입니다.'도 13px입니다. PRODUCT.md 본문 16px 기준과 차이가 있습니다. 일반 버튼의 충분한 44px 높이와 별개로 보조 문구의 읽기 크기를 올리는 것이 적절합니다. Desktop에서도 불확실성 설명은 금액보다 눈에 덜 들어옵니다. CSS를 직접 수정하지 않았습니다.

[P2] 320px 비용 근거 패널의 '닫기'가 '닫 / 기' 두 줄로 보입니다. 동작·포커스·Escape는 정상입니다. 닫기 버튼의 최소 폭 또는 줄바꿈 방식을 보완할 수 있습니다. 범위의 underlying drawer는 이번 변경 대상 밖일 수 있으므로 부모가 scope를 판단해야 합니다.

## 실패·미지원·정리

- read-only evaluate 문서 제한에 따라 mutable injection을 시도하지 않았습니다. 다른 기술로 우회하지 않았습니다.
- Overlay와 human presentation, detector live-server는 실행하지 않았습니다. 대체 근거는 CLI JSON, 실제 화면, AX, read-only 크기·글자 실측, keyboard와 일반 console입니다.
- 실제 브라우저 200% 확대 API가 제공되지 않았습니다. 320px 테스트를 200% 확대 검증으로 표시하지 않습니다.
- 저장·승인·지급·새 평가·합성 준비 명령은 실행하지 않았습니다.
- viewport.reset을 완료하고 자신의 tab.close를 호출했습니다. 자신의 서버를 시작하지 않아 종료할 서버가 없습니다. 부모 서버는 유지했습니다.
- Source·보호 기록·검사계획은 수정하지 않았습니다. 임시 body 파일을 만들지 않았습니다.
- Questions skipped: 독립 평가 B이며 사용자 질문과 최종 합성은 부모가 담당합니다.

생략한 검증: 고객 연동, 전체 기능 E2E, screen reader, 전수 contrast, 200% 실제 확대입니다. 이 결과는 제한된 D02 화면 관측과 detector 근거입니다.
