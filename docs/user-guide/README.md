# HTML 사용자 가이드 설계 산출물

2026-10-03에 장 구성·촬영 스토리보드·번호 설명의 대표 시안을 작성했다. 전체 사용 가이드 본문과 나머지 화면 촬영·도식 제작은 후속 범위다. 상세 내용은 [설계 계획](../plans/PLAN_user-guide-html.md)을 따른다.

| 파일                          | 용도                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------- |
| `design-preview.html`         | 이미지가 포함된 단독 HTML 설계 시안이다. 파일을 브라우저에서 직접 열 수 있다. |
| `storyboard.json`             | 8개 장·24개 촬영 화면·6개 도식과 번호·영역·설명·촬영 상태를 관리한다.         |
| `prepare-preview.mjs`         | 스토리보드와 대표 HTML을 생성하는 원본이다.                                   |
| `assets/workloads-design.png` | 업무·조건의 실제 캡처다. 번호 박스는 이미지에 합성하지 않는다.                |

사용자는 기존 앱의 색상·서체 재사용을 선택했다. `src/presentation/styles/tokens.css`의 밝은 테마와 글꼴 스택을 적용했고 선택과 토큰을 스토리보드에 기록했다. 도식 6개 중 D01의 전체 검토 흐름 SVG를 대표 시안에 포함했다. 외부 글꼴은 가져오지 않으며 문서를 여는 환경의 사용 가능한 글꼴이 적용된다.

원본을 수정한 뒤 저장소 루트에서 다음 명령으로 산출물을 갱신한다.

```powershell
node docs/user-guide/prepare-preview.mjs
pnpm exec prettier --ignore-path .gitignore --write docs/user-guide/prepare-preview.mjs docs/user-guide/storyboard.json docs/user-guide/design-preview.html docs/user-guide/README.md docs/plans/PLAN_user-guide-html.md
pnpm exec eslint docs/user-guide/prepare-preview.mjs
```

전체 본문을 작성할 때는 촬영 완료 화면과 예정 화면을 구분하고 실제 앱의 문구·권한·금액 범위·자료 상태를 대조한다. 운영 저장이 필요한 사례는 테스트 조직에서 준비하며 캡처 시각과 앱 버전을 기록한다. 설계 시안의 확인만으로 전체 가이드나 실제 화면 낭독·종이 인쇄의 검토를 완료했다고 표시하지 않는다.
