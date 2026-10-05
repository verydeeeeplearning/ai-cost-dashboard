# 구현 계획: 대시보드 디자인 고도화(노선도 검토 흐름)

**Status**: In Progress
**Started**: 2026-10-05
**Last Updated**: 2026-10-05

**CRITICAL INSTRUCTIONS**: 각 단계를 마치면 다음 순서를 지킨다.

1. 완료한 작업의 체크박스를 표시한다.
2. 품질 명령을 실행하고, 단계별 Quality Gate를 모두 확인한다.
3. 'Last Updated'를 갱신하고, Notes & Learnings에 배운 점을 기록한다.
4. 모든 항목을 통과한 뒤에만 다음 단계로 넘어간다.

## Overview

### 기능 설명

2026-10-05 사용자 요청('design autopilot 사용해서 대시보드 디자인 고도화')에 따라 화면 27개의 디자인을 고도화한다. 디자인 절차는 Design Autopilot과 Impeccable을 따르며, 사용자는 결정 페이지에서 '노선도 검토 흐름' 방향을 선택했다. 이 방향은 6단계 검토 흐름을 왼쪽 메뉴의 노선으로 표시해, 사용자가 현재 단계와 다음 행동을 항상 확인하게 한다. 또한 결론 문장과 필요 예산을 먼저 배치하고, 결론이 달라지는 조건과 근거를 그 뒤에 배치한다.

변경 대상은 화면 표현(presentation 계층의 컴포넌트, CSS Modules, 디자인 토큰, 화면 문구의 배치)이다. 반면 계산 규칙, 유스케이스, 주소, 저장·승인 기록, 권한, 기존 COPY 용어는 바꾸지 않는다.

### 성공 기준

- [ ] 공통 틀(노선 메뉴, 기준 안내판, 페이지 머리)이 27개 화면에 적용되고, 현재 단계가 `aria-current`와 노선 표시로 함께 드러난다.
- [ ] 검토 홈의 첫 화면(1920x1080)에서 결론 문장, 필요 예산, 결론이 달라지는 조건이 스크롤 없이 보인다.
- [ ] 새 검토의 빈 화면이 시작 안내, 새 검토 시작, 저장한 안 열기, 예시 보기를 제공한다.
- [ ] 금액·상태 표시(미산정, 미확인, 검증 전, 예시)가 화면마다 같은 표지와 패턴을 사용한다.
- [ ] Design Autopilot 검사 계획(시나리오 5개, 화면 25개, 너비 390·1440·1920)이 통과하고, Impeccable critique 점수가 통과 기준(70%) 이상이다.
- [ ] 저장소 품질 명령(아래 목록)이 모두 통과한다.

## Architecture Decisions (Clean Architecture)

### 이번 기능의 계층 배치

| 계층 | 구성 요소 | 책임 |
| --- | --- | --- |
| Domain | 변경 없음 | 비용·결정 규칙을 유지한다. |
| Application | 변경 없음 | 유스케이스와 DTO를 유지한다. |
| Infrastructure | 변경 없음(글꼴 자산을 추가하면 `public/` 정적 파일만 추가) | 외부 입출력을 유지한다. |
| Presentation | `styles/tokens.css`, 공통 틀 컴포넌트, 화면 컴포넌트와 CSS Modules, 차트 옵션의 색 참조 | 화면 표현과 상호작용을 바꾼다. |

### 주요 결정

| 결정 | 이유 | 비용 |
| --- | --- | --- |
| 디자인 방향은 '노선도 검토 흐름'으로 한다 | 사용자가 결정 페이지에서 선택했다(seed 7dd74afe). | 노선 표현을 메뉴와 단계 표시 밖으로 확장하지 않아야 한다. |
| 색은 `tokens.css` 변수로만 사용한다 | 기존 화면이 이미 토큰을 사용하므로, 토큰 교체만으로 27개 화면에 일관되게 적용할 수 있다. | 화면별 세부 조정은 CSS Module마다 필요하다. |
| 화면 코드는 presentation 계층만 수정한다 | 계산·승인 결과의 일치를 보존한다. | 계산 결과의 표현 순서를 바꿀 때 기존 DTO 범위 안에서만 바꾼다. |
| 검사용 `data-testid`는 `ux-spec.json`에 정한 이름만 추가한다 | 구현 전에 고정한 검사 계획과 일치시킨다. | 없음 |
| 디자인 작업의 되돌리기 기준은 git 커밋이다 | 저장소 용량(2,811MB)이 Design Autopilot 스냅숏 한도를 넘어, 사용자가 git 기준점을 선택했다(2026-10-05). | 자동 되돌리기 대신 git으로 복원한다. |

## Dependencies

### 시작 전 필요 사항

- [x] 디자인 방향 결정과 방향 계약(`.impeccable/surfaces/src-app-page-tsx.md`)
- [x] 화면 설계(`.design-autopilot/project/ux-spec.json`)와 검사 계획 초안(`acceptance.json`)
- [x] 이 계획의 사용자 승인(2026-10-05, 글꼴은 Pretendard 포함)

### 외부 의존성

- 새 런타임 패키지를 추가하지 않는다. 2026-10-05 사용자 승인으로 Pretendard(OFL) 글꼴 파일을 저장소에 포함한다.

## Test Strategy

**TDD 원칙**: 구조·접근성·상태 표시는 테스트를 먼저 작성하고, 시각 표현은 화면 캡처와 Design Autopilot 검사로 확인한다.

| 시험 유형 | 기준 | 목적 |
| --- | --- | --- |
| 단위 시험(Vitest, Testing Library) | 변경 컴포넌트의 구조·접근성 규칙 | 노선 메뉴의 현재 단계, 기준 안내판과 행동 묶음의 분리, 시작 화면, 결론 영역의 testid와 순서 |
| E2E(Playwright) | 기존 시나리오 전체 유지 | 기존 흐름이 깨지지 않는지 확인한다. `layout.spec.ts`의 배치 기준은 새 구성에 맞게 갱신한다. |
| Design Autopilot audit | 시나리오 5개, 화면 25개, 너비 3개 | 접근성(axe), 가로 넘침, 콘솔 오류, 핵심 과업 |
| Impeccable critique | 70% 이상 | 디자인 완성도 |

## Implementation Phases

### 1단계: 디자인 토큰과 공통 틀

**Goal**: 새 색·글자·간격 토큰과 노선 메뉴, 기준 안내판, 페이지 머리를 적용한다.
**Status**: Complete

#### RED

- [x] 시험 1.1: 노선 메뉴가 6개 단계를 순서 번호와 함께 표시하고, 현재 단계에 `aria-current="page"`와 노선 표시(`data-state="current"`)를 적용한다. 지나온 단계와 남은 단계를 구분한다.
  - 파일: `test/unit/presentation/components/nav-rail.test.tsx`
- [x] 시험 1.2: 문맥 막대가 기준 묶음(`context-basis`)과 행동 묶음(`context-actions`)을 분리해 표시한다.
  - 파일: `test/unit/presentation/components/context-bar.test.tsx`

#### GREEN

- [x] 작업 1.3: `tokens.css`를 새 팔레트(밝은·어두운·인쇄), 글자 크기 단계, 간격, 모서리, 빗금 상태 패턴으로 교체한다.
- [x] 작업 1.4: `nav-rail`, `app-shell`, `context-bar`, `page-header`를 방향 계약의 첫 화면 구성으로 바꾼다.

#### REFACTOR

- [x] 작업 1.5: 공통 틀의 중복 스타일을 정리하고, 1024px 미만 배치를 확인한다.

### 2단계: 검토 홈(시작 화면과 의사결정 요약)

**Goal**: 시작 화면과 결론 우선 요약 화면을 구현한다.
**Status**: Complete

#### RED

- [x] 시험 2.1: 시작 화면(`review-start`)이 3단계 안내, 새 검토 시작, 기존안 재검토, 저장 결과 승인 검토, 예시 보기를 제공한다.
- [x] 시험 2.2: 요약 화면이 결론(`decision-conclusion`)과 조건(`decision-conditions`)을 첫 행에, 핵심 지표(`decision-kpis`)를 그 아래에 표시한다.

#### GREEN

- [x] 작업 2.3: `review-home`, `decision-summary-screen`, `decision-card`, `kpi-strip`, `tipping-point-card`, `comparability-checklist`, `recommended-mix-panel`, 차트 2종을 새 배치로 바꾼다.

#### REFACTOR

- [x] 작업 2.4: 발표 보기와 검토 보기의 공통 배치를 정리한다.

### 3단계: 업무·조건과 대안 비교

**Goal**: 업무·조건, 모델 성능 비교, 모델/가격 목록, GPU 하드웨어 비교 화면에 새 체계를 적용한다.
**Status**: Complete

#### RED

- [x] 시험 3.1: 업무 입력 표(`workload-table`)와 모델 후보 영역(`model-candidates`)의 testid와 기존 접근성 이름을 확인한다.

#### GREEN

- [x] 작업 3.2: `workloads-screen`, `condition-table`, `model-performance-screen`, `catalog-screen`, `hardware-comparison-screen`과 ECharts 옵션의 색 참조를 바꾼다.

#### REFACTOR

- [x] 작업 3.3: 필터 막대와 표 머리의 공통 스타일을 정리한다.

### 4단계: 비용·개선

**Goal**: 업무별 조합, 전환 지점, 비용 절감 실험 화면에 새 체계를 적용한다.
**Status**: Complete

#### RED

- [x] 시험 4.1: 조합 행렬의 미산정·우위 아님·선택 칸이 색 외에 문구와 패턴 표지를 유지하는지 확인한다.

#### GREEN

- [x] 작업 4.2: `mix-builder`, `mix-matrix`, `mix-summary`, `crossover-*`, `experiments-*`, `experiment-*`를 바꾼다.

#### REFACTOR

- [x] 작업 4.3: 합계 패널과 근거 버튼의 공통 스타일을 정리한다.

### 5단계: 검토·승인, 실적, 관리 화면

**Goal**: 임원 요약, 보고서, 프로젝트·예산·실적·비교, 설정, 계정, 공유, 개인정보, 로그인, 찾을 수 없음 화면에 새 체계를 적용한다.
**Status**: Complete

#### RED

- [x] 시험 5.1: 임원 요약 용지(`brief-sheet`)와 인쇄 규칙(A4 1쪽, 밝은 배경)을 확인한다.

#### GREEN

- [x] 작업 5.2: `report-*`, `stored-report`, `budget-*`, 프로젝트·설정 화면의 CSS를 바꾼다.

#### REFACTOR

- [x] 작업 5.3: 관리 화면의 목록·빈 상태 표현을 통일한다.

### 6단계: 검사, 비평, 수정, 문서화

**Goal**: Design Autopilot 검사와 Impeccable critique를 통과하고, 완성 검토와 `DESIGN.md`를 마친다.
**Status**: Pending

- [ ] 작업 6.1: `DA lock-plan`(구현 전 실행), `DA audit`, Impeccable critique, `DA craft`
- [ ] 작업 6.2: 수정 라운드(최대 3회)와 `impeccable polish`
- [ ] 작업 6.3: 완성 검토 에이전트와 문서화 에이전트(`DESIGN.md`)
- [ ] 작업 6.4: 저장소 품질 명령 전체 실행과 `DA finalize`

#### 단계별 Quality Gate(모든 단계 공통)

- [ ] 시험을 먼저 작성하고 실패를 확인했다.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`, `pnpm test:coverage`가 통과한다.
- [ ] 변경 화면을 1920·1440·390 너비로 캡처해 확인했다.
- [ ] Clean Architecture: presentation 밖의 계층을 수정하지 않았다.
- [ ] 보안 문제가 없다(비밀 값 출력·커밋 없음).

마지막 단계에서 `pnpm test:e2e`, `pnpm check:static`, `pnpm build`, `pnpm audit --prod`를 추가로 실행한다. `pnpm test:e2e:platform`은 `.env.platform.local` 준비가 필요하므로, 준비되지 않으면 실행하지 못한 사실을 기록한다.

## Risk Assessment

| 위험 | 확률 | 영향 | 대응 |
| --- | --- | --- | --- |
| 기존 E2E의 배치 기준(`layout.spec.ts`)이 새 구성과 충돌한다 | 높음 | 중간 | 기준의 의도(가로 넘침 없음, 첫 화면 결론)를 유지하고 수치만 갱신한다. |
| 27개 화면의 CSS 변경 중 일부 화면을 놓친다 | 중간 | 중간 | 단계별로 화면 캡처 목록을 확인하고, audit 화면 목록으로 검사한다. |
| 어두운 테마와 인쇄의 대비가 떨어진다 | 중간 | 중간 | 토큰 대비를 `DA recipe-check`로 검증하고 인쇄 캡처를 확인한다. |
| 노선 표현이 장식으로 번진다 | 낮음 | 중간 | 방향 계약대로 메뉴와 단계 표시에만 사용한다. |

## Rollback Strategy

- 각 하위 단계를 커밋하므로, 단계별로 `git revert`할 수 있다.
- 디자인 작업 전 기준점은 HEAD `4902ed4`다(Design Autopilot 실행 `20261005-062238-d9e9`의 git 스냅숏).

## Progress Tracking

- 1단계: 100%
- 2단계: 100%
- 3단계: 100%
- 4단계: 100%
- 5단계: 100%
- 6단계: 0%

전체: 83%

## Notes & Learnings

- 2026-10-05: 저장소 용량 때문에 Design Autopilot의 폴더 복사 스냅숏 대신 git 커밋 기준점을 사용한다.
- 2026-10-05: 1단계에서 노선 메뉴, 기준 안내판, 페이지 머리, 새 토큰, Pretendard 글꼴을 적용했다. 단위 시험 5,221건과 정적 검사가 통과했다. 개발 서버는 127.0.0.1의 개발 자원 요청을 차단하므로, 화면 캡처는 localhost 주소로 실행한다.
- 2026-10-05: 2단계에서 기존 시험 '핵심 지표를 결론보다 먼저 표시한다'를 '결론·조건 판 다음에 핵심 지표'로 바꿨다. 사용자가 확인한 화면 구성(결론 문장과 핵심 금액 → 조건 → 근거)을 따른 변경이다. 필요 예산은 결론 판에 중복해 넣지 않고, 결론 판 바로 아래 지표 띠의 첫 칸을 강조해 표시한다.
- 2026-10-05: 금액·수량 표시는 고정폭 글꼴 대신 본문 글꼴의 표 숫자(`--font-num`)를 사용한다. 고정폭 글꼴은 실행 ID와 출처 식별자에만 사용한다.
- 2026-10-05: 이미지 생성 도구가 없어 Impeccable의 코드 우선 경로(code-led)로 구현한다.
- 2026-10-05: 3단계에서 업무·조건 화면의 공통 선택 상자 규칙(`.page button`)이 업무 입력 표의 참고값 적용 버튼까지 바꿔 글자가 세로로 줄바꿈되는 문제를 확인했다. 따라서 화면 규칙은 화면이 직접 그리는 컨트롤에만 적용하고, 적용 버튼은 최소 너비와 줄바꿈 금지를 사용한다. 또한 입력 칸의 세로 위치가 참고값 유무에 따라 달라지지 않도록 입력 묶음을 위쪽에 정렬했다. 차트 계열 6번(갈색)은 3번(주황)과 구분하기 어려워 분홍으로, 8번은 청록으로 바꿨다.
- 2026-10-05: 4단계에서 조합 행렬의 칸에 상태 표지(`data-state`: selected, unpriced, blocked, dominated)를 추가했다. 선택한 칸은 굵은 테두리와 '선택함', 미산정 칸은 빗금·점선 테두리와 '미산정', 조건 불충족 칸은 빗금과 사유, 우위를 잃은 칸은 점선 테두리와 '우위 아님'을 함께 표시한다. 업무 최저 칸의 왼쪽 4px 띠는 1px 초록 테두리와 '업무 최저' 표지로 바꿨다. 또한 비용 절감 실험 화면의 개선안 채택 영역에 판과 주 버튼 스타일을 적용하고, 실행 기록 문장은 본문 글꼴로 바꿨다.
- 2026-10-05: 5단계에서 임원 요약 용지에 `brief-sheet` 시험 식별자를 추가하고, 결론·필요 예산·절감액이 앞에 오는 순서를 시험으로 고정했다. 보고서 결론의 왼쪽 3px 상태 띠는 상태 표지의 문구와 바탕색으로 바꿨다. 넓은 화면에서 보고서 용지는 가운데 대신 본문 왼쪽 여백에 맞춘다. 공통 틀과 요약 화면에 남은 픽셀 글자 크기도 토큰으로 바꾸고, 최상위 마우스 오버 규칙은 정밀 포인터에서만 적용한다. 로그인 화면과 플랫폼 화면은 로컬에서 로그인 기능이 꺼져 있어 화면을 찾을 수 없음 상태로만 확인했다.
