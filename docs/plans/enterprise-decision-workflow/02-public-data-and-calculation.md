# 02 상세 작업 명세

[전체 구현계획](../PLAN_enterprise-decision-workflow-implementation.md)의 실행 카드입니다. 모든 작업은 작성 시점에 planned였으며, 이후 상태와 검증 증거는 아래 카드와 실행 원장에 갱신합니다.

기존 파일은 현재 통합 worktree에서 존재를 확인한 출발점입니다. 제안 파일은 미생성 경로이며, 기존 책임과 겹치면 새 파일을 만들지 않고 통합합니다. 본문의 RED/GREEN은 앞으로 수행할 절차입니다.

작업별 시험은 [검증·운영 계약](06-verification-and-rollout.md)의 Q0~Q5와 [연결표](acceptance-map.csv)를 함께 적용합니다. 파일 참조는 저장소 루트 기준입니다.

## DWI-11 공개 자료의 적용 조건과 출처 registry

- [ ] 완료 — 상태: `in_progress`. 단계: M2 공개 추정. 책임: 공개 데이터 담당. 메타데이터·기존 고정 자료 조회·현재 권리·HTTP를 연결했으며, 고정 수치 입력을 연결했습니다. 실제 출처/권리 발행·평가 연결은 남아 있습니다.
- 착수 선행: DWI-02, DWI-03
- 연결: 기존 E02-1, E02-3, E02-5 / 요구 R04, R07 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D02, D03. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/infrastructure/enterprise/bundled-public-evidence-reader.ts](../../../src/infrastructure/enterprise/bundled-public-evidence-reader.ts)
- 기존: [src/domain/enterprise/public-evidence-observation.ts](../../../src/domain/enterprise/public-evidence-observation.ts)
- 기존: [src/domain/enterprise/source-rights.ts](../../../src/domain/enterprise/source-rights.ts)
- 제안: `test/unit/domain/enterprise/public-economic-reference.test.ts`
- 구현 파일과 실제 시험 목록은 [공개 자료 등록부 계약](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-11-registry.md)과 [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-11/result.json)를 따릅니다.

**작업·계약 영향**

GPU·API·전력·임금·FX·macro별 제공 항목, 효력일, 조회일, hash, 단위, 적용 조건, 사용권과 품질 제한을 고정합니다. 공개 벤치마크를 고객 품질·확보 처리량으로 승격하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

조회일은 최신이나 효력일이 다른 자료, 사용권 미확인, 지역·요금 유형 누락, 철회된 출처를 넣습니다. 자동 운영 적용이나 고객 실측으로 표시하면 실패합니다.

**GREEN과 REFACTOR**

현재 수집→후보→발행→고정 참조 경로를 확장합니다. HTML은 Scrapling, JSON/API·공개 파일은 기존 수집 경로를 유지합니다. 페이지 GET에서 외부 수집하지 않습니다.

**완료 기준과 증거**

필요한 공개 종류별 확보됨/참고용/미확인 목록이 있고 사용할 수 없는 자료는 unknown으로 반환합니다. 원문 고정본과 사용 범위가 재현됩니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-11/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 8종 목록과 기존 GPU·벤치마크·환율 고정 자료를 연결했습니다. 사용 목적·단위·조건·날짜와 현재 이용권을 검사하며, 국내 전기요금의 효력 기간 검사는 스냅숏 정책으로 우회할 수 없습니다. 신규 21개를 포함한 8개 파일·64개 시험, 타입·변경 lint/format·계층 검사를 통과했습니다. 고정 자료 3종의 출처 개정·현재 이용권 연결이 없어 참고용으로 판정하며, 나머지 5종은 미확보입니다. 수치 정규화·수집/발행·평가·화면은 미완료이므로 in_progress를 유지합니다. 권리·요금 fixture는 합성 시험 자료이며 공식 자료 확보 증거가 아닙니다.
- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 DWI-11: [고정 공개 입력 자동 발견](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-11-inputs.md)과 기존 가격/환율/벤치마크 소비를 연결하고 50개 시험을 통과했습니다. 실제 권리 미확인과 GPU 효력일 미확인을 유지하며 안건 평가 연결은 남았습니다.

- 2026-10-11 공개 가격·고정 운영 모델 연결: Google API 가격과 ECB 환율을 실제 출처·권리·고정 개정으로 연결했습니다. 효력 기간은 null이며 명시적 snapshot_reference 가정을 사용합니다. 공식 GPU·국내 전력·임금·거시 자료의 실제 발행·소비는 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/planning-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-11 공개 자료 통합(DWI-11): 공통 registry에 MOEL·AWS·한전 자료를 추가하고 기존 출처·현재 권리·HTTP 입력 경로로 연결했습니다. 미등록·권리 철회·효력 미확인은 계산값 없이 반환합니다. [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/public-sources-20261011/result.json)를 따르며 상태는 in_progress입니다.

## DWI-12 GPU·API 과금 단위 정규화

- [ ] 완료 — 상태: `in_progress`. 단계: M2 공개 추정. 책임: 가격·계산 담당. 원문 단위 계산·조건 비교·고정 계산 문서를 구현했으며 출처·현재 권리·안건 평가 소비는 남아 있습니다.
- 착수 선행: DWI-11
- 연결: 기존 E02-5, E03-3, E03-4 / 요구 R04, R09 / 주 수용 기준 DBE-11.
- 화면: D02. 그래프: G03, G05.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/public-evidence-observation.ts](../../../src/domain/enterprise/public-evidence-observation.ts)
- 기존: [src/application/enterprise/use-cases/evaluate-decision.ts](../../../src/application/enterprise/use-cases/evaluate-decision.ts)
- 제안: `test/unit/domain/enterprise/decision-provider-unit-cost.test.ts`
- 구현: [계산 계약과 독립 산술](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-12-unit-cost.md), [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-12/result.json).

**작업·계약 영향**

GPU 개당/인스턴스 시간, token 입력·출력·cache, 포함 자원·지역·spot/약정/온디맨드를 정규화합니다. Main 공급 가격 계산을 재사용하며 고객 할인·견적을 공개 표준가로 추정 확정하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

GPU 8개 인스턴스 요금을 8배 또는 1/8로 두 번 바꾸는 반례, 시간/월 변환과 token 단위 오류를 시험합니다. 할인·지원 범위가 다른 가격을 같은 조건으로 순위화하면 실패합니다.

**GREEN과 REFACTOR**

원문 과금 단위와 변환식을 lineage에 남깁니다. 기준 기간·환율·부가 비용 포함 여부를 별도 필드로 전달하고 무효 조합은 차단합니다.

**완료 기준과 증거**

독립 산술 fixture와 엔진 결과가 일치하고 원문 가격→정규화 가격→안건 비용을 역추적할 수 있습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-12/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-10 DWI-12: Main의 가격 선택·단위 정규화·API 산식을 재사용해 GPU 개당/구성당 시간·월 요금, 토큰·캐시·배치·요청 요금을 계산했습니다. 원통화·부분합·원문 단위·변환 근거를 보존하고 고정 계산 문서의 hash를 재현했습니다. 신규 22개를 포함한 219개 회귀와 타입 검사가 통과했습니다. 최종 정적 검사 증거는 위 기록을 따릅니다. 현재 권리 확인은 호출자 책임이며 DWI-11 출처와 DWI-16 안건 평가·DWI-23 화면 소비가 남아 in_progress입니다.

- 2026-10-11 공개 자료 통합(DWI-12): Main AWS JSON 수집기로 도쿄 1GPU/8GPU 인스턴스 단가와 단위를 고정했습니다. 해당 원천의 처리·보고 사용권과 효력기간은 미확인이며 안건 계산 연결은 남았습니다. [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/public-sources-20261011/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-12 공개 GPU 제품 연결: 회사의 클라우드 대안을 정상 안건 개정으로 별도 준비하고, 공개 가격을 인스턴스 시간으로 조회하는 SQL과 UI 검증을 통과했습니다. 자체 설비 대안은 보존합니다. 원가 원장·TCA 소비와 최종 전체 화면은 진행 중이며 완료로 표시하지 않습니다. [현재 통합 기록](../../operations/enterprise-decision-workflow/full-delivery-20261011/PROGRESS.md)을 따릅니다.

- 2026-10-12 정상 원가 소비와 개정 계보: 기존 공급 입력·원장·TCA·FX 수집 엔진으로 공개 GPU 부분합을 새 평가에 고정했습니다. `dwi-public-gpu-native-http-green-19`의 한 SQL fixture에서 전력 고정 뒤 회사 클라우드 대안 추가, 이전 설정 복원·중복 추가 차단, 정상 재전송과 가격·환율·원문·전력 원천 회수 뒤 차단을 확인했습니다. UI는 D02에 연결하고 회사 대안을 먼저 표시합니다. [담당 원가 소비 기록](../../operations/enterprise-decision-workflow/implementation-20261010/full-delivery-20261011/DWI-12-public-gpu-consumption.md)을 따릅니다. 전체 원가는 미확인이며 최종 브라우저·coverage·수용 기준은 남았습니다.

## DWI-13 국내 전기요금과 회피 가능 비용

- [ ] 완료 — 상태: `in_progress`. 단계: M2 공개 추정. 책임: 전력·도메인 담당. 구간 요금·전력 경계·기본요금·배부·고정 계산과 공급 가격 연결을 구현했으며 공식 요금 고정·현재 권리·안건/화면 소비는 남아 있습니다.
- 착수 선행: DWI-11
- 연결: 기존 E02-5, E03-3, E04-3, E04-8 / 요구 R04, R05, R14 / 주 수용 기준 DBE-13, DBE-14, DBE-15, DBE-16.
- 화면: D02, X01. 그래프: G03, G05, G06.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/capital-plan.ts](../../../src/domain/enterprise/capital-plan.ts)
- 기존: [src/domain/enterprise/resource-allocation.ts](../../../src/domain/enterprise/resource-allocation.ts)
- 제안: `src/domain/enterprise/korean-electricity-cost.ts`
- 제안: `test/unit/domain/enterprise/korean-electricity-cost.test.ts`
- 구현: [국내 전력 계산 계약과 공식 자료 확인 범위](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-13-electricity.md), [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-13/result.json).

**작업·계약 영향**

국내 자체 운영 후보의 계약 종별·전압·선택 요금·계절·시간대·효력일을 계산 입력으로 만듭니다. IT 부하×운전시간×PUE의 계측/추정 여부를 보존합니다. 기본요금·사용량요금·적용 조정액·세금은 확인한 요금 정의에 따라 한 번만 계산합니다.

**RED: 먼저 실패를 확인할 조건**

두 시간대 kWh, 효력 변경일 경계, 전력 포함 임대, 기본요금 배부만 감소한 경우를 시험합니다. 산업용 일괄 적용·소급 단가·PUE 재곱·임대 전력 중복을 실패시킵니다.

**GREEN과 REFACTOR**

구간별 tariff revision을 고정하고 계약전력 미확인 시 가능한 사용량 부분합만 표시합니다. 배부 감소와 계약 변경으로 실제 줄어드는 현금을 구분합니다. 예시 산술 요금을 실제 KEPCO 요금으로 발행하지 않습니다.

**완료 기준과 증거**

DBE-13~16 oracle이 통과하고 효력일·시간대별 내역을 조회할 수 있습니다. 실제 요금 fixture는 공식 원문·적용 조건 확인 후 채택하며 미확보 항목을 숨기지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-13/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-10 DWI-13: 기존 시설 에너지·Decimal·Money·유리수·DTO를 재사용해 효력일/시간대 분할, PUE 중복 차단, 조정/세금, 기본요금과 배부 차이, 분포 미확인 범위를 구현했습니다. DWI-12의 고정 공급 문서에서 전력 포함 조건을 검증해 소비합니다. 신규 20개 포함 51개 회귀와 정적 검사 증거는 위 실행 기록을 따릅니다. 공식 2026년 개편 공지는 확인했지만 원문 고정·완전한 요금표·사용권 발행·안건 저장·화면 검증은 남아 in_progress입니다.

- 2026-10-11 공개 자료 통합(DWI-13): 한전 공식 단가와 적용 제약을 연구 자료로 고정했습니다. 기업 사용권·계절 달력·조정·세금·한시 비교를 확인하기 전 실제 계산 기본값으로 활성화하지 않습니다. [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/public-sources-20261011/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-12 국내 전력 제품 연결: 과거 공개 요금과 합성 설비 설정을 정상 원장·TCA·새 평가에 연결했습니다. 실제 Next에서 부분 원가 2,309,010KRW, 새 평가의 원래 설정 조회와 중복 생성 차단을 확인했습니다. 전체 현재 요금·실제 청구·회피 가능 현금 절감으로 표시하지 않습니다. 마지막 브라우저 검증은 개발 서버 메모리 한도로 부분 통과이며 [증거와 남은 범위](../../operations/enterprise-decision-workflow/full-delivery-20261011/PROGRESS.md)를 따릅니다.

## DWI-14 임금·환율·거시 가정 연결

- [ ] 완료 — 상태: `in_progress`. 단계: M2 공개 추정. 책임: 경제성 담당. 임금·FX·거시 가정과 공급/전력 비용의 고정 문서를 연결했으며 공식 자료 발행·현재 접근·안건/화면 소비는 남아 있습니다.
- 착수 선행: DWI-11
- 연결: 기존 E02-5, E03-3, E03-5, E05-7 / 요구 R04, R09, R10 / 주 수용 기준 DBE-12, DBE-17.
- 화면: D02, D04. 그래프: G03, G05, G07.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/operating-time.ts](../../../src/domain/enterprise/operating-time.ts)
- 기존: [src/domain/enterprise/discount-factor.ts](../../../src/domain/enterprise/discount-factor.ts)
- 기존: [src/domain/enterprise/investment-cash-flow.ts](../../../src/domain/enterprise/investment-cash-flow.ts)
- 제안: `src/domain/enterprise/labor-cost-reference.ts`
- 제안: `test/unit/domain/enterprise/labor-and-fx-reference.test.ts`
- 구현: [임금·FX·거시 가정과 고정 비용 문서](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-14-labor-fx.md), [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-14/result.json).

**작업·계약 영향**

공개 임금의 직종·산업·시점·월/시간·사용자 부담 포함 범위를 확인하고 역할별 시간 원가 범위를 만듭니다. FX 기준일·보고 통화와 물가/할인 가정의 목적을 나눕니다. 공시 평균 임금은 실제 사내 급여가 아닙니다.

**RED: 먼저 실패를 확인할 조건**

USD 비용에 FX 없음, 이미 부담 포함된 임금에 부담률 재가산, 유급시간·생산시간 혼용, 명목 cash와 실질 할인율 혼합을 시험합니다.

**GREEN과 REFACTOR**

FX가 없으면 원통화 값을 보존하고 환산 합계는 null로 반환합니다. 임금 추정은 민감도 범위에 포함하고 채용 취소·실제 지급 감소 근거 없이 확보시간을 현금 절감으로 바꾸지 않습니다.

**완료 기준과 증거**

통화별 합계·환산 제한과 임금 구성 내역이 일치합니다. 공개 통계의 기준연도와 시나리오 가정 버전이 평가 manifest에 포함됩니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-14/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-10 DWI-14: 통계 모집단·관측 기간·시간 분모·부담 범위를 확인하고 원통화/환산 부분합과 거시 기준을 보존했습니다. 기존 환율·유리수·할인 엔진을 재사용하고 Main 고정 FX를 실제 reader로 연결했습니다. DWI-12/13 문서의 hash·기간·전력 경계를 검증해 인건비와 연결합니다. 신규 27개를 포함한 81개 시험과 정적 검사 증거는 위 기록을 따릅니다. 임금·거시의 공식 발행과 현재 권리, 안건 평가 저장·화면 소비는 남아 in_progress입니다.

- 2026-10-11 공개 자료 통합(DWI-14): 고용노동부의 같은 모집단·기간 임금과 실근로시간을 기존 계산에 연결하고 실제 DB 권리 회수를 검증했습니다. 총사용자 부담·직무별 선택·안건 적용·거시는 남았습니다. [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/public-sources-20261011/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-11 임금·검토 연결(DWI-14): 공개 임금의 원값과 사용권·명시 적용 이유를 모델2에 고정하고, 미확인 사용자 부담과 확인된 임금 부분을 실제 원장·TCA·후속 평가까지 전달했습니다. 단일 역할만 지원하며 선택 화면·다중 역할·거시는 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/labor-review-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

- 2026-10-11 결정 화면·신호 저장(DWI-14): D02에서 공개 임금·대상 역할·적용 이유를 선택하고 후속 평가의 새 모델에 고정합니다. 통계의 근로자 집단과 기업 부담금 미확인을 표시하며 다중 역할·거시는 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/decision-actions-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

- 2026-10-12 거시 투자 제품 연결: 정상 공개 원문과 회사 합성 현금 계획·할인 정책을 별도 E02로 고정했습니다. D03의 정책 선택·URL 복원·이전 평가 정책 구분과 NPV 표시를 구현하고 SQL·UI 및 실제 Next의 저장·새로고침을 확인했습니다. 실제 거래 환율·회사 WACC·실현 성과를 확정하지 않습니다. 공개 환율의 기존 원가 엔진 연결과 전체 검증은 진행 중입니다. [통합 기록](../../operations/enterprise-decision-workflow/full-delivery-20261011/PROGRESS.md)을 따릅니다.

## DWI-15 추정 범위와 추가 확인 우선순위

- [ ] 완료 — 상태: `in_progress`. 단계: M2 공개 추정. 책임: 분석·도메인 담당. 범위·조합·우위 전환·확인 우선순위와 기존 운영 엔진 실행을 연결했으며 전체 평가·현재 접근·저장·화면 소비는 남아 있습니다.
- 착수 선행: DWI-12, DWI-13, DWI-14
- 연결: 기존 E02-6, E03-4, E03-6 / 요구 R04, R10, R11 / 주 수용 기준 DBE-21.
- 화면: D02. 그래프: G03, G05.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/decision-readiness.ts](../../../src/domain/enterprise/decision-readiness.ts)
- 기존: [src/domain/enterprise/sensitivity.ts](../../../src/domain/enterprise/sensitivity.ts)
- 기존: [src/application/enterprise/use-cases/list-required-evidence.ts](../../../src/application/enterprise/use-cases/list-required-evidence.ts)
- 제안: `src/domain/enterprise/decision-estimation-policy.ts`
- 제안: `test/unit/domain/enterprise/decision-estimation-policy.test.ts`
- 구현: [추정 정책·실행기·고정 문서](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-15-estimation.md), [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-15/result.json).

**작업·계약 영향**

각 추정의 low/base/high를 출처 범위 또는 명시한 정책 개정으로 만듭니다. 모든 항목에 임의 ±20%를 적용하지 않습니다. 우위를 바꾸는 변수와 필수 품질·보안 조건을 별도 확인 목록으로 구성합니다.

**RED: 먼저 실패를 확인할 조건**

시나리오 순위 역전, 모든 비용 범위에서 동일 우위, 비용 영향은 작지만 필수 품질 미확인인 반례를 시험합니다. 민감도가 작다는 이유로 필수 확인을 제거하면 실패합니다.

**GREEN과 REFACTOR**

추정 이유·유효 범위·버전·후속 확인 방법을 반환하고 상관된 변수의 비현실적 극단 조합을 정책으로 제한합니다. 표본 신뢰구간과 가정 시나리오 범위를 다른 label로 표시합니다.

**완료 기준과 증거**

선택 전환 조건과 확인할 항목이 결정적으로 정렬됩니다. 근거가 부족한 추정은 범위를 꾸며내지 않고 미확인으로 남습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-15/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-10 DWI-15: 근거 있는 범위·허용 조합만 계산하고, 지점별 비용 우위·단일/공동 변수·필수 확인을 구분했습니다. 기존 운영 민감도 엔진으로 수요/FX를 재계산하며 지점·고정 입력·정책의 hash를 검증합니다. 신규 19개 포함 67개 시험과 정적 검사 증거는 위 기록을 따릅니다. 기존 기준안 준비도와 필요 자료 조회를 전체 조건 충족으로 확대하지 않았습니다. 전체 비용 엔진·현재 접근·저장·다른 축·화면은 남아 in_progress입니다.

- 2026-10-12 회사 범위 정책: 서버가 제시한 낮음·기준·높음과 허용 조합을 조회하고 별도 정책으로 고정하는 UI·API·Next를 연결했습니다. 원천 금액이나 범위를 반복 입력하지 않습니다. 실제 새 계산 문서로 그래프·표를 검증했으며 정상 DB 정책·분석 작업의 통합 검증은 진행 중입니다. [UI checkpoint](../../operations/enterprise-decision-workflow/full-delivery-20261011/root-public-ui-20261012-checkpoint-v2.json)의 검증 범위를 따릅니다.

## DWI-16 공통 평가 엔진과 비교 범위

- [ ] 완료 — 상태: `in_progress`. 단계: M3 공통 계산·그래프. 책임: 도메인 담당. 저장 TCA·현재 접근·공통 비교·고정 저장·재현을 연결했으며 자동 원천 조립·전체 인식 기준·선택/승인/보고·화면은 남아 있습니다.
- 착수 선행: DWI-04, DWI-09, DWI-15
- 연결: 기존 E03-2, E03-3, E03-4, E03-5, E03-6, E03-7 / 요구 R08, R09, R10, R13 / 주 수용 기준 DBE-20.
- 화면: D02, D03, X01, X02. 그래프: G03.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/use-cases/evaluate-decision.ts](../../../src/application/enterprise/use-cases/evaluate-decision.ts)
- 기존: [src/domain/enterprise/decision-evaluation.ts](../../../src/domain/enterprise/decision-evaluation.ts)
- 기존: [src/domain/enterprise/economic-evaluation.ts](../../../src/domain/enterprise/economic-evaluation.ts)
- 제안: `test/unit/domain/enterprise/decision-workflow-evaluation.test.ts`
- 구현: [저장 TCA 공통 비교 계약](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-16-evaluation.md), [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-16/result.json).

**작업·계약 영향**

Main/TC와 Enterprise 기존 계산을 고정 입력으로 연결합니다. 현상 유지·변경·보류 대안을 동일 업무·기간·분모·품질 조건에서 평가하고 현금/기간 원가/약정/증분/회피 기준을 별도 반환합니다.

**RED: 먼저 실패를 확인할 조건**

필수 비용 범주 unknown, 현금만 확인된 대안, 품질 조건 불일치, 포함 범위가 다른 대안으로 전체 TCA 순위를 만들면 실패합니다. 동일 입력 반복 계산의 hash를 대조합니다.

**GREEN과 REFACTOR**

현재 engine registry·manifest·Decimal 경로를 재사용합니다. 관측 구간과 전망 구간을 명시하고 unknown은 부분합과 함께 보존합니다. 이전 engine replay를 최신 계산으로 대체하지 않습니다.

**완료 기준과 증거**

설계의 396,000,000/305,400,000/340,400,000원 합성 oracle과 비교 제한 fixture가 통과합니다. 이 값은 실제 전기료·시장 가격을 보증하지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-16/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-10 DWI-16: 저장 TCA의 실제 원장 합계와 현재 처리 권리를 안건 비교 HTTP에 연결했습니다. 현금/기간 원가를 분리하고 누락·품질·비용 범위·분모 차이에서 전체 순위를 제한합니다. 구형 평가와 TCA 저장 문서는 보존합니다. 자동 사실/공개 입력 조립, 새 공통 문서의 저장·registry, 나머지 인식 기준과 36개월 설계 oracle·화면은 남아 in_progress입니다. 시험·정적 검사 증거는 위 실행 기록을 따릅니다.

- 2026-10-10 DWI-16 후속: 공통 평가·TCA 연결·감사·멱등의 원자 저장과 현재 권리·정확 아티팩트 재현을 구현했습니다. 124개 시험, 정적·DB·아티팩트 검사 증거는 [저장 계약](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-16-storage.md)과 [실행 결과](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-16-store/result.json)를 따릅니다. 0061은 격리 시험에만 적용했습니다. 원본 불일치가 있던 TCA/계획 투영은 과거 엔진을 보관해 수정했습니다. 자동 원천 조립과 나머지 비용·화면 연결이 남아 상태는 in_progress입니다.

- 2026-10-11 DWI-16 후속: 서비스·기간만으로 현재 원천·매핑·정정 이력·고정 근거와 청구 부분합을 자동 조회하는 HTTP를 구현했습니다. 신규 14개 포함 58개 시험과 정적 검사는 [입력 계약](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-16-inputs.md)과 [결과](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-16-inputs/result.json)를 따릅니다. 전체 TCA가 아니며 원장/TCA 자동 저장과 공개 입력·후속 화면 연결이 남아 in_progress입니다.

- 2026-10-11 DWI-16: [자동 비용 원장 저장](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-16-costs.md)을 기존 TCA에 연결했습니다. native source v3·현재 권한·SQL 배부/위조 거부와 과거 엔진 보관을 포함한 115개 통합 회귀를 통과했습니다. 전체 manifest/영향 추적·공개 입력·자동 안건 평가·나머지 비용/화면은 남아 in_progress입니다.

- 2026-10-11 진행: 현재 서비스 비용을 status quo 기준안의 고정 TCA와 안건 평가에 자동 연결합니다. 다른 대안의 비용은 동일 기준안 수치로 채우지 않습니다. 전체 manifest·공개 추정·나머지 비용 기준·설계 oracle·화면 연결은 남았습니다. [현재 계약](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-16-auto-baseline.md), [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-16-auto/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-11 후속: 비용 원장과 같은 transaction에 전체 원천 입력 snapshot을 저장합니다. 비용에서 제외된 자료의 현재 권한도 파생 TCA·검토 조회에서 확인합니다. 공개 추정·다른 대안 자동 계산·나머지 비용 기준·36개월 설계 oracle은 남았습니다. [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-11 품질 그래프·분석 소비자 연결: 고정 모델 기반 비용 분해·v4 원천 계약·실제 SQL 정합성 reader·TCA 현재 권리 port를 연결했습니다. v4 native SQL 삽입·원장 생성·후속 E1 평가는 남아 있습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/quality-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-11 모델 대안의 native 원장·후속 평가 연결: 고정 모델 후보의 v4 원장·TCA를 저장하고 기존 기준안 TCA를 보존한 새 E1에 연결했습니다. 미분류 고정비는 별도로 보존하고 세 확인 행만 부분 비용으로 저장합니다. 같은 transaction의 전체 rollback, 재전송0write, 계산·projection hash·경제사건 중복 SQL 검사를 확인했습니다. 다른 모델과 공개 자료·전체 검증은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/native-model-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-11 임금·검토 연결(DWI-16): 모델2의 임금 부분 원장을 지원하고 0069에서 TS/SQL 원값 산술·정확 개정·hash를 대사합니다. 기존 모델과 보관 엔진은 보존합니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/labor-review-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

## DWI-17 계획 비용과 확정 청구의 대사

- [ ] 완료 — 상태: `in_progress`. 단계: M3 공통 계산·그래프. 책임: 원가·백엔드 담당.
- 착수 선행: DWI-08, DWI-09, DWI-16
- 연결: 기존 E03-4, E06-1, E06-2 / 요구 R14 / 주 수용 기준 DBE-10.
- 화면: D02, D04. 그래프: G01, G03, G07.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/billing-ledger-materialization.ts](../../../src/domain/enterprise/billing-ledger-materialization.ts)
- 기존: [src/domain/enterprise/billing-scope-comparison.ts](../../../src/domain/enterprise/billing-scope-comparison.ts)
- 기존: [src/domain/enterprise/billing-counterfactual.ts](../../../src/domain/enterprise/billing-counterfactual.ts)
- 제안: `test/unit/domain/enterprise/decision-cost-reconciliation.test.ts`

**작업·계약 영향**

같은 원천 사건·기간·수량 범위에서 추정 원가와 확정 청구를 대사합니다. 확정 청구가 일부만 왔으면 해당 범위만 바꾸고 나머지 추정을 표시합니다. credit·환불·중복 매핑을 구분합니다.

**RED: 먼저 실패를 확인할 조건**

100건 추정 뒤 60건 청구, 겹치는 두 청구, 전체 정정, 음수 credit을 넣습니다. 추정100+청구60을 160건 비용으로 합산하거나 금액 유사성만으로 대사하면 실패합니다.

**GREEN과 REFACTOR**

기존 scope mapping과 원장 materialization을 확장하고 covered/uncovered/ambiguous 범위를 반환합니다. 새 대사는 현재 평가에만 적용합니다.

**완료 기준과 증거**

대사 전후 경제 사건의 보존식과 lineage가 통과합니다. G01·G03·G07에 같은 대사 정책 버전이 적용됩니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-17/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 진행: 명시된 균등 수량 범위의 100→60→40과 금액 보존을 검증했습니다. 현재 저장 fact에는 청구 수량 범위가 없어 실제 HTTP의 대사 금액은 null입니다. 서비스 배부와 원천 총액을 구분하며 coverage 저장·평가·그래프 소비는 남았습니다. [현재 계약](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-17-reconciliation.md), [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-17/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-11 후속: 합성 feed의 명시적 청구 수량 범위를 SQL로 저장하고 실제 대사 HTTP에 연결했습니다. 원천100 중 청구60·잔여40과 서비스 배부를 구분합니다. 이 대사 결과의 native 원장·TCA·안건 비용 연결은 남았습니다. [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-11 후속: 동일 사건의 잔여 추정·확정 청구·credit을 native 원장과 TCA·자동 안건 평가로 연결했습니다. v1 원장·snapshot·TCA의 보관 엔진 재현과 현재 권한, TypeScript·SQL의 금액 일치를 확인했습니다. G03 금액은 실제 합성 브라우저에서도 확인했습니다. G01·G07 및 상세 대사 범위의 전체 화면 연결은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/analysis-20261011/result.json).

## DWI-18 비용 추이와 변화 워터폴

- [ ] 완료 — 상태: `in_progress`. 단계: M3 공통 계산·그래프. 책임: 분석·도메인 담당.
- 착수 선행: DWI-10, DWI-17
- 연결: 기존 E03-4, E06-3 / 요구 R08, R14 / 주 수용 기준 DBE-18, DBE-19.
- 화면: D01, D02. 그래프: G01, G02.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/billing-counterfactual.ts](../../../src/domain/enterprise/billing-counterfactual.ts)
- 기존: [src/domain/enterprise/actuals-comparison.ts](../../../src/domain/enterprise/actuals-comparison.ts)
- 제안: `src/domain/enterprise/decision-cost-drivers.ts`
- 제안: `test/unit/domain/enterprise/decision-cost-drivers.test.ts`

**작업·계약 영향**

G01은 관측·전망·부분 기간을 구분합니다. G02는 처리량→모델 구성→재시도→cache 등 고정된 대입 순서로 이전 값에서 현재 값까지 분해합니다. 계산 순서의 정책 버전과 미설명 잔차를 제공합니다.

**RED: 먼저 실패를 확인할 조건**

9,000,000+2,000,000+400,000+300,000−700,000=11,000,000을 검증합니다. cache 효과가 구성 변화에 포함된 입력, 원천 누락, 음수 변화에서 합계가 어긋나거나 중복 기여가 생기면 실패합니다.

**GREEN과 REFACTOR**

기여값은 순차 대체 전후 차이로 계산합니다. 설명할 수 없는 차이는 residual로 남기며 원인 인과를 확정하는 표현을 반환하지 않습니다.

**완료 기준과 증거**

opening+기여 합+residual=closing이 정확합니다. 막대 선택 시 해당 고정 입력·정책·기여 상세를 재조회할 수 있습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-18/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 후속: 기존 API 계산기로 처리량·모델 구성·재시도·cache를 고정 순서로 재계산하고 잔차·부분합·구간별 근거를 반환합니다. 실제 source artifact를 고정했습니다. 서버 원천 조회·현재 권한·저장·G01/G02 화면은 아직 연결하지 않았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/analysis-20261011/result.json).

- 2026-10-11 저장·화면 연결: 고정 workflow·TCA·전체 입력을 G01/G02 저장 결과와 화면에 연결했습니다. 관측 완료 시각이 없으면 null을 유지하고 혼합 자료는 관측 합계로 만들지 않습니다. 모델별 단가·비율·재시도 구조의 실제 원천 연결과 여러 기간 검증은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/jobs-20261011/result.json).

## DWI-19 대안 비용 범위와 품질 그래프

- [ ] 완료 — 상태: `in_progress`. 단계: M3 공통 계산·그래프. 책임: 도메인·차트 담당.
- 착수 선행: DWI-16, DWI-17
- 연결: 기존 E03-4, E03-7 / 요구 R08, R09, R10, R11 / 주 수용 기준 DBE-22.
- 화면: D02. 그래프: G03, G04.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/decision-readiness.ts](../../../src/domain/enterprise/decision-readiness.ts)
- 기존: [src/domain/enterprise/outcome-definition.ts](../../../src/domain/enterprise/outcome-definition.ts)
- 기존: [src/domain/enterprise/workload-requirement.ts](../../../src/domain/enterprise/workload-requirement.ts)
- 제안: `src/application/enterprise/mappers/decision-comparison-graphs.ts`
- 제안: `test/unit/application/enterprise/decision-comparison-graphs.test.ts`

**작업·계약 영향**

G03의 비용 범위와 비용 범주·누락·시나리오를 연결합니다. G04는 성공 정의·모집단·표본·지연·처리량·업무 기준을 보여줍니다. 공개 처리량과 업무 품질 관측은 별도 계열입니다.

**RED: 먼저 실패를 확인할 조건**

960/1000=96%, 955/1000=95.5%, GPU null을 시험합니다. GPU 비용이 낮다는 이유로 품질 통과, 자료 없는 점을 원점, 표본 비율을 통계적 보장으로 표시하면 실패합니다.

**GREEN과 REFACTOR**

비용 범위의 의미와 부분합을 DTO로 전달합니다. chart와 대응 표는 같은 raw values를 사용하고 축 좌표 변환에서만 제한된 Number 변환을 허용합니다.

**완료 기준과 증거**

비용 우위와 품질 제한을 동시에 표현합니다. 그래프 범례·표·tooltip의 값·단위·평가 ID가 일치합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-19/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 진행: 실제 고정 평가의 G03/G04·표·상세가 같은 값·평가·정책·근거를 반환합니다. 저장되지 않은 품질 점수/추정 범위는 null이며 정량 품질 고정·브라우저·UI·대사 소비는 남았습니다. [현재 계약](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-19-graphs.md), [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-19/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-11 공개 가격·고정 운영 모델 연결: 실제 고정 workflow·TCA·원천·명시적 정의 binding에서 기준안의 공동 품질·SLO 비율을 조회합니다. 알려진 누락과 분모 자체의 누락을 구분하며 합성 표본과 전체 성과·제약 충족을 분리합니다. 제품 G04 정책 등록과 자동 연결은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/planning-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-11 품질 그래프·분석 소비자 연결: 불변 품질 정책·철회 상태를 저장하고 G05 없이 고정 기준안의 공동 통과율·실제 분모·누락을 조회합니다. 최종 snapshot의 원래 평가 권한과 정책 검사를 유지하며 대안 품질과 전체 모집단 성과는 미확인입니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/quality-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-11 모델 대안의 native 원장·후속 평가 연결: E1도 원래 기준안 TCA와 사실 snapshot으로 품질0.93을 다시 조회합니다. 원래 E0 품질 DTO를 E1에 붙이지 않으며 별도 sourceBasis를 구성합니다. 대안 품질과 모집단 성과는 미확인입니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/native-model-20261011/README.md)을 따르며 상태는 in_progress입니다.

## DWI-20 민감도와 불연속·복수 교차

- [ ] 완료 — 상태: `in_progress`. 단계: M3 공통 계산·그래프. 책임: 계산 담당.
- 착수 선행: DWI-15, DWI-16
- 연결: 기존 E03-6, E04-3, E05-7 / 요구 R08, R11 / 주 수용 기준 DBE-23, DBE-24, DBE-25.
- 화면: D02, X01, X02. 그래프: G05.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/sensitivity.ts](../../../src/domain/enterprise/sensitivity.ts)
- 기존: [src/domain/enterprise/resource-pool.ts](../../../src/domain/enterprise/resource-pool.ts)
- 기존: [src/domain/enterprise/investment-cash-flow.ts](../../../src/domain/enterprise/investment-cash-flow.ts)
- 제안: `test/unit/domain/enterprise/decision-sensitivity-breakpoints.test.ts`

**작업·계약 영향**

곡선 지점은 공통 평가 엔진으로 계산합니다. 수요·임금·GPU 이용률·FX 변화와 용량 증설 경계를 분리하고 교차점 없음/여러 구간을 반환합니다. 보간 가능한 구간과 계산 불가 구간을 표시합니다.

**RED: 먼저 실패를 확인할 조건**

임의 세 지점의 직접 계산, 150,000건 GPU376,400,000원, 150,001건 GPU452,400,720원/API431,402,520원을 검증합니다. 계단을 선형 연결하거나 약119,444.44의 첫 교차만 반환하면 실패합니다.

**GREEN과 REFACTOR**

경계 후보를 먼저 나누고 각 유효 구간에서 교차를 찾습니다. 좌표 표시 반올림을 다시 평가 입력으로 사용하지 않습니다. 대안 수·지점 수 제한은 DWI-21의 작업 계약과 연결합니다.

**완료 기준과 증거**

교차 없음·접점·복수 교차·증설·용량 초과의 oracle이 통과합니다. 비용 교차가 품질·계약 조건 통과로 바뀌지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-20/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 후속: 기존 운영·현금·자원 계산기를 시나리오 포트에 연결해 직접비 민감도·증설·접점·복수 교차와 용량 초과를 검증했습니다. 지점·분석의 실제 code artifact와 고정 입력 지문을 연결했습니다. 전체 TCA·다른 축·분석 job·현재 권한·G05 화면은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/analysis-20261011/result.json).

- 2026-10-11 공개 가격·고정 운영 모델 연결: 기존 운영 개정과 공식 API·FX에서 불변 모델을 고정하고 G05 작업·결과·D02를 연결했습니다. 공개 토큰 비용만 한 번 환산하고 GPU는 unknown으로 남깁니다. 재해시 금액·기간 변조를 원천 대사에서 차단합니다. 전체 TCA·다른 축·GPU 자료는 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/planning-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-12 추가 민감도 화면: 임금·환율·GPU 축은 단위와 고정 범위를 표시하고, 가정 조합은 실제 새 evaluator의 명시 라벨과 독립점으로 표시합니다. 단일 조합과 빈 연속 구간의 실패를 RED에서 재현해 수정했으며 실제 문서의 UI 회귀 13건을 통과했습니다. 기존 수요 문서는 보존합니다. 새 receipt·0078 SQL·최종 품질 검증이 남아 상태는 `in_progress`입니다. [통합 기록](../../operations/enterprise-decision-workflow/full-delivery-20261011/PROGRESS.md)을 따릅니다.

## DWI-21 분석 작업의 저장·lease·재시도

- [ ] 완료 — 상태: `in_progress`. 단계: M3 공통 계산·그래프. 책임: 백엔드·운영 담당.
- 착수 선행: DWI-04, DWI-16, DWI-20
- 연결: 기존 E01-5, E03-7, E08-5 / 요구 R12, R13, R15 / 주 수용 기준 DBE-38.
- 화면: D02, D03. 그래프: G05.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/ports/enterprise-unit-of-work.ts](../../../src/application/enterprise/ports/enterprise-unit-of-work.ts)
- 기존: [src/infrastructure/config/server-container.ts](../../../src/infrastructure/config/server-container.ts)
- 제안: `src/domain/enterprise/analysis-job.ts`
- 제안: `src/application/enterprise/use-cases/run-decision-analysis-job.ts`
- 제안: `test/integration/infrastructure/decision-analysis-jobs.test.ts`

**작업·계약 영향**

analysis-job은 고정 입력 manifest·engine·policy·actor·mode·멱등 key·상태·attempt·lease·receipt를 저장합니다. 기존 DB/실행기 안에서 처리하고 새로운 broker를 선행 조건으로 두지 않습니다.

**RED: 먼저 실패를 확인할 조건**

작업자가 lease를 잃은 뒤 완료 쓰기, 재시작·중복 요청·일부 계산 실패·입력 변경·현재 권한 회수를 시험합니다. 성공 receipt 중복 또는 polling GET에서 평가 쓰기가 생기면 실패합니다.

**GREEN과 REFACTOR**

lease 소유자와 generation을 CAS로 확인하고 결과 발행은 한 번만 성공하게 합니다. 지수 지연의 상한·최대 시도·취소/만료 정책을 고정합니다. 5초 목표와 계산량 한도를 계측 후 확정하고 긴 작업은202로 반환합니다.

**완료 기준과 증거**

죽은 작업 회수와 중복 완료 차단이 SQL 시험으로 확인됩니다. 외부 수집 없이 고정 입력으로 재현하며 GET 반복의 domain write 수는 0입니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-21/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 저장·화면 연결: 기존 workflow 저장소의 schemaVersion 2로 작업·lease·재시도·취소·불변 결과·감사를 저장합니다. 중복 접수와 오래된 완료·결과 변조를 차단하고 GET은 저장하지 않습니다. 실제 PostgreSQL 다중 client 경쟁, 자율 작업 소비자, G05 활성화와 운영 검증은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/jobs-20261011/result.json).

- 2026-10-11 공개 가격·고정 운영 모델 연결: 기존 schema2 작업 저장에 sensitivity 결과의 엄격한 schema·정확 엔진 재현·현재 권리를 연결했습니다. 모델 고정·감사·멱등은 같은 transaction입니다. 자율 소비자와 실제 PostgreSQL 경쟁 검증은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/planning-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-11 품질 그래프·분석 소비자 연결: 현재 사용자·조직의 시연 작업을 실행하는 bounded POST tick과 로컬 CLI 소비자를 연결했습니다. 실제 HTTP·PGlite·별도 CLI를 확인했고 실제 PostgreSQL 경쟁과 운영 scheduler는 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/quality-20261011/README.md)을 따르며 상태는 in_progress입니다.
