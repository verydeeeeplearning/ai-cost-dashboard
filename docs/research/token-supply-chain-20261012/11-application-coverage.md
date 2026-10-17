# 현재 앱의 구현 범위와 후속 기능 분류

조사 시작일은 **2026-10-12**, 문서 통합일은 **2026-10-13 KST**입니다. 소스 판정은 10월 12일 실제 통합 작업 폴더에서 확인한 자료를 기준으로 하며, 10월 13일에는 앞서 확인한 결과 정의·신호 소비 근거를 문서에 연결했습니다. 작업 폴더는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다. 이 문서는 외부 자료 조사 01~08과 후속 지수 조사를 현재 앱에 연결하기 위한 구현 근거표입니다. 구현 계획 변경·고객 연결 재개·운영 반영을 승인하거나 완료로 기록하지 않습니다.

현재 앱에는 모델·GPU·가격 비교뿐 아니라 사실 feed, 비용 원장, 고정 평가, 검토 요청, 투자 승인·예산 연결, 실행 증거, 후속 관측 경로가 있습니다. 후속 작업은 이 경로를 확장하는 부분과 새로운 판단 모델을 추가하는 부분을 나눠야 합니다. 화면에 값이 없거나 행동이 비활성이라는 이유만으로 해당 도메인·포트·API가 없다고 판단하지 않습니다.

## 1. 판정과 조사 범위

- **구현 있음**은 이번에 해당 소스·계약을 확인했다는 뜻입니다. 실행 성공을 뜻하지 않습니다.
- **시험 정의 있음**은 관련 반례·경계 시험을 읽었다는 뜻입니다. 이번 조사에서는 시험을 실행하지 않았습니다.
- **기존 실행 기록 있음**은 날짜·범위가 있는 저장소 기록을 확인했다는 뜻입니다. 이번 조사나 운영 환경의 검증으로 바꾸지 않습니다.
- **후속 제안**은 아직 구현 범위를 결정해야 하는 작업입니다. 기존 55개 작업·180개 기준 및 후속 DWI 계획의 완료 상태를 변경하지 않습니다.

AGENTS·HANDOFF 상단·문서 안내·조사 README·[고객 연결 보류](../../plans/enterprise-ai-economics/05-current-delivery-scope.md)를 확인했습니다. 코드 조사는 아래 핵심 계약과 화면·reader·adapter, 관련 시험에 한정했습니다. 전체 저장소 감사는 하지 않았습니다. 실제 고객 API·자격 증명·운영 자료를 호출하지 않았습니다.

Graft MCP의 지도는 1,810파일이었고 통합 폴더의 새 Enterprise 파일은 조회되지 않았습니다. 따라서 해당 MCP 결과를 현행 Enterprise의 부재 증거로 사용하지 않았습니다. 실제 작업 폴더에서 `pnpm graft:map`으로 3,722파일·22,352심벌 지도를 확인하고 `read-decision-followup.ts`의 API를 조회했습니다. 이후 `pnpm graft:check`는 wiring graph와 코드의 동기화를 OK로 확인했습니다. deep 의미 계층은 생성하지 않았습니다. 그래프는 탐색 보조이며 아래 판정은 실제 소스에 근거합니다.

## 2. Main·Enterprise의 현재 기능

| 영역 | 현재 제공하는 계약·동작 | 근거 | 확장할 때의 경계 |
| --- | --- | --- | --- |
| Main 모델 성능 | `ModelPerformanceScreen`과 `CompareModelPerformance`는 점수/혼합 토큰 단가·후보·품질 등급·API/GPU 연결을 제공합니다. ECI와 개별 정답률, AA 지수는 별도 척도입니다. | [E01](#e01), [E02](#e02) | benchmark 점수를 고객 업무 합격률로 변환하지 않습니다. 새로운 종류의 점수는 명시적 지표·단위·방법론 계약이 필요합니다. |
| Main GPU 추론 | InferenceX의 고정 길이·정밀도·동시성 측정, GPU당 처리량과 평균 응답 속도, 비용/운영점 비교를 사용합니다. p99 TTFT·ITL 파서도 있습니다. | [E03](#e03), [E04](#e04) | p99 파서의 존재와 실제 고정 자료의 p99 coverage는 다릅니다. 평균 응답 속도를 p99 SLO로 대체하지 않습니다. |
| Enterprise 공개 분석 | `/enterprise/[organizationId]/analysis`의 `models`, `hardware`, `catalog` 세 탭에서 Main의 세 화면과 서비스를 직접 재사용합니다. 참고 수요 가정을 공개합니다. | [E05](#e05), [E06](#e06) | 조직/자료 모드 경로를 검증합니다. 공개 조회는 익명 GET 허용 목록을 따릅니다. 고객 원문·저장·선택 명령을 실행하는 화면이 아닙니다. |
| 공개 분석의 ECI·AA | Epoch 번들 성능을 조회하며 출처 전환과 고정 snapshot을 보존합니다. AA 선택은 실제 공개 발행이 없으면 미제공 사유를 표시합니다. | [E01](#e01), [E06](#e06), [E07](#e07) | AA Free 수집/발행 경로는 조직 내부 scope를 요구합니다. 공개 분석에서 조직 자료를 읽도록 우회하면 안 됩니다. 이용권에 맞는 별도 경로가 필요합니다. |
| D01 업무 시작 | 업무 항목과 권한 있는 고정 평가·분석 job을 연결합니다. 연결 그래프가 없으면 `NO_AUTHORIZED_LINKED_GRAPH`를 반환합니다. | [E08](#e08) | 시장 정보 전체를 자동 투자 권고로 바꾸는 것이 아닙니다. 현재 허용된 안건·근거 연결을 확장합니다. |
| D02 비교·경제성 | 비용 그래프·민감도 job, 고정 분석 모델·원장, 공개 GPU·전력·공수·거시 입력의 화면 연결이 있습니다. | [E09](#e09), [E10](#e10), [E11](#e11) | 기존 비용 엔진을 재사용합니다. 그래프 입력에 없는 cache나 reasoning 기여를 새로 계산됐다고 표시하지 않습니다. |
| D03 검토·승인·예산 | 고정 계약과 지급 사건을 읽는 검토 화면, 검토 요청/담당 배정/전이 API, 투자 선택·한도 승인·예산 reserve/link/release 명령이 있습니다. | [E12](#e12), [E13](#e13), [E14](#e14) | 기능 부재로 분류하지 않습니다. 합성 승인·예산과 실제 고객 승인·지급을 구분하며 명령별 권한·고정 평가를 유지합니다. |
| D04 적용 후 확인 | 고정 선택에 연결된 실행 계획·불변 관측, 후속 비교·가치 귀속·공수·적용 범위와 재배치 화면을 읽습니다. application coverage를 feed에서 생성하는 명령도 있습니다. | [E15](#e15), [E16](#e16), [E17](#e17) | 선택·승인·실행·성과는 각각 다른 사건입니다. 같은 선택·기간·집단과 현재 권한을 확인하며 실제 고객 성과 검증은 보류입니다. |

공개 분석 센터의 [기존 실행 기록](../../operations/acp-analysis-20261012/README.md)은 집중 시험 3파일·31건, 전체 Webpack build, 실제 Next의 ECI/GPQA 전환·AA 미제공·GPU 곡선·34개 가격 목록·모바일 확인을 기록합니다. 기본 번들 기준은 가격 `2026-06-workbook`, Epoch `epoch-2026-09-30`, InferenceX `inferencex-2026-09-29`입니다. 이는 최신 실시간 시장이나 이번 조사에서 재검증한 운영 서비스가 아닙니다. 기록의 `DELIVERED_WITH_LIMITATIONS`와 기존 전체 Enterprise 검증 잔여 항목을 유지합니다.

### 공개 분석에서 D02 대안으로 전달하는 경로

**현재 공개 분석의 후보 선택·API/GPU 이동은 D02의 같은 조건 대안을 생성하지 않습니다.** `PublicAnalysisClient`가 모델 화면에 전달하는 것은 참고 scenario, 조회 서비스, `mp` 상태 기록과 `hardwareHrefFor`입니다. `onScenarioChange`, `onComparisonChange`, `mixHrefFor`는 전달하지 않습니다. 공개 서비스에는 `applyApiCandidate`·`adoptPerformance`가 없고, GPU 서비스도 `compareHardware`만 제공합니다. 모델 화면은 `onScenarioChange`가 없으면 적용을 제한하고, GPU 화면은 `applyHardware`와 `onScenarioChange`가 모두 있어야 적용을 제공합니다. [E24](#e24)

모델 화면의 “GPU로 비교”는 workloadId·benchmark modelKey·현재 선택 API option을 GPU 설정으로 만들고, 공개 분석 client가 `hw` 쿼리에 기록해 **같은 공개 분석의 hardware 탭**으로 이동합니다. source·mp 등 기존 검색 문맥은 유지하지만, 이 링크 자체는 성능 snapshot/가격 revision을 Enterprise 안건의 alternative revision으로 고정하지 않습니다. “후보에 추가”도 비교 화면의 candidateIds 상태입니다. 공개 분석에서 D02 case/evaluation 생성 명령으로 이어지는 콜백은 확인한 소스에 없습니다. [E24](#e24)

최소 후속 작업은 “이 근거로 대안 검토”라는 명시적 전달 계약을 만들고, 공개 모델·공급 option·성능 source/snapshot·가격 revision·참고 workload와 **대상 회사 업무/안건 매핑**을 확인한 뒤 기존 Enterprise model-cost preview/freeze 경로를 사용하는 것입니다. 기존 조회 화면을 새로 만들 필요는 없습니다. Main의 `ScenarioInput`을 회사 안건으로 바로 저장하거나 단순 URL 이동을 고정 대안 생성으로 표시하지 않습니다. 현재 회사의 자료 모드·권한·근거 사용권·평가 개정은 기존 D02 경로에서 다시 검증합니다. [E24](#e24)

## 3. 수집 필드와 계산·화면 필드를 구분하기

| 데이터 경로 | 현재 확인한 필드·처리 | 확인한 간극 | 가장 가까운 확장 지점 |
| --- | --- | --- | --- |
| 모델 성능 계약 | Epoch ECI·GPQA·SWE·OTIS, AA 9개 지수, ECI 신뢰 구간, 지표 conditions, 모델 revision/alias, 출처 scope·hash·parser·license를 보존합니다. | `ModelPerformanceMetricId`는 닫힌 목록이며 kind는 `index`/`accuracy`입니다. METR 시간 지평처럼 단위와 해석이 다른 계열은 이 계약에서 정의되지 않았습니다. | 성능 snapshot/검증 schema·compiler·DTO·그래프 축·범례를 함께 확장합니다. METR의 사실 확인과 방법론은 별도 지수 보고서를 따릅니다. |
| AA Free 파서 | 가격 input/output/cache hit/write와 속도·TTFT·첫 answer token·end-to-end median을 파싱해 `sourceValues`에 보존합니다. 페이지 종료·중복 ID·지수 버전을 검증합니다. | 파싱된 부가 값과 Main 성능 read 모델은 다릅니다. `ModelPerformanceRecord`는 scores 중심이며 부가 값의 typed 소비 계약이 없습니다. 조사 01의 추가 평가/비용 필드를 현행 Free 파서가 모두 소비한다고 볼 수 없습니다. | Free 파서·버전 schema·compiler의 기존 원문 보존을 이용해 필드별 단위·coverage를 추가하고 소비 DTO를 확장합니다. 공개 가격 원천으로 바로 승격하지 않습니다. |
| 모델 기능/사양 | `ModelRegistration.capabilities` 문자열, 카탈로그의 agentic/multimodal 설명, context/max output/speed 지표가 있습니다. models.dev 보완 파서는 context/output·open weights·release를 가져옵니다. | 설명 필드의 존재는 tool calling·vision·JSON schema·reasoning 등 endpoint별 기능이 검증됐다는 뜻이 아닙니다. models.dev의 모든 필드를 현행 파서가 가져오지는 않습니다. | 기존 모델 개정·공급 option에 기능별 지원/미확인·효력일·원천 조건을 추가합니다. 별도 카탈로그를 처음부터 만들 필요는 없습니다. |
| 가격 보완 feed | OpenRouter 보완 feed는 prompt/completion을 관측 가격으로 가져옵니다. 기존 카탈로그는 계산/과거/묶음 평균 목적과 채널·지역을 구분합니다. | OpenRouter의 endpoint·정책·전체 modality 요금까지 연결한 것으로 해석하지 않습니다. | 기존 공급 option/가격 차원·원문 단위 계약을 확장합니다. 원 공급자 정가, 실제 계약 할인, 청구 금액을 구분합니다. |
| InferenceX | 평균 interactivity와 GPU당 처리량, engine/precision/concurrency, p99 TTFT·ITL 원문/단위·행 hash를 처리합니다. goodput 도메인은 손실 중복과 용량 0·최소 임대 단위를 검증합니다. | strictV2 전력·전체 API·disagg·TPOT·모든 실제 p99 표본이 이 경로에 연결됐다고 확인하지 않았습니다. | 기존 측정 행/curve와 goodput을 확장합니다. 조사 02/02b의 응답 field를 실제 fixture·변환·reader·화면까지 대조합니다. |

근거는 [E01](#e01), [E03](#e03), [E04](#e04), [E07](#e07), [E18](#e18), [E19](#e19), [E20](#e20), [E21](#e21)입니다. 원문을 보존하는 것, typed 필드로 계산하는 것, 화면에서 보여주는 것, 변경 API로 고정하는 것은 별도 완료 조건입니다.

## 4. DecisionFactFeed가 이미 담는 사실

기존 포트는 `synthetic`/`customer` 어댑터를 구분하고 등록된 어댑터만 사용합니다. 요청 본문에서 임의 원천 URL·고객 키를 받지 않습니다. 합성 구현이 있으며 실제 고객 연결은 CUSTOMER-01~05로 보류합니다. [E22](#e22)

공동 합격·완료·초안 채택의 결과 정의도 이미 있습니다. 기존 `OutcomeDefinitionRevision`은 집단·기간·중복 제거·품질/SLO 규칙과 `maxAttempts`, 재작업 마감, `humanReviewPolicy`를 고정 개정으로 보존합니다. 따라서 공동 결과 판정이나 사람 검수 정책을 새 기능으로 다시 만들지 않습니다. 후속 확장은 이 정의에 실제 시도·검수·채택 관측과 비용을 연결하는 작업입니다. 정책의 최대 시도 수를 실제 attempt 기록으로 취급하지 않습니다. [E25](#e25)

기존 업무 신호는 마감·계약 갱신·비용 변화·품질 변화·근거 정정의 원천을 연결합니다. D01은 업무 항목을 조회하고, D04는 현재 선택의 원천 revision과 연결된 업무 항목을 읽습니다. 근거 변화의 재검토 표시도 기존 책임이며, 새로 추가할 원천의 변경 의미를 이 경로에 연결해야 합니다. 조회된 업무 항목을 자동 메시지 발송이나 새 평가·승인 실행으로 해석하지 않습니다. [E26](#e26)

| kind | 현재 typed 필드 | 공급망 분석을 위한 후속 의미 확인 |
| --- | --- | --- |
| usage | provider/model, quantity, request/token/gpu_hour, input/output/cached tokens | cache가 input의 부분집합인지, reasoning이 output에 포함되는지, root 업무/attempt/fallback·도구 사건의 연결은 현행 typed payload만으로 보장되지 않습니다. |
| billing | economicEventKey, usageRecordKey, amount/currency, 인식 기준, usage/fixed/credit/refund, 추정/지급 시각, 선택 coverage·usage revision/hash | 청구와 gateway 추정 비용을 같은 사용의 대사 관계로 연결합니다. 할인·credit를 중복 절감으로 가산하지 않습니다. |
| outcome | 정의/집단, 완료/모집단/적격/누락/품질/SLO/공동 합격 수, p95, 직접/주변/가정 공동 기준, 표본 방법 | 공동 합격을 두 주변 비율의 곱으로 만들지 않습니다. 채택 업무 정의·대기/미관측·분모는 기존 결과 정의와 함께 확정합니다. 집계 p95만으로 전체 분포를 복원하지 않습니다. |
| labor | role, minutes, recorded/assumed | 검수/재작업/운영의 시간 성격·대상 집단·회피 가능한 지급을 구분합니다. 원천에 없는 업무별 상세를 추정해 만들지 않습니다. |
| resource | resourceKey, capacity/used/reserved, gpu_hour/request/person_hour, economicEventKeys | 동일 workload/SLO의 확보 용량인지 확인합니다. 시간 단위 용량을 순간 처리량이나 실시간 재고로 변환하지 않습니다. |
| contract | 계약/provider, hypothesis/executed, 통화, 최소 약정, 갱신 통지/종료, 전력 포함, 지급 일정 | endpoint별 할인·잔여 의무·해지 조건·처리/보관 정책의 typed 적용 범위를 보완합니다. 계약 엔진·고정 계약 개정은 별도 기존 경로입니다. |
| budget | 예산 key·통화·인식 기준·한도·배정·정책 key | 현금/기간 원가/약정과 실제 승인 사건·권한을 연결합니다. 단순 budget fact를 승인 완료로 표시하지 않습니다. |
| execution | 실행/외부 결정/configuration key, started/applied/failed/rolled_back, 적용 시각·coverage | 동일 고정 선택과 실제 적용 증거를 연결합니다. feed 사건과 실행 계획 명령을 혼동하지 않습니다. |
| revenue | 거래/product/segment, 총액/할인/환불/통화/수량 | 같은 상품·기간의 원가·적격 결과와 대사합니다. 공개 시장 성장률을 고객 매출로 바꾸지 않습니다. |

모든 종류는 source record/revision, event/observed 시각, 유효 기간, upsert/correct/cancel·supersedes, sourceKind·합성 의존·완전성·누락 필드·provenance·payload hash를 함께 가집니다. 배치는 cursor/nextCursor/watermark/dataThrough/hasMore를 제공합니다. 기존 feed를 대체하기보다 결정에 필요한 상세 의미를 추가하는 것이 가장 작은 경로입니다. [E23](#e23)

## 5. 후속 작업 분류: AC01~AC12

아래 ID는 이 조사 묶음의 기능 분류 ID입니다. 기존 수용 기준의 AC 번호나 구현 task ID를 대신하지 않습니다. 새 기능은 조사한 계약에서 확인되지 않은 판단 모델이며 저장소 전체의 부재를 단정하는 표현이 아닙니다.

| ID·결정 | 분류·현재 재사용 | 후속 제안과 영향 범위 |
| --- | --- | --- |
| AC01 업무별 모델 적격성 | **기존 확장 + 새 지수 계열**. ECI·AA·품질 등급 비교가 있습니다. E01/E02/E18 | METR 시간 지평 등 새 계열은 별도 단위·신뢰 구간·성공 기준으로 추가합니다. 고객 업무 적격성은 합성 task 평가와 결합합니다. 성능 API/schema·snapshot·D02 후보·공개 분석 축이 영향을 받습니다. |
| AC02 성능–비용 frontier | **기존 확장**. Main 성능/단가 후보 비교와 AA 부가 원문이 있습니다. E02/E07 | 평가 비용·reasoning budget·속도 조건을 권리 범위 안에서 연결합니다. AA entitlement, parser/sourceValues→typed DTO→표/tooltip을 대조합니다. 단순 지수÷단가를 업무 성공당 총원가로 표시하지 않습니다. |
| AC03 기능·context에 맞는 공급 후보 | **기존 확장**. 기능 설명·모델 사양·공급 option이 있습니다. E19/E20 | tool/vision/구조화 출력·context/output 제한을 endpoint·revision별 지원/미확인으로 만들고 불가 후보를 제외합니다. catalog schema·보완 adapter·후보 필터·근거 UX가 영향을 받습니다. |
| AC04 정가·계약·청구의 공급 비용 | **기존 확장**. 공급 가격·채널/지역·고정 계약·대사 경로가 있습니다. E12/E21/E23 | cache/batch/modality·원 단위·세금·할인·잔여 약정과 동일 청구 사건을 연결합니다. 가격 adapter/차원·계약 개정·TCA·D03 지급표를 확장합니다. |
| AC05 SLO를 지키는 용량 | **기존 확장 + 새 수요 배분 모델**. GPU curve·p99·goodput·resource fact가 있습니다. E03/E04/E23 | 실제 p99 coverage와 길이·burst/queue·replica·여유 조건을 보존합니다. API/GPU/batch 간 수요 배분은 별도 모델로 정의합니다. benchmark 입력·용량 API/그래프·resource 제약이 영향을 받습니다. |
| AC06 retry·cache·reasoning·도구의 비용 | **기존 확장**. retry/cache 비용 분해와 운영 retry 모델이 있습니다. E10/E11 | 현재 고정 모델 연결은 `cacheBasis: not_in_fixed_model`, cache 단가 null·기여 원천 없음입니다. attempt/root task, cache 부분집합, reasoning 포함 관계·도구 사건을 최소 확장합니다. feed/schema·원장 대사·고정 모델·G02가 영향을 받습니다. |
| AC07 업무별 공급 조합 | **새 판단 모델, 기존 비교 재사용**. API/GPU 대안·민감도·투자 조합을 재사용합니다. E02/E09/E14 | 실시간/배치·fallback·cache/검색·사람 검수 조합의 품질/SLO/용량/정책 공동 제약을 명시합니다. 대안 구성·시나리오 DTO·합성 oracle·D02의 선택 이유가 영향을 받습니다. runtime routing 서비스를 자동 설치하는 제안이 아닙니다. |
| AC08 한국의 총원가와 투자 전환점 | **기존 확장**. 공개 GPU·전력·공수·거시 입력과 원장 연결이 있습니다. E09/E12 | 조사 03/04의 유효 가격·전체 국내 전기요금·임금/FX를 연결하고 기간 원가/초기 현금/회피 불가 의무를 나눕니다. 기존 adapter·고정 profile·민감도·D03를 확장합니다. 계산 엔진 존재와 현행 공식 수치 확보를 구분합니다. |
| AC09 공급·정책·모델 수명 위험 | **기존 메타 확장 + 새 적격성 모델**. channel/region·계약 날짜와 현재 접근 검사가 있습니다. E12/E19/E22 | 처리/저장 지역·retention·license·모델 종료·quota/status를 별도 의미로 기록합니다. catalogued/requestable/observed_available/contracted/running을 구분합니다. policy adapter·후보 제외 사유·D01 확인 과제가 영향을 받습니다. |
| AC10 근거·권리·개정 재현 | **기존 확장**. source scope/hash/parser/license, 고정 모델/원장·현재 접근·정정 feed가 있습니다. E06/E18/E23 | 원천별 제품 이용권·raw/파생 결과의 보관 수명·방법론 vintage를 추가합니다. publication/권리 계약·manifest·고정 조회·근거 drawer가 영향을 받습니다. 기존 자료 삭제는 승인 범위가 아닙니다. |
| AC11 검토·승인·예산·실행 | **기존 확장**. 읽기뿐 아니라 명령 API와 투자 명령 UI가 있습니다. E13~E17 | 공급 제약·현금/약정·정책 근거를 기존 검토 packet/승인 한도/실행 configuration에 연결합니다. 자동 최저가를 승인·지급으로 처리하지 않습니다. 고정 기록·권한·멱등·충돌 시험과 D03/D04 연결이 영향을 받습니다. |
| AC12 계획 대비 적격 업무·가치 | **기존 확장 + 새 원인/집단 분석**. D04 후속 비교·공수·가치 귀속·실행 coverage가 있습니다. E15/E17/E23 | 시도→완료→공동 합격→채택의 동일 집단 funnel, 원가/품질/SLO/적용 범위와 잔차를 연결합니다. 비교 대조군·회피 가능한 현금·시간 가치를 구분합니다. outcome/feed·후속 비교·상품 revenue 대사·D04가 영향을 받습니다. |

가장 먼저 할 일은 AC06의 의미 계약과 AC10의 근거 계약을 작은 합성 사례로 확인하는 것입니다. 이를 바탕으로 AC01/03의 적격 후보와 AC05/07의 공급 조합을 계산하면, 추가 자료가 실제로 후보 제외·용량 병목·총원가·승인 이유를 바꾸는지 확인할 수 있습니다. 모든 원천·지수·modality를 동시에 도입할 필요는 없습니다.

## 6. 검증 근거와 남은 확인

관련 시험에는 공개 분석의 익명 조회·조직 원문 차단·출처 전환, AA의 내부 scope·페이지 종료·null·버전, 비용 분해의 retry/cache 중복 방지·미확인 잔차, goodput의 손실 중복·최소 임대 단위, D04의 고정 선택·현재 권한·무쓰기 복원, 실행 증거의 정정/재전송이 정의되어 있습니다. [T01](#t01)~[T06](#t06)

이번에는 소스와 시험 정의·기존 실행 기록만 읽었습니다. 앞선 조사에서 절대 소스 링크 53개의 파일 존재와 행 범위를 확인했습니다. 10월 13일 추가한 E25·E26 링크는 앞서 읽은 소스의 확인된 행을 연결했으며, 소스 추가 탐색이나 시험을 수행하지 않았습니다. build·typecheck·test·서버·DB·공급자 계정·운영 endpoint를 실행하지 않았습니다. 기존 전체 coverage/E2E·220개 기준 대사·고객 검증의 완료 여부는 최신 HANDOFF/진행 기록을 따릅니다. 이 조사에서 남은 연결을 모두 구현됐다고 표시하지 않습니다.

## 7. 실제 파일과 행 근거

아래 링크는 조사 시점에 확인한 절대 경로입니다. 이후 편집으로 행 번호가 바뀔 수 있습니다.

<a id="e01"></a>**E01** [성능 지표·score 계약](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/reference-data/model-performance-snapshot.ts:9), 같은 파일 :48, :63, :71입니다.

<a id="e02"></a>**E02** [Main 모델 성능 화면](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/presentation/components/model-performance-screen.tsx:109), [품질 등급·성능/단가 계산](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/use-cases/compare-model-performance.ts:307), 같은 파일 :445입니다.

<a id="e03"></a>**E03** [InferenceX 평균/처리량 변환](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/ingestion/inferencex/benchmark-rows.ts:45), 같은 파일 :85, :127, :138입니다.

<a id="e04"></a>**E04** [p99 지원 필드와 실제 자료 coverage 설명](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/ingestion/inferencex/inferencex-schema.ts:53), [기존 GPU 비용 비교](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/domain/services/hardware-comparison.ts:139)입니다.

<a id="e05"></a>**E05** [분석 경로 검증](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/app/enterprise/[organizationId]/analysis/page.tsx:15), [세 탭](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/app/enterprise/public-analysis-client.tsx:28), 같은 파일 :266, :301, :314의 Main 화면 재사용입니다.

<a id="e06"></a>**E06** [공개 GET 허용 목록](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/app/enterprise/public-analysis-services.ts:25), 같은 파일 :54의 익명 조회, :91의 출처 읽기, :126의 결과 scope·출처 검사입니다.

<a id="e07"></a>**E07** [AA 파서의 가격·속도 필드](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/ingestion/artificial-analysis/free-connector.ts:25), 같은 파일 :86의 페이지 검사, :110의 sourceValues, [조직 scope 발행 제한](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/publication/model-performance-compiler.ts:15)입니다.

<a id="e08"></a>**E08** [D01 고정 평가·업무 연결](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/enterprise/use-cases/read-decision-home.ts:38), 같은 파일 :93, :95, :105입니다.

<a id="e09"></a>**E09** [D02 비용/민감도 분석 job 화면](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/app/enterprise/decision-workspace-analysis.tsx:32), 같은 파일 :136, :329, :356입니다. 공개 GPU/전력/공수 연결은 [최신 HANDOFF](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/HANDOFF.md:9)의 범위와 잔여 검증을 함께 따릅니다.

<a id="e10"></a>**E10** [throughput/model_mix/retry/cache 분해](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/domain/enterprise/decision-cost-drivers.ts:15), 같은 파일 :138, :170, :205의 미확인·계산·중복 처리입니다.

<a id="e11"></a>**E11** [고정 모델 API driver의 cache 한계](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/enterprise/decision-model-api-drivers.ts:27), 같은 파일 :57, :88, :93, [고정 원장 연결 범위](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/enterprise/read-decision-model-api-drivers.ts:20), [운영 retry 계산](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/domain/enterprise/operating-time.ts:58)입니다.

<a id="e12"></a>**E12** [고정 계약·지급 근거를 읽는 D03](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/enterprise/use-cases/read-decision-review.ts:43), 같은 파일 :245, :308, [화면의 투자/예산 상태](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/presentation/enterprise/decision-review-screen.tsx:455)입니다.

<a id="e13"></a>**E13** [검토 요청/배정/전이 API](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/http/routes/enterprise-decision-review-api.ts:87), 같은 파일 :159, :188입니다.

<a id="e14"></a>**E14** [투자 선택·승인·예산 API](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/http/routes/enterprise-investments-api.ts:826), 같은 파일 :852, :880, [승인·reserve/link/release UI](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/app/enterprise/decision-investment-commands.tsx:39), 같은 파일 :295입니다.

<a id="e15"></a>**E15** [D04 고정 선택·실행/비교 reader](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/enterprise/use-cases/read-decision-followup.ts:29), 같은 파일 :110, :205, :227, [공수·실행·재배치 화면](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/presentation/enterprise/decision-followup-screen.tsx:352), 같은 파일 :558입니다.

<a id="e16"></a>**E16** [실행 계획·전이·관측 명령 API](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/http/routes/enterprise-decision-execution-api.ts:104), 같은 파일 :133, :157입니다.

<a id="e17"></a>**E17** [후속 비교·feed 적용 범위·가치 귀속 API](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/http/routes/enterprise-decision-followup-api.ts:57), 같은 파일 :95, :119입니다.

<a id="e18"></a>**E18** [snapshot 버전 schema와 sourceValues](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/reference-data/model-performance-snapshot-schema.ts:136), 같은 파일 :152, :170, [성능 모델 read 계약](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/reference-data/model-performance-snapshot.ts:71)입니다.

<a id="e19"></a>**E19** [모델 기능 문자열·공급 option의 채널/지역](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/domain/platform/publication/catalog-changes.ts:30), 같은 파일 :45, [모델 profile·metric](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/reference-data/model-catalog.ts:47)입니다.

<a id="e20"></a>**E20** [models.dev가 실제 가져오는 보완 사양](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/ingestion/aggregators/models-dev-feed.ts:52), 같은 파일 :59입니다.

<a id="e21"></a>**E21** [OpenRouter prompt/completion 보완 feed](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/ingestion/aggregators/openrouter-models-feed.ts:14), [계산·과거·묶음 목적](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/reference-data/model-catalog.ts:15)입니다.

<a id="e22"></a>**E22** [등록된 synthetic/customer feed 포트](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/enterprise/ports/decision-fact-feed.ts:21), [합성 adapter](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/enterprise/synthetic-decision-fact-feed.ts:42)입니다.

<a id="e23"></a>**E23** [9종 payload·원천/정정 envelope](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/domain/enterprise/decision-fact.ts:9), 같은 파일 :22, :116, [페이지·watermark·완료 시각](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/enterprise/dtos/decision-fact-feed.ts:24)입니다.

<a id="e24"></a>**E24** [공개 모델 화면에 전달하는 props·GPU 링크 생성](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/app/enterprise/public-analysis-client.tsx:266), 같은 파일 :283, :301, [조회 전용 services](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/app/enterprise/public-analysis-services.ts:82), 같은 파일 :124, [Main 모델 적용 제한](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/presentation/components/model-performance-screen.tsx:298), 같은 파일 :734, :749, [GPU 적용 조건](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/presentation/components/hardware-comparison-screen.tsx:291), [기존 Enterprise model-cost preview/freeze](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/http/routes/enterprise-decision-model-costs-api.ts:101), 같은 파일 :137입니다.

<a id="t01"></a>**T01** [공개 조회 scope·출처 시험](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/unit/presentation/enterprise/public-analysis-services.test.ts:41), [화면 출처/탭 시험](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/unit/presentation/enterprise/public-analysis-client.test.tsx:80)입니다.

<a id="t02"></a>**T02** [AA 조직 범위·페이지·null 시험](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/unit/infrastructure/ingestion/artificial-analysis-free.test.ts:149), 같은 파일 :185, :259, :277, :303입니다.

<a id="t03"></a>**T03** [비용 분해 중복·미확인 시험](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/unit/domain/enterprise/decision-cost-drivers.test.ts:73), 같은 파일 :81, :91, [실제 고정 모델 G02 연결 시험](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/integration/application/enterprise/decision-model-api-driver-flow.test.ts:15)입니다.

<a id="t04"></a>**T04** [goodput 손실/용량/임대 단위 시험](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/unit/domain/goodput/throughput.test.ts:33), 같은 파일 :65, :81, [TTFT/ITL/TPOT 구분 시험](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/unit/domain/goodput/tail-latency.test.ts:133)입니다.

<a id="t05"></a>**T05** [D04 무쓰기 복원·권한 시험](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/integration/http/enterprise/decision-followup-view.test.ts:17), [reader snapshot·선택·권한 반례](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/unit/application/enterprise/read-decision-followup.test.ts:97), 같은 파일 :214, :222, :233입니다.

<a id="t06"></a>**T06** [실행 계획/증거·정정·재전송 시험](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/test/integration/http/enterprise/decision-execution-plans.test.ts:15)입니다.

<a id="e25"></a>**E25** [공동 합격·완료·초안 채택의 결과 종류](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/domain/enterprise/outcome-definition.ts:14), [집단·판정·시도 한도·사람 검수 정책을 가진 고정 결과 정의](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/domain/enterprise/outcome-definition.ts:17)입니다.

<a id="e26"></a>**E26** [기존 원천·review_signal의 고정 ref 재사용](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/domain/enterprise/decision-work-signal.ts:30), [마감·계약 갱신·비용·품질·근거 정정 causeType](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/domain/enterprise/decision-work-signal.ts:34), [D01 업무 항목 조회](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/enterprise/use-cases/read-decision-home.ts:93), [D04의 선택 원천에 연결된 업무 항목 소비](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/application/enterprise/use-cases/read-decision-followup.ts:152)입니다.
