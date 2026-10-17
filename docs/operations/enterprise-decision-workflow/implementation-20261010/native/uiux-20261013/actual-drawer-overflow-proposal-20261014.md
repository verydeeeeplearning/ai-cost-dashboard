# X01 고정 근거 Drawer 내부 폭 조사와 최소 수리안

2026-10-14 소스를 읽어 작성했습니다. korean-plain-writing 기준을 적용했습니다. 제품·시험·runner는 수정하지 않았으며 QA·formatter·서버·브라우저 조작도 수행하지 않았습니다. 문제의 심각도는 확정하지 않습니다.

## 관찰과 소스 근거

독립 A가 390×844 실제 X01의 ‘고정 원천·제약 근거 보기’를 열었을 때 Drawer clientWidth 374, scrollWidth 626, scrollLeft 252, 본문 p 폭 약 585.97을 관찰했다는 부모 전달을 근거로 삼습니다. 페이지 scrollWidth 375는 정상이었고 Escape 후 원버튼 초점도 복귀했습니다. 이번 조사에서 이 수치를 다시 측정한 것은 아닙니다.

`src/presentation/enterprise/decision-portfolio-screen.tsx:575`에서 공통 SideDrawer를 엽니다. `:582`의 직접 자식 `<p>`에 64자 고정 지문을 그대로 출력하지만 줄바꿈 클래스가 없습니다. 경제 원천과 누락 선행의 원문 ID 목록도 직접 문단입니다(`:633–636`). 화면 바깥의 선택 이름에는 이미 `decision-portfolio-screen.module.css:30`의 `.selectionText`가 있어 `min-width: 0; overflow-wrap: anywhere`를 적용하지만 지문 문단에는 적용하지 않습니다.

공통 `src/presentation/components/side-drawer.module.css:10–21`은 width `min(560px, 100%)`, 세로 auto 스크롤, display grid를 사용합니다. 명시적인 `grid-template-columns: minmax(0, 1fr)`가 없으므로 단일 암묵적 grid 열과 직접 자식의 기본 최소 콘텐츠 폭이 긴 비분리 문자열의 영향을 받습니다. 64자 지문 문단이 약 586px로 남고 header를 포함한 같은 열이 넓어지는 경로가 관찰과 일치합니다. `side-drawer.tsx:65–70`은 열릴 때 닫기 버튼에 초점을 줍니다. 넓어진 열 오른쪽의 닫기 버튼을 보이게 하는 자동 스크롤이 scrollLeft 252와 제목 왼쪽 잘림을 설명할 수 있습니다. 이 마지막 스크롤 원인은 소스 기반 추론이며 실제 입력 순서 기록으로 확인해야 합니다.

표 자체의 가로 스크롤과 Drawer 전체의 가로 스크롤은 구분해야 합니다. `screen-primitives.tsx:116–133`은 tabIndex 0·role region·정확한 `${label} 가로 스크롤` 이름으로 표를 감쌉니다. `screens.module.css:141–144`에는 overflow-x auto와 min-width 0이 있습니다. 1100px 이하의 표 최소 630px(`:399–400`)은 700px 이하에서 min-width 0과 카드 형태로 다시 설정됩니다(`:427–459`). 따라서 모바일에서 관찰된 626px를 ‘630px 표 규칙이 그대로 적용된 결과’로 단정하면 안 됩니다. 표 셀의 원문 참조는 `screens.module.css:527–529`에서 anywhere 줄바꿈을 허용합니다. 기존 숫자 셀의 nowrap은 별도 계약이며 수정 대상이 아닙니다.

Graft freshness는 NO GRAPH를 반환했습니다. 그래프 생성·자동 갱신 조회는 수행하지 않았고 CSS와 실제 TSX를 직접 읽었습니다. 의미 그래프의 완료 여부를 코드 검증 근거로 사용하지 않습니다.

## 우선 제안: X01 문단만 수리

첫 최소 patch 후보는 이미 있는 `.selectionText`를 X01 Drawer의 직접 문단에 적용하는 것입니다. 우선 `decision-portfolio-screen.tsx:582`를 다음과 같이 바꾸는 안을 제안합니다.

```tsx
<p className={styles.selectionText}>평가 지문 {evidence.document.fingerprint}</p>
```

같은 Drawer의 일반 원문 문단(`:583–586`, 비교 제한 `:604`, 경제 원천 `:633`, 누락 선행 `:634`)에도 같은 클래스를 적용하면 긴 원문 문자열이 들어오는 경계에 일관된 규칙을 둡니다. 기존 CSS의 display block·min-width 0·anywhere만 재사용하며 텍스트를 자르거나 문자·공백·지문 값을 바꾸지 않습니다. 레이아웃 줄바꿈은 textContent와 복사 원문을 보존합니다. 표 내부의 숫자 폭·표 스크롤·모바일 카드 스타일은 건드리지 않습니다.

이 안의 제품 변경 경계는 `decision-portfolio-screen.tsx` 한 파일입니다. 390px 실제 RED/GREEN에서 일반 문단이 원인임을 확인한 뒤 적용 여부를 판단합니다. 원인이 복수이거나 공통 Drawer의 다른 직접 자식에서도 재현되면 아래 대안을 검토합니다. 아직 구현하지 않았습니다.

공통 경계 수리 대안은 `side-drawer.module.css:10`의 `.drawer`에 `min-width: 0`과 `grid-template-columns: minmax(0, 1fr)`를 두고, `.header`와 `.title`에도 필요한 최소 폭·긴 제목 줄바꿈을 명시하는 것입니다. 열 축소만으로 비분리 지문 자체가 사라지는 것은 아니므로 위 문단 wrapping은 여전히 필요합니다. 공통 CSS는 다른 Drawer에도 영향을 주고 현재 177개 소유 목록에 없으므로, 이 대안은 별도 소유 범위·원문 보존·공통 Drawer 회귀 검증을 먼저 추가해야 합니다. 공통 SideDrawer TSX의 portal·초점·scrollLock·Escape 로직을 바꾸는 제안은 하지 않습니다.

`overflow-x: hidden`, ellipsis, 문자열 축약, 지문 분할 문자열 생성, 페이지 폭 허용치 증가로 해결하지 않습니다. 이런 방식은 원문을 잘라 숨기거나 내부 문제를 통과시킬 수 있습니다. 모든 table의 scrollWidth를 clientWidth로 강제하는 assertion도 기존 접근 가능한 표 스크롤 계약을 훼손하므로 사용하지 않습니다.

## 의미 있는 RED와 검증 범위

기존 `test/e2e/uiux/names.spec.ts:13`의 실제 서로 다른 두 고정 평가 시험은 390×844이며 서버 생성 지문·기간·참조를 확인합니다. `:118`의 각 selected/comparison Drawer가 열린 직후 아래 검증을 보강하는 것이 가장 좁은 시험 경계입니다. 기존 320/390px 긴 이름 X01 시험(`:328`, Drawer `:407`, `:439`)에도 같은 내부 predicate를 재사용할 수 있습니다. 추가 합성 DB나 새 fixture가 필요하지 않습니다. 기존 `test/support/uiux-next-server.ts`의 distinctPortfolioPair와 원래 stress pair를 그대로 사용합니다.

1. 제목으로 정확히 선택한 dialog의 bounding rect, clientWidth, scrollWidth, scrollLeft를 실제로 읽습니다. `scrollWidth <= clientWidth + 1`, 열림 직후 `abs(scrollLeft) <= 1`, 좌우 rect가 document clientWidth 안에 있다는 조건을 확인합니다. 기존 page 폭 검사는 그대로 유지하며 이 새 내부 검사의 대체 근거로 사용하지 않습니다.
2. 제목·닫기 버튼·직접 지문 p의 좌우 rect가 Drawer의 표시 영역 안에 있는지 확인합니다. p의 scrollWidth도 clientWidth 이내인지 확인합니다. 지문 p의 textContent는 독립 서버 값과 정확히 `평가 지문 ${fingerprint}`로 비교해 원문 생략·축약을 거부합니다. `innerText`는 레이아웃 줄바꿈의 영향을 받을 수 있으므로 원문 보존 판정에는 textContent를 사용합니다.
3. 고정 안건 참조 details를 열어 기존 평가·안건·대안·지문 원문 검사를 유지합니다. 표 가로 스크롤 region의 bounding 폭은 Drawer 표시 영역에 들어오는지 확인하되 내부 table scrollWidth 초과는 허용합니다. 필요한 경우 실제 키보드로 해당 region에 접근해 스크롤할 수 있는지 확인합니다. 원문의 값·숫자·상태는 기존 assertion 그대로 대조합니다.
4. 닫기 버튼 초기 초점, Tab/Shift+Tab의 dialog 내부 유지, Escape 후 열기 버튼 초점 복귀를 확인합니다. 긴 참조를 펼친 후에도 dialog가 오른쪽으로 스크롤돼 제목을 가리지 않는지 다시 측정합니다. overlay·배경 스크롤 잠금·기존 timeout은 유지합니다.

현재 알려진 값이면 dialog 내부 scrollWidth 626 > clientWidth 374 조건이 RED가 됩니다. 원문 확인과 초점 복귀만 통과해도 이 내부 폭 RED를 대신 통과로 판정하지 않습니다. 실제 RED/GREEN은 부모의 승인된 후속 실행으로만 확인합니다.

## 소유 목록과 해시

`EVID/owned-source-files.json`은 177개입니다. `decision-portfolio-screen.tsx`·같은 CSS와 `test/e2e/uiux/names.spec.ts`·`visual.spec.ts`는 포함됩니다. 공통 `side-drawer.tsx`·`side-drawer.module.css`·`screens.module.css`는 포함되지 않습니다. 우선 제안은 기존 소유 X01 TSX와 names 시험 경계 안에 머뭅니다. 공통 대안은 목록 확장이 필요합니다.

조사한 파일 SHA-256입니다.

| 파일 | SHA-256 |
|---|---|
| decision-portfolio-screen.tsx | a314e15f23d88b45e2ad5e33d72aebab2748803d38f15fac3f6e1c9753a18a89 |
| decision-portfolio-screen.module.css | 35bb71865e43b58a823a436f0d21bdf3b024889109ced367be7c56b566d5d924 |
| side-drawer.module.css | 6b69fe92ef398fdcdc0c75cde3ccf57072f0b57b5bd3f766207e003e53eb24d0 |
| side-drawer.tsx | 0ab329777ed3aadea9de1cd429798068d5b869f791a90c7d3625604e51b4556f |
| screens.module.css | f3defc2519fb93b30b86c7065f9b3e5427ed84662f9728cd923b08a975bd1bd0 |

이는 출력 폭·줄바꿈 문제의 수리 제안입니다. 계산·핀·지문 내용·권리·숫자 폭 허용·성능·timeout 변경이나 제품 구현 승인을 뜻하지 않습니다.
