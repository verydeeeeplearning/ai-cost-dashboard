# Implementation Plan: 의사결정 중심 AI 비용 대시보드 1차 버전

**Status**: Complete
**Started**: 2026-09-25
**Last Updated**: 2026-09-25

**CRITICAL INSTRUCTIONS**: 각 단계를 마친 뒤 아래 순서를 지킨다.
1. 완료한 작업의 체크박스를 표시한다.
2. 품질 기준 검증 명령을 모두 실행한다.
3. 모든 품질 기준 항목의 통과를 확인한다.
4. 'Last Updated' 날짜를 갱신한다.
5. Notes & Learnings 절에 확인한 사항을 기록한다.
6. 위 항목을 모두 마친 뒤 다음 단계로 진행한다.

품질 기준을 생략하거나, 실패한 검사가 남은 상태로 다음 단계를 진행하지 않는다.

## Overview

### Feature Description

원본 워크북 대시보드를 대체하는 의사결정 중심 웹 앱의 1차 버전을 구현한다. 범위는 개선안 보고서(https://claude.ai/artifact/CAy8BPGenvZU9Eg1usrxzK)의 P0 과제와 시안 A, B, C다. 사용자는 업무별 조건을 설정하고, 조건을 충족하는 배포 방식만 비교하며, 선택한 조합의 비용, 결론, 결론이 달라지는 조건을 확인한다. 또한 계산 엔진은 누락, 적용 불가, 실제 0원을 구분하고, 모든 배포 방식을 같은 수요량, 단가 조건, 비용 포함 범위로 비교한다.

### Success Criteria

- [x] 미산정 값과 적용 불가 값이 화면, 차트, CSV 어디에서도 0으로 표시되지 않는다.
- [x] 서로 대체 관계인 대안의 합계를 표시하지 않고, 사용자가 선택한 조합만 합산한다.
- [x] 모든 배포 방식에 같은 단가 조건과 같은 GPU 산정 규칙을 적용하고, 비용 포함 범위가 다르면 경고를 표시한다.
- [x] 결론 문장은 결론 표시 조건을 충족할 때만 표시하고, 충족하지 않으면 비교 결과와 사유를 표시한다.
- [x] 화면의 모든 금액에서 산식, 입력값, 단가 출처, 기준정보 버전을 확인할 수 있다.
- [x] 공유 링크로 시나리오 입력과 조합 선택을 복원할 수 있다.
- [x] 시안 B는 GPU 처리량이 추정값이면 경고를 표시한다.
- [x] 키보드만으로 입력, 선택, 근거 보기를 수행할 수 있다.

### Scope

**포함**: 계산 엔진(값 상태, 비교 조건, 결론 규칙), 시안 C 업무별 조합 화면, 시안 A 의사결정 요약 화면, 시안 B 전환 지점 화면, 시나리오 입력 패널, 발표 보기와 검토 보기, 근거 보기, 공유 링크, CSV 내보내기, 처리량 측정값 가져오기 포트.

**제외**: 로그인과 조직 권한(M08), DB 저장(M01 영속화), 가격 자동 수집(M02), 가격 검토·발행 흐름(M03), 예산 기준안 승인(M06 승인), 실제 청구 데이터 연동, 원화 환산, 좌석형 구독 비교, InferenceX 자동 수집.

**기본값**: 첫 화면은 검토 보기를 기본으로 하고 발표 보기로 전환할 수 있다. 결론 문장은 결론 표시 조건을 충족할 때만 표시한다.

## Architecture Decisions (Clean Architecture)

### Layer Mapping for This Feature

| Layer | Components | Responsibility |
|-------|-----------|---------------|
| Domain | `Decimal`, `Money`, `CostValue`, `QualityTier`, `PricingCondition`, `CostBoundary`, `Evidence` 값 객체. `Workload`, `DeploymentOption` 엔터티. 수요, API 비용, GPU 수, 자체 운영 비용, TCO, 공유 인프라 계산 서비스. 조건 충족, 비교 조건, 결론 표시 정책. 조합, 전환 지점, 민감도, 결론 구성 서비스 | 비즈니스 규칙과 순수 계산. 외부 패키지, 입출력, 현재 시각에 의존하지 않는다 |
| Application | `CalculateScenario`, `BuildDeploymentMix`, `ComposeDecisionSummary`, `AnalyzeCrossover`, `ExportResultCsv`, `ImportThroughputMeasurements` 유스케이스. `ReferenceDataRepository`, `ScenarioRepository`, `ShareStateCodec`, `ResultExporter` 포트. 경계 DTO | 흐름 조정과 경계 데이터 변환. 포트 인터페이스에만 의존한다 |
| Infrastructure | `JsonReferenceDataRepository`(zod 스키마 검증), `LocalStorageScenarioRepository`, `UrlShareStateCodec`, `CsvResultExporter`, `ThroughputCsvParser`, 의존성 조립(`config/container.ts`) | 외부 형식과 저장 방식을 처리한다 |
| Presentation | Next.js 라우트(`/`, `/mix`, `/crossover`), 뷰 모델 매퍼, 컴포넌트(시나리오 입력, 조합 표, 결론 카드, 근거 보기, 전환 지점 차트), 디자인 토큰 | 입력 수집과 출력 형식 변환만 담당한다 |

### Directory Layout

```text
src/
├── domain/
│   ├── value-objects/     Decimal, Money, CostValue, QualityTier, PricingCondition, CostBoundary, Evidence
│   ├── entities/          Workload, DeploymentOption
│   ├── services/          demand, api-cost, gpu-sizing, self-host-cost, tco, shared-infrastructure, mix, crossover, sensitivity, decision-statement
│   ├── policies/          eligibility, comparability, decision-gate
│   └── errors/
├── application/
│   ├── ports/
│   ├── dtos/
│   └── use-cases/
├── infrastructure/
│   ├── reference-data/    releases/2026-06-workbook.json, schema, repository
│   ├── persistence/       URL 상태 코덱, 브라우저 저장소
│   ├── export/            CSV
│   ├── import/            처리량 CSV 파서
│   └── config/            container.ts (composition root)
├── presentation/
│   ├── components/
│   ├── view-models/
│   └── styles/
└── app/                   Next.js App Router (framework layer)

test/
├── unit/domain/
├── unit/application/
├── unit/presentation/
├── integration/infrastructure/
└── e2e/
```

### Key Decisions

| Decision | Rationale | Trade-offs |
|----------|-----------|------------|
| Next.js(App Router) + TypeScript | DESIGN.md와 웹 구성안의 후보안이며, 이후 로그인·DB·가격 수집을 같은 코드베이스에 추가할 수 있다 | 정적 SPA보다 설정 항목이 많다 |
| 계산은 브라우저에서 순수 함수로 실행한다 | 입력을 변경하면 즉시 결과를 갱신할 수 있고 서버가 필요 없다 | 대규모 입력은 이후 서버 계산으로 전환해야 한다 |
| Domain의 10진 연산은 BigInt 기반 `Decimal` 값 객체로 구현한다 | 부동소수점 오차 없이 금액을 계산하면서 Domain의 외부 의존성을 0으로 유지한다 | 직접 구현한 연산을 충분히 테스트해야 한다 |
| 기준정보는 저장소의 JSON 릴리스로 관리하고, Infrastructure에서 zod로 검증한다 | 가격 변경 이력을 git으로 추적하고 검토할 수 있다 | 1차 버전에는 가격 편집 화면이 없다 |
| 시나리오는 URL 상태와 브라우저 저장소에 보관한다 | 로그인과 DB 없이 공유 링크를 제공한다 | 여러 사용자의 동시 편집과 권한 관리는 지원하지 않는다 |
| 자체 운영 비용은 배포 방식별로 한 번 계산하고, 업무별 금액은 표시용 배분값으로만 제공한다 | 공유 인프라 중복 합산(진단 D3)을 방지한다 | 배분 기준(토큰 비중)을 별도로 표시해야 한다 |
| On-premise 비용은 현금 지출 기준으로 계산하고, 기존 장비를 다음 해에 다시 구매하지 않는다 | 모듈 설계서의 TCO 규칙(명목 현금 지출 누적)을 따른다 | 감가상각 관점의 비교는 제공하지 않는다 |
| 결론 문장은 구조화된 토큰과 규칙 템플릿으로 구성하고 LLM을 사용하지 않는다 | DESIGN.md의 콘텐츠 원칙과 결과 재현성을 지킨다 | 문장 표현의 다양성이 낮다 |
| 스타일은 CSS 변수와 CSS Modules로 구성하고, 차트는 SVG로 직접 구현한다 | 의존성을 줄이고 상태 표기와 접근성을 직접 통제한다 | 차트 라이브러리보다 구현 분량이 많다 |
| 계층 의존 규칙은 dependency-cruiser로 자동 검사한다 | Clean Architecture 위반을 품질 기준에서 차단한다 | 규칙 설정 파일을 유지해야 한다 |
| 금액 통화는 1차 버전에서 USD만 지원한다 | 워크북의 원천 통화가 USD다 | 원화 표시는 이후 환율 기준정보와 함께 추가한다 |

## Dependencies

### Required Before Starting

- [x] 개선안 보고서 확정 (2026-09-25)
- [x] 기술 스택, 범위, 저장 방식 결정 (2026-09-25 사용자 승인)
- [x] git 저장소 초기화와 기준 커밋 (2026-09-25, 기준 커밋 ddc8418)

### External Dependencies

설치 시점의 정확한 버전을 `package.json`에 고정한다.

- 런타임: next, react, react-dom, zod(Infrastructure 전용)
- 개발: typescript, @types/node, @types/react, @types/react-dom
- 테스트: vitest, @vitest/coverage-v8, jsdom, @testing-library/react, @testing-library/jest-dom, @testing-library/user-event, @playwright/test, fast-check(테스트 전용)
- 품질: eslint, eslint-config-next, prettier, dependency-cruiser

## Test Strategy

**TDD Principle**: 테스트를 먼저 작성하고 실패를 확인한 뒤 구현한다.

| Test Type | Coverage Target | Purpose |
|-----------|-----------------|---------|
| Unit (Domain) | 90% 이상 | 값 객체, 계산 서비스, 정책 |
| Unit (Application) | 90% 이상 | 유스케이스 흐름. 포트는 모의 객체로 대체한다 |
| Integration (Infrastructure) | 80% 이상 | 실제 기준정보 파일 로드, URL 코덱, 브라우저 저장소, CSV |
| Component (Presentation) | 70% 이상 | 상태 표기, 선택, 결론 표시 조건, 보기 전환 |
| E2E | 핵심 흐름 4개 | 조합 선택, 결론 표시, 공유 링크 복원, 전환 지점 조작 |

**검증 원칙**: 워크북 합계를 테스트 정답으로 사용하지 않는다. 모듈 설계서의 합성 산술 사례와, 워크북 입력값으로 독립 계산한 값을 기준으로 검증한다.

### Quality Gate Commands

```bash
pnpm typecheck        # tsc --noEmit
pnpm lint             # eslint
pnpm format:check     # prettier --check
pnpm lint:arch        # dependency-cruiser 계층 규칙
pnpm test:coverage    # vitest + v8 커버리지
pnpm build            # next build
pnpm test:e2e         # playwright (5단계부터)
```

## Implementation Phases

### Phase 1: 프로젝트 기반과 값 객체
**Goal**: 프로젝트 구성과 계층 규칙 검사를 준비하고, 모든 계산의 기반인 값 객체를 구현한다.
**Status**: Complete
**Estimated**: 3~4시간

#### RED: Write Failing Tests First
- [x] Test 1.1: `Decimal` 값 객체
  - File(s): `test/unit/domain/value-objects/decimal.test.ts`
  - Scenarios: 문자열 파싱("0.435", "-12.5", "1000000"), 잘못된 형식 거부("1e3", "abc", 소수점 13자리 이상), 덧셈·뺄셈·곱셈 정확도(0.1 + 0.2 = 0.3), 나눗셈의 half-even 반올림, 0으로 나누기 오류, 올림, 비교, 표시용 자릿수 변환
  - Property tests(fast-check): a + b - b = a, 덧셈 교환법칙
  - Expected: 모듈이 없어 테스트가 실패한다
- [x] Test 1.2: `Money` 값 객체
  - File(s): `test/unit/domain/value-objects/money.test.ts`
  - Scenarios: 같은 통화 합산, 다른 통화 합산 시 `CurrencyMismatchError`, 통화 코드 형식 검증, 차이 계산을 위한 음수 허용
- [x] Test 1.3: `CostValue` 상태
  - File(s): `test/unit/domain/value-objects/cost-value.test.ts`
  - Scenarios: 미산정 값을 포함한 합계는 미산정이며 확인된 부분합을 보존한다. 적용 불가 값은 합계에서 제외한다. 모든 값이 적용 불가이면 결과도 적용 불가다. 빈 목록은 적용 불가(`NO_COMPONENTS`)다. 순위 비교에는 산정 값만 사용한다. 미산정 값을 숫자 0으로 변환하는 공개 함수가 없다
- [x] Test 1.4: `QualityTier` 순서
  - File(s): `test/unit/domain/value-objects/quality-tier.test.ts`
  - Scenarios: basic < balanced < flagship, 요구 등급 충족 판단, 알 수 없는 등급 거부
- [x] Test 1.5: 계층 의존 규칙
  - File(s): `.dependency-cruiser.cjs`
  - Scenarios: Domain에서 npm 패키지나 바깥 계층을 가져오는 임시 파일을 만들면 `pnpm lint:arch`가 실패하는지 확인한 뒤 임시 파일을 삭제한다

#### GREEN: Implement to Make Tests Pass
- [x] Task 1.6: 프로젝트 구성
  - git 저장소 초기화, `.gitignore`, `package.json`(`ai-cost-dashboard`), `tsconfig.json`(strict), Next.js 최소 페이지, Vitest·ESLint·Prettier·dependency-cruiser 설정, 폴더 구조 생성
- [x] Task 1.7: 값 객체 구현
  - File(s): `src/domain/value-objects/decimal.ts`, `money.ts`, `cost-value.ts`, `quality-tier.ts`, `src/domain/errors/domain-error.ts`

#### REFACTOR: Clean Up Code
- [x] Task 1.8: 중복 제거, 오류 코드 이름 정리, 공개 API 최소화

#### Quality Gate
- [x] TDD compliance verified
- [x] Build passes
- [x] All tests pass
- [x] Linting and formatting clean
- [x] Type checking passes
- [x] Clean Architecture: dependency rule respected (`pnpm lint:arch`)
- [x] Clean Architecture: domain has no external dependencies
- [x] Domain coverage 90% 이상
- [x] No security issues

### Phase 2: 수요와 비용 계산 엔진
**Goal**: 업무 수요, API 비용, GPU 수, 자체 운영 비용, 연간·누적 TCO, 공유 인프라 비용을 계산하고, 모든 산정 값에 근거를 기록한다.
**Status**: Complete
**Estimated**: 3~4시간

#### RED: Write Failing Tests First
- [x] Test 2.1: 수요 계산
  - File(s): `test/unit/domain/services/demand.test.ts`
  - Scenarios: 직원 6,000명 × 참여율 80% × 일 10회 × 요청당 입력 800·출력 1,200 토큰 × 배수 1.1 × 월 22일 × 12개월 = 입력 11,151.36M, 출력 16,727.04M. 참여율 0은 0 토큰. 참여율은 0~1 범위만 허용. 업무 간 참여율 합계를 100%로 강제하지 않음
- [x] Test 2.2: API 비용
  - File(s): `test/unit/domain/services/api-cost.test.ts`
  - Scenarios: 입력 2,000,000 토큰 × 백만당 $1 + 출력 500,000 토큰 × 백만당 $4 = $4. 출력 단가 누락은 미산정(`missingFields: ['outputPrice']`). 토큰 0은 $0 산정
- [x] Test 2.3: GPU 수 산정
  - File(s): `test/unit/domain/services/gpu-sizing.test.ts`
  - Scenarios: 월 52.325B × 1.2 ÷ 2.0B = 31.395, 올림 32개. 처리량 누락은 미산정. 처리량 0 이하는 오류. 여유율 1 미만은 거부
- [x] Test 2.4: 자체 운영 비용
  - File(s): `test/unit/domain/services/self-host-cost.test.ts`
  - Scenarios: 월 GPU 비용 10 × 2개 × 12개월 = 240(시간 환산을 추가하지 않음). 시간 단가는 월 730시간 고정값으로 환산하고 환산 기준을 근거에 기록. 비용 요소(compute, personnel, software, facility)별 산정. 인력비 미포함 대안은 포함 범위에 personnel이 없음. On-premise는 신규 GPU만 구매(16 → 32 → 96개이면 구매 16, 16, 64개). 사용자 0명이면 사용량 비용 0, 인당 비용 적용 불가, 고정비 유지
- [x] Test 2.5: TCO
  - File(s): `test/unit/domain/services/tco.test.ts`
  - Scenarios: 연간 100·150·200은 누적 100·250·450. 연간과 누적을 별도 필드로 반환. 한 해라도 미산정이면 그 해 이후 누적은 미산정
- [x] Test 2.6: 공유 인프라
  - File(s): `test/unit/domain/services/shared-infrastructure.test.ts`
  - Scenarios: 공유 클러스터 1,000을 업무 4개가 사용하면 전체 1,000. 토큰 비중 배분 합계 1,000, 배분 전 총액 보존
- [x] Test 2.7: 근거와 결정성
  - File(s): `test/unit/domain/services/evidence-coverage.test.ts`
  - Scenarios: 모든 산정 값에 산식 ID와 입력값 목록이 있다. 같은 입력은 같은 결과를 반환한다

#### GREEN: Implement to Make Tests Pass
- [x] Task 2.8: `src/domain/entities/workload.ts`, `deployment-option.ts`
- [x] Task 2.9: `src/domain/services/demand.ts`, `api-cost.ts`, `gpu-sizing.ts`, `self-host-cost.ts`, `tco.ts`, `shared-infrastructure.ts`
- [x] Task 2.10: `src/domain/value-objects/evidence.ts`, `pricing-condition.ts`, `cost-boundary.ts`
- [x] Task 2.10a (추가): `token-volume.ts`, `units.ts`, `src/domain/shared/input-guards.ts`, `src/domain/services/recurring-cost.ts`, `unit-cost.ts`, `formula-ids.ts`

#### REFACTOR: Clean Up Code
- [x] Task 2.11: 단위 변환을 한 곳으로 모으고 산식 ID 상수를 정리한다

#### Quality Gate
- [x] Phase 1과 같은 항목 전체 통과
- [x] 모듈 설계서의 합성 산술 사례 7개 통과

### Phase 3: 조건, 비교, 결론 규칙
**Goal**: 업무 조건에 따른 대안 차단, 비교 조건 점검, 업무별 조합 계산, 결론 표시 조건, 전환 지점, 민감도를 구현한다.
**Status**: Complete
**Estimated**: 3~4시간

#### RED: Write Failing Tests First
- [x] Test 3.1: 조건 충족 여부
  - File(s): `test/unit/domain/policies/eligibility.test.ts`
  - Scenarios: Flagship 업무와 Balanced 자체 운영 대안은 `TIER_INSUFFICIENT`로 차단. 자체 관리 환경이 필요한 업무와 외부 API 대안은 `DATA_CONSTRAINT`로 차단. 여러 조건을 위반하면 사유를 모두 반환. 조건이 없으면 선택 가능
- [x] Test 3.2: 비교 조건 점검
  - File(s): `test/unit/domain/policies/comparability.test.ts`
  - Scenarios: GPU 단가 조건 혼재는 `PRICING_CONDITION`. 비용 포함 범위 차이는 `COST_BOUNDARY`와 누락 요소 목록. 수요 기준 차이는 `DEMAND_BASIS`. 모두 일치하면 비교 가능
- [x] Test 3.3: 업무별 조합
  - File(s): `test/unit/domain/services/mix.test.ts`
  - Scenarios: 업무마다 정확히 1개를 선택해야 한다. 차단된 대안 선택은 거부한다. 합계는 선택한 조합만 더한다. 자체 운영은 해당 대안을 선택한 업무의 토큰 합으로 GPU 수를 다시 계산한다(업무 1개만 선택해도 최소 GPU와 고정비 포함). 미산정 셀을 선택하면 합계는 미산정이고 부분합을 보존한다. 기준안이 0이면 증감률은 적용 불가이고 절대 차이만 제공한다
- [x] Test 3.4: 결론 표시 조건
  - File(s): `test/unit/domain/policies/decision-gate.test.ts`
  - Scenarios: 모든 선택 값 산정, 비교 조건 일치, 업무별 품질 조건 설정을 충족하면 결론 표시. 하나라도 실패하면 `comparison_only` 상태와 사유 목록. 추정 처리량이 결론에 영향을 주면 `conditional` 상태
- [x] Test 3.5: 전환 지점
  - File(s): `test/unit/domain/services/crossover.test.ts`
  - Scenarios: 워크북 가정(A100 1년 예약 $1.28/시간, GPU당 월 2.0B, 고정비 월 $22,500, Balanced Open API)은 월 1~300B 범위에 전환 지점이 없다. 처리량 10B이면 전환 지점이 있다. 월 156.974B의 처리량 임계값은 4.1B(0.1 단위 탐색)다. 고정비가 API 비용 이상이면 `FIXED_COST_EXCEEDS`
- [x] Test 3.6: 민감도
  - File(s): `test/unit/domain/services/sensitivity.test.ts`
  - Scenarios: 가정별 낮음·기준·높음 값의 총비용 변화, 영향 크기 순 정렬, 결론이 달라지는 가정 표시
- [x] Test 3.7: 결론 구성
  - File(s): `test/unit/domain/services/decision-statement.test.ts`
  - Scenarios: 결론은 문장 문자열이 아닌 구조화된 토큰(질문 유형, 권장 조합, 조건 목록)으로 반환. 금지 표현 목록('최적', '정확', '실시간', '검증 완료')을 상수로 제공
- [x] 추가 테스트(계획 외)
  - File(s): `test/unit/domain/services/baseline-comparison.test.ts`, `test/unit/domain/shared/missing-reasons.test.ts`, `test/unit/domain/value-objects/decimal.test.ts`
  - Scenarios: 기준안 대비 절대 차이와 증감률(기준안이 0이면 증감률 적용 불가). 서로 다른 미산정 사유의 병합(`INCOMPLETE_COMPONENTS`). `Decimal.floor`와 JSON 직렬화
- [x] 추가 테스트(GREEN·REFACTOR 단계, 계획 외)
  - File(s): `test/unit/domain/services/api-cost.test.ts`, `recurring-cost.test.ts`, `mix.test.ts`, `crossover.test.ts`, `test/unit/domain/value-objects/token-volume.test.ts`
  - Scenarios: API 대안 기간 비용(사용량별 토큰 비용과 대안 단위 고정비, 고정비 없음, 단가 누락, 0개월 거부). 요소별 반복 비용. 입력 토큰 비중으로 전체 토큰 분할. 조합 입력 검증(ID 중복, 수요 중복, 0개월, 프로토타입 속성 이름의 업무 ID). 정수 토큰 수가 없는 전환 지점 범위. 사용량 0의 월 비용과 음수 사용량 거부

#### GREEN: Implement to Make Tests Pass
- [x] Task 3.8: `src/domain/policies/eligibility.ts`, `comparability.ts`, `decision-gate.ts`
- [x] Task 3.9: `src/domain/services/mix.ts`, `crossover.ts`, `sensitivity.ts`, `decision-statement.ts`, `baseline-comparison.ts`
- [x] 추가 구현(계획 외 테스트 대응): `Decimal.floor()`, `Decimal.toJSON()`, `InvalidSelectionError`(오류 코드 `INVALID_SELECTION`), `src/domain/shared/missing-reasons.ts`
- [x] 추가 구현(사용자 피드백 반영): `calculateApiOptionCost`(API 대안 기간 비용), `calculateRecurringComponents`(요소별 반복 비용), `splitTokenVolume`(입력 토큰 비중 분할), `costBoundaryOf`(비용 포함 범위). 업무별 조합과 전환 지점은 이 엔진 함수로 비용을 계산한다

#### REFACTOR: Clean Up Code
- [x] Task 3.10: 사유 코드를 한 곳에 정리하고 정책 함수의 입력 형태를 통일한다(`src/domain/shared/reason-codes.ts`)

#### Quality Gate
- [x] Phase 1과 같은 항목 전체 통과

### Phase 4: 기준정보, 저장 어댑터, 유스케이스
**Goal**: 워크북 기반 기준정보 릴리스, 스키마 검증, 저장 어댑터, 유스케이스, 의존성 조립을 구현한다.
**Status**: Complete
**Estimated**: 3~4시간

#### RED: Write Failing Tests First
- [x] Test 4.1: 유스케이스(포트 모의 객체 사용)
  - File(s): `test/unit/application/use-cases/calculate-scenario.test.ts`, `build-deployment-mix.test.ts`, `compose-decision-summary.test.ts`, `analyze-crossover.test.ts`, `export-result-csv.test.ts`
  - Scenarios: 계산 시작 시 기준정보 버전을 하나로 고정하고 계산 중 다시 조회하지 않는다. 계산 기록에 releaseId, engineVersion, inputHash를 포함한다. 같은 입력은 같은 hash를 만든다. CSV는 업무, 배포 방식, 기간, 상태, 금액, 통화, 사유, 기준정보 버전, 계산 실행 ID 열을 포함한다
- [x] Test 4.2: JSON 기준정보 저장소
  - File(s): `test/integration/infrastructure/json-reference-data-repository.test.ts`
  - Scenarios: 실제 릴리스 파일 로드. 필수 필드 누락은 필드 경로를 포함한 오류. 중복 단가 조건은 오류. 근거 없는 0원 단가는 오류. 모델 ID 중복은 오류
- [x] Test 4.3: URL 상태 코덱
  - File(s): `test/integration/infrastructure/url-share-state-codec.test.ts`
  - Scenarios: 왕복 복원. 스키마 버전 불일치는 오류. 손상된 문자열은 오류이며 기본값으로 대체하지 않는다
- [x] Test 4.4: 브라우저 저장소
  - File(s): `test/integration/infrastructure/local-storage-scenario-repository.test.ts`
  - Scenarios: 저장, 조회, 목록. 저장소 접근 예외는 오류로 반환하고 앱 동작은 유지한다
- [x] Test 4.5: 의존성 조립
  - File(s): `test/integration/infrastructure/container.test.ts`
  - Scenarios: 조립한 유스케이스로 실제 기준정보의 기본 시나리오를 계산한다
- [x] 추가 테스트(계획 외)
  - File(s): `test/unit/application/scenario/scenario-validation.test.ts`, `scenario-model.test.ts`, `prepare-scenario.test.ts`, `crossover-basis.test.ts`, `test/unit/application/mappers/mix-dto.test.ts`, `test/unit/application/use-cases/create-default-scenario.test.ts`, `test/integration/infrastructure/csv-result-exporter.test.ts`, `sha256-hasher.test.ts`, `test/unit/domain/services/crossover.test.ts`
  - Scenarios: 입력 형식 검사(버전, 단가 조건, 기간·업무의 중복과 누락, 정의되지 않은 값). 가정 조정(참여율 상한 1, 업무 토큰, 처리량 배수). 오류 변환(Domain 규칙 위반은 INVALID_SCENARIO로 반환하고 그 밖의 예외는 다시 던진다). 차트 표본 위치. CSV 인용과 수식 주입 방지. SHA-256 표준 시험 벡터. GPU 단가가 없는 처리량 임계값은 미산정

#### GREEN: Implement to Make Tests Pass
- [x] Task 4.6: `src/application/ports/*`, `src/application/dtos/*`, `src/application/use-cases/*`
- [x] Task 4.7: `src/infrastructure/reference-data/releases/2026-06-workbook.json`(모든 값에 원본 셀 위치와 '검증 전' 상태 기록), `schema.ts`, `json-reference-data-repository.ts`
- [x] Task 4.8: `src/infrastructure/persistence/url-share-state-codec.ts`, `local-storage-scenario-repository.ts`, `src/infrastructure/export/csv-result-exporter.ts`, `src/infrastructure/config/container.ts`
- [x] 추가 구현(계획 외): `src/application/scenario/*`(입력 검사, 계산 모델, 실행 준비, 조합 평가, 전환 지점 기준, 가정 평가), `src/application/mappers/*`, `src/infrastructure/hashing/sha256-hasher.ts`, `src/infrastructure/persistence/scenario-schema.ts`

#### REFACTOR: Clean Up Code
- [x] Task 4.9: DTO 이름과 필드를 화면 요구에 맞춰 정리한다

#### Quality Gate
- [x] Phase 1과 같은 항목 전체 통과
- [x] Application 커버리지 90% 이상, Infrastructure 커버리지 80% 이상

### Phase 5: 시안 C 업무별 조합 화면과 시나리오 입력
**Goal**: 업무별 조건 설정, 조건 충족 대안 선택, 선택 조합 합계, 근거 보기를 제공하는 `/mix` 화면을 구현한다.
**Status**: Complete
**Estimated**: 3~4시간

#### RED: Write Failing Tests First
- [x] Test 5.1: 컴포넌트
  - File(s): `test/unit/presentation/components/cost-value-cell.test.tsx`, `mix-matrix.test.tsx`, `mix-summary.test.tsx`, `scenario-panel.test.tsx`, `evidence-drawer.test.tsx`
  - Scenarios: 산정, 미산정, 적용 불가를 서로 다른 텍스트와 아이콘으로 표시하고 미산정을 '$0'으로 표시하지 않는다. 차단된 셀은 사유를 표시하고 선택할 수 없다. 선택 셀은 `aria-pressed`로 표시하고 키보드로 선택할 수 있다. 참여율 입력 범위 오류 메시지를 표시한다. 근거 보기는 산식, 입력값, 원본 셀 위치를 표시한다
- [x] Test 5.2: 뷰 모델
  - File(s): `test/unit/presentation/view-models/format.test.ts`
  - Scenarios: `$22.4K`, `52.3B 토큰`, 상태 라벨, 기간 표기
- [x] Test 5.3: E2E
  - File(s): `test/e2e/mix-builder.spec.ts`
  - Scenarios: 기본 조합 합계 표시, 업무 대안 변경 시 합계 갱신, 차단 셀 선택 불가, 근거 보기에서 산식 확인
- [x] 추가 테스트(계획 외)
  - File(s): `test/unit/presentation/components/mix-builder.test.tsx`, `scenario-gate.test.tsx`, `app-nav.test.tsx`, `test/unit/presentation/view-models/percent.test.ts`, `test/unit/presentation/copy.test.ts`, `test/unit/application/use-cases/build-deployment-mix.test.ts`
  - Scenarios: 화면 조립(입력 변경 시 재계산, 입력 오류 시 이전 결과 표시, 근거 보기 열고 닫기, 계산 실패 알림). 손상된 공유 상태는 기본값으로 대체하지 않는다. 백분율과 비율의 문자열 변환. 화면 문구의 금지 표현 검사. 선택한 대안별 누적 금액. 새로 고쳐도 선택을 유지한다(E2E)

#### GREEN: Implement to Make Tests Pass
- [x] Task 5.4: `src/app/mix/page.tsx`, `src/presentation/components/*`, `src/presentation/view-models/*`, `src/presentation/styles/tokens.css`

#### REFACTOR: Clean Up Code
- [x] Task 5.5: 화면 문구를 `copy.ts` 한 파일로 모으고 공통 컴포넌트를 분리한다

#### Quality Gate
- [x] Phase 1과 같은 항목 전체 통과
- [x] Presentation 커버리지 70% 이상
- [x] E2E 통과
- [x] 다크 모드와 좁은 화면(400px)에서 수동 확인

### Phase 6: 시안 A 의사결정 요약 화면, 보기 전환, 공유와 내보내기
**Goal**: 결정 질문별 결론, 비교 조건 점검, 전환 조건, 확인할 가정을 표시하는 첫 화면과 보기 전환, 공유 링크, CSV 내보내기를 구현한다.
**Status**: Complete
**Estimated**: 3~4시간

#### RED: Write Failing Tests First
- [x] Test 6.1: 결론 카드
  - File(s): `test/unit/presentation/components/decision-card.test.tsx`
  - Scenarios: 결론 표시 조건을 충족하면 결론 문장, 미충족이면 '비교 결과' 상태와 사유, 조건부 결론은 조건 문장을 포함한다. 렌더링 결과에 금지 표현이 없다
- [x] Test 6.2: 보조 컴포넌트
  - File(s): `comparability-checklist.test.tsx`, `tipping-point-card.test.tsx`, `assumption-list.test.tsx`, `view-mode-toggle.test.tsx`
  - Scenarios: 발표 보기는 근거 영역을 숨기고 검토 보기는 표시한다. 두 보기는 같은 계산 실행 ID를 사용한다
- [x] Test 6.3: E2E
  - File(s): `test/e2e/decision-summary.spec.ts`
  - Scenarios: 질문 탭 전환, 공유 링크를 새 페이지에서 열면 같은 상태 복원, CSV 파일의 필수 열 확인
- [x] 추가 테스트(계획 외)
  - File(s): `test/unit/presentation/view-models/statement-text.test.ts`, `test/unit/presentation/components/decision-summary-screen.test.tsx`, `question-tabs.test.tsx`, `scenario-gate.test.tsx`
  - Scenarios: 결론 문장 템플릿(질문별 결론, 비교 결과, 조건, 사유). 화면 조립(공유 링크 생성과 복사 실패 안내, CSV 내려받기, 계산 실패 알림). 질문 탭의 화살표, Home, End 키 이동. 공유 링크의 보기 방식과 결정 질문 복원. 손상된 공유 링크는 기본값으로 대체하지 않는다(E2E)

#### GREEN: Implement to Make Tests Pass
- [x] Task 6.4: `src/app/page.tsx`, 결론 카드와 보조 컴포넌트, 공유와 내보내기 버튼

#### REFACTOR: Clean Up Code
- [x] Task 6.5: 결론 문장 템플릿과 화면 문구를 정리한다

#### Quality Gate
- [x] Phase 1과 같은 항목 전체 통과
- [x] Presentation 커버리지 70% 이상
- [x] E2E 통과

### Phase 7: 시안 B 전환 지점 화면
**Goal**: 사용량에 따른 배포 방식별 월 비용 곡선, 전환 지점, 처리량 임계값을 표시하는 `/crossover` 화면과 처리량 측정값 가져오기 포트를 구현한다.
**Status**: Complete
**Estimated**: 3~4시간

#### RED: Write Failing Tests First
- [x] Test 7.1: 차트
  - File(s): `test/unit/presentation/components/crossover-chart.test.tsx`
  - Scenarios: 로그 축 눈금, 계열 3개, 선택 사용량 표시, 차트와 같은 값의 표 보기 제공
- [x] Test 7.2: 처리량 출처 표시
  - File(s): `test/unit/presentation/components/throughput-source-banner.test.tsx`
  - Scenarios: 추정값이면 경고, 측정값이면 출처와 측정일 표시
- [x] Test 7.3: 처리량 측정값 가져오기
  - File(s): `test/unit/application/use-cases/import-throughput-measurements.test.ts`, `test/integration/infrastructure/throughput-csv-parser.test.ts`
  - Scenarios: 모델, 하드웨어, 응답 속도, GPU당 처리량, 출처, 측정일 열을 읽는다. 잘못된 행은 행 번호와 함께 오류로 반환한다
- [x] Test 7.4: E2E
  - File(s): `test/e2e/crossover.spec.ts`
  - Scenarios: 처리량을 변경하면 결론 문장 갱신, 연차 버튼으로 사용량 이동
- [x] 추가 테스트(계획 외)
  - File(s): `test/unit/domain/services/throughput.test.ts`, `crossover.test.ts`(월 비용 근거, 순위와 차이), `test/unit/application/use-cases/analyze-crossover.test.ts`(순위, 근거, 대안 선택지), `test/integration/infrastructure/json-reference-data-repository.test.ts`(가동률), `container.test.ts`(측정값 적용), `test/unit/presentation/view-models/crossover-chart.test.ts`, `crossover-text.test.ts`, `token-units.test.ts`, `test/unit/presentation/components/crossover-screen.test.tsx`, `throughput-import.test.tsx`
  - Scenarios: 초당 처리량을 가동률로 월 처리량으로 바꾸기. 선택 사용량의 월 비용 순위와 차이. 금액별 근거. 비교 결과 문장 템플릿. 조작 값 변경, 입력 오류, 측정값 적용과 해제. 측정값 적용 후 새로 고쳐도 출처 유지와 근거 보기(E2E)

#### GREEN: Implement to Make Tests Pass
- [x] Task 7.5: `src/app/crossover/page.tsx`, 차트와 제어 컴포넌트, `src/infrastructure/import/throughput-csv-parser.ts`

#### REFACTOR: Clean Up Code
- [x] Task 7.6: 차트 척도 계산을 뷰 모델로 분리한다

#### Quality Gate
- [x] Phase 1과 같은 항목 전체 통과
- [x] E2E 통과

## Risk Assessment

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| 워크북 기준정보의 오류가 결과에 전달된다 | High | High | 모든 값에 원본 셀 위치와 '검증 전' 상태를 기록한다. 워크북 합계를 테스트 정답으로 사용하지 않고 합성 산술 사례로 검증한다 |
| GPU 처리량 가정 하나가 결론을 바꾼다 | High | High | 처리량 출처 상태(추정, 측정) 필드를 두고, 추정값이 결론에 영향을 주면 조건부 결론으로 표시한다 |
| 직접 구현한 `Decimal` 연산에 결함이 있다 | Medium | High | 속성 기반 테스트와 경계값 테스트를 작성하고, 표시 반올림 규칙을 계산 규칙과 분리한다 |
| Windows의 공백 포함 경로에서 도구가 오동작한다 | Medium | Medium | 1단계에서 build, test, lint 명령을 먼저 검증한다 |
| 범위가 모듈 설계서의 M02, M03, DB, 로그인으로 확대된다 | Medium | Medium | 제외 범위를 명시하고, 이후 확장을 위해 포트 인터페이스만 유지한다 |
| Next.js 주요 버전의 설정 방식이 달라진다 | Medium | Low | 설치 버전을 고정하고 공식 문서로 설정을 확인한다 |
| 화면 문구가 한국어 문체 규칙을 위반한다 | Medium | Low | 문구를 `copy.ts`에서 관리하고 금지 표현 검사 테스트를 적용한다 |

## Rollback Strategy

각 단계를 완료하면 `feat/decision-dashboard-mvp` 브랜치에 커밋하고 `phase-N` 태그를 남긴다. 다음으로 로컬 main을 fast-forward로 반영하고, main과 태그를 비공개 원격 저장소(origin, https://github.com/verydeeeeplearning/ai-cost-dashboard)에 push한다. DB 마이그레이션이 없으므로 코드 되돌리기만으로 이전 상태를 복구할 수 있다.

### If Phase 1 Fails
- 생성한 설정 파일, `src/`, `test/`를 삭제하고 기준 커밋으로 되돌린다.

### If Phase 2~4 Fails
- 직전 단계 태그로 되돌린다. Domain과 Application 파일만 변경되므로 화면에는 영향이 없다.

### If Phase 5~7 Fails
- 직전 단계 태그로 되돌린다. 해당 라우트(`/mix`, `/`, `/crossover`)와 Presentation 컴포넌트만 영향을 받는다.

## Progress Tracking

- Phase 1: 100% (2026-09-25 완료, 태그 `phase-1`)
- Phase 2: 100% (2026-09-25 완료, 태그 `phase-2`)
- Phase 3: 100% (2026-09-25 완료. main 반영과 태그 `phase-3`는 사용자 확인 대기)
- Phase 4: 100% (2026-09-25 완료. main 반영과 태그 `phase-4`는 사용자 확인 대기)
- Phase 5: 100% (2026-09-25 완료. main 반영과 태그 `phase-5`는 사용자 확인 대기)
- Phase 6: 100% (2026-09-25 완료. main 반영과 태그 `phase-6`는 사용자 확인 대기)
- Phase 7: 100% (2026-09-25 완료. main 반영과 태그 `phase-7`은 사용자 확인 대기)

Overall: 100% (7단계 완료)

## Notes & Learnings

- 2026-09-25: 사용자 결정을 반영했다. 기술 스택은 Next.js + TypeScript, 범위는 1~7단계 전체, 저장 방식은 파일과 브라우저 저장소이며, 문서 작성 후 1단계를 시작한다.
- 2026-09-25: 첫 화면의 기본 보기는 검토 보기로 설정했다. 사용자가 요청하면 발표 보기로 변경한다.
- 기본 시나리오는 워크북 설정값을 사용한다. 직원 수는 6,000명, 30,000명, 90,000명이고, 업무별 참여율은 80%, 50%, 30%, 2~3%다(Calculation - AI Tokenomics Sum B45:H68).

### Phase 1 기록 (2026-09-25)

- 1단계를 완료했다. Domain 값 객체 파일 5개(`decimal`, `money`, `cost-value`, `quality-tier`, `comparison`)와 오류 파일 1개를 구현했고, 테스트 112개가 통과했다. 또한 Domain 커버리지는 구문, 분기, 함수, 줄 모두 100%다.
- 도구 버전은 호환성 때문에 고정했다. 예를 들어 TypeScript 7은 typescript-eslint가 지원하지 않으므로 6.0.3을 사용하고, ESLint 10은 eslint-plugin-react의 peer 범위를 벗어나므로 9.39.5를 사용한다. 또한 Vitest 5는 vite를 peer 의존성으로 요구하므로 vite 8.3.1을 함께 설치했다.
- Vitest 설정 파일은 `vitest.config.mts`로 작성했다. package.json에 `"type": "module"`이 없으면 Vite가 `.ts` 설정 파일을 CommonJS로 해석하고 경고를 출력하기 때문이다. 또한 pnpm은 unrs-resolver의 빌드 스크립트를 기본으로 차단하므로, package.json의 `pnpm.onlyBuiltDependencies`에 등록했다.
- 품질 기준의 동작을 직접 확인했다. 먼저 규칙을 위반하는 임시 파일 4개로 위반 5건(Domain에서 npm 패키지, Node 내장 모듈, Infrastructure 참조, Application에서 Infrastructure 참조, Presentation에서 Domain 참조)을 감지하는 것을 확인하고 파일을 삭제했다. 다음으로 테스트 파일 1개만 실행하면 `src/domain/**` 커버리지 기준(90%) 미달로 실패하는 것을 확인했다.
- Vitest 5의 text 커버리지 보고서는 커버리지가 100%인 파일을 표에 표시하지 않았다. 따라서 파일별 수치는 `coverage/coverage-summary.json`에서 확인한다.
- 계산 반올림과 표시 반올림을 분리했다. 곱셈과 나눗셈은 소수점 이하 12자리에서 half-even 규칙을 적용하고, 표시용 `toFixed`는 정확한 중간값을 0에서 먼 쪽으로 반올림한다. 따라서 `toFixed` 결과를 다시 계산에 사용하지 않는다.
- `sumCosts`는 구성 요소의 사유 코드가 모두 같으면 그 사유를 유지하고, 사유가 다르면 집계 사유 코드(`INCOMPLETE_COMPONENTS`, `ALL_COMPONENTS_NOT_APPLICABLE`)를 사용한다. 또한 확인된 금액이 없으면 `knownPartial`을 0으로 채우지 않고 필드를 생략한다.
- `rankByCost`는 산정 값만 순위에 포함하고, 같은 금액에는 같은 순위(1, 1, 3)를 부여한다. 따라서 부분 금액이 가장 낮은 미산정 대안도 최저 비용 대안으로 표시하지 않는다.
- `cost-value` 모듈의 공개 함수 목록을 테스트로 고정했다. 따라서 미산정 값을 0으로 변환하는 함수를 추가하면 테스트가 실패하고, 목록을 검토해야 한다.
- 테스트 보조 함수는 `test/support/`에 둔다. `pnpm audit` 결과 알려진 취약점은 없다.

### Phase 2 기록 (2026-09-25)

- 2단계를 완료했다. 테스트는 253개이고, Domain 커버리지는 구문, 분기, 함수, 줄 모두 100%다. 모듈 설계서의 합성 산술 사례 7개 중 6개는 계산 결과로 검증했다. 마지막 사례(같은 입력의 같은 결과 해시)는 이번 단계에서 결과와 근거의 결정성을 검증했고, 해시 값은 4단계의 `inputHash` 테스트에서 검증한다.
- 계획에 없던 파일을 추가했다. 예를 들어 `token-volume.ts`(입력·출력 토큰 값 객체), `units.ts`(730시간, 12개월, 100만 토큰 상수), `shared/input-guards.ts`(입력 범위 검증), `recurring-cost.ts`(반복 비용), `unit-cost.ts`(인당 비용), `formula-ids.ts`(산식 ID, 가정 코드, 사유 코드)다. 따라서 Task 2.11의 단위 변환과 산식 ID 정리는 GREEN 단계에서 함께 반영했다.
- GPU 수는 필요 GPU 수를 올림한 뒤, 임대 또는 구매 단위(`gpusPerUnit`)의 배수로 다시 올림한다. 예를 들어 단위가 16개이면 필요 GPU 7개는 16개로, 95개는 96개로 계산한다. 이 규칙을 모든 배포 방식에 같게 적용하고, 단위 크기만 배포 방식별로 다르게 설정한다.
- 비용 포함 범위는 요소마다 산정(calculated), 가격 포함(bundled), 범위 밖(excluded) 중 하나로 표시한다. 반면 자체 운영 비용의 기간별 결과에는 산정 요소만 포함한다. 따라서 3단계의 비교 조건 점검은 포함 범위 정보로 누락 요소를 판단한다.
- 사용량이 0인 토큰 항목은 단가가 없어도 비용을 0으로 산정한다. 사용량이 0이면 단가와 관계없이 비용이 0이기 때문이다. 반면 사용량이 있는 항목의 단가가 없으면 미산정으로 처리한다. 같은 원칙에 따라 월 수요가 0이면 처리량 근거가 없어도 GPU 수를 0개로 산정한다.
- 커밋 전에 코드 리뷰 에이전트로 Domain 계층 16개 파일의 계산 정확성을 점검했고, 결함은 보고되지 않았다. 다만 직접 점검에서 API 비용과 GPU 수 산정의 수요 0 처리 규칙이 서로 다른 것을 확인했다. 따라서 테스트 2개를 먼저 추가해 실패를 확인한 뒤 GPU 수 산정 규칙을 수정했다.
- 공유 인프라 배분의 반올림 차이는 토큰 비중이 가장 큰 업무에 더한다. 따라서 배분 합계는 배분 전 총액과 항상 같다. 또한 전체 토큰이 0이면 배분을 적용하지 않고 총액만 유지한다.
- 반복 비용 금액은 기간 전체에 같은 값을 적용한다. 워크북처럼 연차별로 인력비가 달라지는 경우는 4단계 기준정보에서 기간별 값으로 표현하는 방안을 검토한다.

### Phase 3 진행 기록 (2026-09-25)

- 3단계 RED 테스트를 작성했고, 사용자 요청에 따라 구현 전 상태를 main에 반영했다. 따라서 main의 최신 커밋에서는 테스트 파일 10개가 실패한다. 이 중 9개는 구현 모듈이 없어서 실패하고, `decimal.test.ts`는 `floor`와 JSON 직렬화 테스트 7건이 실패한다. 또한 `pnpm typecheck`도 같은 이유로 실패하며, 기존 테스트 253개는 통과한다.
- 다음 작업은 GREEN 구현이다. 구현할 함수의 이름, 입력 형식, 반환 형식은 테스트 파일이 정의한다. 따라서 테스트 기대값을 바꾸지 않고 구현으로 통과시키는 것을 원칙으로 한다. 품질 기준을 모두 통과한 뒤에 `phase-3` 태그를 추가하고, main과 태그를 origin에 push한다.
- 미산정 사유 병합 규칙은 `mergeMissingReasons`로 통일한다. 사유가 하나이면 그 사유를 유지하고, 사유가 여러 개이면 `INCOMPLETE_COMPONENTS`를 사용하며, 누락 필드는 입력 순서대로 중복 없이 합친다. 예를 들어 `compareWithBaseline`과 `findCrossover`는 양쪽 값이 서로 다른 사유로 미산정이면 이 규칙으로 사유와 누락 필드를 합친다. 또한 결론 구성 결과는 JSON으로 직렬화하므로, `Decimal.toJSON()`은 정규 문자열을 반환해야 한다.
- 전환 지점 계산에는 백만 토큰당 단가를 그대로 사용한다. 토큰당 단가(약 4.3e-7)로 환산하면 소수점 이하 12자리 고정소수점에서 유효숫자가 6자리만 남기 때문이다. 따라서 금액은 토큰 수 × 백만 토큰당 단가 ÷ 1,000,000 순서로 계산한다.
- 전환 지점 탐색 방식은 다음과 같이 설계했다. 먼저 GPU 수별 구간마다 자체 운영 비용이 API 비용 이하가 되는 최소 토큰 수를 닫힌 형식(closed-form) 식으로 계산한다. 다음으로 후보 구간과 앞뒤 1개 구간을 확인하고, 마지막으로 1개월 기준 엔진 계산(`calculateSelfHostCost`, `calculateApiCost`)으로 결과를 검증한다. 처리량 임계값은 탐색 단위의 배수에서 이진 탐색으로 계산하고, 고정비가 API 비용 이상이면 `FIXED_COST_EXCEEDS`를 반환한다.
- 테스트 기대값은 직접 계산으로 확인했다. 워크북 가정(GPU당 월 2.0B)에서는 월 1~300B 범위에 전환 지점이 없고, GPU당 월 10B이면 전환 지점은 월 약 72.13B다. 또한 월 156,974,400,000 토큰의 처리량 임계값은 GPU당 월 4.1B이며, 이때 GPU 46개의 자체 운영 비용은 $65,482.40이고 API 비용은 $67,264.56이다. 입력 토큰 비중은 워크북 2년차 수요 기준(입력 448,588.8M ÷ 전체 627,897.6M)이다.
- 테스트 제목에서 자리표시자(`%s`) 바로 뒤에 조사나 서술격 조사를 쓰지 않는다. 값에 따라 알맞은 조사 형태가 달라지기 때문이다. 따라서 기존 테스트 파일 10개의 제목을 'ceil(%s) = %s' 또는 '범위를 벗어난 입력값을 거부한다: %s' 형식으로 수정했다.
- 4단계 기준정보 작업에서 확인해야 할 사항이 있다. 워크북의 Open API 단가가 시트마다 다르다. 예를 들어 Infra TCO 시트(H37:I39)는 백만 토큰당 입력·출력 단가를 0.1/0.2, 0.3/0.75, 2.5/5로 기록하고, Calculation - AI Tokenomics Sum 시트(L34:M36)는 0.07/0.2, 0.25/0.75, 2.25/4로 기록한다. 3단계 테스트는 Infra TCO 시트의 Balanced 단가(0.3/0.75)를 사용한다. 따라서 기준정보에는 사용한 값의 원본 셀 위치를 기록하고, 두 값의 차이를 '검증 전' 항목으로 표시해야 한다.

### Phase 3 기록 (2026-09-25)

- 3단계를 완료했다. 검토 반영 전 기준으로 테스트는 359개이고 Domain 커버리지는 구문 99.85%, 분기 99.69%, 함수 100%, 줄 99.85%다. 커버되지 않은 곳은 `crossover.ts`의 방어 분기 1곳이다. 전환 지점 탐색은 시작 전에 미산정 여부를 확인하므로 탐색 중에는 이 분기에 도달하지 않는다.
- 사용자 피드백을 반영했다. 모든 비용은 계산 엔진 함수로 계산하고 엔진 밖에 비용 산식을 다시 적지 않는다. 처음 구현한 전환 지점 탐색은 속도를 높이려고 API 비용이 목표 금액에 닿는 사용량을 `(목표 금액 − 고정비) × 1,000,000 ÷ 백만 토큰당 단가` 식으로 추정했다. 이 식은 엔진의 API 비용 산식을 엔진 밖에 한 번 더 적은 코드여서 제거했다.
- API 대안의 기간 비용은 새 엔진 함수 `calculateApiOptionCost`로 계산한다. 사용량별 토큰 비용과 대안 단위 고정비(반복 비용)를 함께 계산하며 업무별 조합(`mix.ts`)과 전환 지점(`crossover.ts`)이 같은 함수를 사용한다. 요소별 반복 비용은 `calculateRecurringComponents`로 계산하고 자체 운영 비용 계산도 이 함수를 사용한다. 입력·출력 토큰 분할은 값 객체 함수 `splitTokenVolume`에 두었다.
- 진행 기록에 적은 전환 지점 설계(GPU 수 구간별 닫힌 형식 식)는 사용하지 않는다. 비용 산식을 엔진 밖에 다시 적어야 하기 때문이다. 새 탐색은 계산 엔진의 월 비용만 사용한다. 사용량 T에서 자체 운영 비용이 더 높으면 API 비용이 T의 자체 운영 비용에 처음 닿는 사용량 X 전까지는 전환 지점이 없다. 자체 운영 비용은 GPU 수가 늘 때만 증가하고 API 비용은 사용량에 따라 증가하기 때문이다. 탐색은 X로 건너뛰는 과정을 반복하며 X는 API 비용을 이진 탐색해 1토큰 단위로 찾는다. 결과는 진행 기록의 직접 계산과 같다. 처리량 10B이면 전환 지점은 월 72,133,318,263 토큰이다. 월 156,974,400,000 토큰의 처리량 임계값은 GPU당 월 4.1B다.
- 탐색 시간을 측정했다. 워크북 가정(월 1~300B)에서는 1~6ms가 걸렸다. 자체 운영 고정비가 0원이고 두 방식의 토큰당 비용 차이가 0.05% 이내이며 범위가 월 0.1~1000B인 조건에서는 약 1초가 걸렸다. 건너뛰기 횟수가 GPU 수 구간 수만큼 늘어나서다. 7단계에서 화면에 적용할 때 Web Worker 실행이나 엔진 값만 쓰는 탐색 개선을 검토한다.
- 사유 코드는 `src/domain/shared/reason-codes.ts` 한 파일에 모았다(Task 3.10). 미산정·적용 불가 사유, 탐색 결과 사유, 조건 충족·비교 조건·결론 표시 조건 코드, 선택 오류 사유가 모두 이 파일에 있다. `cost-value.ts`는 공개 API를 유지하려고 `COST_AGGREGATE_REASON`을 다시 내보내고 `sumCosts`는 `mergeMissingReasons`로 미산정 사유를 합친다.
- 정책 함수의 이름과 입력 형식은 RED 테스트가 정한 형식을 유지했다. 세 정책의 결과는 같은 구조로 맞췄다. 결과는 모두 동결한 객체이고 위반·문제·사유 목록의 항목은 `code`로 구분한다.
- 업무별 조합에 입력 검증을 추가하고 테스트 6건을 보강했다. 업무·배포 방식·기간 ID가 중복되거나 같은 업무와 기간의 수요가 두 번 있거나 기간이 0개월 이하이면 거부한다. 선택은 `Object.hasOwn`으로 읽으므로 업무 ID가 `constructor`여도 프로토타입 속성을 선택으로 읽지 않는다.
- 결정 질문 유형은 개선안 보고서 시안 A의 질문 탭 3개(필요 예산, 배포 방식 선택, 비용 절감 기회)에 맞춰 `budget`, `deployment_mix`, `savings`로 정했다.
- 민감도의 변화 폭은 낮음·기준·높음 총비용의 최댓값과 최솟값의 차이다. 적용 불가 값이 있으면 변화 폭도 적용 불가이고 미산정 값이 있으면 미산정이다. 기준안 비교도 같은 우선순위(적용 불가, 미산정, 산정)를 따른다.
- 비교 조건 점검의 누락 요소는 다른 대안이 산정하거나 가격에 포함한 비용 요소 중 해당 대안이 범위 밖으로 둔 요소다. 모든 대안이 범위 밖으로 둔 요소는 누락으로 보지 않는다.
- 공유 비용의 배분 비중은 업무별 월 토큰이다. 같은 기간의 업무는 개월 수가 같으므로 기간 토큰으로 배분한 결과와 같다.
- 커밋 후 코드 검토 에이전트의 지적 사항을 반영했다(테스트 8건 추가, 전체 367개). 처리량 임계값을 찾지 못한 사유에 GPU 최소 단위 비용을 반영하려고 `MIN_CAPACITY_COST_EXCEEDS`를 추가했다. 처리량을 월 토큰 × 여유율 이상으로 높이면 GPU 1개로 수요를 처리하므로 그때의 엔진 비용이 도달 가능한 최소 비용이다. 수요가 모두 0인 기간에는 배분할 수 없는 공유 비용을 업무별 $0이 아니라 적용 불가(`ZERO_ALLOCATION_WEIGHT`)로 표시한다.
- GPU 수 산정을 보정했다. 몫을 올림한 GPU 수의 처리량 합계가 수요보다 작으면 1개를 더하므로 수요가 있으면 GPU는 1개 이상이다. 탐색 단위 개수는 반올림으로 최대 처리량을 넘지 않게 줄이고, 통화가 다른 두 대안의 전환 지점 분석, 같은 비용 요소의 중복 지정, 정의되지 않은 업무·기간의 수요는 거부한다.
- 결론 표시 조건은 적용 불가 값을 통과시키지만 결론 구성은 산정되지 않은 총비용을 거부한다. 4단계 유스케이스는 총비용이 산정 값일 때만 권장 조합을 구성한다.
- 이번 작업은 `claude/dreamy-meitner-ifb0we` 브랜치에 커밋하고 push했다. main 반영과 `phase-3` 태그는 사용자 확인 후 진행한다.

### Phase 4 기록 (2026-09-25)

- 4단계를 완료했다. 테스트는 597개이고 커버리지는 Application이 구문 100%, 분기 98.23%이며 Infrastructure가 구문 98.73%, 분기 91.39%다.
- 유스케이스는 실행할 때마다 기준정보 릴리스를 한 번 조회해 고정한다. 입력 검사, 계산 모델 생성, 입력 해시 계산은 `prepareScenario`가 맡고 계산 중에는 릴리스를 다시 조회하지 않는다.
- 입력 해시는 엔진 버전, 릴리스 ID, 정규화한 시나리오 입력을 SHA-256으로 계산한 값이다. 기간과 업무는 ID 순으로 정렬하고 10진 문자열은 정규 문자열로 바꾸며 객체 속성은 이름 순으로 직렬화한다. 계산 실행 ID는 해시의 앞 16자리로 만든다. 전환 지점 화면의 조작 값도 해시에 포함한다.
- SHA-256은 WebCrypto 대신 직접 구현했다. WebCrypto는 보안 컨텍스트(HTTPS, localhost)에서만 동작해서 실행 환경마다 결과가 달라질 수 있기 때문이다. 표준 시험 벡터 3개와 Node.js SHA-256 비교(무작위 문자열 200개, 블록 경계 길이)로 검증했다. 입력을 식별하는 용도이며 보안 목적으로 쓰지 않는다.
- 조합 표의 칸 금액은 그 칸을 선택한 조합을 계산 엔진으로 다시 계산해 구한다. 해당 업무의 선택만 바꾸므로 공유 GPU 수와 고정비 배분도 함께 바뀐다. 워크북 기준정보(업무 4개, 대안 9개)의 조합 화면 계산은 약 36ms가 걸렸다.
- 품질 조건을 설정하지 않은 업무(requiredTier가 null)는 가장 낮은 등급을 요구 등급으로 사용해 모든 대안을 비교한다. 결론은 표시하지 않는다.
- 결론 표시 조건은 질문마다 점검한다. 필요 예산은 선택 조합의 비용과 비교 조건만 확인한다. 배포 방식 선택과 비용 절감은 기준안의 비용과 비교 조건도 확인한다. 처리량의 영향도 질문마다 판단한다. 필요 예산은 처리량 가정 범위에서 누적 금액이 바뀌면 조건부 결론이다. 나머지 두 질문은 선택 조합과 기준안의 우열이 바뀔 때 조건부로 표시한다.
- 결론이 유지되는 처리량 조건은 가정 범위(낮음·높음 배수) 안에서 탐색 단위의 배수를 이진 탐색해 찾는다. 기준 처리량의 우열이 높은 처리량의 우열과 같으면 `THROUGHPUT_AT_LEAST`, 다르면 `THROUGHPUT_BELOW`로 표시한다. 조건 코드는 `reason-codes.ts`의 `DECISION_CONDITION_CODES`에 추가했다.
- 결론이 달라지는 처리량(전환 조건)은 선택 조합의 GPU 임대 대안을 우선 사용한다. 선택 조합에 없으면 기준정보의 전환 지점 기본 대안을 쓴다. 비교 대상은 사용량이 있는 마지막 기간의 월 사용량에서 엔진 월 비용이 가장 낮은 같은 등급 API 대안이다. 워크북 기본 시나리오에서는 3년차 월 142.7B 토큰 기준 GPU당 월 4.2B가 임계값이다. 3단계의 직접 계산(월 156.974B에서 4.1B)과 같은 범위의 값이다.
- 구현 중 Domain 결함 1건을 찾았다. `findThroughputThreshold`는 API 비용의 미산정만 확인해서 GPU 단가가 없으면 탐색 중에 예외가 발생했다. 실패하는 테스트 2건을 먼저 추가한 뒤 탐색 전에 GPU 비용의 미산정 여부도 확인해 두 사유를 합치도록 수정했다.
- 기준정보 규칙 4개를 추가했다. 가정 배수는 0보다 커야 하고 높음 배수는 낮음 배수 이상이어야 한다. 운영 고정비는 월 금액이나 연 금액만 허용한다. 전환 지점 기본 대안에는 품질 등급이 같은 API 대안이 있어야 한다.
- 전환 지점 화면에서 사용자가 운영 고정비를 입력하면 인력비 하나로 계산한다. 기준정보의 운영 고정비는 인력비와 소프트웨어 비용으로 나뉘지만 화면은 월 합계 하나만 조작하기 때문이다. 운영 고정비의 월 금액도 계산 엔진의 반복 비용 계산으로 구한다.
- 차트 표본 위치는 로그 간격을 부동소수점으로 계산한 뒤 정수로 반올림한다. 부동소수점은 표본 위치에만 쓰고 금액은 표본마다 계산 엔진으로 계산한다.
- 공유 링크는 JSON을 UTF-8 base64url로 부호화한다. 손상된 문자열, 잘못된 UTF-8, 정의되지 않은 속성, `__proto__` 키는 SHARE_STATE_INVALID로 거부하고 버전이 다르면 SHARE_STATE_VERSION_MISMATCH로 거부한다. zod 4의 레코드 스키마는 `__proto__` 키를 오류 없이 버려서 JSON 해석 단계에서 먼저 거부한다.
- 브라우저 저장소는 호출할 때마다 가져온다. 브라우저에 따라 localStorage에 접근하는 순간 예외가 발생하기 때문이다. 손상된 항목을 조회하면 새 오류 코드 STORED_SCENARIO_INVALID를 반환하고 목록에서는 제외한다.
- CSV는 RFC 4180 형식(CRLF, 큰따옴표 인용)이고 UTF-8 BOM으로 시작한다. 수식으로 해석될 수 있는 문자열(=, +, -, @, 탭, CR로 시작)에는 작은따옴표를 붙이며 음수와 소수는 그대로 둔다.
- 테스트 보조 함수 이름을 `useCase`에서 `createUseCase`로 바꿨다. use로 시작하는 함수 이름은 ESLint가 React Hook으로 판단해 규칙 위반으로 보고하기 때문이다.
- 커밋 전에 코드 검토 에이전트로 4단계 변경을 점검했다. 계산 규칙 7개(엔진 밖 비용 산식 금지, 미산정·적용 불가 값의 0 변환 금지, 선택 조합만 합산, 단가 조건 하나, 릴리스 한 번 조회, 결정적 입력 해시, 계층 의존 규칙)를 위반한 곳은 없었다. SHA-256은 700개가 넘는 입력으로 Node.js 결과와 비교했다.
- 검토에서 확인한 결함은 실패하는 테스트를 먼저 추가한 뒤 고쳤다.
  - 저장소와 공유 링크가 다시 읽을 수 없는 값을 기록할 수 있었다. 이제 쓰기 전에 읽기와 같은 스키마로 검사한다. 10진 문자열은 입력 검사, 저장소, 공유 링크 모두 40자까지 받는다(`MAX_DECIMAL_TEXT_LENGTH`, 오류 코드 TOO_LONG).
  - 기준정보 적재 단계가 Domain 규칙 일부를 검사하지 않아서 기준정보의 오류가 사용자 입력 오류로 보고되었다. 이제 적재 단계에서 거부한다. 대상은 연산 비용을 가격 포함 요소로 지정한 경우, 같은 비용 요소의 반복 비용 중복, API 대안의 GPU 수 기준 금액, 반복 비용 요소와 가격 포함 요소의 중복, 운영 고정비의 요소 중복, 업무 조건을 충족하지 않는 기본 선택이다.
  - 칸 근거의 순서가 계산 순서와 달랐다. 이제 수요, 직접 비용, GPU 수, 요소별 비용, 공유 비용 배분 순서로 기록한다.
  - 전환 지점 사용량 범위의 최솟값 오류와 탐색 단위 오류가 다른 필드 경로로 보고되었다. 필드마다 따로 보고하도록 고쳤다.
  - GPU당 월 처리량이 아주 작으면 민감도 분석의 배수를 곱한 값이 0이 되어 결론 구성이 실패했다. 처리량 입력의 최솟값을 GPU당 월 1토큰으로 정했다.
  - 전환 지점 화면을 기본 설정으로 열면 다른 화면과 같은 계산 실행 ID를 쓴다. 조작 값이 모두 기본값이면 입력 해시에 조작 값을 넣지 않기 때문이다.
  - 처리량 하한 조건(`THROUGHPUT_AT_LEAST`)은 탐색 단위 때문에 기준 처리량보다 크게 나올 수 있어서 기준 처리량으로 제한했다. 선택 조합과 기준안에 단위 크기가 다른 GPU 대안이 함께 있으면 우열이 여러 번 바뀔 수 있다. 이때 조건 값은 근삿값이다.
  - 전환 지점 분석의 사용량에는 자체 운영 대안과 같은 등급의 API 대안을 모두 쓸 수 있는 업무만 포함한다.
  - 테스트 제목과 검증 내용이 어긋난 테스트 4건을 바로잡았다. 대상은 릴리스 지정, 계산 실행 ID 일치, `__proto__` 키 거부, 릴리스 1회 조회 검증이다.
- 반영하지 않은 지적이 하나 있다. 단위 단가를 쓰는 대안도 단가가 없으면 누락 필드를 `pricePerGpu`로 표시한다. 두 단가가 모두 없을 때는 어느 단가가 필요했는지 계산 엔진이 알 수 없어서다. 화면은 이 필드를 'GPU 단가'로 표시한다.

### Phase 5 기록 (2026-09-25)

- 5단계를 완료했다. 테스트는 694개(E2E 5개 별도)이고 Presentation 커버리지는 구문 96.32%, 분기 76.81%, 함수 99.24%, 줄 96.17%다.
- `/mix` 화면은 계산을 브라우저에서 실행한다. 화면 컴포넌트는 유스케이스를 함수 속성(`MixServices`)으로 받고 계산 엔진을 직접 호출하지 않는다. 의존성 조립(`createContainer`)은 Next.js 라우트 계층(`src/app`)에서만 가져온다.
- 입력이 바뀌면 다시 계산한다. 결과에는 계산에 쓴 입력을 함께 보관한다. 계산 중이거나 입력 오류가 있으면 이전 결과를 흐리게 표시하고 '이전 입력 기준'이라고 알린다. 이전 금액을 새 결과처럼 보여주지 않기 위해서다. 상태를 효과(effect) 안에서 바로 바꾸지 않고 비동기 결과에서만 바꾸므로 React Hook 린트 규칙을 지킨다.
- 시나리오는 주소의 `s` 파라미터(공유 상태 코덱으로 부호화)에 기록하고 화면 이동 링크에도 붙인다. 새로 고치거나 화면을 옮겨도 입력과 선택이 그대로 남는다. 손상된 상태는 기본값으로 대체하지 않고 사유를 알린 뒤 사용자가 기본 시나리오로 시작할지 고르게 한다.
- 참여율은 백분율로 입력받는다. 백분율과 비율은 소수점 위치만 옮기는 문자열 변환으로 바꾸므로 부동소수점 오차가 없다. 형식이 잘못된 입력은 그대로 전달해 유스케이스가 필드 경로와 함께 오류를 알리게 한다.
- 화면 표시용 금액과 토큰은 `Intl.NumberFormat`으로 줄여 표기한다(예: `$22.4K`, `52.3B 토큰`). 표시 형식은 결과 문자열을 바꾸기만 하고 다시 계산에 쓰지 않는다. 선택한 대안별 누적 금액이 필요해 Application DTO에 `selected.options`를 추가했다. 화면에서 금액을 더하지 않기 위해서다.
- 칸 선택 버튼의 접근성 이름에 금액이나 미산정 사유를 넣었다. 처음 구현에서는 '업무 · 대안'만 이름으로 써서 화면 낭독기가 금액을 읽지 않았다. 근거 보기는 대화 상자로 열고 닫기 버튼에 초점을 둔다. Esc 키로 닫으면 열기 전 요소로 초점을 돌려준다.
- 컴포넌트 테스트는 Vitest 프로젝트 설정으로 jsdom 환경에서 실행한다(`test/unit/presentation/**/*.test.tsx`). 테스트용 화면 DTO는 합성 기준정보로 실제 유스케이스를 실행해 만든다(`test/support/presentation.ts`).
- 설치된 Playwright 1.63은 Chromium r1243을 찾지만 원격 실행 환경에는 r1194만 있다. 이 경로(`/opt/pw-browsers/chromium`)가 있으면 그 실행 파일을 쓰도록 설정했다(`PLAYWRIGHT_CHROMIUM_EXECUTABLE`로 바꿀 수 있다). E2E는 `pnpm build`와 `pnpm start`로 띄운 서버에서 실행한다.
- 다크 모드와 400px 화면을 스크린숏으로 확인했다. 세 경우 모두 페이지 가로 넘침은 0px이다. 넓은 조합 표는 표 영역 안에서만 가로로 스크롤된다. 확인 중에 열 머리글의 등급 중복 표기를 GPU 대안의 단가 조건 표기로 바꿨다. 긴 모델 이름은 두 줄까지만 보이게 줄였다. 전체 이름은 제목(title)과 근거 보기에서 확인한다.

### Phase 6 기록 (2026-09-25)

- 6단계를 완료했다. 테스트는 728개(E2E 10개 별도)이고 Presentation 커버리지는 구문 94.23%, 분기 76.57%, 함수 97.31%, 줄 94.15%다.
- 첫 화면(`/`)은 결정 질문 세 개(필요 예산, 배포 방식 선택, 비용 절감 기회)를 탭으로 나눠 보여준다. 결론 문장은 Application이 만든 결론 항목(질문, 상태, 선택, 조건, 사유)을 규칙 템플릿에 넣어 만들고 LLM을 쓰지 않는다(`statement-text.ts`). 금액은 유스케이스 결과의 표시 형식만 바꿔 넣으며 화면에서 다시 계산하지 않는다.
- 한국어 조사는 앞말의 받침에 따라 바뀐다(은/는, 이/가). 이름과 금액이 어떤 글자로 끝나도 문장이 맞도록 '…이다', '…이며', '…의 월 비용이 …보다 낮다'처럼 조사가 바뀌지 않는 문형만 템플릿에 썼다.
- 보기를 바꿔도 다시 계산하지 않는다. 발표 보기는 결론 카드, 전환 조건, 기준안 대비 카드만 보여주고 검토 보기는 결론 표시 조건 점검, 확인할 가정, 기간별 비용 표를 더한다. 두 보기가 같은 계산 결과를 쓰므로 계산 실행 ID도 같다.
- 공유 링크는 주소의 `s` 파라미터에 시나리오, 보기 방식, 결정 질문을 함께 담는다. 처음 표시할 때와 탭이나 보기를 바꿀 때 현재 주소도 같은 형식으로 고친다(기록을 새로 만들지 않는다). 새 페이지에서 링크를 열면 같은 화면을 복원하는지 E2E로 확인했다. 공유 상태의 결정 질문 타입은 임의 문자열에서 결정 질문 DTO 타입으로 좁혔다. 클립보드에 복사할 수 없으면 링크를 입력칸에 표시하고 직접 복사하도록 안내한다.
- CSV 내보내기는 `ExportResultCsv` 유스케이스가 만든 파일을 브라우저에서 내려받는다. 필수 열(업무, 배포 방식, 기간, 상태, 금액, 통화, 사유, 기준정보 버전, 계산 실행 ID)은 E2E에서 내려받은 파일로 확인했다.
- 질문 탭은 WAI-ARIA 탭 패턴을 따른다. 선택한 탭만 Tab 키로 들어가고 좌우 화살표, Home, End 키로 옮기면 바로 선택한다.
- Next.js의 경로 안내 요소(route announcer)도 `role="alert"`를 가진다. 손상된 공유 링크를 검사하는 E2E가 알림 두 개를 찾아 실패해서 검색 범위를 `main` 영역으로 좁혔다.
- 다크 모드와 400px 화면을 스크린숏으로 확인했다. 세 경우 모두 페이지 가로 넘침은 0px이고 좁은 화면에서는 카드가 한 열로 쌓인다. 확인 중에 계산 기록 줄(기준정보 버전과 계산 실행 ID)을 도구 막대 바로 아래로 옮겼다. 카드 높이도 가장 긴 카드에 맞춰 늘어나지 않게 했다.

### Phase 7 기록 (2026-09-25)

- 7단계를 완료했다. 테스트는 827개(E2E 14개 별도)이고 Presentation 커버리지는 구문 95.48%, 분기 80.80%, 함수 97.69%, 줄 95.59%다.
- `/crossover` 화면은 시안 B의 구성(월 사용량 막대와 연차 버튼, GPU당 월 처리량, 운영 고정비, 로그 축 차트, 월 비용 순위, 비교 결과 문장)을 따른다. 시안의 품질 등급 버튼과 GPU 시간당 단가 선택 대신 자체 운영 대안 선택을 두었다. 등급은 자체 운영 대안의 등급으로 정하고, 단가는 모든 화면이 함께 쓰는 시나리오의 단가 조건으로 정하기 때문이다.
- 이 화면은 권장 문장을 만들지 않고 '비교 결과'만 표시한다. 처리량이 추정값이면 전환 지점과 처리량 임계값이 이 가정에 따라 달라진다고 경고한다.
- 선택 사용량의 월 비용 순위, 가장 낮은 대안과 두 번째 대안의 차이는 계산 엔진(`compareMonthlyCosts`)으로 구한다. 화면은 금액을 더하거나 빼지 않는다. 순위의 금액마다 근거 보기(GPU 수, 임대비, 운영비의 산식과 원본 위치)를 연다. 금액마다 근거를 보여주려고 월 비용과 근거를 함께 반환하는 계산 엔진 함수(`apiMonthlyCostDetailAt`, `selfHostMonthlyCostDetailAt`)를 추가했다.
- 차트는 SVG로 직접 그린다. 척도, 눈금(사용량은 1·3·10 간격, 금액은 10의 거듭제곱), 곡선 경로, 선택 사용량과 전환 지점의 위치는 뷰 모델(`crossover-chart.ts`)에서 계산했다. 부동소수점은 화면 위치를 정할 때만 쓰고 위치 값을 금액 계산에 다시 쓰지 않는다. 미산정 점에서는 선을 끊으며 표 보기도 같은 값을 '미산정'으로 표시한다.
- 측정 도구는 GPU당 초당 토큰을 보고한다. 월 처리량으로 바꾸는 가동률(0.75, Infra TCO!AD49 메모)을 코드에 적지 않고 기준정보 릴리스에 추가했다. 계산 엔진(`monthlyThroughputOf`)이 초당 토큰 × 3,600초 × 730시간 × 가동률로 월 처리량을 구하고 1토큰 미만은 버린다.
- CSV 파서(`ThroughputCsvParser`)는 따옴표, CRLF, BOM, 한국어·영문 머리글을 처리한다. 형식이 잘못된 행은 스프레드시트 행 번호와 함께 반환한다. 필수 열 누락, 닫히지 않은 따옴표, 1MB 또는 1,000행 초과는 파일 오류(`INVALID_MEASUREMENT_FILE`)다. 값의 범위(양수, 달력 날짜, 글자 수, 변환 후 1토큰 이상)는 유스케이스가 검사한다.
- 측정값을 적용하면 시나리오의 처리량이 측정값(출처, 측정일)으로 바뀌고 주소에 기록된다. 다른 화면으로 옮기거나 새로 고쳐도 유지되는지 E2E로 확인했다. 처리량 출처 문자열은 출처, 모델, 하드웨어, 응답 속도를 이어 만든다. 공유 링크의 글자 수 제한(200자)을 넘지 않도록 열별 글자 수를 제한했다.
- 기본 시나리오의 전환 지점 분석 1회는 약 15~30ms가 걸렸다. 입력할 때마다 다시 계산해도 화면이 멈추지 않으므로 Web Worker는 도입하지 않았다.
- 다크 모드와 400px 화면을 스크린숏으로 확인했다. 가로 넘침은 0px이다. 확인 중에 곡선 끝 이름표가 잘려 넓은 화면의 오른쪽 여백을 184px로 늘렸다. 좁은 화면에서는 '선택 143B' 표시가 잘려 오른쪽 끝 근처에서는 선의 왼쪽에 두었다.
- jsdom의 user-event는 range 입력의 키보드 조작을 지원하지 않는다. 사용량 막대 테스트는 change 이벤트로 확인했고, 실제 브라우저 동작은 E2E의 연차 버튼과 막대 표시값(aria-valuetext)으로 확인했다.

### 성공 기준 점검 (2026-09-25)

- 7단계를 마친 뒤 성공 기준 8개를 코드와 테스트로 다시 확인했다. 금액 근거 기준 하나가 일부 화면에서 충족되지 않아 보완했다.
- 보완 전에는 조합 표의 칸 금액과 전환 지점 화면의 월 비용만 근거 보기를 열 수 있었다. 조합 화면의 합계, 의사결정 요약 화면의 기준안 대비 금액과 기간별 비용 표에는 근거 보기가 없었다.
- 합계 근거 보기(`totals-evidence.ts`)를 추가했다. 선택 조합과 기준안의 합계는 기간마다 대안별 금액과 산식(GPU 수, 토큰 비용, 비용 요소)을 보여준 뒤 마지막에 누적 산식을 둔다. 기준안 대비 차이는 차이 산식과 두 조합의 누적 근거로 설명한다. 유스케이스가 계산한 금액과 근거를 모으기만 하며 화면에서 금액을 다시 계산하지 않는다.
- 의사결정 요약 화면은 합계 근거를 얻으려고 업무별 조합 유스케이스도 호출한다. 같은 시나리오로 계산하므로 계산 실행 ID가 같다. 근거 버튼은 검토 보기에만 둔다.
- 전환 지점 차트의 곡선 점은 표 보기로 금액을 확인한다. 곡선 점마다 근거 보기를 두지 않았으며, 산식과 입력값은 사용량을 그 점으로 옮긴 뒤 순위의 근거 보기에서 확인한다.
- 확인할 가정 카드에는 변화 폭의 산식(낮음, 기준, 높음 값으로 다시 계산한 누적 금액 중 최댓값과 최솟값의 차이)과 가정의 원본 위치를 표시했다.
- 근거 입력값 가운데 누적 비용의 '기간 비용(annual)'과 공유 비용 배분의 '토큰(tokens)'은 화면 이름이 없어 영문으로 보였다. 계산 엔진이 기록하는 입력값 이름마다 화면 이름이 있는지 확인하는 테스트를 추가했다.

| 성공 기준 | 확인한 테스트 |
|-----------|---------------|
| 미산정·적용 불가를 0으로 표시하지 않음 | `cost-value-cell`, `crossover-chart`(표 보기), `export-result-csv`(빈 칸과 사유) |
| 선택한 조합만 합산 | `mix`(선택하지 않은 대안 제외), `mix-summary` |
| 같은 단가 조건과 GPU 산정 규칙, 포함 범위 경고 | `scenario-model`, `comparability`, `mix-summary`, `comparability-checklist` |
| 결론 표시 조건 | `decision-gate`, `decision-card`, `crossover-text`(비교 결과만 표시) |
| 금액 근거 | `evidence-drawer`, `totals-evidence`, `crossover-screen`, E2E(조합, 요약, 전환 지점) |
| 공유 링크 복원 | `url-share-state-codec`, E2E(요약 화면 공유 링크, 측정값 적용 후 새로 고침) |
| 추정 처리량 경고 | `throughput-source-banner`, E2E(전환 지점) |
| 키보드 조작 | `mix-matrix`(Enter, Space 선택), `question-tabs`(화살표, Home, End), `evidence-drawer`(Esc) |
