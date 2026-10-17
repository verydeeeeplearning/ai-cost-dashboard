---
name: ACP Token Supply Chain Optimizer
description: 6단계 검토 흐름의 현재 단계와 결론, 필요 예산, 근거를 함께 보여 주는 내부 비용 검토 도구
colors:
  bg: "#f5f6f4"
  surface: "#ffffff"
  surface-2: "#f7f9f6"
  surface-3: "#edf2eb"
  ink: "#111713"
  ink-2: "#36463b"
  muted: "#59615b"
  line: "#dce1dc"
  line-strong: "#7d8e81"
  accent: "#046a38"
  accent-weak: "#eaf2e9"
  accent-ink: "#046a38"
  on-accent: "#ffffff"
  good: "#2f603e"
  good-ink: "#046a38"
  good-weak: "#eaf2e9"
  warn: "#a36500"
  warn-ink: "#7a4c00"
  warn-weak: "#fff3d6"
  crit: "#aa2825"
  crit-ink: "#aa2825"
  crit-weak: "#fff0ee"
  rail: "#ffffff"
  rail-2: "#edf2eb"
  on-rail: "#111713"
  rail-muted: "#59615b"
  rail-line: "#dce1dc"
  rail-route: "#046a38"
  rail-warn: "#7a4c00"
  hatch-ink: "rgb(83 91 102 / 22%)"
  series-1: "#046a38"
  series-2: "#0076a8"
  series-3: "#b75a0b"
  series-4: "#00807a"
  series-5: "#996cac"
  series-6: "#e6186c"
  series-7: "#747f00"
  series-8: "#0c8e72"
  series-9: "#958650"
  series-10: "#6b7280"
typography:
  conclusion:
    fontFamily: "Pretendard Variable, Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif"
    fontSize: "clamp(22px, 1.6vw, 30px)"
    fontWeight: 800
    lineHeight: 1.4
    letterSpacing: "-0.015em"
  kpi-figure:
    fontFamily: "Pretendard Variable, Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.01em"
    fontFeature: "'tnum' 1"
  headline:
    fontFamily: "Pretendard Variable, Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  figure:
    fontFamily: "Pretendard Variable, Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.01em"
    fontFeature: "'tnum' 1"
  title:
    fontFamily: "Pretendard Variable, Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 800
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Pretendard Variable, Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "'tnum' 1"
  body-sm:
    fontFamily: "Pretendard Variable, Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Pretendard Variable, Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 700
  caption:
    fontFamily: "Pretendard Variable, Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 500
rounded:
  sm: "5px"
  card: "8px"
  pill: "999px"
  circle: "50%"
spacing:
  page-gutter: "36px"
  page-gutter-md: "24px"
  page-gutter-sm: "20px"
  page-gutter-xs: "16px"
  grid-gap: "20px"
  grid-gap-md: "16px"
  card-padding: "18px 20px"
  nav-width: "240px"
  bar-height: "60px"
components:
  nav-rail:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.rail-muted}"
    width: "{spacing.nav-width}"
    padding: "22px 16px 18px"
  nav-station:
    textColor: "{colors.rail-muted}"
    typography: "{typography.body}"
    rounded: "{rounded.card}"
    height: "48px"
    padding: "6px 10px 6px 12px"
  nav-station-current:
    backgroundColor: "{colors.rail-2}"
    textColor: "{colors.on-rail}"
  nav-marker-done:
    backgroundColor: "{colors.rail-route}"
    textColor: "{colors.rail}"
    rounded: "{rounded.circle}"
    size: "30px"
  nav-marker-current:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-rail}"
    rounded: "{rounded.circle}"
    size: "30px"
  context-bar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    height: "{spacing.bar-height}"
  conclusion-panel:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.on-rail}"
    rounded: "{rounded.card}"
    padding: "28px 32px 30px"
  conclusion-status:
    backgroundColor: "{colors.accent-weak}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "3px 11px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "{spacing.card-padding}"
  kpi-tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    padding: "{spacing.card-padding}"
  kpi-tile-emphasis:
    backgroundColor: "{colors.accent-weak}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.kpi-figure}"
  evidence-button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    padding: "1px 8px"
  evidence-button-hover:
    textColor: "{colors.accent-ink}"
  kpi-action:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.sm}"
    height: "30px"
    padding: "3px 11px"
  next-step-link:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.on-rail}"
    typography: "{typography.title}"
    rounded: "{rounded.card}"
    width: "240px"
    padding: "12px 20px 14px"
  next-step-link-hover:
    backgroundColor: "{colors.rail-2}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "4px 6px"
  input-changed:
    backgroundColor: "{colors.accent-weak}"
    textColor: "{colors.ink}"
  page-header-toggle:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    height: "30px"
    padding: "3px 12px"
---

# ACP Token Supply Chain Optimizer 현재 시각 계약

2026-10-12 사용자가 [ACP 설계안](docs/design/acp-token-supply-chain-optimizer/README.md)의 구현을 지시했습니다. 현재 변경은 실제 통합 worktree의 로컬 구현이며 배포·실제 고객 연결·제품 간 자동 연동의 완료를 뜻하지 않습니다.

## 현재 적용 기준

- ACP Cost Intelligence와 같은 제품군의 밝은 메뉴·흰 분석 영역·녹색 강조·로컬 Pretendard를 사용합니다. 현재 값의 원본은 `src/presentation/styles/tokens.css`입니다.
- 브랜드 이름은 **ACP Token Supply Chain Optimizer**입니다. 좁은 화면은 ACP 표지와 전체 이름을 함께 읽을 수 있게 표시합니다. 새로운 고객·Deloitte 로고나 제휴 표현을 만들지 않습니다.
- Enterprise를 우선 고도화하고 Main에는 공통 브랜드·색·상단 도구·명시적 Light/Dark를 연결합니다. Main의 기존 계산 화면 구성과 직접 URL을 유지합니다.
- 오른쪽에는 알림·시작 안내·사용 가이드·테마 전환을 제공합니다. 알림은 현재 권한의 작업 조회이며 읽음·승인·실행 완료를 구분합니다. 고객 연결 준비나 실제 알림이 없는 상태를 완료·0으로 연출하지 않습니다.
- D02는 같은 평가의 비용·품질·필수 조건을 먼저, 공개 자료·가정·기록은 펼치는 상세로 제공합니다. X01은 같은 서버 기간·기준의 조합 비용·시간·의존성을 비교하고 기간별 자료가 없는 결과를 기간별 예산으로 만들어 그리지 않습니다.
- D01은 작업과 발생 이유, D03은 고정 대상·선택 이유·승인 유형, D04는 실제 적용 근거·관측·막힌 조건을 먼저 보여줍니다. S01~S11의 책임과 기존 링크는 보존합니다.
- 테마는 시스템 기본과 개인 브라우저 선택을 구분합니다. 명시적 다크 모드는 OS 설정과 관계없이 적용하고, 기존 ECharts는 현재 줌·선택·계산값을 보존해 색을 갱신합니다. 인쇄는 밝은 출력 기준을 사용합니다.
- 기본 본문은 16px, 설명·표는 의미에 맞는 크기를 사용합니다. 키보드·Escape·초점 복원과 320px·390px 배치를 확인합니다. 현재 접근성·운영 검증의 실제 범위는 [구현 기록](docs/operations/acp-ui-20261012/README.md)을 따릅니다.

흐름·헤더·색과 상태의 상세 계약은 [화면별 설계](docs/design/acp-token-supply-chain-optimizer/02-screen-design.md)와 [시각 체계](docs/design/acp-token-supply-chain-optimizer/03-visual-system-and-delivery.md)를 따릅니다. 과거 계산·저장·권한·합성·고정 근거를 보존합니다.

## 현재 기능 확장 계약과 상세 설계

**Status: Draft / 개정 2, 2026-10-13.** [Enterprise 범위 축소](docs/design/token-supply-chain-optimization/09-enterprise-scope-reduction.md)에 따라 이번 추가 설계의 minor 책임을 덜어냈습니다. [현재 전체 안내](docs/design/token-supply-chain-optimization/README.md)가 현재 범위입니다. 기존 ACP 시각·브랜드 계약과 Main/Enterprise 코드·URL·완료 기록은 유지합니다. 신규 구현·고객 연결·운영 적용 완료를 뜻하지 않습니다.

- **제품·정보 구조:** 공개 후보→회사 조건 preview/초안→D02 같은 조건의 적격성·총원가/필요 공급·현금→D03 고정 검토/선택/승인→적용 증거/D04 관측이 중심입니다. 핵심 책임은 9개이고, 연구 24Q/16F의 현재 지원 범위는 [제품 계약](docs/design/token-supply-chain-optimization/01-product-and-decision-contracts.md)에 구분합니다.
- **덜어낸 신규 책임:** 범용 DAG·H/A/M 개선곡선 solver·RAG 세부 튜닝·공급 scheduler·신규 minimax/정보가치/직종 최적화와 독립 검증 계획 플랫폼을 제외합니다. 검증 결과/정책은 후보 적격성, 구성 비용은 공통 원가, 선언 공급안은 관련 용량 비교로 통합합니다. 기존 X01의 조합·공유 root·한도·자원/필수 인력·명시적 승인 책임은 보존합니다.
- **표현·접근성:** 기존 셸·dialog·feedback·ECharts/SVG·정확한 표를 재사용합니다. G01/G02/G07/G09/G11/G12/G15는 7개 분석 목적이며 신규 차트 7개나 기능당 차트가 의무는 아닙니다. 전달은 요약, 변경은 영향 안건 목록입니다. [화면 계약](docs/design/token-supply-chain-optimization/02-screen-and-interaction-design.md)을 따릅니다. 핵심 원값·단위·분모·근거는 hover 없이 읽을 수 있어야 합니다.
- **자료·계산·권리:** 기존 WorkloadRequirementRevision/outcomes 명령·등록 결과·CI/gateway/FinOps 집계를 재사용합니다. 계약/자원/공수와 GPU·국내 비용은 해당 결정에만 추가합니다. trace가 없어도 같은 집단 비용/직접 joint를 확인할 수 있으면 계산하고 원인분해만 partial입니다. unknown/0·모든 시도·토큰 부분집합·credit·물리 칩/전력·FX·기간 원가/현금·scope/현재 권리·이력을 보호합니다. [데이터](docs/design/token-supply-chain-optimization/03-data-and-evidence-contracts.md)와 [계산](docs/design/token-supply-chain-optimization/04-decision-calculation-spec.md)이 상세 원본입니다.
- **서버·구현 이관:** 신규 HTTP 제안은 N01/N02/N06/N07 네 개이며 기존 strict model-costs와 job의 별도 version 축을 보존합니다. [API/저장](docs/design/token-supply-chain-optimization/05-api-storage-state-security.md)을 따릅니다. [추가 수용 기준](docs/design/token-supply-chain-optimization/07-delivery-traceability-acceptance.md)은 현재64planned/16retired이며 원80ID와 기존55/180/DWI 상태는 보존합니다. 실제 고객·유료 실행·DB·push/운영 변경은 활성화하지 않습니다.

## Responsive behavior — 현재 확장 설계

데스크톱은 조건·주 비교·다음 행동을 함께 제공하고, 좁은 화면은 문맥→판단 정보→명령 순으로 쌓습니다. 표는 명시적인 가로 탐색/열 선택 또는 동등한 항목 상세를 제공하고 정확한 값·상태·근거를 숨기지 않습니다. 복잡한 검토를 모바일에 맞춘다는 이유로 구성·분모·검증 범위를 삭제하지 않습니다. 키보드·320px/390px·테마·인쇄의 상세 검증은 [화면 12절](docs/design/token-supply-chain-optimization/02-screen-and-interaction-design.md#12-모바일키보드국제화인쇄)과 추가 수용 기준에 따릅니다. 이는 설계 목표이며 현재 브라우저 검증 통과를 선언하지 않습니다.

## 이전 Main 구성 기록

아래 본문은 ACP 고도화 전 Main의 구성·컴포넌트·기능 변경 기록입니다. 기존 동작의 참고 자료로 보존하며 남색·파랑·이전 간격 등 과거 시각 문구를 현재 구현의 색 계약으로 사용하지 않습니다. 변경 전 파일의 정확한 바이트는 `docs/operations/acp-ui-20261012/before-common/DESIGN.md`에 보존했습니다.


# AI Cost Dashboard Design

## Source of truth

- Status: Draft. 2026-10-01 사용자 요청에 따른 변경 설계다. 제품 코드의 구현 승인을 의미하지 않는다. 2026-10-05에 시각 체계 절(Overview~Do's and Don'ts)을 구현한 코드 기준으로 기록했다.
- Last refreshed: 2026-10-05
- Primary product surfaces: 업무·수요 정의, 모델·공급 대안 비교, 비용·개선 검토, 선택안 저장·예산 승인, 실적·변경 재검토.
- 상세 명세: [의사결정 흐름 변경 설계](docs/design/DESIGN_decision-workflow.md). 화면, 입력, 행동, 상태, 계산 일치, 권한, 호환성과 검증 기준은 이 문서를 따른다.
- 구현 이관: [실행 계획](docs/plans/PLAN_decision-workflow.md)과 [에이전트 인수인계](docs/HANDOFF_decision-workflow.md)를 따른다. 단계·테스트·완료 증거를 구체화한 문서이며, 작성 자체가 제품 구현이나 운영 반영 완료를 의미하지 않는다.
- 확정한 사용자 의도: 내부 검토에 사용한다. 데이터는 별도 유료 구매·조회·이용권 없이 확보할 수 있어야 한다. Artificial Analysis는 무료 내부 이용 범위에서 후보에 포함한다.
- 확인 기준: 앞선 브라우저 검토는 main `27d6eaa`의 로컬 번들 화면이고, 최초 설계의 소스 확인은 `85fce0f`다. 모델 최신화 후속 조사는 `ea2d2b6`까지의 코드를 확인했다. 2026-10-01에 OpenRouter·models.dev·Epoch 공개 응답도 조회했다. 운영 DB의 실제 모델 목록과 예약 작업 실행 여부는 이번 조사에서 확인하지 않았다.
- 모델 최신화 상세: [상세 설계 19절](docs/design/DESIGN_decision-workflow.md#19-모델-최신화와-지속-갱신)을 따른다. 현재 고정 목록 34개와 성능 대응표의 한계를 해소하며, 신규 모델 발견·등록·성능 연결·가격 연결·화면 반영을 각각 검증한다.
- Evidence reviewed: 현재 화면과 상태 저장소, ScenarioInput, 플랫폼 저장·계산·승인 경로, 디자인 토큰, HANDOVER, 2B·2C·2C-H·2D 계획, 아시아 GPU 가격 계획이다. 상세 설계의 근거 표에 파일을 기록한다.
- 시각 체계의 원본: `src/presentation/styles/tokens.css`의 토큰과 공통 틀 컴포넌트(`nav-rail`, `app-shell`, `context-bar`, `page-header`, `summary-card`, `dashboard-grid`, `kpi-strip`, `status-icon`, `decision-card`, `decision-summary-screen`)의 CSS다. 문서의 값과 코드가 다르면 코드를 기준으로 이 문서를 고친다. 기계 판독용 보조 자료는 `.impeccable/design.json`이다.
- 문서 우선순위: 사용자 지시 → 본 문서의 확정 조건 → 상세 설계의 제안이다. 기존 계획의 승인·완료·운영 기록을 소급해서 변경하지 않는다.
- 원본 문서의 역할: Deloitte 관련 원문과 원본 엑셀은 참고자료다. 원본의 화면·분류·가격·기업 규모를 제품의 고정 요구사항으로 해석하지 않는다.

## Brand

- Personality: 비용과 조건을 설명할 수 있는 차분한 내부 업무 도구다.
- Trust signals: 대상, 기준안, 기간·통화·비용 범위, 자료 확인일, 가정·측정의 구분, 저장·승인 상태를 표시한다.
- Avoid: 근거 없는 종합 점수, 보장하는 투자 수익, 확보하지 않은 공급 용량, 추정 절감액의 실적 표현, 확인되지 않은 법률·보안 적합 판정.
- 제품명: 기존 ‘AI 비용 의사결정 대시보드’를 유지한다. 새 로고는 만들지 않는다. 시각 체계는 2026-10 디자인 개편(디자인 1~5단계)에서 교체했으며, 아래 Overview~Do's and Don'ts 절이 현재 체계를 기록한다.

## Product goals

제품의 중심 질문은 ‘이 업무를 필요한 품질·속도·데이터 조건으로 처리하려면 어떤 모델과 공급 방식을 선택하고, 얼마의 예산을 확보해야 하는가’다. 같은 검토안에서 업무 조건, 공급 대안, 계산 결과와 승인 근거를 연결한다. 사용자가 중간 단계로 이동할 수 있게 하되, 어떤 입력과 결과를 보고 있는지 유지한다.

| 판단 영역        | 제공할 결과                                               | 판단의 한계                                                           |
| ---------------- | --------------------------------------------------------- | --------------------------------------------------------------------- |
| 업무별 예산·비용 | 같은 수요의 예상 비용, 기준안 차이, 예산 대비 실적        | 업무 성과와 효과 검증 자료가 없으면 추가 투자 수익을 확정하지 않는다. |
| 모델·공급 계획   | 요구 조건에 맞는 후보, 공급업체·지역·요금 조건, 필요 자원 | 공개 성능을 사내 처리량·가용 용량 보장으로 표시하지 않는다.           |
| 선택·검토·승인   | 선택 이유, 미확정 조건, 불변 계산 기록과 승인 예산        | 계약 단가 관리와 계약서·보안 심사 기능을 구분한다.                    |

- Goals: 무료 출처에서 최신 모델 후보를 지속적으로 반영한다. 반복 입력을 줄인다. 선택한 모델·가격·개선 설정과 보고·승인 금액을 일치시킨다. 과거 판단을 재현한다. 다음 행동을 찾을 수 있게 한다.
- Non-goals: 실시간 요청 라우팅, 자동 용량 구매·투자 배분, 법률 적합성 보장, 새 결재선·승인 대기함·알림, 모든 공급업체 포괄, 유료 벤치마크 수집, 공개 서비스 판매.
- Success signals: 최초 기준안 작성, 후보 변경 이유 설명, 고정된 승인 대상 확인의 3개 과제를 수행한다. 목표 시간과 성공률은 사용자 검증 뒤 정한다.

## Personas and jobs

| 역할                       | 기본 진입                     | 완료 조건                                |
| -------------------------- | ----------------------------- | ---------------------------------------- |
| 사내 AI 기획자·현업 담당자 | 새 검토의 업무·조건           | 조직의 기준안과 미확정 가정을 설명한다.  |
| AI 플랫폼·기술 검토자      | 전달받은 시나리오의 대안 비교 | 후보의 적용 조건과 검증 범위를 설명한다. |
| 재무·FinOps 담당자         | 기존 안의 변경 또는 실적      | 비용 차이와 예산 수정 근거를 설명한다.   |
| 사업부장·예산 승인자       | 고정된 계산 실행의 임원 요약  | 승인 대상·금액·조건을 확인한다.          |
| 구매·보안 검토자           | 선택 후보의 조건·근거         | 확인한 범위와 미확인 항목을 구분한다.    |
| 데이터 관리자              | 기존 관리 화면                | 자료의 버전과 준비 상태를 제공한다.      |

페르소나는 작업 안내 기준이며 새로운 권한 역할이 아니다. 현재 조회자·편집자·예산 승인자·조직 관리자·가격 발행자·플랫폼 관리자의 권한을 유지한다. 자기 작성안의 승인을 금지하는 직무 분리 규칙은 현재 구현에 없으므로 강제된다고 설명하지 않는다.

## Information architecture

| 순서 | 메뉴      | 대표 경로와 포함 화면                                   | 주 행동                          |
| ---- | --------- | ------------------------------------------------------- | -------------------------------- |
| 1    | 검토 홈   | `/`, 기존 프로젝트 목록 연결                            | 새 조건 작성 또는 변경 영향 확인 |
| 2    | 업무·조건 | 신규 `/workloads`, 기존 ConditionTable 재사용           | 조건 확인 후 후보 비교           |
| 3    | 대안 비교 | `/models`, `/catalog`, 필요한 경우 `/hardware`          | 후보 비교와 선택안 적용          |
| 4    | 비용·개선 | `/mix`, `/crossover`, `/experiments`                    | 비용 비교와 개선안 채택          |
| 5    | 검토·승인 | `/report/brief`, `/report`, 고정 실행 보고서, 비교·예산 | 저장 결과 확인과 예산 승인       |
| 6    | 실적·변경 | 프로젝트별 실적과 모델·가격 갱신 비교                   | 새 비교안으로 재검토             |

프로젝트 목록은 공통 선택과 검토 홈에서 접근한다. 계정·조직·감사·자료 발행은 관리 영역을 유지한다. 기존 경로와 공유 주소는 보존하며 메뉴 변경을 URL 삭제로 처리하지 않는다.

보조 메뉴의 이름은 '분석 도구'다. 주 메뉴와 기본 경로가 같은 의사결정 요약·업무별 조합·모델 성능 비교의 중복 링크를 제외하고, 전환 지점·GPU 하드웨어 비교·비용 절감 실험·모델/가격 목록·보고서를 제공한다. 현재 조직 이름은 문맥이며 분석 도구는 기능의 구분이다. 기존 직접 주소와 저장·공유 입력은 그대로 사용할 수 있다.

공통 문맥은 조직·프로젝트, 시나리오, 대상 업무, 기간·통화, 저장 상태다. 비교 기준은 해당 화면에 항상 표시한다. 현재와 같은 조건으로 계산하는 기준 조합과 고정된 과거 실행·승인 예산을 구분한다. 실행 ID와 가격·성능·환율 버전의 상세는 근거 패널에서 확인한다.

정보는 대상·기준·상태 → 필요한 입력 또는 판단 결과 → 비교 근거 → 미확인 항목 → 다음 행동 순서로 제시한다. 신규 검토에는 빈 입력을 표시하고, 예시는 명시적으로 선택한 경우에만 표시한다. 수요만 정한 단계에서는 임시 선택·기준안을 만들지 않고 후보 비용을 탐색한다. 업무별 선택과 최초 기준 조합을 명시한 뒤 전체 견적을 계산한다. 기존 저장 주소와 고정 실행 주소는 해당 안을 바로 연다.

## Design principles

1. 업무 조건을 후보와 비용 판단보다 먼저 정의한다.
2. 같은 업무·모델·공급 경로·가격 조건을 다음 화면에서도 유지한다.
3. 후보 선택, 시나리오 적용, 개선안 채택, 서버 저장, 예산 승인을 구분한다.
4. 미산정·미확인·자료 없음과 실제 0을 구분한다.
5. 비교 기준·기간·비용 범위가 다르면 금액 차이와 함께 조건 차이를 설명한다.
6. 공개 벤치마크, 공급업체 설명, 사용자 가정, 사내 측정을 구분한다.
7. 기존 개정본·계산 실행·승인 예산·발행 스냅숏을 변경하지 않는다.
8. 기술 상세는 필요한 선택에 연결하고, 모든 사용자에게 강제하지 않는다.
9. 검토·전달·승인에서 동일한 고정 실행 ID를 유지한다.
10. 무료 자료가 없으면 판단 한계와 필요한 입력을 표시한다.
11. 모델 출시일, 자료 조회일, 가격 확인일, 성능 평가일, 발행일을 구분한다. 최근에 수집한 기존 모델 목록을 전체 시장의 최신 목록으로 표시하지 않는다.
12. 모델 목록은 성능 점수·가격이 모두 있는 모델의 교집합으로 제한하지 않는다. 누락 자료와 견적 적용 가능 여부를 별도로 표시한다. 오래된 모델의 사용 가능 여부는 공급 경로별 근거로 확인한다.

Tradeoffs: 신규 사용자는 입력을 먼저 확인하고, 숙련 사용자는 기존 표와 상세 경로로 바로 이동한다. 기능을 한 화면에 모으는 대신 화면 간 문맥을 유지한다. 근거 없는 단일 품질·위험 점수를 만들지 않는다.

## Overview

**Creative North Star: "단계 표시형 검토 화면"**

이 시각 체계는 6단계 검토 흐름에서 사용자가 현재 어느 단계에 있는지, 다음 단계가 무엇인지를 항상 표시한다. 디자인 참고 자료는 서울 지하철 노선도와 역 안내 표지이며, 참고한 요소는 깊은 남색 판, 원형 단계 표시, 둥근 굵은 연결선, 굵은 한글 이름표다. 따라서 왼쪽 메뉴는 6개 단계를 세로 목록과 연결선으로 표시하고, 완료한 구간은 밝은 파랑으로 칠한다. 반면 단계 표시 원과 연결선은 왼쪽 메뉴와 다음 단계 링크에만 사용하고, 본문의 장식으로 확장하지 않는다.

본문은 결론과 근거의 위계를 구분한다. 먼저 본문 첫 행의 남색 결론 패널(7열)과 조건 패널(5열)이 결론 문장, 업무별 선택, 결론이 달라지는 조건을 표시한다. 다음으로 핵심 지표 영역이 필요 예산을 가장 큰 숫자로 표시한다. 마지막으로 차트, 가정별 범위, 기간별 표는 흰 카드가 아니라 회청색 바탕 위의 굵은 윗선으로 나눈 근거 구역에 둔다. 같은 무게의 흰 카드를 반복해서 나열하는 배치는 사용하지 않는다.

정보 밀도는 1920×1080 회의 화면을 기준으로 정한다. 금액은 표 숫자로 정렬하고, 상태는 색, 기호, 문구를 함께 사용한다. 또한 값을 산정하지 못한 칸은 빗금으로, 저장한 기준값과 다르게 입력한 칸은 강조색 고리로 표시한다.

**Key Characteristics:**
- 깊은 남색 왼쪽 메뉴(232px)와 6개 단계 표시 원, 현재 단계의 흰 테두리 원
- 흰 본문 판과 옅은 회청색 바탕, 선택 강조색 파랑 1개
- 12열 격자에 맞춘 7/5 첫 행과 3·2·2·2·3 핵심 지표 영역
- 굵은 윗선(2px)으로 나눈 근거 구역
- 색, SVG 기호, 문구를 함께 사용하는 상태 표시, 빗금과 변경 값 고리
- Pretendard Variable 단일 글꼴과 표 숫자

## Colors

색 구성은 회청색 중립색, 깊은 남색 메뉴 색, 선택 강조색 파랑 1개, 상태색 3종, 그래프 계열색 10개로 이루어진다. 밝은 테마, 어두운 테마, 인쇄의 3가지 값 묶음이 있으며, 앞부분의 토큰 값은 밝은 테마 기준이다. 어두운 테마는 `prefers-color-scheme: dark`에서 `data-theme='light'`가 아닌 경우에 적용하고, 인쇄는 어두운 설정에서도 밝은 테마 값과 흰 바탕을 사용한다. 두 테마와 인쇄의 전체 값은 `.impeccable/design.json`의 `colorMeta`와 `tokens.css`에 있다.

### Primary
- **선택 강조 파랑** (`accent`): 선택한 칸, 현재 단계 원의 채움, 카드 제목 앞의 점, 초점 표시, 변경 값 고리, 체크박스와 캐럿에 사용한다. 연한 바탕(`accent-weak`)은 필요 예산 칸과 선택한 칸에, 진한 글자색(`accent-ink`)은 링크와 강조 숫자에 사용한다.

### Secondary
- **메뉴 남색** (`rail`, `rail-2`): 왼쪽 메뉴, 결론 패널, 다음 단계 링크의 바탕이다. `rail-2`는 현재 단계 항목과 hover 바탕이다. 메뉴 글자(`on-rail`, `rail-muted`)는 메뉴 바탕 위에서 명암비 7:1 이상이다.
- **완료 구간 파랑** (`rail-route`): 완료한 단계의 원과 연결선, 메뉴 안 초점 표시, 다음 단계 링크의 번호 원 테두리에 사용한다. 남색 바탕 위에서만 사용한다.
- **남색 위 경고 글자** (`rail-warn`): 결론 패널 안의 조건부 결론 표지와 조건 문구에 사용한다.

### Tertiary
- **상태색** (`good`, `warn`, `crit`와 각 `-ink`, `-weak`): 충족·감소, 확인 필요, 불충족·증가를 표시한다. 글자에는 `-ink` 값을, 바탕에는 `-weak` 값을 사용하며, 항상 기호와 문구를 함께 표시한다.
- **그래프 계열색** (`series-1`~`series-10`): 흰 바탕 위에서 3:1 이상이다. 일반 그래프는 1~5번을 사용하고, 하드웨어 10종을 비교하는 그래프만 6~10번을 추가로 사용한다.

### Neutral
- **회청색 바탕** (`bg`): 페이지 바탕이며, 근거 구역은 이 바탕 위에 카드 없이 놓인다.
- **흰 판** (`surface`), **옅은 판** (`surface-2`, `surface-3`): 카드, 문맥 막대, 입력 칸과 비활성 칸의 바탕이다.
- **글자색** (`ink`, `ink-2`, `muted`): 본문, 보조 문구, 이름표다. `muted`는 모든 바탕 위에서 4.5:1 이상이다.
- **선** (`line`, `line-strong`): 카드 테두리와 표 행 구분선은 `line`, 표 머리 아래선과 입력 테두리는 `line-strong`을 사용한다.
- **빗금색** (`hatch-ink`): 135도 1px 선과 7px 간격의 빗금(`--hatch`)을 만든다.

### Named Rules
**The One Accent Rule.** 선택 강조색은 파랑 1개다. 그래프 계열색을 선택 표시나 버튼에 사용하지 않는다.

**The Navy Means Frame Rule.** 남색 판은 왼쪽 메뉴, 결론 패널, 다음 단계 링크에만 사용한다. 남색 판 안에서는 `--ink`, `--ink-2`, `--warn-ink` 같은 글자 토큰을 남색용 값으로 다시 지정해 사용한다.

**The Color Is Never Alone Rule.** 상태는 색과 함께 SVG 기호와 문구로 구분한다. 비교할 수 없는 칸은 빗금을 추가한다.

## Typography

**Display Font:** Pretendard Variable (자체 제공, `src/app/fonts`, SIL OFL; 대체 글꼴은 Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui)
**Body Font:** 같은 Pretendard Variable
**Label/Mono Font:** ui-monospace 계열. 실행 ID와 출처 식별자에만 사용한다.

**Character:** 글꼴 1개를 굵기 차이(400·600·700·800)로 구분한다. 본문 전체에 표 숫자(`'tnum' 1`)를 적용해 금액 열의 자리를 맞추고, `word-break: keep-all`로 한국어 낱말을 나누지 않는다.

### Hierarchy
- **Conclusion** (800, `clamp(22px, 1.6vw, 30px)`, 1.4): 결론 패널의 결론 문장이다. 본문에서 가장 큰 글자이며, 최대 폭은 34em이다.
- **KPI figure** (800, 36px, 1.2): 핵심 지표 영역의 필요 예산 칸에만 사용한다.
- **Headline** (800, 28px, 1.25, -0.02em): 화면 제목이다. 480px 이하에서는 22px로 줄인다. 다른 핵심 지표 칸의 금액도 같은 28px을 사용한다.
- **Title** (800, 18px, -0.01em): 카드와 근거 구역의 제목이다. 앞에 10px 강조색 점을 둔다. 결론 패널의 업무별 배포 방식과 다음 단계 링크의 단계 이름도 18px 800이다.
- **Body** (400, 16px, 1.6): 기본 본문이다. 화면 설명은 72ch 이하로 둔다.
- **Body small** (400, 14px, 1.6): 카드 안 문단, 표, 입력 이름이다.
- **Label** (700, 13px): 핵심 지표 이름, 표 머리, 상태 표지, 버튼 문구다.
- **Caption** (600, 12px, 1.4): 문맥 막대의 항목 이름처럼 가장 작은 이름표다.

### Named Rules
**The Title Above Label Rule.** 카드·구역 제목(18px 800)은 입력 이름과 표 머리(13~14px)보다 한 단계 이상 커야 한다. 제목과 입력 이름을 같은 크기로 두지 않는다.

**The Mono For Identifiers Rule.** 고정폭 글꼴은 실행 ID와 출처 식별자에만 사용한다. 금액과 수량은 본문 글꼴의 표 숫자로 표시한다.

## Layout

공통 틀은 2열이다. 왼쪽 메뉴 열(232px)은 문서 끝까지 남색으로 이어지고, 메뉴는 화면 위쪽에 고정한다. 오른쪽 열은 위쪽에 고정한 문맥 막대(최소 60px)와 본문으로 구성한다. 문맥 막대의 실제 높이는 `use-bar-offset.ts`가 측정해 `--bar-offset`에 반영하므로, 막대 아래에 고정하는 영역은 이 값을 사용해야 한다.

본문은 12열 격자를 기준으로 정렬한다. 예를 들어 검토 홈의 첫 행은 결론 패널 7열과 조건 패널 5열이며, 바로 아래 핵심 지표 영역은 3·2·2·2·3열로 나누어 세 번째 칸의 오른쪽 경계가 7/5 경계와 일치한다. 또한 근거 구역은 36px 간격으로 쌓고, 구역 안의 2열 배치는 40px 열 간격을 사용한다. 본문 여백은 위 28px, 좌우 `page-gutter`, 아래 72px이다.

반응형 값은 토큰으로 변경한다. 먼저 1439px 이하에서는 좌우 여백을 24px, 격자 간격을 16px로 줄인다. 다음으로 1279px 이하에서는 7/5 첫 행과 2열 행을 1열로 바꾸고, 핵심 지표 영역을 3열로 바꾼다. 또한 1023px 이하에서는 왼쪽 메뉴를 본문 위의 가로 영역으로 옮기고, 단계는 연결선 없는 가로 목록으로 표시하며, 좌우 여백은 20px이다. 마지막으로 720px 이하에서는 핵심 지표 영역을 2열로, 480px 이하에서는 1열로 바꾸고 좌우 여백을 16px로 줄인다.

640px 이하에서는 기간별 표와 가정 표를 가로로 스크롤하지 않고, 행마다 열 이름(`data-label`)을 붙여 세로로 쌓는다. 따라서 금액 열이 화면 밖에 숨지 않는다. 인쇄에서는 왼쪽 메뉴를 숨기고, 본문은 A4 용지와 14mm 여백 안의 전체 폭을 사용한다. 세로 스크롤 막대가 나타나도 입력 칸의 가로 위치가 변하지 않도록 `scrollbar-gutter: stable`을 적용한다.

검증 해상도는 1920×1080, 2560×1440, 1440×900, 1536×864, 390×844다. 데스크톱의 작성·검토를 우선하고, 모바일에서는 결과 확인과 기본 입력·행동을 제공한다. 1024px 미만에서는 업무 영역과 현재 단계를 먼저 표시하고, 390px에서는 주 행동과 상태를 가로 스크롤 없이 확인할 수 있어야 한다. 임원 요약의 인쇄는 A4 1쪽을 검증하고, 중요한 미확인 조건을 공간 때문에 삭제하지 않는다.

## Elevation & Depth

이 체계는 평면 판과 옅은 그림자를 함께 사용한다. 대부분의 판은 1px 테두리와 매우 옅은 남색 그림자(`--shadow-1`)를 사용하고, 결론 패널과 일부 화면의 주요 판만 한 단계 진한 그림자(`--shadow-2`)를 사용한다. 근거 구역은 그림자와 테두리 없이 굵은 윗선만 사용하므로, 판과 구역의 위계가 그림자 유무로 구분된다. 인쇄에서는 두 그림자를 모두 제거한다.

### Shadow Vocabulary
- **기본 판** (`box-shadow: 0 1px 2px rgb(11 42 79 / 6%), 0 1px 3px rgb(11 42 79 / 4%)`): 카드, 핵심 지표 영역, 문맥 막대, 다음 단계 링크에 사용한다.
- **주요 판** (`box-shadow: 0 4px 16px rgb(11 42 79 / 10%), 0 1px 3px rgb(11 42 79 / 6%)`): 결론 패널처럼 화면에서 가장 먼저 읽는 판에만 사용한다.
- 어두운 테마에서는 각각 `0 1px 2px rgb(0 0 0 / 30%)`, `0 6px 20px rgb(0 0 0 / 40%)`를 사용한다.

### Named Rules
**The Ledger Below Rule.** 결론, 핵심 지표, 추천 조합 아래의 근거 영역(차트, 범위, 표)은 카드 테두리와 그림자를 제거하고 2px `ink` 윗선으로 나눈다.

## Shapes

모서리는 3단계다. 카드, 패널, 핵심 지표 영역, 메뉴의 단계 항목, 다음 단계 링크는 10px(`card`), 입력 칸, 선택 상자, 근거 버튼, 작은 링크는 6px(`sm`), 결론 상태 표지와 화면 설명 버튼은 완전한 둥근 모양(`pill`)을 사용한다. 단계 표시 원은 원형이며, 메뉴의 단계 사이 연결선은 4px 폭과 2px 둥근 끝을 사용한다.

묶은 행은 행 전체를 판 하나로 두고, 칸 사이를 행 바탕의 1px 선(`gap: 1px`, 바탕 `line`)으로 나눈다. 예를 들어 핵심 지표 영역과 추천 조합·절감 기회 패널이 이 방식을 사용한다. 따라서 칸마다 모서리와 그림자를 반복하지 않는다.

## Components

### Navigation (왼쪽 단계 메뉴)
- **Style:** 남색(`rail`) 바탕, 안쪽 여백 22px 16px 18px, 항목 간격 22px이다. 위에서부터 제품명(18px 800), 조직 선택, 6개 검토 단계, 접을 수 있는 '분석 도구' 목록, 아래쪽의 관리 링크 순서로 배치한다.
- **단계 항목:** 최소 높이 48px, 16px 600이다. 30px 원 안에 단계 번호를 표시하고, 원 사이는 4px 연결선으로 잇는다.
- **States:** 남은 단계는 `rail-line` 테두리 원과 `rail-muted` 글자다. 완료한 단계는 `rail-route`로 채운 원과 `rail-route` 연결선이다. 현재 단계는 `rail-2` 바탕과 800 굵기이며, 원은 4px 흰 테두리, `accent` 채움, 35% `rail-route` 바깥 테두리를 사용한다. hover는 `rail-2` 바탕이고, 초점 표시는 `rail-route` 색이다.
- **보조 목록:** 분석 도구와 관리 링크는 14px, 최소 높이 36px, 16px 선 아이콘(1.4 선 굵기)이다. 현재 링크는 `rail-2` 바탕과 700 굵기다.
- **관리 묶음:** 로그인한 경우에만 '저장과 승인'과 '관리' 묶음 제목을 표시한다. 로그인하지 않으면 묶음 제목 없이 '개인정보 처리 안내' 링크만 표시한다.
- **Mobile:** 1023px 이하에서는 가로 영역이 되고, 단계는 26px 원과 최소 44px 높이의 가로 목록이다. 연결선과 현재 단계의 바깥 테두리는 표시하지 않는다. 묶음 제목은 왼쪽 1px `rail-line` 구분선과 12px 600 글자로 표시해 누를 수 있는 항목과 구분한다. 또한 '분석 도구'를 펼치면 목록이 한 줄 전체를 사용하므로, 뒤의 링크는 다음 줄 왼쪽에서 시작한다.

### Context bar (기준 정보 막대)
- 흰 바탕, 아래 1px 선, 기본 그림자, 화면 위쪽 고정이다. 왼쪽은 기준정보, 견적 방식, 가격 상태, 단가 조건, 통화, 실행 ID 항목이며, 각 항목은 12px 이름표 아래 14px 700 값을 두고 1px 세로선으로 나눈다. 실행 ID는 고정폭 13px 500이다. 오른쪽은 막대 끝의 한 묶음(`.trail`)이며, 저장·공유·내보내기 버튼, 프로젝트 저장, 계정 영역(고정 폭 64px) 순서로 8px 간격을 둔다. 묶음이 항목과 한 줄에 들어가지 않으면 묶음 전체가 다음 줄로 내려가고 오른쪽 정렬을 유지하므로, 로그인 버튼은 항상 묶음의 오른쪽 끝에 있다. 720px 이하에서 묶음은 전체 폭을 사용하고 저장·공유 버튼은 한 줄 가로 스크롤이다.

### Summary basis (요약 화면의 계산 기준)
- 추천 조합이 현재 선택 조합보다 저렴하면 요약 화면의 결론, 필요 예산, 차트, 표, 근거는 추천 조합 기준(미확정)으로 계산한다. 보고서·저장·승인은 현재 선택 조합 기준이다.
- **기준 안내:** 결론 판 위의 한 줄 안내이며, 1px `accent` 테두리, `accent-weak` 바탕, 6px 모서리, 600 굵기다. 보고서·승인 기준인 현재 선택 조합의 누적 비용과 차이를 함께 표시한다. 기준이 하나뿐이면 내용 없이 영역만 유지한다.
- **표시 기준 분할 버튼:** '추천 조합·선택 조합' 2개 버튼이며, 검토·발표 보기 전환과 같은 분할 버튼 형식(`aria-pressed`)이다. 화면의 계산 기준만 바꾸고 시나리오를 바꾸지 않는다. 시나리오를 바꾸는 행동은 추천 조합 패널의 '추천 조합으로 바꾸기' 1개이며, 되돌리기는 적용 전 시나리오와 표시 기준을 복원한다.
- **발표 보기:** 결론 아래에 승인 대상(업무별 배포 방식), 필요 예산과 가정 범위, 결론이 달라지는 조건의 3구역을 둔다. 추천 조합 기준이면 업무 목록 이름을 '추천 조합(미확정)'으로 바꾸고, 승인 기준(현재 선택 조합) 금액을 필요 예산과 같은 크기로 병기하며, 실행 ID는 승인 기준의 ID를 표시한다. 기준안 대비 차이는 실적과 연결하지 않은 예상 비용 차이이므로 필요 예산보다 작게 표시한다.

### Page header
- 화면 제목(28px 800)과 화면 설명 버튼을 한 줄에 둔다. 설명 버튼은 둥근 모양, 최소 높이 30px, 13px 600이며, 연 상태는 `accent-weak` 바탕이다. 연 설명은 제목 아래 72ch 이하 한 단으로 표시한다.

### Conclusion panel (결론 패널)
- **Style:** 남색 바탕, 10px 모서리, 28px 32px 30px 여백, 주요 판 그림자다. 720px 이하에서는 여백을 20px로 줄인다.
- **내용:** 위에서부터 결론 상태 표지, 결론 문장, 업무별 선택 2열 목록, 조건 목록을 둔다. 업무별 선택 목록은 위아래 1px 선 사이에 업무 이름(13px 600)과 배포 방식(18px 800)을 둔다.
- **결론 상태 표지:** 둥근 표지, 13px 700이다. 확정 결론은 `accent-weak` 바탕, 조건부 결론은 투명 바탕과 경고 글자색 테두리, 비교 전용은 `surface-2` 바탕이다. 이 표지는 데이터 상태를 표시하며, 장식용 소제목이 아니다.

### Cards / Containers
- **Corner Style:** 10px.
- **Background:** 흰 판(`surface`).
- **Shadow Strategy:** 기본 판 그림자.
- **Border:** 1px `line`.
- **Internal Padding:** 18px 20px, 내부 요소 간격 8px.
- **제목:** 18px 800 제목 앞에 10px `accent` 채운 점을 둔다. 채운 점은 제목 표시에만 사용하고, 빈 고리는 사용하지 않는다.
- **하위 구획:** 위 1px 선과 10px 위 여백으로 구분한다.

### KPI strip (핵심 지표 영역)
- 12열 격자의 판 하나이며, 칸은 3·2·2·2·3열이고 1px 선으로 나눈다. 칸은 13px 700 이름, 28px 800 금액, 13px 설명, 행동 버튼 순서로 쌓는다.
- 첫 칸(필요 예산)은 `accent-weak` 바탕, `accent-ink` 글자, 36px 금액으로 강조한다. 추천 조합 기준이면 이름 아래에 1px `accent` 테두리의 둥근 표지('추천 조합 기준 · 미확정')를 둔다. 기준안 대비 차이 칸은 예상 차이이므로 금액을 `ink`로 표시하고 성과색으로 강조하지 않는다. 산정하지 못한 칸(예를 들어 예산 미입력)은 22px 700 `muted` 문구와 빗금 바탕을 사용한다. 증감은 `good-ink`와 `crit-ink`에 부호와 문구를 함께 표시한다.
- 행동 버튼은 1px `accent` 테두리, 흰 바탕, 6px 모서리, 최소 높이 30px(720px 이하 44px)이다.

### Evidence button (근거 버튼)
- 각 금액 옆에 두는 주 행동이다. 1px `line-strong` 테두리, 흰 바탕, `ink-2` 글자, 13px, 6px 모서리이며, hover에서 테두리와 글자가 강조색으로 바뀐다. 720px 이하에서는 최소 44×44px이다.

### Inputs / Fields
- **Style:** 1px `line-strong` 테두리, 흰 바탕, 6px 모서리, 13px 표 숫자다. 칸보다 긴 값은 말줄임표로 표시한다.
- **Select:** 브라우저 기본 표시 대신 `muted` 색 1.6px 선의 펼침 표시(`--select-chevron`)를 오른쪽 10px에 둔다. 체크박스와 라디오는 `accent-color: accent`다.
- **사용자 입력:** 사용자가 입력한 칸은 `accent` 테두리와 `accent-weak` 바탕이다. 저장한 기준값과 다른 칸은 변경 값 고리(`--changed-ring`: 2px `surface` 간격과 2px `accent` 고리)를 추가하고, 칸 아래에 기준값과 되돌리기 버튼을 표시한다. 신규 초안의 빈 칸에는 고리를 표시하지 않는다.
- **Focus:** 3px `accent` 외곽선과 2px 간격이다. 변경 값 고리가 있는 칸은 외곽선 간격을 5px로 늘려 두 표시가 겹치지 않게 한다.
- **Error:** `aria-invalid` 칸은 `crit` 테두리를 사용하고, 오류 문구를 입력과 연결한다.

### Status icon (상태 기호)
- 16×16 SVG 5종(확인 필요 삼각형, 미산정 원 안 물음표, 적용 불가 원 안 가로선, 충족 체크, 불충족 X)이다. 선 굵기 1.75, 둥근 끝, 글자 높이(1em)이며, 색은 글자색을 따른다. 기호 옆 문구가 같은 뜻을 전달하므로 보조 기술에는 숨긴다.
- 색 원 위에 흰 기호를 그릴 때는 같은 모양의 `--icon-ok-on`, `--icon-warn-on`, `--icon-fail-on`을 사용한다.

### Comparison cell states (비교 칸 상태)
- 선택한 칸은 2px `accent` 테두리, `accent-weak` 바탕, '선택함' 문구다. 미산정 칸은 점선 테두리, 빗금, '미산정' 문구다. 조건 불충족 칸은 `surface-2` 바탕, 빗금, `muted` 글자, 사유 문구다. 우위를 잃은 칸은 점선 테두리와 '우위 아님' 문구다.

### Ledger sections (근거 구역)
- 차트, 가정별 범위, 기간별 표, 확인이 필요한 가정은 카드 없이 회청색 바탕에 둔다. 각 구역은 2px `ink` 윗선, 18px 위 여백, 18px 800 제목을 사용한다. 표는 10px 12px 칸 여백, 1px `line` 행 구분선, 13px 700 `muted` 머리를 사용하고, 금액 열은 오른쪽 정렬이다.
- 막대와 범위의 길이는 금액 비율과 일치해야 한다.

### Next step link (다음 단계 링크)
- 각 단계 화면의 끝에 1px 윗선을 두고 오른쪽에 배치한다. 남색 바탕, 10px 모서리, 최소 폭 240px, 12px 20px 14px 여백, 기본 판 그림자다. 13px 700 `rail-muted` 안내 문구 아래에 30px 번호 원(3px `rail-route` 테두리)과 18px 800 단계 이름을 둔다. hover는 `rail-2` 바탕이고, 720px 이하에서는 전체 폭이다.

### Motion and press
- 누를 수 있는 버튼은 160ms(`--duration-press`) 동안 `scale(0.97)`로 줄어들고, 다음 단계 링크는 `scale(0.98)`을 사용한다. 곡선은 `cubic-bezier(0.23, 1, 0.32, 1)`(`--ease-out`)이다.
- 색과 테두리 변화는 160ms다. 금액 숫자에는 애니메이션을 적용하지 않는다.
- `prefers-reduced-motion: reduce`에서는 모든 전환과 애니메이션을 끈다.

### 기능 변경 방향 (2026-10-01 설계)

| 기존 구성 요소                       | 변경 방향                                                           |
| ------------------------------------ | ------------------------------------------------------------------- |
| AppShell·NavRail                     | 6개 업무 영역과 화면 그룹의 현재 위치를 표시한다.                   |
| ContextBar·ScenarioContext           | 프로젝트·시나리오·업무·저장 상태를 우선 표시한다.                   |
| ConditionTable                       | 첫 작성의 업무별 입력과 숙련 검토의 표가 같은 입력 계약을 사용한다. |
| ModelPerformanceScreen·CatalogScreen | 후보 선택과 가격·성능 근거를 연결하고 모델 묶음을 명시한다.         |
| CatalogManagement                    | 신규 모델·정체성 대응·가격·성능 자료의 검토와 발행을 연결한다.      |
| HardwareComparisonScreen             | 전달받은 업무·모델·지역을 유지하고, 비교 기준을 명시한다.           |
| MixBuilder·CrossoverScreen           | 공통 선택안의 비용과 임시 조작값의 적용 범위를 표시한다.            |
| ExperimentsScreen                    | 미리보기와 채택된 개선 설정을 구분한다.                             |
| ReportBrief·StoredReport             | 편집값 미리보기와 고정 실행의 검토·승인을 구분한다.                 |
| BudgetActuals                        | 자료·기간·매핑의 준비 상태와 권한에 맞는 행동을 표시한다.           |
| SideDrawer                           | 금액·조건·출처·버전·적용 범위의 근거 패널로 재사용한다.             |

범용 워크플로 엔진을 만들지 않는다. 신규 빈 초안, 선택안 검토와 공통 문맥 등 기존 조합으로 부족한 부분만 추가한다. 화면 상태는 presentation에 두고, 금액 계산과 승인 규칙은 기존 계층에 둔다. 새 화면은 위의 공통 구성 요소와 토큰을 사용해야 한다.

## Do's and Don'ts

### Do:
- **Do** 카드와 금액 열을 12열 격자에 맞춘다. 예를 들어 첫 행은 7/5, 핵심 지표 영역은 3·2·2·2·3이다.
- **Do** 결론, 핵심 지표, 추천 조합 아래의 근거 영역은 카드 없이 2px `ink` 윗선 구역으로 표시한다.
- **Do** 카드·구역 제목은 18px 800과 10px `accent` 채운 점으로 표시한다.
- **Do** 산정하지 못한 값과 조건 충돌은 문구와 빗금(`--hatch`)을 함께 사용한다.
- **Do** 저장한 기준값과 다른 입력은 `--changed-ring`으로 표시하고, 기준값과 되돌리기 버튼을 함께 표시한다.
- **Do** 상태는 `StatusIcon`의 SVG 기호, 색, 문구를 함께 사용한다.
- **Do** 각 단계 화면의 끝에 다음 단계 링크를 둔다.
- **Do** 모바일(720px 이하)에서 누를 수 있는 요소는 44px 이상으로 둔다.

### Don't:
- **Don't** 같은 무게의 흰 카드를 반복해서 나열해 결론과 근거의 위계를 없애지 않는다.
- **Don't** 단계 표시 원과 연결선을 왼쪽 메뉴와 다음 단계 링크 밖의 장식으로 사용하지 않는다.
- **Don't** 빈 고리를 제목 표시로 사용하지 않는다. 빈 고리는 현재 단계 원과 변경 값 표시에만 사용한다.
- **Don't** ▲, !, ? 같은 유니코드 문자를 상태 기호로 사용하지 않는다.
- **Don't** 그래프 계열색을 선택 강조로 사용하지 않는다. 선택 강조는 `accent` 하나다.
- **Don't** 금액과 수량에 고정폭 글꼴을 사용하지 않는다.
- **Don't** 금액 숫자에 증가 애니메이션을 적용하지 않는다.
- **Don't** 장식 이미지와 공급업체 로고를 추가하지 않는다.

## Accessibility

- Target standard: 변경 화면의 WCAG 2.2 AA 관련 항목을 검증한다. 정식 인증을 완료했다고 표시하지 않는다.
- Keyboard/focus behavior: 입력·선택·비교·적용·저장·승인을 키보드로 수행하고, 대화상자 종료 시 실행 버튼으로 포커스를 복원한다.
- Contrast/readability: 색만으로 상태를 전달하지 않는다. 두 테마에서 명암비를 확인한다.
- Screen-reader semantics: 표 제목·헤더·행 이름을 제공한다. 최신 계산의 완료·실패를 알리고, 필드 오류를 입력과 연결한다.
- Reduced motion and sensory considerations: 기존 reduced-motion 규칙을 유지한다. 주요 정보와 행동을 hover 없이 제공한다.
- 비교표와 그래프: 고정 영역이 입력·포커스·오류를 가리지 않게 하며, 그래프의 판단 정보를 표 또는 문장으로도 제공한다.
- 시각 표시: 초점 표시는 3px `accent` 외곽선이며, 남색 메뉴 안에서는 `rail-route` 색을 사용한다. 본문 바로가기는 초점을 받을 때만 표시한다(WCAG 2.4.1). 상태 기호는 보조 기술에 숨기고, 옆 문구가 같은 뜻을 전달한다.

## Interaction states

- Loading: 현재 입력과 이전 결과를 구분하고, 이전 결과를 최신 결과로 승인하지 못하게 한다.
- Empty: 새 검토, 실적 없음, 조회 권한 없음, 매핑 안 됨, 조회 실패를 구분한다.
- Error: 필드·참조·네트워크·권한·동시 수정 오류를 구분하고 사용자의 입력을 보존한다.
- Success: 적용 후보, 저장 개정, 검토 실행과 승인 예산을 각각 명시한다.
- Disabled: 이유와 필요한 행동·역할을 함께 표시한다.
- 모델 자료: 신규 발견·등록 검토·발행, 가격·성능 준비 상태, 공급 경로의 제공·종료 상태를 구분한다. 신규 모델, 점수 없음, 가격 없음, 매핑 보류와 자료 갱신 실패를 같은 상태로 합치지 않는다.
- Slow network: 늦게 도착한 이전 계산이 최신 결과를 덮어쓰지 않게 한다. 서버 쓰기는 기존 멱등·충돌 처리를 유지한다.
- 상태 상세: [상세 설계](docs/design/DESIGN_decision-workflow.md)의 상태·행동 계약을 따른다.
- 시각 표시: 위 상태는 Components 절의 표시를 사용한다. 예를 들어 미산정·적용 불가는 빗금과 상태 기호, 변경한 입력은 변경 값 고리, 선택은 2px `accent` 테두리, 비활성 비교 칸은 `surface-2` 바탕과 `muted` 글자를 사용한다. hover 효과는 `(hover: hover) and (pointer: fine)` 환경에만 적용한다.

## Content voice

- Tone: 문서·제품 문구는 한국어 평서체, 명확한 동사와 표준 용어를 사용한다.
- Terminology: 기준안, 비교안, 선택안, 현재 편집값, 저장한 실행, 승인 예산, 예상 비용, 실제 청구액, 미산정, 미확인, 참고 측정값을 구분한다.
- Microcopy rules: 적용 대상과 범위를 함께 표시한다. 계산 가정을 바꾸는 실험은 ‘개선안 미리보기’로 설명하고 실제 API 시험과 구분한다.
- 비용 차이: 실적과 연결하지 않은 차이는 ‘예상 비용 차이’로 표시한다. 실제 절감액·ROI라고 바꾸지 않는다.
- 근거 상태: 품질 조건 설정과 업무 품질 검증을 구분한다. 가격 확인이 필요한 상태에서 ‘추가 확인 항목 없음’을 동시에 표시하지 않는다.
- 형식: 날짜·수량·통화·기간·요금 단위와 비교 기준을 함께 표시한다. 0·미입력·미산정·적용 불가를 구분한다.

## Implementation constraints

- Framework/styling system: 현재 Next.js 16·React·CSS Modules·ECharts를 유지한다. 새 패키지를 선행 조건으로 두지 않는다. 글꼴은 `next/font/local`로 저장소의 Pretendard Variable(v1.3.9)을 제공한다.
- Architecture: 도메인은 외부 패키지를 가져오지 않고 애플리케이션은 포트에 의존한다. DB 패키지는 기존 DB 경계에 둔다.
- Calculation: 기존 순수 계산 엔진을 재사용한다. 개별 모델 선택과 채택한 개선안은 같은 계산 경로로 요약·보고·승인에 반영한다.
- Data: 무료 외부 자료와 사내 입력을 사용한다. AA를 상용 재배포 조건 때문에 제외하지 않으며, 무료 제공 범위 밖의 자료를 필수 입력으로 두지 않는다.
- Model refresh: 기존 수집·후보·검증·발행·현재 버전 흐름을 확장한다. 모델 정체성과 성능 스냅숏의 누락된 연결을 먼저 보완한다. AA는 현재 무료 엔드포인트와 내부 접근 범위를 적용하며, OpenRouter 가격은 해당 경유 조건의 가격으로만 사용한다.
- Update behavior: 새 검토는 확인한 현재 발행 자료를 사용한다. 기존 편집·저장·승인안에는 새 모델이나 가격을 자동 적용하지 않는다. 새 모델 검토는 원래 수요를 유지한 별도 비교안으로 연결한다.
- Compatibility: 구버전 시나리오·공유 주소·저장 결과·승인 예산·스냅숏을 보존한다. 새로운 계산 의미는 명시적인 버전·입력으로 구분한다.
- Permissions: 페르소나를 새 권한으로 만들지 않는다. 조직 격리와 공개 링크의 계약 참조 제한을 유지한다.
- Parallel work: 아시아 가격 계획의 수집·지역 선택과 중복 구현하지 않는다. 해당 선택·출처를 새 화면에서 보존한다.
- Verification: 입력·선택·채택·저장·보고·승인의 결과 일치, 호환성, 권한, 예외 상태, 반응형·키보드·인쇄를 검증한다. 구현의 TDD와 품질 명령 11개는 AGENTS.md를 따른다.

## Open questions

- [ ] 사용자 검토: 6개 업무 메뉴와 역할별 진입 순서가 실제 내부 검토 방식에 맞는지 확인한다.
- [ ] 사용자 검토: 신규 검토에서 전사·업무 단위를 동등하게 제시하는 초안이 적합한지 확인한다.
- [ ] 구현 전 확인: 무료 자료에서 개별 모델·공급업체·지역·요금 조건을 연결할 수 있는 범위를 표본으로 확인한다. 없는 가격을 임의 값으로 채우지 않는다.
- [ ] 사용자 검증: 최초 기준안 작성, 변경 설명, 승인 대상 확인의 실제 소요 시간과 혼동 지점을 측정한다.
- [ ] 화면 검토: 디자인 개편 마감 검토는 캡처한 6개 화면만 확인했다. 나머지 23개 화면이 이 문서의 시각 체계와 일치하는지 확인한다.

## Change record

- 2026-10-01: 내부용·무료 데이터 조건을 반영했다. 현재 구현을 기준으로 페르소나, 메뉴 6개, 상태·계산 일치, 컴포넌트, 접근성·호환성 기준을 갱신했다. 상세 설계는 제안이며 제품 구현은 별도 작업이다.
- 2026-10-01 후속: 고정 모델 목록과 성능·발행 연결의 누락을 확인했다. 무료 출처의 신규 모델을 실증하고, 모델 최신화를 선행 범위 R00으로 추가했다. 후보 탐색과 고정 견적의 분리, 자료별 최신성, 지속 갱신과 호환성 기준을 상세 설계 19절에 기록했다.
- 2026-10-05: 디자인 개편(디자인 1~5단계)의 구현 코드를 기준으로 시각 체계를 기록했다. 기존 Visual language 절을 Overview, Colors, Typography, Layout, Elevation & Depth, Shapes, Components, Do's and Don'ts 절로 교체했고, 토큰을 문서 앞부분과 `.impeccable/design.json`에 기록했다. 또한 Responsive behavior 절의 내용은 Layout 절로 옮겼으며, 제품·페르소나·정보 구조·접근성·문구·의사결정 흐름의 내용은 유지했다.
- 2026-10-06: 요약 화면의 추천 조합 기준 표시(기준 안내, 표시 기준 분할 버튼, 필요 예산 표지, 발표 보기의 승인 기준 병기)와 문맥 막대 끝 묶음, 메뉴의 관리 묶음 조건을 Components 절에 기록했다.
