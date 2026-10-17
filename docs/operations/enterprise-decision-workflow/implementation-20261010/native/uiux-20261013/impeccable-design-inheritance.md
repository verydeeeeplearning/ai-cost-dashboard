# ACP 디자인 계승 확인

2026-10-14 현재 통합 worktree의 소스와 기존 디자인 기록을 확인했습니다. shipped `impeccable_documenter` 역할을 사용할 수 없어 별도 신선한 맥락의 일반 에이전트가 documenter 지침을 적용했습니다. `reference/document.md`, `reference/degraded/documenter.md`, `korean-plain-writing/SKILL.md`를 읽었습니다.

이번 작업은 기존 ACP 세계 안의 UIUX 보완입니다. 새 세계·브랜드·토큰 변경 승인이 없으므로 기존 DESIGN.md와 sidecar를 갱신하지 않습니다. 확인 기준은 `docs/plans/uiux-diagnostic-improvements/02-screen-and-interaction-spec.md`이며, 계획의 제안을 구현 완료 사실로 옮기지 않습니다. 브라우저·서버·테스트 실행과 제품 수정은 수행하지 않았습니다.

## 기존 계약과 실제 파일

| 경로 | 확인 결과와 역할 |
| --- | --- |
| `PRODUCT.md` | 존재합니다. 기존 Main 제품의 목적과 접근성·출처 원칙을 기록합니다. |
| `src/presentation/PRODUCT.md` | 존재합니다. 2026-10-12 ACP 제품명과 기존 시각 체계, 전사 투자 흐름을 기록합니다. 이번 presentation 검토의 제품 문맥입니다. |
| `src/presentation/DESIGN.md` | 존재합니다. 루트 DESIGN.md와 ACP 설계를 원본으로 지정하며 흰 메뉴·녹색 강조·Pretendard·작은 모서리를 유지합니다. |
| `DESIGN.md` | 존재합니다. 최신 ACP frontmatter와 상단 현재 계약이 원본이며, 이전 Main 파랑·남색 기록은 과거 자료라는 안내 아래 보존되어 있습니다. 과거 Named Rule을 현재 팔레트 규칙으로 적용하지 않습니다. |
| `src/presentation/.impeccable/design.json` | 존재하지 않습니다. 이 검토에서 새로 만들지 않습니다. |
| `.impeccable/design.json` | 존재합니다. schemaVersion 2, 생성일 2026-10-05이며 이전 제품명·회청색 `#f2f4f7` 등의 메타데이터를 담습니다. 현행 ACP 토큰과 다른 기존 기록입니다. 자동 갱신하지 않습니다. |

현행 값은 `src/presentation/styles/tokens.css`에서 확인했습니다. 밝은 배경 `#f5f6f4`, 흰 표면 `#ffffff`, 녹색 강조 `#046a38`, 본문 Pretendard 16px, 보조 14px, 작은 표지 12px, 작은 모서리 5px·카드 8px를 사용합니다. 페이지 여백은 36px에서 24·20·16px로 줄어듭니다. 명시적 다크·시스템 다크·밝은 인쇄와 reduced-motion 규칙이 있습니다. 이는 소스 값 확인이며 실제 화면 대비나 확대 통과를 뜻하지 않습니다.

## 대상별 확인

| 모듈 | 색·글자·간격·구조의 근거 | 계승 판정 |
| --- | --- | --- |
| `portfolio-choice-selector.tsx` | 기존 `screens.module.css` form과 별도 selector CSS를 재사용합니다. selector는 12px 간격, 참조 목록은 8px 간격·600 굵기·표 숫자를 사용합니다. 안건→평가→대안의 native select와 접힌 고정 근거를 제공합니다. 색이나 글꼴을 새로 선언하지 않습니다. | 기존 폼과 Pretendard를 계승하는 화면 확장입니다. 긴 선택명은 select 외부 span으로도 제공합니다. 상속된 form select의 15px와 고정색 테두리는 기존 스타일이며 새 공통 규칙으로 등록하지 않습니다. |
| `server-screen-navigation.tsx` | 기존 화면 button과 native details/summary, 세 그룹의 실제 Link를 사용합니다. 별도 CSS는 그룹 1rem·항목 0.5rem 간격, 링크 최소 44px, 768px 이하 1열을 지정합니다. 현재 항목은 굵기·밑줄·aria-current로 구분하며 Escape에서 summary 초점을 복원합니다. | 기존 링크·버튼 색과 글꼴을 계승합니다. summary의 currentColor 초점선은 해당 모듈의 상태 보완이며 전역 초점 토큰 변경은 아닙니다. |
| `supply-chain-decision-summary.ts` 및 `src/app/enterprise/decision-supply-chain-comparison.tsx` | 실제 판단 요약은 이 두 파일에 구현되어 있습니다. helper는 같은 projectionHash의 원본 rows와 서버 판정을 유지하며 fail/unknown, 필수 조건 violated/undetermined, missingEvidence를 표시용으로 분류합니다. 화면은 기존 ACP surface와 ScreenPanel·ScreenAction·ScreenTable을 사용해 현재 확인된 범위→판단을 막는 조건→다음 확인을 기존 상세 표 앞에 표시합니다. 새 색·서체·간격 토큰을 선언하지 않습니다. | 기존 ACP 화면 구조와 상태 문구·기존 근거 행동을 계승합니다. 금액·적격 판정 재계산이나 새 종합 점수 없이 대안별 기존 근거 상세로 연결합니다. 계획 4절과의 소스 대사이며 실제 브라우저 검증 통과를 뜻하지 않습니다. |
| `decision-portfolio-screen.tsx` | 기존 ACP review와 period-cost chart CSS를 사용합니다. 선택기 CSS는 ink/surface/line-strong/radius-sm/accent를 직접 참조하며 글꼴을 상속합니다. controls 16px·label 8px, wrap 가능한 flex와 640px 그래프 1열을 사용합니다. 부분 자료는 계열색 외에 점선으로 구분합니다. | ACP 팔레트·서체·작은 모서리·상태 중복 표시를 계승합니다. 평가·비교 이름, 현재 목록 밖 선택과 고정 기록의 펼침은 화면별 정보 구조입니다. |
| `app-shell.module.css` | nav-width·rail·surface·line·page-gutter를 사용합니다. 1023px 이하 1열, 720px 상단 도구 여백 축소, 인쇄 메뉴 숨김을 유지합니다. 본문 바로가기는 radius-sm·ink·accent를 사용합니다. | 기존 공통 셸을 계승합니다. 남색이라는 주석은 실제 rail 값이 흰색인 현행 코드와 어긋난 기존 문구이며 새 시각 규칙으로 채택하지 않습니다. |
| `server-investment-panel.tsx` | PortfolioChoiceEditor와 기존 screens form·action·result를 조립합니다. editor CSS는 1rem·0.75rem 간격, 1rem 여백, 기존 fieldset을 사용합니다. 해당 TSX 자체에 새 팔레트·글꼴 선언은 없습니다. | 기존 서버 투자 편집 화면의 확장입니다. 기존 fieldset의 `#cbd5e1` 테두리와 0.75rem 모서리는 ACP 공통 토큰으로 승격하지 않습니다. |

`enterprise-shell.module.css`는 `--enterprise-blue`를 `--accent`, `--enterprise-white`를 `--surface`, `--enterprise-muted`를 `--muted`로 연결하고 `--font-sans`를 사용합니다. 변수명의 blue는 현재 녹색 강조를 가리키는 기존 호환 이름입니다. 이름만 보고 파랑 세계가 새로 적용되었다고 판정하지 않습니다.

## 보존 범위와 남은 차이

확인한 소스는 기존 ACP의 흰 메뉴·녹색 강조·Pretendard·토큰 기반 Light/Dark·밝은 인쇄를 이어받습니다. 새 전역 토큰, 새로운 브랜드 또는 새 시각 세계를 선언한 근거는 확인되지 않았습니다. 이번 선택기·이동 메뉴·평가 표시는 화면별 보완이며 공통 디자인 시스템 변경으로 승인하거나 문서화하지 않습니다.

기존 sidecar의 이전 팔레트·제품명, 공통 셸의 남색 주석, screens CSS의 일부 고정색과 15px 폼, editor의 고정색·12px 모서리는 현행 ACP 계약과 차이가 있습니다. 이는 읽기 확인 결과로 남기며 결함을 정당화하는 신규 토큰·금지 규칙을 만들지 않습니다. 최초 전달된 판단 요약 파일명은 잘못된 경로였으며, 실제 helper와 비교 화면 연결을 확인해 위 표에 반영했습니다. 실제 대비·모바일·200% 확대·초점·인쇄 결과와 변경 전후 회귀는 별도 검증 기록이 필요합니다.

이 문서만 작성했습니다. 기존 PRODUCT.md·DESIGN.md·토큰·sidecar·제품 코드·다른 작업자의 기록은 보존했습니다.

