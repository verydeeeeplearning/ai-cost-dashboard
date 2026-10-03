# HTML 사용자 가이드

2026-10-03에 8개 장·24개 실제 화면·6개 SVG 도식을 작성했다. [사용 가이드](AI_비용_대시보드_사용_가이드.html)는 이미지를 포함한 단일 HTML이며 브라우저에서 파일을 직접 열 수 있다. [설계 계획](../plans/PLAN_user-guide-html.md)과 [제작·검증 기록](VALIDATION.md)을 함께 관리한다.

| 파일                                | 용도                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `AI_비용_대시보드_사용_가이드.html` | 본문·스크린샷·번호 설명·SVG·확대·인쇄를 제공하는 단독 사용자 가이드다.                 |
| `content.mjs`                       | 장별 설명·화면별 행동/결과·역할·용어·문제 해결의 원본이다.                             |
| `diagrams.mjs`                      | D02~D06의 SVG 원본이다. D01은 설계 시안의 도식을 재사용한다.                           |
| `build-guide.mjs`                   | 본문과 촬영 자료를 결합해 HTML과 최종 문서 명세를 생성한다.                            |
| `captures.json`                     | 실제 촬영 시각·영역·이미지 크기·번호/박스 좌표·화면 상태를 관리한다.                   |
| `guide-manifest.json`               | 전체 장·화면·설명·도식·스타일을 기록한 생성 결과다.                                    |
| `validate-guide.mjs`                | 실제 PNG 크기·좌표·번호·내부 링크·자료 포함을 확인한다.                                |
| `assets/s01.png`~`s24.png`          | 로컬 시험 조직에서 촬영한 실제 앱 화면이다. 원본 픽셀에 번호를 합성하지 않는다.        |
| `design-preview.html`               | UG1에서 검토한 대표 화면과 도식의 설계 시안이다.                                       |
| `storyboard.json`                   | UG1의 장·촬영 대상·도식·번호 설명 계약이다. 실제 제작 좌표는 `captures.json`을 따른다. |
| `prepare-preview.mjs`               | UG1 설계 시안과 설계 스토리보드의 원본이다.                                            |

사용자는 기존 앱의 색상·서체 재사용을 선택했다. `src/presentation/styles/tokens.css`의 밝은 테마와 글꼴 스택을 적용했고 선택과 토큰을 스토리보드에 기록했다. 외부 글꼴은 가져오지 않으며 문서를 여는 환경의 사용 가능한 글꼴이 적용된다. 화면은 앱 코드 `20dcdd4`와 별도의 로컬 시험 DB를 사용했고 모델·가격·금액이 실제 조직의 입력이나 현재 운영 자료를 대신하지 않는다고 안내한다.

본문·도식·촬영 명세를 수정한 뒤 저장소 루트에서 다음 명령으로 산출물을 갱신한다. 촬영 이미지를 바꾸면 크기와 좌표도 함께 기록해야 한다.

```powershell
node docs/user-guide/build-guide.mjs
node docs/user-guide/validate-guide.mjs
pnpm exec prettier --ignore-path .gitignore --write docs/user-guide docs/plans/PLAN_user-guide-html.md
pnpm exec eslint docs/user-guide/*.mjs
```

촬영 상태를 갱신할 때는 현재 앱의 문구·권한·금액 범위·자료 상태를 대조한다. 새 개정·승인·청구 예시는 별도의 시험 조직에서 준비한다. 실제 화면 낭독·종이 인쇄·사용자 여정 검토는 자동 확인과 구분하며 이번 기록의 완료 항목에 포함하지 않았다.
