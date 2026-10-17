# 관측·비용·업무 성과 데이터와 최소 고객 연동

조사 기준일은 2026-10-12입니다. 공식 규격·제품 문서에서 **가져올 수 있는 데이터의 종류와 읽기 경로**를 확인했습니다. 고객 계정, 고객 API, 운영 DB를 호출하지 않았습니다. 아래의 필드 묶음·수집 주기·화면은 개발 설계 제안이며, 실제 연결 완료나 고객 실측을 뜻하지 않습니다.

## 1 결론과 적용 범위

첫 연결은 **ACP Cost Intelligence(CI), 기존 AI 게이트웨이, 기존 FinOps 집계 중 하나의 읽기 feed와 조직·업무 매핑**으로 시작할 수 있습니다. CI에 이미 있는 사용·비용·배정 자료를 Optimizer에서 다시 수집하거나 반복 입력받지 않습니다. 독립 도입이면 이미 운용 중인 게이트웨이 또는 FinOps export를 먼저 검토합니다. 공개 가격·벤치마크만으로도 수요 가정에 따른 비용·용량 비교를 개발할 수 있습니다.

다만 사용량만으로 “성공한 업무 한 건의 비용”, “사람의 검수까지 포함한 비용”, “실현한 절감”을 측정할 수는 없습니다. 해당 판단을 할 때만 업무의 채택·품질·SLO 결과와 검수·재작업 시간을 같은 업무 키로 연결합니다. 전체 HR·ERP·CRM·신규 DW는 기본 요구가 아닙니다. 필요한 결과 이벤트나 계약·예산의 좁은 집계 feed를 기존 시스템에서 자동으로 전달하는 방향입니다.

개발 단계에서는 이 계약을 합성 기업 fixture로 구현·검증합니다. 출처·화면·출력에 `합성 시연`을 유지합니다. 고객별 자격 증명·유료 기능·권리 확인은 향후 실제 연결을 선택할 때의 조건이며, 현재 제품 개발을 멈추는 사유가 아닙니다.

| 자료 수준 | 지금 가능한 판단 | 확인하지 못한 사실 |
| --- | --- | --- |
| 공개 가격·성능 + 명시한 수요/품질 가정 | 모델·API·GPU 대안의 예상 원가, 민감도, 필요 용량 | 실제 호출 수, 고객 할인, 실제 성공률, 실제 검수 시간입니다. |
| CI/게이트웨이/FinOps 집계 한 개 | 관측한 사용·비용·피크·오류와 기준안, 청구 대사 | 업무 채택 여부와 현금 실현 성과는 연결되지 않을 수 있습니다. |
| 해당 업무 결과 이벤트 추가 | 품질·SLO를 함께 만족한 업무당 비용, 재작업·사람 검수 포함 비용 | 지급·매출·예산·계약은 별도 증거가 필요합니다. |
| 결정에 필요한 계약·예산·실행 증거 추가 | 실행 가능한 후보, 승인 범위, 적용 후 같은 집단의 관측 | 승인 기록만으로 라우팅·계약·운영 한도가 실제 변경됐다고 판정하지 않습니다. |

## 2 공식 출처에서 확인한 수집 가능 데이터

표의 `실측`은 고객 시스템에서 값이 기록될 수 있다는 뜻입니다. 이번 조사에서 그 값을 확보했다는 뜻은 아닙니다. `신선도`는 문서의 버킷·전달 방식 또는 별도로 표시한 제안이며 실시간 SLA가 아닙니다. 모든 출처가 같은 필드를 제공하지는 않습니다.

| ID·출처 | 얻을 수 있는 구체적 데이터·형식 | 시간·집계 단위 | Optimizer의 판단·제한 |
| --- | --- | --- | --- |
| O01 [OpenTelemetry GenAI client inference](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/client-inference.md) | 모델·공급자·완료 사유, input/output, cache read/write, reasoning, 호출 시간·첫 chunk 시간의 span·metric·event입니다. OTLP로 기존 관측 시스템에 보낼 수 있습니다. | 호출/span 및 metric 집계입니다. 수집 주기는 SDK·Collector·backend 설정에 달려 있습니다. | 라우팅·캐시·재시도에 따른 원가와 지연 분석의 공통 의미입니다. 현재 `Development` 규격이므로 버전 고정과 변환이 필요합니다. |
| O02 [OpenInference semantic conventions](https://github.com/Arize-ai/openinference/blob/main/spec/semantic_conventions.md) | `llm.token_count.*`, cache read/write, reasoning, `llm.cost.*`, 모델·trace 관계입니다. OpenTelemetry 속성 기반입니다. | LLM span·trace입니다. | 기존 Phoenix/Arize/OpenInference 계측을 재사용합니다. OTel GenAI와 속성 이름을 그대로 혼용하지 않습니다. |
| O03 [Langfuse Metrics API](https://langfuse.com/docs/metrics/features/metrics-api) | REST JSON으로 비용·토큰·volume·latency·score를 필터·차원별 집계합니다. | 지정 기간과 시간 granularity입니다. v2의 구 SDK/exporter 자료는 최대 15분 지연 조건이 문서에 있습니다. | 모델/업무별 기준안과 품질·비용 추이를 함께 봅니다. 고객 instance/SDK 호환성을 확인합니다. |
| O04 [Langfuse blob export](https://langfuse.com/docs/api-and-data-platform/features/export-to-blob-storage) | usage/cost details, total cost, latency, TTFT, score와 원천 ID입니다. CSV·JSON·JSONL·Parquet 경로와 export field group이 있습니다. | 예약 export이며 export 설정에 따릅니다. | 이미 있는 정기 export의 좁은 필드를 재사용합니다. 이 문서의 `total_cost=0`은 비용 미기록일 수 있어 확인된 무료와 같게 처리하지 않습니다. |
| O05 [LangSmith trace query](https://docs.langchain.com/langsmith/export-traces) | SDK `list_runs` 또는 `/runs/query`로 root/child run, 오류·latency·feedback 조건을 조회합니다. | run·trace·thread입니다. | 하나의 업무에 여러 LLM/tool 호출이 들어가는 구조를 연결합니다. 오류 없는 run과 채택된 업무를 구분합니다. |
| O06 [LangSmith bulk export](https://docs.langchain.com/langsmith/data-export) | S3 호환 bucket으로 Parquet를 전달하고 token/cost·run hierarchy·feedback을 export합니다. field filtering으로 inputs/outputs를 제외할 수 있습니다. | project·기간별 분할/예약 export입니다. | 전체 페이지 순회 대신 기존 export를 재사용합니다. 신규 고객의 Enterprise 요건과 기존 고객의 Plus 유예 조건이 있으므로 이 경로를 모든 고객의 기본 요건으로 두지 않습니다. |
| O07 [Helicone export](https://www.helicone.ai/blog/export-logs) | 공식 export 안내는 날짜·property별 로그, 원문 포함 여부와 metadata만의 export를 구분합니다. | request 로그·기간 필터입니다. | 기존 게이트웨이 로그의 사용·비용 분석 경로입니다. 원문 없이 metadata를 선택할 수 있습니다. export 도구/API의 현행 schema는 연결 시 다시 확인합니다. |
| O08 [LiteLLM Spend Tracking](https://docs.litellm.ai/docs/proxy/cost_tracking) | `/spend/logs/v2`에서 모델·team·user·status·spend별 필터와 페이지 조회를 제공합니다. | 개별 request spend log입니다. | 독립 도입의 우선 후보입니다. 구 `/spend/logs`는 최근 10,000행 잘림이 있고 v2의 count가 capped여도 다음 페이지 자료가 남을 수 있습니다. |
| O09 [LiteLLM Router](https://docs.litellm.ai/docs/routing) | routing/retry/fallback 구성이 있는 기존 게이트웨이입니다. | deployment·요청 시도입니다. | 정책 후보와 실제 응답 모델을 구분하는 근거입니다. 설정 문서만으로 고객에게 fallback이 발생한 횟수를 알 수는 없습니다. |
| O10 [OpenAI Organization Usage](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/completions) | REST JSON의 input/output·cached input 등 사용량, project/API key/model 필터·그룹과 page cursor입니다. | `1m`·`1h`·`1d` 사용 버킷입니다. | 게이트웨이 집계의 누락·모델별 차이를 대사합니다. 공개 가격표가 아니라 인증된 조직 자료입니다. |
| O11 [OpenAI Organization Costs](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs) | 금액·통화·line item 및 허용 그룹 차원의 비용 결과입니다. | 비용 버킷·청구 항목입니다. | 토큰×공개 단가 추정과 공급자 비용을 별도로 보관합니다. 같은 비용에 두 금액을 더하지 않습니다. |
| O12 [Anthropic Usage and Cost API](https://platform.claude.com/docs/en/manage-claude/usage-cost-api) | uncached/cache input·cache creation·output, workspace/model/service tier/tool usage와 USD 비용입니다. REST JSON입니다. | usage `1m`·`1h`·`1d`, cost는 `1d`입니다. | 캐시 쓰기·읽기와 서버 tool 비용을 분리합니다. 관리자 credential과 조직 범위가 필요하며 개인 계정의 가용성은 다릅니다. |
| O13 [Azure OpenAI metrics reference](https://learn.microsoft.com/en-us/azure/foundry/openai/monitor-openai-reference) | 요청·status·deployment/model, prompt/generated tokens, PTU 사용률, cache match·TTFT/TTLT/TBT 계열 Azure Monitor metric입니다. | 지표별 granularity·dimension이 다릅니다. | PTU와 종량제, 지연·용량을 비교합니다. legacy HTTP `Latency`를 Azure OpenAI 지연으로 사용하지 않습니다. |
| O14 [Azure Cost Management exports](https://learn.microsoft.com/azure/cost-management-billing/costs/tutorial-export-acm-data) | actual/amortized/FOCUS 비용, price sheet·reservation 관련 export입니다. Blob CSV·Parquet와 분할 파일을 지원합니다. | 일/월 예약 export입니다. 준비에 최대 24시간 걸릴 수 있습니다. | PTU/VM/예약의 청구·기간 원가를 연결합니다. export overwrite와 지연 정정을 개정으로 취급합니다. |
| O15 [AWS Bedrock runtime CloudWatch](https://docs.aws.amazon.com/bedrock/latest/userguide/monitoring-runtime-metrics.html) | invocation·input/output·cache read/write 토큰, latency·오류·throttle 지표입니다. CloudWatch metric API로 읽습니다. | account·model·region 및 metric dimension입니다. | 캐시/성능/오류를 대사합니다. 새 mantle endpoint는 별도 namespace와 metric 범위이므로 같은 지표명을 가정하지 않습니다. |
| O16 [AWS Data Exports delivery](https://docs.aws.amazon.com/cur/latest/userguide/dataexports-export-delivery.html) | CUR 2.0 등의 S3 gzip CSV·Parquet, 분할 파일과 Manifest입니다. | CUR 2.0은 적어도 일별 갱신이며 종료한 청구월도 수정될 수 있습니다. | Bedrock·GPU VM·저장·네트워크 비용의 실제 기준안을 만듭니다. 현재 청구월을 확정 청구로 표시하지 않습니다. |
| O17 [GCP Cloud Billing export](https://docs.cloud.google.com/billing/docs/how-to/export-data-bigquery) | BigQuery의 standard/detailed/FOCUS 비용·usage와 pricing 자료입니다. | 하루 동안 자동 전달하며 원천의 전달 지연을 확인합니다. | Vertex/GPU/GKE 비용, credit와 할인 대사입니다. GKE 비용 배분은 별도 cost allocation 설정에 달려 있습니다. |
| O18 [Google Cloud Monitoring metric catalog](https://docs.cloud.google.com/monitoring/api/metrics_gcp_a_b) | Vertex AI의 request/latency/token throughput 등 해당 metric catalog의 자료입니다. API·시계열입니다. | model·project 및 metric별 sampling/delay입니다. | 실제 사용한 endpoint/model의 등록 metric만 매핑합니다. 임의의 모든 Gemini 토큰 category를 확보했다고 표시하지 않습니다. |
| O19 [OpenCost Allocation API](https://opencost.io/docs/integrations/api/) | `/allocation` JSON으로 workload 비용·resource allocation, idle 포함·배분 여부를 조회합니다. | window·aggregate·step·resolution입니다. | GPU·CPU·RAM·공유·유휴 비용을 업무에 배분합니다. 기본 on-demand list pricing 결과를 실제 invoice 원가로 단정하지 않습니다. |
| O20 [Kubecost Allocation API](https://www.ibm.com/docs/en/kubecost/self-hosted/2.x?topic=apis-allocation-api)·[GPU allocation](https://www.ibm.com/docs/en/kubecost/self-hosted/3.x?topic=overview-gpu-allocation) | workload allocation·GPU cost/adjustment, pod의 GPU request/limit을 이용한 배분입니다. REST JSON입니다. | 기간·cluster·namespace·pod·label입니다. | 기존 Kubecost가 있으면 OpenCost를 추가 설치하는 대신 결과를 재사용합니다. 예약 배분과 GPU 실제 utilization을 구분합니다. |
| O21 [Prometheus HTTP API](https://prometheus.io/docs/prometheus/latest/querying/api/) | `/api/v1/query_range`의 PromQL 시계열 JSON, start/end/step입니다. | 기존 scrape 간격·retention·query step입니다. | GPU·서빙·큐·오류 지표를 집계합니다. metric sample 누락과 실제 0을 구분합니다. |
| O22 [NVIDIA DCGM Exporter](https://github.com/NVIDIA/dcgm-exporter) | GPU telemetry를 Prometheus text format으로 제공합니다. GPU utilization·memory·power 등은 collector/장비에서 지원한 값을 사용합니다. | GPU·MIG·node·pod 연관 시계열입니다. | GPU 증설/회수·공유·전력 추정을 뒷받침합니다. utilization만으로 성공 업무 수나 직접 청구액을 알 수는 없습니다. |
| O23 [Kepler metrics](https://sustainable-computing.io/archive/design/metrics/) | container energy의 joule counter와 GPU energy 등 Prometheus metric입니다. 해당 문서는 archive 자료입니다. | container·node의 누적 counter입니다. | 에너지 원가의 추가 근거입니다. RAPL 등 센서가 없으면 model estimate일 수 있으며, 현행 배포 버전 schema를 별도 확인합니다. |
| O24 [Kubernetes resource requests/limits](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/) | pod/container의 CPU·memory·extended resource 요청과 제한입니다. Kubernetes API object입니다. | workload 설정·개정입니다. | 배정·예약 용량을 확인합니다. 요청한 GPU 수를 실제 GPU 사용시간·처리량과 같게 계산하지 않습니다. |
| O25 [FOCUS 1.3 columns](https://focus.finops.org/docs/specification/v1-3/columns/) | Billed/Effective/Contracted/List 비용, 소비·가격 quantity/unit, contract commitment, allocation method 등 공통 청구 schema입니다. | charge/billing period·resource·SKU입니다. | 서로 다른 공급자 비용의 의미를 맞춥니다. 표준 문서 자체에는 고객 데이터가 없습니다. |
| O26 [FinOps Unit Economics](https://www.finops.org/framework/capabilities/unit-economics/)·[FOCUS technology categories](https://focus.finops.org/technology-categories/) | 비용·usage와 사업 demand/value를 결합하는 공식 분석 방향입니다. AI 토큰, SaaS 좌석, cloud/DC 단위를 구분합니다. | 분석 정의·표준화 방향입니다. | 성공 업무·판매 단위·활성 좌석당 원가를 정의합니다. 공개 표준이 고객의 성공 판정·매출을 대신 제공하지 않습니다. |

### 2.1 접근·권리·비용·보존의 의미

| 출처 묶음 | 누가 자료를 보유하는가 | 접근·비용·권리의 범위 |
| --- | --- | --- |
| OTel/OpenInference/FOCUS | 공식 규격의 작성 주체와 실제 telemetry 보유 고객은 다릅니다. | 공개 규격을 읽는 것과 고객 로그를 재배포할 권리는 다릅니다. 규격은 수집·보존 서비스가 아니므로 고객 backend의 retention을 별도 전달합니다. |
| Langfuse/LangSmith/Helicone/LiteLLM | 고객의 관측 project·gateway instance입니다. | project/key 권한이 필요합니다. cloud 플랜·export 지원·retention·self-host 운영비는 고객 환경별 확인 항목입니다. 이번 조사에서는 유료 플랜을 구매하지 않습니다. |
| 공급자 usage/cost·클라우드 billing/monitoring | 인증된 조직·billing account·subscription/project입니다. | 공개 documentation 조회는 실제 고객 자료 조회가 아닙니다. 관리자 권한 또는 읽기 범위, metric 조회·export 저장·BigQuery query 비용이 있을 수 있습니다. 이미 있는 CI/export를 쓰면 독립 자격 증명과 중복 저장을 줄일 수 있습니다. |
| OpenCost/Kubecost/Prometheus/DCGM/Kepler/Kubernetes | 고객 cluster/관측 운영자입니다. | 도구가 공개되어도 고객 cluster 값은 공개 자료가 아닙니다. 기존 deployment·라이선스·보존·지원 schema를 재사용합니다. 유료 Kubecost 기능을 모든 도입의 기본 요건으로 두지 않습니다. |

OTel 기존 GenAI 문서에는 [새 저장소로 이동했다는 안내](https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-spans/)가 있습니다. 현재 client inference 규격에는 캐시·reasoning을 total token의 부분집합으로 설명합니다. 따라서 구 `gen_ai.client.token.usage`와 새 `gen_ai.client.inference.usage.*`를 이름만 바꿔 더하지 않습니다. source schema/SDK 버전, adapter mapping 개정을 기록하는 설계를 제안합니다. 입력·출력 message 속성은 민감한 내용을 포함할 수 있다는 공식 경고가 있지만, 본 제품의 집계 계약에는 원문을 요구하지 않습니다. ([현행 초안](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/client-inference.md))

## 3 제안하는 최소 필드 묶음

아래는 고객 connector를 많이 만드는 목록이 아니라 **한 feed가 제공할 의미 계약**입니다. 기존 원천이 이미 계산한 집계면 필요한 필드만 전달합니다. 원천에 없는 값은 `null`과 누락 이유를 유지합니다. 상세 토큰·인과 분석 필드는 현재 도메인 포트에 모두 구현되어 있지 않습니다.

| 묶음·필수 시점 | 최소 필드 제안 | 판단에 필요한 이유·공개 자료의 한계 |
| --- | --- | --- |
| A 모든 관측 | 인증한 organization/scope, service/workflow key, mapping revision, period/timezone, environment, observed/estimated/synthetic, source key/revision, observedAt/dataThrough, unit/currency | 고객 범위·시간·업무를 동일하게 맞춥니다. 공개 공급자명이 조직 권한이나 업무 매핑을 알려주지는 않습니다. |
| B 사용 기준안 | provider/model **요청·실제 응답** 식별자, request 수, input/output total, 확인 가능한 cache read/write/reasoning subtype, billing meter/service tier, source coverage | 토큰 유형·공급 방식·수요를 비교합니다. 공개 단가는 실제 토큰 비율·tier 이용을 결정하지 않습니다. |
| C 비용 기준안 | economic event key, cost amount Decimal 문자열, currency, estimated flag, list/contracted/billed/effective 구분, cash/period basis, charge/credit/refund, price snapshot/version, usage coverage link | 청구·추정·기간 원가를 대사합니다. 공개 가격×토큰 결과를 실제 청구·지급으로 바꿀 수 없습니다. |
| D routing/cache 개선을 판단할 때 | workflow/task run key, trace/parent key 또는 집계 cohort key, attempt key, retry-of/attempt index, fallback cause·model, cache layer/hit, request status/error/cancel, usage-known, billable-known, latency histogram·count·sum, queue time | 실패·재시도·fallback 때문에 단가가 낮아도 업무 비용이 오르는지 확인합니다. 원천에 없는 attempt 관계를 공개 자료로 복원할 수 없습니다. |
| E 성공 업무당 원가·성과를 주장할 때 | result definition/version, population/cohort, eligible/completed/accepted/missing counts, quality pass·SLO pass·**joint pass**, sampling method/coverage, threshold/version, outcome revision | 성공한 API 응답과 실제 채택한 업무 결과를 구분합니다. 공개 benchmark 점수는 고객 품질·SLO·채택률이 아닙니다. |
| F 사람 공수가 결론을 바꿀 때 | 같은 업무/cohort의 역할별 review/rework/escalation minutes, recorded/assumed, 표본/누락, 적용한 역할 원가와 그 근거 | 사람 검수 포함 TCA를 계산합니다. 개인 이름·급여·HR 전체를 요구하지 않습니다. 공개 임금은 역할 원가의 참조일 뿐 실제 지급 절감 증거가 아닙니다. |
| G 자체 GPU/예약을 비교할 때 | cluster/resource/model deployment, GPU type/MIG/share, reserved/allocated/used GPU-hours, queue·concurrency, peak/percentile, utilization/memory/power, idle/shared allocation method, meter source/estimate | 필요한 capacity와 유휴 비용을 계산합니다. 공개 GPU 성능은 고객 workload의 batch/quantization/context 성능이나 실제 여유 capacity가 아닙니다. |
| H 계약·예산이 결론을 바꿀 때 | contract/budget key, 적용 기간·currency, contracted rate·minimum commitment·unused coverage, 갱신/해지일·잔여 지급, limit/allocated·승인 정책, electricity inclusion | 할인을 받아도 잔여 의무·예산 때문에 실행 불가능한 후보를 구분합니다. 공개 약관은 체결 계약·승인 예산을 확정하지 않습니다. |
| I 적용 후 검증 | fixed evaluation/decision reference, actual configuration version, appliedAt/coverage, rollback, 비교 집단·기준 기간·관측 기간, paid/revenue evidence key를 해당 주장에 한해 연결 | 선택→승인→실제 적용→관측을 연결합니다. 상품 margin은 실제 매출·환불이 있을 때 확인하고, 시간 확보를 현금 절감으로 치환하지 않습니다. |

latency의 평균이나 기간별 p95를 다시 평균해 전체 p95로 표시하지 않습니다. 원천 histogram 또는 동일 집단의 percentile 집계를 사용하고 sampling coverage를 남깁니다. 인증된 업무 집계로 충분하면 개인 user ID·session 원문은 전달하지 않습니다. 인과 분석에 필요한 task 키는 고객이 제공하는 불투명 식별자 또는 원천 집계 키를 사용합니다. 원문 해시를 사용자 식별자처럼 강제하지 않습니다.

## 4 토큰 공급부터 채택한 업무까지의 원가

아래 계산은 제품 설계 제안입니다. 분모·관측 범위가 없으면 값은 계산 불가로 표시하며 0으로 채우지 않습니다.

| 표시할 지표 | 계산·해석 |
| --- | --- |
| 확인한 토큰 유형별 단가 | 동일 source/version의 단가와 해당 유형 수량입니다. input total에 cache read/write가 포함된 원천은 부분집합을 다시 total에 더하지 않습니다. output total에 포함된 reasoning도 별도 가산하지 않습니다. 별도 meter 과금이 있으면 그 원천의 과금 규칙을 따릅니다. |
| 품질·SLO 충족 업무당 AI 비용 | 같은 업무 집단에 귀속한 모든 실제 billable attempt·tool 비용 ÷ 품질과 SLO를 **함께** 만족하고 채택한 업무 수입니다. quality pass×SLO pass를 joint pass로 가정하지 않습니다. |
| 검수 포함 업무당 TCA | AI 비용 + 확인한 resource/shared allocation + review/rework 역할 공수 원가를 같은 분모로 나눕니다. 현금 지출과 공수의 평가 원가는 별도 원장으로 유지합니다. |
| 추가 연결 비용 | 실제 setup·고객 준비·월 유지 공수를 계획 기간에 반영한 후보별 추가 부담입니다. 출처 목록의 개수가 곧 connector 개수나 비용은 아닙니다. 실제 공수가 없으면 가정 범위를 표시합니다. |
| 실행 후 검증 | 적용일·coverage와 같은 업무 집단의 비용·quality·SLO·공수 변화를 비교합니다. demand·작업 난도·모델 버전·공개 가격 변화가 다르면 인과 절감이 아니라 관측 차이로 표시합니다. |

### 4.1 중복과 원인 귀속을 막는 규칙

1. **한 청구 사건의 원가는 한 번만 합산합니다.** gateway 추정 spend와 공급자 billed cost가 같은 사용을 설명하면 비용을 더하지 않고 추정↔대사 관계로 연결합니다. 실제 청구 사건 키가 없을 때는 대응한 범위와 미대사 잔액을 남깁니다.
2. **업무 한 건과 호출 여러 번을 구분합니다.** root workflow 집계의 비용에 child span 비용이 이미 포함되면 양쪽을 합산하지 않습니다. 분모는 task 결과로, 비용은 그 task의 모든 billable attempt로 계산합니다.
3. **retry/fallback은 실제 발생한 비용입니다.** 이전 실패 시도의 billable 여부를 확인하지 못했다면 비용 0을 만들지 않습니다. cancel/timeout은 usage 누락과 비용 미확정 상태를 유지한 뒤 공급자 대사로 보완합니다.
4. **cache layer를 구분합니다.** gateway response cache hit는 upstream 호출을 생략할 수 있지만 provider prompt cache hit는 호출과 별도 요금이 남을 수 있습니다. cache write/read와 자체 cache 저장·운영 비용을 분리합니다.
5. **원인 태그와 비용 계정을 분리합니다.** 동일 비용이 `retry`·`fallback`·`cache-miss` 태그를 동시에 가질 수 있습니다. 원인별 금액을 서로 더해 총액으로 만들지 않습니다. 가산 waterfall을 만들면 mutually exclusive 구분 또는 명시한 배분 방법을 사용합니다.
6. **할인·commitment·idle을 이중 반영하지 않습니다.** effective cost에 이미 포함한 할인·상각을 다시 빼거나 청구 원가에 OpenCost 추정 resource cost를 다시 더하지 않습니다. FOCUS의 EffectiveCost는 선납과 할인 적용 후 기간 원가의 의미이며 BilledCost와 목적이 다릅니다. ([FOCUS 정의](https://focus.finops.org/docs/specification/v1-3/columns/effective-cost/))

개발 fixture 예시는 task 1개에 최초 실패 0.04 USD, fallback 성공 0.06 USD가 발생하고 해당 결과가 채택된 경우입니다. 비용은 0.10 USD, 채택 업무 수는 1입니다. 같은 기간 gateway 0.10 USD와 공급자 대사 0.10 USD는 합계 0.20 USD가 아닙니다. 이 숫자는 합성 예시입니다.

## 5 현재 포트와의 연결 범위

실제 코드의 [DecisionFactFeed](../../../src/application/enterprise/ports/decision-fact-feed.ts)는 `describe(scope)`와 `readBatch({scope, sourceId, cursor, through, limit})`를 제공합니다. [batch DTO](../../../src/application/enterprise/dtos/decision-fact-feed.ts)는 format/version 1·scope·cursor/nextCursor·watermark·dataThrough·records·hasMore를 전달합니다. connection에는 `synthetic/customer`, `available/unavailable/held`와 setup/customer preparation/monthly maintenance hours의 nullable 필드가 있습니다. 이는 연결 공수를 후보의 조건으로 표현할 수 있는 기존 계약입니다.

[DecisionFact](../../../src/domain/enterprise/decision-fact.ts)는 usage·billing·outcome·labor·resource·contract·budget·execution·revenue를 구분합니다. usage에는 input/output/cached, billing에는 economicEventKey·usageRecordKey·estimated·recognitionBasis와 coverage 연결이 있습니다. outcome에는 population·eligible·missing·quality/SLO/jointPassed와 jointBasis·sampleMethod가 있습니다. 필요한 결과의 상당 부분을 현재 포트에 맞출 수 있습니다.

다만 cache read/write·reasoning·attempt/retry/fallback·latency histogram은 현재 usage payload의 명시 필드가 아닙니다. 이를 기존 필드에 조용히 합치지 않습니다. 개발 시 먼저 원천 adapter에서 집계·검증하여 현재 facts로 제공 가능한 범위를 정하고, 인과 상세를 제품에 실제 제공하는 단계에서 schema version과 확장 범위를 정하는 제안입니다. 이번 문서는 포트나 제품 코드를 변경하지 않습니다.

제품의 [공동 도입 설계](../../design/acp-token-supply-chain-optimizer/01-product-and-experience.md)에 따라 CI의 표시용 `/integrations/{id}/data`를 완전한 feed로 취급하지 않습니다. 최대 표시 행, 정정·취소 이력, 페이지 완료, 원천 종료 시점을 확인하는 별도 읽기 계약이 필요합니다. 신규 DW는 필수 전제가 아닙니다.

## 6 파이프라인과 화면에 적용할 제안

```mermaid
flowchart LR
  P["공개 단가·벤치마크<br/>고정 출처·가정"] --> D
  CI["CI 또는 기존 gateway/FinOps<br/>집계 읽기 feed 1개"] --> A["조직·업무 매핑<br/>개정·단위·완전성·중복 확인"]
  Q["필요한 업무 결과<br/>채택·품질·SLO·검수 집계"] --> A
  C["결정을 바꾸는 계약·예산<br/>최소 범위 자동 feed"] --> A
  A --> F["기존 DecisionFactFeed<br/>usage·billing·outcome 등"]
  F --> D["대안 비용·성공 업무당 TCA<br/>용량·품질·예산 제약"]
  D --> R["고정 검토·선택·승인"]
  R --> E["실제 적용 증거<br/>구성·시점·범위"]
  E --> V["같은 집단의 후속 관측<br/>계획·실제·누락 표시"]
  F --> V
  V --> D
```

| 화면·의사결정 | 보여줄 시각화 제안 | 필요한 관측 |
| --- | --- | --- |
| 수요·업무 확인 | 업무 수요→AI 시도→완료→품질/SLO 공동 충족→채택의 funnel입니다. 누락·검수 대기를 별도 표시합니다. | task/결과 집단과 정의입니다. 토큰량을 성공 업무량으로 대체하지 않습니다. |
| API/cache/router 대안 | x축 채택 업무당 TCA, y축 joint pass 또는 SLO, 점 크기는 수요이며 관측/추정을 구분합니다. | 동일 집단 cost·outcome·공수입니다. 공개 benchmark만 있으면 시나리오로 표시합니다. |
| 비용 증가 조사 | 단가·토큰 유형·attempt 수·tool·공수의 waterfall 또는 표입니다. 겹치는 원인 태그는 별도 교차표로 제공합니다. | token subtype·attempt 인과와 대사 원장입니다. |
| 자체 GPU·commitment 판단 | 시간별 수요/queue/실제 사용/배정 용량과 유휴 비용, commitment 사용·미사용을 나란히 보여줍니다. | GPU allocation·serving metric·billing입니다. |
| 고정 검토·성과 확인 | 선택한 구성·적용일과 동일 집단의 전후 비용·품질·공수를 보여주고 원천 종료·마지막 수집·처리 시각을 분리합니다. | execution과 같은 범위의 후속 facts입니다. |

첫 개발 fixture는 **CI 집계만 있는 경우, 기존 gateway+outcome 집계가 있는 경우, 공개 자료만 있는 경우**의 세 경로로 충분합니다. 누락 quality·cache billability·credit 정정·취소·페이지 미완료·교차원천 중복·시연 의존이 결과 제한까지 이어지는지 확인합니다. 관측 원문을 새 저장소에 복사하거나 고객 connector를 모두 활성화할 필요는 없습니다.

## 7 이번 조사에서 확인하지 않은 사항

고객 계정별 필드 가용성, 실제 보존 기간, 플랜별 export 권한, 조회 요금과 실제 연결 공수는 확인하지 않았습니다. 문서에서 접근되지 않은 일부 Helicone REST 경로와 GCP 개별 monitoring 경로 대신 접근 가능한 공식 export 안내·metric catalog를 사용했습니다. Kepler는 archive 문서이므로 현행 설치의 이름·센서·추정 모델을 별도 확인해야 합니다. 공개 문서가 제공 가능성을 설명한 것과 고객 자료의 존재·완전성·실측값은 구분합니다.

제품 코드·서버·빌드·운영 설정은 변경하지 않았습니다. 실제 고객 연결은 보류 상태를 유지합니다.
