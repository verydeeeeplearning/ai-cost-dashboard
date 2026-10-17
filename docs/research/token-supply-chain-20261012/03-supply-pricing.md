# 공급·가격 데이터 조사

확인일은 **2026-10-12**입니다. ACP Token Supply Chain Optimizer의 모델/API·GPU 클라우드 공급 선택에 필요한 공식 자료를 조사했습니다. 공개 문서와 공개 GET 자료만 확인했으며, 고객 계정·조직 청구 API·유료 추론·예약·구매는 호출하지 않았습니다. 아래의 갱신 주기는 공급자가 약속한 주기와 ACP가 제안하는 수집 주기를 구분합니다. 별도 표시가 없으면 정확한 원본 갱신 주기는 미공개입니다.

## 1. 먼저 연결할 자료

**공급 후보와 정가 대부분은 고객의 수작업 입력 없이 만들 수 있습니다.** models.dev와 OpenRouter로 모델·공급업체·기능·요금 후보를 연결하고, AWS 공개 가격 파일·Azure Retail Prices·Google Cloud Catalog로 클라우드 SKU 가격을 보완하는 구성이 적합합니다. 실제 확보 용량과 고객 할인·청구·업무 품질은 별도의 최소 자료가 필요합니다.

| 우선순위 | 자동 수집 묶음 | 바로 가능한 판단 | 남는 조건 |
|---|---|---|---|
| 1 | models.dev + OpenRouter 모델·엔드포인트 | 모델 기능·컨텍스트·공급업체·처리 등급별 후보 구성 | 자체 업무 품질·상업 이용 조건·고객 한도 |
| 1 | 공급업체 공식 API 가격표 | 캐시·배치·긴 문맥·우선 처리의 실제 과금 비교 | 캐시 적중률·재시도·출력/추론 길이 |
| 1 | AWS Bulk JSON/CSV + Azure Retail Prices | 리전·SKU·온디맨드/약정별 TCO 후보 | 확보 용량·고객 계약 가격 |
| 2 | GCP Catalog/Pricing API | 공개 가격, 승인 후 청구 계정 계약 가격 | API 활성화·키·권한; 이번에는 문서만 확인 |
| 2 | Runpod/Lambda/Verda/Vast API | 현재 제공 구성·일부 가용 상태·동적 가격 | 상태 표시는 예약 확약이 아니며 계정별 차이가 있음 |
| 2 | 국내 4사 공식 가격 HTML·PDF | 한국 리전·KRW·부가세·정지 과금·국내 대안 | 공개 값 누락·별도 견적·실시간 용량 |
| 3 | 고객 사용량/비용 API와 계약 자료 | 할인·잔여 약정·청구 대사·대체 후 손익 | 고객이 실제 연동 재개를 승인한 뒤 최소 읽기 연동 |

무료·키 필요·유료·라이선스 자료를 모두 개발 후보로 포함합니다. 수집 비용은 API 호출료만이 아니라 키 관리, HTML 변화 대응, 권리 확인, 보존 저장, SKU 대사 비용까지 계산합니다. 공개 조회가 가능한 사실만으로 원본 데이터의 무제한 재배포 권리가 생기지는 않습니다.

## 2. 모델·API 공급 그래프

| 출처 | 접근 방법과 주요 필드 | 갱신·비용·권리 | ACP에서의 용도와 한계 |
|---|---|---|---|
| [models.dev 사이트](https://models.dev/) | GET `api.json?type=all`(공급업체 자료), `models.json?type=all`(모델 자료), `catalog.json?type=all`(통합). 특수 모델은 기본 목록에서 제외되므로 `type=all`을 보존합니다. | 공개 JSON, 고객 키 불필요. 주기 보장 없음; 일 1회와 변경 해시 보존 제안. | 입력/출력/캐시 가격·컨텍스트·모달리티·도구·구조화 출력·추론 후보 목록 |
| [models.dev 원본 저장소](https://github.com/anomalyco/models.dev) | 모델과 공급업체를 분리한 원본. `last_updated`, `tool_call`, `structured_output`, `limit`, `open_weights`, `license`, `weights`, `links` 등을 제공합니다. | MIT 라이선스를 확인했습니다. 저작권·허가 문구를 유지합니다. 커뮤니티 자료의 정확성은 공급자 원본과 대사합니다. | 모델 식별·기능 기본값에 적합하며 SLA·실재고·고객 청구 자료를 대신하지 않습니다. |
| [OpenRouter Models 참조](https://openrouter.ai/docs/api/api-reference/models/list-all-models-and-their-properties) | GET `/api/v1/models`. `id`, `canonical_slug`, `architecture`, `context_length`, `top_provider`, `supported_parameters`, `pricing`, `expiration_date` | 문서 예제는 Bearer 키를 요구합니다. 아래 공개 실조회와 차이가 있어 엔드포인트별 인증을 고정 추정하지 않습니다. | 공급업체와 모델 원저작자를 분리하고 변형·처리 등급을 보존합니다. |
| [OpenRouter 공개 Models 실조회](https://openrouter.ai/api/v1/models) | 2026-10-12 무키 공개 GET을 확인했습니다. 가격에 `input_cache_read`, `input_cache_write`, `input_cache_write_1h`, `overrides.min_prompt_tokens`가 존재합니다. | 추론 호출은 유료일 수 있으나 목록 GET에서 결제는 하지 않았습니다. 전체 복제·재배포 허가 범위는 별도 확인이 필요합니다. | USD/토큰 값을 USD/100만 토큰으로 환산합니다. `-1` 같은 가변 가격 표시는 음수 할인으로 처리하지 않습니다. 벤치마크 내장 값은 원 제공자의 권리를 따로 확인합니다. |
| [OpenRouter Endpoints 참조](https://openrouter.ai/docs/api/api-reference/endpoints/list-all-endpoints-for-a-model) 및 [공개 실조회](https://openrouter.ai/api/v1/models/openai/gpt-6.1-sol/endpoints) | GET `/api/v1/models/{author}/{slug}/endpoints`. `provider_name`, `tag`, `quantization`, 가격 구간, `max_prompt_tokens`, 도구 지원, `status`, `uptime_last_5m/30m/1d`, `latency_last_30m`, `throughput_last_30m`을 확인했습니다. | 무키 GET 성공. 일 1회 가격과 5~15분 상태 수집을 제안합니다. 표본 기간과 `null`을 그대로 보존합니다. | 동일 모델의 공급 경로·Flex·지역·기능 차이를 분리합니다. 순간 통계는 OpenRouter의 관측값이며 고객 SLO·예약 GPU 수량이 아닙니다. |
| [OpenRouter Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection) | 공급업체 순서·허용 목록·fallback·매개변수 요구·가격·지연·처리량 선택 정책 | 라우팅 조건에 따라 비용과 제공 기능이 달라집니다. | 최저 가격만으로 후보를 고르지 않습니다. 캐시가 공급 경로에 묶이는 정책과 대체 경로의 기능·지역 제약을 확인합니다. |
| [OpenRouter Providers API](https://openrouter.ai/docs/api/api-reference/providers/list-providers)와 [공급업체 표](https://openrouter.ai/providers) | GET `/api/v1/providers`; slug·본사·datacenters·약관·개인정보·status 링크. 표에는 학습 이용·보존·BYOK 정보도 있습니다. | 인증 예제는 Bearer 키입니다. 이 목록의 무키 실조회는 이번에 하지 않았습니다. | 데이터 지역·보존·학습 이용 제약과 공급 정책 문서 연결. 본사 국가를 추론 처리 국가로 대체하지 않습니다. |
| [OpenRouter 요금제](https://openrouter.ai/pricing)와 [과금 설명](https://openrouter.ai/support/) | Standard 플랫폼 수수료 표는 5.5%이며 추론 정가 자체와 크레딧 구입 수수료를 분리합니다. BYOK는 요금제별 정가 환산 이용액 무료 범위 이후 5%입니다. | 요금제·결제 수단·기업 할인에 따라 다릅니다. 과거 요청 횟수 무료 범위를 현재 규칙으로 쓰지 않습니다. | 중계 도입은 통합 공수 절감과 플랫폼/결제 비용을 함께 비교합니다. 모델 가격 JSON만으로 실제 총 지급액을 확정하지 않습니다. |
| [OpenAI Pricing](https://developers.openai.com/api/docs/pricing) | 공식 가격 HTML/Markdown. 모델·Standard/Batch/Flex/Fast 처리 등급·입력·캐시 읽기/쓰기·출력·긴 문맥·도구·임베딩·학습 항목 | 공개 조회. 현재 가격의 일 1회 스냅숏 제안; 추론·도구 사용은 유료. | 2026-10-12 GPT-6.1 Sol Standard 짧은 문맥은 입력 2, 캐시 읽기 0.10, 쓰기 2.50, 출력 10 USD/100만 토큰입니다. 긴 문맥과 처리 등급을 같은 단가로 합치지 않습니다. |
| [OpenAI Models API](https://developers.openai.com/api/reference/resources/models/methods/list) | GET `/v1/models`; `id`, `created`, `owned_by`, `shutdown_date` | 일반 API키 필요, 호출하지 않았습니다. | 고객이 볼 수 있는 모델을 확인하는 후보이며 가격·컨텍스트·도구 상세는 별도 공개 자료와 연결합니다. |
| [OpenAI Costs API](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs) | GET `/v1/organization/costs`, 일 단위 bucket, `amount.value/currency`, `line_item`, `project_id`, `quantity`, `quantity_unit`, 페이지 커서 | Admin 키가 필요한 고객 조직 자료입니다. 이번에는 호출하지 않았습니다. | 향후 최소 청구 feed 후보입니다. 사용량 API의 모델·토큰 bucket과 비용 bucket은 키·시간·집계 수준이 다를 수 있어 대사 규칙이 필요합니다. |
| [Anthropic Pricing](https://platform.claude.com/docs/en/about-claude/pricing) | 공식 HTML. 모델별 입력/출력, 5분·1시간 캐시 쓰기, 읽기, Batch, 긴 문맥, Fast, 도구 항목 | 공개 가격, 추론은 유료. | Sonnet 5.5는 입력 2·출력 10·5분 쓰기 2.50·1시간 쓰기 4·읽기 0.10 USD/100만 토큰입니다. Batch 입력/출력은 1/5입니다. 신형 모델과 구형 모델의 캐시 승수를 하나로 고정하면 안 됩니다. |
| [Anthropic Models API](https://platform.claude.com/docs/en/api/models/list) | GET `/v1/models`; 키·API 버전, ID·표시 이름·생성 시점·페이지 정보 | 고객 키 필요. 이번에는 호출하지 않았습니다. | 계정이 쓸 수 있는 모델과 공개 가격·모델 사양을 매핑합니다. 모델 목록 자체가 상세 가격표는 아닙니다. |
| [Anthropic Usage and Cost API](https://platform.claude.com/docs/en/manage-claude/usage-cost-api) | 조직 사용량·비용 보고서, 시간·모델·workspace·API키·서비스 등급 등 집계 조건 | Admin 키 필요. 문서만 확인했습니다. | 실제 캐시 읽기/쓰기·출력·서비스 등급과 계약 청구 대사에 적합합니다. 고객 원문 프롬프트를 요구하지 않는 최소 feed로 설계할 수 있습니다. |
| [Gemini Developer API Pricing](https://ai.google.dev/gemini-api/docs/pricing) | 공식 HTML: 무료/유료 등급, Standard/Batch/Flex/Priority, 문맥 구간·모달리티·추론 출력·캐시 읽기·토큰 시간 저장·Search/Maps/File Search | 공개 조회. 무료 등급과 유료 등급의 데이터 이용 조건도 다릅니다. | 캐시 저장은 USD/100만 토큰/시간 항목이 있어 캐시 읽기 단가만 계산하면 누락됩니다. File Search의 임베딩은 0.15 USD/100만 토큰이고 검색된 문서는 모델 입력 과금에 들어갑니다. |
| [Gemini Models API](https://ai.google.dev/api/models) | GET `generativelanguage.googleapis.com/v1beta/models`; `name`, `version`, `inputTokenLimit`, `outputTokenLimit`, `supportedGenerationMethods` | API키 필요; 공개 문서만 확인했습니다. | 모델 기능·한도·지원 메서드 후보 자료입니다. 계정 rate limit·실시간 여유 용량은 별도입니다. |
| [Gemini Context Caching](https://ai.google.dev/gemini-api/docs/generate-content/caching) | 모델별 최소 캐시 입력·명시적 캐시·TTL | 가격은 가격 페이지와 연결합니다. | TTL 동안의 저장료, 재사용 횟수, 캐시 미적중을 계산합니다. |
| [Cohere 가격](https://cohere.com/pricing)와 [과금 단위 설명](https://docs.cohere.com/v2/docs/how-does-cohere-pricing-work) | 생성은 입력/출력 토큰, 임베딩은 임베딩 토큰, Rerank는 search 수로 과금합니다. Model Vault는 인스턴스·성능 tier별 시간/월 약정 가격입니다. | 공식 가격을 현재 수집하고, 문서의 구형 모델 가격과 대사합니다. | Rerank 4 Fast Medium Vault는 5 USD/인스턴스·시간, 3,250 USD/월 표입니다. 검색 한 건의 문서 수·길이 조건을 보존합니다. 임베딩 토큰·리랭크 search·전용 인스턴스 시간을 서로 같은 단위로 합치지 않습니다. |

모델의 도구 지원은 업무 수행 성공률과 다릅니다. 컨텍스트 한도는 실제로 사용할 수 있는 입력·출력 합계와 공급업체 정책을 함께 확인해야 합니다. 토크나이저 가족 이름만으로 한국어 토큰 수를 확정하지 않습니다.

## 3. 대형 클라우드 가격·공급 자료

| 출처 | 수집 방법·필드 | 인증·주기·비용 | 판단 연결 |
|---|---|---|---|
| [AWS Bulk API](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/using-the-aws-price-list-bulk-api.html) | `DescribeServices` → `ListPriceLists(ServiceCode,CurrencyCode,EffectiveDate,RegionCode)` → `GetPriceListFileUrl`; JSON/CSV | API는 AWS 서명·권한 경로입니다. 공개 파일 직접 GET과 구분합니다. | EC2·스토리지·전송·지원 상품·예약 조건별 가격과 이력 |
| [AWS 공개 파일](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/using-the-aws-price-list-bulk-api-fetching-price-list-files-manually.html) 및 [파일 구조](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/bulk-api-reading-price-list-files.html) | 서비스 인덱스 `https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/index.json`; 서비스·버전·리전 인덱스와 JSON/CSV 파일 | 공개 GET, 키 불필요. `publicationDate`·버전·유효 시점 보존, 일 1회 변경 확인 제안 | `sku`, `instanceType`, `location`, GPU/메모리 등 속성, `terms`, `priceDimensions`, 단위·구간·통화를 연결합니다. 모든 가격 차원이 항상 들어있다고 추정하지 않습니다. |
| [AWS SpotPriceHistory](https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_DescribeSpotPriceHistory.html) | EC2 `DescribeSpotPriceHistory`, instance·OS·AZ·UTC timestamp·SpotPrice, 과거 최대 90일 | AWS 인증 필요, 문서만 확인. 변동 시점 기록이며 일정 간격 샘플이 아닙니다. | 낮은 가격 외에 중단·체크포인트·재시작·마감 실패 비용을 포함합니다. 가격 이력에서 중단률을 추정하지 않습니다. |
| [AWS Capacity Reservations](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-capacity-reservations.html) | 특정 AZ·인스턴스 조건의 예약 용량 | 계정·예약 객체 조회가 필요합니다. 생성·구매는 이번 범위 밖입니다. | 재무 할인과 물리적 용량 확보를 별개로 기록합니다. 미사용 예약도 비용이 발생할 수 있습니다. |
| [Amazon Bedrock Pricing](https://aws.amazon.com/bedrock/pricing/) | 모델·리전·입력/출력·캐시·Batch·추론 프로파일·모델 단위·학습·저장 가격 | 공개 HTML; 할인 적용 모델·지역 범위를 보존합니다. | 외부 모델 API와 AWS 조달 경로를 같은 모델 ID의 다른 공급으로 연결합니다. |
| [Bedrock ListFoundationModels](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_ListFoundationModels.html) | `modelId`, provider, input/output modalities, `inferenceTypesSupported`, customization, lifecycle | 서명 API; 문서 확인만 진행 | 지역별 카탈로그 후보. 모델 접근 허용과 실제 호출 한도는 별도입니다. |
| [Bedrock Provisioned Throughput](https://docs.aws.amazon.com/bedrock/latest/userguide/prov-throughput.html) | Model Unit·약정 기간. MU별 상세 처리량·가격/한도는 담당자 문의가 필요한 경우가 있습니다. | 공개 설명 + 계약/계정 자료 | 모델별 MU를 GPU 대수나 고정 tok/s로 바꾸지 않습니다. |
| [Azure Retail Prices](https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices) | 무인증 GET `https://prices.azure.com/api/retail/prices?api-version=2023-01-01-preview`; `armRegionName`, `armSkuName`, `meterId`, `productId`, `skuId`, `retailPrice`, `unitPrice`, `unitOfMeasure`, `effectiveStartDate`, `type`, `reservationTerm`, `savingsPlan`, `NextPageLink` | 공개·무키. USD가 실제 retail 기준이며 비USD 결과는 예산 참고값입니다. 미리보기의 필터는 대소문자를 구분합니다. | VM·GPU·지역·OS·예약·Savings Plan·관련 비용의 가격 후보. 페이지 끝까지 읽습니다. 고객 EA/MCA 계약 가격과 같다고 표시하지 않습니다. |
| [Foundry 배포 유형](https://learn.microsoft.com/azure/ai-foundry/foundry-models/concepts/deployment-types) | Standard/Provisioned/Batch와 Global/Data Zone/Regional 처리 위치를 분리합니다. | 공개 문서; 모델·지역 출시 시점이 다릅니다. | Korea 리소스를 만들었다는 사실만으로 Global 추론을 한국 처리로 판정하지 않습니다. |
| [Foundry Provisioned Throughput](https://learn.microsoft.com/en-us/azure/foundry/openai/concepts/provisioned-throughput) | PTU·모델·배포 유형·리전·시간 meter·약정 | 예약 할인은 용량을 보장하지 않습니다. 계정 quota와 실제 배포 용량을 따로 확인합니다. | 예상 부하로 PTU를 산정하고 미사용·약정 변경·재배포 용량 위험을 포함합니다. |
| [Google Cloud Catalog](https://docs.cloud.google.com/billing/v1/how-tos/catalog-api) | `cloudbilling.googleapis.com/v1/services` → `/services/{service}/skus`; SKU·description·category·regions·`pricingInfo.effectiveTime`·tieredRates·usageUnit·displayQuantity | 공개 정가 자료지만 API 활성화와 키가 필요합니다. 최대 5,000 SKU/페이지, nextPageToken 보존 | GPU 장치 비용과 VM CPU/RAM·스토리지·egress를 함께 합산합니다. 가격 표시에는 unitPrice×displayQuantity를 사용합니다. |
| [Google Cloud Pricing API](https://docs.cloud.google.com/billing/docs/reference/pricing-api/rest) 및 [Catalog API 가격](https://cloud.google.com/billing/v1/pricing) | 공통 공개 가격과 billingAccount별 가격 경로 | 계정별 계약 가격은 인증·청구 권한이 필요합니다. Catalog 문서의 무료 사용 안내와 실제 저장·스케줄 비용을 구분합니다. | 고객 계약 가격을 자동 반영하는 최소 읽기 후보이며 이번에는 호출하지 않았습니다. |
| [Vertex/Agent Platform 생성 AI 가격](https://cloud.google.com/gemini-enterprise-agent-platform/generative-ai/pricing) | 모델·처리 위치·문맥·Batch·캐시·Provisioned Throughput·임베딩·튜닝 등 | 공개 가격. Gemini Developer API 가격표와 별도 상품입니다. | GSU와 모델별 환산 조건·약정·초과분 비용을 별도 차원으로 보존합니다. |

## 4. GPU 전문 공급업체

아래 숫자는 확인 당시의 공개 예시입니다. 지역·구성·CPU/RAM 포함 여부가 같지 않으므로 순위표로 쓰지 않습니다. **GPU당 가격과 서버당 가격을 원본 단위로 저장한 뒤 GPU 수량을 따로 적용합니다.**

| 공급업체와 근거 | 확인한 가격·접근 | 용량·조건·결측 처리 |
|---|---|---|
| [Runpod 가격](https://www.runpod.io/pricing) | H100 PCIe 80GB 2.89, H100 SXM 80GB 3.99, H100 NVL 94GB 3.19 USD/시간 카드. Pod/Serverless/Cluster·활성/유연 worker·스토리지를 분리합니다. | 홈페이지 카드의 지역·세부 풀은 별도 확인합니다. 서버리스 초당 요금을 GPU시간으로 표시할 때 최소 과금·콜드스타트·유휴 worker를 보존합니다. |
| [Runpod GraphQL 공식 자료](https://github.com/runpod/docs/blob/main/sdks/graphql/manage-pods.mdx) 및 [v2 이전 명세](https://github.com/runpod/runpod-plugins-official/blob/main/plugins/runpod/skills/runpod-migrate/reference/graphql-to-v2.md) | GraphQL `gpuTypes.lowestPrice`에 `stockStatus`, `uninterruptablePrice`, `availableGpuCounts`. v2 `/catalog/gpus`, `/catalog/datacenters`의 availability 등급과 대응 | 키 필요 경로는 향후 후보입니다. `availableGpuCounts=[1,2,4]`는 가능한 구성 크기이며 총 재고 7대가 아닙니다. 실제 호출·키 설정은 하지 않았습니다. |
| [Lambda Cloud API](https://docs.lambda.ai/api/cloud)와 [가격 안내](https://lambda.ai/instances), [과금 설명](https://docs.lambda.ai/public-cloud/billing/) | GET `/api/v1/instance-types`(Bearer). `price_cents_per_hour`, `specs.gpus/vcpus/memory_gib/storage_gib`, `regions_with_capacity_available` | API 단가는 인스턴스 시간당 cents입니다. GPU당 광고 단가와 혼동하지 않습니다. 지역 목록은 수량 확약이 아닙니다. 사이트에서 현재 숫자가 파싱되지 않아 구형 예제 숫자를 현재 가격으로 쓰지 않았습니다. |
| [CoreWeave 가격](https://www.coreweave.com/pricing) | HGX H100 8GPU 노드 49.24 USD/노드·시간, 공개 Spot 19.51. 환산은 각각 6.155, 2.43875 USD/GPU·시간입니다. | 공개 HTML; 추론 단일 GPU 표와 전체 노드 표 구분. 스토리지·네트워크·CPU/RAM, 지역·계약·구매 가능 수량을 별도 보존합니다. 자동 공개 카탈로그 API는 이번에 확인하지 못했습니다. |
| [Nebius 가격](https://nebius.com/prices) | H100 4.50, H200 5.40, B200 8.50, B300 9.50 USD/GPU·시간. Spot는 시작가이며 실제 콘솔 값은 사용 중 15분마다 변할 수 있습니다. | 공개 HTML. 원본 지역·날짜·온디맨드/Spot 구분. 시작가를 고객이 확보한 Spot 단가로 사용하지 않습니다. 대형 클러스터는 문의 경로입니다. |
| [Crusoe 가격](https://www.crusoe.ai/cloud/pricing)와 [인스턴스 계산 설명](https://support.crusoecloud.com/hc/en-us/articles/37421109850907-FAQ-Determining-On-Demand-Pricing-for-Crusoe-Offerings) | H100 3.90·H200 4.29 USD/GPU·시간. H100 8GPU는 31.20 USD/노드·시간. 저장·Kubernetes·토큰 API·Fine-tuning도 별도 표입니다. | 현 공개 안내는 ingress/egress 무료. B200/GB200·Spot·Provisioned Throughput 일부는 문의 가격이므로 null입니다. API·전용 serving 가격은 GPU VM과 다릅니다. |
| [Fluidstack 공식 사이트](https://fluidstack.io/) | 대규모 전용 AI 인프라의 문의/계약 경로 확인 | 현재 공개 단가·공개 가격 API를 확인하지 못했습니다. 오래된 marketplace 가격이나 제3자 가격을 현재값으로 넣지 않습니다. 후보 상태는 `quote_required`입니다. |
| [Verda 가격](https://verda.com/pricing), [공식 OpenAPI](https://api.verda.com/v1/docs), [CLI 카탈로그](https://docs.verda.com/cli/instances/) | USD/EUR·온디맨드/Spot·GPU 수·CPU·RAM·VRAM 제공. `/v1/instance-types`, `/cluster-types`, `/container-types`, `/long-term/periods`는 공개 무인증이라고 2026-03-19 수정 기록에 명시합니다. | availability 경로는 별도입니다. public API라는 이름만으로 모든 경로가 무키인 것은 아닙니다. 실제 목록 GET의 web 도구 오류로 응답 실검증은 미완료입니다. Spot는 예고 없는 종료 조건을 보존합니다. |
| [Vast.ai 검색 API](https://docs.vast.ai/api-reference/search/search-offers), [공식 과금 가이드](https://github.com/vast-ai/docs/blob/main/guides/pricing.mdx) | POST `https://console.vast.ai/api/v0/bundles`; Bearer. `num_gpus`, `gpu_name`, `gpu_ram`, `dph_total`, 저장/전송 요금, `rentable`, `rented`, `duration`, `geolocation`, `reliability` | offers가 동적으로 변합니다. 인증 호출은 하지 않았습니다. 문서 예제는 가상 GPU·가상 지명이므로 가격 샘플에 쓰지 않습니다. 호스트 reliability는 동일한 계약 SLA나 업무 성공률이 아닙니다. |
| [Oracle OCI 가격표](https://www.oracle.com/cloud/price-list/)와 [GPU 제품](https://www.oracle.com/cloud/compute/gpu/), [H100 사양](https://docs.oracle.com/en-us/iaas/Content/Compute/gpu-quick-start/nvidia/H100/README-H100.htm) | SKU·shape·GPU 수·메모리·RDMA와 GPU당 시간 가격. `BM.GPU.H100.8`는 H100 80GB×8입니다. 서버 가격=GPU당 가격×수량이라고 명시합니다. | 현재 영어 표의 숫자가 파싱되지 않아 다른 통화나 과거 출시 자료로 대체하지 않았습니다. NVIDIA AI Enterprise GPU당 라이선스 항목과 네트워크·스토리지 별도 확인이 필요합니다. |

## 5. 한국 공급·리전

| 출처 | 공개 자료와 접근 | 필요한 가격/용량 보완 |
|---|---|---|
| [NAVER GPU 공개 CMS](https://www.ncloud.com/api-cms/service-product/static/gpuServer) | 이름에 API가 있지만 가격 HTML입니다. L40S `gp1ls16-g3` 1×48GB·16vCPU·96GB RAM, 4,309 KRW/서버·시간·3,102,080 KRW/월. L4 `gp1l4-g3` 1×24GB 1,447 KRW/시간. VAT 별도입니다. | KVM 기본 디스크는 별도입니다. GPU 정지에도 정상 과금됩니다. A100 일부 숫자는 비어 있어 0으로 채우지 않습니다. HTML 수집은 기존 Scrapling 경로 후보입니다. |
| [NAVER Bare Metal](https://www.ncloud.com/api-cms/service-product/static/baremetal) | A100·H200 공급 안내, H200는 별도 견적·도입 일정 문의 | H200 정가·수량·납기·약정·리전 조건은 계약 자료가 필요합니다. |
| [CLOVA Studio 공개 CMS](https://www.ncloud.com/api-cms/service-product/static/clovaStudio), [한국 가격표](https://www.ncloud.com/charge/region/ko), [모델 개념](https://guide.ncloud-docs.com/docs/en/clovastudio-info) | HCX 모델·입출력·리랭커·임베딩·학습 구분과 KRW/토큰 또는 KRW/1,000토큰 단위를 확인했습니다. | 최신 CMS의 숫자 누락과 구형 지역표의 엔진 차이가 있어 미검증 새 모델 가격을 이전 가격으로 채우지 않습니다. 후보 수집은 자동 HTML 대사이며 고객 수작업 입력을 기본 경로로 삼지 않습니다. |
| [CLOVA 사용량 제한](https://guide.ncloud-docs.com/docs/en/clovastudio-ratelimiting) | 모델별 RPM·TPM와 reset 헤더 | 공개 기본 한도와 실제 고객 증설 한도를 구분합니다. 토큰 한도가 높다는 이유만으로 품질·지연 SLO 충족을 판정하지 않습니다. |
| [NHN Cloud 가격](https://www.nhncloud.com/kr/pricing) 및 [공공용 가격](https://www.gov-nhncloud.com/kr/pricing/by-service) | 상용/공공 가격 자료를 구분합니다. GPU Instance·리전·네트워크·스토리지·중지 과금 설명 | 공개 GPU 숫자·규격의 안정적인 현재값을 이번 파싱에서 얻지 못했습니다. 공공용 정책을 상용 계약으로 복사하지 않습니다. 가격 API·실재고 API 여부는 후속 확인입니다. |
| [KT Hyperscale AI Computing 공식 PDF](https://repo.gcloud.kt.com/repo/2023/12/07/892cc7cc301e433890430bdf93a1999c.pdf) | VM CPU/RAM과 pooled GPU 실사용 분 과금을 분리하는 구조. 2023 원본은 과금 구조 참고이며 현재 정가로 사용하지 않습니다. | 단일 H100/SXM 고정 시간 가격으로 강제 환산하면 공유 GPU·가상화·스케줄 조건이 사라집니다. |
| [KT K GPUaaS 공식 자료](https://enterprise.kt.com/entpf/images/techissue/thumbnail/2025092313260200850274.pdf) | **PDF 2페이지를 이미지로 렌더링해 확인**했습니다. 8×NVIDIA H100 Tensor Core GPU·96vCPU(Intel Xeon Sapphire Rapids)·1,900GiB 구성은 **114,400,000 KRW/월·VAT 포함·무약정**입니다. 협정사용기간 계약 할인은 별도 안내입니다. | 2025 경로의 파일이며 현재 유효 여부·세부 지역·가용 수량·SXM/PCIe·상호연결·납기는 확인이 필요합니다. KT cloud pooled 상품과 KT Enterprise GPUaaS를 같은 SKU로 합치지 않습니다. 토큰 API·해외 정가와 직접 동등 비교하지 않습니다. |
| [카카오 VM 가격](https://www.kakaocloud.com/services/virtual-machine/pricing), [요금·쿼터](https://docs.kakaocloud.com/service/bcs/vm/vm-pricing), [계산기](https://kakaocloud.com/pricing/calculator) | 분 과금·월 30일·루트/추가 Block Storage 별도·egress 구간·`kr-central-2`·VAT 별도 안내 | GPU 표 숫자는 이번 공개 HTML 추출에 누락됐습니다. 구주소 GPU 가격 링크는 VM 가격으로 이전되었습니다. 쿼터 500 인스턴스는 GPU 재고 500대가 아닙니다. |
| [AWS 리전](https://docs.aws.amazon.com/global-infrastructure/latest/regions/aws-regions.html) | Seoul `ap-northeast-2` | 해당 지역의 SKU·모델 제공 여부·AZ·계정 quota·실용량을 가격 파일과 공급 API로 따로 확인합니다. |
| [Azure 리전](https://learn.microsoft.com/en-us/azure/reliability/regions-list?tabs=all) | `koreacentral`, `koreasouth` | 지역 존재는 GPU·모델의 제공 보증이 아닙니다. Global AI 처리 위치를 별도로 보존합니다. |
| [GCP GPU 지역](https://docs.cloud.google.com/compute/docs/regions-zones/gpu-regions-zones?hl=en) | Seoul `asia-northeast3`와 zone별 GPU machine 지원 표 | 모든 GPU 세대를 서울에서 쓸 수 있다고 가정하지 않습니다. zone별 GPU 목록·quota·실재고를 구분합니다. |

## 6. 가격보다 먼저 확인할 조건

계산 단위는 모델 이름 하나가 아니라 **모델 버전 × 공급업체 엔드포인트 × 리전/처리 위치 × 서비스 등급 × 과금 항목 × 유효 시점**입니다. GPU는 하드웨어 이름 외에 PCIe/SXM/NVL, VRAM, GPU 수, CPU/RAM, 네트워크, 저장 포함 범위, 분할 GPU 여부를 보존합니다.

1. 업무의 품질·도구 수행·출력 형식·데이터 위치 조건을 만족하지 않는 공급은 가격 비교 전에 제외합니다.
2. 입력·출력·추론 토큰과 캐시 읽기/쓰기·TTL 저장·검색/도구 호출·임베딩·리랭크·벡터 저장/검색·튜닝 학습/serving 비용을 각각 기록합니다. 없는 비용을 모두 0으로 넣지 않습니다.
3. 배치는 마감시간·비동기 완료 조건이 맞을 때 후보가 됩니다. Flex/Spot는 대기·용량 부족·종료·재시작 비용을 포함합니다. Priority/Provisioned는 공개 SLA와 실제 지연 분포를 분리합니다.
4. 약정은 기간·선납·최소 사용·잔여 약정·해지·이동 가능성·초과 과금·미사용 비용을 계산합니다. 토큰 단가가 내려가도 기존 약정 때문에 현금 지급이 줄지 않을 수 있습니다.
5. 공급량은 `catalogued`(목록에 있음), `requestable`(계정에서 신청 가능), `observed_available`(조회 시 가용), `contracted`(계약 확보), `running`(실제 사용)을 구분합니다. 수량이 없으면 null입니다.

상업 이용 조건도 모델 버전으로 관리합니다. 공개 가중치가 있다고 모든 사용이 허용되지는 않습니다. [Meta Llama 3.3 라이선스](https://huggingface.co/meta-llama/Llama-3.3-70B-Instruct/blob/main/LICENSE)는 특정 7억 MAU 초과 조건에서 별도 허가를 요구합니다. 반면 [Gemma 4 공식 라이선스](https://ai.google.dev/gemma/apache_2)는 Apache 2.0이며, [이전 Gemma 조건](https://ai.google.dev/gemma/terms/)과 다릅니다. 모델 라이선스·호스팅 API 약관·공급 데이터 재배포 권리는 별개로 기록합니다. 확인되지 않은 라이선스 비용은 추정 단가로 넣지 않습니다.

환산값은 원본 가격과 분리합니다. `currency_original`, `unit_original`, `price_original`, `gpu_count`, `billing_granularity`, `tax_status`, `effective_at`, `retrieved_at`, `fx_source`, `fx_at`를 남깁니다. KRW·USD·EUR를 비교할 때 기준 환율 시점·VAT 포함 여부를 표시합니다. 월 정가를 730시간으로 나눈 값은 공급자가 제시한 시간 정가와 같은 값으로 취급하지 않습니다. 카카오의 월 환산 기준 30일과 NCP의 월 상품도 보존합니다.

## 7. 최소 고객 자료와 총비용 절감 경로

고객 시스템을 전부 연결할 필요는 없습니다. 공개 공급·가격 자료와 합성 업무 자료로 후보 탐색을 먼저 구현할 수 있습니다. 실제 의사결정에 필요한 최소 사실은 다음과 같습니다.

| 최소 사실 | 자동으로 받을 후보 | 목적 |
|---|---|---|
| 업무별 요청량·시간대·입출력/추론 길이·캐시 읽기/쓰기·재시도·실패 | 게이트웨이/추론 응답의 usage와 집계 로그 | 실제 처리량·피크 용량·캐시 손익 |
| 업무별 합격 조건·지연/마감 SLO·필수 기능·데이터 위치 | 기존 평가 결과·업무 정책의 작은 정책 feed | 싸지만 업무에 맞지 않는 공급 제외 |
| 조직/업무·엔드포인트별 순비용·credit·세금·계약 할인·잔여 약정 | OpenAI/Anthropic 조직 비용 API 또는 cloud billing export | 정가 추정과 실제 지급 대사 |
| quota·가용 용량·확보 예약·사용 구성 | 공급자 read-only quota/instance/reservation API | 신청 가능 수량과 실제 확보 수량 구분 |
| 대체 비용·전환 기간·최소 운영 공수 | 기존 변경 계획과 운영 집계 | GPU 직접 운영이나 공급 변경의 총비용 |

토큰 가격 최저 공급이 아니라, **업무 합격 건당 총비용과 예산 안에서 SLO를 충족하는 공급 조합**을 찾습니다. 공개 GPU시간을 tok/s로 바꿀 때는 같은 모델·정밀도·입출력 길이·동시성의 측정 자료가 필요합니다. 가격 표의 GPU 수와 성능 벤치마크의 GPU 수가 다르면 바로 연결하지 않습니다.

수집 총비용을 줄이는 첫 순서는 공개 JSON으로 후보를 넓게 확보하고, 원 공급자 가격을 대사한 뒤, 한국/계약 조건 때문에 선택 가능성이 높은 후보의 HTML·계약 자료만 보완하는 것입니다. 공급 API의 최신 상태를 매번 전부 재조회하기보다 가격과 상태의 주기를 나누고, 선택한 시점의 스냅숏·출처·권리를 고정하는 구성이 적합합니다. 이는 수집 설계 제안이며 이번 작업에서 구현하지 않았습니다.

## 8. 확인 범위

공식 출처만 본문 근거로 사용했습니다. 가격표·문서·공개 OpenRouter 모델 및 엔드포인트 GET을 확인했습니다. 전문 GPU와 국내 공급업체의 인증 API, 계약 가격, 정확한 재고, 고객 청구·SLO·실측 품질은 확인하지 않았습니다. 공개 HTML의 빈 가격, 문의 가격, 가상 API 예제, API `null`을 현재 가격이나 0으로 바꾸지 않았습니다. 문서의 의미·수치·조건 검토와 한국어 독해 검토를 별도로 진행했습니다.
