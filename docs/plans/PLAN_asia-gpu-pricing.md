# Implementation Plan: 아시아 지역 GPU 가격 기준

**Status**: 운영 배포 완료(e9eaa20), 운영 로그인과 가격 발행자 역할 확인 완료, 운영 수집·발행 확인 대기
**Started**: 2026-10-01
**Last Updated**: 2026-10-01

**CRITICAL INSTRUCTIONS**: 단계를 마칠 때마다 다음을 수행한다.

1. 완료한 작업의 체크박스를 표시한다.
2. 품질 명령 11개를 실행한다.
3. Quality Gate 항목을 모두 확인한다.
4. 'Last Updated' 날짜를 갱신한다.
5. Notes & Learnings에 결과를 기록한다.
6. 위 항목을 마친 뒤 다음 단계로 진행한다.

품질 기준을 건너뛰거나, 실패한 검사를 남긴 채 다음 단계로 진행하지 않는다.

## Overview

### Feature Description

GPU 하드웨어 비교 화면의 기본 가격은 공개 온디맨드 가격의 중앙값이다. 그러나 현재 GPU 가격 목록은 미국 지역(us-east-1, eastus, us-central1) 가격이 대부분이므로, 한국에서 GPU를 임대하는 조직의 비용과 차이가 있다. 예를 들어 2026-10-01 조회 기준 Azure H100 VM의 시간당 가격은 eastus가 98.32달러이고, koreacentral(서울)이 132.732달러다. 따라서 이 작업은 서울, 도쿄, 싱가포르 지역의 공개 가격을 가격 목록에 추가하고, 하드웨어 비교 화면에서 '가격 지역'을 '기본'과 '아시아(서울·도쿄·싱가포르)' 중에서 선택할 수 있게 한다.

2026-10-01 사용자 승인으로 범위는 서울, 도쿄, 싱가포르 3개 도시다. 또한 사용자 지시에 따라 이 작업은 작업 브랜치가 아니라 main에서 진행하고, main push는 사용자 확인을 받은 뒤 실행한다.

### Success Criteria

- [x] GPU 가격 항목이 지역(region)을 기록하고, 아시아 지역 집합(서울·도쿄·싱가포르)을 도메인 규칙으로 정의한다.
- [x] 가격 지역이 '아시아'이면, 공개 온디맨드 중앙값을 아시아 지역 항목과 전 지역 공통 가격 항목만으로 계산한다.
- [x] 가격 지역이 '기본'이면, 기존 중앙값과 같은 결과를 계산한다(기존 시나리오와 화면 결과가 바뀌지 않는다).
- [x] 번들 GPU 가격 목록에 AWS와 Azure의 아시아 지역 가격을 추가하고, 기존 항목에 지역을 기록한다.
- [x] AWS EC2 수집기가 서울, 도쿄, 싱가포르 가격 파일을 수집하고, Azure 수집기가 도쿄(japaneast)를 수집한다.
- [x] 발행 릴리스의 GPU 가격 목록이 아시아 지역 가격을 별도 항목(ID 접미어 `-asia`)으로 만든다.
- [x] 하드웨어 비교 화면에서 가격 지역을 선택할 수 있고, 선택 값이 공유 주소와 '대안으로 적용'에 반영된다.

## Architecture Decisions (Clean Architecture)

### Layer Mapping for This Feature

| Layer | Components | Responsibility |
|-------|-----------|---------------|
| Domain | `gpu-price-selection.ts`(`GpuPriceEntry.region`, `PriceRegionScope`, `ASIA_PRICE_REGIONS`, `inPriceRegionScope`) | 지역 범위 규칙과 범위별 중앙값 |
| Application | `release-gpu-prices.ts`, `hardware-plans.ts`, `comparison-input.ts`, `hardware-comparison-dto.ts`, DTO | 발행 가격의 지역 묶음, 조작 값 검증과 전달, 화면 DTO |
| Infrastructure | `gpu-price-catalog-schema.ts`, `gpu-prices/2026-10.json`, `bundled-benchmarks.ts`, AWS·Azure·OCI 수집기 | 가격 목록 형식, 번들 자료, 원문 수집 |
| Presentation | `hardware-comparison-screen.tsx`, `hardware-screen-state.ts`, `copy.ts` | 가격 지역 선택, 항목의 지역 표시, 공유 주소 |

### Key Decisions

| Decision | Rationale | Trade-offs |
|----------|-----------|------------|
| 가격 지역 범위는 '기본(default)'과 '아시아(asia)' 2가지다. '기본'은 아시아 지역 항목을 제외한 기존 항목이다. | 기존 중앙값과 결과를 같게 유지해야 한다. 아시아 항목을 '기본'에 포함하면, 같은 공급업체가 2번 계산되어 기존 결과가 바뀐다. | '기본'은 미국 지역 중심이며, 화면 문구로 이 점을 안내해야 한다. |
| 지역은 클라우드 지역 코드(예를 들어 `ap-northeast-2`, `koreacentral`)로 기록하고, 전 지역 같은 가격은 `global`로 기록한다. | 공급업체 원문의 지역 코드를 그대로 사용하면, 수집기와 번들 자료가 같은 값을 사용할 수 있다. OCI는 공개 가격이 전 지역 같으므로 두 범위에 모두 포함한다. | 지역 코드와 도시의 대응은 도메인 집합으로 관리해야 한다. |
| 아시아 범위에 지역이 없는 항목(지역을 공개하지 않는 GPU 전문 클라우드)은 포함하지 않는다. | 지역을 확인하지 못한 가격을 아시아 가격으로 계산하면, 기준이 불명확해진다. | 아시아 범위의 공급업체 수가 적다(주로 AWS, Azure, OCI). |
| 아시아 범위에 공개 가격이 없는 하드웨어는 '기본'으로 대체하지 않고, 공개 가격이 없는 경우와 같이 처리한다. | 공급업체 구분(E8)의 범위 규칙과 같은 방식이다. 다른 지역 가격으로 대체하면, 선택한 기준과 결과가 일치하지 않는다. | 해당 하드웨어(예를 들어 MI325X)는 참고 추정가 또는 '가격 입력 필요'로 표시한다. |
| 발행 릴리스의 가격은 아시아 지역 묶음을 별도 항목 ID(`<공급업체>-<하드웨어>-<요금 조건>-asia`)로 만든다. | 기존 항목 ID를 유지하므로, 사용자가 선택한 기존 항목 ID가 바뀌지 않는다. 같은 묶음 안에서는 기존 규칙과 같이 가장 낮은 지역 1개를 사용한다. | 공급업체마다 항목이 최대 2개(기본, 아시아)다. |
| 번들 가격 목록은 새 파일(`2026-10.json`, `gpu-prices-2026-10`)로 추가한다. | 번들 목록 규칙('목록 파일을 바꾸면, 파일의 catalogId와 함께 바꾼다')을 따른다. 현재 자료 감시가 목록 ID 변경으로 새 가격을 알린다. | 이전 파일(`2026-09.json`)은 기록으로 보존하고, 불러오기에서는 사용하지 않는다. |
| 수집기의 parserVersion은 바꾸지 않는다. | 행 형식과 해석 규칙은 같고 수집 지역만 늘어난다. parserVersion을 바꾸면, 운영 DB의 출처 등록 값을 함께 바꿔야 한다. | 지역이 늘어난 첫 수집은 새 후보 행을 많이 만든다. 검토자가 `/settings/data`에서 확인한다. |
| 가격 지역은 화면 조작 값(`HardwareComparisonSettings.priceRegion`)이며, 시나리오 형식을 바꾸지 않는다. | 대안으로 적용하면, 선택한 가격이 시나리오의 하드웨어 가격 입력으로 고정된다. 따라서 시나리오 해시와 저장 형식은 바뀌지 않는다. | 저장된 시나리오에는 가격 지역 선택 자체가 남지 않고, 가격 항목의 출처로만 남는다. |

## Dependencies

### Required Before Starting

- [x] 사용자 승인: 범위(서울·도쿄·싱가포르)와 4단계 계획(2026-10-01)
- [x] 사용자 지시: main에서 진행(2026-10-01)
- [x] 공개 가격 조회: AWS 지역별 가격 파일 3개, Azure Retail Prices API(2026-10-01)

### External Dependencies

- 새 패키지는 없다.

## Test Strategy

**TDD Principle**: 테스트를 먼저 작성하고, 실패를 확인한 뒤 구현한다.

| Test Type | Coverage Target | Purpose |
|-----------|-----------------|---------|
| Unit Tests | 도메인·애플리케이션 90% 이상 | 지역 범위 규칙, 범위별 중앙값, 발행 가격의 지역 묶음, 조작 값 검증 |
| Integration Tests | 번들 목록과 수집기 | 번들 목록 형식과 아시아 항목, 수집기의 지역별 행 |
| E2E Tests | 하드웨어 비교 화면 | 가격 지역 선택, 공유 주소 복원, 대안 적용 |

## Implementation Phases

### Phase 1: 도메인 지역 범위 규칙

**Goal**: 가격 항목의 지역과 아시아 지역 집합을 정의하고, 지역 범위별 중앙값을 계산한다.
**Status**: Complete

#### RED: Write Failing Tests First

- [x] Test 1.1: 지역 범위 판단(`inPriceRegionScope`)
  - File(s): `test/unit/domain/services/gpu-price-selection.test.ts`
  - 아시아 범위는 서울·도쿄·싱가포르 지역 코드(AWS, Azure, Google Cloud, OCI)와 `global`을 포함하고, 지역이 없거나 다른 지역인 항목을 제외한다.
  - 기본 범위는 아시아 지역 항목만 제외한다.
- [x] Test 1.2: 아시아 범위 중앙값(`selectHardwarePrice`의 `regionScope`)
  - 아시아 범위이면, 아시아 지역 항목과 `global` 항목만으로 중앙값을 계산한다.
  - 기본 범위(생략 포함)이면, 아시아 항목을 추가해도 기존 중앙값과 같다.
  - 아시아 범위에 항목이 없으면, 참고 추정가 허용 여부에 따라 참고 추정가 또는 결과 없음이다.
  - 공급업체 구분 범위(medianScope)와 함께 사용할 수 있다.
- [x] Test 1.3: 참고 추정가 대체 가능 여부(`referenceFallbackAvailable`)가 지역 범위를 반영한다.

#### GREEN: Implement to Make Tests Pass

- [x] Task 1.4: `src/domain/services/gpu-price-selection.ts`에 `region`, `PriceRegionScope`, `ASIA_PRICE_REGIONS`, `GLOBAL_PRICE_REGION`, `inPriceRegionScope`, `regionScope`를 추가한다.

#### REFACTOR: Clean Up Code

- [x] Task 1.5: 중앙값 필터(공급업체 구분과 지역 범위)를 하나의 조건 함수로 정리한다.

#### Quality Gate

- [x] TDD compliance verified
- [x] Build passes
- [x] All tests pass
- [x] Linting clean
- [x] Clean Architecture: dependency rule respected
- [x] Clean Architecture: domain has no external dependencies
- [x] Clean Architecture: use cases depend only on port interfaces
- [x] No security issues

### Phase 2: 가격 목록 형식과 번들 아시아 가격

**Goal**: 가격 목록 형식에 지역을 추가하고, 번들 목록 `2026-10`에 아시아 가격을 추가한다. 발행 릴리스의 가격 목록도 아시아 항목을 만든다.
**Status**: Complete

#### RED: Write Failing Tests First

- [x] Test 2.1: 가격 목록 스키마가 `region`을 허용하고, 빈 문자열과 제어 문자를 거부한다.
  - File(s): `test/integration/infrastructure/gpu-price-catalog.test.ts`
- [x] Test 2.2: 번들 목록 `gpu-prices-2026-10`이 아시아 항목을 포함하고, 기존 항목 ID와 기본 범위 중앙값이 `2026-09`와 같다.
- [x] Test 2.3: 발행 가격의 지역 묶음
  - File(s): `test/unit/application/reference-data/release-gpu-prices.test.ts`
  - 아시아 지역 가격 개정은 `-asia` 항목으로 묶고, 묶음 안에서 가장 낮은 지역 1개를 사용한다.
  - 기본 묶음은 아시아 지역 가격을 포함하지 않는다.
  - 항목의 `region`은 선택한 개정의 지역이고, 지역이 없는 개정은 `region`이 없다.
- [x] Test 2.4: 릴리스 목록 JSON 변환(`gpuPriceCatalogDocumentOf`)이 `region`을 보존한다.

#### GREEN: Implement to Make Tests Pass

- [x] Task 2.5: `gpu-price-catalog-schema.ts`에 `region`을 추가한다.
- [x] Task 2.6: `gpu-prices/2026-10.json`을 추가하고 `bundled-benchmarks.ts`의 최신 목록 ID와 불러오기를 바꾼다.
  - 기존 항목: AWS(us-east-1), Azure(eastus, eastus2), Google Cloud(us-central1), OCI(global)의 지역을 기록한다.
  - 아시아 항목: AWS H100·H200·B300·A100 온디맨드, Azure H100·H200·GB200·A100 온디맨드와 1년·3년 예약(2026-10-01 조회)이다.
- [x] Task 2.7: `release-gpu-prices.ts`의 묶음 키와 항목 ID에 지역 묶음을 반영한다.

#### REFACTOR: Clean Up Code

- [x] Task 2.8: 항목 메모 문구(지역, 최저가 지역 수)를 정리한다.

#### Quality Gate

- [x] TDD compliance verified
- [x] Build passes
- [x] All tests pass
- [x] Linting clean
- [x] Clean Architecture: dependency rule respected
- [x] 번들 목록의 기존 항목 가격이 바뀌지 않았다.

### Phase 3: 수집기의 아시아 지역 수집

**Goal**: AWS EC2 수집기가 서울·도쿄·싱가포르 가격 파일을 수집하고, Azure 수집기가 도쿄를 수집하고, OCI 수집기가 전 지역 공통 가격을 기록한다.
**Status**: Complete

#### RED: Write Failing Tests First

- [x] Test 3.1: AWS EC2 수집기
  - File(s): `test/unit/infrastructure/ingestion/gpu/aws-ec2-on-demand-connector.test.ts`
  - 가격 파일 4개(미국 동부, 서울, 도쿄, 싱가포르)를 읽고, 행의 지역 코드가 파일의 지역과 같다.
  - 지역 파일 1개를 페이지 1개로 읽고, 다음 페이지 커서는 다음 지역 코드다. 등록하지 않은 지역 커서는 거부한다.
  - 등록 인스턴스가 없는 지역(예를 들어 싱가포르의 p5)은 행이 없고, 오류가 아니다.
- [x] Test 3.2: Azure 수집기가 japaneast를 요청 필터에 포함한다.
- [x] Test 3.3: OCI 수집기의 행 지역이 `global`이다.
- [x] Test 3.4: 출처 허용 목록이 새 가격 파일 경로를 허용한다.

#### GREEN: Implement to Make Tests Pass

- [x] Task 3.5: `aws-ec2-on-demand-connector.ts`의 지역 목록과 파일 주소를 추가한다.
- [x] Task 3.6: `source-registry.ts`의 `AZURE_REGIONS`에 `japaneast`를 추가한다.
- [x] Task 3.7: `oci-gpu-prices-connector.ts`가 지역 `global`을 기록한다.

#### REFACTOR: Clean Up Code

- [x] Task 3.8: 지역 코드 상수를 정리하고, 도메인 아시아 집합과 수집 지역의 일치를 테스트로 확인한다.

#### Quality Gate

- [x] TDD compliance verified
- [x] Build passes
- [x] All tests pass
- [x] Linting clean
- [x] Clean Architecture: dependency rule respected
- [x] No security issues(새 원문 주소가 허용 목록 경로 안에 있다)

### Phase 4: 하드웨어 비교 화면의 가격 지역 선택

**Goal**: 화면에서 가격 지역을 선택하고, 선택이 비교 계산, 공유 주소, 대안 적용에 반영된다.
**Status**: Complete

#### RED: Write Failing Tests First

- [x] Test 4.1: 조작 값 검증
  - File(s): `test/unit/application/hardware/comparison-input.test.ts`
  - `priceRegion`은 `default` 또는 `asia`이고, 다른 값은 INVALID_SCENARIO로 거부한다.
- [x] Test 4.2: 하드웨어 비교 유스케이스
  - File(s): `test/unit/application/use-cases/compare-hardware.test.ts`
  - 아시아 범위이면, 가격 규칙이 아시아 중앙값 항목이고, 화면 DTO가 `priceRegion`과 항목의 `region`을 포함한다.
- [x] Test 4.3: 대안 적용이 아시아 중앙값 가격을 시나리오에 고정한다.
- [x] Test 4.4: 공유 주소가 `priceRegion`을 보존하고, 알 수 없는 값을 제거한다.
  - File(s): `test/unit/presentation/view-models/hardware-screen-state.test.ts`
- [x] Test 4.5: 화면 선택과 가격 항목 표시
  - File(s): `test/unit/presentation/components/hardware-comparison-screen.test.tsx`, `test/e2e/hardware-comparison.spec.ts`

#### GREEN: Implement to Make Tests Pass

- [x] Task 4.6: DTO, 검증, `hardware-plans.ts`, DTO 변환에 가격 지역을 반영한다.
- [x] Task 4.7: 화면 조건 영역에 '가격 지역' 선택을 추가하고, 가격 항목 선택지에 지역을 표시한다.

#### REFACTOR: Clean Up Code

- [x] Task 4.8: 문구와 화면 배치를 정리하고, 5개 해상도(2560x1440, 1920x1080, 1536x864, 1440x900, 390x844) 화면을 캡처한다.

#### Quality Gate

- [x] TDD compliance verified
- [x] 품질 명령 11개 통과
- [x] Clean Architecture: dependency rule respected
- [x] No security issues
- [x] 화면 캡처로 배치를 확인했다.

## Risk Assessment

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| AWS 가격 파일 경로가 공식 계약이 아니어서 구조가 바뀐다. | Medium | Medium | 기존 수집기와 같이 구조 변경으로 거부하고, 이전 발행 가격을 유지한다. |
| 아시아 범위의 공급업체 수가 적어 중앙값이 1~3개 항목으로 계산된다. | High | Low | 화면 문구로 범위와 항목 수를 안내하고, 사용자가 항목을 직접 선택할 수 있다. |
| 지역 추가로 첫 수집의 후보 행이 많아진다. | High | Low | 자동 발행이 꺼져 있으므로, 검토자가 확인한 뒤 발행한다. |
| Vercel 함수의 수집 시간이 늘어난다(가격 파일 4개, 각 약 0.4~0.6MB). | Low | Low | 파일을 순서대로 읽고, 운영 수집 1회 실행으로 시간을 확인한다. |
| 번들 목록 ID 변경으로 열린 화면이 새 자료 알림을 표시한다. | High | Low | 의도한 동작이다(현재 자료 감시). |

## Rollback Strategy

### If Phase 1 Fails

- `src/domain/services/gpu-price-selection.ts`와 테스트의 변경을 되돌린다.

### If Phase 2 Fails

- `bundled-benchmarks.ts`의 최신 목록을 `2026-09`로 되돌리고, `2026-10.json`과 스키마 변경을 제거한다.

### If Phase 3 Fails

- 수집기의 지역 목록을 이전 값으로 되돌린다. 운영 DB의 출처 등록 값은 바꾸지 않았으므로, DB 작업은 필요 없다.

### If Phase 4 Fails

- 화면과 DTO의 `priceRegion` 변경을 되돌린다. 시나리오 형식을 바꾸지 않았으므로, 저장 자료에는 영향이 없다.

## Progress Tracking

- Phase 1: 100%
- Phase 2: 100%
- Phase 3: 100%
- Phase 4: 100%

Overall: 100%

## Notes & Learnings

- 2026-10-01 공개 가격 조회 결과다. AWS의 싱가포르 가격 파일에는 p5(H100) 인스턴스가 없고, p4de(A100)만 있다. Azure의 서울·도쿄·싱가포르 지역에는 MI300X VM이 없고, 부산(koreasouth)에만 있다. 부산은 승인 범위가 아니므로 수집하지 않는다.
- Google Cloud는 지역별 가격을 HTML 페이지에서만 공개하고, 번들 목록의 Google Cloud 가격은 us-central1이다. 따라서 이 작업에서는 Google Cloud의 아시아 가격을 추가하지 않고, 도메인 아시아 집합에만 지역 코드를 포함한다.
- Phase 1(2026-10-01): 처음 작성한 테스트 값에서는 지역 범위를 무시하는 기존 구현도 기본 범위와 아시아 범위 테스트를 통과했다. 따라서 세 범위(기본, 아시아, 지역 구분 없음)의 중앙값이 각각 다르도록 값을 바꾼 뒤 RED(6건 실패)를 확인했다. 품질 명령 11개가 통과했다(단위 4,671건, 공개 E2E 236건, 플랫폼 E2E 42건).
- 커밋 메시지는 `<유형>: <한국어 설명>(아시아 가격 <단계>단계)` 형식을 사용한다.
- Phase 2(2026-10-01): 번들 목록 `gpu-prices-2026-10`은 2026-09 항목 84개에 지역을 기록하고(AWS, Azure, Google Cloud는 상품 이름의 지역, OCI는 `global`), 아시아 항목 16개(AWS 온디맨드 4개, Azure 4종의 온디맨드와 1년·3년 예약 12개)를 추가해 100개다. Azure 예약 가격은 기존 항목과 같이 예약 총액을 시간 수(12 또는 36 × 730)로 나눈 인스턴스 시간당 가격을 소수 4자리로 반올림한 뒤 GPU 수로 나누고 다시 소수 4자리로 반올림했다. 같은 계산으로 기존 eastus 예약 가격 3개(7.8656, 5.3953, 5.8152)를 재현해 규칙이 같음을 확인했다.
- Phase 2: 아시아 범위 중앙값은 대부분 OCI 항목이다. 예를 들어 H100은 AWS 도쿄 8.6, OCI 10, Azure 서울 16.5915의 중앙값인 OCI 10이다. 이는 아시아 지역 공개 가격을 제공하는 공급업체가 3곳(AWS, Azure, OCI)이기 때문이며, 공급업체 수를 늘리려면 Google Cloud 아시아 가격이나 아시아 지역을 공개하는 GPU 전문 클라우드를 추가해야 한다.
- Phase 2: 발행 가격 병합(`mergeReleaseGpuPrices`)의 교체 단위를 공급업체에서 '공급업체와 지역 묶음'으로 바꿨다. 따라서 아시아 지역을 수집하기 전의 발행 가격이 번들 아시아 가격을 제거하지 않는다. 목록 설명은 아시아 묶음을 'AWS(아시아)'처럼 표시한다.
- Phase 2: 번들 목록 ID를 의미하는 테스트 기대값 4곳(현재 자료, 하드웨어 비교 구성, A2 응답, K5 번들 ID)을 `gpu-prices-2026-10`으로 바꿨다. 임의 고정값으로 사용하는 다른 테스트의 `gpu-prices-2026-09`는 유지했다. 품질 명령 11개가 통과했다(단위 4,679건, 공개 E2E 236건, 플랫폼 E2E 42건).
- Phase 3(2026-10-01): AWS EC2 수집기는 지역 파일 1개를 페이지 1개로 읽는다(미국 동부, 서울, 도쿄, 싱가포르 순서이고, 다음 페이지 커서는 다음 지역 코드다). 계약 시험이 페이지마다 원문 근거와 받은 바이트의 일치를 확인하므로, 여러 파일을 한 페이지로 합치지 않았다. 따라서 계획의 Test 3.1 중 '한 지역 파일이 실패하면 수집 전체를 실패로 처리한다'는 기존 수집 실행 규칙(첫 페이지 실패는 failed, 이후 페이지 실패는 partial)을 그대로 따르는 것으로 바꿨다. 등록하지 않은 지역 커서는 SOURCE_CURSOR_INVALID로 거부한다.
- Phase 3: 아시아 지역 파일은 등록 GPU 인스턴스가 없어도 행이 없는 정상 페이지다(`GpuOffers.page`의 `allowEmpty`). 미국 동부 파일은 기존과 같이 등록 GPU가 없으면 구조 변경으로 거부한다. 미국 동부 행의 출처 주소와 행 값은 바뀌지 않으므로, 기존 후보의 논리 키와 내용 해시도 바뀌지 않는다.
- Phase 3: 시험 원문은 2026-10-01에 조회한 서울·도쿄·싱가포르 파일에서 GPU 인스턴스(p4·p5·p6)와 다른 인스턴스 3개만 남겼다(각 3~4KB). 원본 파일은 각 0.4~0.6MB다.
- Phase 3: Azure 수집 지역에 japaneast를 추가했고, OCI 수집기는 행의 지역을 `global`로 기록한다. 세 수집기의 parserVersion은 바꾸지 않았으므로, 운영 DB의 출처 등록 값을 바꿀 필요가 없다. 품질 명령 11개가 통과했다(단위 4,684건, 공개 E2E 236건, 플랫폼 E2E 42건).
- Phase 4(2026-10-01): 하드웨어 비교 조작 값에 `priceRegion`(default 또는 asia)을 추가했다. 유스케이스는 허용 값이 아니면 `UNSUPPORTED_PRICE_REGION`으로 거부하고, 입력 해시에서는 default를 생략한 값과 같게 정규화한다. 화면 DTO는 `priceRegion`과 가격 항목의 `region`, `asiaCity`를 반환하고, 참고 추정가 적용 여부도 선택한 지역 범위로 판단한다. 공유 주소는 asia만 기록한다.
- Phase 4: 화면의 비교 조건에 '가격 지역' 선택(기본(미국 중심), 아시아(서울·도쿄·싱가포르))과 범위 설명 1줄을 추가했고, 가격 항목 선택지에 도시 이름을 표시한다. 조건 항목이 6개가 되어 1440 해상도에서 운영점 입력이 다음 줄로 넘어갔으므로, 조건 격자의 열 폭을 '160px 또는 폭의 1/6 중 큰 값'으로 바꿨다. 따라서 1440~2560 해상도에서 6개 항목이 한 줄에 배치되고, 2560에서는 선택 상자 문구가 잘리지 않는다. 1440·1536 해상도에서는 아시아 선택지 문구 끝이 잘리지만, 바로 아래 설명 줄이 도시 3곳을 표시한다. 390 해상도는 1열로 배치된다(`captures/asia-pricing`, gitignore 대상).
- Phase 4: 단위 테스트(유스케이스 5개, 대안 적용 1개, 공유 주소 1개, 화면 1개)는 구현 전에 실패를 확인했다. 공개 E2E 1개는 화면 구현 뒤에 작성했다. 품질 명령 11개가 통과했다(단위 4,692건, 공개 E2E 237건, 플랫폼 E2E 42건).
- 운영 반영 전 상태(2026-10-01): main 로컬 커밋이며 push하지 않았다. main push는 운영 배포를 실행하므로 사용자 확인이 필요하다. 배포 뒤에는 gpu-rental 예약 수집 1회 실행(`vercel crons run`)으로 AWS 아시아 3개 지역 행과 OCI `global` 행을 확인하고, `/settings/data`에서 후보를 검토해야 한다. 운영 DB의 출처 등록 값은 바꾸지 않는다.
- 운영 반영(2026-10-01): 사용자 승인으로 main(e9eaa20)을 push했고, 운영 배포에서 상태 확인(commit e9eaa20, sin1)과 현재 자료 묶음의 GPU 가격 목록 ID(`gpu-prices-2026-10`)를 확인했다. 이어서 gpu-rental 예약 수집을 `vercel crons run`으로 1회 실행했으나, 새 실행이 만들어지지 않았다. 수집 실행의 중복 방지 키는 출처, 파서 버전, 예약 날짜로 구성되고, 같은 날 00시대(UTC)에 이전 코드로 실행한 기록이 있기 때문이다. 이는 파서 버전을 바꾸지 않은 설계 결정의 결과다. 따라서 같은 수집기를 로컬에서 실제 공개 원문에 실행해 확인했다(운영 DB에 쓰지 않음). AWS는 4페이지로 서울 3개, 도쿄 4개, 싱가포르 1개, 미국 동부 6개의 온디맨드 행을 만들었고, Azure는 japaneast를 포함한 5개 지역, OCI는 지역 `global` 9개 행을 만들었다. 운영 DB의 아시아 지역 후보는 다음 정기 수집(2026-10-02 00:25 UTC, 한국 시각 09:25)에 생성되며, 그 전에 확인하려면 관리자가 `/settings/data`에서 수동 수집을 실행해야 한다.
- 운영 로그인 확인(2026-10-01): 운영 로그인 뒤 보호 API가 401을 반환했다. 진단 커밋 ae27814의 서버 로그로 Production 비밀 키에 실제 키 대신 Clerk 화면의 가림 문자가 저장된 것을 확인했고, 사용자가 Clerk Development 인스턴스의 비밀 키를 다시 등록해 해결했다. 사용자는 본인 계정에 가격 발행자 역할을 부여했다. 따라서 정기 수집을 기다리지 않고 `/settings/data`에서 수동 수집, 변경 세트 작성, 검증, 승인, 발행을 진행할 수 있다.
