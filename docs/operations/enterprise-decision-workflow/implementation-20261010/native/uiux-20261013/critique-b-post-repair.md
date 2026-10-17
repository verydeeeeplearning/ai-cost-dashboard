# Assessment B — 모바일 skip link 수정 후 적용성 확인

이 문서는 기존 B의 한정 검토를 이어서 확인한 기록입니다. Assessment A 후속 결과와 과거 진단 점수를 읽지 않았습니다. 전체 새 검토나 detector 재실행이 아닙니다.

## 변경과 근거

현재 app-shell.module.css:98의 max-width:700px 조건에서 .skipLink에 left:auto, right:12px가 적용됩니다. 기본 위치·focus 표시·대상 링크의 동작은 그대로이며 모바일 위치만 오른쪽으로 이동합니다. 이 소스 확인으로 왼쪽 상단 전사 메뉴와 focus된 본문 이동 링크가 겹치는 원인을 줄이는 변경임을 판단합니다.

RED run-540c7c2a-e19a-4c3d-a423-25d3ceefe486/browser-target-focus-02.log는 skipLink를 포함한 target-size 오류와 모바일 probe 실패를 기록합니다. GREEN run-8d4e5c4f-a5f5-4d00-9808-ad7935952283/green-mobile-target-01.log는 전체 캡처와 모바일 probe 두 테스트 통과(40.5초)를 기록합니다.

현재 mobile-target.spec.ts의 실제 assertion은 320·390px에서 메뉴 너비·높이 44px 이상, Tab 이동 전 target-size 위반 없음, Tab 이동 후 target-size 위반 없음입니다. top 복귀 후 axe 결과는 attachment에 기록하지만 별도 무위반 assertion은 없습니다. 따라서 이 GREEN을 모든 메뉴 상호작용이나 접근성 전체 통과로 확대하지 않습니다. B는 테스트를 직접 재실행하지 않았습니다.

## 최신 화면 대조

src/presentation/.impeccable/review/uiux-20261014의 S·D02·X01 전체 페이지 1440px·390px PNG 여섯 개를 직접 열어 확인했습니다. capture-manifest.json의 SHA-256과 실제 여섯 파일의 hash가 모두 일치합니다. 이 hash 검사는 캡처 파일 복사 일치의 증거이며 제품 전체 소스 hash 검증은 아닙니다.

최신 캡처에서 기존 B의 셸·상태 구분과 모바일 세로 배치 관찰은 계속 적용됩니다. X01의 긴 ISO 기간과 평가 선택 표시, S/X01 첫 입력까지의 안내 영역이라는 기존 수동 P2 후보도 유지됩니다. 캡처가 focus되지 않은 상태이므로 skipLink의 실제 focus 위치는 해당 이미지 자체로 입증하지 않으며 source와 GREEN probe를 근거로 구분합니다. 수정이 위 후보를 해소했다고 표시하지 않습니다.

## detector와 한계

기존 detector 1회 결과(exit 0, findings [], rule/location 없음)를 재사용합니다. 이번 수정은 CSS이며 기존 마크업 탐지 결과를 새 CSS 무결함 근거로 사용하지 않습니다. 새 overlay·browser console findings는 없고 CUA 브라우저 unavailable라는 기존 제한도 유지합니다.

제품 수정·테스트·build·서버 시작·POST·실제 고객 접속은 수행하지 않았습니다. 한정된 source·RED/GREEN 로그·최신 캡처 대조 결과, 이번 모바일 위치 수정 때문에 기존 B의 scoped 결론을 철회할 근거는 발견하지 않았습니다. A 후속 종료 전에는 parent에 내용 공개를 보류합니다.

