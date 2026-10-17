# 운영·최소 연동 관점의 독립 검토

검토일은 2026-10-13입니다. README·01~08·JSON 5개·coverage CSV와 관련 소스를 확인했습니다. 신규 설계의 운영 부담을 줄이는 권고이며 제품 코드 삭제·고객 연결 승인은 아닙니다.

## 1. 핵심 판정

16개 기능의 핵심 결정은 유지합니다. 과잉은 **모든 업무의 세부 관측과 작은 판단마다 별도 집약·API·운영 상태를 만드는 부분**입니다. 모델·구성·공급·검수·용량·약정·현금은 구현 난도로 삭감하지 않습니다.

축소 기준은 적격성·선택·수량·추가 지급·확인할 조건의 보존입니다. 작은 차이도 SLO·예산을 넘기면 major입니다. 전체 비용과 직접 joint 집계가 확인되면 상세 driver 없이 원가 비교는 가능합니다. 전체 시도 포함은 필수이고 원시 span 저장은 조건부입니다.

## 2. 16개 기능의 권고

부담은 새 수집 단위와 정정·권리·갱신 관리가 늘어나는 정도입니다. F번호는 모두 TSO-F입니다.

| 기능 | 권고 | 결정 가치와 최소 경계 | 운영 부담과 줄일 부분 |
| --- | --- | --- | --- |
| F01 근거 묶음 | 유지 | 큽니다. 모델/endpoint·지표·단위·조건·효력·권리·coverage를 보호합니다. | 중간입니다. 기존 source/snapshot을 쓰며 범용 지표 사전·독립 관측 집약은 제외합니다. |
| F02 요구 능력 | 통합 | 큽니다. 업무 품질·SLO·도구·문맥·처리 정책의 pass/fail/unknown을 유지합니다. | 중간입니다. 기존 requirement/definition 개정에 부족한 typed 필드만 더합니다. 전 직무 O*NET 대응과 모든 benchmark별 소유자·검토일 관리는 초기 요구에서 뺍니다. |
| F03 같은 조건 전달 | 유지 | 큽니다. PUBLIC 선택 조건을 D02의 회사 비교로 보존합니다. | 중간입니다. N01/N02와 기존 대안·근거를 연결하며 공개 catalog의 조직별 복제를 제외합니다. |
| F04 위임 구성 | 축소 | 큽니다. 단일·분할·병렬·사람 검수의 비용과 마감이 다릅니다. | 높습니다. 유한 recipe와 단계 의존을 비교합니다. 임의 DAG 편집·모든 단계 trace 자동 수입은 조건부입니다. 종단 관측이 없으면 p95는 unknown으로 둡니다. |
| F05 작은 검증 | 통합 | 큽니다. 시험 후보·rubric/pack·표본/holdout·누락·비용 상한·중단 조건과 남은 불확실성을 유지합니다. | 높습니다. 대안의 검증 조건과 등록 dataset/fact/evidence를 연결합니다. 별도 plan→result 운영 workflow와 결과 복제 집약은 초기 설계에서 제외합니다. |
| F06 예산 개선 | 축소 | 큽니다. 어느 reasoning·시도·검색 예산이 목표 품질을 만족하는지 보여 줍니다. | 높습니다. 같은 pack의 실제 recipe 예산점과 허용 보간만 비교합니다. 범용 곡선 fit·solver registry·효용 없는 최적 중단 계산은 제외합니다. |
| F07 전체 호출 원가 | 유지 | 매우 큽니다. 실패·retry·fallback·도구·검수와 joint 분모를 빼면 싼 후보가 바뀝니다. | 중간~높음입니다. 고유 경제 사건과 전체 시도 포함 집계를 우선합니다. cause별 상세는 feed가 제공하는 범위만 쓰고 raw prompt/span은 기본 수집하지 않습니다. |
| F08 RAG·문맥·cache | 축소 | 큽니다. 검색비와 최종 채택, 권한·TTL이 구성 선택을 바꿉니다. | 높습니다. 유한 end-to-end recipe를 비교합니다. 모든 embedding/reranker×k×chunk×TTL 조합과 문서별 진단을 요구하지 않습니다. |
| F09 SLO 용량 | 유지 | 매우 큽니다. 같은 부하의 적격 용량·정수 replica·배정·부족은 공급 선택의 필수 조건입니다. | 높습니다. 필요한 길이/부하 구간의 측정점·종단 SLO·coverage를 씁니다. 모든 node의 histogram·queue simulation·전체 fleet telemetry를 공통 필수로 만들지 않습니다. |
| F10 공급 조합 | 축소 | 큽니다. 실시간/batch/예비의 마감·중단 비용·공통 기반이 다릅니다. | 높습니다. 업무 bucket과 유한 schedule·장애 시나리오를 평가합니다. 요청별 전역 배차 최적화·status 전수 시계열·실시간 routing은 제외합니다. |
| F11 공급 방식 | 유지 | 매우 큽니다. API/임대/자가 운영의 정수 자원·전력·인력·FX·기간 원가와 현금을 비교합니다. | 중간~높음입니다. 기존 TCA/GPU/전력/FX 경로를 사용합니다. 랙 계측·날씨·탄소·모든 topology trace는 결론에 필요한 안건만 보완합니다. |
| F12 약정·현금 | 유지 | 매우 큽니다. 잔여 의무·초기 자본·이중 운영이 실제 절감을 바꿉니다. | 중간입니다. 기존 contract/payment/budget을 보강하며 전체 ERP·계약 자동 최적화는 제외합니다. |
| F13 경로 적격성 | 유지 | 매우 큽니다. 처리/보관·권리·기능·배정·EOL·공통 기반은 저가 후보를 제외할 수 있습니다. | 중간입니다. 선택 endpoint와 유효 기간의 정책만 연결합니다. 공급자 전체의 정책 감시 플랫폼은 제외하되 필수 보안 확인은 줄이지 않습니다. |
| F14 변경 영향 | 통합 | 큽니다. 고정 참조의 변경이 어느 안건을 다시 검토할지 알려 줍니다. | 낮음~중간입니다. 기존 work signal과 source 개정을 사용합니다. 모든 연구 출처의 변화가 모든 안건에 신호를 만들지 않도록 dependency로 제한합니다. |
| F15 적용 후 비교 | 유지 | 매우 큽니다. 같은 cohort의 적용·모든 비용·joint 채택·공수·현금으로 유지/확대를 판단합니다. | 중간입니다. 기존 follow-up/fact/dataset을 사용합니다. 전후 비교의 제한은 유지하고 범용 인과 추론 엔진·전사 모든 집단 보정은 제외합니다. |
| F16 투자 조합 | 통합 | 큽니다. 공유 원가·사람 시간·현금·의존을 중복 합산하면 투자 선택이 틀립니다. | 중간~높음입니다. 기존 portfolio의 유한 조합을 평가합니다. 모든 전사 대안의 자동 생성·전역 최적 solver는 조건부입니다. |

축소 후 세부 설명이 제한되므로 coverage·원값·누락·제외·탐색 범위를 표시합니다.

## 3. 연구 목록과 제품 필수 수집의 분리

[source-contracts.json](../source-contracts.json)의 12개 원천군은 연구·접근 목록입니다. AA 31개 작업·InferenceX 50개 GET을 제품 필수 connector로 삼지 않습니다. AA 인증 응답·국내 전체 요금 미확보, GPU 선택 행 부분 확인, workforce 메타 확인을 모두 active 자동 feed로 올리지 않습니다.

초기 수집은 기존 가격·GPU·ECI/허용 AA·FX와 국내 전력/직무 임금 참조입니다. 모델·recipe·endpoint·meter·부하·전력 포함은 major입니다. KEPCO 기본료·시간대·조정/세금은 총액·순위를 바꾸므로 보호합니다. 임금의 시간 가치와 급여 지급 감소, 기준 FX와 결제 FX는 구분합니다.

METR의 human minute·성공 수준·CI·suite/scaffold·갱신 중단은 보존합니다. raw run 전수·task weight·외부 fit은 고객 채택률·예산을 정하지 않으므로 초기에서 제외합니다. 한국어/RAG/tool 평가는 필요한 후보만 선택합니다. O*NET/Economic Index/GDPval/OSWorld 전수 매핑은 합성 회사 네 업무의 판단 가치에 비해 관리 부담이 큽니다.

InferenceX의 물리 칩·disagg·precision·길이/부하·SLO·power boundary는 major입니다. 선정 run의 trace/CollectiveX/log는 같은 후보의 병목·성능 불일치가 선택을 바꿀 때 재도입합니다. calculator/TCO는 보간 참고를 보완할 때만 사용합니다. availability를 재고로 읽거나 median을 p99로 채우는 단순화는 금지합니다.

회사 연동은 ACP CI/gateway/FinOps의 **한 읽기 feed**에서 업무·기간·recipe별 전체 비용/수량·직접 joint·검수 공수·적용/누락을 받습니다. 계약·자원·예산과 root/attempt 상세는 필요한 안건만 보완합니다. 모든 유료 시도 포함 coverage와 경제 사건 대사는 필수입니다. 월별 수동 입력으로 대체하지 않습니다. 현재는 합성 feed이고 고객 연결은 보류합니다.

## 4. API·집약·버전의 최소 대안

### 4.1 신규 HTTP 7개

| 제안 | 권고와 최소 책임 |
| --- | --- |
| N01 preview | 유지합니다. 서버가 고정 참조·현재 권리·대상 업무·모델/GPU 조건을 해석하며 사업 자료를 쓰지 않습니다. |
| N02 draft | 유지합니다. 기존 AlternativeRevision에 명시적으로 저장하고 preview 재검사·CAS·멱등을 유지합니다. |
| N03 요구 개정 | 기존 `/services/:serviceId/outcomes`의 `kind=requirement` 명령에 버전 있는 확장을 통합합니다. 별도 요구 프로필 집약·동일 의미 route는 제외합니다. |
| N04 검증 계획 | 초기 독립 API를 제외합니다. 대안에 pack/rubric·sample/holdout·기간·상한·중단 조건의 고정 검증 명세를 둡니다. 계획 정보는 보존합니다. |
| N05 결과 연결 | 초기 독립 API를 제외합니다. 등록 fact/dataset/evidence 참조를 기존 개정 명령에 연결하는 좁은 확장을 사용합니다. 점수 수동 입력·새 결과 복제 저장은 하지 않습니다. |
| N06 분석 | 얇은 새 입력 경계는 유지할 수 있습니다. 현재 job은 evaluationRunId를 요구하므로 초안 분석을 그대로 넣을 수 없습니다. 새 고정 입력 format을 등록하고 기존 lease/consumer/receipt/UOW를 사용합니다. |
| N07 고정 | 새 receipt의 고정 경계는 유지합니다. 기존 evaluation 책임을 사용하되 period_cost model-costs strict body에 cash/pipeline 필드를 끼워 넣지 않습니다. |

N04/N05 통합에도 pack·cohort·configuration·rights·coverage 검사는 남습니다. 기존 명령의 새 참조 저장·검증은 확장이 필요합니다. 여러 안건이 시험을 공유하고 독립 개정·취소·재실행이 필요할 때 계획 집약을 재도입합니다. 유료 실행·예약·승인은 별도입니다.

### 4.2 확인한 재사용과 필요한 새 의미

`workload-requirement.ts`는 definition·population·기간·단위·품질·E2E·시도 상한을 검증합니다. [ServiceOutcomes](../../../../src/application/enterprise/use-cases/service-outcomes.ts)는 권한·부모·정의를 검사하고 저장·감사합니다. 기존 `enterprise-service-outcomes-api.ts`의 POST와 `enterprise-measurement-repository.ts`의 insertRequirement/getRequirement도 확인했습니다. 언어·capability·정책 상세는 확장이 필요합니다.

recipe는 AlternativeRevision에 참조로 둡니다. benchmark 적용성은 같은 manifest의 판정·이유로 고정하며 업무 품질 binding에 섞지 않습니다. 여러 안건의 공유·별도 승인 전에는 독립 applicability 집약을 제외합니다. 결과는 [MeasurementDatasetRevision](../../../../src/domain/enterprise/measurement-dataset.ts)의 cohort·coverage·정정·근거를 재사용합니다. pack/budget/stop 의미가 이미 있다는 뜻은 아닙니다.

### 4.3 v3/v2/v2

공개 metric v3는 duration·CI 수준·조건·근거를 필요한 닫힌 지표 목록에만 보강합니다. 모든 count/cost/preference를 등록할 범용 지표 플랫폼은 초기에서 제외합니다. feed v2는 token 포함 관계·전체 시도 coverage·joint 안전/채택·필요 SLO와 검수 정보를 kind별로 선택해 받습니다. 전 업무의 원시 attempt·histogram을 필수화하지 않습니다. v1 strict body와 과거 bytes/hash는 보존합니다.

`analysis-job.ts` 엔티티의 schemaVersion은 이미 2이지만 [결과 DTO](../../../../src/application/enterprise/dtos/decision-analysis-jobs.ts)의 format version은 1입니다. job v2는 입력/결과 format과 구분해야 합니다. 필요한 draft/module 버전 분기만 더하며 16개 독립 executor는 제외합니다. 기존 codec에 새 필드를 보내거나 unsupported를 구버전으로 해석하지 않습니다.

## 5. 재도입 조건과 보호 경계

histogram/trace는 queue·상관 실패가 마감·선택을 바꿀 때 추가합니다. solver는 유한 후보 밖 설정이 실행 가능하고 목표·domain·입력이 충분하며 기존 탐색의 선택 손실이 확인될 때 추가합니다.

조직·mode·현재 권한·권리·역산 보호·불변 이력·정정/중복 대사·unknown/0·joint·현금/원가·고정/선택/승인/예산/적용/actual은 보호합니다. 합성 저장·고정·선택·재조회와 기존 수용/품질 기준도 유지합니다.

제품 실행·빌드·서버·DB·고객/공급자 호출·push는 하지 않았습니다. 상세 축소로 일부 종단 SLO·원인·최적 조합을 확정할 수 없으므로 unknown/범위 제한을 표시해야 합니다.
