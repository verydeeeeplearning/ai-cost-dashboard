# 데이터와 근거 계약

작성 기준일은 **2026-10-13, revision 2**입니다. [축소 범위](09-enterprise-scope-reduction.md)의 자료 의미·최소 수집·고정·호환 계약입니다. 현행 계약과 새 제안을 구분하며 수집·고객 연결 완료를 선언하지 않습니다. 원래 설계는 history/20261013-full-design-v1.zip에 보존합니다. 논리 필드는 새 물리 table을 자동 요구하지 않습니다.

한국어 본문은 쉬운 한국어 문서 스킬을 적용했습니다. [전체 연구](../../research/token-supply-chain-20261012/README.md), [현재 구현 대조](../../research/token-supply-chain-20261012/11-application-coverage.md), 기존 [최소 연동](../enterprise-decision-backend/02-data-and-integration.md)을 근거로 사용합니다. API·저장은 [05](05-api-storage-state-security.md), 고객 연결 보류는 [현재 납품 범위](../../plans/enterprise-ai-economics/05-current-delivery-scope.md)가 원본입니다.

## 1. 판단에 필요한 사실과 현재 납품 범위

공개 근거는 후보·같은 조건의 추정 원가·용량·제약을 비교하는 자료입니다. 고객 합격·청구·체결·확보량을 대신하지 않습니다. 회사 사실은 현실적인 합성 자료로 저장·고정·선택·정정 흐름을 완성합니다. 공개 자료를 모두 가상 숫자로 바꾸지는 않습니다.

| 역할 | 현재 자료 | 표시와 한계 |
| --- | --- | --- |
| 공개 측정 | 허용 AA·Epoch·선택 GPU/업무 평가, METR 참고 | 출처·조건·권리·기준일·coverage. 고객 합격·SLO가 아닙니다. |
| 공개 가격 | 공급 정가·국내 요금/임금·FX | 원 단위·통화·효력·포함 비용. 계약·실청구·급여가 아닙니다. |
| 조직 요구 | 합성 업무·검수·안전·예산 | 조직·mode·개정·합성 의존. 고객 확정 정책이 아닙니다. |
| 업무 관측 | 기존 9종 합성 fact feed | 원 사건·정정·집단·기간·적용. 고객 호출·지급·실현 성과가 아닙니다. |
| 시나리오 | 수요·활용률·검수·전환의 선언 범위 | assumed와 근거. 실제 발생과 구분합니다. |

dataMode=demo/customer, adapterKind=synthetic/customer, fact sourceKind·syntheticDependency·observed/assumed는 다른 축입니다. customer의 합성 fixture도 연결 증거가 아닙니다. 공개 실측과 합성 회사 계산은 상위까지 합성 의존을 전파합니다. 조직 slug는 API UUID가 아닙니다. 조직·mode·부모·strict body·현재 권리를 검사합니다.

고객 재개 후 ACP CI/gateway/FinOps의 **한 작은 읽기 feed**와 업무 매핑을 우선합니다. 9 kind가 9개 시스템 연결은 아닙니다. 전체 HR/ERP·문서 저장소·DW·새 gateway는 기본 요구가 아닙니다. 현재 고객 API·파일 수입·키·계정은 활성화하지 않습니다. 월별 수동 공개 입력으로 연동을 대체하지 않습니다.

## 2. 기존 계약과 필요한 변경

| 현행 | 확인 범위 | 최소 확장 |
| --- | --- | --- |
| ModelPerformanceMetricId/Kind | Epoch 4종·AA 무료 9종, 닫힌 index/accuracy | 실제 쓰는 지표만 등록합니다. latency/duration은 단위·의미가 다른 bounded typed 분기입니다. |
| Score/Snapshot | value·선택 low/high·문자열 conditions, optional schemaVersion=2 | 제안 v3는 CI 수준·비교 조건·latency/duration·provider 조건 소비에 한정합니다. |
| AA Free parser | 가격/cache·속도·TTFT/TTFA/E2E median의 sourceValues 보존 | 사용하는 값만 parser→typed→계산→DTO→표/근거에 연결합니다. raw 보존만으로 소비 완료가 아닙니다. |
| InferenceX curve/goodput | engine·precision·concurrency·평균·p99 파서 | 선택 recipe의 물리 칩·분모·SLO coverage·전력 경계입니다. 파서와 실제 p99 값은 다릅니다. |
| FactEnvelope/Feed | v1·9 kind·등록 adapter·cursor/receipt | v2는 전체 원가·같은 집단 joint·meter 포함 관계·필요 관측의 선택 확장입니다. 포트는 유지합니다. |
| WorkloadRequirementRevision | 기존 service/definition·기간/population/unit·품질/E2E/시도 한도 | 별도 profile을 만들지 않고 언어·capability·문맥·정책의 필요한 typed 참조만 추가합니다. |
| MeasurementDatasetRevision | cohort·observedUntil·completeness·근거·정정 | 대안/근거와 결과의 binding·동등성 검사를 확장합니다. 새 validation plan/result 집약은 요구하지 않습니다. |

현행 [성능 snapshot](../../../src/application/reference-data/model-performance-snapshot.ts), [fact](../../../src/domain/enterprise/decision-fact.ts), [feed](../../../src/application/enterprise/ports/decision-fact-feed.ts), [요구 조건](../../../src/domain/enterprise/workload-requirement.ts), [dataset](../../../src/domain/enterprise/measurement-dataset.ts)을 확인했습니다. 기존 요구 HTTP·저장·감사는 05에서 연결합니다. 새 binding과 typed 소비가 현재 그대로 구현됐다고 주장하지 않습니다.

## 3. 근거 봉투와 시간의 의미

기존 source registry·revision·snapshot을 재사용합니다. 기능별 원본 복제·조직 자료의 공개 scope 승격은 하지 않습니다.

| 의미 | 필드·규칙 |
| --- | --- |
| 정체성 | sourceId/sourceRevision/sourceRecordKey·model revision·provider endpoint. 표시 이름은 자연키가 아닙니다. |
| 해시 | raw/normalized/content 범위를 구분합니다. partial Range hash는 전체 파일 hash가 아닙니다. |
| 수신 | retrievedAt/ingestedAt은 조회·수신 시각이며 관측·효력일이 아닙니다. |
| 발행 | publishedAt/sourceUpdatedAt은 원천 값입니다. HTTP Date로 갱신일을 만들지 않습니다. |
| 관측 | observedPeriod/measurementWindow·timezone. releaseDate는 실행일이 아닙니다. |
| 효력 | effectivePeriod는 시작 포함·종료 제외입니다. 현재 가격을 소급하지 않습니다. |
| 조회 | 등록 endpoint·안전 query·page/range·API version. key/token/고객 비밀은 기록하지 않습니다. |
| 비교 | methodology/parser 개정·workload·suite/scaffold·coverage·계보를 구분합니다. |
| 권리 | rights/access proof/retention 참조. 접근권은 재배포·영구 보관권이 아닙니다. |

Decimal 문자열·원 단위·통화를 보존합니다. 정수 개수·양수 분모·ratio·low≤value≤high를 검사합니다. 날짜만 있으면 임의 실행 시각을 만들지 않습니다. null에는 not_reported/access_denied/not_measured/not_applicable/invalid/unverified 사유가 있습니다. 유효 0과 미확인 0은 다릅니다.

hash는 진실성·권리 증거가 아닙니다. 원문 보관권이 없으면 rawHash=null과 허용 메타·확인 범위를 남깁니다. 기밀 존재를 노출하는 hash에도 원문 접근 정책을 적용합니다.

## 4. 버전 지표와 관측 계약

### 4.1 실제 사용하는 지표의 bounded typed 계약

제안 metric v3는 **후보 비교에서 실제 소비하는 지표**만 다룹니다. index/accuracy는 현행 의미를 유지합니다. latency/duration은 family·unit·basis로 구분하고 등록 필드만 읽습니다. 임의 metric·수식은 받지 않습니다. 7종 kind의 범용 MetricDefinitionRevision/MetricObservation registry, AA 전체 media·직종·task catalog 활성화는 현재 제품 책임에서 제외합니다.

| 값 | 필수 의미 |
| --- | --- |
| ECI/개별 평가·허용 AA index | 출처·원 척도·model·suite/방법론·비교 조건입니다. 합친 순위를 만들지 않습니다. |
| TTFT/TTFA/ITL/TPOT/E2E | metric 대상·second/millisecond·부하·집단·latencyPercentile·coverage입니다. |
| METR 읽기 참고 | human_minute·successThreshold·TH series·suite/scaffold·방법론·갱신 중단입니다. 고객 합격 입력이 아닙니다. |
| provider 조건 | endpoint·지역·tier·기능·documented/observed·효력입니다. 모델 집계 SLO를 복사하지 않습니다. |

값·원값/원단위·변환 근거·sourceRef·basis·표본/누락·적용성을 같은 고정 행에 연결합니다. 등록 지표 정의는 코드·source 개정으로 고정하며 별도 지표 운영 플랫폼은 만들지 않습니다. price meter와 업무 원가는 가격·fact 계약을 사용합니다.

### 4.2 CI와 비교 한계

제공된 CI level/low/high/method·방법론 참조·origin을 보존합니다. 수준 미확인에 0.95를 넣지 않습니다. Epoch 90%·METR 95%는 각각 표시합니다. 단일 ci_95 number는 의미 확인 전 상하한으로 만들지 않습니다. 표본·추출·난도·suite/scaffold는 비교 조건입니다. CI 겹침은 우열 검정·동률이 아닙니다. pass@k/pass^k·partial/binary·best-of-k/단일 시도를 구분합니다.

### 4.3 METR의 읽기 참고 경계

[METR 조사](../../research/token-supply-chain-20261012/10-metr-long-horizon.md)의 p50/p80는 외부 과제군에서 50%/80% 성공 수준의 **사람 기준 과제 길이**입니다. agent 시간·latency percentile·고객 성공 확률·공수 절감·시간 ROI로 변환하지 않습니다. TH1.0/1.1·suite/scaffold·CI·16시간 초과 한계·2026-09-08 적극 갱신 중단을 표시합니다.

허용 고정 YAML 결과를 역사적 참고로 읽습니다. raw runs/task weight 전수 수입·재적합·H/A/M 예산 곡선·최적 중단 solver는 제외합니다. bootstrap 횟수 미확인은 null입니다. raw generation_cost=0은 무료 증거가 아니며 통화·과금 의미 미확인은 비용 value=null입니다. tokens_count를 input/output/reasoning으로 추정 분해하지 않습니다. 권리는 asset별로 확인합니다.

## 5. 업무 요구와 벤치마크 대응

기존 WorkloadRequirementRevision·OutcomeDefinitionRevision을 사용합니다. F02의 능력·품질·정책은 별도 checks입니다. 품질·SLO·필수 안전·도구/권한·문맥·processing/storage/retention·EOL의 확정 위반은 fail, 필수 미확인은 unknown입니다. 공개 지수·카탈로그 지원만으로 pass가 되지 않습니다.

| 자료 | 최소 고정 내용 |
| --- | --- |
| 업무 | service/definition/requirement revision·산출물·언어·population·기간·unit입니다. |
| 조건 | 비교 길이/부하·endpoint·recipe·context·tool·rubric/SLO·검수/실패 정책입니다. |
| 결과 근거 | 등록 fact/dataset/evidence·pack/rubric·recipe·cohort·표본/누락·합성 여부입니다. |
| 미확인 | 영향을 받는 필수 조건·출력과 무엇을 확인할지입니다. |

F05 결과 근거·동등성·표본·누락·확인 조건은 F02에 통합합니다. 별도 검증 계획·holdout 운영·표본 배정·plan/result workflow는 만들지 않습니다. 원 결과가 제공한 pack/split/holdout/표본 방법은 해석 근거로 보존합니다. 대안에 연결하기 전에 서버가 업무·구성·기간·cohort·단위·권리·coverage를 검사합니다. 이 binding은 좁은 신규 확장이며 기존 참조 존재만으로 동등성을 확인한 것은 아닙니다.

proxy 적용성은 direct/related/incompatible/unknown·이유·다른 조건을 기존 mapping/Alternative.evidence·manifest에 연결하며 업무 실측 품질 binding과 분리합니다. 별도 요구 profile/applicability registry·전 직무 mapping은 기본 요구가 아닙니다. 한국어 객관식·Recall을 보고서 의미 보존·최종 채택으로 바꾸지 않습니다. F08은 등록 RAG/문맥/cache 구성 비용을 F07에 통합하고 튜닝 catalog는 만들지 않습니다.

## 6. 출처군별 어댑터와 확보 순서

12개 원천군은 [source-contracts.json](source-contracts.json)의 **inventory**입니다. 연구 접근·문서 확인·부분 응답·고객 보류는 product active와 다릅니다. 기존 connector·ingestion·parser/compiler·rights·publication을 사용합니다. HTML은 Scrapling, JSON/API/공개 파일은 기존 경로입니다. 아래는 자동 수집 선택 범위이며 수동 월별 입력 요구가 아닙니다.

| family | 현재 제품 필수·선택·참고 범위 |
| --- | --- |
| aa | 공통 근거는 허용 기존 Free의 쓰는 index·가격/cache·median입니다. Pro/provider는 부족한 근거의 조건부 보완입니다. 전체 31개 작업·11 media는 필수가 아닙니다. |
| epoch | 공통 근거는 기존 ECI·쓰는 개별 평가·model version·90% CI입니다. EDI/archive 전수 수입은 요구하지 않습니다. |
| pricing | 공통 근거는 선택 endpoint·GPU offer의 meter/tier/region/unit/VAT/효력입니다. 기존 models.dev/OpenRouter·공식/공개 cloud 가격을 씁니다. |
| status_policy | 공통 근거는 선택 endpoint의 기능·processing/storage·retention·rights·EOL·공통 기반입니다. 전수 status 감시는 제외합니다. |
| internal_feed | 공통 회사 근거는 등록 합성 9 kind·업무 매핑입니다. 실제 읽기는 고객 재개 뒤입니다. |
| fx_macro | 통화 변환에 기존 고정 FX·같은 날짜 교차 환율을 씁니다. macro 추정 수요·할인율 모델은 제외합니다. |
| inferencex | GPU 안건별 선택 측정 행·recipe·칩·SLO·전력입니다. 모든 GET·Actions log·raw trace·CollectiveX 진단은 현재 책임이 아닙니다. |
| korea_energy | 자가 운영 안건별 KEPCO 유효 전체 요금/계약 전력료입니다. 누락은 partial입니다. 날씨·탄소·SMP 수요 모델은 제외합니다. |
| korea_labor | 공수 비용이 선택을 바꾸는 안건의 직무·기간·포함 비용 참조입니다. 실제 급여·인원 축소로 쓰지 않습니다. |
| taskbench | 해당 언어/RAG/tool/코드 후보의 공식 결과·메타를 선택합니다. 모든 suite·문제 dataset을 활성화하지 않습니다. |
| metr | 허용 고정 YAML의 외부 참고입니다. 비용·성공 확률·시간 ROI·예산 solver 입력이 아닙니다. |
| workforce_ref | O*NET/Economic Index/GDPval/OSWorld는 research-only입니다. 전수 연결·직종 수요/인력 bucket 최적화를 요구하지 않습니다. |

### 6.1 Artificial Analysis 접근과 필드 경계

Free도 x-api-key가 필요합니다. OpenAPI 확인과 인증 응답 확보는 다릅니다. 실제 quota·한도는 계약·헤더로 확인하고 403을 빈 시장·0점으로 바꾸지 않습니다. Commercial/provider grant·operation별 media 접근·재이용권은 별도로 검사합니다. key·구매·약관 동의를 활성화하지 않습니다.

모델 집계·endpoint·median 시계열·P95·원시 측정은 다른 대상입니다. Free 가격·median으로 endpoint SLA를 보장하지 않습니다. 부족한 필드만 보완하며 모든 평가/token/분포를 필수화하지 않습니다. CritPt POST·유료 평가·미디어 실행은 현재 제품 책임이 아닙니다.

### 6.2 InferenceX 실측과 계산의 경계

availability는 측정 존재이며 재고·예약·납기가 아닙니다. views/calculator/TCO의 보간·clamp·기본 가정은 실측과 구분합니다. 같은 model/engine·precision·길이·부하·SLO·run·물리 칩·topology·품질 대응을 확인합니다. 없는 조건은 미확인이며 모든 로그 수입을 기다리며 비교를 막지 않습니다.

*_per_gpu의 물리 칩 분모를 확인합니다. disagg=false의 같은 prefill/decode 8칩은 16칩이 아닙니다. disagg=true는 두 pool·칩·전송 경계를 유지합니다. TP×EP를 무조건 곱하거나 MIG slice를 물리 칩으로 세지 않습니다. p99 ITL/TPOT·TTFT/TTFA는 별도 metric이며 median으로 대신하지 않습니다.

strictV2는 power_valid=1·schema version=2를 함께 확인합니다. v2 joules의 배포 GPU 경계와 GPU/IT/facility를 구분합니다. 시설 계측에 PUE를 다시 곱하지 않습니다. 전력 없는 행은 성능에 남기고 전력만 unknown입니다. 임대 포함 전기를 다시 더하지 않습니다. recipe 밖 용량 외삽으로 구매·확보를 보장하지 않습니다.

## 7. 가격·요금·환율 계약

비교 키는 model/option 개정·provider/reseller·endpoint·region/SKU·meter/tier/context·효력·통화·세금입니다. 공개 price revision·계약·청구·지급은 별도 사실입니다.

| 항목 | 필수 규칙 |
| --- | --- |
| 단위 | token/1k/1m·image·character·audio/video minute·GPU/instance/node-hour·month를 구분합니다. 원값·분모·변환/반올림을 남깁니다. |
| meter | input/cache read/write·output/reasoning의 부분집합·추가 부과를 원천별로 정의합니다. total과 부분을 다시 더하지 않습니다. |
| 조건 | batch/priority/flex·문맥·TTL·지역/modality·최소량/임대시간·idle/stop 과금을 유지합니다. |
| 포함 | VAT/수수료·전력·CPU/RAM/storage/network의 포함/별도/미확인을 보존합니다. 누락은 0이 아닙니다. |
| 성격 | list/contracted/billed/effective·할인/약정·문의 가격을 구분합니다. 시작가는 확보 단가가 아닙니다. |
| 시간 | 조회일·효력일을 나눕니다. 월 상품을 임의 720시간으로 나누지 않습니다. |

OpenRouter -1 sentinel은 raw·유효 단가=null입니다. credit/refund는 billing 사건입니다. blended는 고정 비율을 표시하고 실제 meter로 재계산합니다. 중개 가격을 모든 cache/tool/modality 요금으로 확대하지 않습니다.

KEPCO는 종별·전압·옵션·계절/시간대·기본 산정전력·전력량·조정·VAT/기금·효력/반올림을 고정합니다. 전체 수치 미확인은 kWh/에너지 부분합과 전체 요금 unknown을 구분합니다. SMP·평균 판매단가·해외 전기료는 국내 청구가 아닙니다.

FX는 방향·기관·관측일·vintage·basis를 고정합니다. 교차 환율은 같은 날짜 KRW/EUR÷USD/EUR이며 날짜/basis를 조용히 혼합하지 않습니다. 기준·결제/헤지·수수료는 별개입니다. 임금은 직무·조사/적용 기간·근로시간·포함 항목을 보존하고 포함 부담을 다시 더하지 않습니다. 시간 가치를 지급 절감으로 쓰지 않습니다.

## 8. Endpoint 정책과 자원 배정 계약

기존 model/option·requirement·contract/resource·정책 근거를 사용합니다. 선택 endpoint의 capability·processing/storage·retention/training·isolation/license·EOL·upstream·효력·documented/observed를 연결합니다. 전 공급자 신규 정책 registry는 요구하지 않습니다. supported/unsupported/unknown과 근거 성격은 다른 축입니다.

배정은 해당 안건·조직/mode·기간/pool의 requested/allocated/reserved/running/observedUsed·unit·coverage를 구분합니다. public catalogued/requestable은 tenant 확보가 아닙니다. 공개 quota·status 정상·benchmark reliability는 확보·고객 uptime·독립 fallback 증거가 아닙니다. GPU-hour를 requests/s로 바꾸지 않습니다.

F13의 능력·정책은 F02에 통합합니다. F10의 선언한 실시간/batch/예비는 F09의 SLO·마감·용량 비교에 통합합니다. scheduler·route 변경·장애 확률 추정은 제외합니다. 공통 기반·정수 자원·확보/미확인은 보존합니다.

## 9. DecisionFactFeed v2의 최소 추가 계약

9 kind·describe/readBatch·source/adapter·scope·cursor/receipt를 유지합니다. 새 payload는 capability와 명시 version으로 선택하고 old strict body에 끼워 넣지 않습니다. kind별 bounded typed 그룹만 허용하며 자유 JSON을 계산하지 않습니다.

| kind | 유지할 사실과 필요한 선택 확장 |
| --- | --- |
| usage | provider/model·quantity/unit·input/output/cache. 업무/cohort/recipe·전체 시도 coverage·token semantics·endpoint/tier/tool을 필요한 범위에서 추가합니다. |
| billing | economicEventKey·usage 연결·amount/currency/basis·charge/credit/refund·coverage. invoice/price/tax·사건 대사입니다. |
| outcome | definition/population·completed/eligible/missing·quality/SLO/joint·sample. 채택/대기·필수 안전 joint·측정 범위입니다. |
| labor | role·minutes·recorded/assumed. cohort의 검수/수정/이관/운영·active/wait·포함 관계입니다. |
| resource | capacity/used/reserved·unit·경제 사건. 안건 pool·물리 경계·배정/관측·workload/SLO 근거입니다. |
| contract | hypothesis/executed·minimum·갱신/종료·전력 포함/payments. meter·잔여/해지/전환입니다. 합성 executed는 실제 체결이 아닙니다. |
| budget | 금액/통화/basis·limit/allocated/policy. 기존 승인 대상 참조이며 승인 명령이 아닙니다. |
| execution | fixed decision/config·state/coverage. 적용 기간/cohort·부분/rollback입니다. 계획은 적용 사실이 아닙니다. |
| revenue | transaction·gross/discount/refund·units. 관련 안건 인식/coverage이며 시간 가치와 합치지 않습니다. |

전체 원가·직접 joint를 판단할 수 있는 **업무/기간/recipe 집계 feed를 기본 허용**합니다. 모든 유료 시도·실패/timeout/fallback·도구·검수의 포함 coverage와 고유 경제 사건 대사는 필수입니다. 전체 원가는 확인돼도 원인 귀속이 없으면 원인 분해는 partial입니다. 모든 trace를 도입 선행 조건으로 강제하지 않습니다.

### 9.1 workflow·attempt·비용의 연결

원천이 제공하는 root/attempt/retry/parent·tool 상세는 필요한 판단에 활용합니다. 없는 ID를 가짜로 만들지 않습니다. prompt/response·문서 본문·개인 급여는 기본 수집하지 않습니다. 합성 키는 seed/generator/clock을 표시합니다.

root가 child 비용을 포함하면 다시 더하지 않습니다. gateway 추정·청구·effective/cash는 같은 사건 관점이며 합산하지 않습니다. timeout/cancel/failed도 유료일 수 있고 누락/미청구는 0이 아닙니다. fact 철회·요청 취소·환불은 다릅니다. retry/fallback/cache-miss 태그는 겹칠 수 있습니다. waterfall은 배타적 구분/명시 배분·잔차를 사용합니다.

### 9.2 지연·공동 합격·검수

같은 집단 종단 SLO/마감·coverage를 받습니다. histogram은 원천이 제공하고 판단에 필요할 때 사용합니다. cohort/window/unit/bucket/temporality가 다르면 병합하지 않습니다. p95 평균·단계 p95 합으로 종단 p95/p99를 만들지 않습니다. 없는 p99는 unknown입니다.

품질·SLO·안전·채택 주변 비율 곱은 직접 joint가 아닙니다. 현행 direct_joint/marginal_only/assumed_joint를 유지합니다. 안전이 필수이면 같은 집단의 safety joint가 없을 때 해당 적격 분모는 unknown입니다. 기존 품질/SLO 값은 지우지 않습니다. 정책/실제 공수·grader/채택·완료/대기·누락을 구분합니다. 분모 0은 미산정입니다.

## 10. 배치·커서·정정과 원천 품질

등록 source/adapter·scope·strict schema·단위·날짜·hash·키·불변식을 검사합니다. 같은 key/revision/hash는 재전송, 같은 revision의 다른 hash는 충돌입니다. 정정은 새 revision/supersedes, cancel은 의미 있는 새 사건입니다. 기록 삭제·환불 자동 생성은 하지 않습니다.

accepted/quarantined/rejected/pending·원천 합계를 대사합니다. receipt·정규화·mapping·cursor 전진은 기존 transaction에 묶고 crash 재전송은 수렴합니다. cursor/hasMore는 진행, watermark/dataThrough는 종료 경계입니다. hasMore=true는 최신 완료가 아닙니다. overlap은 원천의 정정/보관 계약에 따릅니다.

record/field/population·mapping coverage·dataThrough·마지막 성공·schema·대사·권리·방법론 상태를 남깁니다. HTTP 200은 완전 수집이 아닙니다. 403/권리/schema는 담당 확인, 429/일시 실패는 Retry-After/backoff입니다. 갱신 중단·발행 지연을 빈 시장으로 쓰지 않습니다. 실패한 수집이 직전 snapshot을 최신으로 만들지 않습니다.

정정·권리·사용 가격/정책/방법론 개정은 고정 dependency로 영향 안건만 F14 기존 work signal에 연결합니다. 읽기가 신호/job/재수집을 만들지 않습니다. 과거 평가·선택·승인·지급은 자동 수정하지 않습니다.

## 11. 발행·권리·보관과 이력 조회

수집/정규화·publication·현재 권리·health는 별개입니다. draft는 active 계산 입력이 아닙니다. 유효성·권리·필수 coverage 통과 범위만 발행하고 일부 행은 coverage_partial입니다. 사용할 행이 없으면 새 active를 만들지 않습니다.

| 사건 | 처리 |
| --- | --- |
| temporary_failure/stale | 확인일/dataThrough·freshness 제한과 허용된 과거 고정 근거를 표시합니다. |
| updates_stopped/archived | 역사적 coverage·새 자료 미제공입니다. 모델 능력 0이 아닙니다. |
| schema_changed/invalid | draft 격리·active 자동 교체 금지입니다. |
| rights_revoked/access_removed | 현재 read/process/derived/export 교집합·허용 metadata/hash 이력입니다. |
| corrected/superseded | 새 개정·재검토입니다. 과거 금액·승인을 덮어쓰지 않습니다. |

코드·문제·결과·가중치·API 권리는 각각 확인합니다. 허용 행위·scope·효력·출처 표시·예외·proof를 기존 권리 개정에 연결합니다. license 문자열·읽기 성공은 상업 가공/재배포/영구 보관 허용이 아닙니다.

원천 raw retention·API history와 결정 보관은 별개입니다. Actions artifact 90일을 결정 삭제 기한으로 쓰지 않습니다. 회수된 원문·식별 가능한 파생값을 총액·차액·순위·좌표·count·CSV로 역산하게 반환하지 않습니다. 공개/조직/mode cache를 나누고 hit에도 현재 권한을 확인합니다.

권리 만료 처분과 기존 증거/보관 자료 삭제 금지를 함께 지킵니다. 자동 삭제·상한 변경·과거 bytes/hash 재작성은 승인하지 않습니다.

## 12. 이전 버전 호환과 적용 단계

공개 snapshot의 version 생략/2·fact v1을 계속 읽습니다. 없는 CI level·token semantics·joint safety·상세는 null/legacy_unknown입니다. low/high만으로 95%를 붙이지 않습니다. stable identity·당시 bytes/hash·고정 입력은 유지합니다.

metric v3/fact v2는 필요한 typed 필드의 **명시 strict 분기**입니다. 미래 version은 unsupported/draft이며 조용히 구버전으로 읽지 않습니다. parser→compiler→계산→reader/표→manifest를 함께 연결합니다. 계산 의미 변경은 새 engine/policy와 명시 재평가입니다.

| 순서 | 제품 결과 |
| --- | --- |
| 근거·호환 | F01·선택 지표 소비·가격/정책/FX·old reader입니다. |
| 업무·전달 | F02 능력/정책·등록 결과 동등성/누락, F03 preview/draft입니다. |
| 원가·공급 | F07 전체 원가/등록 구성, 해당 F09 SLO/선언 공급, F11/F12 비용/현금입니다. |
| 변경·관측 | F14 dependency 영향·F15 같은 집단 적용/결과입니다. 기존 X01은 보존합니다. |
| 고객 재개 | 재개 지시 뒤 실제 scope/권리/coverage를 확인합니다. 시연 라벨 변경으로 승격하지 않습니다. |

## 13. METR 읽기 참고 예시

합성 설명 값 human_minute=120, successThreshold=0.5, CI level=0.95·low=90·high=180은 실제 모델 측정이 아닙니다. family=external_time_horizon, kind=duration, basis=human_task_length, latencyPercentile=null·TH1.1/scaffold 미확인·updates_stopped로 읽기 참고만 허용합니다. 실제 source revision·허용 근거를 고정하고 범용 registry를 만들지 않습니다.

성공 수준과 CI 수준은 다릅니다. 이 값을 customerAcceptanceProbability·deadline·retryFraction·급여/ROI·예산 solver에 전달하지 않습니다. 원천 generation_cost=0도 무료로 계산하지 않습니다.

## 14. usage 집계 계약 예시

제안 v2 합성 집계는 dataMode=demo·adapterKind=synthetic·sourceKind=synthetic_fixture를 사용합니다. kind=usage의 input=1,000·output=500·cached=600·reasoning=200, inputIncludesCacheRead/outputIncludesReasoning=true이면 총 token은 1,500입니다. cache와 reasoning을 다시 더하지 않습니다.

granularity=cohort_recipe_aggregate·allBillableAttemptsIncluded=true·cohort/recipe 개정·driverCoverage=partial을 typed로 고정합니다. cache write/원인 누락은 상세만 partial이며 billing/joint는 별도 같은 집단 fact로 연결합니다. runtime에는 source 등록·전체 envelope·canonical hash·cursor가 필요합니다. 합성 설명을 실조회 receipt로 승격하지 않습니다.

## 15. typed 출처 확인과 반례

inventory의 documented_not_called/research_observed/partial/customer_held는 활성 상태가 아닙니다. 응답·권리·필드의 확인 범위를 남기며 receipt를 임의 생성하지 않습니다.

| 반례 | 기대 결과 |
| --- | --- |
| ECI/METR CI·horizon/latency | 수준·단위·의미 분리, 고객 SLO 변환 금지입니다. |
| disagg=false prefill/decode 각 8 | 고유 칩 8입니다. 전력 미측정이면 성능 유지·전력 unknown입니다. |
| input/cache·output/reasoning | 원천 포함 관계 보존·이중 합산 금지입니다. |
| quality 80%·SLO 90%·joint 미제공 | 72% 생성 금지·공동 원가 미산정입니다. |
| 전체 원가/joint 집계 확인·raw trace 없음 | 원가 비교 허용·원인 분해 제한입니다. |
| gateway/같은 invoice·partial page·가격 -1 | 중복 대사·coverage/단가 제한입니다. |
| 정정·권리 회수·옛 승인 | 새 개정·현재 접근과 허용 이력을 함께 유지합니다. |
| customer의 synthetic fixture | 합성 의존 유지·고객 완료 선언 금지입니다. |

제품 실행·계정·원문 반입·유료 평가·고객 합격·체결/지급·확보량·운영 반영은 이 설계의 완료 증거가 아닙니다.
