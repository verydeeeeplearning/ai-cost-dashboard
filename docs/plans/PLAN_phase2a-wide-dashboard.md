# Implementation Plan: 2차 개발 2A 넓은 화면 대시보드 개편과 계산 기능 확장

**Status**: Complete
**Started**: 2026-09-26
**Last Updated**: 2026-09-27

**CRITICAL INSTRUCTIONS**: 각 단계를 마친 뒤 아래 순서를 지킨다.
1. 완료한 작업의 체크박스를 표시한다.
2. 품질 기준 검증 명령을 모두 실행한다.
3. 모든 품질 기준 항목의 통과를 확인한다.
4. 화면을 변경한 단계는 3개 해상도의 캡처를 검토하고 결과를 기록한다.
5. 'Last Updated' 날짜를 갱신한다.
6. Notes & Learnings 절에 확인한 사항을 기록한다.
7. 위 항목을 모두 마친 뒤 다음 단계로 진행한다.

품질 기준을 생략하거나, 실패한 검사가 남은 상태로 다음 단계를 진행하지 않는다.

## Overview

### Feature Description

1차 버전의 화면 3개를 넓은 화면(1920×1080) 기준의 대시보드 구도로 재구성하고, 외부 서비스 없이 구현할 수 있는 초기 기획 기능을 모두 추가한다. 1차 버전은 모든 화면을 폭 1,280px 안에 고정해서, 1920px 화면에서는 좌우 640px, 2560px 화면에서는 절반 가까이가 빈 여백이었다. 또한 요약 화면의 카드 높이 차이로 약 500px의 빈 공간이 생겼고, 조합 화면은 대안 9개 열을 약 950px에 배치해 열 제목과 모델 이름이 잘렸다. 따라서 2A는 공통 틀, 요약, 조합, 전환 지점 화면을 먼저 재구성하고, 이어서 계산 기능과 새 화면을 추가한다. 전체 로드맵은 [PLAN_phase2-roadmap.md](PLAN_phase2-roadmap.md)에 있다.

### Success Criteria

- [x] 1920×1080, 2560×1440, 1440×900에서 가로 넘침이 0px이고, 본문 폭이 '화면 폭 − 이동 막대 폭 − 좌우 여백'과 같다.
- [x] 요약 화면은 1920×1080 첫 화면에서 스크롤 없이 핵심 지표와 결론 문장을 보여준다.
- [x] 요약 화면의 같은 행 카드는 높이가 같고, 행 사이에 200px 이상의 빈 영역이 없다.
- [x] 조합 화면은 1920×1080에서 열 제목이 2줄 이하이고, 칸의 모델 이름이 생략 부호 없이 표시되며, 합계 패널이 첫 화면에 보인다.
- [x] 업무별 응답 속도 목표를 설정하면, 목표를 충족하지 못하는 대안은 사유와 함께 비교에서 제외되고, 확인할 수 없는 대안은 '확인 필요'로 표시된다.
- [x] 원화 금액의 근거에는 환율 값, 환율 기준일, 원본 위치가 표시된다.
- [x] 최적화 실험을 결합하면 전체를 다시 계산하고, 개별 절감액의 합과 결합 결과가 다르면 차이를 표시한다.
- [x] 시나리오를 이름을 붙여 저장하고, 새로 고친 뒤 목록에서 불러올 수 있다.
- [x] 인쇄용 보고서와 JSON 내보내기의 금액은 화면과 같은 계산 실행 ID를 가진다.
- [x] 1차 성공 기준 8개(미산정 0 표시 금지, 선택 조합만 합산, 같은 비교 조건, 결론 표시 조건, 금액 근거, 공유 링크 복원, 추정 처리량 경고, 키보드 조작)가 계속 충족된다.

### Scope

**포함**: 대시보드 공통 틀(상단 문맥 막대, 왼쪽 이동 막대, 12열 격자), 화면 캡처 점검 도구, 요약·조합·전환 지점 화면 재구성, 사용자 1인당 월 비용과 요청 1건당 비용, 예산 입력과 예산 대비 차이, 우위 대안만 표시, 운영 준비 조건, 수요 가정의 공개와 수정, 업무별 응답 속도 조건과 처리량 곡선, 업무 단위 견적(세부 업무 8개), 좌석형 구독 대안, 원화 환산(수동 환율 기록), 최적화 실험(캐시, 배치, 컨텍스트 길이, 상위 모델 비중, GPU 가동률과 약정), 시나리오 저장(브라우저 저장소), 모델·가격 목록과 공급 채널별 단가 비교, 인쇄용 보고서, JSON 내보내기.

**다른 계획에서 구현**: DB 저장, 로그인과 조직 권한, 감사 기록, 서버 저장 시나리오와 개정 이력, 예산 기준안 승인은 계획 2B에서 구현한다. 가격 검토와 발행, 가격 자동 수집, InferenceX API 연동, 환율 자동 수집, 실제 청구 데이터 연동은 계획 2C에서 구현한다.

**제외**: 2차 개발에서 제외하는 항목은 없다.

**화면 기준**: 1920×1080을 기준으로 설계하고 2560×1440과 1440×900에서 확인한다. 모바일은 가로 넘침이 없는 수준만 유지한다.

## Architecture Decisions (Clean Architecture)

### Layer Mapping for This Feature

| Layer | Components | Responsibility |
|-------|-----------|---------------|
| Domain | 단위 비용(`unit-cost`), 예산 비교(`budget-comparison`), 우위 판정(`dominance`), 응답 속도 목표(`response-target`), 처리량 곡선(`throughput-curve`), 좌석형 구독 비용(`seat-cost`), 통화 환산(`currency-conversion`), 최적화 실험(`experiment`) 서비스와 값 객체. 배포 방식 엔터티의 운영 준비 조건, 좌석형 종류, 캐시·배치 단가 | 순수 계산과 정책. 외부 패키지, 입출력, 현재 시각에 의존하지 않는다 |
| Application | `ComposeDecisionSummary`, `BuildDeploymentMix`, `AnalyzeCrossover` 확장, `RunOptimizationExperiments`, `SaveScenario`, `ListScenarios`, `LoadScenario`, `DeleteScenario`, `ListModelCatalog`, `BuildReport`, `ExportResultJson` 유스케이스. 시나리오 입력 버전 이전. 경계 DTO | 흐름 조정과 경계 데이터 변환. 포트 인터페이스에만 의존한다 |
| Infrastructure | 기준정보 JSON 스키마 확장(업무 묶음, 좌석형 대안, 환율 기록, 운영 준비 조건, 캐시·배치 단가, 모델 목록, 별칭 사전), 공유 링크와 브라우저 저장소 스키마 버전 이전, JSON 내보내기 어댑터 | 외부 형식과 저장 방식을 처리한다 |
| Presentation | 앱 공통 틀(`app-shell`, `context-bar`, `nav-rail`), 시나리오 공유 저장소(`scenario-store`), 화면 컴포넌트(요약, 조합, 전환 지점, 최적화 실험, 모델·가격 목록, 보고서), SVG 차트(기간별 비용, 가정별 영향, 실험 효과), 뷰 모델 | 입력 수집과 출력 형식 변환만 담당한다 |

### Key Decisions

| Decision | Rationale | Trade-offs |
|----------|-----------|------------|
| 앱 공통 틀(상단 문맥 막대, 왼쪽 이동 막대, 12열 격자)을 루트 레이아웃에 두고, 본문 최대 폭 제한(1,320px)을 없앤다 | 넓은 화면의 빈 여백을 없애고, 시나리오, 가격 버전, 단가 조건, 통화를 한 위치에서 보여준다 | 긴 문장은 컴포넌트에서 읽기 폭을 따로 제한해야 한다 |
| 시나리오 상태를 레이아웃 수준의 공유 저장소(React context)로 옮기고 주소와 동기화한다 | 화면을 옮겨도 입력과 계산 결과를 유지하고, 문맥 막대가 현재 시나리오를 표시할 수 있다 | 저장소는 서비스 함수를 속성으로 받아 Presentation 계층의 단위 테스트를 유지한다 |
| 화면 점검은 캡처 스크립트(`pnpm screens`)와 배치 규칙 E2E 테스트로 수행한다 | 빈 공간, 겹침, 잘림 같은 구도 문제를 단계마다 확인한다 | 캡처 검토는 사람이 판단하므로 검토 결과를 Notes에 기록한다 |
| 차트는 계속 SVG로 직접 구현한다 | 1차 결정을 유지하고, 미산정 표기와 접근성을 직접 통제한다 | 차트 라이브러리보다 구현량이 많다 |
| 공유 링크와 저장 시나리오의 스키마 버전을 올리고, 이전 버전은 변환 함수로 읽는다 | 이미 공유한 링크가 계속 동작해야 한다 | 버전 변환 함수와 고정 테스트 데이터를 유지해야 한다 |
| 응답 속도 조건은 업무 표현(응답 1건의 출력 토큰 수, 완료 시간)으로 입력받고, 근거 보기에서 사용자당 초당 토큰으로 함께 표시한다 | 개선안 보고서의 결정 사항(업무 조건 표현과 기술 단위 병기)을 따른다 | 변환 규칙을 화면에 설명해야 한다 |
| GPU 처리량은 측정점 곡선(응답 속도 → GPU당 처리량)으로 저장하고, 측정 범위 밖은 산정하지 않는다 | 외삽으로 만든 값을 측정값처럼 사용하지 않는다 | 곡선이 없는 대안은 '확인 필요'로 남는다. 2C에서 InferenceX 곡선을 연동한다 |
| 좌석형 구독은 새 배포 방식 종류(`seat`)로 추가하고 좌석 비용만 산정한다 | 토큰 과금과 좌석 과금을 섞지 않는다 | 사용량 한도를 넘는 추가 비용은 산정하지 않고, 포함 범위와 경고로 표시한다 |
| 금액은 기준정보 통화(USD)로 계산하고, 표시 통화 환산은 마지막 단계에서 환율 기록과 함께 근거에 남긴다 | 반올림 오차 누적을 막고 환율 근거를 추적한다 | 환율 기록이 바뀌면 원화 금액도 달라진다 |
| 최적화 실험은 기준 시나리오의 복사본을 계산 엔진으로 다시 계산하고, 개별 절감액을 더하지 않는다 | DESIGN.md와 모듈 설계서의 실험 규칙을 따른다 | 실험 수만큼 계산 시간이 늘어난다 |
| 시나리오 저장은 기존 `ScenarioRepository` 포트와 브라우저 저장소 어댑터를 사용한다 | 계획 2B에서 Postgres 어댑터로 교체할 때 유스케이스를 바꾸지 않는다 | 2B 전에는 다른 기기와 공유되지 않는다 |
| 모델 이름은 명시한 별칭 사전으로만 연결하고, 비슷한 이름을 자동으로 병합하지 않는다 | 웹 구성안의 주의사항(Qwen3.6, Sarvam-105B 불일치)을 따른다 | 별칭 사전을 관리해야 한다 |

## Dependencies

### Required Before Starting

- [x] 2차 범위, 순서, 공개 범위, InferenceX 이용 방식 승인 (2026-09-26)
- [x] 1차 버전 main 반영과 Vercel 배포 (커밋 0679dd2)
- [x] 작업 브랜치 `feat/phase2a-wide-dashboard` 생성

### External Dependencies

새 런타임 의존성은 추가하지 않는다. 캡처 스크립트는 설치된 `@playwright/test` 1.63.0을 사용한다. 새 의존성이 필요하면 추가 전에 사유를 Notes에 기록한다.

## Test Strategy

**TDD Principle**: 테스트를 먼저 작성하고 실패를 확인한 뒤 구현한다.

| Test Type | Coverage Target | Purpose |
|-----------|-----------------|---------|
| Unit (Domain) | 90% 이상 | 새 계산 서비스, 값 객체, 정책 |
| Unit (Application) | 90% 이상 | 유스케이스 흐름, 입력 검증, 스키마 버전 이전. 포트는 모의 객체로 대체한다 |
| Integration (Infrastructure) | 80% 이상 | 기준정보 스키마 확장, 저장소와 공유 링크 버전 이전, JSON 내보내기 |
| Component (Presentation) | 70% 이상 | 공통 틀, 핵심 지표, 차트, 조합 표, 실험 화면, 목록 화면 |
| E2E | 핵심 흐름과 배치 규칙 | 1차 흐름 14개 유지, 3개 해상도 배치 규칙, 새 화면 흐름 |

**배치 규칙 테스트**: `test/e2e/layout.spec.ts`는 3개 해상도에서 가로 넘침, 본문 폭, 같은 행 카드의 높이 차이, 조합 표 열 제목 줄 수, 모델 이름 생략 여부를 측정한다. 측정은 `getBoundingClientRect`와 `scrollWidth`로 수행하며 픽셀 비교 스크린숏 테스트는 사용하지 않는다.

**캡처 검토**: `pnpm screens`는 실행 중인 서버의 화면을 3개 해상도로 캡처해 `captures/`에 저장한다. Playwright는 테스트를 실행할 때 `test-results/`를 비우므로 캡처는 별도 폴더에 저장한다. 화면을 변경한 단계는 캡처를 직접 검토하고 결과를 Notes에 기록한다.

### Quality Gate Commands

```bash
pnpm typecheck        # tsc --noEmit
pnpm lint             # eslint
pnpm format:check     # prettier --check
pnpm lint:arch        # dependency-cruiser 계층 규칙
pnpm test:coverage    # vitest + v8 커버리지
pnpm build            # next build
pnpm test:e2e         # playwright (배치 규칙 포함)
pnpm screens          # 3개 해상도 캡처 (화면 변경 단계)
```

## Implementation Phases

### Phase 1: 대시보드 공통 틀과 화면 캡처 점검 도구

**Goal**: 전체 폭을 사용하는 앱 틀과 시나리오 공유 저장소, 캡처 점검 도구를 구성한다. 기존 화면 3개는 새 틀 안에서 그대로 동작한다.
**Status**: Complete (2026-09-26)

#### RED: Write Failing Tests First
- [x] Test 1.1: 시나리오 공유 저장소
  - File(s): `test/unit/presentation/state/scenario-store.test.tsx`
  - Scenarios: 주소의 시나리오를 한 번 복원한다. 입력을 바꾸면 주소에 기록한다. 화면을 옮겨도 같은 시나리오를 유지한다. 손상된 주소 상태는 기본값으로 바꾸지 않고 오류 상태로 알린다.
- [x] Test 1.2: 상단 문맥 막대
  - File(s): `test/unit/presentation/components/context-bar.test.tsx`
  - Scenarios: 기준정보 버전, 가격 기준, 단가 조건, 통화, 계산 실행 ID를 표시한다. 공유와 내보내기 동작을 호출한다. 시나리오를 불러오는 중이면 자리 표시만 보여준다.
- [x] Test 1.3: 왼쪽 이동 막대
  - File(s): `test/unit/presentation/components/nav-rail.test.tsx`
  - Scenarios: 현재 화면을 `aria-current`로 표시하고, 이동 링크에 시나리오 상태를 붙인다.
- [x] Test 1.4: 넓은 화면 배치 규칙
  - File(s): `test/e2e/layout.spec.ts`
  - Scenarios: 1920×1080, 2560×1440, 1440×900에서 화면 3개의 가로 넘침이 0px이고, 본문 폭이 '화면 폭 − 이동 막대 폭 − 좌우 여백'과 같으며, 문맥 막대와 이동 막대가 보인다.
  - Expected: 현재 본문은 최대 1,320px이므로 실패한다.

#### GREEN: Implement to Make Tests Pass
- [x] Task 1.5: 공통 틀 컴포넌트와 격자 토큰
  - File(s): `src/presentation/components/app-shell.tsx`, `context-bar.tsx`, `nav-rail.tsx`, `src/presentation/styles/tokens.css`(격자 간격, 이동 막대 폭, 경계 해상도), `src/app/layout.tsx`, `src/app/layout.module.css`
- [x] Task 1.6: 시나리오 공유 저장소와 연결
  - File(s): `src/presentation/state/scenario-store.tsx`, `src/app/scenario-store-client.tsx`, 기존 `use-initial-scenario.ts` 대체, 화면 3개의 시나리오 조회 경로 변경
- [x] Task 1.7: 화면 제목 막대
  - File(s): `src/presentation/components/page-header.tsx`: 제목 한 줄과 도움말 버튼으로 바꾸고, 설명은 도움말에서 연다.
- [x] Task 1.8: 캡처 스크립트
  - File(s): `scripts/capture-screens.mjs`, `package.json`의 `screens` 스크립트

#### REFACTOR: Clean Up Code
- [x] Task 1.9: 화면별 중복 상단 요소(기록 줄, 공유·내보내기 버튼)를 문맥 막대로 옮기고 중복 코드를 제거한다.

#### Quality Gate
- [x] TDD compliance verified
- [x] Build passes
- [x] All tests pass (E2E 포함)
- [x] Linting and formatting clean
- [x] Clean Architecture: dependency rule respected (`pnpm lint:arch`)
- [x] 3개 해상도 캡처 검토: 빈 여백, 겹침, 잘림 없음
- [x] 1차 성공 기준 유지

### Phase 2: 요약 화면 재구성, 단위 비용, 예산

**Goal**: 요약 화면을 핵심 지표 → 결론과 비교 조건 → 차트 순서로 재구성하고, 사용자 1인당 월 비용, 요청 1건당 비용, 예산 대비 차이를 추가한다.
**Status**: Complete (2026-09-26)

#### RED: Write Failing Tests First
- [x] Test 2.1: 단위 비용
  - File(s): `test/unit/domain/services/unit-cost.test.ts`
  - Scenarios: 사용자 1인당 월 비용(기간 비용 ÷ 사용자 수 ÷ 개월 수), 요청 1건당 비용(기간 비용 ÷ 요청 수). 사용자 0명과 요청 0건은 적용 불가다. 총비용이 미산정이면 단위 비용도 미산정이다.
- [x] Test 2.2: 예산 비교
  - File(s): `test/unit/domain/services/budget-comparison.test.ts`
  - Scenarios: 예산 대비 차이와 비율, 예산 0이면 비율 적용 불가, 전망이 미산정이면 차이도 미산정, 통화가 다르면 거부한다.
- [x] Test 2.3: 예산 입력과 요약 유스케이스
  - File(s): `test/unit/application/scenario/scenario-validation.test.ts`, `test/unit/application/use-cases/compose-decision-summary.test.ts`, `test/integration/infrastructure/url-share-state-codec.test.ts`
  - Scenarios: 예산 입력(총액 또는 기간별) 검증, 핵심 지표 5개(필요 예산, 기준안 대비 절감액, 1인당 월 비용, 요청 1건당 비용, 예산 대비 차이), 예산이 없으면 예산 지표를 생략한다. 스키마 버전 1 공유 링크를 버전 2로 변환해 복원한다.
- [x] Test 2.4: 요약 화면 컴포넌트
  - File(s): `test/unit/presentation/components/kpi-strip.test.tsx`, `period-cost-chart.test.tsx`, `sensitivity-chart.test.tsx`, `decision-summary-screen.test.tsx`
  - Scenarios: 미산정 지표를 0으로 표시하지 않는다. 기간별 비용 막대는 선택 대안별로 쌓고 표 보기와 같은 값을 쓴다. 가정별 영향 차트는 변화 폭이 큰 순서로 정렬한다. 지표와 막대마다 근거 보기를 연다.
- [x] Test 2.5: 요약 화면 배치
  - File(s): `test/e2e/layout.spec.ts`
  - Scenarios: 1920×1080 첫 화면에 핵심 지표와 결론 문장이 보인다. 같은 행 카드의 높이 차이가 0px이다.

#### GREEN: Implement to Make Tests Pass
- [x] Task 2.6: 단위 비용과 예산 비교 서비스
  - File(s): `src/domain/services/unit-cost.ts`, `src/domain/services/budget-comparison.ts`, `src/domain/services/formula-ids.ts`
- [x] Task 2.7: 시나리오 입력의 예산 필드와 스키마 버전 2 이전
  - File(s): `src/application/dtos/scenario-input.ts`, `scenario-validation.ts`, `src/infrastructure/persistence/url-share-state-codec.ts`, `scenario-schema.ts`
- [x] Task 2.8: 요약 유스케이스의 핵심 지표와 기간별 대안 구성
  - File(s): `src/application/use-cases/compose-decision-summary.ts`, `src/application/dtos/decision-summary.ts`
- [x] Task 2.9: 요약 화면 재구성
  - File(s): `src/presentation/components/kpi-strip.tsx`, `period-cost-chart.tsx`, `sensitivity-chart.tsx`, `decision-summary-screen.tsx`, 예산 입력은 시나리오 입력판

#### REFACTOR: Clean Up Code
- [x] Task 2.10: 카드 공통 스타일을 격자 컴포넌트로 정리하고, 근거 버튼 표기를 하나의 컴포넌트로 통일한다.

#### Quality Gate
- [x] Phase 1과 같은 항목

### Phase 3: 조합 화면 재구성, 우위 대안, 운영 준비 조건, 수요 가정

**Goal**: 조합 화면을 '업무 조건 표 | 조합 표 | 합계 패널'의 3단 구성으로 바꾸고, 우위 대안만 표시, 운영 준비 조건, 수요 가정의 공개와 수정을 추가한다.
**Status**: Complete (2026-09-26)

#### RED: Write Failing Tests First
- [x] Test 3.1: 우위 판정
  - File(s): `test/unit/domain/services/dominance.test.ts`
  - Scenarios: 같은 업무에서 비용이 같거나 낮고 품질 등급이 같거나 높은 다른 대안이 있으면 우위를 잃는다. 미산정 대안은 판정에서 제외하고 표시는 유지한다. 선택 대안과 기준안 대안은 항상 표시한다.
- [x] Test 3.2: 운영 준비 조건
  - File(s): `test/unit/domain/entities/deployment-option.test.ts`
  - Scenarios: 필요 인력(FTE), 도입 기간(주), 약정 기간(개월)은 0 이상이다. 값이 없으면 '미확인'이다.
- [x] Test 3.3: 수요 가정 수정
  - File(s): `test/unit/application/scenario/scenario-model.test.ts`, `scenario-validation.test.ts`
  - Scenarios: 업무별 1인당 일 요청 수, 요청당 입력·출력 토큰, 배수, 월 근무일을 수정하면 수요와 비용에 반영하고 근거에 '사용자 입력'으로 기록한다.
- [x] Test 3.4: 기준정보 스키마
  - File(s): `test/integration/infrastructure/json-reference-data-repository.test.ts`
  - Scenarios: 운영 준비 조건의 형식 검증, 워크북 셀 위치 기록, 누락 값의 '미확인' 처리
- [x] Test 3.5: 조합 화면 컴포넌트
  - File(s): `test/unit/presentation/components/mix-matrix.test.tsx`, `condition-table.test.tsx`, `mix-summary.test.tsx`
  - Scenarios: 칸 하나는 금액과 모델 한 줄로 표시하고 근거는 칸 안의 버튼으로 연다. 우위 대안만 표시가 기본값이며 전환할 수 있다. 조건 불충족 칸은 사유 한 줄만 표시한다. 열 머리글에서 운영 준비 조건을 연다.
- [x] Test 3.6: 조합 화면 배치
  - File(s): `test/e2e/layout.spec.ts`
  - Scenarios: 1920×1080에서 열 제목이 2줄 이하이고, 모델 이름의 `scrollWidth`가 `clientWidth` 이하이며, 합계 패널이 첫 화면에 보인다.

#### GREEN: Implement to Make Tests Pass
- [x] Task 3.7: 우위 판정 서비스와 운영 준비 조건
  - File(s): `src/domain/services/dominance.ts`, `src/domain/entities/deployment-option.ts`
- [x] Task 3.8: 기준정보 확장과 수요 가정 입력
  - File(s): `src/infrastructure/reference-data/schema.ts`, `json-reference-data-repository.ts`, `releases/2026-06-workbook.json`, `src/application/dtos/scenario-input.ts`, `scenario-model.ts`
- [x] Task 3.9: 조합 유스케이스와 화면 재구성
  - File(s): `src/application/use-cases/build-deployment-mix.ts`, `src/application/dtos/mix-view.ts`, `src/presentation/components/condition-table.tsx`, `mix-matrix.tsx`, `mix-summary.tsx`, `mix-builder.tsx`

#### REFACTOR: Clean Up Code
- [x] Task 3.10: 조합 표 칸 뷰 모델을 분리하고 중복 문구를 `copy.ts`로 모은다.

#### Quality Gate
- [x] Phase 1과 같은 항목

### Phase 4: 전환 지점 화면 재구성과 업무별 응답 속도 조건

**Goal**: 업무별 응답 속도 목표를 조건으로 추가하고, GPU 처리량을 측정점 곡선으로 산정한다. 전환 지점 화면은 '조작판 | 큰 차트 | 순위와 비교 결과'로 재구성한다.
**Status**: Complete (2026-09-26)

#### RED: Write Failing Tests First
- [x] Test 4.1: 응답 속도 목표
  - File(s): `test/unit/domain/value-objects/response-target.test.ts`
  - Scenarios: 응답 1건의 출력 토큰 수와 완료 시간(초)을 사용자당 초당 토큰으로 변환한다. 0 이하와 범위 밖 값은 거부한다.
- [x] Test 4.2: 처리량 곡선
  - File(s): `test/unit/domain/value-objects/throughput-curve.test.ts`
  - Scenarios: 측정점 사이는 선형 보간하고, 측정 범위 밖은 산정하지 않는다. 응답 속도가 같은 점이 중복되면 거부한다. 응답 속도가 높을수록 처리량이 같거나 낮아야 한다.
- [x] Test 4.3: 조건 충족 정책
  - File(s): `test/unit/domain/policies/eligibility.test.ts`
  - Scenarios: 대안의 최대 응답 속도가 목표보다 낮으면 위반이다. 응답 속도를 확인할 수 없으면 위반이 아니라 '확인 필요' 상태다.
- [x] Test 4.4: GPU 수 산정
  - File(s): `test/unit/domain/services/gpu-sizing.test.ts`
  - Scenarios: 곡선이 있으면 목표 응답 속도의 처리량으로 GPU 수를 산정한다. 곡선이 없으면 기존 단일 처리량 가정을 쓰고 '응답 속도 미확인'을 기록한다.
- [x] Test 4.5: 측정값 가져오기와 결론 표시 조건
  - File(s): `test/unit/application/use-cases/import-throughput-measurements.test.ts`, `test/unit/domain/policies/decision-gate.test.ts`
  - Scenarios: 같은 모델과 하드웨어의 여러 행을 곡선 하나로 적용한다. 응답 속도 목표가 있는데 '확인 필요' 대안이 선택 조합에 있으면 결론을 조건부로 표시한다.
- [x] Test 4.6: 전환 지점 화면
  - File(s): `test/unit/presentation/view-models/crossover-chart.test.ts`, `test/unit/presentation/components/crossover-screen.test.tsx`, `throughput-import.test.tsx`
  - Scenarios: 곡선 끝 이름표 사이 간격을 14px 이상으로 조정한다. 전환 지점에 사용량 값을 표시한다. 파일 선택 버튼을 한국어로 표시한다.
- [x] Test 4.7: 전환 지점 화면 배치
  - File(s): `test/e2e/layout.spec.ts`
  - Scenarios: 1920×1080에서 조작판, 차트, 순위가 한 행에 배치되고 차트 폭이 본문 폭의 50% 이상이다. 1440×900에서는 조작판을 위쪽 띠로 두고 차트와 순위·비교 결과를 한 행에 두어, 비교 결과 문장이 첫 화면에 보인다.

#### GREEN: Implement to Make Tests Pass
- [x] Task 4.8: 응답 속도 목표, 처리량 곡선, 조건 충족 정책, GPU 수 산정
  - File(s): `src/domain/value-objects/response-target.ts`, `throughput-curve.ts`, `src/domain/policies/eligibility.ts`, `src/domain/services/gpu-sizing.ts`, `throughput.ts`, `src/domain/shared/reason-codes.ts`
- [x] Task 4.9: 시나리오 입력의 응답 속도 목표, API 대안의 응답 속도 기준정보(값이 없으면 '확인 필요'), 측정값 곡선 적용
  - File(s): `src/application/dtos/scenario-input.ts`, `scenario-model.ts`, `import-throughput-measurements.ts`, `schema.ts`, `2026-06-workbook.json`
- [x] Task 4.10: 전환 지점 화면 재구성
  - File(s): `src/presentation/components/crossover-screen.tsx`, `crossover-chart.tsx`, `throughput-import.tsx`, `src/presentation/view-models/crossover-chart.ts`

#### REFACTOR: Clean Up Code
- [x] Task 4.11: 처리량 관련 사유 코드와 문구를 정리하고, 단일 처리량 경로와 곡선 경로의 중복을 제거한다.

#### Quality Gate
- [x] Phase 1과 같은 항목

### Phase 5: 업무 단위 견적, 좌석형 구독, 원화 환산

**Goal**: 세부 업무 8개의 업무 단위 견적 모드, 좌석형 구독 대안, USD→KRW 환산을 추가한다.
**Status**: Complete (2026-09-26)

세 기능은 수요 계산, 대안 종류, 결과 표시 통화를 각각 바꾸므로 세부 단계 3개(5-1, 5-2, 5-3)로 나눠 진행한다. 세부 단계마다 RED, GREEN, REFACTOR와 품질 기준을 적용하고 로컬 커밋으로 구분하며, 5-3을 마친 뒤 `phase2a-5` 태그와 함께 main에 반영한다.

#### 5-1 업무 단위 견적(업무 묶음)

- 기준정보에 업무 묶음 2개를 추가한다. '전사 도입 계획'은 기존 업무 4개이고, '업무 단위 견적'은 Cost Analysis F5:F12의 세부 업무 8개다. 세부 업무의 요청당 입력·출력 토큰은 Calculation - AI Source Model D6:E13, 1인당 일 요청 수는 Cost Analysis G5:G12, 월 근무일은 Calculation - AI Source Model C26:C33(22일), 요구 품질 등급은 B6:B13('All'은 Basic, 'Balance and Agentic'은 Balanced, 'Agentic'은 Flagship)에서 가져온다.
- 세부 업무는 참여율 대신 업무별 사용자 수(Cost Analysis H5:H12)로 수요를 계산한다. 기간 직원 수는 20,000명(Cost Analysis F2)이다. 따라서 수요 계산의 사용자 수는 '직원 수 × 참여율' 또는 '업무별 사용자 수' 중 하나로 정한다.
- 시나리오에 `workloadSetId`를 추가하고 스키마 버전을 3으로 올린다. 버전 2 링크와 저장값은 '전사 도입 계획'으로 변환한다. 견적 방식을 바꾸면 업무 조건, 기간별 직원 수, 선택 조합, 기준안을 해당 묶음의 기준값으로 바꾸고, 단가 조건과 처리량은 유지한다.
- 민감도 범위는 적용할 업무 묶음을 기록한다. '업무 단위 견적'에는 업무별 사용자 수와 에이전트 코딩의 요청당 토큰 범위를 추가한다.

- [x] Test 5.1: 고정 사용자 수 수요
  - File(s): `test/unit/domain/services/demand.test.ts`
  - Scenarios: 업무별 사용자 수로 월 토큰과 요청 수를 계산하고, 근거에는 직원 수와 참여율 대신 사용자 수를 기록한다. 음수 사용자 수는 거부한다.
- [x] Test 5.2: 업무 묶음 기준정보
  - File(s): `test/integration/infrastructure/json-reference-data-repository.test.ts`
  - Scenarios: 묶음의 업무 ID, 기간별 직원 수, 기본 선택의 형식 검증. 묶음에 없는 업무를 선택하거나, 한 업무의 수요 기준(참여율, 사용자 수)이 빠지면 오류다. 워크북 셀 위치를 기록한다.
- [x] Test 5.3: 시나리오 입력과 모델
  - File(s): `test/unit/application/scenario/scenario-validation.test.ts`, `scenario-model.test.ts`, `prepare-scenario.test.ts`, `test/integration/infrastructure/url-share-state-codec.test.ts`
  - Scenarios: `workloadSetId` 검증, 묶음의 업무만 계산, 사용자 수 입력 검증, 스키마 버전 2→3 변환, 기본 시나리오 생성
- [x] Test 5.4: 화면
  - File(s): `test/unit/presentation/components/context-bar.test.tsx`, `condition-table.test.tsx`
  - Scenarios: 문맥 막대에서 견적 방식을 바꾸면 해당 묶음의 기본 시나리오로 바꾼다. 조건 표는 '업무 단위 견적'에서 참여율 대신 사용자 수를 입력받는다.

#### 5-2 좌석형 구독

- 좌석형 대안(`seat`)을 추가한다. 비용 = 좌석 수 × 좌석당 월 단가 × 개월 수다. 좌석 수는 이 대안을 선택한 업무의 사용자 수 합계를 올림한 값이다. 같은 직원이 여러 업무를 사용할 수 있으므로 기간 직원 수를 상한으로 두고, 최소 좌석 수를 적용한다.
- 좌석 단가는 월 결제와 연 결제 단가를 기록하고, 단가 조건이 1년 이상 약정이면 연 결제 단가를, 그 밖에는 월 결제 단가를 사용한다. 사용하는 결제 방식의 단가가 없으면 미산정이다. 약정 기간은 연 결제 12개월, 월 결제 0개월이다.
- 좌석형 요금은 사용량 한도 안의 비용이므로, 대안 조건 창의 비용 포함 범위에 '사용량 한도 초과분 제외'를 기록한다. 또한 선택 조합에 좌석형 대안이 있으면 결론을 조건부로 표시한다.
- 좌석형 구독은 사람이 직접 사용하는 업무에만 적용한다. 따라서 업무에 사용 방식(사람 사용, 자동 실행)을 기록하고, 자동 실행 업무의 좌석형 칸은 조건 불충족으로 표시한다. 워크북에는 사용 방식 구분이 없으므로 업무 설명으로 분류하고 사유를 기록한다.
- 기준정보: Claude Team Standard(월 $25, 연 $20, 최소 5석), Claude Team Premium(월 $125, 연 $100, 최소 5석), ChatGPT Business(월 $25, 연 $20, 최소 2석), Grok Business(월 $30, 연 결제 단가 없음). 원본은 AI Models Competitive Research N7, N9, N12의 서술형 문장이며 '검증 전'으로 기록한다. 좌석형 대안은 전환 지점 분석에서 제외한다. 좌석형 비용은 토큰 사용량이 아니라 사용자 수로 정해지기 때문이다.

- [x] Test 5.5: 좌석형 구독 비용
  - File(s): `test/unit/domain/services/seat-cost.test.ts`
  - Scenarios: 좌석 수 × 좌석 단가 × 개월 수, 사용자 수 올림, 직원 수 상한, 최소 좌석 수, 사용자 0명이면 0원, 결제 방식별 단가 선택, 단가가 없으면 미산정
- [x] Test 5.6: 좌석형 대안과 조건 충족 정책
  - File(s): `test/unit/domain/entities/deployment-option.test.ts`, `test/unit/domain/policies/eligibility.test.ts`, `decision-gate.test.ts`, `test/unit/domain/services/mix.test.ts`
  - Scenarios: 좌석형 대안 검증, 자동 실행 업무 불충족, 조합의 좌석 비용과 사용자 수 비중 배분, 좌석형 선택 시 조건부 결론
- [x] Test 5.7: 기준정보와 화면
  - File(s): `test/integration/infrastructure/json-reference-data-repository.test.ts`, `test/unit/presentation/components/mix-matrix.test.tsx`, `option-conditions-drawer.test.tsx`
  - Scenarios: 좌석형 대안 형식 검증, 조합 표의 좌석형 열과 경고, 대안 조건 창의 좌석 단가와 포함 범위

#### 5-3 원화 환산

- 기준정보에 환율 기록(1달러당 원화, 기준일, 출처)을 추가한다. 워크북에는 환율이 없으므로 유럽중앙은행 기준 환율(api.frankfurter.dev, 2026-09-25, 1,355.05원)을 기록하고, 2C에서 환율 자동 수집으로 바꾼다.
- 시나리오에 표시 통화(`displayCurrency`, USD 또는 KRW)와 사용자 입력 환율(`exchangeRate`)을 추가한다. 금액은 USD로 계산하고, 결과 DTO를 만들 때 표시 통화로 환산한다. 반면 예산, 운영 고정비처럼 입력값을 다시 보여주는 값은 입력 통화(USD)를 유지한다.
- 환산 근거(환율, 기준일, 출처, 사용자 입력 여부)는 계산 기록에 한 번 기록하고, 근거 창의 마지막 단계로 표시한다. 원화 금액은 `ko-KR` 형식(예를 들어 ₩1.23억)으로 표시한다.

- [x] Test 5.8: 통화 환산
  - File(s): `test/unit/domain/services/currency-conversion.test.ts`
  - Scenarios: USD 금액에 환율을 곱해 KRW로 환산한다. 미산정과 적용 불가 상태는 유지하고, 미산정의 산정 부분 금액도 환산한다. 환율은 0보다 커야 한다.
- [x] Test 5.9: 결과 DTO의 표시 통화
  - File(s): `test/unit/application/use-cases/*.test.ts`, `test/integration/infrastructure/url-share-state-codec.test.ts`
  - Scenarios: 표시 통화 입력 검증, 결과 금액 환산, 입력값 통화 유지, 계산 기록의 환산 근거, 계산 실행 ID에 표시 통화와 환율 반영
- [x] Test 5.10: 화면
  - File(s): `test/unit/presentation/view-models/format.test.ts`, `test/unit/presentation/components/context-bar.test.tsx`, `evidence-drawer.test.tsx`
  - Scenarios: 원화 금액 형식, 문맥 막대의 표시 통화와 환율 입력, 근거 창의 환산 단계

#### REFACTOR: Clean Up Code
- [x] Task 5.11: 금액 표시 경로를 표시 통화 매퍼 하나로 통일하고, 대안 종류별 분기를 한곳으로 모은다.

#### Quality Gate
- [x] Phase 1과 같은 항목

### Phase 6: 최적화 실험과 시나리오 저장

**Goal**: 현재 시나리오의 복사본에 비용 절감 실험 6종을 적용해 다시 계산하는 화면과, 시나리오에 이름을 붙여 저장·불러오기·삭제하는 기능을 추가한다.
**Status**: Complete (2026-09-26, 커밋 96319af, 태그 phase2a-6)

#### 설계 결정 (2026-09-26)

- **실험 종류**: DESIGN.md의 실험 후보 5개를 6종으로 구현한다. 모델 구성(상위 모델 비중), 컨텍스트 조정, 캐시 사용, 배치 처리는 DESIGN.md와 같다. 반면 인프라 조정은 GPU 운영 조건(가동률, 여유율)과 약정 조건(단가 조건)으로 나눈다. 약정 조건은 GPU 임대 단가와 좌석형 결제 방식을 함께 바꾸므로, GPU 운영 조건과 효과를 구분해 표시하기 위해서다.
- **실험 설정의 위치**: 실험 설정은 시나리오 입력의 선택 항목(`experiments`)으로 기록한다. 따라서 공유 링크와 저장한 시나리오가 실험 설정을 함께 보존하고, 저장 기능이 DESIGN.md의 '변경안 저장'을 겸한다. 반면 요약, 조합, 전환 지점, CSV의 계산은 실험 설정을 사용하지 않으므로, 기준 계산의 실행 ID는 실험 설정을 제외하고 만든다. 실험 결과의 실행 ID는 실험 설정을 포함한다.
- **실험 값은 사용자가 입력한다**: DESIGN.md의 규칙에 따라 캐시 비중, 배치 비중, 컨텍스트 감소율, 상위 모델 비중, 가동률의 기본값을 만들지 않는다. 실험은 사용자가 켜고 값을 입력해야 계산하며, 값이 없으면 '입력 필요'로 표시하고 결합 결과에서 제외한다. 입력 칸의 자리 표시는 예시임을 밝힌다.
- **실험의 적용 범위**: 업무 단위 실험(모델 구성, 컨텍스트 조정, 캐시 사용, 배치 처리)은 사용자가 고른 업무에 적용한다. 또한 모든 실험은 적용할 수 있는 업무에만 적용하고, 적용하지 않은 업무는 사유와 함께 표시한다. 예를 들어 캐시 단가가 없는 대안을 선택한 업무는 '캐시 단가 없음'으로 표시한다. 적용하지 않은 업무의 비용은 기준 시나리오와 같으므로, 단가를 모르는 부분을 0원으로 대체하지 않는다는 1차 원칙과 같은 취지다.
- **결합 결과**: 켠 실험을 모두 한 복사본에 적용해 전체를 다시 계산한다. 개별 절감액의 합과 결합 절감액의 차이를 '실험 간 중복 효과'로 표시하며, 개별 절감액을 더해 결합 결과로 쓰지 않는다. 적용 순서는 모델 구성, 컨텍스트 조정, 캐시 사용, 배치 처리, 약정 조건, GPU 운영 조건이다. 따라서 모델 구성 실험으로 나눈 요청에도 캐시 사용과 배치 처리 실험을 적용한다.
- **캐시·배치 단가의 근거**: 워크북에는 Claude Haiku 4.5의 캐시 읽기 단가($0.10/1M)와 배치 할인(50%)만 있다('AI Source Model Cost Data Colle'!L10). 따라서 Closed API 대안 3개의 5분 캐시 쓰기 단가와 Sonnet 4.6, Opus 4.8의 캐시 읽기 단가와 배치 할인율은 Anthropic 공식 가격 문서(https://platform.claude.com/docs/en/about-claude/pricing, 2026-09-26 확인)를 원본 위치로 기록한다. 공식 문서의 기본 단가는 워크북 단가(1/5, 3/15, 5/25)와 같다. 반면 Open API 대안 3개는 공개 모델 여러 개의 평균 단가이고 공급업체마다 조건이 다르므로 기록하지 않고, 기준정보의 알려진 문제로 남긴다.
- **캐시·배치 산식**: API 비용 = (입력 토큰 × {(1 − 읽기 비중 − 쓰기 비중) × 입력 단가 + 읽기 비중 × 캐시 읽기 단가 + 쓰기 비중 × 캐시 쓰기 단가} + 출력 토큰 × 출력 단가) ÷ 100만 × (1 − 배치 비중 × 배치 할인율)이다. 공식 문서에 따라 캐시 단가와 배치 할인을 함께 적용하며, 산식 ID는 'api.token_cost_discounted'다. 캐시 단가나 배치 할인율이 없으면 해당 부분은 미산정이고, 확인된 부분은 부분합으로 보존한다. 또한 GPU 대안의 캐시와 배치는 처리량 근거가 없으므로 적용하지 않는다.
- **모델 구성 실험**: 업무의 요청 중 상위 모델 비중만 현재 대안으로 처리하고, 나머지는 사용자가 고른 하위 등급 대안(API 또는 GPU)으로 처리한다. 계산은 업무를 두 수요로 나누어 다시 계산한다. 하위 대안이 요구 품질 등급보다 낮으면 차단하지 않고 '요구 품질 등급 미충족 요청 비중'을 영향으로 표시한다. 반면 데이터 처리, 사용 방식, 응답 속도 조건을 위반하는 하위 대안과 좌석형 대안을 선택한 업무에는 적용하지 않는다.
- **배치 처리 실험**: 사람이 응답을 기다리지 않는 자동 실행 업무 중 응답 속도 목표가 없는 업무에만 적용한다.
- **GPU 운영 조건 실험**: 가동률은 기준정보의 처리량 가정(가동률 75%)에 대한 비율로 처리량 곡선을 포함한 GPU당 처리량을 바꾼다. 예를 들어 가동률 90%는 처리량을 1.2배로 바꾸며, 가정으로 바꾼 처리량이므로 추정값으로 표시한다. 또한 가동률을 높이거나 여유율을 낮추면 응답 지연과 수요 증가 대응의 영향을 표시한다.
- **약정 조건 실험**: 새 단가 조건으로 GPU 임대 대안의 단가와 좌석형 대안의 결제 방식을 다시 정하고, 대안별 약정 기간을 영향으로 표시한다. 단가는 기준정보에 있으므로 유스케이스가 새 단가 조건의 대안을 만들고, 도메인 서비스는 그 대안의 임대 단가와 좌석 구독 조건만 가져온다.
- **실험 설정의 검사 범위**: 실험 설정은 실험 화면의 유스케이스만 검사한다. 따라서 잘못된 실험 값이 있어도 다른 화면은 계속 계산한다. 반면 실험 화면은 실험마다 '꺼짐', '입력 필요', '입력 오류', '계산 가능' 상태를 표시하고, 입력 오류가 있는 실험을 제외한 나머지 실험은 계속 계산한다. 저장소와 공유 링크는 실험 설정의 구조만 검사한다.
- **업무 묶음 전환**: 견적 방식을 바꾸면 실험 설정은 유지하고, 실험을 적용할 업무는 새 묶음에 있는 업무만 남긴다. 업무 ID는 묶음마다 다르므로 업무 단위 실험은 대개 '입력 필요' 상태가 된다.
- **시나리오 저장**: 기존 `ScenarioRepository` 포트에 삭제와 손상 항목 수 보고를 추가하고, 브라우저 저장소 어댑터를 유지한다. 같은 이름으로 저장하면 거부하고 덮어쓰기를 선택하게 한다. 저장한 시나리오를 불러오면 현재 시나리오를 바꾸고, 이전 버전 형식은 공유 링크와 같은 변환 함수로 읽는다. 계획 2B에서 Postgres 어댑터로 바꿀 때 유스케이스는 바꾸지 않는다.

#### 단계 구성

- 6-1: 캐시·배치 단가 기준정보, API 비용 확장, 실험 계산 서비스(도메인)
- 6-2: 실험 설정 입력과 검사, `RunOptimizationExperiments` 유스케이스
- 6-3: `/experiments` 화면과 실험 효과 차트
- 6-4: 시나리오 저장·목록·불러오기·삭제 유스케이스와 화면

#### RED: Write Failing Tests First
- [x] Test 6.1: 캐시와 배치 단가
  - File(s): `test/unit/domain/services/api-cost.test.ts`, `test/unit/domain/services/mix.test.ts`, `test/unit/domain/entities/deployment-option.test.ts`, `test/integration/infrastructure/json-reference-data-repository.test.ts`, `test/unit/application/scenario/scenario-model.test.ts`
  - Scenarios: 캐시 읽기·쓰기 비중만큼 입력 토큰에 캐시 단가를 적용하고, 배치 비중만큼 배치 할인율을 적용한다. 비중이 모두 0이면 기존 산식과 근거를 유지한다. 단가가 없으면 해당 부분은 미산정이고 부분합을 보존한다. 기준정보의 캐시·배치 단가 형식과 범위(할인율 0 초과 1 미만, 근거 없는 0원 단가 거부)를 검사한다.
- [x] Test 6.2: 실험 적용과 결합
  - File(s): `test/unit/domain/services/experiment.test.ts`
  - Scenarios: 실험 6종의 적용 대상과 제외 사유, 입력 복사본 사용(기준 입력 불변), 정해진 적용 순서, 상위 모델 비중의 수요 분할, 가동률의 처리량 비율, 약정 조건의 단가 교체, 영향(품질 등급, 응답 속도, 약정 기간, 가동률, 여유율)
- [x] Test 6.3a: 실험 유스케이스
  - File(s): `test/unit/application/use-cases/run-optimization-experiments.test.ts`, `test/unit/application/scenario/experiment-settings.test.ts`, `test/integration/infrastructure/url-share-state-codec.test.ts`, `test/unit/application/use-cases/switch-workload-set.test.ts`
  - Scenarios: 실험별 결과와 결합 결과, 실험 간 중복 효과, 업무별 금액(나눈 요청 합산), 입력 필요와 입력 오류 상태, 표시 통화 환산, 실험 설정 입력 검사, 기준 실행 ID가 실험 설정과 무관한지 확인, 공유 링크의 실험 설정 왕복 복원, 업무 묶음 전환 시 실험 범위 제한
- [x] Test 6.3b: 저장 유스케이스
  - File(s): `save-scenario.test.ts`, `list-scenarios.test.ts`, `load-scenario.test.ts`, `delete-scenario.test.ts`
  - Scenarios: 저장, 목록, 불러오기, 삭제, 이름 중복과 덮어쓰기, 손상된 저장 항목 제외
- [x] Test 6.4a: 실험 화면
  - File(s): `test/unit/presentation/components/experiments-screen.test.tsx`, `experiment-effect-chart.test.tsx`, `experiment-totals.test.tsx`, `test/unit/presentation/view-models/experiment-edits.test.ts`, `experiment-effect-chart.test.ts`, `experiment-text.test.ts`
- [x] Test 6.4b: 저장 화면
  - File(s): `scenario-library.test.tsx`, `context-bar.test.tsx`, `scenario-store.test.tsx`, `side-drawer.test.tsx`
- [x] Test 6.5a: 실험 화면 흐름
  - File(s): `test/e2e/experiments.spec.ts`, `test/e2e/layout.spec.ts`
  - Scenarios: 실험을 켜고 값을 입력하면 계산 결과를 표시하고 새로 고쳐도 실험 설정을 유지한다. 실험 화면이 1920×1080, 2560×1440, 1440×900, 390×844 배치 규칙을 통과하고, 실험 설정을 내려 보는 동안 실험 효과를 문맥 막대 아래에 고정한다.
- [x] Test 6.5b: 저장 흐름
  - File(s): `test/e2e/scenario-library.spec.ts`
  - Scenarios: 시나리오를 저장하고 새로 고친 뒤 목록에서 불러온다.

#### GREEN: Implement to Make Tests Pass
- [x] Task 6.6: 캐시·배치 단가 기준정보와 API 비용 확장, 실험 서비스
  - File(s): `deployment-option.ts`, `api-cost.ts`, `mix.ts`, `src/domain/services/experiment.ts`, `reason-codes.ts`, `schema.ts`, `json-reference-data-repository.ts`, `scenario-model.ts`, `2026-06-workbook.json`
- [x] Task 6.7a: 실험 유스케이스
  - File(s): `src/application/use-cases/run-optimization-experiments.ts`, `src/application/scenario/experiment-settings.ts`, `src/application/dtos/experiments-view.ts`, `scenario-input.ts`, `mix-evaluation.ts`, `switch-workload-set.ts`, `scenario-schema.ts`, `experiment.ts`
- [x] Task 6.7b: 저장 유스케이스
  - File(s): `save-scenario.ts`, `list-scenarios.ts`, `load-scenario.ts`, `delete-scenario.ts`, `local-storage-scenario-repository.ts`, `clock.ts`, `id-generator.ts`, `system-services.ts`
- [x] Task 6.8a: `/experiments` 화면
  - File(s): `src/app/experiments/`, `src/presentation/components/experiments-screen.tsx`, `experiment-card.tsx`, `experiment-effect-chart.tsx`, `experiment-totals.tsx`, `experiment-workload-table.tsx`, `src/presentation/view-models/experiment-*.ts`, `nav-rail.tsx`, `container.ts`
- [x] Task 6.8b: 문맥 막대의 저장·불러오기
  - File(s): `scenario-library.tsx`, `context-bar.tsx`, `scenario-store.tsx`, `shell-client.tsx`, 화면 4개의 `*-page.tsx`

#### REFACTOR: Clean Up Code
- [x] Task 6.9: 시나리오 복사와 비교 코드를 요약 화면의 기준안 비교와 공유한다.

#### Quality Gate
- [x] Phase 1과 같은 항목

### Phase 7: 모델·가격 목록, 인쇄용 보고서, JSON 내보내기

**Goal**: 모델과 공급 채널별 단가를 비교하는 목록 화면, 인쇄용 보고서, JSON 내보내기를 추가하고 2A 성공 기준을 점검한다.
**Status**: Complete (2026-09-27, 태그 phase2a-7)

#### 설계 결정 (2026-09-26)

- **모델 목록의 원본과 연결 규칙**: 모델 단가표('AI Source Model Cost Data Colle'!B10:K43)의 34개 모델을 모델 목록의 기준으로 사용한다. 비용 분석표('Cost Analysis'!B21:H233, 단가 기록 213행)의 이름 36개, 모델 조사표('AI Models Competitive Research'!C7:P20)의 기록 14개, 대시보드 대안의 모델 표기는 이름이 정확히 같거나 별칭 사전에 있는 경우에만 모델에 연결하고, 나머지는 '연결 안 됨'으로 표시한다. 예를 들어 'Qwen3.6'은 비용 분석표의 업무 블록 4개에서 Qwen3.7-Plus와 같은 단가(0.276/1.101)로 기록되어 있지만, 같은 모델인지 원문으로 확인할 수 없으므로 연결하지 않는다. 또한 'Sarvam-105B'는 모델 단가표에 없고, 'DeepSeek V4'와 'Meta Llama 4 (Scout / Maverick)'는 두 모델을 함께 설명하는 조사 기록이므로 한 모델에 연결하지 않는다.
- **모델 목록 기준정보의 위치**: 모델 목록은 계산에 사용하지 않으므로, 계산용 릴리스 문서와 분리한 JSON(`catalogs/2026-06-workbook-models.json`)과 별도 포트(`ModelCatalogRepository`)로 제공한다. 목록 JSON에는 같은 `releaseId`를 기록하고, 목록 화면에서만 불러온다. 따라서 다른 화면의 번들 크기와 계산 경로는 바뀌지 않는다.
- **공급 채널**: 채널은 모델을 조달하는 방식이며, 대시보드 대안의 종류와 같게 'API(토큰 단가)', 'GPU 임대·구매', '좌석 구독'으로 구분한다. API 채널에는 워크북의 단가 기록(모델 단가표, 비용 분석표, 모델 조사표)과 그 모델을 사용하는 API 대안을 둔다. GPU 채널과 좌석 채널에는 그 모델을 사용하는 GPU 대안과 좌석형 대안의 단가를 둔다. 반면 워크북은 API 단가 기록마다 제공 경로(공급사 API, 클라우드 마켓플레이스 등)를 적지 않고, 일부 설명에만 제공 경로를 적는다. 예를 들어 비용 분석표의 설명(Cost Analysis!B18)은 Nemotron 3 Ultra, DeepSeek‑V4‑Pro, Llama 4 Maverick의 단가가 NeoCloud API 단가이고, 다른 공개 가중치 모델은 개발사 API 단가라고 기록한다. 따라서 API 단가 기록은 출처 시트로 구분하고, 제공 경로를 추정하지 않는다. 비용 분석표 B18의 제공 경로는 목록 원본 설명에 적고, NeoCloud API 단가로 적힌 3개 모델은 비용 분석표 단가 기록의 비고에도 적는다. 반면 모델 조사표의 가격 모델과 공통 지표는 원문 표기를 그대로 표시하므로, 원문에 적힌 제공 경로가 그 값에 함께 표시될 수 있다(목록 D1 반영 후 정정, 두 번째 재검토 문서 D1 반영 후 정정).
- **같은 모델의 채널별 단가 비교**: 모델 상세에서 채널별 단가를 한 표로 보여준다. 단위가 다른 단가(토큰 백만 개당, GPU 시간당, 좌석당 월)는 서로 환산하거나 순위를 매기지 않고, GPU 단가와 토큰 단가의 비교는 전환 지점 화면으로 안내한다. 또한 같은 단위의 API 단가 기록이 서로 다르면 '단가 기록 불일치'로 표시한다. 예를 들어 Nemotron 3 Ultra는 모델 단가표가 5/2.5, 비용 분석표가 0.6/3.6, 모델 조사표가 0.5/2.5다.
- **공통 지표**: 컨텍스트 창, 최대 출력 토큰, 응답 속도, 벤치마크 점수를 측정 항목, 값, 출처, 측정일로 기록한다. 워크북은 측정일을 기록하지 않으므로 측정일은 '미기재'로 표시하고, 값은 원문 표기를 그대로 사용한다. 또한 벤치마크는 모델마다 항목이 다르므로 모델 사이의 순위로 사용하지 않는다.
- **필터**: 품질 등급(Basic, Balanced, Flagship), 공급 채널(API, GPU, 좌석 구독), 공개 여부(공개 가중치, 비공개)를 유스케이스 입력으로 받는다. 채널 필터는 그 채널의 단가 기록이 있는 모델만 남긴다. 목록 단가는 기준정보 통화(USD)로 표시한다.
- **보고서와 JSON 내보내기**: 보고서 유스케이스(`BuildReport`)는 요약 화면과 조합 화면이 사용하는 계산 함수를 한 번 준비한 시나리오(`prepareScenario`)에 적용해 보고서 읽기 모델을 만든다. 따라서 보고서와 JSON의 계산 실행 ID와 금액은 화면과 같다. JSON 내보내기(`ExportResultJson`)는 같은 읽기 모델을 직렬화하며, 미산정 금액은 `null`과 사유 코드로 기록하고, 기준정보 버전, 가격 기준, 검증 상태, 환율 기록을 포함한다. 인쇄용 보고서(`/report`)는 A4 폭에 맞춘 인쇄 스타일을 사용하고, 문맥 막대와 이동 막대는 인쇄하지 않는다.
- **실험 화면과 보고서 화면의 금액 근거 (2026-09-27 추가)**: 1차 성공 기준의 금액 근거를 새 화면에도 적용한다. 실험 유스케이스는 합계를 조합 화면과 같은 형식(`MixTotalsDto`)으로 반환하고, 업무별 금액에 기간별 금액과 근거를 추가한다. 반면 기준 시나리오의 수요 근거는 실험이 수요를 바꾸므로 업무별 근거에 넣지 않는다. 화면은 유스케이스가 전달한 금액과 근거를 모으기만 하고 금액을 다시 계산하지 않으며, 보고서의 근거 보기 버튼은 화면에서만 표시하고 인쇄하지 않는다.

#### 단계 구성

- 7-1: 모델 목록 기준정보(목록 JSON, 스키마, 저장소 어댑터)와 별칭 연결 규칙
- 7-2: 모델 목록 유스케이스(필터, 채널별 단가, 단가 기록 불일치, 연결 안 됨)
- 7-3: `/catalog` 화면
- 7-4: 보고서와 JSON 내보내기 유스케이스, JSON 어댑터
- 7-5: `/report` 화면과 JSON 내보내기 버튼
- 7-6: 2A 성공 기준 점검과 정리

#### RED: Write Failing Tests First
- [x] Test 7.1: 모델 목록 기준정보
  - File(s): `test/integration/infrastructure/json-model-catalog-repository.test.ts`, `test/unit/domain/services/model-catalog.test.ts`, `test/integration/infrastructure/container.test.ts`
  - Scenarios: 워크북 모델 단가 기록('AI Source Model Cost Data Colle' 시트)과 모델 조사 기록('AI Models Competitive Research' 시트)의 형식 검증, 별칭 사전으로만 모델을 연결하고 연결하지 못한 이름은 '연결 안 됨'으로 표시한다.
- [x] Test 7.2: 모델 목록 유스케이스
  - File(s): `test/unit/application/use-cases/list-model-catalog.test.ts`
  - Scenarios: 품질 등급, 공급 채널, 공개 여부 필터, 같은 모델의 채널별 단가 비교, 공통 지표 표(측정 항목, 값, 출처, 측정일)
- [x] Test 7.3: 보고서와 JSON 내보내기
  - File(s): `test/unit/application/use-cases/build-report.test.ts`, `export-result-json.test.ts`, `test/unit/application/mappers/result-document.test.ts`, `test/integration/infrastructure/json-result-exporter.test.ts`, `container.test.ts`
  - Scenarios: 화면과 같은 계산 실행 ID, 미산정 값은 `null`과 사유, 가격 버전과 환율 기록 포함
- [x] Test 7.4: 화면
  - File(s): `test/unit/presentation/components/catalog-screen.test.tsx`, `test/unit/presentation/view-models/catalog-view.test.ts`, `test/unit/presentation/view-models/report-view.test.ts`, `test/unit/presentation/components/report-view.test.tsx`, `report-screen.test.tsx`
- [x] Test 7.5: 흐름과 최종 배치
  - File(s): `test/e2e/catalog.spec.ts`, `test/e2e/report.spec.ts`, `test/e2e/layout.spec.ts`
  - Scenarios: 인쇄 매체에서 보고서가 A4 폭에 맞게 배치된다. 모든 화면이 3개 해상도 배치 규칙을 통과한다.

#### GREEN: Implement to Make Tests Pass
- [x] Task 7.6: 모델 목록 기준정보와 별칭 사전
  - File(s): `catalogs/2026-06-workbook-models.json`, `catalog-schema.ts`, `json-model-catalog-repository.ts`, `src/domain/services/model-catalog.ts`, `src/application/reference-data/model-catalog.ts`, `model-catalog-repository.ts`
- [x] Task 7.7: 목록, 보고서, JSON 유스케이스와 어댑터
  - File(s): `src/application/use-cases/list-model-catalog.ts`, `build-report.ts`, `export-result-json.ts`, `src/application/dtos/report.ts`, `result-document.ts`, `src/application/mappers/result-document.ts`, `src/infrastructure/export/json-result-exporter.ts`, `file-name.ts`
- [x] Task 7.8: `/catalog`, `/report` 화면
  - File(s): `src/app/catalog/`, `src/app/report/`, `src/presentation/components/catalog-screen.tsx`, `report-view.tsx`, `report-screen.tsx`, `src/presentation/view-models/report-view.ts`, `tipping-text.ts`

#### REFACTOR: Clean Up Code
- [x] Task 7.9: 성공 기준 전체 점검, 사용하지 않는 컴포넌트와 문구 제거

#### Quality Gate
- [x] Phase 1과 같은 항목
- [x] 2A 성공 기준 10개 점검 결과를 Notes에 기록

## Risk Assessment

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| 화면 구조 변경으로 1차 E2E 14개가 실패한다 | High | Medium | 단계마다 E2E를 갱신하고, 선택자는 역할과 접근성 이름 기준을 유지한다 |
| 시나리오 스키마 변경으로 이미 공유한 링크를 복원하지 못한다 | Medium | High | 버전 변환 함수와 버전 1 링크 고정 테스트를 유지한다 |
| A100 처리량 곡선이 없어 응답 속도 조건을 판정하지 못한다 | High | Medium | '확인 필요' 상태로 표시하고 결론을 조건부로 표시한다. 2C에서 InferenceX 곡선을 연동한다 |
| 워크북의 구독 요금이 서술형 문장이라 값을 잘못 해석한다 | Medium | Medium | 원문 셀 위치와 원문 문장을 근거에 기록하고 '검증 전'으로 표시한다 |
| 우위 판정과 실험 결합으로 계산량이 늘어 화면이 느려진다 | Medium | Medium | 조합 화면 계산 시간을 측정해 200ms를 넘으면 계산 결과 재사용을 적용한다 |
| 넓은 화면 전용 배치 때문에 1440px 이하에서 배치가 깨진다 | Medium | Medium | 1440×900을 배치 규칙 테스트에 포함하고, 1280px 미만에서는 1열 배치로 전환한다 |
| 공통 틀 변경이 화면 3개에 동시에 영향을 준다 | Medium | High | 1단계에서 기존 화면을 그대로 옮긴 뒤 화면별 재구성을 다음 단계로 분리한다 |

## Rollback Strategy

### If Phase 1 Fails
- `src/app/layout.tsx`, `layout.module.css`, 새 공통 틀 컴포넌트를 되돌리고, `use-initial-scenario.ts` 경로를 복원한다.

### If Phase 2~4 Fails
- 해당 화면 컴포넌트와 유스케이스 변경을 되돌린다. 스키마 버전을 올린 경우 변환 함수는 유지해 이미 발급한 링크를 읽을 수 있게 한다.

### If Phase 5~7 Fails
- 새 기준정보 필드는 선택 항목으로 추가하므로, 해당 단계의 화면과 유스케이스만 되돌려도 기존 계산은 유지된다.

각 단계는 커밋과 `phase2a-N` 태그로 구분하고, 실패하면 해당 커밋을 되돌린 뒤 main을 직전 태그 상태로 유지한다.

## Progress Tracking

- Phase 1: 100%
- Phase 2: 100%
- Phase 3: 100%
- Phase 4: 100%
- Phase 5: 100%
- Phase 6: 100%
- Phase 7: 100% (7-1 모델 목록 기준정보, 7-2 모델 목록 유스케이스, 7-3 모델 목록 화면, 7-4 보고서와 JSON 내보내기 유스케이스, 7-5 보고서 화면, 7-6 예외 처리, 키보드 스크롤, 성공 기준 점검, 검토 결함 수정, 수정 커밋 재검토 결함 수정 완료, 두 번째 재검토 결함 수정 완료, 세 번째 재검토 결함 수정 완료, 네 번째 재검토 결함 수정 완료, 다섯 번째 재검토 결함 수정 완료, 여섯 번째 재검토 결함 수정 완료, 일곱 번째 재검토 결함 수정 완료, 여덟 번째 재검토 결함 수정 완료, 아홉 번째 재검토 결함 수정 완료, 열 번째 재검토 결함 수정 완료)

Overall: 100% (7단계 모두 완료)

## Notes & Learnings

### 착수 전 점검 (2026-09-26)

- 배포된 1차 화면을 1920×1080, 2560×1440, 1440×900, 390×844로 캡처해 점검했다. 모든 화면의 본문은 최대 1,320px(여백 제외 약 1,280px)이며, 가로 넘침은 없었다.
- 요약 화면은 '확인이 필요한 가정' 카드 높이가 약 700px이고 같은 행의 다른 카드 2개는 약 150~180px이다. 따라서 두 카드 아래에 약 500px의 빈 공간이 생긴다. 기간별 비용 표는 폭의 절반만 사용하고, 요약 화면에는 차트가 없다.
- 조합 화면은 대안 9개 열을 약 950px에 배치해 열 제목이 3~5줄로 줄바꿈되고 모델 이름이 생략 부호로 줄어든다. 칸 아래의 '근거' 링크 36개는 칸 높이에 따라 정렬이 맞지 않는다. 입력 목록은 왼쪽 열에서 약 1,000px 높이를 차지하고, 합계는 표 아래에 있다.
- 전환 지점 화면은 차트 폭이 약 800px이고, 곡선 끝 이름표 'NeoCloud GPU · A100'과 'Open API · Balanced'가 겹친다. 측정값 파일 입력은 브라우저 기본 버튼('Choose File')을 사용한다.
- 화면마다 제목과 2~3줄 설명이 있어 결과 영역이 약 250px 아래에서 시작한다.
- InferenceX 공개 API(`https://inferencex.semianalysis.com/api/v1`)는 인증 없이 사용할 수 있고, `views/inference`, `views/calculator`, `views/gpu-specs` 등을 제공한다. 웹사이트는 '© 2026 semianalysis.com. All rights reserved.'로 표기하며 데이터 이용 조건을 명시하지 않는다. 사용자는 출처를 표기하고 연동하기로 결정했다(2C).

### Phase 1 결과 (2026-09-26)

- RED 확인: 새 단위 테스트는 모듈 없음 3건, '화면 설명' 버튼 없음 2건, 분석 기록 없음 1건으로 실패했다. 배치 규칙 E2E는 로컬에서 확인할 수 없었다. `next build`가 테스트 파일까지 타입 검사하므로, 구현 전 모듈을 참조하는 테스트가 있으면 빌드가 멈추기 때문이다. 따라서 1차 버전이 배포된 프로덕션 주소를 대상으로 실행했고, 넓은 화면 9건은 문맥 막대가 없어 실패했으며 좁은 화면 3건은 통과했다.
- 문맥 막대는 현재 시나리오를 `CalculateScenario`로 계산한 계산 실행 ID를 표시한다. 전환 지점 화면의 조작 값이 계산을 바꾸면 계산 실행 ID가 달라지므로, 전환 지점 화면 안에 '분석 조건을 반영한 계산 실행 ID'를 따로 표시한다. 문맥 막대의 CSV 내보내기는 시나리오 계산 결과를 내보내므로 파일의 계산 실행 ID는 문맥 막대의 ID와 같다. E2E는 두 ID가 같은지 확인한다.
- 공유 저장소는 사용자가 시나리오나 보기 상태를 바꿀 때와 화면 위치가 바뀔 때 주소를 기록하고, 처음 불러올 때는 기록하지 않는다. 화면 컴포넌트는 처음 표시될 때 같은 시나리오 객체로 변경 함수를 호출하므로, 저장소는 같은 객체이면 아무것도 하지 않는다. 또한 요약 화면의 '가정 변경' 링크는 `next/link`로 바꿔 화면을 옮겨도 저장소를 유지한다.
- 캡처 검토(1920×1080, 2560×1440, 1440×900, 390×844): 공통 틀은 기준을 충족했다. 가로 넘침은 0px이고, 이동 막대는 화면 높이 전체를 차지하며, 문맥 막대는 넓은 화면에서 한 줄로 표시되고, 본문은 이동 막대 오른쪽의 전체 폭을 사용한다. 좁은 화면에서는 문맥 막대가 3줄이 되어 본문을 가리므로 1024px 미만에서는 상단에 고정하지 않도록 바꿨다.
- 화면 내부의 구도 문제는 다음 단계로 넘긴다. 요약 화면은 2560×1440에서 가정 카드 옆에 약 350px 높이의 빈 공간이 남고, 기간별 비용 표는 폭 약 440px만 사용한다(Phase 2). 조합 화면은 1440×900에서 이동 막대가 208px를 차지해 1차 버전보다 표 폭이 좁아졌고, 표 안의 가로 스크롤 영역에서 On-premise 열이 잘려 보인다. 또한 1920×1080에서도 모델 이름이 생략 부호로 줄어든다(Phase 3). 전환 지점 화면은 제목과 경고 배너 사이에 빈 상태 문장 줄이 약 40px 남는다(Phase 4).
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(157개 모듈, 위반 0건), 단위 테스트 855개 통과(줄 커버리지 98.3%, 문맥 막대 94.5%), `pnpm build`, E2E 27개 통과(1차 흐름 15개, 배치 규칙 12개), `pnpm screens` 가로 넘침 0px.

### Phase 2 결과 (2026-09-26)

- RED 확인: 단위 비용, 예산 비교, 예산 입력 검증, 요약 유스케이스, 스키마 버전 2 이전, 요약 화면 컴포넌트 테스트를 먼저 작성하고 모듈 없음과 기대값 불일치로 실패하는 것을 확인했다. 또한 구현 전에 테스트의 기대값 3건을 바로잡았다. 예를 들어 기간별 막대의 대안 순서는 기준정보의 대안 순서를 따르고, 1년차 기준안 합계는 $6.36K이며, 가정별 영향 차트의 막대 위치는 33.333%와 66.667%다.
- 단위 비용의 정의: 사용자 1인당 월 비용은 비용 ÷ Σ(기간 직원 수 × 기간 개월 수)이고, 요청 1건당 비용은 비용 ÷ Σ(기간 요청 수)다. 사용자·월이나 요청 수가 0이면 적용 불가(ZERO_REQUESTS)로 표시한다. 예산 대비 차이는 전망 − 예산이고, 비율은 차이 ÷ 예산이다. 예산이 0이면 비율은 적용 불가(ZERO_BUDGET)다.
- 시나리오 스키마를 버전 2로 올리고 예산 항목을 추가했다. 버전 1 공유 링크와 저장값은 읽을 때 버전 2로 변환하므로 기존 링크를 그대로 열 수 있다.
- 계획과 다르게 구현한 사항: 첫째, 예산 입력은 계획의 '시나리오 입력판' 대신 요약 화면의 '예산 대비' 지표에 두었다. 예산은 핵심 지표와 기간별 표에서 바로 비교하는 값이므로, 결과 옆에서 입력하고 즉시 확인하는 흐름이 더 짧기 때문이다. 조합 화면의 입력판은 Phase 3에서 재구성하므로, 그때 예산 입력을 함께 둘지 다시 판단한다. 둘째, 가정별 영향 차트는 SVG 대신 HTML 목록과 CSS 막대로 구현했다. 따라서 가정 이름과 금액 설명의 줄바꿈을 브라우저가 처리하고, 화면 낭독기가 목록으로 읽을 수 있다. 셋째, 1차 버전의 '기준안 대비' 카드는 삭제하고 같은 금액과 근거 보기를 핵심 지표의 '기준안 대비' 칸으로 옮겼다.
- REFACTOR: 근거 버튼을 `EvidenceButton` 하나로 통일했다(요약, 조합, 전환 지점 화면의 6개 컴포넌트). 카드의 여백과 모서리 값은 토큰(`--card-radius`, `--card-padding`)으로 모으고, 같은 높이 행은 `DashboardRow`, 카드는 `Panel`로 정리했다. 또한 처리량과 예산을 비우는 코드를 `withScenarioField` 하나로 합쳤다.
- 캡처 검토에서 찾아 고친 문제: 첫째, 차트 너비를 `useEffect`에서 측정해 첫 화면이 기본 너비 720px로 그려졌다가 다시 그려졌다. 첫 화면 캡처에서 차트가 카드 폭보다 약 200px 좁았으므로, `useLayoutEffect`에서 그리기 전에 처음 너비를 측정하도록 바꿨다. 이 변경은 전환 지점 차트에도 적용된다. 둘째, 전체 페이지 캡처에서 이동 막대 배경이 화면 높이(1080px)에서 끊겼다. 따라서 이동 막대 열이 문서 끝까지 배경을 채우고 막대만 위쪽에 고정하도록 바꿨다. 셋째, '기준안 대비' 지표의 근거 버튼 2개가 같은 '근거' 표기여서 구분할 수 없었다. 보이는 표기를 '차이 근거', '기준안 합계 근거'로 바꾸고, 보이는 표기가 버튼 이름에 포함되는지 테스트한다. 넷째, 기간별 표의 예산 대비 금액에 + 부호가 없어 핵심 지표(+$245K)와 표기가 달랐고, 예산 열은 다른 금액과 글꼴이 달랐다. 따라서 차이 금액 표시(`signed`)와 금액 표시 컴포넌트(`MoneyAmount`)를 추가했다.
- 캡처 결과: 1920×1080에서는 핵심 지표 5개, 결론, 결론 표시 조건 점검, 결론이 달라지는 조건, 기간별 비용 차트, 가정별 영향 차트가 첫 화면에 보이고, 같은 행 카드의 높이가 같다. 2560×1440에서는 기간별 표까지 첫 화면에 보인다. 반면 1440×900에서는 핵심 지표와 결론까지 첫 화면에 보이고, 차트는 스크롤해야 보인다. 예산 입력 흐름(누적 예산, 기간별 예산, 예산 삭제)과 기간 막대의 근거 보기도 1920×1080에서 캡처로 확인했고, 콘솔 오류는 없었다.
- Phase 3 전달 사항: 조합 표의 칸마다 있는 근거 버튼이 통일한 테두리 모양으로 바뀌어 표가 이전보다 무거워 보인다. 따라서 조합 표를 재구성할 때 근거 보기를 칸 선택 후 상세 영역으로 옮기는 방안을 검토한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(175개 모듈, 위반 0건), 단위 테스트 960개 통과(구문 커버리지 98.6%, 분기 커버리지 91.1%), `pnpm build`, E2E 28개 통과(요약 화면 배치 규칙 1개 추가), `pnpm screens` 가로 넘침 0px와 콘솔 오류 0건.

### Phase 3 결과 (2026-09-26)

- RED 확인: 우위 판정, 운영 준비 조건, 수요 가정 수정과 검증, 기준정보 스키마, 조합 유스케이스, 조합 화면 컴포넌트(조합 표, 조건 표, 운영 준비 조건 창), 조합 화면 배치(E2E) 테스트를 먼저 작성하고, 모듈 없음과 기대값 불일치로 실패하는 것을 확인했다. 또한 구현 중에 조건 표 테스트 1건을 바로잡았다. 예를 들어 되돌리기 버튼을 누른 뒤에도 '사용자 입력' 설명을 기대한 검증은 되돌리기 전과 후를 나눈 테스트 2개로 바꿨다.
- 우위 판정 기준: 같은 업무에서 다른 대안의 '선택 시 조합 합계'가 같거나 낮고 품질 등급이 같거나 높으며, 둘 중 하나가 더 좋으면 우위를 잃는다. 업무 배분 금액 대신 선택 시 합계를 사용하는 이유는 공유 GPU를 쓰는 대안의 추가 비용을 반영하기 때문이다. 반면 비용을 산정하지 못한 칸과 조건을 충족하지 않는 칸은 판정에서 제외한다. 또한 선택 칸과 기준안 칸은 우위를 잃어도 표시하고 '더 나은 대안'을 함께 알린다. 워크북 기본 시나리오에서는 On-premise GPU · A100 열 전체가 우위를 잃어 숨겨지고, 리서치·의사결정의 선택 대안(NeoCloud GPU · A100)은 Open API · Balanced에 우위를 잃는다.
- 운영 준비 조건: 워크북에는 필요 인력(FTE)과 도입 기간 자료가 없으므로, 9개 대안 모두 두 항목을 '미확인'으로 표시하고 사유를 기록했다. GPU 대안의 필요 인력에는 관련 자료로 자체 구축 대안의 인력비 셀(Infra TCO!U72:X72)을 표시한다. API 대안의 약정 기간은 0개월(약정 없음)이고, 토큰 단가 셀을 원본 위치로 기록했다. 반면 GPU 임대 대안의 약정 기간은 시나리오의 단가 조건으로 정하므로(예를 들어 1년 예약은 12개월) 기준정보에 값을 둘 수 없고, 기준정보 저장소가 이 규칙을 검사한다. 구매 대안의 약정 기간은 3년 TCO 셀(Infra TCO!P76)을 관련 자료로 두고 '미확인'으로 표시한다.
- 수요 가정: 업무별 1인당 일 요청 수, 요청당 입력·출력 토큰, 배수, 월 근무일을 조건 표에서 바꿀 수 있다. 바꾼 값은 시나리오의 `workloads[].demand`에 저장하고, 스키마 버전은 2로 유지했다. 따라서 수요 가정을 바꾸지 않은 기존 시나리오와 공유 링크는 계산 실행 ID가 달라지지 않는다. 또한 기준값과 같은 값을 입력하거나 되돌리기 버튼을 누르면 입력값을 삭제하고, 민감도 분석의 토큰 가정은 사용자 입력보다 우선한다. 용어는 화면, 근거, 기준정보 검사 문구에서 '월 사용일'을 '월 근무일'로 통일했다.
- 계획과 다르게 구현한 사항: 첫째, 계획의 3단 구성(조건 표 | 조합 표 | 합계 패널) 대신 조합 표 아래에 조건 표를 두고 합계 패널을 오른쪽에 고정했다. 조건 표는 14개 열이고 조합 표는 대안 8~9개 열이므로, 두 표를 나란히 두면 1920px에서도 두 표 모두 가로 스크롤이 생기기 때문이다. 둘째, 합계 패널은 1780px 이상에서만 오른쪽에 고정하고, 그보다 좁은 화면에서는 조합 표 위에 가로 띠로 배치한다. 1440px에서 합계 패널을 오른쪽에 두면 조합 표의 대안 열 3개가 화면 밖으로 밀리는 것을 캡처에서 확인했기 때문이다. 셋째, Phase 2에서 검토하기로 한 근거 버튼 이동은 적용하지 않고, 칸 오른쪽 위의 작은 버튼으로 유지했다. 선택하지 않은 칸의 근거도 한 번에 열 수 있어야 하기 때문이다. 넷째, 예산 입력은 조합 화면에 두지 않고 요약 화면에만 둔다.
- REFACTOR: 근거 창의 대화 상자 틀(초점 이동, Escape 키, 닫기 버튼)을 `SideDrawer`로 분리해 근거 창과 운영 준비 조건 창이 함께 사용한다. 또한 조합 표의 열 표시 규칙과 모델 요약은 뷰 모델(`mix-matrix.ts`)로 분리했고, 요구 품질 등급 문구는 `requiredTierText` 하나로 합쳤다. 입력 패널(`ScenarioPanel`)은 조건 표(`ConditionTable`)로 대체하고 삭제했다.
- 캡처 검토에서 찾아 고친 문제: 첫째, 계산 상태 줄이 별도 행을 차지해 합계 패널과 조합 표의 위쪽 선이 맞지 않았으므로, 상태 줄을 조합 표 열 안으로 옮겼다. 둘째, 1440px에서 '미산정' 표시가 근거 버튼에 가려졌다. 따라서 업무 열 너비(168px에서 136px), 칸 간격, 칸 안의 근거 버튼 크기를 줄여 금액 줄의 폭을 넓혔다. 셋째, 조건 표의 선택 상자가 옆 열을 덮었다. 입력을 감싼 요소의 최소 너비가 0이어서 표의 열 너비 계산에 선택 상자 너비가 반영되지 않았기 때문이다. 넷째, GPU 칸의 '배분값' 표시가 금액 줄에서 줄바꿈되어 칸 높이가 늘었으므로, 선택 상태 줄로 옮겼다.
- 코드 검토: 별도 검토에서 1780px 미만 화면의 읽는 순서 문제를 찾았다. 합계 띠는 화면 위쪽에 보이지만 문서 순서는 조합 표 다음이어서, 키보드 초점과 화면 낭독기의 순서가 보이는 순서와 달랐다. 따라서 문서 순서를 계산 상태, 선택 조합 합계, 조합 표, 계산 조건으로 바꾸고, 넓은 화면의 배치만 격자 영역 이름으로 정했다. 또한 계산 상태 문구('아래 결과는 이전 입력 기준이다')가 합계까지 포함하도록 계산 상태 줄을 화면 맨 위로 옮기고, 읽는 순서를 단위 테스트로 검사한다.
- 캡처 결과: 1920×1080에서는 조합 표의 업무 4개 행 전체와 합계 패널이 첫 화면에 보이고, 우위 대안 표시를 끄고 대안 9개를 모두 표시해도 조합 표에 가로 스크롤이 생기지 않는다. 또한 계산 조건까지 화면을 내려도 합계 패널이 화면 위쪽에 남는다. 2560×1440에서는 조건 표까지 첫 화면에 보인다. 반면 1440×900에서는 합계 띠와 조합 표의 업무 2개 행까지 첫 화면에 보이고, 대안 8개 열이 가로 스크롤 없이 표시된다. 수요 가정 수정(합계 $1.74M에서 $2.42M)과 되돌리기, 운영 준비 조건 창도 1920×1080 캡처로 확인했다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(181개 모듈, 위반 0건), 단위·통합 테스트 1,021개 통과(구문 커버리지 98.7%, 분기 커버리지 91.3%), `pnpm build`, E2E 32개 통과(조합 화면 배치 규칙 1개와 수요 가정 수정, 운영 준비 조건, 우위 대안 전환 흐름 3개 추가), `pnpm screens` 가로 넘침 0px와 콘솔 오류 0건.

### Phase 4 결과 (2026-09-26)

- RED 확인: 응답 속도 목표, 처리량 곡선, 조건 충족 정책, 결론 표시 조건, GPU 수 산정, 전환 지점의 사용량 구성, 시나리오 입력 검증과 저장 형식, 측정값 가져오기, 화면 컴포넌트, 화면 배치(E2E) 테스트를 먼저 작성하고, 모듈 없음과 기대값 불일치로 실패하는 것을 확인했다. 또한 구현 중에 조건 표 테스트 1건을 바로잡았다. 예를 들어 범위 오류 테스트는 잘못된 입력으로 개요를 계산해 준비 단계에서 실패했으므로, 마지막으로 계산한 개요와 잘못된 입력을 함께 사용하도록 바꿨다.
- 응답 속도의 정의: 응답 속도는 사용자당 초당 토큰이며, 응답 1건의 출력 토큰 수 ÷ 완료 시간(초)으로 계산한다. 따라서 첫 토큰까지의 시간은 반영하지 않는다. 입력 범위는 출력 토큰 100,000개 이하, 완료 시간 3,600초 이하다. 두 값을 모두 비우면 응답 속도 조건을 확인하지 않고, 한 값만 입력하면 다른 값의 입력 누락 오류를 표시한다.
- 처리량 곡선과 GPU 수: 측정점 사이는 선형 보간하고, 가장 빠른 측정점보다 빠른 목표는 산정하지 않고 '목표 응답 속도가 측정 범위 밖'으로 표시한다. 반면 계획과 다르게, 가장 느린 측정점보다 느린 목표는 가장 느린 측정점의 처리량을 사용한다. 응답 속도가 느려지면 처리량은 같거나 높아지므로, 이 값은 실제 처리량보다 작거나 같은 보수적인 값이기 때문이다. 필요 GPU 수는 Σ(업무별 월 토큰 × 여유율 ÷ 업무에 적용하는 처리량)을 올림한 값이며, 업무별 몫의 반올림 오차로 1개가 많거나 적게 산정되지 않도록 분모를 곱한 정수 비교로 확인한다. 또한 목표가 없는 업무는 기본 처리량을 사용하고, 곡선을 가져오면 기본 처리량은 가장 느린 측정점(최대 부하)의 처리량이다.
- 확인 필요와 결론: 워크북에는 API 응답 속도 자료가 없으므로, 기준정보의 API 대안 6개에 '워크북에 API 응답 속도 자료가 없다' 사유를 기록했다. 따라서 응답 속도 목표가 있는 업무의 API 칸은 선택할 수 있지만 '응답 속도 확인 필요'를 표시하고, 선택 조합에 확인 필요 칸이 있으면 결론을 조건부로 표시한다. 또한 기준안과 비교하는 질문에서는 기준안의 칸도 확인한다. GPU 대안은 곡선이 없으면 확인 필요이고, 곡선의 최대 응답 속도가 목표보다 낮으면 조건 불충족이다. 또한 곡선이 없어 목표를 반영하지 못한 GPU 수 산정은 근거에 '응답 속도: 반영하지 못함(처리량 곡선 없음)'을 기록한다.
- 전환 지점 분석: 사용량 하나를 업무별 목표로 나눠 GPU 수를 산정하도록 사용량 구성 비율을 추가했다. 비율은 공유 비율을 정하는 기간(마지막으로 사용량이 있는 기간)의 업무별 토큰 비율이다. 반면 목표가 있는 업무가 없으면 사용량 전체를 부하 하나로 계산하므로, 목표와 곡선이 없는 기존 시나리오는 계산 실행 ID와 근거가 달라지지 않는다. 예를 들어 워크북 기본 시나리오의 계산 실행 ID는 운영 환경과 같은 run-2a3facdb42068143이다.
- 측정값 가져오기: 계획의 '같은 모델과 하드웨어' 대신 모델, 하드웨어, 출처가 같은 행을 곡선 하나로 묶는다. 출처가 다르면 측정 조건이 달라 한 곡선에 섞을 수 없기 때문이다. 또한 응답 속도가 같거나 더 빠른 측정값의 처리량이 같거나 높으면, 그 측정값으로 같은 목표를 처리할 수 있으므로 느린 측정값을 곡선에서 제외하고 표에 '제외'로 표시한다. 곡선 하나의 측정점은 64개까지 사용하고, 행 단위 적용 버튼은 곡선 단위 적용 버튼으로 바꿨다. 파일 선택 버튼은 투명한 파일 입력을 한국어 버튼 위에 겹쳐 두어, 브라우저 언어와 관계없이 '파일 선택'과 '선택한 파일 없음'으로 표시한다.
- 화면 배치: 전환 지점 화면은 결과 영역의 너비로 배치를 정한다(컨테이너 쿼리). 결과 영역이 1,360px 이상이면 분석 조건, 차트, 순위·비교 결과를 한 행에 두고, 960px 이상이면 분석 조건을 위쪽 가로 띠로 두고 차트와 순위·비교 결과를 한 행에 두며, 그보다 좁으면 한 열로 둔다. 또한 차트 높이 상한을 400px에서 460px로 높였고, 곡선 끝 이름표가 차트 아래쪽을 넘으면 간격을 유지한 채 위로 옮긴다. 조합 화면의 계산 조건 표에는 응답 속도 목표 열 2개를 추가했으며, 1920×1080에서 가로 넘침은 없다.
- 캡처 검토에서 찾아 고친 문제: 첫째, 1440×900과 1536×864에서 순위와 비교 결과가 첫 화면 아래에 있었으므로 중간 폭 배치를 추가했다. 둘째, '전환 3.91B' 글자가 API 비용 선과 겹쳤다. 로그 척도에서 API 비용 선의 기울기는 GPU 비용 선보다 같거나 크므로, 전환 지점의 왼쪽 위와 오른쪽 아래에는 두 선이 지나가지 않는다. 따라서 글자를 왼쪽 위에 두고, 차트 밖으로 나가면 오른쪽 아래, 오른쪽 위, 왼쪽 아래 순서로 둔다. 셋째, 가로 띠에서 되돌리기 버튼이 한 줄을 따로 차지해 운영 고정비 항목과 한 칸으로 묶었다. 넷째, Phase 1에서 넘긴 제목과 처리량 안내 사이의 빈 줄(약 50px)을 없앴다. 상태 문구가 있을 때만 줄을 표시하면 슬라이더를 움직일 때마다 화면 전체가 위아래로 움직이므로, 분석 상태는 차트 제목 줄에, 분석 계산 실행 ID는 비교 결과 아래에 둔다. 다섯째, 곡선을 적용한 뒤 'GPU당 월 처리량' 입력값의 적용 범위를 알 수 없어, 목표가 없는 업무에 적용하고 값을 바꾸면 곡선 대신 모든 업무에 추정값으로 적용한다는 안내를 추가했다.
- 캡처 결과: 1920×1080과 2560×1440에서는 분석 조건, 차트, 순위, 비교 결과, 측정값 가져오기의 파일 선택 줄이 첫 화면에 보인다. 1440×900에서는 분석 조건, 차트 전체, 순위, 비교 결과 문장이 첫 화면에 보인다. 반면 1536×864에서는 차트 아래쪽 약 100px(가장 낮은 금액 눈금과 가로축)이 첫 화면 아래에 있다. 응답 속도 목표 입력, 곡선 가져오기와 적용, 적용 후 조합 화면의 확인 필요 표시는 1920×1080 흐름 캡처로 확인했고, 콘솔 오류는 없었다.
- REFACTOR: GPU 수 산정의 곡선 경로는 처리량을 정하지 못한 부하를 먼저 걸러낸 뒤 처리량별로 묶도록 타입을 나눠, 실행되지 않는 분기를 제거했다. 두 경로는 GPU 수 계산(몫의 합, 올림, 정수 비교)을 함께 사용하고 근거 형식만 다르다. 기본 경로는 1차 근거 형식을 유지하고, 곡선 경로는 업무별 월 토큰, 목표 응답 속도, 적용 처리량을 기록하는 산식 capacity.gpu_count_by_response_speed를 사용한다. 또한 대안 조건 창의 행 컴포넌트는 운영 준비 조건과 최대 응답 속도가 함께 사용하도록 합쳤고, 시나리오 편집 함수의 업무 항목 교체와 속성 삭제는 공통 함수로 분리했다.
- 남은 한계: 워크북에 API 응답 속도 자료가 없으므로, 응답 속도 목표를 입력하면 API 칸은 모두 확인 필요로 표시되고 결론은 조건부가 된다. API 응답 속도와 GPU 곡선은 2C에서 InferenceX 공개 API로 연동한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(183개 모듈, 위반 0건), 단위·통합 테스트 1,145개 통과(구문 커버리지 98.8%, 분기 커버리지 91.5%), `pnpm build`, E2E 35개 통과(전환 지점 배치 규칙 2개와 응답 속도 목표 입력 흐름 1개 추가, 곡선 가져오기 흐름 갱신), `pnpm screens` 가로 넘침 0px와 콘솔 오류 0건.

### Phase 4 검토 반영 (2026-09-26, 커밋 96501cf)

- 커밋 뒤에 실행한 코드 검토에서 결함 5건을 확인했다. 먼저 처리량 임계값 탐색이 처리량 곡선을 제거해, 곡선과 응답 속도 목표가 함께 있으면 현재 비용과 모순되는 임계값(예를 들어 현재 2B에서 자체 운영이 더 비싼데 임계값 1.4B)을 반환했다. 따라서 탐색 처리량 ÷ 기본 처리량 배수를 곡선의 모든 측정점에 적용하고, 임계값 문장에 이 가정을 표시한다.
- 다음으로 우위 판정이 확인 필요 상태를 반영하지 않아, 응답 속도를 확인하지 못한 API 칸이 목표 충족을 확인한 GPU 칸을 기본 화면에서 숨겼다. 따라서 확인 필요 조건이 있는 대안은 모든 조건을 확인한 대안보다 우위로 판정하지 않는다.
- 또한 조건 표의 이전 응답 속도 설명, 처리량 값이 곡선을 대체한 경우의 잘못된 경고, aria-busy 영역 안의 상태 알림을 고쳤다. 품질 기준 결과는 단위·통합 테스트 1,158개와 E2E 35개 통과이고, 기본 시나리오의 계산 실행 ID는 run-2a3facdb42068143으로 같다.

### Phase 5-1 결과 (2026-09-26, 로컬 커밋 e773a2e)

- 기준정보 릴리스에 업무 묶음 2개를 기록했다. '전사 도입 계획'은 기존 업무 4개를 직원 수와 참여율로 3년 동안 산정하고, '업무 단위 견적'은 Cost Analysis 시트의 세부 업무 8개를 업무별 사용자 수로 1년(직원 20,000명) 동안 산정한다. 업무 단위 견적의 기준안(Closed API) 연간 비용은 워크북 Cost Analysis 시트의 Claude 모델 비용 8건과 같다. 또한 시나리오 형식을 버전 3으로 올렸고, 버전 1과 2의 공유 링크와 저장값은 전사 도입 계획으로 변환해 읽는다. 따라서 계산 실행 ID는 한 번 달라진다.
- 커밋 뒤에 실행한 코드 검토에서 결함 2건을 확인했다. 먼저 업무 단위 견적의 업무 7개는 사용자 수가 직원 수(20,000명)와 같으므로, 사용자 수 민감도의 높음 값(1.5배)을 적용해도 직원 수 상한 때문에 사용자 수가 늘지 않는다. 다음으로 요약 화면의 '사용자 1인당 월 비용'은 실제로 직원 수로 나누므로, 업무별 사용자 수를 바꿔도 분모가 달라지지 않는다. 두 결함은 5-2 커밋 뒤에 별도 커밋으로 수정한다.
- 검토 반영: 먼저 사용자 수 배수는 직원 수 상한을 유지한다. 사용자 수가 직원 수를 넘을 수 없기 때문이다. 대신 범위 설명에 업무 7개는 늘지 않고 높음 값은 에이전트 코딩의 증가만 반영한다는 점을 적었고, 높음 배수를 적용해도 적용 묶음의 모든 업무가 상한(직원 수, 참여율 1)에 걸리는 범위는 기준정보 검사에서 INEFFECTIVE_RANGE로 거부한다. 다음으로 1인당 월 비용은 업무별 사용자 수의 합계를 분모로 쓸 수 없다. 같은 직원이 여러 업무를 사용하면 사용자를 중복해서 세기 때문이다. 따라서 계산 기준(기간 직원 수)은 유지하고, 화면 명칭을 '직원 1인당 월 비용'으로, 근거의 분모 이름을 '직원·월'로 바꿨다.

### Phase 5-2 결과 (2026-09-26)

- RED 확인: 좌석 비용, 좌석형 대안과 사용 방식 검증, 조건 충족 정책, 결론 표시 조건, 조합 계산, 기준정보 저장소, 조합 표, 대안 조건 창, 결론 문장, 화면 문구 테스트를 먼저 작성하고 모듈 없음과 기대값 불일치로 실패하는 것을 확인했다. 또한 화면 문구 테스트에 결론 사유 코드와 조건 위반 코드의 문구 누락 검사를 추가했다.
- 좌석 비용 산식(seat.subscription_cost)은 좌석 수 × 좌석당 월 단가 × 개월 수다. 좌석 수는 업무별 사용자 수 합계와 기간 직원 수 중 작은 값을 올림한 값이고, 사용자가 있으면 최소 좌석 수 이상이며, 사용자가 없으면 0이다. 좌석 비용은 대안 단위로 한 번 계산하고, 업무별 금액은 사용자 수 비중으로 배분한다(shared.user_share_allocation). 결제 방식은 단가 조건이 1년 이상 약정이면 연 결제, 그 밖에는 월 결제이며, 약정 기간은 연 결제 12개월, 월 결제 0개월이다.
- 사용 방식: 워크북에는 사용 방식 구분이 없으므로 업무 설명으로 분류하고, 분류 사유를 기준정보에 기록했다. 자동 실행 업무는 전사 도입 계획의 에이전트 자동화와 업무 단위 견적의 사내 헬프데스크, 에이전트 코딩이다. 자동 실행 업무의 좌석형 칸은 '자동 실행 업무에 적용 불가'로 차단하고, 조합 표의 업무 조건에 '자동 실행' 표시를 붙인다. 또한 선택 조합이나 기준안에 좌석형 대안이 있으면 결론을 조건부로 표시하고, 사유에 사용량 한도를 넘는 사용량은 산정하지 않는다는 점을 적는다.
- 기준정보: Claude Team Standard(월 $25, 연 $20, 최소 5석), Claude Team Premium(월 $125, 연 $100, 최소 5석), ChatGPT Business(월 $25, 연 $20, 최소 2석), Grok Business(월 $30)를 AI Models Competitive Research 시트 N7, N9, N12의 원문 표기와 함께 기록했다. ChatGPT Business의 월 결제 단가는 원문 범위 '$20–$25'의 상한이다. 따라서 기본 단가 조건(1년 예약)에서는 연 결제 단가를 적용하고, 연 결제 단가가 없는 Grok Business는 미산정으로 표시한다. 좌석형 대안은 전환 지점 분석에 포함하지 않는다. 전환 지점 분석은 API 대안과 GPU 임대 대안만 비교하기 때문이다.
- 계획과 다르게 구현한 사항: 첫째, 공유 비용 배분 함수에 배분 기준(토큰 비중, 사용자 수 비중)을 추가하고, 배분 기준 값의 이름을 tokens에서 weight로 바꿨다. 둘째, 좌석형 대안의 약정 기간은 기준정보에 지정할 수 없고 결제 방식으로 정한다. GPU 임대 대안의 약정 기간을 단가 조건으로 정하는 규칙과 같다. 셋째, 다른 세션의 브라우저 도구가 저장소 폴더에 남긴 `.playwright-mcp/`를 `.gitignore`와 `.prettierignore`에 추가했다.
- 캡처 검토에서 찾아 고친 문제: 첫째, 대안 조건 창의 결제 방식별 단가가 '월 결제 $25연 결제 $20(적용)'처럼 한 줄로 붙어 표시되어 목록으로 바꿨다. 둘째, 조합 표 열 머리글의 대안 유형 문구가 '연 / 결제'처럼 단어 중간에서 줄을 바꿨으므로, 대안 유형과 결제 방식(또는 단가 조건)을 각각 줄바꿈하지 않는 단위로 나눴다. 셋째, 미산정 사유의 필드 이름 'pricePerSeat'가 영문 그대로 표시되어 '좌석당 월 단가'로 바꿨다.
- 캡처 결과(1920×1080, 1440×900): 기본 조합 화면에서 Claude Team Standard, Claude Team Premium, ChatGPT Business는 우위를 잃어 숨겨지고(숨긴 대안 4개), Grok Business 열은 미산정으로 표시된다. 우위 대안 표시를 끄면 대안 13개 열이 조합 표 안에서 가로로 스크롤되며, 문서 전체의 가로 넘침은 없다. 업무 단위 견적에서 뉴스레터, 이메일, 소셜 미디어 업무를 ChatGPT Business로 선택하면 요약 화면의 결론이 조건부가 되고 사용량 한도 사유가 표시된다. 콘솔 오류는 없었다.
- 남은 확인 사항: 기준정보 릴리스 ID는 그대로 두고 내용을 바꾸고 있으므로, 같은 계산 실행 ID가 시점에 따라 다른 결과를 가리킬 수 있다. 5-3에서 계산 실행 ID의 구성 요소를 바꿀 때 엔진 버전을 올리는 방안을 함께 판단한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(위반 0건), 단위·통합 테스트 1,291개 통과(구문 커버리지 98.9%, 분기 커버리지 91.8%), `pnpm build`, E2E 37개 통과(좌석형 흐름 1개 추가, 숨긴 대안 수 갱신).

### Phase 5-3 결과 (2026-09-26)

- RED 확인: 환율 값 객체, 환산 근거, 표시 통화 매퍼, 시나리오 입력 검사, 계산 기록, 유스케이스 결과, 기준정보 저장소, 공유 링크, 금액 형식, 문맥 막대, 근거 창, 전환 지점 입력 칸 테스트를 먼저 작성하고 모듈 없음과 기대값 불일치로 실패하는 것을 확인했다. 또한 원화 결과가 USD 결과의 모든 금액을 같은 환율로 환산한 값과 같은지 확인하는 비교 테스트를 요약, 조합, 전환 지점 유스케이스에 추가했다.
- 기준정보에 유럽중앙은행 기준 환율(1달러당 1,355.05원, 2026-09-25, api.frankfurter.dev)을 원본 주소와 함께 기록했다. 시나리오의 표시 통화(displayCurrency)와 사용자 입력 환율(exchangeRate)은 버전 3 형식의 선택 항목으로 추가했다. 버전 3은 아직 main에 반영하지 않았으므로 형식 버전은 올리지 않았다.
- 금액은 USD로 계산을 마치고, 결과 DTO를 만들 때 표시 통화 매퍼(MoneyDisplay)로 한 번만 환산한다. 환산한 금액에는 환산 전 금액(original)을 함께 기록한다. 반면 근거의 입력값은 USD로 유지하고, 환산 근거(적용 환율, 원본 주소, 기준일, 사용자 입력 여부)는 계산 기록(conversion)에 한 번 기록한다. 근거 창은 마지막 단계에 적용 환율과 항목별 환산 전 금액을 표시한다.
- 계산 실행 ID에는 표시 통화, 적용 환율, 사용자 입력 여부를 반영한다. 표시 통화를 지정하지 않은 시나리오와 USD로 표시하는 시나리오는 결과가 같으므로 같은 실행 ID를 사용한다. 또한 5-1과 5-2에서 계산 규칙(업무별 사용자 수 수요, 좌석형 비용)을 추가하고 5-3에서 표시 통화 환산을 추가했으므로, 엔진 버전을 1.1.0으로 올렸다. 따라서 같은 입력이라도 4단계까지의 계산 실행 ID와 겹치지 않는다. 이 결정으로 5-2 결과의 남은 확인 사항(기준정보 내용 변경과 실행 ID)을 처리했다.
- 계획과 다르게 구현한 사항: 첫째, 예산과 운영 고정비도 결과 영역에서는 표시 통화로 환산한다. 예산은 기간별 비용 차트에서 비용과 같은 축에 표시하고, 운영 고정비는 전환 지점 문장에서 API 월 비용과 비교하므로, 입력 통화를 유지하면 한 차트나 문장 안에서 통화가 섞이기 때문이다. 반면 입력 칸(예산 입력, 운영 고정비)과 기준정보 단가(대안 조건 창의 좌석 단가)는 USD로 유지하고, 입력 칸은 환산 전 금액을 사용한다. 둘째, 비용 값의 상태를 유지하는 환산 규칙은 결과 DTO를 만드는 표시 통화 매퍼에 두었다. 환산 전 금액을 함께 기록하려면 금액마다 환산해야 하기 때문이다. 따라서 이 규칙의 테스트는 도메인 서비스가 아니라 매퍼 테스트(test/unit/application/mappers/money-display.test.ts)에 있고, 도메인에는 환율 값 객체(ExchangeRate)와 환산 근거(currencyConversionOf)를 두었다. 셋째, CSV 내보내기도 화면과 같은 표시 통화로 금액과 통화 열을 기록한다. 파일의 계산 실행 ID가 화면과 같기 때문이다. 넷째, 견적 방식을 바꿔도 표시 통화와 환율은 유지한다.
- REFACTOR(Task 5.11): 결과 금액의 DTO 변환은 모두 표시 통화 매퍼를 거치도록 통일했으며, 유스케이스와 매퍼에서 금액 변환 함수를 직접 호출하는 곳은 없다. 또한 시나리오 개요의 대안 종류별 분기는 기준정보 대안과 계산용 대안을 같은 종류의 짝으로 묶어 한 번만 나누도록 정리했다. 반면 화면의 좌석형 판단(option.kind === 'seat')은 5-2 검토 결함 2를 고칠 때 도메인의 확인 필요 조건으로 옮긴다.
- 캡처 검토에서 찾아 고친 문제: 첫째, 1만 원 미만의 원화 금액이 '₩1.56천'으로 표시되어, 1만 원 미만은 '₩1,564'처럼 원 단위로 표기하도록 바꿨다. 둘째, 표시 통화 선택지 'USD(기준정보 통화)' 때문에 선택 칸이 넓어져 문맥 막대가 1440px에서 3줄(114px)이 되었다. 따라서 선택지를 통화 코드로 줄이고, 막대 항목 영역에 기본 폭(480px)을 두어 버튼이 오른쪽에 남게 했다. 그 결과 막대 높이는 1920px에서 56px(USD, KRW 모두 한 줄), 1440px에서 71~73px(5-2 시점 82px), 390px에서 163~189px이다. 셋째, 근거 창의 '적용 환율' 항목 이름이 긴 원본 주소 때문에 두 줄로 나뉘어, 항목 열에 최소 폭을 지정했다. 넷째, 조합 화면과 전환 지점 화면은 시나리오를 화면 안에 복사하고 견적 방식이 바뀔 때만 다시 시작하므로, 문맥 막대에서 표시 통화를 바꿔도 금액이 바뀌지 않았다. 이 문제를 E2E 테스트로 재현한 뒤, 표시 통화와 환율은 저장소 값을 사용하고 다른 입력은 화면 값을 유지하도록 고쳤다. 따라서 전환 지점 화면의 분석 조작 값도 유지된다. 다섯째, 환율 입력 칸의 이름을 jsdom은 '환율(KRW/USD)', Chromium은 '환율 (KRW/USD)'로 다르게 계산하여, aria-label로 이름을 지정했다.
- 캡처 결과(1920×1080, 1440×900): 요약 화면의 결론은 '₩23.6억'과 '기준안보다 ₩165억(87.4%) 낮다'이고, 사용자 입력 환율 1,400원을 적용하면 '₩24.4억'이다. 또한 조합 화면의 칸 금액, 합계, 근거 창의 환산 단계와 전환 지점 화면의 차트 축, 순위, 비교 결과 문장이 원화로 표시된다. 운영 고정비 입력 칸은 USD 값(22,500)을 유지한다. 가로 넘침과 콘솔 오류는 없었다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 191개, 위반 0건), 단위·통합 테스트 1,364개 통과(구문 커버리지 98.8%, 분기 커버리지 91.8%), `pnpm build`, E2E 40개 통과(원화 표시 3개 추가).

### Phase 5-2 검토 결함 수정 (2026-09-26)

- 5-2 커밋(02f4de2)의 코드 검토에서 확신도 80 이상인 결함 3건을 확인했다. 결함마다 실패하는 테스트를 먼저 작성하고 기대값 불일치로 실패하는 것을 확인한 뒤 수정했다. 또한 확인용 실행으로 검토 보고서의 실패 사례(좌석형 칸이 다른 칸 3개를 숨기는 현상)를 재현했다.
- 결함 2(우위 판정): 좌석 비용은 요금제 사용량 한도를 넘는 사용량을 포함하지 않지만, 우위 판정에는 응답 속도 확인 필요 조건만 전달되었다. 따라서 좌석형 칸이 전체 비용을 산정한 칸보다 우위로 판정되었다. 예를 들어 업무 단위 견적에서 뉴스레터 초안만 Claude Team Standard로 선택하면 좌석 수가 직원 수 상한에 도달해 다른 업무의 좌석형 추가 비용이 0이 되고, 이메일 초안의 Open API 칸이 '우위 아님'으로 숨겨졌다. 이 문제를 고치기 위해 사용량 한도를 도메인의 확인 필요 조건(SEAT_USAGE_LIMIT)으로 정의하고, 조건 충족 정책이 좌석형 대안에 이 조건을 반환하게 했다. 그 결과 칸의 확인 필요 조건, 우위 판정, 조합 표 경고가 같은 근거를 사용하고, 조합 표의 대안 종류 판단(option.kind === 'seat')을 제거했다. 또한 결론의 응답 속도 확인 필요 사유는 응답 속도 코드만 센다. 반면 대안 조건 창의 비용 포함 범위 설명은 업무와 관계없는 대안의 속성이므로 대안 종류로 표시한다.
- 결함 1(사용자 수 상한): 좌석 수는 사용자 수 합계를 기간 직원 수로 제한하지만, 토큰 수요는 입력한 사용자 수를 그대로 사용한다. 따라서 직원 수를 업무 사용자 수보다 작게 입력하면 대안마다 비교 인원이 달라졌다. 이 문제를 고치기 위해 업무별 사용자 수가 기간 직원 수를 넘으면 시나리오 입력 검사와 기준정보 검사에서 EXCEEDS_EMPLOYEES로 거부하고, 조건 표는 사용자 수 입력에 '직원 수 이하로 입력한다'를 표시한다. 또한 같은 불일치가 민감도 분석에서 생기지 않도록, 직원 수 배수를 업무별 사용자 수 기준 업무 묶음에 적용하는 범위는 기준정보 검사에서 USER_BASIS_MISMATCH로 거부한다. 계산 단계에서 사용자 수를 직원 수로 제한하는 방법은 입력한 값과 계산에 사용한 값이 표시 없이 달라지므로 선택하지 않았다.
- 결함 3(단가 조건 명칭): 좌석형 결제 방식을 정하는 입력이 'GPU 단가 조건'으로 표시되었다. 따라서 입력 이름을 '단가 조건'으로 바꾸고, 설명에 좌석형 구독은 1년 예약과 3년 약정이면 연 결제 단가를, 온디맨드와 1개월 예약이면 월 결제 단가를 적용한다는 규칙을 추가했다. 또한 좌석형 대안의 구독 조건(SeatSubscriptionDto)에 결제 방식을 정한 단가 조건을 추가하고, 대안 조건 창의 약정 기간 설명을 '단가 조건(1년 예약)에 따른 연 결제 약정 기간이다'로 바꿨다. 비교 조건 점검의 'GPU 단가 조건' 문구는 GPU 임대 대안만 점검하므로 유지했다.
- 확인 항목 반영: 최소 좌석 수가 없는 대안은 '기준정보에 없음(적용하지 않음)'으로 표시하고, 좌석형 대안의 최대 응답 속도는 '좌석형 구독은 기준정보에 응답 속도 항목이 없다'는 사유와 함께 미확인으로 표시한다. 나머지 확인 항목(최소 좌석 수와 단가의 원본 위치 공유, 사용 방식 규칙의 중복 구현, 조건을 위반한 공유 링크의 오류 화면, 화면에서 사용하지 않는 좌석 수 항목)은 기존 구조와 같은 동작이므로 변경하지 않았다.
- 캡처 검토에서 찾아 고친 문제: 첫째, 대안 열이 많은 업무 단위 견적은 1920px에서도 조합 표가 가로로 스크롤되고, 스크롤하면 업무 열이 화면 밖으로 밀렸다. 따라서 업무 열을 왼쪽에 고정하고, 1920px와 1440px에서 스크롤 후에도 업무 열이 보이는지 확인하는 E2E 테스트를 추가했다. 둘째, 단가 조건 설명이 220px 폭에서 6줄로 줄바꿈되어, 설명 폭을 400px로 넓히고 선택 칸은 220px로 유지했다. 그 결과 설명은 1920px와 1440px에서 3줄이다. 셋째, 우위 판정 설명에 확인 필요 조건의 예(응답 속도 자료 없음, 좌석형 사용량 한도)를 추가했다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 191개, 위반 0건), 단위·통합 테스트 1,378개 통과(구문 커버리지 98.8%, 분기 커버리지 91.8%), `pnpm build`, E2E 44개 통과(좌석형 우위 판정, 사용자 수 상한, 업무 열 고정 1920px와 1440px 추가).

### Phase 5-3 검토 결함 수정 (2026-09-26)

- 5-3 커밋(3c965e6)의 코드 검토에서 확신도 80 이상인 결함 2건을 확인했다. 두 결함은 모두 문맥 막대의 환율 입력 칸에 있으며, 결과 금액의 환산 경로, 계산 실행 ID, 입력 검사, 공유 링크와 기준정보 스키마, 계층 규칙에서는 결함이 없었다. 검토는 실제 기준정보의 두 견적 방식에서 원화 결과에 USD 금액이 남지 않고, 모든 금액이 같은 환율로 한 번만 환산된 것을 확인했다.
- 결함 2(키보드 초점): 환율 입력 칸의 key가 시나리오의 환율 값이었다. 따라서 Enter로 환율을 적용해 시나리오가 바뀌면 입력 칸이 다시 만들어져 키보드 초점이 문서 본문으로 이동했다. 이 문제를 고치기 위해 key를 제거하고, 적용하지 않은 입력에 입력을 시작할 때의 시나리오 환율(base)을 함께 저장했다. 따라서 적용한 뒤에도 초점을 유지하고, 시나리오의 환율이 다른 경로로 바뀌면 적용하지 않은 입력을 버린다. 또한 시나리오를 바꾸는 부모로 그리는 테스트와 E2E 확인(적용 뒤 초점 유지)을 추가했다.
- 결함 1(입력 형식): 자리 표시는 '1,355.05'처럼 쉼표를 넣어 기준정보 환율을 보여주지만, 입력 검사는 쉼표를 허용하지 않았다. 따라서 예산 입력 창과 같이 자릿수 구분 쉼표와 공백을 지운 뒤 검사하고, 지운 값을 시나리오에 기록한다. 두 입력 칸이 같은 함수(compactDecimalText)를 사용한다.
- 확인 항목 반영: 첫째, 환율 입력 오류 문구가 1920px에서 문맥 막대 높이를 56px에서 68px로 바꿔 아래 화면이 내려갔다. 따라서 오류 문구를 입력 칸 아래에 겹쳐 표시하고, 오류를 표시해도 막대 높이가 같은지 확인하는 E2E 테스트를 추가했다. 둘째, 조합 화면과 전환 지점 화면이 문맥 막대의 변경을 받아 같은 내용의 시나리오를 새 객체로 다시 기록해, 주소 기록과 계산이 2회씩 발생했다. 따라서 시나리오 저장소는 내용이 같은 시나리오를 받으면 기록하지 않는다. 셋째, 기준정보 환율의 기준일은 형식만 검사해 '2026-13-45'도 통과했으므로, 달력에 있는 날짜인지 함께 검사한다. 넷째, 기준정보 환율 설명에 유럽중앙은행의 유로 기준 환율로 계산한 교차 환율이라는 점을 적었다. 다섯째, 사용하지 않는 문구(contextBar.currency)를 제거했다.
- 변경하지 않은 확인 항목: 사용자 입력 환율의 상한은 두지 않았다. 환율 값의 허용 범위를 정할 근거가 없고, 입력한 환율은 근거 창과 문맥 막대에 '사용자 입력'으로 표시되기 때문이다. 또한 계산 실행 ID에 기준정보 환율의 기준일과 원본 주소를 포함하는 규칙은 환율을 자동 갱신하는 2C 단계에서 릴리스 내용 해시와 함께 정한다. 원화 0.005원 미만 금액과 99.999원의 표기 문제는 현재 기준정보에서 나타나지 않으므로 기록만 한다.
- 기본 시나리오의 계산 실행 ID는 엔진 버전 1.1.0 기준으로 전사 도입 계획 'run-963ec1fc0fe0b51f', 업무 단위 견적 'run-6e7d3adef896d0c2'다. 4단계 절의 'run-2a3facdb42068143'은 엔진 버전 1.0.0의 값이다.
- 캡처 결과: 환율 입력 오류를 표시해도 문맥 막대 높이는 1920px 56px, 1440px 73px, 390px 189px로 바뀌지 않았다. '1,400'을 입력하고 Enter를 누르면 1400을 적용하고 입력 칸이 초점을 유지한다. 가로 넘침과 콘솔 오류는 없었다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 191개, 위반 0건), 단위·통합 테스트 1,387개 통과(구문 커버리지 98.8%, 분기 커버리지 91.9%), `pnpm build`, E2E 45개 통과(문맥 막대 높이 1개 추가, 환율 입력 흐름 갱신).

### Phase 5 결함 수정 커밋의 검토 결과 수정 (2026-09-26)

- 결함 수정 커밋 2개(73e4c3d, 283ddd3)의 코드 검토에서 확신도 80 이상인 결함 3건을 확인했다. 사용자 수 상한 검사는 입력 검사, 기준정보 검사, 공유 링크 복원 뒤의 계산, 민감도 분석에 빠짐없이 적용되었고, 시나리오 저장소의 내용 비교에서도 결함이 없었다. 반면 5-2 결함 2(우위 판정)는 응답 속도 목표가 없는 업무에서만 해결되었고, 283ddd3에서 추가한 배치 규칙 2개가 새 결함 2건을 만들었다.
- 결함 1(우위 판정): 우위 판정이 확인 필요 조건을 참거짓 값 하나로 받았다. 따라서 응답 속도 목표가 있는 업무에서는 좌석형 칸(응답 속도, 사용량 한도)과 API 칸(응답 속도)이 모두 '확인 필요'로 같게 취급되어, 비용 하한값인 좌석형 칸이 비용을 모두 산정한 API 칸을 다시 숨겼다. 이 문제를 고치기 위해 확인 필요 조건의 코드 목록을 넘기고, 상대의 확인 필요 조건이 자신의 확인 필요 조건에 모두 포함될 때만 상대가 우위일 수 있다는 포함 관계 규칙으로 바꿨다. 이 규칙은 조건이 1종류일 때 이전 규칙과 같고, API·GPU 칸이 좌석형 칸보다 우위가 되는 판정과 좌석형끼리의 판정을 유지한다. 또한 조합 화면의 안내 문구를 바뀐 규칙에 맞게 고쳤다.
- 결함 2(초점 가림): 조합 표를 가로로 스크롤한 상태에서 Shift+Tab으로 초점을 옮기면, 초점을 받은 칸이 고정한 업무 열 아래에 들어가 보이지 않았다. 브라우저는 스크롤 영역 안에 일부라도 보이는 요소에 초점을 줄 때 스크롤하지 않고, 스크롤 여백(scroll-padding)도 이 판단에 사용하지 않았다. 따라서 스크롤 영역에 업무 열 폭만큼의 스크롤 여백을 두고, 키보드 초점을 받은 요소가 업무 열에 가려지거나 오른쪽 끝을 벗어나면 표를 스크롤해 드러낸다. 마우스로 누른 칸은 이미 보이는 칸이므로 표를 스크롤하지 않는다.
- 결함 3(환율 오류 상자): 환율 입력 오류 상자가 좁은 폭에서 계산 실행 ID를, 1440px에서 화면 설명 버튼을 가렸고, 초점을 옮긴 뒤에도 남았다. 따라서 문맥 막대가 고정되지 않는 1023px 이하에서는 오류를 입력 칸 다음 줄에 표시하고, 1024px 이상에서는 입력 칸에 초점이 있을 때만 겹쳐 표시한다. 초점을 옮기면 입력 칸의 오류 테두리와 입력값만 남으며, 오류 설명은 입력 칸의 설명으로 계속 연결된다.
- 확인 항목 반영: 첫째, 입력 오류가 있는 시나리오를 새로 고치면 이전 결과가 없어 조합 화면이 계산 조건 표 없이 오류만 표시했고, 화면에서 고칠 방법이 없었다. 따라서 요약, 조합, 전환 지점 화면의 처음 계산이 실패하면 입력 오류 항목을 나열하고 '기본 시나리오로 시작' 버튼을 표시한다. 둘째, 시나리오의 환율이 다른 값으로 바뀌었다가 이전 값으로 돌아오면 버린 환율 입력이 다시 표시될 수 있었으므로, 환율이 바뀌면 저장한 입력을 지운다. 셋째, 시나리오 저장소의 내용 비교 규칙(값이 undefined인 속성, 중첩 객체의 속성 순서, 설정하지 않음(null)과 속성 없음의 구분, 배열 순서)을 테스트로 기록했다. 넷째, 단가 조건과 시나리오 저장소의 주석을 바뀐 동작에 맞게 고쳤다.
- 변경하지 않은 확인 항목: CSV 내보내기는 좌석형 금액의 사용량 한도 조건을 사유 열에 기록하지 않는다. 이 동작은 결과 내보내기를 다시 구성하는 7단계에서 JSON 내보내기와 함께 정한다. 또한 390px에서 업무 열이 표 영역의 46%를 차지하는 문제, 업무 열 오른쪽 5px 그림자 영역을 누르면 가려진 칸이 선택되는 문제, 자리가 틀린 쉼표를 받는 환율 입력은 영향이 작으므로 기록만 한다.
- 캡처 결과: 응답 속도 목표를 입력한 이메일 초안(외부 발송) 행에서 Open API 칸이 좌석형 칸에 숨겨지지 않고, '더 나은 대안: Claude Team Standard'는 0곳이다. 환율 오류는 390px에서 입력 칸 다음 줄에 표시되어 계산 실행 ID를 가리지 않고, 1440px에서 초점을 옮기면 오류 상자가 사라진다. 입력 오류가 있는 시나리오를 새로 고치면 오류 항목 7개와 '기본 시나리오로 시작' 버튼을 표시한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 191개, 위반 0건), 단위·통합 테스트 1,398개 통과(구문 커버리지 98.7%, 분기 커버리지 91.9%), `pnpm build`, E2E 53개 통과(초점 가림 3개, 환율 오류 배치 4개, 오류 시나리오 복구 1개 추가).

### Phase 5 결함 수정 커밋의 2차 검토 결과 수정 (2026-09-26)

- 결함 1(확신도 85): 1024px 이상에서 Enter 없이 잘못된 환율을 입력하고 칸을 벗어나면, 오류 문구가 한 번도 보이지 않고 보조 기술 알림도 발생하지 않았다. 원인은 초점이 없을 때 오류 상자를 `display: none`으로 숨긴 CSS였다. 따라서 초점이 없으면 오류 상자를 화면에서만 숨기고 접근성 트리에는 남겨 알림과 설명을 전달한다. 또한 입력 칸 옆의 기준일 표시를 '적용하지 않음'으로 바꿔, 막대 높이를 바꾸지 않고 거부 상태를 화면에 표시한다.
- 확인 항목 반영: 첫째, 막대 고정 해제(`max-width: 1023px`)와 오류 겹침 표시(`min-width: 1024px`) 사이의 1px 틈을 범위 구문(`width < 1024px`, `width >= 1024px`)으로 없앴다. 둘째, 390px에서 오류가 나타날 때 입력 칸이 다음 줄로 옮겨지지 않도록 오류 문구에 `contain: inline-size`를 적용했다. 셋째, 입력 오류가 아닌 처음 계산 실패에는 입력 오류를 전제하지 않는 안내 문구를 표시하고, 같은 오류 항목이 여러 번 있어도 목록의 key가 겹치지 않게 했다. 넷째, 조합 표에서 머리글 버튼으로 거슬러 이동하는 경우와 행을 따라 앞으로 이동하는 경우의 E2E를 추가했다.
- 변경하지 않은 확인 항목: 우위 판정의 확인 필요 조건 코드 자료형(`string`), 칸 간격 상수와 CSS 값의 중복, 1024px 이상에서 초점이 있는 동안 오류 상자가 다른 정보를 가리는 점, 처음 계산 실패 알림의 내부 경로 표시는 영향이 작으므로 기록만 한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 191개, 위반 0건), 단위·통합 테스트 1,401개 통과(구문 커버리지 98.7%, 분기 커버리지 91.9%), `pnpm build`, E2E 57개 통과(칸을 벗어난 환율 거부 2개, 머리글 버튼과 앞으로 이동 2개 추가). 새 E2E 중 환율 거부 4개는 수정 전 빌드에서 실패했다. 캡처(`captures/p5fix3`)에서 1920px과 1440px은 칸을 벗어난 뒤 '적용하지 않음'을 표시하고 알림 요소가 접근성 트리에 남으며, 390px은 오류가 나타나도 입력 칸의 위치가 같다.

### Phase 5 결함 수정 커밋의 3차 검토 결과 수정 (2026-09-26)

- 결함 1(확신도 85): 입력 칸 옆 표시의 세 문구('2026-09-25 기준' 90.9px, '사용자 입력' 64.2px, '적용하지 않음' 76.2px)의 폭이 서로 달라, 1024px 이상의 109개 폭에서 거부하거나 거부를 해제할 때 고정된 문맥 막대의 줄 수와 높이가 바뀌었다. 예를 들어 1640px에서 Enter를 누르면 초점이 있는 입력 칸이 둘째 줄 왼쪽에서 첫째 줄 오른쪽 끝으로 이동했다. 따라서 세 문구를 한 격자 칸에 겹쳐 두고 현재 문구가 아닌 문구는 `visibility: hidden`으로 숨겨, 표시 폭을 상태와 관계없이 가장 긴 문구의 폭으로 고정했다.
- 함께 고친 항목: 1024px 미만에서 오류 문구가 환율 묶음의 flex 항목으로 추가되면 열 간격(6px)이 하나 더 계산되어, 환율 묶음의 폭이 6px 늘어난다. 표시 폭만 고정하고 간격을 바꾸지 않은 중간 상태에서는 이 때문에 360~365px에서 입력 칸이 다음 줄로 옮겨졌다(수정 전 빌드 853c48e에서는 360~365px의 이동이 없었다). 따라서 환율 묶음의 항목 사이 간격을 열 간격 대신 항목의 왼쪽 여백으로 두었다. 이 문장은 4차 검토의 측정에 맞게 고쳤다.
- 변경하지 않은 확인 항목: 사용자 입력 환율을 적용한 상태에서 거부하면 적용 중인 환율 값을 화면에서 바로 알 수 없는 점, 1024px 이상에서 칸을 벗어난 뒤에는 거부 사유를 입력 칸으로 돌아가야 볼 수 있는 점, webpack 빌드에서 범위 구문이 `max-width: 1023px`로 바뀌어 소수 폭에 1px 틈이 남는 점(배포 빌드는 Turbopack이므로 틈이 없다), 공통 틀과 이동 막대의 중단점 표기가 `max-width: 1023px`인 점, 입력 오류 안내 문구를 직접 확인하는 테스트가 없는 점은 영향이 작으므로 기록만 한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 191개, 위반 0건), 단위·통합 테스트 1,402개 통과(구문 커버리지 98.7%, 분기 커버리지 91.9%), `pnpm build`, E2E 67개 통과(거부 전후의 막대 높이와 입력 칸 위치를 비교하는 10개 추가). 새 E2E 중 1024px 이상의 8개는 수정 전 빌드(853c48e)에서 실패했고, 362px의 2개는 간격 변경을 되돌린 변이에서 실패한다(4차 검토의 측정에 맞게 고친 문장이다). 또한 1px 간격 측정에서 1024~2560px의 막대 높이와 입력 칸 위치 변화, 320~1023px의 입력 칸 위치 변화가 기준정보 환율과 사용자 입력 환율 상태 모두 0건이다(수정 전 각각 109건, 30건). 캡처는 `captures/p5fix4`에 있다.

### Phase 5 결함 수정 커밋의 4차 검토와 main 반영 (2026-09-26)

- 4차 검토(커밋 4ce5ab6)에서 확신도 80 이상인 결함은 0건이었다. 검토는 320~2560px의 1px 간격 측정(6개 상태)과, 거부와 해제를 이어서 수행한 36개 경우(432회 비교)에서 막대 높이, 입력 칸 위치, 표시 폭의 변화가 0건임을 확인했다. 따라서 4ce5ab6에 `phase2a-5` 태그를 붙여 main에 반영했고, Vercel 배포가 끝난 뒤 배포 사이트에서 견적 방식 2개와 원화 환산 표시를 확인했다(캡처 `captures/p5-release-prod-1920.png`).
- 확인 항목 반영: 먼저 3차 검토 결과 기록의 E2E 실패 기록과 360~365px 이동 기록을 측정에 맞게 고쳤다. 다음으로 격자나 숨김 규칙이 빠져 표시가 깨지는 회귀를 발견하도록, 입력 칸 옆 표시의 폭이 세 상태에서 같고, 현재 문구 하나만 보이며, 입력 칸 오른쪽 끝에서 6px 뒤에 시작하는지 확인하는 E2E 2개(1920×1080, 390×844)를 추가했다. 새 E2E는 표시 폭 변동, 격자 제거, 숨김 제거의 CSS 변이 3개에서 모두 실패하고, 특정 폭의 줄 경계에 의존하지 않으므로 글꼴이 다른 실행 환경에서도 원인을 직접 확인한다. 또한 단위 테스트 이름을 검사 내용에 맞게 '세 문구를 모두 두고 현재 문구만 표시한다'로 바꾸고, 거부 전후 비교 E2E가 첫 측정 전에 계산 실행 ID의 확정을 기다리게 했다.
- 6-4에서 문맥 막대에 '저장·불러오기' 버튼을 추가해 막대 항목의 줄 경계 폭이 옮겨졌다. 따라서 거부 전후 비교 E2E의 폭 10개는 더 이상 줄 경계에 가까운 폭이 아닐 수 있으며, 같은 회귀는 표시 폭을 직접 비교하는 새 E2E가 확인한다.
- 변경하지 않은 확인 항목: 짧은 문구 뒤에 최대 26.72px의 빈 폭이 남는 점과, 320px 미만(260~284px)에서 줄바꿈한 표시 앞에 6px 여백이 남는 점은 기록만 한다.

### Phase 6-1 구현 (2026-09-26)

- API 대안의 단가에 프롬프트 캐시 단가(읽기, 쓰기)와 배치 할인율을 추가하고, 업무별 과금 구성(캐시 읽기 비중, 캐시 쓰기 비중, 배치 비중)을 받는 산식 'api.token_cost_discounted'를 구현했다. 과금 구성의 비중이 모두 0이면 기존 산식과 근거를 그대로 사용하므로, 요약, 조합, 전환 지점의 결과와 계산 실행 ID는 바뀌지 않는다. 또한 조합 계산 입력(`MixInput`)에 업무별 과금 구성을 받는 선택 항목을 추가했다.
- 실험 계산 서비스(`src/domain/services/experiment.ts`)는 계산 입력의 복사본에 실험 6종을 정해진 순서로 적용하고, 실험마다 적용한 업무, 적용하지 않은 업무와 사유, 영향을 반환한다. 모델 구성 실험으로 나눈 업무는 원래 업무 ID와 함께 기록하므로, 유스케이스가 업무별 결과를 원래 업무로 합칠 수 있다. 또한 화면이 실험을 켜기 전에 적용할 수 없는 업무를 표시할 수 있도록 적용 가능 여부 함수(`experimentApplicability`)를 제공한다.
- 기준정보: Closed API 대안 3개에 캐시 단가와 배치 할인율을 기록하고, 릴리스 설명(sourceNote)에 외부 공식 자료에서 옮긴 항목이 있음을 적었다. 또한 Open API 대안의 캐시·배치 단가가 없는 이유를 알려진 문제('open-api-cache-batch-missing')로 추가했다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 192개, 위반 0건), 단위·통합 테스트 1,464개 통과(전체 구문 커버리지 98.8%, 분기 커버리지 92.1%, 실험 서비스 구문 커버리지 100%, 분기 커버리지 96.1%). 화면 변경이 없으므로 E2E와 캡처는 6-3에서 실행한다.

### Phase 6-2 구현 (2026-09-26)

- 시나리오 입력에 실험 설정(`experiments`)을 추가했다. 실험 값은 10진 문자열이고 빈 문자열은 입력하지 않은 값이므로, 실험 값의 기본값을 만들지 않는다는 규칙을 입력 형식으로 유지한다. 또한 저장소와 공유 링크의 스키마는 실험 설정의 구조만 검사하고, 값의 범위는 실험 설정 검사(`experiment-settings.ts`)가 필드 경로와 함께 검사한다.
- 실험 계산 유스케이스(`RunOptimizationExperiments`)는 계산할 수 있는 실험을 하나씩 현재 선택 조합의 복사본에 적용하고, 모두 함께 적용한 결합 결과를 다시 계산한다. 실험 간 중복 효과는 결합 차이에서 실험별 차이의 합을 뺀 값이며, 양수이면 실험별 절감액을 더한 값이 결합 절감액보다 크다. 예를 들어 같은 업무에 캐시 사용과 배치 처리를 적용한 테스트에서 실험별 절감액의 합은 $3,330, 결합 절감액은 $2,947.5, 중복 효과는 $382.5다.
- 업무별 금액은 모델 구성 실험으로 나눈 요청의 금액을 원래 업무에 합산한다. 또한 적용 범위 DTO는 나눈 요청을 원래 업무 ID와 '나눈 요청' 표시로 반환하므로, 화면은 내부 업무 ID('agent-routed')를 보여주지 않는다.
- 계산 실행 ID: 계산할 수 있는 실험이 없으면 실험 화면은 다른 화면과 같은 실행 ID를 사용한다. 계산한 실험이 있으면 정규화한 실험 설정을 실행 ID에 포함하며, 다른 화면의 실행 ID는 실험 설정과 관계없이 같다.
- 도메인 보완: 적용 가능 여부 함수가 실험 값 없이 종류만으로 판단하도록 입력 형식(`ApplicabilityTarget`)을 바꿨다. 따라서 화면은 실험 값을 입력하기 전에도 적용할 수 없는 업무와 사유를 표시할 수 있다. 또한 나눈 업무의 원래 ID를 찾을 때 `Object.hasOwn`을 사용해, 업무 ID가 'constructor' 같은 기본 속성 이름이어도 실험 범위를 올바르게 판단한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 195개, 위반 0건), 단위·통합 테스트 1,523개 통과(전체 구문 커버리지 98.9%, 분기 커버리지 92.4%, 실험 설정 검사와 실험 유스케이스 구문 커버리지 100%). 화면 변경이 없으므로 E2E와 캡처는 6-3에서 실행한다.

### Phase 6-3 구현 (2026-09-26)

- `/experiments` 화면(이동 막대의 '비용 절감 실험')을 추가했다. 화면 이름은 금지 표현('최적')을 피해 '비용 절감 실험'으로 정했다. 맨 위에는 기준 시나리오, 모든 실험 적용, 결합 차이, 실험 간 중복 효과의 지표 4개를 두고, 아래에는 실험 설정과 실험 효과를 둔다. 실험 효과는 실험별 비용 절감액 차트(실험별 절감액 합계는 점선 참고 막대), 업무별 실험 효과 표, 모든 실험을 함께 적용할 때 확인할 영향으로 구성한다.
- 실험 카드: 머리글의 확인란으로 실험을 켜고, 상태(꺼짐, 입력 필요, 입력 오류, 계산함)를 표시한다. 처음 켜는 실험은 적용할 수 있는 업무를 모두 고르고 입력 칸은 비워 둔다. 비율은 백분율로 입력해 비율로 기록하고, 약정 조건은 현재 단가 조건을 고를 수 없게 했다. 적용할 수 없는 업무는 사유를 업무 옆에 표시하고 고를 수 없게 하되, 이미 고른 업무는 뺄 수 있도록 선택을 유지한다. 따라서 계산 결과에서 '적용하지 않은 업무' 목록은 반복하지 않는다.
- 넓은 화면 배치: 결과 영역의 폭이 1080px 이상이면 실험 설정(480~540px)과 실험 효과를 한 행에 두고, 실험 설정을 내려 보는 동안 실험 효과를 문맥 막대 아래에 고정한다. 실험 효과가 화면보다 길면(1440×900, 1536×864) 영역의 높이를 화면 높이로 제한하고 영역 안에서 스크롤한다. 또한 결과 영역의 폭이 2100px 이상(2560×1440)이면 실험 카드를 2열로 두어 실험 설정 열이 실험 효과 열보다 지나치게 길어지지 않게 했다. 캡처 검토에서 처음 배치(실험 설정 1열, 고정 없음)는 1920×1080에서 실험 설정 열이 1,964px, 실험 효과 열이 864px이라 오른쪽이 비는 문제가 있어 이 배치로 바꿨다.
- 캡처 검토에서 함께 고친 항목: 첫째, 업무별 표의 열 제목을 '실험별 차이'와 '모든 실험 적용' 묶음의 2단 제목으로 바꿔 1440px에서 열 제목이 3줄로 줄바꿈되지 않게 했다. 둘째, 지표 '결합 절감액 -$388K'처럼 절감액에 음수가 붙는 혼동을 없애기 위해 '결합 차이'로 이름을 바꿨다. 셋째, 결합 절감액이 실험별 절감액 합계보다 크면 지표 이름을 '실험 간 상승 효과'로 바꾸고 금액을 양수로 표시한다. 넷째, 변화율이 0이면 '0% 높음' 대신 '변화 없음'으로 표시한다.
- 실제 기준정보 확인: 기본 조합의 Open API 대안에는 캐시 단가와 배치 할인율이 없으므로(알려진 문제 'open-api-cache-batch-missing'), 기본 조합에서 캐시 사용과 배치 처리 실험은 적용할 업무가 없다고 표시한다. 약정 조건을 온디맨드로 바꾸면 NeoCloud A100의 단가($2.21/GPU시간)가 1년 예약 단가($1.28)보다 높아 비용 증가로 표시된다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 210개, 위반 0건), 단위·통합 테스트 1,573개 통과(구문 커버리지 98.7%, 분기 커버리지 91.6%), `pnpm build`, E2E 79개 통과(실험 화면 흐름 3개와 배치 규칙 13개 추가). 캡처는 `captures/p6-3c`에 있으며, 1920×1080, 2560×1440, 1440×900, 1536×864, 390×844에서 가로 넘침이 없다.

### Phase 6-4 구현 (2026-09-26)

- 시나리오 저장소 포트(`ScenarioRepository`)에 목록의 손상 항목 수와 삭제를 추가하고, 저장, 목록, 불러오기, 삭제 유스케이스 4개를 구현했다. 저장과 불러오기는 계산과 같은 규칙(`prepareScenario`)으로 시나리오를 검사한다. 따라서 계산할 수 없는 시나리오는 저장하지 않고, 저장한 뒤 기준정보나 계산 규칙이 바뀌어 계산할 수 없게 된 시나리오는 불러오지 않는다. 이름은 앞뒤 공백을 지운 뒤 1~100자이며, 같은 이름이 있으면 SCENARIO_NAME_TAKEN 결과를 반환하고, 덮어쓰기를 고르면 같은 ID로 바꾼다. 또한 저장 시각과 ID는 포트(`Clock`, `IdGenerator`)로 받으므로, 유스케이스 테스트는 고정 값을 사용한다.
- 화면: 문맥 막대에 '저장·불러오기' 버튼을 추가하고, 오른쪽 창에서 현재 시나리오 저장, 목록, 불러오기, 삭제를 제공한다. 창에는 저장한 시나리오를 이 브라우저에만 보관한다는 안내와, 불러오면 현재 시나리오를 바꾼다는 안내를 둔다. 같은 이름으로 저장하면 바꿔 저장할지 묻고, 삭제는 확인을 받은 뒤 실행하며, 읽을 수 없는 저장 항목은 개수를 알린다. 또한 저장소 작업은 하나씩 실행하므로 작업이 끝나기 전에 누른 버튼은 무시하고, 공유 링크를 복원할 수 없는 오류 상태에서도 버튼을 표시해 저장한 시나리오로 계산을 시작할 수 있게 했다.
- 불러오기와 화면 입력 상태: 조합, 전환 지점, 실험 화면은 시나리오를 입력 상태로 복사한다. 따라서 저장소에 불러온 횟수(`revision`)를 추가하고 화면의 key에 포함해, 같은 견적 방식의 시나리오를 불러와도 화면이 입력 상태를 새로 시작하게 했다. key가 없으면 화면이 이전 입력 상태로 불러온 시나리오를 다시 덮어쓴다. 요약 화면도 예산 입력 상태를 새로 시작하도록 같은 key를 사용한다.
- 캡처 검토에서 바꾼 항목: 처음 버튼 문구('시나리오 저장·불러오기')는 문맥 막대가 한 줄이 되는 최소 폭을 1,660px에서 1,832px로 넓혔고, 1,172~1,316px에서 막대를 3줄로 만들었다. 따라서 버튼 문구를 '저장·불러오기'로 줄이고 창 제목은 '시나리오 저장·불러오기'로 유지했다. 그 결과 한 줄이 되는 최소 폭은 1,776px, 3줄 구간은 1,116~1,263px이다. 1920px과 2560px은 한 줄(56px), 1440px과 1280px은 두 줄(71px)로 변경 전과 같다. 반면 1,660~1,775px은 한 줄에서 두 줄이 되고, 1536px은 66px에서 71px이 된다.
- 리팩터링(Task 6.9): 실험 유스케이스는 6-2에서 조합 계산 입력의 복사(`mixInputOf`, `evaluateMixInput`)와 기준안 비교(`compareWithBaseline`)를 요약·조합 유스케이스와 같은 함수로 사용하도록 구현했으므로, 추가로 옮길 코드는 없었다. 대신 오른쪽 창(`SideDrawer`)이 닫기 함수가 바뀔 때마다 초점을 닫기 버튼으로 옮기던 구조를 고쳐, 창을 열고 닫을 때만 초점을 옮기게 했다. 예를 들어 입력할 때마다 부모가 다시 렌더링되며 새 닫기 함수를 전달해도, 창 안의 입력 칸이 초점을 유지한다. 또한 문맥 막대의 시나리오 정보 영역을 별도 컴포넌트(`ScenarioFacts`)로 나누고, 작업 결과 알림 영역의 이름을 '공유 상태'에서 '작업 상태'로 바꿨다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 220개, 위반 0건), 단위·통합 테스트 1,629개 통과(구문 커버리지 98.8%, 분기 커버리지 91.9%, 저장 유스케이스 4개 100%, 저장 창 구문 100%와 분기 98.3%), `pnpm build`, E2E 87개 통과(저장 흐름 4개와 배치 규칙 4개 추가). 새 E2E 중 저장 흐름 4개는 6-3 빌드에서 실패했다. 캡처는 `captures/p6-4b`에 있으며, 1920×1080, 2560×1440, 1440×900, 1536×864, 390×844에서 화면과 창의 가로 넘침이 없다.

### Phase 6 검토 결과와 결함 수정 (2026-09-26, 커밋 fac3aa5, c32a018, 9e5d8c9, 4807a60)

- 검토 방법: 계산(6-1, 6-2), 실험 화면(6-3), 시나리오 저장(6-4)을 영역별로 나누어 검토했다. 각 검토는 커밋의 복사본을 빌드해 실제 기준정보로 독립 계산하거나 화면 폭별로 측정했고, 코드와 CSS를 변이시켜 테스트가 결함을 발견하는지 확인했다. 그 결과 확신도 80 이상인 결함은 계산 3건, 화면 7건(계산 D3과 같은 결함 1건 포함), 저장 5건이었다. 반면 캐시·배치 산식, 실험 6종의 개별 결과, 결합 결과, 중복 효과, 표시 통화 환산은 실제 기준정보로 독립 계산한 32개 값과 모두 일치했다.
- 계산 결함 수정(fac3aa5): 먼저 상위 모델 비중이 0이면 원래 대안의 배분 가중치가 0이 되어, 고정비가 있는 대안의 비용이 업무별 금액에서 빠졌다(계산 D1, 리서치 반례에서 $1,092,000 누락). 따라서 그 대안을 쓰는 업무가 하나뿐이면 대안 비용 전체를 그 업무의 금액으로 하고, 여러 업무가 함께 쓰면 나눌 기준이 없으므로 미산정(ZERO_ALLOCATION_WEIGHT)으로 표시한다. 다음으로 적용 가능 여부가 모델 구성 실험으로 나눈 요청을 고려하지 않아, 나눈 요청에만 적용할 수 있는 캐시·배치 실험의 업무를 고를 수 없었다(계산 D2). 이제 이런 업무는 '나눈 요청에만 적용(원래 요청: 사유)'으로 안내하고 고를 수 있다. 마지막으로 GPU 대안을 쓰는 업무가 없으면 가동률을 높여도 영향을 기록하지 않는다(계산 D3, 화면 D2).
- 화면 결함 수정(fac3aa5, c32a018): 첫째, 390×844에서 효과 차트의 눈금 글자가 겹치던 문제(화면 D1)는 차트 폭이 560px보다 좁으면 실험 이름과 금액을 막대 위 줄에 두고, 눈금 간격이 64px보다 좁으면 0을 기준으로 눈금을 솎아 고쳤다. 둘째, 중복 효과가 0이면 '적용한 업무가 겹치지 않는다'고 단정하던 문장(화면 D3)과, 비용이 늘어나면 음수 절감액으로 표시하던 문장(화면 D4)을 방향에 맞는 '절감'과 '증가'로 바꿨다. 셋째, 백분율 칸은 비율로 바꿔도 공유 링크의 길이 제한(40자)을 넘지 않도록 38자까지만 받고, 소수 10자리를 넘으면 자릿수를 안내한다(화면 D5). 넷째, 적용할 수 없는 업무를 키보드로 해제해도 초점이 남도록 `disabled` 대신 `aria-disabled`를 사용하고(화면 D6), 실험을 계산하지 않은 업무별 표를 본문 폭만큼 늘리지 않는다(화면 D7).
- 저장 결함 수정(9e5d8c9): 먼저 불러오기와 공유 링크 알림이 문맥 막대의 흐름 안에서 폭을 차지해 막대를 높이고, 1440×900과 1366×768에서 고정된 실험 효과 영역을 15px 가렸다(저장 D1, 우선순위 1). 따라서 작업 알림과 공유 링크 창을 막대 아래에 겹쳐 표시하고 알림은 8초 뒤 지우며, 문맥 막대가 실제 높이를 CSS 변수(`--bar-offset`)로 기록해 실험 효과 영역의 고정 위치가 그 값을 따르게 했다. 다음으로 '바꿔 저장' 뒤와 다른 곳에서 삭제한 항목을 불러온 뒤 초점이 창 밖으로 사라지던 문제(저장 D2)는 이름 칸과 목록 제목으로 초점을 옮겨 고쳤다. 또한 '저장' 더블 클릭 뒤 같은 이름 안내만 남던 문제(저장 D3)는 방금 저장한 이름과 시나리오를 다시 저장하면 저장소를 호출하지 않게 해 고쳤다. 마지막으로 공백 없는 긴 이름의 가로 넘침(저장 D4)은 줄바꿈 규칙으로 고쳤고, 보안 컨텍스트가 아닌 HTTP 주소에서 새 저장이 알림 없이 실패하던 문제(저장 D5)는 `crypto.getRandomValues`로 UUID 버전 4를 만드는 경로와 예상하지 못한 예외의 일반 실패 문구로 고쳤다.
- 확인 항목 반영(4807a60): 계산 검토의 확인 항목 중 상위 모델 비중 0%의 고정비 유지(C1), 공유 GPU 비용의 토큰 비중 배분(C2), 캐시 유효 기간·최소 길이와 배치 처리 기한(C3)은 입력 칸 안내와 업무별 표 설명으로 알린다. 또한 측정값 처리량이 가동률을 바꾸면 추정값으로 바뀌는 동작(C5)을 도메인 테스트로 확인한다. 화면 검토의 확인 항목 중 막대 높이에 따른 고정 간격(1번)은 `--bar-offset`으로, 모든 차이가 0인 차트의 '$1~$4' 눈금(4번)은 0 눈금만 두는 방식으로 고쳤다. 다음으로 적용할 업무가 없는 실험은 '입력 필요' 대신 '적용할 업무 없음'으로 표시하고(5번), 캐시 비중 합계 오류는 두 입력 칸에 연결하며(7번), 보조 문구 색(`--muted`)은 네 가지 배경에서 명암비 4.77:1 이상인 #5f6670으로 바꿨다(8번). 마지막으로 여유율의 소수 자릿수가 12자리를 넘으면 자릿수를 안내하고(11번), 배치 E2E에 1536×864를 추가해 고정 간격을 막대의 실제 높이 + 24px(23~25px)로 검사한다(2번).
- 저장 검토의 확인 항목 반영(4807a60): 첫째, 테스트 공백(C1)인 100자 이름 저장, 앞뒤 공백만 다른 이름의 SCENARIO_NAME_TAKEN, 불러올 때 보기 상태 유지, 요약·전환 지점·실험 화면의 불러오기 반영, 입력 칸 옆 표시의 높이를 테스트로 확인한다. 둘째, 저장소 어댑터의 이름 규칙을 유스케이스와 같은 1~100자로 맞추고(C2), 저장소 키의 ID와 항목의 ID가 다른 항목은 손상 항목으로 센다(C3). 셋째, 다른 탭의 저장소 변경을 목록에 반영하고, 저장 결과에 실제로 바꿨는지(replaced)를 더해 바꿀 항목이 다른 곳에서 삭제된 경우 '저장했다'로 알린다(C4). 넷째, 이름 오류 문구를 알림으로 전달하고(C5), 오른쪽 창을 문서 본문에 렌더링하며 초점 가두기와 배경 스크롤 잠금을 적용하고, 창 머리글이 banner 랜드마크가 되지 않게 했다(C6, C7). 다섯째, 알림은 8초 뒤 지우고(C10), 창을 닫은 뒤 끝난 불러오기는 적용하지 않으며(C11), 예상하지 못한 예외는 일반 실패 문구로 알린다(C12).
- 막대 높이 기록 정정(저장 C9): 6-4 기록의 한 줄 최소 폭은 1,776px이 아니라 1,775px이고, 3줄 구간은 1,116~1,263px이 아니라 1,116~1,261px이다. 또한 1,024~1,115px에서는 막대가 6-3의 95px에서 111.8px로 높아졌다. 다만 실험 효과 영역의 고정은 1,336px부터이므로 이 구간에서는 가림이 없고, 이번 수정 뒤에는 작업 알림이 막대 높이를 바꾸지 않는다.
- 남은 확인 사항(설계 판단 필요): 첫째, 상위 모델 비중 0%를 '원래 대안을 쓰지 않는 경우'로 계산할지(계산 C1)와, 적용 업무가 0개인 약정 조건·GPU 운영 조건 실험을 '계산함'으로 셀지(화면 6번)는 결정하지 않았다. 둘째, 실험별 차이 합의 부분합(계산 C4)은 7-4의 JSON 내보내기에서 미산정 값과 확인된 부분합을 구분해 내보내야 한다. 셋째, 릴리스 ID 유지(계산 C6), 캐시 단가의 읽기·쓰기 원본 위치 분리(계산 C7), Claude 4.7 이후 토크나이저의 토큰 수 차이(계산 C8)는 기준정보 버전을 올릴 때 함께 판단한다. 넷째, 가로 스크롤 영역의 키보드 초점(화면 9번)과 화면 4개의 예상하지 못한 예외 처리(화면 10번)는 앱 전체 공통 구조이므로 7-6에서 함께 다루고, 불러오기 되돌리기(저장 C8)는 설계대로 안내 문구로 유지한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 222개, 위반 0건), 단위·통합 테스트 1,681개 통과(구문 커버리지 98.8%, 분기 커버리지 92.0%), `pnpm build`, E2E 99개 통과. 새 E2E 중 저장 흐름의 배치 검사 5개(불러온 뒤 막대 높이, 1440×900과 1366×768의 고정 간격, 막대가 높아진 경우의 고정 간격, 390×844의 긴 이름)는 수정 전 빌드(c32a018)에서 모두 실패했고, 390×844의 업무별 표 설명 검사는 수정 전 빌드에서 실패했다. 또한 측정값 처리량 테스트는 출처를 유지하는 변이에서 실패한다.

### Phase 6 수정 커밋의 검토 결과와 결함 수정 (2026-09-26, 커밋 b3fcf4a와 후속 커밋)

- 검토 방법: 수정 커밋(fac3aa5, c32a018, 9e5d8c9, 4807a60, 9e84ad0)을 실험 영역과 저장·문맥 막대·오른쪽 창 영역으로 나누어 다시 검토했다. 두 검토 모두 커밋 복사본을 빌드해 화면 폭별로 측정했고, 수정을 되돌린 변이로 테스트가 결함을 발견하는지 확인했다. 그 결과 실험 영역은 확신도 80 이상인 새 결함이 0건이었고, 이전 결함 10건(계산 D1~D3, 화면 D1~D7)은 모두 수정되었으며, 실제 기준정보의 반례 31개 값이 독립 계산과 같았다. 반면 저장 영역은 이전 결함 D1~D5가 모두 수정되었지만, 이번 수정이 만든 경로에서 새 결함 2건(N1, N2)을 찾았다.
- 저장 결함 수정(b3fcf4a): 먼저 N1은 방금 저장한 이름과 시나리오를 다시 저장하면 저장소를 호출하지 않는 규칙이, 빈 이름 오류나 같은 이름 안내를 거친 뒤에는 아무 알림 없이 저장을 생략하던 결함이다. 따라서 생략할 때 저장 알림을 다시 표시하고, 마지막 저장 기록에 저장 시각을 더해 다른 탭이 같은 항목을 바꿔 저장하면 기록을 지우고 다시 저장하게 했다. 다음으로 N2는 마지막 항목을 삭제해 초점이 목록 제목(tabIndex -1)에 있으면 Tab이 창 밖으로 나가 창을 연 채 뒤 페이지를 이동할 수 있던 결함이다. 이제 초점이 마지막 초점 요소 뒤나 처음 초점 요소 앞에 있어도 창 안에서 순환한다.
- 저장 검토의 확인 항목 반영(b3fcf4a): 같은 작업 알림을 다시 표시하면 8초를 새로 세고 알림 요소를 새로 만들어 화면 낭독기가 다시 읽게 했다(N-C2). 또한 다른 탭이 초점을 가진 항목을 삭제하면 목록 제목으로 초점을 옮기고(N-C3), 창을 여러 개 열어도 모든 창을 닫을 때 배경 스크롤을 한 번만 복원한다(N-C5). 다음으로 조합 화면 합계 패널의 고정 위치에 문맥 막대의 실제 높이를 사용해, 1920×1080과 1800×1000에서 패널 위쪽 40px이 막대에 가려지던 문제를 고쳤다(N-C6). 마지막으로 저장소는 앞뒤 공백이 있는 이름을 손상 항목으로 세고(N-C7), 창 밖 초점의 Tab 처리, 알림 묶음의 누름 통과, 좁은 화면 알림 위치를 테스트로 확인한다(N-C8). 알림 묶음 검사는 알림이 지워진 뒤에 누름이 성공하지 않도록 누름 대기 시간을 2초로 줄였고, `pointer-events` 변이 빌드에서 실패하는 것을 확인했다.
- 실험 검토의 확인 항목 반영: 기준 시나리오에서 토큰이 없는 업무가 고정비가 있는 대안을 단독으로 선택한 경우의 기준 열을 테스트로 확인한다(E1). 또한 차이가 0이면 지표 설명에 '변화 없음' 대신 '$0'을 쓰고, 차트의 참고 행 이름을 '실험별 차이 합계(참고)'로 바꿨다(E5). 다음으로 공유 링크와 불러오기 뒤 고정 간격 E2E의 허용 범위를 23~25px로 좁혔고(E7), 고를 수 없는 확인란도 키보드 초점이 있으면 흐리게 표시하지 않는다(E8). 마지막으로 10진수 형식 검사는 소수 자릿수 상한 상수(`DECIMAL_SCALE`)로 만든다(E9).
- 남은 확인 사항: 첫째, 나눈 요청에만 적용하는 업무의 실험별 결과와 적용 업무 문구의 표시(E3), 업무를 고르지 않는 실험의 '적용할 업무 없음'과 '계산함' 전환(E4, 화면 6번과 같은 결정), 기준 열 규칙과 조합 화면의 표시 차이(E2)는 설계 판단이 필요하다. 둘째, 1366×768 원화 표시에서 업무별 표의 가로 스크롤(E6)과 넓은 폭 페이지 끝의 고정 영역(E10)은 이번 수정 전부터 있던 배치다. 셋째, 알림이 아래 화면을 잠시 덮는 동작(N-C1)과 Windows 기본 스크롤 막대의 배치 변화(N-C4)는 설계대로 유지하고, 비동기 저장소의 불러오기 보호(N-C9)는 2B에서 E2E로 확인한다.
- 품질 기준 결과(b3fcf4a, ee57b8b): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 222개, 위반 0건), 단위·통합 테스트 1,694개 통과(구문 커버리지 98.78%, 분기 커버리지 92.02%), `pnpm build`, E2E 103개 통과. 새 E2E 중 5개(합계 패널 고정 2개, 알림 묶음 누름, 390×844 알림 위치, 목록 제목 Tab)는 수정을 되돌린 변이 빌드에서 실패하는 것을 확인했다.

### Phase 6 두 번째 수정 커밋의 검증 검토 (2026-09-26, 커밋 ee57b8b와 후속 커밋)

- 검토 결과: 수정 커밋 b3fcf4a와 ee57b8b를 커밋 복사본에서 다시 검토했다. 이전 결함 N1과 N2는 모두 수정되었고, 확인 항목 11개(N-C2, N-C3, N-C5~N-C8, E1, E5, E7, E8, E9)도 반영되었으며, 수정을 되돌린 변이 25개 중 22개를 테스트가 발견했다. 반면 확신도 80 이상인 새 결함 1건(R-D1)을 찾았다. R-D1은 `effectAmountText`를 `effectText`의 설명 주석 바로 뒤에 넣어 `effectText`의 설명이 사라진 문서 결함이며, 실행 결과에는 영향이 없다.
- 반영: 먼저 R-D1은 설명 주석을 `effectText` 위로 옮기고, `effectAmountText`의 설명에 두 함수의 관계를 적었다. 다음으로 테스트가 발견하지 못한 변이 3개(U2, U5, B6) 중 2개를 테스트로 보완했다. 이름 칸에 초점이 있을 때 다른 탭이 항목을 삭제해도 초점을 옮기지 않는 단위 테스트(R-C4)는 초점 기록을 항상 참으로 바꾼 변이(U5)에서 실패하고, 고를 수 없는 확인란의 키보드 초점 E2E(R-C7)는 초점 표시 규칙을 지운 변이 빌드(B6)에서 실패하는 것을 확인했다. 나머지 U2는 이름을 바꾸면 `onChange`가 이미 안내를 지우므로 동작 차이가 없는 방어 코드이며, 따라서 테스트를 더하지 않았다. 또한 참고 행 이름을 바꾼 뒤 남은 테스트 이름 2개와 390×844 알림 위치 E2E의 주석을 고쳤고(R-C6), 이전 절에 품질 기준 결과를 기록했다(R-C8).
- 남은 확인 사항: 첫째, 다른 탭이 방금 저장한 항목을 바꾸거나 삭제한 뒤에도 저장 알림이 남는 문구 문제(R-C2)와 창 밖 초점의 Shift+Tab 순환(R-C3)은 기능에 영향이 없으므로 2B의 저장 화면 작업에서 함께 판단한다. 둘째, 높이가 819px보다 낮은 넓은 화면에서 조합 합계 패널의 아래 끝이 화면 밖에 있는 문제(R-C5)는 1920×1080 기준 설계 밖의 크기이므로 기록만 한다. 셋째, 부하 상태에서 조합 화면 단위 테스트가 5초 제한을 넘은 경우(R-C9)와 같은 밀리초 저장 시각(R-C1)은 재현 조건이 제한적이므로 기록만 한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 222개, 위반 0건), 단위·통합 테스트 1,695개 통과(구문 커버리지 98.78%, 분기 커버리지 92.02%), `pnpm build`, E2E 104개 통과.

### Phase 6 세 번째 수정 커밋의 검증 검토와 main 반영 (2026-09-26, 커밋 96319af)

- 검토 결과: 수정 커밋 96319af를 커밋 복사본에서 다시 검토했고, 확신도 80 이상인 새 결함은 0건이었다. 먼저 제품 코드의 변경은 `experiment-text.ts`의 주석뿐이고, 주석을 뺀 출력이 ee57b8b와 같으므로 실행 동작의 회귀는 없다. 다음으로 새 단위 테스트는 초점 기록 변이(U5)에서 12번 모두 실패했고, 새 E2E는 초점 표시 규칙을 지운 변이 빌드(B6)에서 실패했으며, 원래 코드에서는 40번 반복 실행에서 모두 통과했다. 따라서 96319af에 `phase2a-6` 태그를 붙여 main에 반영했고, Vercel 배포 상태가 성공임을 확인한 뒤 배포 사이트의 실험 화면을 1920×1080으로 캡처했다.
- 확인 항목 반영(7-6 커밋에 포함): 첫째, 고를 수 없는 확인란을 마우스로 누르면 초점이 있어도 흐림을 유지하는지 E2E로 확인한다(R2-C1). 초점 표시 규칙을 `:focus`로 넓힌 변이(B6b)는 이전 E2E를 모두 통과했기 때문이다. 둘째, 이전 절의 변이 처리 설명에 테스트를 더하지 않은 U2의 사유를 적었다(R2-C3). 셋째, 실험 효과 차트 뷰 모델의 주석에서 참고 행 이름을 화면과 같은 '실험별 차이 합계'로 맞췄다(R2-C2). 넷째, 390×844 알림 간격 검사의 하한을 측정값과 같은 7px에서 6.5px로 낮춰, 글꼴이나 배율에 따른 소수점 이하의 배치 반올림으로 실패하지 않게 했다(R2-C4).
- 품질 기준 결과(검토 복사본): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 222개, 위반 0건), 단위·통합 테스트 1,695개 통과(구문 커버리지 98.78%, 분기 커버리지 92.02%), `pnpm build`, E2E 104개 통과.

### Phase 7-1~7-3 구현 (2026-09-26)

- 모델 목록 기준정보(7-1): 워크북의 모델 단가표 34개 모델, 비용 분석표 단가 기록, 모델 조사표 기록, 공통 지표를 계산용 릴리스 문서와 분리한 JSON(`catalogs/2026-06-workbook-models.json`)으로 옮겼다. 먼저 목록 JSON은 스키마(`catalog-schema.ts`)로 형식을 검사하고, 도메인의 이름 색인(`ModelNameIndex`)이 이름이 정확히 같거나 별칭 사전에 있는 기록만 모델에 연결한다. 다음으로 저장소 어댑터(`JsonModelCatalogRepository`)는 목록 JSON을 목록 화면에서만 동적 가져오기로 불러오므로, 다른 화면의 번들에는 목록 데이터(약 64KB)가 포함되지 않는다. 또한 파일을 불러오지 못하면 새 오류 코드 REFERENCE_DATA_UNAVAILABLE을 반환하고, 다음 요청에서 다시 불러온다. 목록 JSON의 값은 워크북 원문과 파이썬 스크립트로 독립 대조했다.
- 모델 목록 유스케이스(7-2): `ListModelCatalog`는 품질 등급, 공급 채널, 공개 여부 필터를 받아 모델별로 채널별 단가(워크북 단가 기록, API·GPU·좌석 대안의 단가), 단가 기록 일치 여부, 공통 지표, 모델 조사 기록, 사용하는 대시보드 대안을 반환한다. 단가 기록 일치 여부는 워크북 시트의 토큰 단가 기록만 비교하고, 대시보드 대안의 단가는 여러 모델의 평균이므로 비교에서 뺀다. 실제 기준정보에서 단가 기록이 서로 다른 모델은 7개(DeepSeek‑V4‑Pro, Nemotron 3 Super, Nemotron 3 Ultra, Llama 4 Maverick, Qwen3.6-Flash, Qwen3.7-Plus, Qwen3.7-Max)이고, 모델에 연결하지 않은 이름은 4개(Sarvam-105B, Qwen3.6, DeepSeek V4, Meta Llama 4 (Scout / Maverick))다.
- 모델 목록 화면(7-3): `/catalog`(이동 막대의 '모델·가격 목록')에 필터 막대, 모델 목록 표, 모델 상세, 연결하지 않은 이름 표를 두었다. 결과 영역의 폭이 1080px 이상이면 모델 목록과 모델 상세를 한 행에 두고, 목록을 내려 보는 동안 모델 상세를 문맥 막대 아래에 고정한다. 고정 위치는 6단계 수정과 같이 막대의 실제 높이(`--bar-offset`)를 사용한다. 모델 상세는 채널별 단가를 채널, 기록, 단가와 단위의 3열 표로 보여주고, 단위가 다른 단가는 환산하지 않으며 전환 지점 화면으로 안내한다. 또한 좁은 화면에서 키보드로 모델을 고르면 화면 아래의 모델 상세 제목으로 초점을 옮긴다.
- 7-1~7-3은 6단계 검토 동안 별도 브랜치에 보관했고, 6단계 수정(9e84ad0) 위로 옮긴 뒤 린트 경고 1건(사용하지 않는 변수)과 모델 상세의 고정 위치 변수를 고쳤다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 235개, 위반 0건), 단위·통합 테스트 1,772개 통과(구문 커버리지 98.8%, 분기 커버리지 91.9%, 모델 목록 유스케이스 구문 98.1%), `pnpm build`, E2E 111개 통과(모델 목록 흐름 4개, 공통 틀 배치 4개, 모델 목록 배치 4개 추가). 캡처는 1920×1080, 2560×1440, 1440×900, 1536×864, 390×844에서 가로 넘침이 없다.

### Phase 7-4 구현 (2026-09-26)

- 보고서 읽기 모델: `BuildReport`는 시나리오를 한 번 준비(`prepareScenario`)하고, 시나리오 개요(`toScenarioOverview`), 의사결정 요약(`composeSummary`), 업무별 조합(`buildMixView`)의 계산 함수를 같은 준비 결과에 적용한다. 따라서 보고서의 계산 실행 ID와 금액은 세 화면의 유스케이스 결과와 같고, 테스트는 세 유스케이스의 결과와 보고서를 직접 비교한다. 또한 보고서는 결과 통화(계산 통화, 표시 통화, 적용 환율)를 기록하며, 사용자가 환율을 입력해도 기준정보 환율의 값, 기준일, 원본 위치를 함께 기록한다. 준비 결과에는 표시 통화 환산(`conversion`)을 추가했고, 입력 해시와 계산 실행 ID는 바뀌지 않는다.
- JSON 결과 문서: `ExportResultJson`은 보고서 읽기 모델을 형식 이름 `ai-cost-dashboard/result`, 형식 버전 1의 문서로 옮기고, `DocumentExporter` 포트의 어댑터(`JsonResultExporter`)가 들여쓰기 2칸의 JSON 파일(`ai-cost-<계산 실행 ID>.json`)로 만든다. 문서는 계산 실행 기록(기준정보 버전, 가격 기준 시점, 검증 상태, 엔진 버전, 입력 해시), 결과 통화와 환율, 시나리오 입력, 업무별 선택 대안과 배분 금액, 선택 조합과 기준안의 합계, 비교 조건 문제, 결론, 단위 비용, 예산 대비 차이, 가정별 변화 폭, 자체 운영 전환 기준, 확인 사항을 기록한다. 반면 계산 근거는 문서 크기를 줄이기 위해 포함하지 않는다. 대신 시나리오 입력, 기준정보 릴리스, 엔진 버전을 기록하므로, 같은 입력을 같은 릴리스와 엔진 버전으로 다시 계산하면 같은 계산 실행 ID와 근거를 얻는다(7-6에서 문장 정정, 결과 문서를 대시보드로 불러오는 기능은 없다).
- 6단계 검토 확인 항목 C4(JSON의 부분합 표기)를 반영했다. 산정하지 못한 금액과 적용할 수 없는 금액은 0으로 채우지 않고 `amount`, `currency`, `original`을 `null`로 두며 사유 코드와 누락 항목을 기록한다. 또한 미산정 합계 중 확인된 구성 요소의 합계는 합계 전체가 아니므로 `amount`가 아니라 `knownPartial`에 따로 기록한다. 이 규칙은 부분합을 `amount`에 넣는 변형 코드로 테스트 2개가 실패하는 것을 확인했다. 그리고 선택하지 않은 속성도 생략하지 않고 `null`이나 빈 배열로 기록하므로, 문서를 JSON으로 직렬화해도 값이 바뀌지 않는다. 다만 시나리오 입력(`scenario`)은 입력 형식(`ScenarioInput`)을 그대로 따르므로 입력하지 않은 선택 속성을 생략한다(7-6에서 문장 보완).
- 파일 이름 규칙(운영체제에서 사용할 수 없는 문자를 하이픈으로 바꾸는 규칙)은 CSV 어댑터와 JSON 어댑터가 함께 사용하도록 `src/infrastructure/export/file-name.ts`로 옮겼다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 242개, 위반 0건), 단위·통합 테스트 1,814개 통과(구문 커버리지 98.7%, 분기 커버리지 92.0%, 새 유스케이스와 어댑터 구문 100%, 문서 매퍼 구문 97.8%·분기 100%).

### Phase 7-5 구현 (2026-09-26)

- 보고서 화면: `/report`(이동 막대의 '검토 보고서')에 보고서 문서와 보고서 작업 영역을 두었다. 보고서 문서는 결론, 핵심 지표, 기간별 비용, 업무별 선택, 결론이 달라지는 조건, 확인이 필요한 가정, 비교 조건 점검, 계산 기준, 확인 사항의 순서로 구성한다. 처음에는 계산 기준을 첫 절로 두었지만, 1920×1080 캡처에서 계산 기준 표가 첫 화면의 절반을 차지해 결론이 첫 화면 아래로 밀렸다. 따라서 결론을 먼저 두고 계산 기준은 끝으로 옮겼으며, 인쇄한 첫 쪽에서도 계산을 식별할 수 있도록 제목 아래에 계산 실행 ID, 가격 기준, 검증 상태를 한 줄로 표시한다.
- 화면과 인쇄의 폭: 보고서 문서는 화면에서도 A4 용지 폭(210mm)과 인쇄 여백(14mm)을 사용하므로, 화면의 본문 폭은 인쇄 본문 폭(182mm)과 거의 같다(용지 테두리 좌우 1px만큼 약 2px 좁다). 보고서 작업 영역(인쇄, JSON 내보내기, 작업 결과 알림, 절 목차)은 보고서 화면 영역의 폭이 1110px 이상이면(화면 폭 약 1366px 이상) 보고서 오른쪽의 문맥 막대 아래에 고정하고, 좁으면 보고서 위에 둔다(7-6에서 폭 설명 정정). 또한 인쇄 스타일은 `@page`(A4, 여백 14mm)를 사용하고, 이동 막대, 문맥 막대, 보고서 작업 영역을 인쇄하지 않는다. 어두운 화면 설정에서도 흰 용지에 맞는 밝은 색으로 인쇄하도록, 인쇄용 색 규칙은 어두운 색 규칙과 같은 선택자를 뒤에 두어 우선한다.
- 결론과 표의 표기: 결론 문장은 요약 화면과 같은 규칙 템플릿을 사용하고, E2E 테스트가 요약 화면의 결론 문장과 계산 실행 ID가 보고서와 같은지 확인한다. 반면 세 질문의 결론은 같은 선택 조합을 사용하므로(`compose-decision-summary.ts`), 업무별 선택 목록은 질문마다 반복하지 않고 업무별 선택 표에만 표시한다. 또한 결론이 유지되는 조건과 조건을 붙인 사유는 인쇄물에서도 구분할 수 있도록 목록 이름을 글자로 표시한다. 가정 표는 가정마다 금액 행 다음에 설명 행을 두어, 설명이 표 전체 폭을 사용한다.
- 전체 금액 표기 수정: 보고서의 요청 1건당 비용이 '$0.00'으로 표시되는 문제를 캡처에서 확인했다. 원인은 전체 금액 형식(`formatMoneyFull`)이 1센트 미만의 금액을 센트에서 반올림하기 때문이며, 요약 화면은 유효숫자 3자리 형식을 사용하므로 같은 값을 '$0.0037'로 표시했다. 따라서 0이 아닌 1 미만의 금액은 유효숫자 2~3자리로 표기하도록 고쳤다. 이 형식은 금액 칸의 전체 금액 제목(title), 근거 보기의 통화 환산 표, 조합 표의 화면 낭독용 금액 문구에도 사용하므로, 같은 금액을 0으로 표기하는 문제가 함께 해결된다.
- JSON 내보내기 버튼: 파일을 만드는 동안에는 `disabled` 대신 `aria-disabled`를 사용해 버튼의 초점을 유지하고, 상태 갱신 전에 다시 눌러도 파일을 두 번 만들지 않도록 진행 여부를 참조 값에 즉시 기록한다. 유스케이스가 예외를 던지면 작업 결과 알림에 새로 고침 안내를 표시하고 버튼을 다시 사용할 수 있게 한다. 또한 보고서 유스케이스가 예외를 던지는 경우도 같은 방식으로 알린다.
- 정리: 처리량 조건 테스트용 기준정보(`throughputSensitiveRelease`)는 테스트 파일 2개에 같은 정의가 있었으므로 공용 테스트 지원 모듈로 옮겼다. 캡처 스크립트(`pnpm screens`)의 기본 화면에 모델·가격 목록과 검토 보고서를 추가하고, 보고서 준비 문구('만드는 중')를 기다리도록 고쳤다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 250개, 위반 0건), 단위·통합 테스트 1,870개 통과(구문 커버리지 98.8%, 분기 커버리지 91.8%, 보고서 화면 구문 100%, 보고서 문서 구문 95.7%·분기 75.0%), `pnpm build`, E2E 129개 통과(보고서 흐름 5개, 보고서 배치 4개, 공통 틀 배치 4개 추가). 캡처는 1920×1080, 2560×1440, 1536×864, 1440×900, 390×844에서 가로 넘침이 없고, A4 PDF는 4쪽이다.

### Phase 7-6 구현 (2026-09-26)

- 예상하지 못한 예외 처리(6단계 화면 검토 10번): 화면 컴포넌트는 유스케이스를 호출할 때 공통 도우미(`settle`)를 사용한다. 유스케이스가 예외를 던지면 `settle`이 결과를 UNEXPECTED_ERROR 실패로 바꾸므로, 화면이 '계산하는 중'이나 '불러오는 중' 상태에 남지 않는다. 적용 대상은 요약, 조합, 전환 지점, 실험, 모델·가격 목록, 보고서 화면과 문맥 막대(계산, 견적 방식 전환, CSV 내보내기), 저장 창의 목록, 처리량 측정 가져오기다. 이 중 화면 6개, 견적 방식 전환, CSV 내보내기, 저장 창의 목록, 처리량 측정 가져오기는 오류 코드와 함께 새로 고침 안내를 표시한다. 반면 문맥 막대의 계산 상태 항목은 폭이 좁으므로 '계산할 수 없음(UNEXPECTED_ERROR)'처럼 오류 코드만 표시한다(7-6 보강 검토 D3 반영 후 정정). 또한 견적 방식 전환의 실패는 고정한 문맥 막대의 높이를 바꾸지 않도록 막대 아래의 작업 알림으로 표시하고, 다른 작업 알림과 같이 8초 뒤 삭제한다(7-6 보강 D1 반영, 두 번째 재검토 문서 C4 반영). 또한 결과를 이미 표시한 화면이 다시 계산하지 못하면 이전 입력 기준의 결과를 유지하므로, '다시 계산하지 못해 이전 입력 기준 결과를 표시한다'는 문구로 알린다. 반면 입력 검사 실패(INVALID_SCENARIO)는 기존과 같이 화면별 입력 오류 문구를 표시한다. Application 계층의 오류 코드 목록(`ApplicationErrorCode`)은 바꾸지 않고, 표시 계층의 오류 형식(`ScreenErrorDto`)에만 UNEXPECTED_ERROR를 추가했다.
- 가로 스크롤 영역의 키보드 초점(6단계 화면 검토 9번): 가로로 넘칠 수 있는 표 영역(`ScrollRegion`)과 차트 영역(`useKeyboardScroll`)은 내용이 영역보다 넓고, 안쪽의 요소로 초점을 옮겨도 내용의 오른쪽 끝까지 볼 수 없을 때만 초점 순서에 추가하고, 화면 낭독기가 읽을 영역 이름을 둔다(두 번째 재검토 화면 D1 반영 후 정정). 이때 비활성 요소, tabindex가 음수인 요소, inert 안의 요소, 표시하지 않는 요소는 초점을 받지 않으므로 계산에서 제외한다(두 번째 재검토 화면 C3 반영 후 정정). 따라서 Safari처럼 스크롤 영역에 초점을 자동으로 주지 않는 브라우저에서도 키보드 사용자가 방향키로 표의 오른쪽 열을 볼 수 있고, 내용이 넘치지 않는 넓은 화면에서는 초점 순서가 늘어나지 않는다. 적용 대상은 표 영역 12개(요약의 기간별 비용, 가정 목록, 조합 화면의 조건 표(업무 조건과 수요 가정 표), 업무별 실험 효과, 처리량 측정, 모델·가격 목록의 표 4개, 보고서의 표 3개)와 차트 3개(기간별 비용, 전환 지점, 실험 효과)다(7-6 보강 검토 D2 반영 후 정정). 예를 들어 조건 표(선택 상자와 입력 칸 48개)는 입력 칸 오른쪽에 월 토큰 수요 계산 열 3개가 있어 입력 칸으로 초점을 옮겨도 계산 열이 보이지 않으므로, 넘치면 영역이 된다. 또한 모델 목록 표(모델 버튼 34개), 보고서의 업무별 선택 표, 실험 화면의 업무별 실험 효과 표와 효과 차트의 표 보기는 첫 열에만 버튼이 있어 Tab 이동만으로는 넘치는 열이 보이지 않으므로, 넘치면 영역이 된다. 또한 조합 표와 결정 질문 탭은 안쪽의 선택 버튼과 탭으로 초점을 옮기면 스크롤하므로 바꾸지 않았다. 예를 들어 390×844의 요약 화면과 보고서 화면에서 기간별 비용 표 영역은 초점을 받아 오른쪽 방향키로 스크롤하고, 1920×1080에서는 초점 순서에 없다.
- 정리(Task 7.9 일부): 사용하지 않는 문구 4개(보고서 화면의 예외 문구, 요약 화면의 기준안 카드 문구 3개)와 상수 1개(`WORKLOAD_EXPERIMENT_KINDS`)를 제거했다. 또한 6단계 세 번째 수정 커밋의 확인 항목 4개(R2-C1~R2-C4)를 반영했고, 7-5 절의 E2E 수를 128개에서 129개로 고쳤다. 7-3의 E2E 116개(96319af의 104개와 7-3의 12개)에 7-5의 13개를 더하면 129개이기 때문이다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 252개, 위반 0건), 단위·통합 테스트 1,892개 통과(구문 커버리지 98.67%, 분기 커버리지 91.87%), `pnpm build`, E2E 132개 통과(가로 스크롤 영역의 키보드 초점 3개 추가, 실험 화면의 확인란 검사 보강). 확인란 검사의 보강 부분은 초점 표시 규칙을 `:focus`로 넓힌 변이를 스타일 주입으로 흉내 낸 측정에서 마우스로 누른 뒤의 불투명도가 1이므로, 변이에서 실패하는 것을 확인했다.

### 2A 성공 기준 점검 (2026-09-27)

- 점검 방법: 7-6에서 2A 성공 기준 10개를 테스트와 측정으로 다시 확인했다. 먼저 배치 기준 4개는 배치 규칙 E2E와 별도 측정 스크립트로 확인했으며, 측정 스크립트는 운영 빌드의 화면 6개(요약, 조합, 전환 지점, 실험, 모델·가격 목록, 보고서)를 1920×1080, 2560×1440, 1440×900, 1536×864에서 측정했다. 다음으로 계산 기준은 유스케이스 단위 테스트와 E2E로 확인했고, 흐름 전체를 확인하는 E2E가 없던 기준 2개(응답 속도 목표에 따른 비교 제외, 실험 결합의 중복 효과)에는 E2E를 추가했다. 마지막으로 1차 성공 기준 8개 중 금액 근거 기준이 2A에서 추가한 실험 화면과 보고서 화면에서 충족되지 않았으므로 보완했다.
- 금액 근거 보완(실험 화면): 점검 전에는 실험 화면의 지표, 실험 카드, 효과 차트, 업무별 실험 효과 표에 근거 보기가 없었다. 따라서 실험 유스케이스(`RunOptimizationExperiments`)의 합계 DTO를 조합 화면과 같은 형식(`MixTotalsDto`)으로 바꿔 기간마다 대안별 금액, 산식, 누적 근거를 전달하고, 업무별 금액에 기간별 금액과 근거(`basePeriods`, `periods`)를 추가했다. 또한 화면은 지표(기준 시나리오, 모든 실험 적용, 결합 차이, 실험 2개 이상을 계산한 경우의 실험 간 중복 효과), 실험 카드의 결과, 효과 차트 표 보기의 행, 업무별 실험 효과 표의 행에 근거 보기 버튼을 둔다. 예를 들어 중복 효과의 근거는 산식(결합 차이 − 실험별 차이 합계)과 함께 결합 결과, 실험별 결과, 기준 시나리오의 누적 근거를 보여주고, 값이 음수이면 제목을 '실험 간 상승 효과 근거'로 표시한다. 반면 효과 차트의 막대에는 버튼을 두지 않고, 1차 결정과 같이 표 보기의 행에서 근거를 연다.
- 금액 근거 보완(보고서 화면): 보고서의 핵심 지표(선택 조합, 기준안, 차이, 사용자 1인당, 요청 1건당, 입력한 경우의 예산), 기간별 비용, 업무별 선택 표의 행에 근거 보기 버튼을 두었다. 근거는 요약 화면과 조합 화면의 근거 보기와 같은 함수(`summaryEvidence`, `cellEvidence`)로 만들므로, 같은 금액의 근거가 화면마다 달라지지 않는다. 또한 버튼은 화면에서만 표시하고 인쇄하지 않으며, E2E가 인쇄 매체에서 보고서 문서의 버튼 수가 0개인지 확인한다.
- 근거 함수의 공통화와 문장 정정: 조합 유스케이스의 업무 칸 근거 함수를 매퍼(`workloadOptionEvidence`)로 옮겨 실험 유스케이스와 함께 사용하고, 화면의 칸 근거 함수(`cellEvidence`)와 합계 근거 함수(`totalsSections`)는 조합, 실험, 보고서 화면이 함께 사용한다. 또한 JSON 결과 문서의 주석은 근거를 '문서의 시나리오 입력을 대시보드에서 불러와 확인한다'고 적었지만, 결과 문서를 대시보드로 불러오는 기능은 없다. 따라서 주석과 7-4 기록을 '같은 입력을 같은 릴리스와 엔진 버전으로 다시 계산하면 같은 계산 실행 ID와 근거를 얻는다'는 문장으로 고쳤다.

| 성공 기준 | 확인한 테스트와 측정 |
|-----------|---------------------|
| 3개 해상도의 가로 넘침 0px과 본문 폭 | E2E '넓은 화면 공통 틀'(3개 해상도 × 화면 6개), '좁은 화면'(390×844). 측정: 4개 해상도 × 화면 6개에서 가로 넘침 0px, 본문 폭 1,648px(1920), 2,288px(2560), 1,168px(1440), 1,264px(1536)가 '화면 폭 − 이동 막대 폭 − 좌우 여백'과 같다 |
| 요약 첫 화면의 핵심 지표와 결론 문장 | E2E '요약 화면 배치'. 측정: 1920×1080에서 핵심 지표의 아래 끝 265px, 결론 문장의 아래 끝 464px. 1440×900은 327px과 558px, 1536×864는 299px과 531px |
| 같은 행 카드의 높이와 행 사이 빈 영역 | E2E '요약 화면 배치'. 측정: 4개 해상도에서 같은 행 카드의 높이 차이 최대 0px, 행 사이 간격 최대 81.8px |
| 조합 표의 열 제목, 모델 이름, 합계 패널 | E2E '조합 화면 배치'. 측정: 열 제목 최대 2줄(2560×1440은 1줄), 생략 부호로 줄어든 모델 이름 0개, 합계 패널의 아래 끝 241px(1920×1080, 2560×1440)과 256px(1440×900, 1536×864) |
| 응답 속도 목표에 따른 비교 제외와 확인 필요 | 단위 `response-target`, `throughput-curve`, `eligibility`, `build-deployment-mix`. E2E '응답 속도 목표를 입력하면 응답 속도를 확인하지 못한 칸에 확인 필요를 표시한다'와 이번에 추가한 '처리량 곡선의 최대 응답 속도가 목표보다 느린 GPU 칸은 사유를 표시하고 선택할 수 없으며, 응답 속도 자료가 없는 API 칸은 확인 필요로 표시한다' |
| 원화 금액 근거의 환율 값, 기준일, 원본 위치 | 5-3에서 확인했다(`currency-conversion`, `evidence-drawer`, 원화 표시 E2E) |
| 실험 결합의 전체 재계산과 중복 효과 | 단위 `experiment`, `run-optimization-experiments`(결합 결과는 계산 엔진으로 다시 계산하고 개별 절감액을 더하지 않는다). E2E 이번에 추가한 '컨텍스트 조정과 GPU 운영 조건을 함께 적용하면 전체를 다시 계산하고, 실험별 차이 합계와 결합 차이가 다르면 실험 간 중복 효과를 표시한다'. 실제 기준정보에서 컨텍스트 30% 감소와 GPU 가동률 90%를 함께 적용하면 실험별 차이 합계는 $455K 절감, 결합 차이는 $421K 절감이므로 중복 효과 $33.6K를 표시한다 |
| 시나리오 저장과 새로 고친 뒤 불러오기 | 단위 `save-scenario`, `list-scenarios`, `load-scenario`, `delete-scenario`. E2E '직원 수를 바꾼 시나리오를 저장하고, 다른 값으로 바꿔 새로 고친 뒤 불러오면 저장한 값으로 다시 계산한다' |
| 보고서와 JSON의 계산 실행 ID | 단위 `build-report`(세 화면의 유스케이스 결과와 보고서의 계산 실행 ID와 금액을 비교), `export-result-json`. E2E '이동 막대에서 보고서로 이동하면 요약 화면과 같은 계산 실행 ID와 결론 문장을 표시한다', 'JSON 내보내기는 화면의 계산 실행 ID로 이름 붙인 결과 문서를 내려받고 파일 이름을 알린다' |
| 1차 성공 기준 8개 | 1차 점검 표의 테스트가 모두 통과한다. 금액 근거는 이번에 `experiment-evidence`(8개), `run-optimization-experiments`('금액의 근거' 4개), `report-view`, `report-screen`, `experiments-screen`의 근거 보기 테스트와 E2E 2개(실험, 보고서)를 추가했다. 키보드 조작은 7-6의 가로 스크롤 영역 초점 E2E 3개를 추가했다 |

- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 253개, 위반 0건), 단위·통합 테스트 1,916개 통과(구문 커버리지 98.72%, 분기 커버리지 91.63%, 새 근거 뷰 모델 구문 100%·분기 80%, 실험 유스케이스 구문 100%·분기 94.73%), `pnpm build`, E2E 136개 통과(성공 기준 E2E 2개, 근거 보기 E2E 2개 추가). 캡처는 1920×1080과 390×844에서 가로 넘침이 없고, 인쇄 매체에서 보고서 문서의 버튼은 0개다.

### Phase 7 모델·가격 목록 검토 결과와 결함 수정 (2026-09-27)

- 검토 결과: 커밋 e69b622 기준으로 모델·가격 목록(7-1~7-3)을 검토했다. 먼저 목록 JSON을 워크북 원문과 독립 스크립트로 전수 대조한 결과 불일치는 0건이었고, 실제 기준정보의 필터 조합 48개와 모델 34개의 유스케이스 결과도 독립 계산과 같았다. 반면 확신도 80 이상인 결함 2건과 확인 항목 10건을 찾았다.
- 결함 D1(모델 원본 위치의 범위): 모델의 원본 위치가 B~E열(회사, 모델, 공개 여부, 등급)만 가리켰으므로, 상세에 함께 표시하는 적합한 용도(F열)와 주요 기능(G열)을 원본 위치에서 찾을 수 없었다. 따라서 34개 모델의 원본 위치를 B~G열로 넓혔고, 저장소 테스트가 34개 모델의 원본 위치를 모두 확인한다.
- 결함 D2(목록 규칙 2개의 테스트 누락): 테스트는 출력 단가만 다른 단가 기록의 불일치 판정과, 워크북 단가 기록만 있는 모델의 API 채널 표시를 확인하지 않았다. 따라서 도메인, 유스케이스, 통합 테스트에 두 사례를 추가했다. 또한 출력 단가 비교를 지운 변이(M4)에서 테스트 1개, API 채널을 대안 단가로만 판단하는 변이(U6)에서 테스트 2개가 실패하는 것을 확인했다.
- 확인 항목 반영(9건): 먼저 배치는 연결하지 않은 이름 절을 목록 열에서 모델 목록과 모델 상세 아래의 전체 폭으로 옮겼다(C8). 따라서 1440×900에서 표의 5개 열이 모두 보이고, 좁은 화면에서는 모델 목록 다음에 모델 상세가 온다. 또한 표 안의 원본 위치는 공백에서만 줄을 바꿔 셀 범위가 나뉘지 않게 했고, 결과 영역이 2,100px 이상(2560×1440)이면 모델 상세를 채널별 단가 열과 공통 지표·대시보드 대안·모델 조사 기록 열로 나눠 기록과 단가 사이 간격을 줄였다(C9, 재검토 C3 반영 후 모델 상세 자체의 폭으로 두 열을 정한다). 다음으로 초점은 이미 고른 모델을 다시 골라도 상세 제목으로 옮기고(C4), 다시 불러오기에 성공하면 모델 목록 표로, 다시 실패하면 새 다시 불러오기 버튼으로 옮긴다(C6). 그리고 연결하지 않은 이름 표에 절 제목으로 이름을 두었고(C7), 예상하지 못한 오류와 그 밖의 실패는 사유를 함께 표시해 새로 고침 안내가 보이게 했다(C2). 마지막으로 목록 원본 설명을 '제공 경로별 단가를 기록하지 않는다'로 고쳤고(C1, 워크북은 모델 단가표 M10과 모델 조사표 K7에 제공 경로 일부를 기록한다. 이 문장도 비용 분석표 B18과 맞지 않아 재검토 D1에서 다시 정정했다), 목록 단가는 표시 통화를 적용하지 않는다는 문장을 추가했으며(C5), 요약 화면의 스크립트에 모델 목록 데이터가 없고 목록 화면으로 이동할 때만 받는지 E2E로 확인한다(C3).
- 반영하지 않은 확인 항목(C10): 조사 기록 'DeepSeek V4'의 원본 위치(C11:O11)는 벤치마크 셀(P11)을 포함하지 않는다. 이 기록은 두 모델을 함께 설명하므로 모델에 연결하지 않았다. 또한 목록 JSON은 연결하지 않은 조사 기록의 셀 3개(K11, K15, P11)를 공통 지표로 기록하지 않으므로, 연결하지 않은 이름 표의 원본 위치 열에 P11이 표시되지 않는다. 반면 원본 위치의 행 번호로 같은 행의 P열을 찾을 수 있으므로 원본 위치 규칙과 목록 JSON은 바꾸지 않았다(재검토 C6 반영 후 사유 정정).
- 7-6 보강 검토의 결함 D1 반영: 버튼이 있는 모델 목록 표를 초점 순서에 추가하지 않는지 확인하는 E2E는 표가 넘치지 않는 1440×900에서 실행되어 초점 요소 판정을 확인하지 못했다. 따라서 표가 넘치는 390×844에서 실행하고, 표가 넘치는지 먼저 확인한다. 이후 재검토에서 영역 규칙을 바꿨으므로, 지금은 같은 390×844 E2E가 첫 열에만 버튼이 있는 모델 목록 표를 초점 순서에 추가하는지 확인한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 253개, 위반 0건), 단위·통합 테스트 1,919개 통과(구문 커버리지 98.74%, 분기 커버리지 91.65%, 모델·가격 목록 화면 구문 98.94%·분기 91.66%), `pnpm build`, E2E 140개 통과(연결하지 않은 이름의 전체 폭 배치 2개, 2560×1440의 상세 두 열 1개, 목록 데이터 분리 1개 추가). 캡처는 1920×1080, 2560×1440, 1440×900, 1536×864, 390×844에서 가로 넘침이 없다.

### Phase 7 보고서와 JSON 내보내기 검토 결과와 결함 수정 (2026-09-27)

- 검토 결과: 커밋 e69b622 기준으로 보고서와 JSON 내보내기(7-4, 7-5)를 검토했다. 먼저 실제 기준정보로 만든 31개 시나리오에서 보고서, JSON 파일, 요약·조합·개요 유스케이스의 계산 실행 ID와 금액(비용 값 1,779개)이 모두 같았으므로, 성공 기준 '인쇄용 보고서와 JSON 내보내기의 금액은 화면과 같은 계산 실행 ID를 가진다'를 충족한다. 반면 확신도 80 이상인 결함 4건과 확인 항목 10건을 찾았다.
- 결함 D1(인쇄한 표의 금액 잘림): 원화 표시와 기간별 예산을 함께 사용하면 기간별 비용 표가 8열이 되고, 인쇄 본문 폭(687px)을 22px 넘어 '예산 대비' 열의 금액 뒷자리가 인쇄되지 않았다. 따라서 8열 표는 화면과 인쇄 모두에서 글자를 12px(머리글 11px)로, 셀 여백을 5px로 줄였고, 인쇄할 때는 표 영역이 내용을 자르지 않게 했다. 화면의 보고서 용지도 인쇄와 폭이 같으므로 1920×1080에서도 가로 스크롤 없이 모든 열을 표시한다. 또한 기간별 예산(300만·600만·900만 USD)과 원화 표시로 화면과 인쇄 매체의 넘침을 확인하는 E2E를 추가했고, 같은 조건으로 만든 A4 PDF 4쪽의 글자 오른쪽 끝은 최대 195.83mm로 본문 경계(196mm) 안에 있다.
- 결함 D2(불러오기 기능이 없는데 있는 것처럼 적은 설명): 금액 근거 보완 커밋(5e92e8a)에서 결과 문서 주석과 7-4 기록을 고쳤다. 이번에는 시나리오 입력(`scenario`) 속성의 주석에 입력 형식을 그대로 따른다는 설명을 추가했다(확인 항목 C7 포함).
- 결함 D3(금액 표기 경계): 전체 금액 형식이 절댓값 0.9995 이상 1 미만의 금액을 '$1.0'으로 표기했다. 따라서 유효숫자 형식은 절댓값 0.9995 미만에만 적용하고, 이 경계의 금액은 '$1.00', '₩1.00'으로 표기한다.
- 결함 D4(사유 중복): 기준안 대비 차이를 산정하지 못하면 핵심 지표가 '미산정(단가 없음: GPU 단가)(단가 없음)'처럼 사유를 두 번 표기했다. 따라서 차이를 산정하지 못하면 차이의 상태와 사유만 표기하고, 예산 대비 차이는 전망 금액 대신 예산 금액만 덧붙인다('미산정(단가 없음: GPU 단가), 예산 $40,000').
- 확인 항목 반영(9건): 먼저 가정 표는 선택 조합이나 기준안 금액을 산정하지 못해 우열을 판단할 수 없으면 '결론 유지'나 '없음' 대신 '판단할 수 없음'을 표시한다(C1). 이 규칙은 공통 함수(`assumptionDecisionOf`)로 요약 화면과 보고서에 함께 적용했다. 다음으로 테스트는 시나리오가 바뀐 뒤 새 보고서가 도착할 때까지 이전 보고서를 숨기는지(C2), 문서의 절 제목 순서가 목차와 같은지(C3) 확인하며, 검토에서 생존한 변이 U19와 U23에서 각각 1개가 실패한다. 또한 보고서가 아닌 화면을 인쇄하면 문맥 막대의 계산 기록을 첫 쪽 위에 인쇄하고 작업 버튼은 인쇄하지 않으며, 보고서는 같은 정보를 문서에 기록하므로 문맥 막대를 인쇄하지 않는다(C4). 그리고 폭 1024px 미만에서는 목차로 이동한 절 제목을 화면 위쪽 16px 아래에 표시하고(C5), 인쇄 E2E가 배경 인쇄 요청(`print-color-adjust: exact`)을 확인하며(C6), 7-5의 폭 설명을 실제 기준(보고서 화면 영역 1110px, 화면 폭 약 1366px)으로 고쳤다(C9). 마지막으로 고정한 보고서 작업 영역은 화면보다 길면 높이를 제한하고 영역 안에서 스크롤한다(C10).
- 반영하지 않은 확인 항목(C8): JSON 내보내기의 두 번 누름 방지는 파일을 만드는 동안(약 15ms)만 동작하므로, 사람이 두 번 누르면 같은 파일을 두 번 내려받는다. 같은 파일을 다시 내려받는 동작은 일반 파일 내려받기와 같고, 막을지는 제품에서 정할 사항이므로 계획 2B 3항(프로젝트·시나리오 관리와 계산 실행 기록 보존)에서 서버 저장과 함께 검토한다(재검토 C2 반영 후 정정). 또한 `@page` 여백(14mm)은 인쇄 매체 에뮬레이션이 적용하지 않으므로 E2E로 확인하지 않고, 위 PDF 측정(왼쪽 경계 14.02mm)으로 확인했다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 254개, 위반 0건), 단위·통합 테스트 1,927개 통과(구문 커버리지 98.74%, 분기 커버리지 91.71%, 가정 판단 함수 구문·분기 100%, 보고서 뷰 모델 구문 100%·분기 79.59%), `pnpm build`, E2E 144개 통과(보고서가 아닌 화면의 인쇄, 8열 표의 화면·인쇄 폭, 390×844 목차 이동, 1440×560 작업 영역 높이 4개 추가).

### Phase 7-6 보강 검토 결과와 결함 수정 (2026-09-27)

- 검토 결과: 커밋 e69b622 기준으로 7-6의 예외 처리와 가로 스크롤 영역의 키보드 초점을 검토했다. 먼저 `settle`을 적용한 위치 12곳은 유스케이스가 예외를 던져도 '계산하는 중'이나 '불러오는 중' 상태에 남지 않았다. 또한 표 영역과 차트 영역은 390×844, 1440×900, 1920×1080에서 내용이 넘치고 안쪽에 초점 요소가 없을 때만 초점 순서에 추가되었다. 반면 확신도 80 이상인 결함 3건과 확인 항목 10건을 찾았으며, 결함 3건은 모두 실행 동작이 아니라 테스트와 문서의 결함이다.
- 결함 반영: 먼저 D1(모델 목록 표 E2E가 표가 넘치지 않는 1440×900에서 실행됨)은 모델·가격 목록 검토 결함 수정 커밋(66ab689)에서 표가 넘치는 390×844로 옮겼다. 다음으로 D2(표 영역 목록의 '결론 조건')와 D3(새로 고침 안내의 적용 범위)는 7-6 절의 문장을 코드와 같게 고쳤다. 또한 D3의 첫째 수정 제안을 따라, 견적 방식 전환, CSV 내보내기, 저장 창의 목록은 UNEXPECTED_ERROR일 때 오류 코드 뒤에 새로 고침 안내를 덧붙인다(`withUnexpectedGuidance`). 모델·가격 목록은 66ab689에서 실패 사유를 함께 표시하도록 바꿨으므로 같은 안내를 표시한다.
- 확인 항목 반영(5건): 먼저 시나리오를 처음 불러오거나 기본 시나리오로 다시 시작하는 함수가 예외를 던지면, 시나리오 저장소가 UNEXPECTED_ERROR 오류 상태로 바꾼다(C1). 따라서 모든 화면이 '시나리오를 불러오는 중이다.'에 남지 않는다. 또한 시나리오를 사용하는 화면 5개(요약, 조합, 전환 지점, 실험, 보고서)는 '시나리오를 준비할 수 없다(UNEXPECTED_ERROR)'와 새로 고침 안내, '기본 시나리오로 시작' 버튼을 표시하고, 모델·가격 목록은 시나리오를 준비하지 못한 오류 상태에서도 기본 릴리스의 모델 목록을 표시한다(재검토 D3, 두 번째 재검토 문서 C3 반영 후 정정). 다음으로 초점을 가진 영역은 화면 확대·축소나 기기 회전으로 내용이 넘치지 않게 되어도 초점이 벗어날 때까지 초점 순서에 남긴다(C3). 또한 차트 영역의 이름은 표 보기에서 '… 표'로 바꿨다(C7). 그리고 처리량 측정 가져오기는 파일을 연달아 선택하면 먼저 선택한 파일의 늦게 도착한 결과를 무시하고, 파일을 읽지 못하면 새로 고침 대신 파일을 다시 선택하도록 안내한다(C9). 마지막으로 테스트 공백(C2)은 저장 후 목록 다시 읽기의 예외, 파일 읽기 실패, 차트 3개의 영역 이름, 영역 크기 변화 감지를 단위 테스트로 확인하고, 390×844의 가정 목록 표 영역과 전환 지점 차트의 표 보기 영역을 E2E로 확인한다.
- 반영하지 않은 확인 항목(5건): 먼저 계속 실패하는 다시 계산에서 조합, 전환 지점, 실험 화면이 같은 알림을 다시 추가하는 구조(C4)는 기존 실패 코드에도 있었다. 이 구조를 바꾸려면 화면 3개의 알림 구성을 함께 바꿔야 하므로, 요약 화면의 다시 계산 실패 표시 방식(C6, 흐림 표시 여부)과 함께 2B 계획을 작성할 때 화면 공통 항목으로 검토한다. 다음으로 조건 표와 모델 목록 표의 영역 적용은 효과가 없으나(C5), 공통 표 영역 구성 요소를 사용하므로 그대로 두고 7-6 절에 사실을 적었다. 또한 초점 요소 선택자의 이론적 반례(C8)는 현재 적용한 15곳의 모든 상태에서 선택자로 센 수와 실제로 초점을 받을 수 있는 요소 수가 같았으므로 바꾸지 않는다. 마지막으로 `settle`은 이미 만든 Promise만 받지만(C10), 현재 연결한 서비스 함수는 모두 Promise를 돌려주므로 동기 예외 경로가 없다. 따라서 동기 코드가 있는 서비스를 연결할 때 함수를 받는 형태로 바꾼다.
- 변이 확인: 이번 수정의 변이 13개(영역 크기 변화 감지 제거, 초점 유지 제거, 초점 이탈 후 재확인 제거, 새로 고침 안내 제거 3개, 불러오기 예외 처리 제거 2개, 파일 읽기 실패 구분 제거, 늦게 도착한 결과 버리기 제거, 차트 영역 이름 3개)를 하나씩 적용했고, 13개 모두 단위 테스트가 실패했다. 처음에는 초점 유지 제거 변이가 통과했다. 원인은 테스트가 같은 요소로 다시 그려 React가 영역을 다시 그리지 않은 것이므로, 영역 크기 변화 알림으로 확인하도록 테스트를 고쳤다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 254개, 위반 0건), 단위·통합 테스트 1,936개 통과(구문 커버리지 98.77%, 분기 커버리지 91.70%, 결과 도우미 `screen-result.ts` 구문·분기 100%, 시나리오 저장소 구문 100%·분기 97.67%), `pnpm build`, E2E 146개 통과(390×844의 가정 목록 표 영역과 전환 지점 차트의 표 보기 영역 2개 추가).

### Phase 7 수정 커밋 재검토와 금액 근거 검토 결과, 결함 수정 (2026-09-27)

- 검토 결과: 수정 커밋 3개(66ab689, 1d80ef1, 182285c)를 다시 검토하고, 금액 근거 보완 커밋(5e92e8a)을 처음 검토했다. 모델·가격 목록 수정(66ab689)과 보고서 수정(1d80ef1)에서 결함 1건씩, 7-6 보강 수정(182285c)에서 결함 3건, 금액 근거 보완(5e92e8a)에서 결함 5건을 찾았다. 반면 금액 대조는 모두 정상이었다. 예를 들어 실험 화면과 보고서 화면의 근거 버튼을 모두 열어 대조한 결과, 근거 창의 금액은 화면 금액과 같았고 차이는 금액마다 반올림한 최소 단위뿐이었다.
- 기준정보 문장(목록 D1, 보고서 D1, 근거 D3): 먼저 목록 원본 설명에 '워크북은 측정일을 기록하지 않는다'는 문장과, 비용 분석표의 설명(Cost Analysis!B18)이 기록한 제공 경로를 적었다. 또한 이 설명이 가리키는 3개 모델의 비용 분석표 단가 기록 비고에 NeoCloud API 단가라는 근거를 추가했으므로, 단가 기록 불일치 7개 중 DeepSeek‑V4‑Pro와 Llama 4 Maverick은 차이의 원인을, Nemotron 3 Ultra는 비용 분석표 단가가 다른 원인을 모델 상세에서 확인할 수 있다(두 번째 재검토 문서 C1 반영 후 정정). 다음으로 기준정보의 확인 사항 문장 '최적화 실험의'를 '비용 절감 실험의'로 고쳤다. 그리고 금지 표현이 화면 문구 밖에서 다시 들어오지 않도록, 목록 JSON, 릴리스 JSON, 보고서 읽기 모델을 금지 표현으로 검사하는 통합 테스트를 추가했다.
- 가동률로 환산한 처리량의 근거(근거 D1, C9): GPU 운영 조건 실험의 GPU 수 근거는 가동률로 환산한 처리량(예를 들어 2,400,000,000토큰)을 워크북 셀 'Infra TCO!AD49'의 원본 값처럼 표시했다. 따라서 도메인의 처리량에 환산 과정(`ThroughputScaling`)을 두고, 환산한 처리량은 원본 위치 없이 '계산값'으로, 환산 전 처리량과 기준 가동률은 원본 위치(Infra TCO!AD49)와, 목표 가동률은 '사용자 입력'과 함께 근거에 기록한다. 또한 여유율(Infra TCO!AE36)과 단위당 GPU 수(예를 들어 Infra TCO!X51)의 원본 위치를 근거에 연결하고, 실험에서 바꾼 여유율은 기준정보와 다른 값이면 '사용자 입력'으로 표시한다. 산식 설명에는 '환산 전 GPU당 월 처리량 × 목표 가동률 ÷ 기준 가동률'을 추가했다.
- 근거 창과 인쇄(근거 D2, D5, C4~C8): 먼저 근거 창을 연 채 브라우저 인쇄 명령을 실행해도 창과 배경을 인쇄하지 않는다(D2). 다음으로 실험 화면 근거 E2E는 약정 조건 실험의 GPU 단가 출처(온디맨드 Infra TCO!Y51, 기준 시나리오 Infra TCO!AA51)를 검사한다(D5). 또한 '모든 실험 적용' 지표의 근거 대상과 실험 근거 창의 계산 실행 ID를 단위 테스트로 확인한다(C4, C5). 그리고 모델 구성 실험으로 요청을 모두 나눠 토큰이 없는 업무에 대안 비용 전체를 배분하면, 배분 근거의 배분 기준을 '대안 비용 전체(대안을 선택한 유일한 업무이며 토큰이 없음)'로 표시한다(C6). 마지막으로 보고서의 기간별 비용 버튼 이름을 '선택 조합 기간별 비용 근거 보기'로 바꾸고(C7), 금액이 여러 개인 근거 창에는 금액마다 반올림하므로 합계와 최소 단위만큼 다를 수 있다고 안내한다(C8).
- 키보드 스크롤 영역(근거 D4, C1, 7-6 보강 C1, C2): 첫 열에만 버튼이 있는 표는 390×844에서 Tab 이동만으로 넘치는 열을 볼 수 없었다. 따라서 영역 규칙을 '넘치는 부분에 초점을 받을 요소가 없으면 영역 자체를 초점 순서에 추가한다'로 바꿨고, 모델 목록 표, 보고서의 업무별 선택 표, 업무별 실험 효과 표, 효과 차트의 표 보기가 390×844에서 초점을 받아 방향키로 스크롤한다. 또한 창이나 탭을 바꿔 페이지가 초점을 잃으면 초점이 남은 영역을 초점 순서에서 제외하지 않는다(7-6 보강 C1). 그리고 초점이 없는 영역이 창을 넓히자마자 영역 폭의 변화로 초점 순서에서 제외되는지 E2E로 확인하고, 먼저 선택한 파일을 늦게 읽지 못해도 나중 결과를 덮어쓰지 않는지 단위 테스트로 확인한다(7-6 보강 C2).
- 7-6 보강 결함(D1~D3): 견적 방식 전환 실패 문구는 짧은 문구도 1920×1080에서 문맥 막대를 56px에서 66px로 높였다. 따라서 작업 알림 상태를 문맥 막대가 가지게 하고, 전환 실패를 막대 아래의 작업 알림으로 표시하며, 다시 전환하면 이전 실패 알림을 삭제한다(D1). 다음으로 처리량 측정 가져오기는 파일을 읽은 뒤 파일 선택을 비우므로, 읽기에 실패하거나 파일을 고친 뒤 같은 파일을 다시 선택해도 다시 읽는다. E2E가 잘못된 파일을 고친 뒤 같은 경로로 다시 선택하는 흐름을 확인한다(D2). 또한 7-6 보강 절의 화면 목록 문장을 코드와 같게 고쳤다(D3).
- 목록 재검토 확인 항목(C1~C5): 모델 목록 표와 빈 목록 안내, 모델 상세 제목은 초점을 받아 스크롤할 때 고정한 문맥 막대 아래 16px에 위쪽 끝을 배치한다(C1). 또한 다시 불러오는 중에 필터를 바꾸면 결과가 와도 초점을 표로 옮기지 않는다(C4). 그리고 다시 불러오기에 성공한 뒤 필터를 바꾸면 초점이 필터 버튼에 남는지, 다시 불러온 결과가 빈 목록이면 빈 목록 안내로 초점을 옮기는지, 다시 불러오는 중에 필터를 바꾸면 초점을 옮기지 않는지 단위 테스트 3개로 확인한다(C2, C4). 그리고 모델 상세는 결과 영역이 아니라 상세 자체의 폭으로 두 열을 정하므로, 1280×800처럼 목록 아래의 전체 폭을 사용하는 상세도 두 열로 표시한다(C3). 마지막으로 원본 위치 열의 셀 범위가 두 줄로 나뉘지 않는지 E2E로 확인한다(C5).
- 보고서 재검토 확인 항목(C1, C3~C6): 부호가 있는 금액은 부호와 숫자를 같은 줄에 표시하고, 390×844 E2E가 음수 금액의 줄 수를 확인한다(C1). 또한 1440×560 E2E는 목차의 마지막 항목 전체가 작업 영역 안에 보이는지 확인하고(C3), 인쇄 E2E는 표 영역의 넘침 대신 표의 오른쪽 끝을 확인한다(C4). 그리고 요약 화면의 예산 대비 항목은 차이율을 산정하지 못하면 '예산 $40K · 단가 없음'처럼 예산과 사유를 나란히 표시한다(C5). 마지막으로 CSS 주석 3곳의 폭 설명을 '거의 같다(약 2px 좁다)'로 고쳤다(C6).
- 검증 중 추가로 고친 문제: 390×844의 근거 창은 값 열의 긴 숫자와 단위를 한 줄로 고정해, 출처 열의 셀 위치가 'TCO!AE3'과 '6'처럼 나뉘었다. 따라서 값 열은 숫자와 단위 사이에서만 줄을 바꾸고, E2E가 근거 창의 셀 위치가 두 줄로 나뉘지 않는지 확인한다. 또한 목록 다시 불러오기 E2E는 테스트가 끝난 뒤 처리 중인 요청 가로채기를 해제한다.
- 반영하지 않은 확인 항목: 먼저 근거 창 입력 이름의 기간 ID('기간 비용 (Y1)')와 업무 ID('토큰 (research)')를 표시 이름으로 바꾸려면 화면 5개의 근거 창에 이름표를 전달하고, 모델 구성 실험으로 나눈 요청의 ID도 처리해야 한다(근거 C10). 또한 행 머리글의 접근성 이름에 버튼 이름이 포함되는 문제(근거 C2)는 실제 화면 낭독기로 확인하지 못했다. 따라서 두 항목은 7-6 보강 검토의 C4, C6과 함께 2B 계획을 작성할 때 화면 공통 항목으로 검토한다. 다음으로 근거 창 절 금액의 줄인 표기(근거 C3)는 화면 전체의 금액 표기 규칙(유효숫자 3자리와 전체 금액 제목)을 따르므로 바꾸지 않았다. 그리고 인쇄 규칙 2개는 현재 데이터에서 동작이 같은 변이이고 `@page` 여백은 PDF 측정으로 확인했으므로(보고서 C7), 창 높이 약 600px의 작업 영역 스크롤은 목차 전체를 볼 수 있으므로(보고서 C8), 부하 상태의 단위 테스트 제한 시간 초과는 R-C9와 같은 종류이므로(7-6 보강 C3) 기록만 한다.
- 변이 확인: 새 단위 테스트의 변이 8개(결합 근거 대상, 근거 창의 계산 기록, 환산한 처리량의 원본 위치 유지, 환산 과정 누락, 바꾼 여유율의 원본 위치 유지, 배분 기준 유지, 같은 여유율의 사용자 입력 표시, 단위당 GPU 수의 원본 위치 누락)를 하나씩 적용했고, 8개 모두 단위 테스트가 실패했다. 또한 견적 방식 전환 알림, 같은 파일 다시 선택, 창 전환 시 영역 유지, 첫 열 버튼 표의 영역 규칙, 근거 창의 셀 위치 줄바꿈은 수정 전에 새 테스트가 실패하는 것을 확인한 뒤 고쳤다. 반면 인쇄 규칙은 인쇄 E2E가 인쇄 매체에서 근거 창의 배경이 표시되지 않는지(`display: none`) 확인한다.
- 품질 기준 결과: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`(모듈 254개, 위반 0건), 단위·통합 테스트 1,960개 통과(구문 커버리지 98.83%, 분기 커버리지 91.84%, GPU 수 산정 구문·분기 100%, 실험 도메인 구문 100%·분기 97.25%, 실험 유스케이스 구문 100%·분기 95.23%, 근거 창 구문 97.22%), `pnpm build`, E2E 155개 통과(목록 다시 불러오기 초점, 1280×800 상세 두 열, 음수 금액 한 줄, 인쇄 중 근거 창, 가동률 환산 근거, 390×844 근거 창 셀 위치, 같은 경로 파일 다시 선택, 넓힌 뒤 영역 제외, 첫 열 버튼 표의 영역 9개 추가). 캡처는 1920×1080, 2560×1440, 1440×900, 1536×864, 390×844에서 가로 넘침이 없다.

### Phase 7 두 번째 재검토 결과와 결함 수정 (2026-09-27)

- 검토 결과: 커밋 febe840을 금액 근거, 화면 동작, 기준정보 문장과 계획 문서의 3개 관점으로 다시 검토했다. 금액 근거 검토에서 결함 1건과 확인 항목 5건, 화면 동작 검토에서 결함 2건과 확인 항목 4건, 문서 검토에서 결함 1건과 확인 항목 9건을 찾았다. 반면 금액 대조는 모두 정상이었다. 예를 들어 GPU 운영 조건 8개 조합의 근거 절 72개를 독립 계산과 대조한 결과 불일치가 0건이었고, 근거 창을 연 채 인쇄한 PDF는 창을 닫은 PDF와 쪽수와 본문이 같았다.
- 처리량 곡선의 환산 전 처리량(근거 D1): 처리량 곡선과 응답 속도 목표가 있는 업무의 GPU 운영 조건 근거는 '환산 전 GPU당 월 처리량'에 그 업무에 적용하지 않은 기본 처리량(곡선의 가장 느린 측정점)을 표시했다. 따라서 근거 값으로 환산 산식을 다시 계산하면 표시한 처리량과 달랐다. 이제 환산 과정(`ThroughputScaling`)에 환산 전 곡선을 함께 기록하고, 곡선 경로의 GPU 수 근거는 업무마다 적용한 처리량의 환산 전 값('환산 전 GPU당 월 처리량 (업무)')을 원본 위치와 함께 기록한다. 예를 들어 검토에서 재현한 리서치·의사결정은 7,391,250,000 × 90% ÷ 75% = 8,869,500,000으로 근거 값만으로 다시 계산할 수 있다. 반면 GPU 수와 금액은 바뀌지 않는다.
- 배분 근거(근거 C1, C4): 토큰이 없는 업무에 대안 비용 전체를 배분한 절은 배분 근거의 산식 ID를 'shared.sole_workload_allocation'으로 바꾼다. 따라서 산식 설명도 '토큰 비중으로 나누지 않고 대안 비용 전체를 그 업무 금액으로 사용한다'로 표시해, 0 ÷ 0이 되는 토큰 비중 산식을 표시하지 않는다. 또한 배분 근거가 아닌 근거의 가정(예를 들어 GPU 수 근거의 처리량 출처)은 바꾸지 않는지 단위 테스트로 확인한다.
- 근거 창의 줄바꿈(근거 C2, C3, C5): 값 열의 `data-wrap` 속성과 숫자·단위 부분의 구조를 단위 테스트로 확인하고, 390×844 E2E가 숫자 부분과 단위 부분이 각각 한 줄인지 확인한다. 이 E2E는 줄바꿈 방지 규칙을 무력화한 측정에서 단위 '토큰/월'의 분리 6건을 찾았다. 반면 값 열의 `white-space: normal` 규칙은 Chromium 배치에 영향이 없고 Firefox와 Safari에서는 확인하지 못했으므로, `white-space: nowrap`이 `<wbr>`의 줄바꿈 위치를 차단하는 브라우저를 위한 규칙으로 유지한다. 또한 셀 위치 E2E의 제목을 검사 범위(공백 없는 '시트!셀' 부분)에 맞췄다.
- 키보드 스크롤 영역(화면 D1, 문서 C7): 1366×768 조합 화면의 조건 표는 마지막 입력 칸이 처음 보이는 폭을 약 13px 넘으므로 영역이 되지 않았고, 입력 칸으로 초점을 옮겨도 월 토큰 수요 3열이 보이지 않았다. 따라서 영역 규칙을 'Tab 이동으로 볼 수 있는 오른쪽 끝이 내용의 끝에 도달하지 않으면 영역에 초점을 준다'로 바꿨다. 새 규칙에서 Tab 이동으로 볼 수 있는 오른쪽 끝은 처음 보이는 폭과, 초점 요소가 있는 셀(셀이 없으면 요소)의 오른쪽 끝 중 가장 먼 위치다. 다음으로 좁은 입력 칸(화면 C4)을 적용한 뒤 해상도 7개와 화면 6개의 기본 상태에서 측정한 결과, 넘치는 요소 15개 중 영역 11개는 방향키로, 조합 표 4개는 안쪽 버튼으로 초점을 옮겨 내용의 끝까지 스크롤했다(남은 폭 최대 5px, 셀 간격, 세 번째 재검토 문서 D2와 네 번째 재검토 문서 C5 반영 후 정정). 또한 `ScrollRegion`의 설명 주석을 새 규칙으로 고쳤고, 1240×800과 1366×768 조건 표를 방향키로 끝까지 스크롤하는지 E2E로 확인한다(세 번째 재검토 화면 C1 반영 후 1240×800 추가).
- 모델 상세의 열 수(화면 D2): 창 폭 2820px 이상에서는 모델 상세의 격자가 3열 이상으로 나뉘어, 채널별 단가 열과 공통 지표 열이 앞의 2열만 사용하고 오른쪽 33~60%가 빈 공간으로 남았다. 원인은 머리가 첫 열부터 마지막 열까지 배치되어, auto-fit이 빈 열을 제거하지 않기 때문이다. 따라서 열의 최소 폭을 안쪽 폭의 절반에서 13px(열 간격의 절반 12px과 반올림 여유 1px)을 뺀 값 이상으로 설정해 열을 최대 2개로 제한하고, 적합한 용도와 주요 기능 목록에도 같은 열을 적용했다. 예를 들어 2880×1620은 703px 2열, 3840×2160은 1,183px 2열이 되었고, 2560×1440(543px 2열), 1280×800(481px 2열), 1920×1080(562px 1열)은 이전과 같다. 또한 2880×1620과 3840×2160에서 열이 2개이고 공통 지표 표가 안쪽 폭의 오른쪽 끝까지 표시되는지 E2E로 확인한다.
- 1440×900 조건 표의 넘침(화면 C4): 목표 해상도인 1440×900에서 조합 화면의 조건 표가 97px 넘쳐, 월 토큰 수요의 2년차와 3년차 열이 첫 화면에 보이지 않았다. 따라서 짧은 값을 입력하는 입력 칸(참여율, 1인당 일 요청 수, 배수, 월 근무일, 응답 속도 목표의 출력 토큰과 완료 시간)을 좁은 입력 칸(`data-size="compact"`, 최소 폭 44px, 좌우 여백 4px, 세 번째 재검토 화면 C2 반영 후 3px)으로 표시하고, 자릿수가 많은 요청당 입력·출력 토큰 수와 사용자 수는 기본 최소 폭(58px)을 유지했다. 그 결과 표의 최소 폭이 1,227px에서 1,115px로 줄어, 1440×900, 1536×864, 1920×1080, 2560×1440에서는 표가 넘치지 않고 입력 값도 잘리지 않는다. 다만 1440×900에서는 '1인당 일 요청 수' 열 제목이 3줄로 표시되고, 1366×768 이하에서는 표가 계속 넘치므로 키보드 스크롤 영역 항목에서 바꾼 규칙에 따라 영역에 초점을 주어 방향키로 스크롤한다(세 번째 재검토 문서 C3 반영 후 정정). 또한 좁은 입력 칸의 대상을 단위 테스트로, 해상도 4개의 넘침과 입력 값 잘림을 E2E로 확인한다.
- 초점을 받을 수 없는 요소(화면 C3): 영역 규칙은 비활성 요소(버튼, 입력, 선택 상자), tabindex가 음수인 요소, inert 안의 요소, 표시하지 않는 요소(visibility 속성과 접힌 details의 내용 포함)도 초점 요소로 계산했다. 따라서 초점을 받을 수 없는 요소가 넘치는 부분에 있으면, Tab으로 초점을 옮길 수 없는데도 영역에서 제외될 수 있었다. 이제 `tabbable`이 초점을 받을 수 없는 요소를 계산에서 제외하고, 표시 여부는 브라우저가 `checkVisibility`를 제공할 때만 확인한다. 반면 현재 화면에는 초점을 받을 수 없는 요소가 없으므로 영역 결정은 바뀌지 않으며, 단위 테스트 4개로 새 규칙을 확인한다.
- 테스트 보강(화면 C1): 먼저 영역 규칙의 세부 계산(스크롤 위치, 왼쪽 테두리 폭, 소수점 위치의 1px 허용)을 단위 테스트 3개로 확인한다. 다음으로 견적 방식 전환 실패 알림 뒤에 CSV 실패 알림을 표시하면, 다시 전환해도 CSV 실패 알림을 유지하는지(알림 번호가 같은 알림만 삭제하는지) 단위 테스트로 확인한다. 또한 보고서의 부호 있는 금액('-'와 '+')이 부호, 통화 기호, 숫자를 한 요소로 묶는지 단위 테스트로 확인한다.
- 값을 바꾼 상태의 조건 표 폭(자체 확인): 화면 C4를 확인하는 동안, 수요 가정을 바꾸면 입력 칸 옆에 되돌리기 버튼이 표시되어 해당 열이 28px(버튼 24px과 간격 4px) 넓어지는 것을 찾았다. 따라서 1440×900에서는 값 1개만 바꿔도 조건 표가 13px 넘쳤고, 한 업무의 수요 가정 5개를 모두 바꾸면 1440×900은 125px, 1920×1080은 5px 넘쳤다. 이제 되돌리기 버튼은 입력 칸 아래의 설명 줄에 기준값 설명과 함께 배치하고, 설명 줄은 줄바꿈을 허용하므로 열 폭을 늘리지 않는다. 그 결과 1440×900, 1536×864, 1920×1080, 2560×1440에서 값을 바꾼 6가지 상태(배수, 1인당 일 요청 수, 요청당 입력 토큰을 각각 바꾼 상태, 한 업무의 수요 가정 5개를 모두 바꾼 상태, 응답 속도 목표를 입력한 상태, 참여율을 소수로 입력한 상태) 모두 열 폭이 기본 상태와 같고 표가 넘치지 않는다. 또한 버튼의 위치를 단위 테스트로 확인하고, 수요 가정 5개를 바꾼 상태의 넘침과 버튼 위치를 1440×900과 1920×1080 E2E로 확인한다.
- 카드 안 문단의 글자 규칙(자체 확인): 되돌리기 버튼의 배치를 측정하는 동안, 카드의 기본 문단 규칙(`.card p`, 13.5px, 본문 색)이 카드 안 컴포넌트의 문단 클래스 규칙보다 특이도가 높아 우선 적용되는 것을 찾았다. 따라서 조건 표의 오류 문장은 오류 색(crit-ink) 대신 본문 색으로, 기준값 설명은 강조 색 대신 본문 색으로 표시되었고, 단가 조건 설명(11.5px), 조건 표 안내, 조합 표 안내, 숨긴 대안 알림(12px), 요약 화면의 민감도 차트 설명(12.5px)과 값(12px)도 13.5px로 표시되었다(세 번째 재검토 문서 C4와 네 번째 재검토 문서 C3 반영 후 정정). 이제 카드의 기본 문단 규칙을 `:where(.card) p`로 바꿔 특이도를 요소 선택자 수준으로 낮췄으므로, 문단 클래스 규칙이 우선 적용된다. 그 결과 화면 6개에서 문단 클래스 규칙이 다른 모듈의 규칙 때문에 적용되지 않는 경우는 0건이며, 같은 모듈 안에서 의도한 재정의 3건(단가 조건 설명의 색, 처리량 측정 가져오기 안내의 글자 크기와 색, 모델 목록 출처 설명의 바깥 여백)은 다른 모듈의 규칙이 아니므로 집계하지 않았다(네 번째 재검토 문서 C3 반영 후 정정). 또한 조합 화면의 오류, 기준값 설명, 조건 표 안내, 조합 표 안내와 요약 화면의 민감도 차트 설명의 글자 크기와 색을 E2E로 확인한다(세 번째 재검토 화면 C4 반영 후 숨긴 대안 알림, 단가 조건 설명, 민감도 차트 값, 클래스 없는 문단 추가).
- 기준정보 문장과 문서(문서 D1, C1~C7, C9): 먼저 Phase 7 설계 결정의 공급 채널 항목에서 제공 경로를 표시하는 위치를 실제 규칙으로 고쳤다(D1). 다음으로 수정 커밋 재검토 절의 불일치 원인 범위(C1)와 검토 대상 구분(C2), 7-6 보강 검토 절의 목록 오류 상태 조건(C3), 7-6 구현 절의 전환 실패 알림 8초 규칙(C4)을 고쳤다. 또한 기준정보 검사 문구 2개('…중 정확히 하나를 지정해야 한다')는 금지 표현을 포함했고, 번들 기준정보가 형식을 위반하면 빌드 오류(앱 시작 시점의 오류)로 표시된다. 따라서 화면 문구와 같은 규칙을 적용해 '…중 하나를 지정해야 하고, 둘을 함께 지정할 수 없다'로 바꾸고 통합 테스트로 확인한다(C5, 세 번째 재검토 문서 D1 반영 후 정정). 마지막으로 목록 원본 설명의 '다른 공개 가중치 모델은 개발사 API 단가'를 통합 테스트로 보호하고(C6), 수정 커밋 재검토 절의 '칸'과 고유어 동사를 문체 규칙에 맞게 고치고 결함 표기를 '목록 D1', '7-6 보강 D1'로 구분했다(C9, 세 번째 재검토 문서 C6 반영 후 줄 번호를 절 이름으로 정정).
- 반영하지 않은 확인 항목: 먼저 커밋 메시지 본문의 누락 항목(문서 C8)은 이미 만든 커밋을 바꾸지 않고, 계획 문서의 절에 기록한 내용으로 대신한다. 다음으로 모델 상세가 한 열인 1024~1197px에서 기록과 단가 사이 간격이 넓은 점(화면 C2)은 목표 해상도 밖의 설계 판단이므로, 두 열로 나누는 기준 폭(안쪽 폭 904px)을 유지한다. 따라서 두 항목은 코드를 바꾸지 않고 이 절에 기록한다.
- 변이 확인(첫 수정분): 새 테스트의 변이 15개를 하나씩 적용했다. 예를 들어 환산 전 곡선(기록 누락, 환산한 곡선 사용, 다시 만들지 않음, 기본값 기록, 원본 위치 누락 5개), 배분 근거(산식 ID 유지, 다른 근거 변경, 가정 중복, 배분 기준 유지 4개), 영역 규칙(요소 기준, 영역 밖 셀 사용, 처음 보이는 폭 제외, 이전 규칙 4개), 검사 문구의 금지 표현 1개, 390×844 근거 창의 줄바꿈 방지 규칙 1개(스타일 주입)를 모두 검출했다. 반면 배분 근거의 가정 교체 조건을 모든 가정으로 넓히는 변이는 배분 근거에 배분 기준 가정만 있으므로 동작이 같은 변이다. 다음으로 화면 검토 반영분의 변이 15개(영역 규칙의 세부 계산 4개, 초점 가능 여부 6개, 알림 번호 1개, '+' 금액 1개, 좁은 입력 칸의 대상 3개)도 모두 검출했다. 또한 새 E2E는 수정 전 빌드에서 1440×900 조건 표의 넘침 97px과, 2880×1620과 3840×2160 모델 상세의 3열과 5열을 검출했다.
- 변이 확인(자체 확인분): 자체 확인 반영분의 변이 3개(되돌리기 버튼을 입력 칸 옆으로 되돌림, 설명 줄의 줄바꿈 금지, 이전 카드 문단 규칙)를 모두 검출했다(CSS 변이 2개는 스타일 주입). 다만 처음에는 설명 줄의 줄바꿈 금지 변이가 통과했다. 원인은 설명 줄의 최소 폭을 0으로 설정해, 긴 설명이 열 폭을 늘리지 않고 옆 열로 넘쳐 보이는 구조였기 때문이다. 따라서 최소 폭 설정을 제거해 설명의 가장 긴 단어가 열 폭 계산에 반영되게 했다.
- 품질 결과: 운영 빌드(`pnpm build`, 화면 6개 모두 정적 렌더링) 뒤 단위·통합 테스트 1,979개와 E2E 166개가 모두 통과했고, 구문 커버리지는 98.83%, 분기 커버리지는 91.89%다. 또한 타입 검사, 린트, 형식 검사, 의존성 규칙 검사(모듈 254개)를 통과했다. 그리고 해상도 5개(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)와 화면 6개의 캡처 30개는 가로 넘침이 0px이다. 마지막으로 해상도 7개(앞의 5개와 1366×768, 1280×800)와 화면 6개의 기본 상태에서 넘치는 영역 15개(영역 11개, 조합 표 4개)는 모두 키보드로 내용의 끝까지 스크롤했다(세 번째 재검토 문서 C7 반영 후 측정 조건 추가).

### Phase 7 세 번째 재검토 결과와 수정 (2026-09-27)

- 검토 결과: 커밋 292d577과 22573c0을 금액 근거, 화면 동작, 계획 문서와 주석의 3개 관점으로 다시 검토했다. 금액 근거 검토는 결함 없이 확인 항목 3건을 찾았고, 화면 동작 검토는 결함 1건과 확인 항목 4건, 문서 검토는 결함 3건과 확인 항목 7건을 찾았다. 반면 두 커밋이 바꾼 화면 동작은 목표 해상도에서 설명대로 동작했다. 예를 들어 1440×900, 1536×864, 1920×1080, 2560×1440에서 값을 바꾼 10가지 상태의 조건 표는 넘치지 않았고, 영역 규칙은 기본 상태 42개, 상태 변화 150개, 창 폭 변경 486단계에서 규칙과 다른 결정이 0건이었다.
- 390×844의 페이지 가로 넘침(화면 D1): 390×844에서 수요 가정 값을 바꾸면, 기준값 설명 안의 화면 낭독기용 문구(`.srOnly`, 절대 위치)가 조건 표 영역의 잘림을 벗어나 페이지 전체가 가로로 최대 485px 넘쳤다. 원인은 표 영역(`.tableWrap`)에 위치 기준이 없어, 문구의 위치 기준이 초기 포함 블록이 되었다는 점이다. 따라서 표 영역을 위치 기준(`position: relative`)으로 지정해 문구가 표 영역 안에서 잘리게 했고, 390×844, 768×1024, 1024×768에서 수요 가정 5개를 바꿔도 페이지가 가로로 넘치지 않고 조건 표만 표 영역 안에서 스크롤하는지 E2E로 확인한다. 또한 새 E2E는 수정 전 빌드에서 3개 해상도의 넘침(예를 들어 1024×768 49px)을 검출했다. 반면 다른 컴포넌트의 `.srOnly`는 스크롤 영역 밖에 있거나 표의 왼쪽 위에 배치되는 표 제목(caption)이므로 같은 문제가 없다.
- 영역 규칙의 E2E(화면 C1, 문서 D3): 조건 표의 영역 E2E는 1366×768에서만 실행했으므로, 영역 규칙을 이전 규칙으로 되돌린 빌드 변이(B9)도 통과했다. 원인은 좁은 입력 칸을 적용한 뒤 1366×768에서는 마지막 입력 칸이 처음 보이는 폭 안에 있어, 이전 규칙으로도 영역이 된다는 점이다. 따라서 마지막 입력 칸이 처음 보이는 폭의 경계를 넘어 일부만 보이는 1240×800 E2E를 추가했고, 영역에 초점을 준 뒤 페이지의 세로 스크롤이 끝날 때까지 기다린 다음 방향키를 누른다. 또한 E2E 주석에서 현재 넘침과 다른 폭(약 155px)을 삭제했다. 그 결과 B9 빌드 변이에서 1240×800 E2E는 실패하고 1366×768 E2E는 통과한다.
- 좁은 입력 칸의 값 잘림(화면 C2): 표가 최소 폭으로 배치되어 좁은 입력 칸이 모두 최소 폭(44px)인 해상도(1366×768, 1280×800, 390×844)와, 표의 여유 폭 15px을 열에 배분해 좁은 입력 칸이 대부분 약 45px인 1440×900에서, 좁은 입력 칸은 '응답 출력 토큰'의 12000, 32000 같은 5자리 값의 끝을 1~2px 잘랐다(네 번째 재검토 문서 D1 반영 후 정정). 따라서 좁은 입력 칸의 좌우 여백을 4px에서 3px로 줄였고, 입력 칸의 바깥 폭(최소 44px)은 같으므로 표의 최소 폭(1,115px)과 1440×900에서 넘치지 않는 배치를 유지하면서 5자 값이 잘리지 않는다(맑은 고딕 13px 기준 여유 0.19px). 반면 소수점이 있는 6자 값(예를 들어 123.45, 12.345)은 1~3px, 6자리 정수(예를 들어 100000)는 5.6~7.0px 잘린다(네 번째 재검토 화면 D1과 문서 D1 반영 후 정정). 따라서 6자 이상 값까지 표시하려면 입력 칸을 넓혀야 하지만, 입력 칸을 넓히면 1440×900에서 표가 넘치므로 잘림을 허용하고, 네 번째 재검토에서 잘린 값을 말줄임표로 표시하도록 바꿨다(네 번째 재검토 문서 C1 반영 후 정정). 또한 1366×768과 1440×900에서 좁은 입력 칸의 항목 6가지에 5자 값을 하나씩 입력할 때마다 잘림이 없는지 E2E로 확인한다(네 번째 재검토 화면 C1 반영 후 1366×768과 월 근무일 추가).
- 조합 표 안내의 폭(화면 C3): 카드 안 문단의 글자 규칙을 바꾼 뒤 숨긴 대안 알림이 12px로 작아져, 1920×1080에서 알림이 안내와 같은 줄에 배치되고 안내는 기준 폭 420px, 5줄로 좁아졌다. 따라서 안내의 기준 폭을 640px로 늘려, 알림과 같은 줄에 배치하면 안내가 640px보다 좁아지는 화면에서는 알림을 다음 줄에 배치한다. 그 결과 1920×1080에서 안내는 1,108px 폭 2줄이 되었고, 도구 줄 높이는 99px에서 65px로 줄었다(네 번째 재검토 문서 C6 반영 후 반올림 정정). 반면 2560×1440과 3840×2160은 알림을 안내와 같은 줄에 배치하는 이전 배치와 같고, 1024×768에서는 안내가 확인란 아래 줄로 이동한다(도구 줄 103px에서 106px). 또한 1920×1080과 2560×1440에서 안내의 폭이 640px 이상이고 3줄 이하인지 E2E로 확인한다(네 번째 재검토 화면 C2 반영 후 기준 폭 720px, 2160×1215 추가).
- 카드 문단의 테스트 보강(화면 C4): 카드의 기본 문단 규칙(`:where(.card) p`)을 삭제한 빌드 변이(B6)는 E2E 166개를 모두 통과했다. 따라서 결론이 달라지는 조건 카드의 클래스 없는 문단이 기본 규칙(13.5px, 줄 높이 1.6, 바깥 여백 0, 본문 색)으로 표시되는지 E2E로 확인하고, 새 E2E는 B6 빌드 변이에서 실패한다. 또한 숨긴 대안 알림(12px), 단가 조건 설명(11.5px, muted), 민감도 차트 값(12px)의 글자 크기와 색도 E2E로 확인한다. 그리고 되돌리기 버튼을 설명 뒤로 옮기는 단위 변이(C7)를 검출하도록, 버튼이 설명 앞에 있는지 단위 테스트로 확인한다. 반면 생존한 단위 변이 U12(`checkVisibilityCSS` 누락)는 Chromium 121 이후 동작이 같고, U13(`th` 셀 제외)은 현재 화면의 행 제목 셀에 있는 초점 요소가 모두 처음 보이는 폭 안에 있어 결과가 같으므로 기록만 한다.
- 금액 근거의 확인 항목(근거 C1~C3): 먼저 좌석형 대안을 단독으로 선택한 업무의 사용자 수가 0명이면, 좌석 비용 배분 근거의 산식('shared.user_share_allocation')과 배분 기준(사용자 수 비중)을 바꾸지 않는지 단위 테스트로 확인했다(C1). 다만 좌석형 배분 근거를 유지한 판단은 사용자 수가 0명이면 좌석 수가 0석이므로 금액이 $0이라는 전제에 근거했고, 좌석형 대안에 반복 비용이 있으면 전제가 성립하지 않으므로 네 번째 재검토에서 별도 규칙으로 바꿨다(네 번째 재검토 근거 C1 반영 후 정정). 다음으로 390×844 근거 창 E2E는 검사한 셀 위치와 숫자·단위 부분이 0개이면 실패하므로, 값 열의 `data-wrap` 속성을 제거한 빌드 변이(B3)를 검출한다(C2). 마지막으로 곡선 경로의 필요 GPU 수 산식 설명에 '따라서 업무마다 GPU당 월 처리량 = 환산 전 GPU당 월 처리량 × 목표 가동률 ÷ 기준 가동률이다.'를 추가하고, 두 경로의 산식 설명을 단위 테스트로 확인한다(C3).
- 문서와 주석(문서 D1~D3, C1~C7): 먼저 기준정보 검사 문구가 표시되는 경로를 계획 문서와 통합 테스트 주석에서 '번들 기준정보가 형식을 위반할 때의 빌드 오류'로 고쳤다(D1). 다음으로 두 번째 재검토 절의 넘치는 요소 수를 15개(영역 11개)로 고쳤고(D2), D3은 영역 규칙의 E2E 항목에 적은 대로 E2E 주석에서 넘치는 폭을 삭제했다. 또한 문체 규칙과 다른 표현(C1, C2)을 코드 주석(5개 파일), 테스트 이름과 주석(5개 파일, 네 번째 재검토 문서 C2 반영 후 정정), 계획 문서에서 고쳤다. 예를 들어 '두다', '지우다', '재다'는 '배치하다', '삭제하다', '측정하다'로, 셀을 뜻하는 '칸'은 '셀'이나 '열'로 바꿨고, 주석의 설명 범위(C5)는 '비활성 요소(버튼, 입력, 선택 상자)', '요청당 입력·출력 토큰 수', '버튼 폭과 간격만큼(28px)'처럼 코드와 같게 고쳤다. 마지막으로 C3, C4, C6, C7은 두 번째 재검토 절의 해당 문장을 고쳐 반영했다.
- 반영하지 않은 확인 항목: 먼저 문서 C4와 C1 중 커밋 메시지에 관한 부분(누락 항목과, 22573c0과 292d577의 표현)은 이미 만든 커밋을 바꾸지 않고, 이전 문서 C8과 같이 계획 문서의 기록으로 대신한다. 다음으로 화면 C4 중 값을 바꾼 행의 높이(1920×1080 88.4px, 1440×900 이하 최대 104.5px)는 되돌리기 버튼을 설명 줄에 배치해 열 폭을 늘리지 않는 설계의 결과이므로, 높이를 확인하는 테스트는 추가하지 않고 표의 넘침과 버튼 위치를 E2E로 확인한다(네 번째 재검토 문서 C4 반영 후 문서 C1의 커밋 메시지와 행 높이 추가). 또한 화면 검토가 측정하지 않은 빌드 변이 B8(`calc(50% - 12px)`)은 두 열의 합이 안쪽 폭과 같아지는 값이므로 소수점 반올림에 따라 한 열이 될 수 있다. 반면 현재 규칙(13px)은 반올림 여유 1px을 포함하고 2700~3840px의 측정에서 항상 2열이었으므로 바꾸지 않는다. 따라서 세 항목은 코드를 바꾸지 않고 기록만 한다.
- 변이 확인: 이번 수정의 변이 9개를 확인했다. 먼저 표 영역의 위치 기준 제거, 좁은 입력 칸 좌우 여백 4px, 안내 기준 폭 420px은 수정 전 빌드에서 새 E2E가 실패하는 것을 확인했다(D1의 3개 해상도, C2, C3의 1920×1080). 다음으로 빌드 변이 B9(이전 영역 규칙), B6(카드의 기본 문단 규칙 삭제), B3(값 열의 `data-wrap` 제거)은 작업 트리를 복사한 운영 빌드에서 새 E2E가 실패했다. 또한 단위 변이 U16(좌석형 배분 근거에 새 산식 적용)과 C7(되돌리기 버튼을 설명 뒤로 이동)은 새 단위 테스트가 실패했고, 산식 설명 문장은 추가하기 전에 새 단위 테스트가 실패하는 것을 확인했다.
- 품질 결과: 운영 빌드(`pnpm build`, 화면 6개 모두 정적 렌더링) 뒤 단위·통합 테스트 1,981개(산식 설명과 좌석형 배분 근거 2개 추가)와 E2E 174개(페이지 넘침 3개, 1240×800 영역 1개, 5자 값 1개, 조합 표 안내 2개, 클래스 없는 카드 문단 1개 추가)가 모두 통과했다. 또한 구문 커버리지는 98.83%, 분기 커버리지는 91.89%이고, 타입 검사, 린트, 형식 검사, 의존성 규칙 검사(모듈 254개)를 통과했다. 그리고 해상도 5개(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)와 화면 6개의 캡처 30개는 가로 넘침이 0px이고, 해상도 7개(앞의 5개와 1366×768, 1280×800)와 화면 6개의 기본 상태에서 넘치는 요소 15개(영역 11개, 조합 표 4개)는 모두 키보드로 내용의 끝까지 스크롤했다. 마지막으로 390×844, 768×1024, 1024×768에서 수요 가정 5개를 바꾼 상태의 캡처는 페이지를 가로로 스크롤할 수 없다.

### Phase 7 네 번째 재검토 결과와 수정 (2026-09-27)

- 검토 결과: 커밋 28cd3f1을 금액 근거, 화면 동작, 계획 문서와 주석의 3개 관점으로 다시 검토했다. 금액 근거 검토는 결함 없이 확인 항목 3건을 찾았고, 화면 동작 검토는 결함 1건과 확인 항목 2건, 문서 검토는 결함 2건과 확인 항목 8건을 찾았다. 반면 세 번째 재검토에서 바꾼 화면 동작과 계산 결과는 설명과 같았다(다섯 번째 재검토 문서 C5 반영 후 정정). 예를 들어 조건 표의 편집 상태 10가지와 해상도 9개를 조합한 90회 측정에서 페이지 가로 넘침은 0px이었고, 유스케이스 탐침(변형 27개, 금액 값 19,263개)의 결과는 수정 전 커밋(22573c0)과 같았다.
- 잘린 값의 표시(화면 D1, 문서 D1, C1, C8): 좁은 입력 칸은 '응답 출력 토큰'의 유효 최댓값 100000을 1366×768 이하에서 6.97px, 1440×900에서 5.64px 잘랐고, 숫자 1자의 폭이 7.16px(맑은 고딕 13px)이므로, 초점이 없는 입력 칸은 100000을 '10000'처럼 표시했다. 따라서 조건 표의 모든 입력 칸에 말줄임표(`text-overflow: ellipsis`)를 적용해, 초점이 없는 입력 칸은 값이 잘린 사실을 표시하고(예를 들어 1366×768에서 100000은 '100…', 여섯 번째 재검토에서 내용 폭을 41px로 늘린 뒤에는 '1000…'), 1366×768에서 100000과 요청당 입력 토큰 1234567을 입력하고, 초점을 해제하면, 두 입력 칸이 잘리고, 말줄임표 규칙이 적용되는지 E2E로 확인한다(다섯 번째 재검토 문서 C4, 여덟 번째 재검토 문서 C2, C7 반영 후 정정). 반면 초점이 있는 입력 칸에는 브라우저가 말줄임표를 표시하지 않고, 값은 말줄임표 규칙과 관계없는 텍스트 입력 칸의 기본 동작으로 표시된다. 예를 들어 Tab으로 초점을 옮기면, 브라우저가 값 전체를 선택하고, 값의 앞부분을 표시하며(100000은 '10000', 여섯 번째 재검토 뒤에는 마지막 숫자의 일부만 가려진 '100000'), End 키나 방향키로 캐럿을 옮기면, 캐럿 위치까지 스크롤한다(다섯 번째 재검토 화면 C1, 여섯 번째 재검토 문서 C2, 일곱 번째 재검토 문서 C1, 여덟 번째 재검토 문서 C7 반영 후 정정). 또한 '응답 출력 토큰'만 기본 입력 칸으로 넓히는 방법은 1440×900에서 표의 여유가 1px로 줄어들므로, 선택하지 않았고, 세 번째 재검토 절의 잘림 폭, 초점 동작의 설명, CSS 주석의 글꼴별 여유(C8)를 측정값에 맞게 고쳤다(다섯 번째 재검토에서 최소 폭을 45px로, 여섯 번째 재검토에서 47px로 바꾸며, CSS 주석을 다시 고침).
- 5자 값 E2E의 해상도(화면 C1, 문서 D1): 5자 값 E2E는 1440×900에서만 실행했으므로, 좁은 입력 칸의 최소 폭을 43px로 줄여 최소 폭인 입력 칸의 5자리 값이 0.81px 잘리는 빌드 변이(M9)도 통과했다. 원인은 1440×900의 조건 표가 최소 폭보다 15px 넓고, 브라우저가 여유 폭을 모든 열에 배분해 좁은 입력 칸이 모두 최소 폭보다 넓게(약 45.3~47.3px) 배치된다는 점이다(다섯 번째 재검토 문서 D1과 화면 C3 반영 후 정정). 따라서 좁은 입력 칸이 대부분 최소 폭인 1366×768에서도 같은 E2E를 실행하고, '1인당 일 요청 수'의 값을 150.5에서 글자 폭이 더 넓은 5자리 정수 12000으로 바꾸고, '월 근무일'에 22.75를 추가한다(다섯 번째 재검토 문서 C1 반영 후 정정). 또한 E2E 이름에서 '조건 표가 최소 폭이어도'를 삭제하고, E2E 주석과 세 번째 재검토 절의 해상도 설명을 실제 조건으로 고쳤다. 그 결과 M9 빌드 변이에서 1366×768 E2E는 실패하고, 1440×900 E2E는 통과한다.
- 조합 표 안내의 줄 수(화면 C2): 기준 폭이 640px이면 확인란 옆 폭이 좁은 1,088~1,104px와, 알림이 안내와 같은 줄에 배치되는 창 폭(기본 상태 2,144~2,176px, 숨긴 대안 5개 2,224~2,256px, 6개 2,368~2,400px)에서 안내가 642~681px 폭 4줄이었다(16px 간격 측정, 다섯 번째 재검토 문서 검토의 2px 간격 측정에서는 1,078~1,118px, 기본 상태 2,140~2,182px, 숨긴 대안 5개 2,224~2,264px, 6개 2,360~2,400px에서 640.4~682.4px 폭 4줄). 측정한 결과 안내는 폭이 684px 이상이면 3줄 이하이므로(맑은 고딕 12px), 글꼴 차이의 여유를 더해 기준 폭을 720px로 늘렸다. 그 결과 창 폭 1,024~3,840px(16px 간격 177개와 1,366px의 178단계)와 상태 7가지의 1,246회 측정에서 안내는 모두 3줄 이하이고 페이지 가로 넘침은 0px이며, 목표 해상도 4개의 배치는 이전과 같다(다섯 번째 재검토 문서 D3 반영 후 정정). 반면 1,088~1,152px(2px 간격 측정에서는 1,078~1,156px)에서는 안내가 확인란 아래 줄로 이동해 도구 줄이 최대 22px 높아지고, 안내가 4줄이던 창 폭보다 조금 넓은 폭(예를 들어 기본 상태 2,192~2,208px, 2px 간격 측정에서는 2,184~2,218px)에서는 알림이 다음 줄로 이동해 도구 줄이 4px 높아진다(다섯 번째 재검토 문서 C5, C6 반영 후 정정). 또한 기준 폭 640px에서 안내가 4줄이 되는 2160×1215를 E2E에 추가했고, 1920×1080, 2160×1215, 2560×1440에서 안내의 폭이 720px 이상이고 3줄 이하인지 확인한다.
- 좌석형 대안의 배분 근거(근거 C1, C3): 세 번째 재검토에서는 사용자 수가 0명이면 좌석 수가 0석이므로 금액이 $0이라는 전제로, 좌석형 대안을 단독으로 선택한 사용자 0명 업무의 배분 근거를 사용자 수 비중 배분으로 유지했다. 반면 좌석형 대안에 반복 비용이 있으면 그 업무의 금액은 반복 비용 전체(예를 들어 월 100달러이면 연 1,200달러)이고, 사용자 수 비중(0 ÷ 0)으로는 금액을 다시 계산할 수 없다. 현재 번들 기준정보의 좌석형 대안에는 반복 비용이 없지만, 기준정보 검사는 좌석형 대안의 반복 비용을 허용한다. 따라서 대안 비용 전체를 업무 금액으로 사용한 좌석형 배분 근거는 산식 ID를 'shared.sole_workload_seat_allocation'으로, 배분 기준을 '대안 비용 전체(대안을 선택한 유일한 업무이며 사용자가 없음)'로 바꾸고, 산식 설명은 '사용자 수 비중으로 나누지 않고 대안 비용 전체를 그 업무 금액으로 사용한다'로 표시한다. 또한 반복 비용이 없는 좌석형 대안($0)과 월 100달러 반복 비용이 있는 좌석형 대안($1,200, 배분 전 총액 1,200)에서 산식 ID와 배분 기준 1개를 단위 테스트로 확인하고(C1, C3), 필요 GPU 수 산식의 단위 테스트는 근거 창의 행 이름(`EVIDENCE_INPUT_LABELS`)으로 기대 문장을 구성한다(C3).
- 문서와 이름(문서 D2, C2~C7): 먼저 카드 문단 E2E의 이름에 세 번째 재검토에서 추가한 확인 대상(단가 조건 설명, 숨긴 대안 알림)을 적었다(D2). 다음으로 세 번째 재검토 절에서 테스트 파일 수와 D3 설명(C2, C5), 반영하지 않은 항목의 사유(C4), 도구 줄 높이의 반올림(C6)을 고쳤다. 또한 두 번째 재검토 절의 카드 안 문단의 글자 규칙 항목에서 '숨긴 대안 안내'를 '숨긴 대안 알림'으로 통일하고, 같은 모듈의 의도한 재정의 3건을 집계하지 않은 기준을 적었다(C3). 마지막으로 문체 규칙과 다른 표현(C5)을 계획 문서, E2E 주석(2개 파일), `scroll-region.tsx`의 선택자 주석에서 고쳤고, `waitForScrollEnd` 주석은 원인을 단정하지 않고 관찰한 지연(약 0.8초 뒤 한 번에 반영)과 기다리는 조건을 적도록 고쳤다(C7).
- 반영하지 않은 확인 항목: 곡선 경로의 적용 처리량이 산식 설명으로 계산한 값과 소수점 이하 12번째 자리에서 1만큼 다를 수 있다는 근거 C2는, 환산한 측정점으로 보간한 뒤 반올림하는 연산 순서에서 생기는 차이다. 차이는 GPU 1대의 월 처리량에서 10⁻¹²토큰이고, GPU 수와 금액에는 영향이 없다. 또한 단일 처리량 경로도 나누어떨어지지 않는 값은 소수점 이하 12자리에서 반올림한 값을 표시한다. 따라서 계산 코드와 산식 설명을 바꾸지 않고 기록만 한다.
- 변이 확인: 이번 수정의 변이 10개를 확인했다. 먼저 작업 트리를 복사한 운영 빌드에 빌드 변이 3개(좁은 입력 칸 최소 폭 43px, 말줄임표 삭제, 안내 기준 폭 640px)를 적용하면, 각각 1366×768 5자 값 E2E, 말줄임표 E2E, 2160×1215 조합 표 안내 E2E가 실패했다. 반면 각 변이 빌드에서 1440×900 5자 값 E2E와 1920×1080, 2560×1440 조합 표 안내 E2E는 통과했으므로, 새로 추가한 해상도가 변이를 검출한다. 다음으로 단위 변이 7개(좌석형 규칙 미적용, 토큰 비중 규칙 적용, 배분 기준 유지, 배분 기준 중복, 산식 이름 삭제, 배분 기준 이름 삭제, 근거 창 행 이름 변경)는 새 단위 테스트가 모두 검출했다.
- 품질 결과: 운영 빌드(`pnpm build`, 화면 6개 모두 정적 렌더링) 뒤 단위·통합 테스트 1,982개(좌석형 반복 비용 1개 추가)와 E2E 177개(1366×768 5자 값, 말줄임표, 2160×1215 조합 표 안내 각 1개 추가)가 모두 통과했다. 또한 구문 커버리지는 98.83%, 분기 커버리지는 91.89%이고, 타입 검사, 린트, 형식 검사, 의존성 규칙 검사(모듈 254개)를 통과했다. 그리고 해상도 5개(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)와 화면 6개의 캡처 30개는 가로 넘침이 0px이고, 해상도 7개(앞의 5개와 1366×768, 1280×800)와 화면 6개의 기본 상태에서 넘치는 요소 15개(영역 11개, 조합 표 4개)는 모두 키보드로 내용의 끝까지 스크롤했다.

### Phase 7 다섯 번째 재검토 결과와 수정 (2026-09-27)

- 검토 결과: 커밋 75dcb16을 금액 근거, 화면 동작, 계획 문서와 주석의 3개 관점으로 다시 검토했다. 금액 근거 검토는 결함 없이 확인 항목 4건을 찾았고, 화면 동작 검토는 결함 없이 확인 항목 3건을, 문서 검토는 결함 3건과 확인 항목 6건을 찾았다. 반면 네 번째 재검토에서 바꾼 좌석형 배분 근거, 말줄임표, 조합 표 안내의 기준 폭은 설명과 같았다. 예를 들어 좌석형 탐침 34가지(금액 값 13,833개)에서 수정 전 커밋(28cd3f1)과 다른 값은 좌석형 배분 근거 50개의 산식 ID와 배분 기준뿐이었고, 조합 표 안내는 창 폭 330단계와 상태 7가지의 2,310회 측정에서 모두 3줄 이하였다.
- 단독 업무 배분 규칙의 위치(근거 C2): 네 번째 재검토까지 대안 비용 전체를 업무 금액으로 사용하는 규칙은 비용 절감 실험 유스케이스에만 있었으므로, 같은 기준 시나리오의 업무 금액이 비용 절감 실험 화면과 조합 셀, 보고서, JSON, CSV에서 달랐다. 예를 들어 번들 기준정보에서 리서치·의사결정의 1년차 참여율을 0%로 입력하고, On-premise GPU · A100(연 반복 비용 364,000달러)을 선택하면, 조합 셀과 JSON의 업무 누적 금액은 $1,424,000이었다. 반면 비용 절감 실험 화면은 $1.79M이었다. 또한 JSON의 업무 누적 금액 합계(2,484,750.944)는 선택 조합의 누적 금액(2,848,750.944)보다 364,000달러 작았다. 따라서 규칙을 계산 엔진의 공유 비용 배분(`allocateSharedCost`)으로 옮겨, 배분 기준 값의 합계가 0이고, 대안을 선택한 업무가 하나이면, 배분 전 총액 전체를 대안을 선택한 업무에 배분하고, 근거에 단독 업무 규칙을 기록한다(토큰 비중 배분은 'shared.sole_workload_allocation'과 'sole_workload', 사용자 수 비중 배분은 'shared.sole_workload_seat_allocation'과 'sole_workload_without_users', 일곱 번째 재검토 문서 C1, C2 반영 후 정정).
- 공동 선택의 균등 배분(근거 C2, 문서 C3): 대안을 선택한 업무가 여럿이고 배분 기준 값의 합계가 0이면, 계산 엔진은 업무 금액을 적용 불가로 처리했고, 비용 절감 실험은 미산정으로 표시했다. 따라서 배분하지 않은 비용은 어느 업무 금액에도 없어 업무별 금액의 합이 대안 합계와 달랐고, 두 업무가 선택한 대안의 요청을 모델 구성 실험으로 모두 나누면 두 업무의 실험 금액이 미산정이 되었다. 이번 수정은 대안을 선택한 업무가 여럿이고 배분 기준 값의 합계가 0이면, 배분 전 총액을 대안을 선택한 업무 수로 똑같이 나누고(반올림 차이는 첫 업무에 더함), 근거에 균등 배분 규칙을 기록한다(토큰 비중 배분은 'shared.equal_workload_allocation'과 'equal_workloads', 사용자 수 비중 배분은 'shared.equal_workload_seat_allocation'과 'equal_workloads_without_users'). 그 결과 배분 전 총액이 적용 불가가 아니면 배분 합계는 항상 배분 전 총액과 같으므로, 산식 설명의 '배분 합계는 배분 전 총액과 같다'가 모든 경우에 성립한다. 반면 배분 전 총액이 적용 불가이면(고정비가 없는 API 대안) 배분할 비용이 없으므로, 규칙을 적용하지 않는다.
- 삭제한 코드와 경로별 결과(근거 C4, 문서 D2, C3): 계산 엔진이 모든 경로의 업무 금액을 정하므로, 조합 계산의 적용 불가 처리(`unallocated`)와 비용 절감 실험 유스케이스의 금액·근거 변환 코드(`Attribution`, `attributionOf`, `SOLE_WORKLOAD_BASES`, `soleWorkloadBasis`), DTO 상수 4개를 삭제했다. 따라서 다섯 번째 재검토가 지적한 `Attribution` 주석(근거 C4, 문서 D2)과 `attributionOf` 주석(문서 C3)도 함께 삭제되었다. 또한 3100 서버의 운영 빌드에서 리서치·의사결정의 1년차 참여율 0% 예는 조합 셀 $1,788,000, 보고서 행 $364,000, $596,000, $828,000, $1,788,000, JSON 업무 누적 금액 1,788,000, 비용 절감 실험 $1.79M으로 같고, JSON의 업무 누적 금액 합계는 선택 조합의 누적 금액과 같다. 그리고 리서치·의사결정과 데이터 분석이 On-premise GPU · A100을 함께 선택하고 두 업무의 1년차 참여율이 0%이면, 조합 셀 근거 창, 보고서 행, JSON, 비용 절감 실험 근거 창에서 두 업무의 1년차 금액은 모두 $182,000이고, 두 근거 창은 균등 배분 규칙을 표시하며, JSON의 업무 누적 금액 합계(3,082,231.424)는 선택 조합의 누적 금액과 같다. 마지막으로 이 변경은 이전 커밋 fac3aa5에서 비용 절감 실험에만 적용한 규칙을 모든 경로에 적용하며, 결론 판단(`evaluateDecisionGate`)이 사용하는 업무 누적 금액도 같은 규칙을 따른다.
- 배분 규칙의 테스트(근거 C1, C3): 계산 엔진 테스트는 단독 업무(토큰, 좌석형, 미산정 총액, 적용 불가 총액)와 공동 선택(토큰, 좌석형, 반올림 차이, 미산정 총액, 적용 불가 총액)의 금액과 근거를 확인하고, 모든 산식 ID가 근거에 나타나는지 확인하는 기존 테스트는 단독 업무와 균등 배분의 계산 4개도 확인한다(일곱 번째 재검토 문서 C1, 여덟 번째 재검토 문서 C2 반영 후 정정). 또한 사용량이 없는 업무가 고정비가 있는 대안을 선택할 때, 조합 계산, 조합 화면 유스케이스, JSON 테스트는 단독 선택과 공동 선택에서, CSV 테스트는 공동 선택에서 업무별 금액의 합이 대안이나 선택 조합의 금액과 같은지 확인한다. 반면 비용 절감 실험 테스트는 업무별 차이의 합이 실험의 전체 차이와 같은지 확인한다(여섯 번째 재검토 문서 C6 반영 후 정정). 그리고 좌석형 대안을 선택한 사용자 3명 업무($2,700)가 사용자 수 비중 배분의 산식과 배분 기준을 유지하는지 확인하므로(근거 C1), 사용자 수 비중 배분에 항상 단독 업무 규칙을 기록하는 변이(이전 검토의 U5)를 검출한다. 마지막으로 새 산식 설명과 배분 기준 이름은 문장 전체를 비교하므로(근거 C3), 산식 설명의 주어를 바꾸는 변이(이전 검토의 W1)를 검출한다.
- 좁은 입력 칸의 최소 폭(화면 C2): 숫자 폭이 맑은 고딕보다 넓은 글꼴(Noto Sans KR, Arial)에서 최소 폭 44px인 좁은 입력 칸은 5자리 값을 '327…'처럼 표시했다. 따라서 최소 폭을 45px로 늘려 내용 폭을 37px로 만들었고(여섯 번째 재검토에서 최소 폭 47px, 좌우 여백 2px로 다시 바꿈), 내용 폭은 13px 5자리 값의 글자 폭(맑은 고딕 35.81px, Noto Sans KR 36.08px, Arial 36.16px)보다 넓다. 그 결과 조건 표의 최소 폭은 약 1,123px(이전 1,115px)이고, 1440×900에서 표의 여유 폭은 약 7px이며, 좁은 입력 칸은 약 45.6~46.6px이다. 또한 1366×768에서 좁은 입력 칸의 내용 폭이 37px 이상인지 E2E로 확인한다. 최소 폭을 44px로 되돌린 빌드 변이에서 새 E2E는 실패하고(내용 폭 36px), 기존 5자 값 E2E 2개는 통과했다.
- 초점이 있는 입력 칸의 표시(화면 C1): Tab으로 초점을 옮기면 브라우저가 값 전체를 선택하고 값의 앞부분을 표시하므로, 100000은 말줄임표 없이 '10000'으로 보인다(여섯 번째 재검토 뒤에는 마지막 숫자의 일부만 가려진 '100000', 아홉 번째 재검토 문서 C1 반영 후 추가). 따라서 CSS 주석과 네 번째 재검토 절의 설명을 실제 동작으로 고쳤다(End 키나 방향키로 캐럿을 옮기면 캐럿 위치까지 스크롤한다). 반면 입력 칸을 넓히는 방법은 반영하지 않았고, 사유는 반영하지 않은 확인 항목에 적었다.
- 문서(문서 D1, D3, C1, C2, C4~C6): 먼저 네 번째 재검토 절에서 1440×900의 좁은 입력 칸 폭(여유 폭을 모든 열에 배분, 약 45.3~47.3px, D1과 화면 C3), 창 폭 단계 수(16px 간격 177개와 1,366px, D3), '1인당 일 요청 수'의 값 교체(150.5에서 12000, C1), 말줄임표 E2E의 확인 방식(C4), 측정 간격(16px 간격 측정과 2px 간격 범위, C6)을 고쳤다. 다음으로 5자 값 E2E와 말줄임표 E2E의 주석을 실제 조건과 내용 폭 기준의 비교로 고쳤다(D1, C2). 또한 문체 규칙과 다른 표현(C5)을 고쳤다. 예를 들어 '초점을 둔'은 '초점이 있는'으로, '바꾼 동작은 설명대로 동작했다'는 '바꾼 화면 동작과 계산 결과는 설명과 같았다'로, '같은 빌드에서'는 '각 변이 빌드에서'로 바꿨다. 그리고 DTO 상수 주석의 인과 설명은 상수와 함께 삭제했고, 계산 엔진의 상수 주석에 배분 기준별 규칙을 적었다.
- 반영하지 않은 확인 항목: 먼저 화면 C1의 Tab 초점 표시는 유지한다. 좁은 입력 칸에는 6자 이상의 값(예를 들어 100000, 123.45)을 입력할 수 있지만, 좁은 입력 칸을 6자 값의 폭으로 넓히면 1440×900에서 조건 표가 넘치기 때문이다. 대신 초점이 없는 입력 칸은 말줄임표로 잘린 사실을 표시하고, End 키나 방향키로 값의 끝을 확인할 수 있다. 다음으로 화면 검토의 빌드 변이 N6(직원 수 입력 칸의 말줄임표 제외)은 132px 입력 칸이 17자리 이상의 값에서만 잘리므로, N7(안내 기준 폭 680px)은 안내가 4줄이 되는 창 폭이 상태마다 1~2단계(2~4px)뿐이므로, E2E를 추가하지 않고 기록만 한다. 또한 커밋 75dcb16의 메시지 표현(문서 C1, C5)은 이미 만든 커밋이므로, 바꾸지 않고 이 절의 기록으로 대신한다.
- 변이 확인: 작업 트리를 복사한 사본에서 배분 규칙의 단위 변이 15개를 하나씩 적용하고 단위·통합 테스트 1,998개를 실행했다. 단독 업무 규칙의 변이 7개(규칙 미적용, 공동 선택에 적용, 표준 근거 유지, $0 배분, 적용 불가 총액에 적용, 사용자 수 비중 배분에 항상 기록, 좌석형에 토큰 규칙 기록), 균등 배분 규칙의 변이 6개(총액 중복 배분, 표준 근거 기록, 단독 업무 근거 기록, 좌석형에 토큰 규칙 기록, 적용 불가 처리, 원래 배분 기준 값 사용), 산식 설명의 변이 2개(좌석형 단독 업무 설명의 주어, 균등 배분 설명)는 모두 새 테스트가 검출했고(변이마다 1~11개 실패), 변이가 없는 사본은 1,998개가 모두 통과했다. 또한 빌드 변이 1개(좁은 입력 칸 최소 폭 44px)는 좁은 입력 칸의 최소 폭 항목과 같이 새 E2E가 검출했다.
- 품질 결과: 운영 빌드(`pnpm build`, 화면 6개 모두 정적 렌더링) 뒤 단위·통합 테스트 1,998개(16개 추가)와 E2E 178개(좁은 입력 칸 내용 폭 1개 추가)가 모두 통과했다. 또한 구문 커버리지는 98.81%, 분기 커버리지는 91.85%이고, 타입 검사, 린트, 형식 검사, 의존성 규칙 검사(모듈 254개)를 통과했다. 그리고 해상도 5개(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)와 화면 6개의 캡처 30개는 가로 넘침이 0px이고, 해상도 7개(앞의 5개와 1366×768, 1280×800)와 화면 6개의 기본 상태에서 넘치는 요소 15개(영역 11개, 조합 표 4개)는 모두 키보드로 내용의 끝까지 스크롤했다.

### Phase 7 여섯 번째 재검토 결과와 수정 (2026-09-27)

- 검토 결과: 커밋 83a1d87을 금액 근거, 화면 동작, 계획 문서와 주석의 3개 관점으로 다시 검토했다. 금액 근거 검토는 결함 1건과 확인 항목 3건을, 화면 동작 검토는 결함 없이 확인 항목 3건을, 문서 검토는 결함 3건과 확인 항목 6건을 찾았다(일곱 번째 재검토 문서 D2 반영 후 정정). 반면 다섯 번째 재검토에서 계산 엔진으로 옮긴 배분 규칙은 모든 경로에서 금액과 근거가 맞았다. 예를 들어 유스케이스 탐침의 대안 기간 3,640개(단독 업무 규칙 209개, 균등 배분 규칙 108개, 표준 배분 3,323개)가 규칙과 식에 맞았고, 수정 전 커밋(75dcb16)과 달라진 값 14,374개는 모두 단독 업무 규칙이나 균등 배분 규칙을 사용하는 값이었으며, 결론 문장, 합계, 민감도, 전환 지점, 예산, 단위 비용의 차이는 0건이었다. 또한 화면 동작 검토의 해상도 7개와 편집 상태 9가지의 63회 측정에서 5자 값은 잘리지 않았고, 페이지 가로 넘침은 0px이었다.
- 배분값 설명(근거 D1): 조합 셀의 '배분값' 설명은 대안 종류만으로 정해졌으므로, 단독 업무 규칙이나 균등 배분 규칙으로 계산한 셀에도 '토큰 비중으로 배분한 값'이나 '사용자 수 비중으로 배분한 값'을 표시했다. 예를 들어 사용자 0명 업무 2개가 Claude Team Standard를 선택하면, 셀의 설명은 사용자 수 비중 배분이고, 같은 셀의 근거 창은 균등 배분 규칙이었다. 또한 셀의 금액은 여러 기간의 누적이고, 기간마다 배분 규칙이 다를 수 있으므로(예를 들어 1년차 균등 배분, 2년차 토큰 비중 배분), 설명 1개로 셀의 배분 방법을 적을 수 없다. 따라서 설명은 배분 방법을 적지 않고, 금액 근거를 안내하도록 바꿨다('공유 GPU 비용을 업무별로 배분한 값이다. 배분 방법은 금액 근거에서 확인할 수 있다', 좌석형 대안은 '좌석 비용을 업무별로 배분한 값이다. 배분 방법은 금액 근거에서 확인할 수 있다', 여덟 번째 재검토에서 'GPU 대안의 비용 전체', '좌석형 대안의 비용 전체'로 다시 바꿈, 아홉 번째 재검토 문서 C1 반영 후 추가). 그리고 토큰이 있는 GPU 셀, 토큰이 없는 업무 2개의 GPU 셀, 사용자가 없는 업무 2개의 좌석형 셀에서 근거의 산식 ID와 설명 문장을 단위 테스트로 확인한다.
- 일부 업무만 배분 기준 값이 0인 경우(근거 C1): 배분 기준 값이 하나라도 0이면 균등 배분을 적용하는 변이(V05)와, 일부만 0이면 0인 업무의 배분액을 적용 불가로 설정하는 변이(V06)는 단위·통합 테스트 1,998개를 모두 통과했다. 따라서 토큰 비중 배분([0, 3])과 사용자 수 비중 배분([0명, 3명])의 결과가 [$0(비중 0), 총액 전체(비중 1)]이고, 근거가 표준 산식과 배분 기준인지 확인하는 계산 엔진 테스트 2개를 추가했다. 또한 고정비가 있는 API 대안을 업무 2개가 함께 선택하고, 1개 업무만 수요가 0이면, 수요가 0인 업무의 금액이 $0(산정)이고, 배분 근거가 토큰 비중 배분이며, 업무 금액의 합이 기간 합계와 같은지 조합 계산 테스트로 확인한다. 그 결과 두 변이는 새 테스트 3개가 검출한다.
- 미산정 총액의 부분 금액(근거 C2): 배분 전 총액이 미산정이면, 비중 배분과 균등 배분은 산정한 부분 금액을 업무별로 나누지 않고, 미산정 사유만 전달한다. 반면 단독 업무 규칙은 총액 전체를 한 업무에 배분하므로, 산정한 부분 금액을 포함한 총액을 그대로 전달한다. 부분 금액을 업무별로 나누면, 기존 비중 배분의 결과도 바뀌므로, 이번 수정은 동작을 바꾸지 않고, 미산정 총액의 두 처리 방식을 `allocateSharedCost`의 주석에 적었다.
- 주석과 화면 문구(근거 C3, 문서 C4): 먼저 조합 계산의 주석 3곳(대안 기간 결과의 배분 필드, `buildDeploymentMix`, 좌석형 대안의 기간 계산)에 배분 기준 값의 합계가 0일 때의 규칙을 추가했다. 다음으로 `allocateSharedCost`와 배분 필드 주석의 '화면 표시용'과 '표시용이며 합계 계산에 사용하지 않는다'는, 배분액을 업무 금액의 계산에 사용하고, 대안 합계에는 사용하지 않는다는 문장으로 고쳤다. 또한 비용 절감 실험 유스케이스의 업무 기간 주석은 '업무에 배분한 금액'을 '계산 엔진이 산정한 업무 금액(직접 비용과 공유 비용 배분액의 합)'으로 고쳤다. 마지막으로 비용 절감 실험 업무별 표의 설명은 공유 비용의 범위와 균등 배분 규칙을 추가해 '여러 업무가 함께 쓰는 대안의 공유 비용(GPU 비용, API 고정비)은 업무별 토큰 비중으로 나누고, 대안을 선택한 업무에 토큰이 모두 없으면 업무 수로 똑같이 나눈다'로 바꿨고(일곱 번째 재검토에서 '함께 사용하는'과 'GPU 대안의 비용 전체, API 대안의 고정비'로 다시 바꿈), 문장 전체를 단위 테스트로 확인한다.
- 좁은 입력 칸과 셀 여백(화면 C1, C2, 문서 D3): 글꼴 목록의 첫 번째 글꼴인 Pretendard는 13px 5자리 값의 글자 폭이 39.94px이므로, 내용 폭 37px인 좁은 입력 칸은 Pretendard가 설치된 환경에서 5자리 값을 '327…'로 표시했다(화면 C1, 문서 D3). 또한 1440×900에서 조건 표의 여유 폭이 약 7px로 줄어, 세로 스크롤 막대가 본문 폭을 차지하는 환경에서는 기본 상태의 조건 표가 약 8px(15px 스크롤 막대) 또는 10px(17px 스크롤 막대) 넘쳤다(화면 C2, 일곱 번째 재검토 문서 D1 반영 후 정정). 따라서 좁은 입력 칸은 최소 폭 47px, 좌우 여백 2px(내용 폭 41px)로, 셀의 좌우 여백은 5px에서 4px로 바꿨다. 그 결과 조건 표의 최소 폭은 1,106.83px(이전 1,122.83px)이고, 1366×768에서 좁은 입력 칸은 47px(맑은 고딕 32768의 여유 5.19px), 1440×900에서는 약 49.3px이다. 또한 1440×900의 조건 표는 스크롤 막대가 없으면, 1,130px(여유 약 23px), 17px 스크롤 막대가 있으면, 1,113px(여유 약 6px)이며, 스크롤 막대의 유무와 관계없이 넘치지 않고, Pretendard를 적용한 해상도 7개에서도 5자리 값은 잘리지 않는다.
- E2E(화면 C2, C3): 5자 값 E2E의 잘림 확인은 정수로 반올림한 `scrollWidth`와 `clientWidth`를 비교했으므로, 1px 미만의 넘침을 발견하지 못했다(C3). 따라서 입력 칸과 같은 글꼴 속성(글꼴, 크기, 굵기, 숫자 모양, 자간)으로 측정한 값의 글자 폭을 입력 칸의 내용 폭과 비교하도록 바꿨다. 또한 좁은 입력 칸의 내용 폭 E2E는 기준을 37px에서 40px 이상으로 높였고, 스크롤 막대를 숨기지 않는 Playwright 프로젝트(`chromium-scrollbar`, `@scrollbar` 태그의 테스트만 실행)를 추가했다. `chromium-scrollbar` 프로젝트는 1440×900에서 17px 스크롤 막대를 적용하고, 기본 상태와 수요 가정 5개를 바꾼 상태의 조건 표가 넘치지 않는지 확인한다. 반면 창 폭을 17px 줄이는 방법은 1439px 이하에 적용하는 페이지 여백 규칙이 바뀌므로, 스크롤 막대가 있는 환경과 같지 않다.
- 문서(문서 D1, C1, C2, C5, C6): 먼저 모델 구성 실험 테스트 블록의 주석은 원래 대안을 선택한 업무가 하나이면 단독 업무 규칙을, 여럿이면 균등 배분 규칙을 적용한다고 고쳤다(D1). 다음으로 좁은 입력 칸 E2E의 주석은 측정한 글꼴 4개의 글자 폭을 적도록 다시 고쳤고(C1), 네 번째 재검토 절의 초점 동작 문장은 말줄임표를 표시하지 않는 사실과 텍스트 입력 칸의 기본 동작을 나누어 적었다(C2). 또한 문체 규칙과 다른 표현(C5)을 계획 문서(네 번째와 다섯 번째 재검토 절), 코드 주석 4개 파일(범위 밖 관찰의 `scroll-region.tsx` 포함), 테스트 주석 2개 파일에서 고쳤고, 조합 계산 테스트의 '인건비'는 화면 문구와 같은 '인력비'로 바꿨다. 마지막으로 다섯 번째 재검토 절의 테스트 요약은 경로마다 확인하는 불변식을 구분해 적었다(C6).
- 반영하지 않은 확인 항목: 먼저 커밋 83a1d87의 메시지 표현(문서 D2, C3, C5)은 이미 만든 커밋이므로, 바꾸지 않고, 여섯 번째 재검토 절의 기록으로 대신한다. 올바른 표현은 첫째 항목 '배분 기준 값의 합계가 0인 대안의 배분 규칙', 둘째 항목 '두 경우 모두 배분 전 총액 전체를 배분하므로, 업무별 금액의 합은 대안 합계와 같다', 다섯째 항목 '최소 폭을 45px로 늘려, 맑은 고딕, Noto Sans KR, Arial에서 5자리 값을 자르지 않는다. 또한 1366×768 E2E로 내용 폭을 확인한다', 여섯째 항목 '초점이 있는 입력 칸의 표시 설명'이고, 넷째 항목의 열거는 'A, B, C' 형식이다(일곱 번째 재검토 문서 C5 반영 후 정정). 다음으로 문서 검토의 범위 밖 관찰 중 CSV의 적용 불가 행 테스트는 추가하지 않는다. 현재 계산 규칙에서 선택한 대안의 업무 금액과 합계는 적용 불가가 되기 어렵고, `costColumns`의 적용 불가 분기는 금액 DTO의 상태 3가지를 모두 처리하기 위한 분기이기 때문이다. 또한 화면 문구와 CSS 주석에 남은 셀을 뜻하는 '칸'(예를 들어 조합 표의 우위 안내)은 별도 작업으로 한 번에 고친다.
- 변이 확인: 작업 트리를 복사한 사본에서 단위 변이 5개를 하나씩 적용하고, 단위·통합 테스트 2,004개를 실행했다. 일부만 0인 배분 기준 값의 변이 2개(V05, V06)는 새 테스트 3개가, 배분값 설명을 이전 문장으로 되돌린 변이 2개는 각각 테스트 2개가, 비용 절감 실험 설명을 이전 문장으로 되돌린 변이 1개는 문장 전체를 비교하는 테스트 1개가 검출했고, 변이가 없는 사본은 2,004개가 모두 통과했다. 또한 운영 빌드에 적용한 빌드 변이 3개는 새로 추가하거나 확인 방법을 바꾼 E2E가 검출했다(일곱 번째 재검토 문서 C6 반영 후 정정). 예를 들어 좁은 입력 칸의 글자 크기를 15px로 바꾸면(맑은 고딕 32768의 글자 폭 41.3px, 0.3px 잘림), 1366×768 5자 값 E2E가, 셀의 좌우 여백을 5px로 되돌리면, 1440×900 조건 표 E2E 2개(기본 상태, 수요 가정 5개를 바꾼 상태)와 스크롤 막대 E2E가, 좁은 입력 칸을 최소 폭 45px과 좌우 여백 3px로 되돌리면, 내용 폭 E2E가 실패했다.
- 품질 결과: 운영 빌드(`pnpm build`, 화면 6개 모두 정적 렌더링) 뒤 단위·통합 테스트 2,004개(6개 추가)와 E2E 179개(스크롤 막대 1개 추가)가 모두 통과했다. 또한 구문 커버리지는 98.81%, 분기 커버리지는 91.85%이고, 타입 검사, 린트, 형식 검사, 의존성 규칙 검사(모듈 254개)를 통과했다. 그리고 해상도 5개(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)와 화면 6개의 캡처 30개는 가로 넘침이 0px이고, 해상도 7개(캡처한 5개와 1366×768, 1280×800)와 화면 6개의 기본 상태에서 넘치는 요소 15개(영역 11개, 조합 표 4개)는 모두 키보드로 내용의 끝까지 스크롤했다.

### Phase 7 일곱 번째 재검토 결과와 수정 (2026-09-27)

- 검토 결과: 커밋 333ad65를 금액 근거, 화면 동작, 계획 문서와 주석의 3개 관점으로 다시 검토했다. 금액 근거 검토는 결함 없이 확인 항목 3건을, 화면 동작 검토는 결함 1건과 확인 항목 1건을, 문서 검토는 결함 6건과 확인 항목 6건을 찾았다. 반면 금액과 근거는 모든 화면과 내보내기 경로에서 계산 결과와 같았고, 조건 표의 배치는 여섯 번째 재검토 절의 측정값과 같았다. 예를 들어 조합 셀 338개에서 '배분값' 설명과 근거 창이 모순되는 셀은 0건이었고(배분값을 표시한 셀 154개, 기간 306개, 기간마다 배분 규칙이 다른 셀 32개), 탐침 7개의 결과 파일은 수정 전 커밋(83a1d87)과 SHA-256이 같았다. 또한 스크롤 막대 환경 3가지(숨김, 15px, 17px)에서 해상도 7개와 편집 상태 9가지를 측정한 결과(환경마다 63회), 5자 값은 잘리지 않았고, 페이지 가로 넘침은 0px이었다.
- 테스트 주석과 이름(화면 D1, 문서 D5, D6): 먼저 `conditionLayout` 위에 남은 이전 문서 주석 1줄을 삭제하고, 이전 주석의 설명(가로 넘침과 값이 잘린 입력 칸의 이름)을 새 문서 주석의 첫 문장으로 통합했다(화면 D1, 문서 D5). 다음으로 조합 계산 테스트 묶음에는 배분 기준 값의 합계가 0이 아닌 경우(일부 업무만 수요가 0)의 테스트도 있으므로, 묶음 이름을 '배분 기준 값의 합계가 0인 공유 비용'에서 '배분 기준 값이 0인 업무가 있는 공유 비용'으로 바꿨다(문서 D6). 또한 문서 주석과 묶음 이름의 수정은 테스트 동작을 바꾸지 않는다.
- CSS 주석(문서 D3, D4): 먼저 좁은 입력 칸의 주석은 좌우 여백을 줄여, 1440px 화면에서 월 토큰 수요 열까지 표시한다고 적었지만, 열 폭을 줄이는 규칙은 최소 너비이고, 좌우 여백은 열 폭을 바꾸지 않는다(D3). 따라서 주석을 '최소 너비를 기본 입력 칸(58px)보다 줄여, 1440px 화면에서도 월 토큰 수요 열까지 표시한다. 또한 좌우 여백을 2px로 줄여, 내용 폭을 늘린다'로 나누어 적었다. 다음으로 말줄임표 주석은 여섯 번째 재검토에서 내용 폭을 41px로 늘린 뒤에도 '100000은 10000처럼 보인다'고 적었다(D4). 화면 동작 검토의 측정에서 100000(글자 폭 42.97px)은 1366×768의 좁은 입력 칸(내용 폭 41px)에서 1.97px만 잘리므로, 주석을 '1366×768의 좁은 입력 칸에서 100000은 마지막 숫자가 일부 가려진다'로 고쳤다.
- 참여율 오류 문구(화면 C1): 참여율 오류 문구 '0%~100% 사이로 입력한다'의 끊을 수 없는 부분('0%~100%', 11.5px 글자 폭 52.64px)은 좁은 입력 칸(47px)보다 넓으므로, 오류가 있는 참여율 열마다 조건 표의 최소 폭이 5.64px 늘었다. 따라서 세로 스크롤 막대가 본문 폭을 차지하는 1440×900에서 서로 다른 참여율 열 2개와 3개에 오류가 있으면, 조건 표가 각각 3px, 9px(15px 스크롤 막대) 또는 5px, 11px(17px 스크롤 막대) 넘쳤다. 이번 수정은 문구를 '0~100% 사이로 입력한다'로 바꿔, 가장 넓은 끊을 수 없는 부분을 '입력한다'(46px)로 줄였다(여덟 번째 재검토 화면 D1, 문서 C1 반영 후 정정). 그 결과 참여율 오류가 0~3개인 조건 표의 최소 폭은 모두 1,106.83px이고, 스크롤 막대 E2E는 데이터 분석의 참여율 오류 3개를 표시한 상태에서도 조건 표가 넘치지 않는지 확인하며, CSS 주석은 보장하는 상태(기본 상태, 수요 가정을 바꾼 상태, 참여율 오류를 표시한 상태)를 적는다(여덟 번째 재검토 문서 D1 반영 후 수요 가정은 월 토큰 수요가 5자 이하로 표시되는 경우로 좁힘). 반면 오류 문구에 `overflow-wrap: anywhere`를 적용하는 방법은 넘침을 없애지만, '0%~100%'를 두 줄로 나누므로, 선택하지 않았다.
- 배분 경계의 테스트(근거 C1): 여섯 번째 재검토의 새 테스트는 배분 기준 값 [0, 3]과 API 대안만 확인했다. 따라서 0인 업무가 2개 이상이면 균등 배분을 적용하는 변이(V33), GPU 대안이나 좌석형 대안의 배분에서 0인 업무를 제외하는 변이(V36, V37), 근거 입력값에서 0인 업무를 제외하는 변이(V35), 미산정 총액에서 비중이 0인 업무에 $0을 배분하는 변이(V42)는 단위·통합 테스트 2,004개를 모두 통과했다. 이번 수정은 계산 엔진 테스트에 토큰 비중과 사용자 수 비중의 [0, 0, 3] 배분(결과 [$0, $0, 총액]과 근거 입력값 4개)과 미산정 총액의 [0, 3] 배분(두 업무 모두 같은 사유의 미산정, 부분 금액 없음)을 추가했다. 또한 조합 계산 테스트에 GPU 대안과 좌석형 대안을 두 업무가 함께 선택하고, 1개 업무만 수요나 사용자가 0인 경우를 추가해, 0인 업무도 산정한 금액 $0으로 업무 금액에 포함되고, 근거가 비중 배분인지 확인한다. 그 결과 5개 변이는 새 테스트가 모두 검출한다.
- 배분값의 표시 조건(근거 C2, 문서 C4): '배분값'은 GPU 대안과 좌석형 대안의 셀 중 누적 금액을 산정한 셀에만 표시되지만, 표시하지 않는 경우를 확인하는 테스트가 없어, API 셀에 배분값을 표시하는 변이(H4)와 금액 상태와 관계없이 표시하는 변이(H5)가 테스트를 통과했다. 따라서 API 대안의 셀과 누적 금액이 미산정인 GPU 셀에 배분값이 없는지 확인하는 단위 테스트 2개를 추가했다. 또한 `allocationHintOf`의 주석은 'API 대안은 배분하지 않는다'고 적었지만, 계산 엔진은 API 대안의 고정비를 토큰 비중으로 배분한다(문서 C4). 이번 수정은 주석에 API 대안의 셀 금액이 직접 산정한 토큰 비용과 고정비 배분액의 합이고, API 대안의 셀에는 배분값을 표시하지 않으며, 고정비의 배분 기준, 배분 전 총액, 업무별 토큰은 금액 근거에서 확인한다고 적었다(여덟 번째 재검토 근거 C4 반영 후 정정). 반면 고정비가 있는 API 대안의 셀에 배분값을 표시할지는, 번들 기준정보에 고정비가 있는 API 대안이 없으므로, 2B 계획 초안의 이월 항목 표(6단계)에 추가했다(여덟 번째 재검토 문서 C5 반영 후 정정).
- 비용 절감 실험 설명과 문체(근거 C3, 문서 C2): 먼저 업무별 표 설명의 '공유 비용(GPU 비용, API 고정비)'은 GPU 임대·구매 비용으로 읽을 수 있지만, 계산 엔진이 배분하는 금액에는 GPU 대안의 반복 비용(인력비, 소프트웨어, 시설, 유지보수)도 포함된다(근거 C3). 따라서 설명을 '여러 업무가 함께 사용하는 대안의 공유 비용(GPU 대안의 비용 전체, API 대안의 고정비)'으로 바꿨고, 단위 테스트는 설명 전체를 비교한다. 다음으로 문체 규칙과 다른 표현(문서 C2)을 고쳤다. 예를 들어 코드 주석, 테스트 이름과 주석, 계획 문서의 연결어미 뒤에 쉼표를 추가했고, '해당 업무'는 '대안을 선택한 업무'나 '원래 업무'로, '이 묶음'은 '스크롤 막대 환경의 조건 표 묶음'으로, '함께 쓰는'은 '함께 사용하는'으로 바꿨다. 또한 '배분값' 설명 2개는 둘째 문장에도 마침표를 추가했다.
- 계획 문서(문서 D1, D2, C1, C5, C6): 먼저 여섯 번째 재검토 절의 넘침 값을 '약 8px(15px 스크롤 막대) 또는 10px(17px 스크롤 막대)'로 고쳤고(D1), 이전 문서 검토의 결함 수를 3건으로 고치고, 좁은 입력 칸 항목에 문서 D3(Pretendard의 글자 폭)의 반영 기록을 추가했다(D2). 다음으로 네 번째와 다섯 번째 재검토 절에서 6~7문장이 된 문단 3개를 5문장으로 고쳤고, 네 번째 재검토 절의 초점 동작 예시에 '예를 들어'를 다시 추가했다(C1). 또한 83a1d87 메시지의 올바른 표현을 모두 적었고(C5), 빌드 변이를 검출한 E2E를 '새로 추가하거나 확인 방법을 바꾼 E2E'로 고치고, 셀 여백 변이에서 실패한 E2E에 1440×900 수요 가정 5개 E2E를 추가했다(C6).
- 반영하지 않은 확인 항목: 먼저 커밋 333ad65의 메시지 표현(문서 C2의 쉼표와 시제, C3)은 이미 만든 커밋이므로, 바꾸지 않고, 일곱 번째 재검토 절의 기록으로 대신한다. 올바른 표현은 넷째 항목 '조건 표 E2E는 글자 폭과 내용 폭을 비교해, 1px 미만의 잘림도 확인하고, 내용 폭 E2E의 기준을 40px로 높인다. 또한 새 E2E는 스크롤 막대를 숨기지 않는 Playwright 프로젝트에서 1440×900 조건 표를 확인한다'이고, 조합 셀 설명의 단위 테스트 3개도 적어야 한다. 또한 첫째 항목은 '적지 않고, 금액 근거를 안내한다'처럼 쉼표를 적고, 셋째와 다섯째 항목은 다른 항목과 같이 현재형('바꾼다', '추가한다')으로 적어야 한다.
- 이월 항목과 측정하지 않은 환경: 먼저 화면 동작 검토가 범위 밖에서 관찰한 '배분값' 설명의 접근성(설명을 title 속성으로만 제공해, 키보드, 터치, 화면 낭독기 사용자에게 전달되지 않음)은 83a1d87과 같은 구조이므로, 2B 계획 초안의 이월 항목 표(5단계)에 추가했다(여덟 번째 재검토 문서 C5 반영 후 정정). 다음으로 글꼴 목록에 없는 Verdana는 좁은 입력 칸이 최소 폭일 때 5자리 값을 0.33px 잘라 말줄임표로 표시한다. 반면 CSS 주석은 글자 폭을 측정한 글꼴 4개(맑은 고딕, Noto Sans KR, Arial, Pretendard)만 적으므로, 주석과 규칙을 바꾸지 않는다(여덟 번째 재검토 문서 D2 반영 후 정정). 마지막으로 글꼴 목록의 Apple SD Gothic Neo는 macOS 전용 글꼴이므로, Windows 검토 환경에서 측정하지 못했다.
- 변이 확인: 작업 트리를 복사한 사본에서 단위 변이 13개를 하나씩 적용하고, 단위·통합 테스트 2,011개를 실행했다. 배분 경계의 변이 6개(V05, V33, V35, V36, V37, V42)는 변이마다 1~8개, 배분값 표시와 설명의 변이 4개(API 셀 표시, 금액 상태와 관계없는 표시, GPU 셀에 좌석형 설명, 설명의 끝 마침표 삭제)는 1~2개, 문구의 변이 3개(실험 설명의 둘째 문장 삭제, 실험 설명을 333ad65의 문장으로 되돌림, 참여율 오류 문구를 이전 문구로 되돌림)는 1~2개의 테스트가 실패했고, 변이가 없는 사본은 2,011개가 모두 통과했다. 다만 첫 실행에서 실험 설명과 참여율 문구의 변이 2개는 동시에 실행한 빌드의 부하로 다른 화면 테스트 1개가 시간 초과로 더 실패했으므로, 두 변이만 다시 실행해 문구를 확인하는 테스트만 실패하는 것을 확인했다. 또한 수정 전 빌드(333ad65)에서 참여율 오류 3개를 추가한 스크롤 막대 E2E는 조건 표가 11px 넘쳐 실패했고, 수정 후 빌드에서는 통과했다.
- 품질 결과: 운영 빌드(`pnpm build`, 화면 6개 모두 정적 렌더링) 뒤 단위·통합 테스트 2,011개(7개 추가)와 E2E 179개(스크롤 막대 E2E에 참여율 오류 상태 추가)가 모두 통과했다. 또한 구문 커버리지는 98.81%, 분기 커버리지는 91.85%이고, 타입 검사, 린트, 형식 검사, 의존성 규칙 검사(모듈 254개)를 통과했다. 그리고 해상도 5개(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)와 화면 6개의 캡처 30개는 가로 넘침이 0px이고, 해상도 7개(캡처한 5개와 1366×768, 1280×800)와 화면 6개의 기본 상태에서 넘치는 요소 15개(영역 11개, 조합 표 4개)는 모두 키보드로 내용의 끝까지 스크롤했다.

### Phase 7 여덟 번째 재검토 결과와 수정 (2026-09-27)

- 검토 결과: 커밋 6ea3152를 금액 근거, 화면 동작, 계획 문서와 주석의 3개 관점으로 다시 검토했다. 금액 근거 검토는 결함 없이 확인 항목 4건을, 화면 동작 검토는 결함 1건과 확인 항목 1건을, 문서 검토는 결함 2건과 확인 항목 7건을 찾았다. 반면 금액과 근거는 모든 화면과 내보내기 경로에서 계산 결과와 같았고, 일곱 번째 재검토에서 추가한 테스트는 이전 검토의 생존 변이 8개를 모두 검출했다. 예를 들어 탐침 8개의 결과 파일은 수정 전 커밋(333ad65)과 SHA-256이 같았고, 조합 셀 494개에서 '배분값' 표시와 근거 창이 모순되는 셀은 0건이었다. 또한 화면 동작 검토의 오류 상태 19가지(참여율 오류 7가지, 다른 입력 오류 12가지)에서 조건 표의 최소 폭은 모두 1,106.83px이었고, 스크롤 막대 환경 3가지의 1440×900에서 조건 표는 넘치지 않았다.
- 오류 문구의 최소 폭(화면 D1, 문서 C1): 일곱 번째 재검토 절은 새 참여율 오류 문구의 끊을 수 없는 부분을 '0~100%'(43.02px)로 적었다. 반면 본문의 `word-break: keep-all` 규칙은 한글 어절도 나누지 않으므로, 오류 문구의 최소 폭은 가장 넓은 어절인 '입력한다'(맑은 고딕 11.5px에서 46px)의 폭이고, 좁은 입력 칸의 최소 폭(47px)과의 여유는 1px이다. 따라서 일곱 번째 재검토 절의 문장을 고치고, 좁은 입력 칸의 CSS 주석에 오류 문구의 최소 폭과, 최소 너비를 46px 미만으로 줄이면, 오류가 있는 열이 넓어진다는 조건을 적었다. 또한 화면 동작 검토의 측정에서 조건 표에 표시되는 오류 문구 9가지의 최소 폭은 모두 46px 이하였다.
- 수요 가정의 보장 범위(문서 D1, 화면 C1): CSS 주석과 일곱 번째 재검토 절은 수요 가정을 바꾼 상태의 조건 표가 17px 스크롤 막대의 1440×900에서 넘치지 않는다고 적었다. 반면 월 토큰 수요는 세 자리 유효숫자로 줄여 표시하므로, 약 1경 미만은 '7420T'처럼 5자 이하이고, 약 1경 이상은 '15,800T'처럼 7자 이상이다. 예를 들어 생산성·운영의 수요 가정 5개를 12000, 32768, 32768, 12.25, 22.75로 바꾸면, 3년차 월 토큰 수요가 '15,800T'로 표시되어, 조건 표가 17px 스크롤 막대에서 8px, 15px 스크롤 막대에서 6px 넘쳤다. 따라서 CSS 주석의 보장 범위를 월 토큰 수요가 5자 이하로 표시되는 수요 가정으로 좁히고, 7자 이상이면, 월 토큰 수요 열이 넓어져, 조건 표가 표 영역 안에서 가로로 스크롤한다고 적었다(아홉 번째 재검토 화면 C2 반영 후 '스크롤할 수 있다'로 바꿈). 또한 월 토큰 수요가 네 자리 T로 표시되는 큰 수요 가정(리서치·의사결정의 1인당 일 요청 수 99999, 배수 5)에서 조건 표가 넘치지 않는지 확인하는 스크롤 막대 E2E를 추가했다.
- 글꼴 목록의 기록(문서 D2): 일곱 번째 재검토 절은 CSS 주석이 '목록의 글꼴 4개(맑은 고딕, Noto Sans KR, Arial, Pretendard)'만 보장한다고 적었지만, 입력 칸의 글꼴 목록(Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif)에는 Arial이 없다. 따라서 문장을 '반면 CSS 주석은 글자 폭을 측정한 글꼴 4개(맑은 고딕, Noto Sans KR, Arial, Pretendard)만 적으므로, 주석과 규칙을 바꾸지 않는다'로 고쳤다(아홉 번째 재검토 문서 C3 반영 후 원문으로 정정). CSS 주석이 Arial을 적는 이유는, 다섯 번째 재검토에서 숫자 폭이 맑은 고딕보다 넓은 글꼴의 예로 Arial의 글자 폭을 측정했기 때문이다.
- 배분값의 표시와 설명(근거 C1, C3, C4, 문서 C4): 먼저 좌석형 셀의 누적 금액 상태와 관계없이 배분값을 표시하는 변이(H8), 확인된 부분 금액이 있는 미산정 셀에 표시하는 변이(H11), 고정비가 있는 API 셀에 표시하는 변이(H14)는 테스트를 모두 통과했다. 따라서 확인된 부분 금액이 있는 미산정 좌석형 셀과, 월 $500의 고정비가 있는 API 대안의 셀에 배분값이 없는지 확인하는 단위 테스트 2개를 추가했다(아홉 번째 재검토 근거 C1, C3 반영 후 표 기반 테스트로 확장). 다음으로 배분값 설명의 '공유 GPU 비용'과 '좌석 비용'은 대안의 반복 비용(예를 들어 인력비, 소프트웨어 비용)도 배분 대상이라는 사실을 드러내지 않으므로(근거 C3), 비용 절감 실험 설명과 같이 'GPU 대안의 비용 전체', '좌석형 대안의 비용 전체'로 바꿨다. 또한 근거 창은 고정비의 배분액을 금액으로 표시하지 않으므로, `allocationHintOf` 주석을 '고정비의 배분 기준, 배분 전 총액, 업무별 토큰은 금액 근거에서 확인한다'로 고쳤다(근거 C4). 마지막으로 테스트 묶음 이름을 'MixMatrix 배분값 표시와 설명'으로, 기존 API 셀의 테스트 이름을 '고정비가 없는 API 대안의 셀은 배분값을 표시하지 않는다'로 바꿨다(문서 C4).
- 미산정 총액의 사용자 수 비중(근거 C2): 미산정 총액의 [0, 3] 배분 테스트는 토큰 비중만 확인했으므로, 사용자 수 비중 배분에서만 비중이 0인 업무에 $0을 배분하는 변이(V44)가 테스트를 통과했다. 따라서 테스트를 토큰 비중과 사용자 수 비중의 두 경우로 바꿔(사용자 수 비중의 미산정 사유는 MISSING_PRICE), 두 배분 기준 모두 비중이 0인 업무가 같은 사유의 미산정인지 확인한다. 그 결과 V44와, 배분 기준과 관계없이 $0을 배분하는 V42는 새 테스트가 검출한다.
- 테스트 이름과 문체(문서 C2, C4, C6): 먼저 비용 절감 실험 화면의 설명 확인은 입력 칸 안내 테스트에서 분리해, '업무별 실험 효과 표는 금액 기준, 나눈 요청의 합산, 공유 비용의 배분 규칙을 설명한다' 테스트로 옮겼다. 다음으로 네 번째 재검토 절의 쉼표를 다시 추가하고, 다섯 번째 재검토 절의 시제를 현재형으로 맞췄으며, CSS 주석의 생략한 주어('브라우저가')를 채웠다. 또한 `mix.ts`의 업무 금액 주석은 업무 금액이 화면 표시 외에 결론 판단에도 사용되므로, '업무별 표시 금액'을 '업무별 금액'으로 고쳤다(문서 C6).
- 계획 문서의 기록(문서 C5, C7): 먼저 일곱 번째 재검토 절은 이월 항목 2건을 '2B 계획의 이월 항목'으로 기록했다고 적었지만, 2B 계획은 아직 저장소에 커밋하지 않은 초안이다. 따라서 문장을 '2B 계획 초안의 이월 항목 표에 추가했다'로 고쳤고, 초안은 2A 7단계를 main에 반영한 뒤 `docs/plans/PLAN_phase2b-platform.md`로 커밋한다. 다음으로 네 번째 재검토 절의 예시 값('100…', '10000')은 내용 폭이 36px인 시기의 표시이므로, 여섯 번째 재검토 뒤의 표시('1000…', 마지막 숫자의 일부만 가려진 '100000')를 괄호에 추가했다.
- 반영하지 않은 확인 항목: 먼저 커밋 6ea3152의 메시지 표현(화면 D1, 문서 C1, C2, C3)은 이미 만든 커밋이므로, 바꾸지 않고, 여덟 번째 재검토 절의 기록으로 대신한다. 올바른 표현은 첫째 항목 '참여율 오류 문구를 '0~100% 사이로 입력한다'로 바꿔, 가장 넓은 끊을 수 없는 부분('입력한다', 46px)을 좁은 입력 칸(47px)보다 좁게 만든다. 따라서 17px 스크롤 막대가 있는 1440×900에서 참여율 오류를 3개 표시해도, 조건 표가 넘치지 않는다'이다. 또한 다섯째 항목에는 셀 여백 주석의 보장 범위, 배분값 설명 2개의 마침표, 네 번째·다섯 번째·여섯 번째 재검토 절의 수정(넘침 값, 결함 수, 커밋 메시지 기록, 문단 길이)도 적어야 한다. 다음으로 셀을 뜻하는 '칸'을 '셀'로 바꾸는 별도 작업의 범위에는 화면 문구와 CSS 주석 외에 TypeScript 주석, 테스트 이름과 주석도 포함한다(문서 C6).
- 변이 확인: 작업 트리를 복사한 사본에서 단위 변이 8개를 하나씩 적용하고, 단위·통합 테스트 2,015개를 실행했다. 배분값 표시 조건의 변이 3개(H8, H11, H14)와 사용자 수 비중의 변이(V44)는 변이마다 새 테스트 1개가, 배분 기준과 관계없는 변이(V42)는 새 테스트 2개가 검출했다. 또한 배분값 설명을 6ea3152의 문장으로 되돌린 변이 2개는 각각 테스트 2개가, 비용 절감 실험 설명의 둘째 문장을 삭제한 변이는 분리한 설명 테스트 1개가 검출했고, 변이가 없는 사본은 2,015개가 모두 통과했다. 그리고 월 토큰 수요의 축약 표기에 항상 자릿수 구분 기호를 적용하는 빌드 변이(네 자리 T가 '7,420T'로 표시됨)는 새 스크롤 막대 E2E만 검출했고, 기존 스크롤 막대 E2E는 통과했다.
- 품질 결과: 운영 빌드(`pnpm build`, 화면 6개 모두 정적 렌더링) 뒤 단위·통합 테스트 2,015개(4개 추가)와 E2E 180개(스크롤 막대 E2E 1개 추가)가 모두 통과했다. 또한 구문 커버리지는 98.81%, 분기 커버리지는 91.85%이고, 타입 검사, 린트, 형식 검사, 의존성 규칙 검사(모듈 254개)를 통과했다. 그리고 해상도 5개(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)와 화면 6개의 캡처 30개는 가로 넘침이 0px이고, 해상도 7개(캡처한 5개와 1366×768, 1280×800)와 화면 6개의 기본 상태에서 넘치는 요소 15개(영역 11개, 조합 표 4개)는 모두 키보드로 내용의 끝까지 스크롤했다.

### Phase 7 아홉 번째 재검토 결과와 수정 (2026-09-27)

- 검토 결과: 커밋 9139c98을 금액 근거, 화면 동작, 계획 문서와 주석의 3개 관점으로 다시 검토했다. 금액 근거 검토는 결함 없이 확인 항목 3건을, 화면 동작 검토는 결함 1건과 확인 항목 3건을, 문서 검토는 결함 없이 확인 항목 4건을 찾았다. 반면 금액과 근거는 모든 화면과 내보내기 경로에서 계산 결과와 같았고, 여덟 번째 재검토에서 추가한 테스트는 이전 검토의 생존 변이 4개(H8, H11, H14, V44)를 모두 검출했다. 예를 들어 탐침 9개의 결과 파일은 수정 전 커밋(6ea3152)과 SHA-256이 같았고, GPU·좌석형 셀 1,449개에서 배분 전 총액이 대안 비용 전체와 다르거나, 셀 금액이 배분액과 다른 경우는 0건이었다. 또한 화면 동작 검토의 609회 측정(해상도 7개, 스크롤 막대 환경 3가지, 조건 표 상태 29가지)에서 페이지 가로 넘침은 0px이었다.
- 넓은 화면의 열 폭(화면 D1): 먼저 좁은 입력 칸의 CSS 주석은 오류 문구의 최소 폭(46px)이 최소 너비(47px)보다 좁으므로, 오류 문구는 열을 넓히지 않는다고 적었다. 반면 조건 표는 표 영역의 폭을 채우므로, 표 영역이 조건 표의 최소 폭보다 넓으면, 브라우저가 남는 폭을 열마다 한 줄 폭(max-content)에 따라 배분한다. 따라서 응답 속도 목표의 오류 문구(한 줄 폭 약 177~190px)는 열을 넓혀, 열을 공유하는 모든 행의 입력 칸을 이동시켰고(출력 토큰 오류 문구는 1920×1080에서 4.95px, 2560×1440에서 27.07px, 완료 시간 오류 문구는 3.45px, 18.84px), 이번 수정 전의 추가 측정에서는 기준 등급 설명('기준정보 기본값: Basic 이상', 약 144px)도 2560×1440에서 요구 품질 등급 열을 12.23px 넓혔다(열 번째 재검토 문서 C1 반영 후 정정). 이번 수정은 조건 표 셀의 오류 문구와 설명 줄의 너비를 최소 폭(`width: min-content`)으로 지정하고, `min-width: 100%`로 셀의 폭을 채워, 열 폭 계산에 최소 폭만 반영되게 했고, CSS 주석에 규칙의 이유를 적었으며, 1440×900, 1920×1080, 2560×1440에서 입력 칸이 이동하지 않는지 확인하는 E2E 3개를 추가했다. 그 결과 해상도 5개(2560×1440, 1920×1080, 1536×864, 1440×900, 1366×768)에서 전사 도입 계획 묶음의 한 행에 오류 문구와 설명 줄을 표시해도, 열 폭은 바뀌지 않고, 문구의 줄 수는 수정 전과 같다(열 번째 재검토 문서 C3, 화면 D1 반영 후 정정).
- 주석의 측정 환경(화면 C2, C3): 셀 여백 주석의 최소 폭(약 1,107px)과 7자 값의 스크롤은 본문을 맑은 고딕, 월 토큰 수요를 Consolas로 표시하는 환경의 측정값이다. 예를 들어 글꼴 목록의 첫 글꼴인 Pretendard에서는 7자 값 1개가 조건 표를 넘치게 하지 않고, 글자 폭이 0.6em인 고정폭 글꼴(예를 들어 SF Mono, DejaVu Sans Mono)을 모의하면, 17px 스크롤 막대의 1440×900에서 기본 상태의 조건 표도 표 영역 안에서 4px 넘친다. 따라서 주석에 측정 환경을 적고, 7자 이상의 경우를 '스크롤할 수 있다'로 고쳤다. 또한 macOS와 Linux의 글꼴 폭은 Windows 검토 환경에서 측정하지 못했으므로, 원격 실행 환경(Linux)이나 macOS에서 E2E를 처음 실행하는 단계에서 스크롤 막대 E2E로 표 영역의 여유를 확인하는 항목을 2B 계획 초안의 이월 항목 표(1단계)에 추가했다.
- 큰 수요 가정 E2E(화면 C1): 여덟 번째 재검토에서 추가한 스크롤 막대 E2E의 정규식(`/^\d{4}T$/`)은 첫 입력(1인당 일 요청 수 99999) 직후의 '1780T'도 허용하므로, 둘째 입력(배수 5)의 반영을 확인하지 않았다. 따라서 확인 값을 최종 상태의 '7420T'로 좁혔다. 또한 기본 상태에서도 월 토큰 수요 열마다 5자 값이 있으므로, 테스트 주석에 큰 수요 가정 테스트는 네 자리 T의 표기가 5자로 유지되어, 월 토큰 수요 열을 넓히지 않는지 확인한다고 적었다(열 번째 재검토 문서 C3 반영 후 정정).
- 배분값의 표시 조건(근거 C1, C3): 먼저 확인된 부분 금액이 있는 미산정 GPU 셀에 배분값을 표시하는 변이(H15), 확인된 금액이 없는 미산정 좌석형 셀에 표시하는 변이(H16), 단독 업무 규칙이나 균등 배분 규칙을 적용한 API 셀에 표시하는 변이(H17), 공유 비용 배분 근거가 있는 선택한 API 셀에 표시하는 변이(H18)는 테스트를 모두 통과했다(열 번째 재검토 문서 C4 반영 후 정정). 따라서 미산정 셀 테스트 2개를 대안 종류(GPU, 좌석형)와 확인된 부분 금액의 유무를 조합한 표 기반 테스트 4가지로, 고정비가 있는 API 셀 테스트를 선택하지 않은 셀, 선택한 셀, 토큰이 없는 단독 업무의 셀, 토큰이 없는 업무 여럿의 셀을 확인하는 표 기반 테스트 4가지로 바꿨다. 또한 이전 좌석형 테스트는 같은 좌석형 대안을 선택한 두 셀 중 1개만 미산정으로 바꿔, 계산 규칙이 만들 수 없는 상태를 사용했다(근거 C3). 이번 수정은 chat이 좌석형 대안을, analysis가 GPU 대안을 선택하는 시나리오에서 대안의 산정 가능한 셀을 모두 미산정으로 바꾸고, 다른 대안의 산정 셀에 배분값이 있는지 비교한다.
- 좌석형 배분 근거의 제목(근거 C2): 좌석형 셀의 배분값 설명은 '좌석형 대안의 비용 전체'이지만, 근거 창의 좌석형 배분 근거 3가지(사용자 수 비중, 단독 업무 규칙, 균등 배분 규칙)의 제목은 반복 비용을 드러내지 않는 '좌석 비용 배분'이었다. 따라서 제목을 '좌석형 대안 비용 배분'으로 바꾸고, 세 산식의 제목을 단위 테스트로 확인한다. 반면 설명의 '비용 전체'는 계산 엔진이 산정한 대안 비용 전체(좌석 비용과 반복 비용)를 뜻하고, 같은 셀의 '사용량 한도 초과분 제외' 경고와 좌석형 구독 비용의 산식 설명이 산정하지 않은 비용을 알리므로, 설명 문구는 바꾸지 않았다.
- 계획 문서와 테스트 이름(문서 C1, C2, C3): 먼저 다섯 번째 재검토 절의 예시 값('10000')과 여섯 번째 재검토 절의 이전 설명 문구에 이후 재검토의 변경 기록을 추가했다(C1). 다음으로 스크롤 막대 E2E 이름의 연결어미 뒤에 쉼표를 추가했고('줄여도, 조건 표는'), 쉼표가 없던 좌석형 테스트 이름('있어도 누적 금액을')은 표 기반 테스트로 바꾸며, 삭제했다(C2). 또한 여덟 번째 재검토 절의 인용을 원문으로 고치고, 네 번째와 일곱 번째 재검토 절의 정정 괄호에 항목 번호를 추가했으며, 겹친 열거를 가운뎃점으로 구분했다(C3). 그리고 여덟 번째 재검토 절 중 이번 수정이 바꾼 CSS 주석의 표현과 배분값 테스트를 적은 문장 2개에 변경 기록을 추가했다.
- 반영하지 않은 확인 항목: 커밋 9139c98의 메시지 표현(문서 C2, C4)은 이미 만든 커밋이므로, 바꾸지 않고, 아홉 번째 재검토 절의 기록으로 대신한다. 올바른 표현은 첫째 항목 셋째 문장의 뒷부분 '최소 너비를 46px 미만으로 줄이면, 오류가 있는 열이 넓어진다는 조건을 적는다'이다(열 번째 재검토 문서 C4 반영 후 정정). 또한 다섯째 항목의 괄호에는 수요 가정의 보장 범위(일곱 번째 재검토 절의 정정 괄호)와 배분값 주석의 기록(근거 C4)도 적어야 한다.
- 변이 확인: 작업 트리를 복사한 사본에서 단위 변이 8개를 하나씩 적용하고, 단위·통합 테스트 2,021개를 실행했다. 배분값 표시 조건의 새 변이 4개는 H15와 H16이 1개, H17이 2개, H18이 3개의 테스트 실패로 모두 검출되었고, 이전 변이 3개(H8, H11, H14)는 2~4개의 테스트가 실패했다. 또한 사용자 수 비중 배분 근거의 제목을 이전 제목으로 되돌린 변이는 새 제목 테스트 1개가 검출했고, 변이가 없는 사본은 2,021개가 모두 통과했다. 그리고 수정 전 빌드에서 새 넓은 화면 E2E 3개는 입력 칸이 1.14px(1440×900), 6.72px(1920×1080), 36.56px(2560×1440) 이동해 실패했다. 마지막으로 오류 문구에만 규칙을 적용한 빌드 변이는 1920×1080과 2560×1440의 E2E 2개(2.23px, 12.23px)가, 설명 줄에만 적용한 빌드 변이는 E2E 3개가 모두 실패했다.
- 품질 결과: 운영 빌드(`pnpm build`, 화면 6개 모두 정적 렌더링) 뒤 단위·통합 테스트 2,021개(6개 증가)와 E2E 183개(넓은 화면 E2E 3개 추가)가 모두 통과했다. 또한 구문 커버리지는 98.81%, 분기 커버리지는 91.85%이고, 타입 검사, 린트, 형식 검사, 의존성 규칙 검사(모듈 254개)를 통과했다. 그리고 해상도 5개(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)와 화면 6개의 캡처 30개는 가로 넘침이 0px이고, 해상도 7개(캡처한 5개와 1366×768, 1280×800)와 화면 6개의 기본 상태에서 넘치는 요소 15개(영역 11개, 조합 표 4개)는 모두 키보드로 내용의 끝까지 스크롤했다.

### Phase 7 열 번째 재검토 결과와 수정 (2026-09-27)

- 검토 결과: 커밋 2e4525f를 금액 근거, 화면 동작, 계획 문서와 주석의 3개 관점으로 다시 검토했다. 금액 근거 검토는 결함 없이 확인 항목 3건을, 화면 동작 검토는 결함 1건과 확인 항목 2건을, 문서 검토는 결함 1건(2B 계획 초안)과 확인 항목 4건을 찾았다. 반면 금액과 근거는 모든 화면과 내보내기 경로에서 계산 결과와 같았고, 아홉 번째 재검토 절의 측정값은 모두 재현되었다. 예를 들어 탐침 10개의 결과 파일은 수정 전 커밋(9139c98)과 SHA-256이 같았고, 경로 읽기 14가지와 배분 읽기 23가지의 차이는 모두 좌석형 배분 근거의 제목이 '좌석형 대안 비용 배분'으로 바뀐 것이었다. 또한 화면 동작 검토의 1,218회 측정(해상도 7개, 스크롤 막대 환경 3가지, 조건 표 상태 29가지, 빌드 2개)에서 페이지 가로 넘침은 0px이었고, 최소 폭이 입력 칸보다 좁은 문구는 세로 스크롤 막대가 새로 나타나는 경우를 제외하면, 열 폭과 입력 칸의 위치를 바꾸지 않았다.
- 배분값 테스트의 미산정 셀(근거 C1, C3): 아홉 번째 재검토의 미산정 셀 테스트는 누적 금액만 미산정으로 바꾸고, 우위 판정 값은 산정 상태의 값을 사용했다. 따라서 우위를 잃은 좌석형 셀(analysis · 팀 좌석 구독)은 기본 상태에서 표시되지 않아, 좌석형 경우는 선택한 셀 1개만 확인했고, 선택하지 않은 좌석형 미산정 셀에 배분값을 표시하는 변이(N1)는 테스트를 모두 통과했다(C1). 또한 GPU 경우의 미산정 사유(처리량 없음)는 계산 엔진이 만들 수 없는 값이고, 부분 금액 주석은 셀의 부분 금액이 생기는 조건과 달랐다(C3). 이번 수정은 대안의 단가(GPU 임대의 1년 예약 단가, 좌석형 대안의 연 결제 단가)를 없앤 기준정보로 계산 엔진이 미산정 셀을 만들게 하고, 대안의 산정 가능한 셀이 모두 미산정인지, 선택한 셀의 사유가 단가 없음(MISSING_PRICE)인지, 확인된 부분 금액이 금액을 산정한 1년차의 금액인지 확인한다.
- 배분값 테스트의 표시 상태와 경계(근거 C2): 모든 대안 표시 상태, 확인된 부분 금액이 $0인 미산정 셀, 선택하지 않은 API 셀의 단독 업무 규칙과 균등 배분 규칙은 테스트가 확인하지 않았다. 따라서 미산정 셀 테스트는 기본 상태와 모든 대안 표시 상태에서 대안의 셀을 모두 확인하고, 다른 대안의 산정 셀에 배분값이 있는지 비교한다. 또한 GPU와 좌석형 대안마다 확인된 금액이 없는 미산정, 확인된 부분 금액이 $0인 미산정(1년차 참여율 0%), 부분 금액만 확인된 미산정(1년차 참여율 0%와 월 100달러 반복 비용)의 3가지를 확인한다. 그리고 고정비가 있는 API 셀 테스트는 모든 대안을 표시한 뒤 확인하고, 선택하지 않은 셀의 단독 업무 규칙과 균등 배분 규칙을 추가해, 4가지에서 6가지로 늘렸다.
- 수정 전 동작의 기록과 문체(문서 C1, C2, C3): 먼저 CSS 주석, E2E 주석, 아홉 번째 재검토 절은 수정 전 동작을 '같은 행의 입력 칸이 이동한다'로 적었지만, 열 폭이 바뀌면, 열을 공유하는 모든 행의 입력 칸이 이동하고, 4.95px과 27.07px은 출력 토큰 오류 문구 1개의 값이다(C1). 따라서 세 곳을 '열을 공유하는 모든 행의 입력 칸'으로 고치고, 아홉 번째 재검토 절에 완료 시간 오류 문구의 값(1920×1080에서 3.45px, 2560×1440에서 18.84px)을 추가했다. 다음으로 CSS 주석 1곳과 E2E 이름 2곳의 연결어미 뒤에 쉼표를 추가했다(C2). 또한 CSS 주석의 '반영하므로'를 '반영되므로'로, E2E 주석과 계획 문서의 '큰 수요 가정의 확인은'을 '큰 수요 가정 테스트는'으로 고쳤고, 아홉 번째 재검토 절의 결과 문장에서 E2E 추가를 분리했으며, 빌드 변이 문장의 괄호 위치를 고쳤다(C3).
- 계획 문서의 기록(문서 D1, C4): 먼저 좌석형 대안의 사용자 수 비중 배분은 좌석 비용과 반복 비용의 합계를 배분하므로, 아홉 번째 재검토의 수정(2e4525f)은 조합 계산의 사용자 수 주석(`src/domain/services/mix.ts`)을 '좌석형 대안의 좌석 수와 좌석 비용 배분에 사용한다'에서 '좌석형 대안의 좌석 수와 비용 배분에 사용한다'로 고쳤다. 다음으로 여섯 번째 재검토 절의 변경 기록에 표지를 추가했고, 아홉 번째 재검토 절의 인용 범위('셋째 문장의 뒷부분')와 H18의 조건(공유 비용 배분 근거가 있는 선택한 API 셀)을 고쳤다. 또한 2B 계획 초안의 이월 항목 문장을 표의 행 수와 같게 고쳤다(D1).
- 넓은 화면의 문구 줄 수(화면 D1): 아홉 번째 재검토 절은 수정 결과로 문구의 줄 수가 수정 전과 같다고 적었지만, 줄 수는 전사 도입 계획 묶음의 한 행에 문구를 표시한 상태에서 측정한 값이었다. 반면 새 규칙은 열 폭을 유지하고, 문구를 셀 폭 안에서 줄 바꾸므로, 수정 전에 문구 때문에 넓어지던 열에서는 줄 수가 늘 수 있다. 예를 들어 여러 행에 기준 등급 설명을 표시하면, 2560×1440에서 설명이 1줄에서 2줄로 늘고, 업무 단위 견적의 응답 속도 목표 오류 문구는 1440×900과 1536×864에서 1줄 늘어난다. 따라서 아홉 번째 재검토 절의 문장에 측정 범위(전사 도입 계획 묶음의 한 행)를 적었다. 반면 값이 가려지거나 셀 밖으로 나간 글자는 0건이므로, 너비 규칙은 바꾸지 않았다.
- 문구의 폭과 긴 숫자 설명의 E2E(화면 C1): 새 E2E는 입력 칸의 위치만 확인했으므로, `min-width: 100%`를 삭제한 변이(R4)와 너비를 0으로 지정한 변이(R7)는 E2E 183개를 모두 통과했다. 예를 들어 R4는 문구를 최소 폭으로 표시해 1920×1080에서 응답 속도 설명을 2줄에서 5줄로 늘리고, R7은 긴 응답 속도 설명('1,000,000,000')을 셀 밖으로 넘치게 한다. 따라서 넓은 화면 E2E 3개에 오류 문구와 설명 줄이 셀의 폭을 채우는지 확인하는 단계를 추가했다. 또한 1920×1080에서 출력 토큰 100,000개와 완료 시간 0.0001초를 입력해, 긴 응답 속도 설명이 셀 안에 표시되는지 확인하는 E2E 1개를 추가했고, CSS 주석에 최소 폭이 입력 칸보다 넓은 문구를 표시하면, 열이 넓어진다고 적었다.
- 세로 스크롤 막대가 나타나는 경우(화면 C2): 스크롤 막대가 본문 폭을 차지하는 환경(15px, 17px)의 2560×1440에서 많은 오류가 페이지를 뷰포트보다 길게 만들면, 세로 스크롤 막대가 나타나 입력 칸이 최대 15.23px 이동한다. 입력 칸의 이동은 수정 전(52.25px)부터 있었고, 문구의 폭이 아니라 본문 폭의 변화로 생긴다. 따라서 CSS 주석에 세로 스크롤 막대가 새로 나타나면, 입력 칸이 이동한다는 조건을 적었다. 또한 문서 요소에 `scrollbar-gutter: stable`을 지정하는 방법은 모든 화면의 본문 폭을 15~17px 줄이므로, 2B 계획 초안의 이월 항목 표(5단계)에 추가했다.
- 변이 확인: 먼저 작업 트리를 복사한 사본에서 단위 변이 13개를 하나씩 적용하고, 단위·통합 테스트 2,025개를 실행했다. 금액 근거 검토의 생존 변이 5개(N1, N3, N5, N6, N7)와 N2, 이전 변이 7개(H8, H11, H14~H18)는 2~6개의 테스트 실패로 모두 검출되었고, 변이가 없는 사본은 2,025개가 모두 통과했다. 반면 계산 규칙이 만들지 않는 셀(우위를 잃은 미산정 셀)에만 영향을 주는 변이(N4)는 관찰할 수 없으므로, 제외했다. 다음으로 복사본의 운영 빌드에 너비 규칙의 빌드 변이 7개(R1~R7)를 하나씩 적용하고, 새 E2E 4개를 실행해, 7개를 모두 검출했다. 예를 들어 이전에 생존한 R4는 문구 폭 확인이 3개 해상도에서(설명 줄 폭 46px), R7은 긴 숫자 설명 E2E가(셀 밖으로 9.5px) 검출했고, 변이가 없는 빌드는 4개가 모두 통과했다.
- 품질 결과: 운영 빌드(`pnpm build`, 화면 6개 모두 정적 렌더링) 뒤 단위·통합 테스트 2,025개(4개 증가)와 E2E 184개(긴 숫자 설명 E2E 1개 추가)가 모두 통과했다. 또한 구문 커버리지는 98.81%, 분기 커버리지는 91.85%이고, 타입 검사, 린트, 형식 검사, 의존성 규칙 검사(모듈 254개)를 통과했다. 그리고 해상도 5개(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)와 화면 6개의 캡처 30개는 가로 넘침이 0px이고, 해상도 7개(캡처한 5개와 1366×768, 1280×800)와 화면 6개의 기본 상태에서 넘치는 요소 15개(영역 11개, 조합 표 4개)는 모두 키보드로 내용의 끝까지 스크롤했다. 마지막으로 열 번째 재검토의 수정은 사용자 요청에 따라 추가 재검토 없이, 변이 확인과 품질 검사로 확인했다.

### 2B로 넘긴 항목과 처리 단계 (2026-09-27)

2A 검토에서 2B로 넘긴 항목 12건과 기록만 하기로 판단한 3건의 처리 단계는 다음과 같다. 항목의 상세 내용과 판단 기준은 [2B 계획](PLAN_phase2b-platform.md)의 '2A에서 넘긴 항목' 표에 있고, 처리 결과는 2B 계획의 단계별 Notes에 기록한다.

| 항목 | 2B 단계 |
|------|:---:|
| 보강 C4(다시 계산 실패 알림의 중복), 보강 C6(요약 화면의 실패 표시 방식) | 5 |
| 근거 C2(행 머리글의 접근성 이름), 보고서 C8(JSON 내보내기의 중복 내려받기) | 5 |
| R-C2(다른 탭의 변경 뒤 저장 알림), R-C3(창 밖 초점의 Shift+Tab 순환), N-C9(비동기 저장소의 불러오기 보호) | 5 |
| 화면 rev6 관찰('배분값' 설명의 접근성) | 5 |
| 근거 C10(근거 창 입력 이름의 표시 이름), 근거 rev6 C2(고정비가 있는 API 셀의 '배분값' 표시) | 6 |
| 화면 rev8 C3(조건 표 여유의 Linux 실행 환경 확인) | 1 |
| 화면 rev9 C2(세로 스크롤 막대가 나타날 때의 입력 칸 이동) | 5 |
| 근거 C3, 보고서 C7, 7-6 보강 C3(기록만 한 항목) | 관련 코드를 바꾸는 단계 |
