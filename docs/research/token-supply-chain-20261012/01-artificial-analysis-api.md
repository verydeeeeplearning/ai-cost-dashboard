# Artificial Analysis 전체 API 조사와 Enterprise 적용 판단

확인일은 2026-10-12입니다. 이 문서는 ACP Token Supply Chain Optimizer의 모델·공급자 선택과 토큰 비용 최적화를 위한 외부 데이터 계약을 준비합니다. 실제 고객 연동, API 키 발급, 구매, 비공개 API 호출은 수행하지 않았습니다. 공개 지표를 고객의 실측 품질·계약 가격·SLA로 바꾸어 표시하지 않습니다.

## 1. 확인 범위와 전체 수

공식 [OpenAPI 원본](https://artificialanalysis.ai/api/v2/openapi)을 내려받아 YAML을 파싱했습니다. 현재 공개 명세는 **31개 경로, 31개 작업(GET 30, POST 1)**입니다. 언어 관련 8개, 미디어 22개, CritPt 평가 1개입니다. `/free` 조회는 언어 1개와 미디어 11개입니다. 아래 목록은 공개 명세의 모든 작업이며, 비공개·맞춤 계약 API까지 모두 발견했다는 뜻은 아닙니다.

명세는 OpenAPI `3.1.0`, API 버전 `2.0`입니다. 명세의 서버는 `https://artificialanalysis.ai`이고 경로에 `/api/v2`가 포함됩니다. 문서에서 쓰는 base URL `https://artificialanalysis.ai/api/v2`와 조합할 때 `/api/v2`를 두 번 붙이지 않습니다. 로컬 원본은 [aa-openapi-20261012.yaml](aa-openapi-20261012.yaml), 기계 조회 목록은 [aa-api-inventory-20261012.json](aa-api-inventory-20261012.json)입니다. SHA-256은 `b5d8fa4adcf0265afe05d9c4cc3144d0bafaffe863e8b496884d71b891eea9af`입니다.

명세의 31개 경로가 [공식 API 문서](https://artificialanalysis.ai/data-api/docs) HTML에도 모두 있는지 대조했습니다. 빠진 경로는 없습니다. 실제 인증 응답·구독 권한·데이터 최신성은 호출하지 않아 확인하지 못했습니다.

## 2. 전체 작업 목록

아래 경로와 operationId는 OpenAPI에서 추출한 식별자입니다. 파라미터에 `slug`가 있으면 필수 path 값이며, 나머지는 선택 query입니다. 각 response schema의 모든 필드·nullable·required 원문은 보관한 명세에 있습니다. 출처: [공개 OpenAPI](https://artificialanalysis.ai/api/v2/openapi).

| 메서드 | 전체 경로 | 접근 조건 | 파라미터 | response schema |
| --- | --- | --- | --- | --- |
| GET | `/api/v2/language/models/free` | Free/Pro/Commercial | `page` | `LLMModelsFreeResponse` |
| GET | `/api/v2/language/models` | Pro/Commercial | `prompt_type`, `page` | `LLMModelsResponse` |
| GET | `/api/v2/language/models/{slug}` | Pro/Commercial | `slug`, `prompt_type` | `LLMModelItemResponse` |
| GET | `/api/v2/language/models/{slug}/performance` | Commercial | `slug`, `window`, `interval`, `prompt_type` | `ModelPerformanceOverTimeResponse` |
| GET | `/api/v2/language/providers` | Commercial | `page` | `LLMProvidersResponse` |
| GET | `/api/v2/language/providers/{slug}` | Commercial | `slug`, `prompt_type` | `LLMProviderItemResponse` |
| GET | `/api/v2/language/providers/{slug}/performance` | Commercial | `slug`, `window`, `interval`, `prompt_type` | `ProviderPerformanceOverTimeResponse` |
| GET | `/api/v2/language/providers/{slug}/measurements` | Commercial + provider grant | `slug`, `prompt_type`, `start_date` | `MeasurementsResponse` |
| GET | `/api/v2/media/text-to-image/models/free` | Free/Pro/Commercial | 없음 | `ImageArenaFreeResponse` |
| GET | `/api/v2/media/text-to-image/models` | Pro/Commercial | `include_categories` | `ImageArenaResponse` |
| GET | `/api/v2/media/image-editing/models/free` | Free/Pro/Commercial | 없음 | `ImageArenaFreeResponse` |
| GET | `/api/v2/media/image-editing/models` | Pro/Commercial | `include_categories` | `ImageArenaResponse` |
| GET | `/api/v2/media/text-to-video/models/free` | Free/Pro/Commercial | 없음 | `VideoArenaFreeResponse` |
| GET | `/api/v2/media/text-to-video/models` | Pro/Commercial | `include_categories` | `VideoArenaResponse` |
| GET | `/api/v2/media/image-to-video/models/free` | Free/Pro/Commercial | 없음 | `VideoArenaFreeResponse` |
| GET | `/api/v2/media/image-to-video/models` | Pro/Commercial | `include_categories` | `VideoArenaResponse` |
| GET | `/api/v2/media/text-to-video-audio/models/free` | Free/Pro/Commercial | 없음 | `VideoArenaFreeResponse` |
| GET | `/api/v2/media/text-to-video-audio/models` | Pro/Commercial | `include_categories` | `VideoArenaResponse` |
| GET | `/api/v2/media/image-to-video-audio/models/free` | Free/Pro/Commercial | 없음 | `VideoArenaFreeResponse` |
| GET | `/api/v2/media/image-to-video-audio/models` | Pro/Commercial | `include_categories` | `VideoArenaResponse` |
| GET | `/api/v2/media/text-to-speech/models/free` | Free/Pro/Commercial | 없음 | `TextToSpeechFreeResponse` |
| GET | `/api/v2/media/text-to-speech/models` | Pro/Commercial | 없음 | `TextToSpeechResponse` |
| GET | `/api/v2/media/speech-to-speech/models/free` | Free/Pro/Commercial | 없음 | `SpeechToSpeechFreeResponse` |
| GET | `/api/v2/media/speech-to-speech/models` | Pro/Commercial | 없음 | `SpeechToSpeechResponse` |
| GET | `/api/v2/media/speech-to-text/models/free` | Free/Pro/Commercial | 없음 | `SpeechToTextModelsFreeResponse` |
| GET | `/api/v2/media/speech-to-text/models` | Pro/Commercial | 없음 | `SpeechToTextModelsResponse` |
| GET | `/api/v2/media/music/instrumental/models/free` | Free/Pro/Commercial | 없음 | `MusicArenaFreeResponse` |
| GET | `/api/v2/media/music/instrumental/models` | Pro/Commercial | `include_genres` | `MusicArenaResponse` |
| GET | `/api/v2/media/music/with-vocals/models/free` | Free/Pro/Commercial | 없음 | `MusicArenaFreeResponse` |
| GET | `/api/v2/media/music/with-vocals/models` | Pro/Commercial | `include_genres` | `MusicArenaResponse` |
| POST | `/api/v2/critpt/evaluate` | 승인된 계정, 무료 | 없음 | `upstream 자유 형식 object` |

## 3. 인증·요청 조건

| 항목 | 확인한 계약 | 적용 제안 |
| --- | --- | --- |
| 인증 | 모든 작업은 `x-api-key` 헤더를 요구합니다. OAuth·서명 교환은 없습니다. 키는 조직에 속합니다. | 서버 어댑터에만 보관합니다. 브라우저에서 직접 호출하지 않습니다. |
| 일반 조회 한도 | Free 100회, Pro 500회, Commercial 맞춤 한도입니다. 첫 요청이 시작하는 고정 24시간 창이며 여러 키가 사용자/조직 scope의 한도를 공유합니다. | 배치 수집과 캐시를 사용합니다. 키를 여러 개 만들어 한도를 늘린다고 가정하지 않습니다. |
| 응답 헤더 | `X-AA-Tier`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`; 429에는 `Retry-After`가 있습니다. | 응답 tier·quota·reset을 운영 기록에 남깁니다. |
| 페이지 | 언어 모델 목록, Free 언어 목록, 공급자 목록만 `page`를 받습니다. 1~10,000, 기본 1입니다. `pagination`은 page/page_size/total_pages/has_more입니다. | `has_more`를 따라 수집합니다. 예시의 page_size=200을 고정 계약으로 보지 않습니다. |
| 미디어·측정 | 현재 명세에 page/cursor/limit이 없습니다. 미디어는 data 배열, 측정은 공급자 아래 모델별 배열입니다. | 임의 페이지 파라미터를 만들지 않습니다. 큰 응답 범위는 실호출 전에 확인합니다. |
| 오류 | 400 입력 오류, 401 키 오류, 403 tier/provider/계정 승인 오류, 404 slug 오류, 429 quota, 500 서버 오류입니다. CritPt에는 422/503/504도 있습니다. | 403을 빈 결과나 0점으로 바꾸지 않습니다. 접근 불가 이유를 분리합니다. |

출처: [공식 OpenAPI](https://artificialanalysis.ai/api/v2/openapi). [상품 페이지](https://artificialanalysis.ai/data-api)의 Commercial 기본 패키지 표는 1,000/day를 예시로 제시하지만, 명세는 Custom으로 정의합니다. 실행 환경의 계약·헤더가 실제 한도입니다.

### 성능 비교 입력

| prompt_type | 입력 토큰 | 동시 질의 | 기본값 |
| --- | ---: | ---: | --- |
| `medium` | 1,000 | 1 | |
| `long` | 10,000 | 1 | 기본 |
| `100k` | 100,000 | 1 | |
| `vision_single_image` | 1,000 | 1 | |
| `medium_coding` | 1,000 | 1 | |
| `medium_parallel` | 1,000 | 10 | |

시계열 `window`는 `7d/30d/90d`(기본 90d), `interval`은 `daily/weekly/monthly`입니다. interval 생략 시 7d/30d는 daily, 90d는 weekly입니다. 조회일 기준 lookback이며 임의 start/end date 시계열을 지원한다는 근거는 없습니다. 측정 API의 `start_date`만 YYYY-MM-DD를 받습니다. 기본 날짜·최대 보관 기간·최대 반환 개수는 공개 명세에서 정하지 않습니다. 출처: [OpenAPI parameters](https://artificialanalysis.ai/api/v2/openapi).

## 4. 언어 모델 지표 계약

### 4.1 점수와 업무 역량

`Evaluations`에는 33개 필드가 있습니다. Free는 아래 첫 9개만 제공합니다. 점수의 단위가 모두 같은 것은 아니므로 원래 값과 척도를 보존합니다. nullable과 필드 미제공을 구분합니다. 출처: [OpenAPI Evaluations/FreeEvaluations](https://artificialanalysis.ai/api/v2/openapi).

| 구분 | 원본 API 필드 | 접근·의미 |
| --- | --- | --- |
| 종합·코딩·에이전트 | `artificial_analysis_intelligence_index`, `artificial_analysis_coding_index`, `artificial_analysis_agentic_index` | Free+입니다. 특정 고객 업무 성공률로 해석하지 않습니다. |
| 산업·전문 업무 6종 | `artificial_analysis_finance_and_accounting_index`, `artificial_analysis_strategy_and_ops_index`, `artificial_analysis_legal_index`, `artificial_analysis_healthcare_and_medical_index`, `artificial_analysis_engineering_index`, `artificial_analysis_economics_index` | Free+입니다. 구성 평가가 없으면 null입니다. |
| 도구·터미널·업무 수행 | `tau2_telecom`, `tau_banking`, `terminalbench_hard`, `terminalbench_v2_1`, `terminalbench_v4_0`, `terminalbench_science`, `aa_briefcase_elo`, `automationbench_aa`, `gdp_pdf`, `gdpval_aa_elo`, `gdpval_aa_normalized` | Pro+입니다. `tau_banking` 설명은 τ³-Banking입니다. Elo·정규화 점수·partial score를 한 척도로 합치지 않습니다. |
| 지식·추론·장문·준수 | `scicode`, `aa_lcr`, `ifbench`, `hle`, `gpqa_diamond`, `critpt`, `mmmu_pro`, `mlcr_overall` | Pro+입니다. MLCR-AA는 의료 장문 평가이며 범용 문서 성능과 구분합니다. |
| 환각·지식 | `aa_omniscience_index`, `aa_omniscience_accuracy`, `aa_omniscience_non_hallucination_rate` | Pro+입니다. non_hallucination_rate와 detail의 hallucination_rate는 반대 방향입니다. |
| 개방성·다국어 | `artificial_analysis_openness_index`, `artificial_analysis_multilingual_index` | Pro+입니다. ECI는 이 API 지표가 아니며 Epoch 출처로 따로 관리합니다. |

현재 Intelligence Index 방법론은 v4.3.2이며 AA-Briefcase v1.1, GDPval-AA v2.1, AutomationBench-AA, Terminal-Bench 4.0, SciCode, AA-LCR v1.1, AA-Omniscience, HLE, GDP.pdf, CritPt의 10개 평가를 포함합니다. API `intelligence_index_version`은 숫자 major.minor만 전달하므로 4.3과 patch 4.3.2를 동일한 필드로 저장하지 않습니다. Coding/Agentic은 별도 버전 필드가 없습니다. 출처: [Intelligence Benchmarking](https://artificialanalysis.ai/methodology/intelligence-benchmarking), [OpenAPI version contract](https://artificialanalysis.ai/api/v2/openapi).

Capability Index는 O*NET 방식의 업무 활동을 참고해 지식·에이전트 업무·추론·장문·환각 억제·도구 사용을 직무별로 가중합니다. Legal, Finance & Accounting, Strategy & Ops, Healthcare & Medical, Engineering, Economics는 업무 적합성 후보를 좁히는 데 유용합니다. 한국어 성능이나 고객 업무 합격을 보증하지는 않습니다. 출처: [Capability Indexes Methodology](https://artificialanalysis.ai/methodology/capability-indices).

### 4.2 가격·토큰·비용

| 데이터 묶음 | 실제 필드 | 사용 시 주의 |
| --- | --- | --- |
| Free 가격 | `price_1m_input_tokens`, `price_1m_output_tokens`, `price_1m_cache_hit_tokens`, `price_1m_cache_write_tokens` | 공식 요약은 input/output만 언급하지만 현재 FreePricing 스키마는 cache 2종도 포함합니다. 미확인 가격은 null입니다. |
| Pro+ blended | `price_1m_blended_3_to_1`, `price_1m_blended_7_to_2_to_1` | 3:1은 Input:Output, 7:2:1은 Cache:Input:Output입니다. 고객 토큰 비율과 다르면 고객 비용 계산에 직접 쓰지 않습니다. |
| Index 평가 비용 | `artificial_analysis_intelligence_index_cost.total_cost`, `cost_per_task.total_cost` | Free+입니다. Pro+는 input_cost/reasoning_cost/answer_cost를 전체와 task 단위로 더합니다. |
| Index 토큰 | `artificial_analysis_intelligence_index_token_counts`의 input_tokens/answer_tokens/output_tokens/reasoning_tokens | Pro+입니다. 전체 평가 사용량이며 고객의 운영 사용량이 아닙니다. |
| 평가별 토큰 | detail의 `evaluation_token_counts` | Pro+ detail에서만 제공합니다. 아래 평가별 input/answer/output/reasoning을 받습니다. |

평가별 token-count key는 `hle`, `aa_lcr`, `gpqa_diamond`, `tau2_telecom`, `tau_banking`, `critpt`, `gdpval_aa`, `ifbench`, `scicode`, `mmmu_pro`, `aa_omniscience`, `terminalbench_hard`, `terminalbench_v2_1`, `terminalbench_v4_0`, `terminalbench_science`, `aa_briefcase`, `automationbench_aa`, `gdp_pdf`의 18개입니다. 스키마에 필드가 있다는 사실과 각 모델에 측정값이 있다는 사실은 다릅니다. 출처: [OpenAPI Pricing/IntelligenceIndexCost/EvaluationTokenCounts](https://artificialanalysis.ai/api/v2/openapi).

제안: 고객의 합성 workload에 입력·출력·추론·cache hit/write 수량을 분리해 넣고, 공급자 가격으로 재계산합니다. 평가 비용 그래프는 같은 평가 버전의 비교에 사용합니다. AA 평가 비용을 고객의 성공 작업당 원가로 그대로 대입하지 않습니다. 실제 할인·commitment·지역·세금·환율·재시도·전처리·검수 비용은 별도 계약/운영 항목입니다.

### 4.3 성능·메타데이터·상세

| 묶음 | 실제 제공 | tier·해석 |
| --- | --- | --- |
| 출력 속도 | tokens/second의 P5, Q25, median, Q75, P95 | median Free+, 나머지 Pro+입니다. |
| TTFT | time_to_first_token_seconds의 P5, Q25, median, Q75, P95 | median Free+, 나머지 Pro+입니다. |
| TTFA | `median_time_to_first_answer_token_seconds` | 현재 명세는 median만 제공합니다. |
| 전체 응답 | `median_end_to_end_response_time_seconds` | 현재 명세는 median만 제공합니다. 기본 500 answer tokens 가정입니다. |
| 문맥·모델 구조 | context_window_tokens, parameters.total/active(십억 단위), reasoning_model, input/output text/image/video/speech, is_open_weights, huggingface_url, openrouter_api_id | Pro+입니다. open weights와 상업 사용 허용은 같은 뜻이 아닙니다. |
| 환각 상세 | aa_omniscience_breakdown의 total/law/health/business/humanities_and_social_sciences/science_engineering_and_mathematics/software_engineering | Pro+ detail입니다. 각 도메인은 accuracy/omniscience/hallucination_rate입니다. |
| 개방성 상세 | weights_access/license, data_pretrain_access/license, data_posttrain_access/license, methodology_license/disclosure 및 composite | Pro+ detail입니다. 구성 8종을 보존합니다. |
| 공급자 상세 | model detail의 providers: id/name/slug/endpoint_label, pricing, performance, context_window_tokens | Commercial입니다. 공급자·모델·endpoint label이 같은 비교 단위입니다. |

모델 성능은 모든 공급자의 집계이며 특정 공급자 SLA가 아닙니다. 공급자 list는 중앙값, detail은 속도·TTFT 백분위를 더합니다. 시계열은 네 성능 지표의 중앙값뿐이며 P95 추세 API가 아닙니다. 원시 측정은 success와 per-request 속도/지연을 제공하고 `time_to_first_answer_token`처럼 seconds 접미사가 없는 실제 필드도 있으므로 임의로 이름을 고치지 않습니다. 출처: [OpenAPI ModelPerformance/ProviderModelPerformance/Measurement](https://artificialanalysis.ai/api/v2/openapi).

## 5. 미디어 11종의 실제 응답

| 분야·버전 | Free 결과 | Pro+ 추가 결과 | 공급망 판단 |
| --- | --- | --- | --- |
| AA-Image-T2I v2.0 / AA-Image-Editing v2.0 | 모델 ID/name/slug/creator, elo, ci_95 | rank, samples, release_date, price_per_1k_images, open_weights_url; include_categories 시 label/elo/ci_95/samples | 이미지당 원가와 선호 품질의 경계입니다. |
| AA-Video-T2V-Silent v2.0 / AA-Video-I2V-Silent v1.0 / AA-Video-T2V v2.0 / AA-Video-I2V v1.0 | 모델 ID/name/slug/creator, elo, ci_95 | rank, samples, release_date, price_per_minute, open_weights_url; categories 선택 | 무음/음성 출력과 입력 유형을 따로 비교합니다. |
| text-to-speech arena | 모델 ID/name/slug/creator, elo, ci_95 | samples, release_date, price_per_1m_characters | 문자 비용을 token 비용과 분리합니다. |
| speech-to-speech | 모델 ID/name/slug/creator, bba_score, fdb_score, tau_voice_score | providers: input/output price_per_hour, time_to_first_audio_seconds | 실시간 음성 비용·첫 오디오 지연 후보입니다. |
| speech-to-text | ID/name/creator, aa_wer_index | aa_agenttalk, voxpopuli_cleaned_aa, earnings_22_cleaned_aa, open_weights; providers의 가격/median_speed_factor/각 WER | 낮은 WER와 분당 원가를 비교합니다. |
| AA-Music-Instrumental v1.1 / AA-Music-Vocal v1.1 | ID/name/creator, elo, ci_95 | samples, include_genres 시 label/elo/ci_95/samples | 음악 품질 탐색용입니다. 현재 스키마에 가격 필드가 없습니다. |

출처: [OpenAPI Media schemas](https://artificialanalysis.ai/api/v2/openapi). 이미지·영상은 현재 leaderboard rank를 가진 모델만 포함하며 최소 500 arena appearances를 요구합니다. 임계치 미달·대체된 버전은 null rank 행이 아니라 목록에서 빠집니다. 이를 시장에 없는 모델로 해석하면 안 됩니다. Free 응답의 `ci_95`가 null일 수도 있습니다. 명세는 이를 단일 number로 정의하므로 구간의 상·하한인지 폭인지 실데이터 확인 전 추정하지 않습니다.

STT와 음악에는 slug 필드가 없으므로 모든 modality에 slug 필수 조건을 강제하지 않습니다. 음성 공급자 데이터는 Pro+ 응답에도 있습니다. 언어 공급자 API의 Commercial 제한을 모든 미디어 공급자 필드에 일괄 적용하지 않습니다.

## 6. 공급자 측정과 CritPt 승인

원시 측정은 Commercial과 requested provider의 명시적 grant가 함께 필요합니다. 전체 공급자의 측정 원본을 Commercial 구매만으로 받는다고 가정하지 않습니다. hardware/ad-hoc 데이터도 협의 예시일 뿐, 현재 공개 명세의 별도 hardware endpoint는 없습니다. 출처: [OpenAPI measurements operation](https://artificialanalysis.ai/api/v2/openapi).

CritPt는 모델 점수를 조회하는 API가 아니라 코드를 제출하는 평가 서비스입니다. JSON body에는 submissions와 batch_metadata가 필수입니다. 각 submission은 problem_id/generated_code/model/generation_config가 필수이고 messages는 선택입니다. 계정별 승인이 필요하며 무료입니다. 사용자별 하루 10회, 성공한 200 grading만 차감하고 grader 오류·timeout은 환급합니다. 성공 응답은 upstream 자유 형식 object로, 고정 점수 DTO가 없습니다. 출처: [OpenAPI evaluateCritPt](https://artificialanalysis.ai/api/v2/openapi).

따라서 Enterprise 기본 비교 화면은 기존 `evaluations.critpt` 조회를 사용합니다. 자체 코드를 전송하는 CritPt grader는 연구 목적·승인 범위를 확인할 때만 별도 실행 기능으로 검토합니다. 본 조사에서 승인 신청·전송은 하지 않았습니다.

## 7. 접근·사용 권리의 구분

아래는 개발을 중단하는 조건이 아니라 데이터 출처와 제공 범위를 설계할 때 확인할 조건입니다. 계약 확인 없이 모든 Free 사용을 허용하거나 모든 공개 차트를 금지하는 해석을 피합니다.

| 항목 | 공식 근거와 판단 |
| --- | --- |
| tier 권리 | 약관 v1.1(2026-08-19) 2.3은 모든 tier의 내부 이용, 출처를 표시한 공개 차트·시각화와 짧은 개별 수치 인용을 허용합니다. Pro/Commercial은 선택 데이터를 외부 보고서·발표·고객 자료에 포함하고 Derived Data를 외부 배포할 수 있습니다. |
| 원시·구조화 배포 | 약관 2.3~2.4는 CSV/Excel/JSON 등 raw/bulk 배포와 고객 제품의 raw 노출을 제한합니다. Commercial도 자동 허용되지 않고 Order Form의 추가 권리를 확인합니다. |
| 결합 제품·AI 개발 | §2.4(d)는 제3자 데이터와 결합해 외부 제공하는 제품·자료·서비스를 제한합니다. §2.6(d)는 AI/ML 모델·알고리즘·시스템의 개발·개선에 데이터를 쓰려면 사전 서면 동의를 요구합니다. Optimizer의 결합 계산·제품 내 이용 범위를 별도 확인합니다. |
| 경쟁 목적 | 약관 2.5는 제3자용 benchmarking/ranking/comparison/model selection 목적 제품에 사전 서면 동의를 요구합니다. 본 제품의 주목적은 Enterprise 토큰 공급망 최적화이므로 제품 설명과 AA 데이터가 차지하는 역할을 그대로 제시해 범위를 확인합니다. 법적 허용을 단정하지 않습니다. |
| 외부 출처 표시 | 약관 5는 외부 차트의 AA 로고, 수치의 source 링크, Derived Data의 출처와 비보증 표시를 구분합니다. 개발 문서의 ‘byline/footer 충분’과 차이가 있어 약관·Order Form을 확인합니다. |
| CritPt 목적 | 약관 2.7은 새로운 학술 연구 또는 향후 공개할 모델 테스트를 허용하고 다른 목적은 사전 동의를 요구합니다. |
| 종료 후 보관 | §11.7은 종료 후 30일 안에 보유 raw 사본을 삭제하도록 합니다. 계약상 보관 권리 없이 AA 원자료를 영구 고정한다고 약속하지 않습니다. 자체 결정 기록·출처 메타와 재현용 raw 자료의 수명을 구분합니다. |

출처: [Data Platform Terms v1.1 §2.3–2.7, §4, §5, §11.7](https://artificialanalysiscdn.com/legal/ProDataPlatformTerms.pdf). 이는 공개 약관 조사이며 개별 계약의 법률 판단이나 승인을 대신하지 않습니다.

상품 페이지는 Free/Pro를 직원 150명 미만, Commercial을 150명 이상으로 제시합니다. 이 수치는 [공식 상품 페이지](https://artificialanalysis.ai/data-api)의 조직 규모 정책입니다. 확인한 PDF에는 `150` 조건이 없습니다. 직원 수 산정 단위·관계사 합산·외주 인원 포함 여부는 공개 근거로 확정하지 못했습니다. 코드가 조직 범위·자료 재배포를 더 좁게 제한한다면 이는 제품의 보수적 정책이며 약관 자체와 구분해서 기록해야 합니다.

## 8. 문서·명세 차이와 미확인 항목

| 발견한 차이 | 구현 판단 |
| --- | --- |
| 상품 페이지에 Math Index, MMLU-Pro, AIME, LiveCodeBench를 소개하지만 현재 Evaluations에 해당 필드가 없습니다. | API 제공으로 약속하지 않습니다. 별도 평가/legacy 페이지 또는 맞춤 제공 여부를 확인합니다. |
| 상품 페이지는 TTFA·전체 응답의 percentiles도 넓게 소개합니다. 스키마는 속도·TTFT 분포와 TTFA·전체 응답 median입니다. | 명세를 계약 초안으로 사용합니다. 요청 DTO에 없는 percentile을 만들지 않습니다. |
| Free 가격 요약과 cache 필드, speech-to-speech 요약과 tau_voice_score가 다릅니다. | 실제 스키마를 기준으로 선택 필드를 수용하고 실응답으로 검증합니다. |
| examples의 Intelligence Index 4.1은 현행 방법론 4.3.2와 다릅니다. | 예시 점수·버전을 최신 데이터로 사용하지 않습니다. |
| Capability Index는 별도 버전이라고 문서가 설명하지만 현재 response에 그 버전 필드가 없습니다. | 방법론 확인일·원본 URL·수집일을 함께 저장합니다. |
| model/provider 동일 slug여도 endpoint_label이 여러 개일 수 있습니다. | 비교 키에 endpoint_label을 포함하고 null을 보존합니다. |
| 일반 언어 가격 통화가 Pricing 스키마 안에 명시되지 않습니다. | 상품의 USD 예시만으로 모든 payload 통화를 확정하지 않습니다. 통화 계약은 실응답·가격 근거에서 보완합니다. |
| availability는 상품 설명에 있지만 uptime/availability 퍼센트 필드는 현재 공개 스키마에 없습니다. | 원시 success로 계산한 자체 관측 지표를 AA 공식 SLA로 표시하지 않습니다. |

모델별 coverage, 실제 field omission, 평가별 갱신일, 지역별 routing, 공급자 가격 계약, 원시 측정 retention, CritPt batch 최대 크기는 공개 명세로 확정하지 못했습니다. 공개 문서만 조사한 결과이며 접근 제약을 우회하지 않습니다.

## 9. Enterprise 데이터 계약과 구현 우선순위 제안

| 우선순위 | 최소 구현 | 연결할 결정·시각화 | 추가 고객 연결 |
| --- | --- | --- | --- |
| 1 | Free 언어 또는 이용 가능한 Pro 언어 snapshot + source/version/tier/수집일/null 보존 | 품질 최소 기준을 통과한 모델의 가격–품질–속도 산점도, 예산별 가능한 토큰 물량 | 없습니다. 업무 유형·토큰량·cache율·품질 기준은 mock 시나리오로 입력합니다. |
| 2 | Pro detail의 평가별 score/token/cost와 산업 index | 업무별 후보 축소, 추론 토큰 확대가 원가에 미치는 영향, 공개 평가 비용 대비 성능 | 없습니다. 고객 업무 합격은 합성 검증 결과로 따로 표시합니다. |
| 3 | Commercial 공급자 detail + 7/30/90일 시계열 | 같은 모델의 공급자 변경, 공급자 집중도와 대체 경로, 비용·지연 trade-off | 없습니다. provider별 계약 조건과 수요·용량 제한은 mock입니다. |
| 4 | 실제 필요한 미디어 modality만 추가 | 단위를 보존한 이미지/음성/영상 비용·품질 비교 | 없습니다. 전 modality를 기본 화면에 한꺼번에 넣을 필요는 없습니다. |
| 5 | 승인된 원시 측정·CritPt 연구 기능 | 장애 관측과 공급자 측정 분포, 자체 평가 연구 | 승인이 있는 연구 기능에서만 외부 요청을 별도로 설계합니다. |

공급망 최적화는 AA 순위 표시만으로 끝나지 않습니다. 제안하는 비교 단위는 업무 수요 → 필요한 품질·문맥·지연 → 후보 모델 → 공급자/endpoint → 토큰 구성과 가격 → 예산·용량·fallback입니다. AA는 외부 후보·가격·성능 근거를 공급하고, Enterprise는 합성 수요와 정책·계약 조건을 결합해 선택 이유를 계산합니다. 추후 실제 고객 연결을 재개하면 사용량·조직 배정·계약 가격·업무 합격 데이터를 각 포트에 연결하면 됩니다.

저장 계약은 원본 모델 ID/slug, 공급자 ID/slug/endpoint_label, modality, prompt_type, window/interval, 단위·척도, metric key/value, null/미제공 상태, intelligence_index_version와 방법론 확인 버전, source_url, fetched_at, served tier, 접근 범위를 보존하도록 제안합니다. 외부 지표·합성 고객 입력·제품 계산 결과를 구분합니다. 권리 확인이 남아도 mock 흐름과 어댑터 계약·UI 구현을 진행할 수 있습니다.

## 9.1 현재 worktree 커넥터와의 차이

아래는 실제 통합 worktree의 소스를 읽고 비교한 결과입니다. 코드·환경 변수·연동 설정은 변경하지 않았습니다.

| 항목 | 현재 구현 | 2026-10-12 공개 명세와 차이 | 후속 개발 범위 |
| --- | --- | --- | --- |
| 활성 Free 경로 | `ArtificialAnalysisFreeConnector`는 `/api/v2/language/models/free?page=...`입니다. | 현재 Free 경로와 일치합니다. `/language/models`를 Free 경로로 쓰지 않습니다. | 기존 Free 수집을 재사용합니다. |
| 교차 확인 경로 | 별도 `ArtificialAnalysisConnector`는 `/api/v2/data/llms/models`입니다. | 현재 31개 공개 명세에 없는 이전 경로입니다. 실제 동작 여부는 호출하지 않았습니다. | 교차 확인 도구를 바꿀 때 경로·페이지·tier DTO를 함께 검토합니다. |
| 지표 | Free 커넥터는 ARTIFICIAL_ANALYSIS_METRICS의 9개 지수만 score로 만듭니다. | FreeEvaluations와 일치합니다. Pro 24개 추가 평가 필드는 수집하지 않습니다. | Pro 수집은 기존 Free DTO에 억지로 넣지 말고 지표 계약·파서 범위를 추가합니다. |
| 지수 버전 | `intelligence_index_version`을 검증하고 payload intelligenceIndexVersion 및 Intelligence score conditions에 보존합니다. | major.minor 보존은 이미 구현했습니다. patch·Capability 버전은 현재 API 필드에 없습니다. | 방법론 확인 정보로 보완합니다. |
| 가격 분모 | price_1m input/output/cache hit/cache write를 sourceValues에 보존합니다. | 현재 FreePricing와 일치합니다. blended 가격은 없습니다. | 계산에 1M 분모를 유지하며 고객 시나리오 토큰 수량과 연결합니다. 이 커넥터 자체는 요금을 계산하지 않습니다. |
| 평가 비용·토큰 | rowSchema와 sourceValues에 IntelligenceIndexCost/TokenCounts가 없습니다. | Free에서 제공하는 total_cost와 cost_per_task.total_cost도 현재 파서에서는 버립니다. Pro token breakdown도 미구현입니다. | 공개 평가 비용을 사용할 때 DTO·수집 증거·표시 단위를 함께 추가합니다. |
| 성능 | sourceValues.performance에 속도/TTFT/TTFA/전체 응답 median 4개만 저장합니다. | Free 중앙값과 일치합니다. Pro 속도·TTFT P5/Q25/Q75/P95는 미구현입니다. | 고객의 한 요청 지연 계산과 공개 집계·분포를 구분해 연결합니다. |
| 페이지 경계 | cursor는 1~9,999이며 응답 페이지/has_more/총 페이지/중복 모델을 검증합니다. | 명세 page 최대는 10,000입니다. 10,000번째 페이지는 현재 정규식에서 거부합니다. | 실제 많은 페이지가 필요할 때 경계와 테스트를 맞춥니다. |
| 조직 scope | 등록된 Free 수집기는 organization scope + model_performance만 허용합니다. 서버 주소 allowlist도 Free 경로만 허용합니다. | 현재 구현의 보수적 보안·제공 정책입니다. 약관 2.3의 공개 attributed chart 허용과 별개입니다. | 조직 내부 raw 보관과 외부 차트 제공을 각각 설계하고 권리별 제공 범위를 확장합니다. |

근거: [Free 파서](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/ingestion/artificial-analysis/free-connector.ts:13), [교차 확인 파서](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/ingestion/artificial-analysis/connector.ts:8), [서버 주소 등록부](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/ingestion/source-registry.ts:90), [조직 scope 조건](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/infrastructure/ingestion/registered-source-connectors.ts:322). Free 테스트가 가격·성능·버전 저장을 다루는 사실은 확인했으나 테스트를 실행하지 않았습니다.

## 10. 검토 결과와 한계

독해 검토에서는 공급자 집계와 개별 공급자, 모델 점수 조회와 CritPt 코드 제출, 공개 평가 비용과 고객 운영 원가를 각각 구분했습니다. 의미 보존 검토에서는 31개 API, 33개 평가 필드, nullable·tier·단위·승인 조건을 보관한 명세와 대조했습니다. 명세 파싱과 operation count assert를 통과했고 모든 명세 path가 공식 문서에 있는지 확인했습니다.

실제 API 데이터 호출·계정 생성·키 발급·계약 권리 확정은 하지 않았습니다. 따라서 실행 시 응답·권한·갱신 주기를 검증해야 합니다. 공개 명세는 변경될 수 있으므로 이 보고서의 기준일과 SHA-256을 함께 사용합니다.
