# 추론 성능·하드웨어·용량 자료 조사

조사 기준일: 2026-10-12. 대상은 ACP Token Supply Chain Optimizer의 개발 단계입니다. 공개 1차 자료와 실제 공개 API 응답을 확인했습니다. 실제 고객 계정·데이터·GPU를 연결하지 않았습니다.

## 1. 판단에 필요한 자료

모델의 품질 기준을 통과한 공급 구성을 먼저 찾고, 그 구성에서 업무량·응답 시간·예산·계약 조건을 함께 만족하는지를 판단해야 합니다. 이 문서의 성능 자료만으로 모델의 업무 품질을 판정할 수는 없습니다. 모델 품질 자료와 `model revision + precision + serving recipe`로 연결하는 방식을 제안합니다.

성능 값은 다음과 같이 구분합니다.

| 구분 | 예시 | 사용 범위 |
|---|---|---|
| 실측 | 조건이 기록된 InferenceX 행, MLPerf 제출 결과, 실행한 부하 시험 | 같은 조건의 후보 비교와 용량의 초기 근거 |
| 공급자 실측 보고 | NVIDIA의 TensorRT-LLM 성능 표 | 재현 조건을 확인한 뒤 교차 검증하는 근거 |
| 제품 사양 | VRAM, HBM 대역폭, NVLink, TDP | 모델 탑재·통신·전력 설계의 제약 조건 |
| 계산 추정 | 가중치 메모리, KV 캐시, 예상 월 처리량 | 후보 제외와 시나리오 탐색. 실측과 별도 표시 |
| 계약 사실 | 예약 칩 수, 지역, 공급 시작일, SLA, 취소 조건 | 실제 구매·확보 가능한 용량. 공개 벤치마크가 대신하지 못함 |

단일 GPU 처리량에 GPU 수를 곱한 값은 구매 가능한 예약 용량이 아닙니다. 여러 GPU가 한 모델을 함께 실행하는 TP·EP·PP 구성과, 독립 복제본을 늘리는 DP 구성을 구분해야 합니다. 또한 부하 분포·지연 기준·장애 예비분·배포 시간·계약상 공급 가능량을 확인해야 합니다. 아래의 계산과 제품 연결은 조사 결과를 바탕으로 한 설계 제안입니다.

## 2. InferenceX의 데이터 경로와 권리

공식 벤치마크 저장소 [SemiAnalysisAI/InferenceX](https://github.com/SemiAnalysisAI/InferenceX)는 Apache-2.0입니다. 별도 대시보드 저장소 [InferenceX-app](https://github.com/SemiAnalysisAI/InferenceX-app)은 GPL-3.0입니다. 앱 코드를 복사하지 않고 공개 데이터 인터페이스를 사용합니다. 데이터 재배포 권리는 앱 라이선스만으로 확정하지 않습니다.

[공식 소개](https://inferencex.semianalysis.com/about)는 자체 분석을 위한 데이터 이용과 차트 CSV 내보내기를 안내합니다. 실행 로그·요청 지연·토큰 수·칩 전력 자료는 GitHub Actions 실행과 연결하며, 보관 기간은 90일이라고 설명합니다. 장기 보관용 DB 릴리스도 안내합니다. 다만 소개의 공개 이용 안내와 개별 덤프·API 데이터의 명시적 재배포 라이선스는 별도로 기록합니다. 개발 분석에 이용하되, 제품에 원자료를 재배포할 때에는 그 자료의 권리 문서를 확인해야 합니다.

[API 문서](https://inferencex.semianalysis.com/api)와 [OpenAPI JSON](https://inferencex.semianalysis.com/api/openapi.json)을 확인했습니다. 공개 읽기 API는 인증 없이 JSON을 반환합니다. `availability`로 사용 가능한 조건을 찾고 `benchmarks`로 실측 행을 가져올 수 있습니다. `date`는 지정일 이전의 최신 자료를 뜻하며, 해당 날짜만 조회하려면 `exact=true`를 사용합니다. 조회일과 실제 측정일은 다를 수 있습니다.

실측 행의 주요 필드는 모델·하드웨어·엔진·정밀도·speculative 방식·prefill/decode 병렬도·물리 칩 수·ISL/OSL·동시 처리 수·이미지·측정일·실행 URL입니다. 지연은 초 단위입니다. 출력·입력·합계 처리량을 분리합니다. `p99_itl`은 토큰 간 지연이고 `p99_tpot`는 요청별 출력 토큰당 시간입니다. 둘을 같은 값으로 취급하지 않습니다. `*_per_gpu`라는 기존 이름은 TPU를 포함한 물리 칩당 처리량입니다. 집계형 실행에서 prefill/decode 칩 수가 중복될 수 있으므로 분리형 실행 여부를 보고 실제 칩 수를 계산합니다. [스키마](https://inferencex.semianalysis.com/api/openapi.json)

전력 조회는 `powerValid=strictV2`를 사용합니다. 이는 `power_valid=1`과 `power_metric_schema_version=2`를 요구합니다. 버전 2에서 접두사가 없는 joules 값은 전체 배포의 GPU 에너지입니다. 칩당 평균 전력·배포 전체 GPU 전력·시설 전력을 구분합니다. 전력 값이 없는 행도 일반 성능 비교에서는 유지합니다. `view=calculator`는 측정 전력 값을 제외하므로 전력 분석에 사용하지 않습니다. [전력 계약](https://inferencex.semianalysis.com/api/openapi.json)

### 실제 조회 확인

2026-10-12 공개 API에서 다음 응답을 받았습니다. 이 수치는 조사 시점의 응답이며 앞으로 변할 수 있습니다.

| 조회 | 확인 결과 |
|---|---|
| [availability](https://inferencex.semianalysis.com/api/v1/availability) | 조건·날짜 조합 6,832행. 날짜 범위 2025-09-29~2026-10-12. `single_turn`, `agentic_traces` 포함 |
| [DeepSeek-R1-0528 as-of 조회](https://inferencex.semianalysis.com/api/v1/benchmarks?model=DeepSeek-R1-0528&date=2026-10-12) | 1,310행. 날짜가 다른 과거 최신 곡선도 포함하므로 10월 12일 당일 측정 수로 해석하지 않음 |
| [같은 모델의 strictV2 전력 조회](https://inferencex.semianalysis.com/api/v1/benchmarks?model=DeepSeek-R1-0528&date=2026-10-12&powerValid=strictV2) | 19행. B200·H200·MI325X. 전체 하드웨어나 모든 길이 조건의 전력 자료를 대표하지 않음 |
| [공개 릴리스 목록](https://api.github.com/repos/SemiAnalysisAI/InferenceX-app/releases?per_page=3) | `db-dump/2026-09-28`, zstd 분할 파일 17개와 SHA256SUMS. 합계 약 33.7GB. 안내의 주간 주기와 실제 최신 공개일을 구분 |

19행의 선택 필드는 [측정 CSV](02-inference-hardware-measured-sample.csv)에 보관했습니다. 수집 시각은 `2026-10-12T14:13:38.2094951Z`입니다. 원본 전체 JSON·telemetry·workers를 보관한 번들은 아니므로 완전한 원본 증거로 취급하지 않습니다. CSV에는 요청 URL, 측정일, 실행 URL과 recipe fingerprint를 포함했습니다. 빈 셀은 원응답에 해당 필드가 없다는 뜻이며 0으로 채우지 않았습니다.

예를 들어 행 `441399`는 2026-09-10의 MI325X·SGLang FP8, ISL 8,192/OSL 1,024, 동시 처리 수 4, TP 8의 결과입니다. 출력은 칩당 24.911토큰/초, P99 TTFT는 2.170초, P99 ITL은 17.010ms이며 전체 GPU 평균 전력은 4,540.93W입니다. prefill/decode 칩 수가 모두 8이어도 `disagg=false`이므로 16개로 더하지 않습니다. 이 값은 해당 8칩 구성의 측정 결과이며 MI325X 하나에서 같은 모델을 실행할 수 있다는 뜻이 아닙니다. [측정 실행](https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34429203486/attempts/1)

### AgentX 자료의 추가 가치

[날짜가 고정된 CC Traces Weka 062126](https://huggingface.co/datasets/semianalysisai/cc-traces-weka-062126)은 Apache-2.0, JSON, 393개 대화입니다. 요청별 시각·입출력 길이·64토큰 KV 블록 hash와 하위 에이전트 구조를 제공합니다. `in`은 진짜 tokenizer 토큰 수가 아니라 블록 수×64이며 긴 문맥에서 과대 계수한 사례를 제거했다고 명시합니다. 따라서 청구 토큰과 같은 값으로 사용하지 않습니다. 업무 의미·정답 품질을 평가하는 데이터도 아닙니다.

[AgentX 설명](https://inferencex.semianalysis.com/about)은 합성 프롬프트로 기록된 길이·공유 prefix·대화 간 대기·하위 에이전트 구조를 재현한다고 설명합니다. `concurrency`는 동시에 살아 있는 세션 트리 수입니다. HTTP 요청 수와 다를 수 있습니다. 같은 업무를 비교하려면 날짜가 고정된 corpus·seed·context 제한·시나리오 유효성·라우팅을 보존해야 합니다. 이 자료를 고객 실측으로 표시하지 않고, 고객 데이터 연결 없이 캐시·장문·에이전트 부하를 시험하는 공개 부하 모형으로 사용할 수 있습니다.

## 3. 수집 후보 21개

P0는 개발 시연에 먼저 사용할 자료, P1은 비교·실험 확장, P2는 계약·시설 의사결정의 보강입니다. 공개 파일이라고 해서 모든 원자료의 무제한 재배포를 뜻하지 않습니다. 도구의 소프트웨어 라이선스와 도구로 생성한 데이터·입력 데이터의 권리도 구분합니다.

| ID·구체 자료 | 접근·형식 | 필드·단위·세분성 | 갱신·권리 | 의사결정 용도·한계 | 우선 |
|---|---|---|---|---|---|
| H01 [InferenceX availability](https://inferencex.semianalysis.com/api/v1/availability) | 무인증 공개 GET JSON | 모델·GPU·엔진·정밀도·길이·날짜·종류별 조합 | 실행 결과에 따라 변화. API 데이터 별도 재배포 조항 미확인 | 실제 자료가 존재하는 조건을 찾음. 성능 측정 행 수가 아님 | P0 |
| H02 [InferenceX benchmark rows](https://inferencex.semianalysis.com/api/openapi.json) | 무인증 GET JSON, 차트 CSV | TP/EP·칩 수·동시 처리 수·TTFT/ITL/TPOT percentile·tok/s·측정일 | 모델/엔진 변경 때 재실행. 데이터 권리 별도 확인 | 비용-SLO 곡선. 최신이라고 모두 같은 날짜인 것은 아님 | P0 |
| H03 [InferenceX DB dump 2026-09-28](https://github.com/SemiAnalysisAI/InferenceX-app/releases/tag/db-dump%2F2026-09-28) | 공개 release 파일, 17개 `dump.zst.partXX`, checksum | DB 전체 역사 자료. 스키마 버전 확인 필요 | 실제 공개일 고정. 덤프 전용 라이선스 미확인 | 장기 재분석. 약 33.7GB·DB 복원 필요. 개발에는 부분 API 고정본 권고 | P1 |
| H04 [InferenceX Actions 실행 자료](https://github.com/SemiAnalysisAI/InferenceX/actions) | 실행 로그·다운로드 artifact; 다운로드에 GitHub 인증이 필요할 수 있음 | 이미지·명령·하드웨어·요청 지연·칩 telemetry·평가 자료 | 소개 기준 90일. 벤치마크 repo Apache-2.0, 입력 모델/자료는 별도 | 재현·이상값 조사. artifact 만료 전에 근거 보관 | P0 |
| H05 [CC Traces Weka 062126](https://huggingface.co/datasets/semianalysisai/cc-traces-weka-062126) | HF 공개 JSON/자동 Parquet·Viewer API | 393개 대화, turn/subagent, 시각, block hash, in/out | 날짜 고정. 명시 Apache-2.0 | 에이전트 prefix·burst 시험. hash-derived 길이를 청구량으로 쓰지 않음 | P0 |
| H06 [CC Traces Weka 062126 256K](https://inferencex.semianalysis.com/api/v1/datasets) | registry의 HF URL·metadata API | context 제한 variant·conversation count·캐시 summary | registry에 Apache-2.0. full과 variant를 구분 | 제한된 문맥 서버의 시연. 제거된 요청 때문에 full과 직접 성능 비교 금지 | P1 |
| H07 [MLPerf Inference v6.1 summary.csv](https://github.com/mlcommons/inference_results_v6.1/blob/main/summary.csv) | 공개 CSV·JSON·XLSX | 시스템·모델·scenario·Result·Units·품질·nodes·총 accelerator·framework·has_power | 릴리스 단위, repo Apache-2.0; 모델/데이터 별도 권리 | 검증된 시스템 단위 비교. Offline과 Server·Open과 Closed 분리 | P0 |
| H08 [MLPerf v6.1 closed 결과 폴더](https://github.com/mlcommons/inference_results_v6.1/tree/main/closed) | 시스템 JSON·performance/accuracy/compliance 로그 | 시스템 SKU·명령·정확도·실행 유효성·지연 조건 | 제출 고정, repo Apache-2.0 | summary를 원로그로 검증. 다른 업무의 SLO 충족으로 확대하지 않음 | P1 |
| H09 [MLPerf Power 측정 절차와 제출 전력 자료](https://docs.mlcommons.org/inference/power/) | 공개 절차·power 포함 제출 로그 | 분석기·SUT·측정창·전력 로그·loadgen 정렬 | 제출 단위. PTDaemon 이용은 EULA/접근 절차 필요 | 시스템 전력 근거. 측정 실행만 사용하며 `design_power_watts`는 실측 아님 | P1 |
| H10 [vLLM Performance Dashboard artifacts](https://docs.vllm.ai/en/latest/benchmarking/dashboard/) | Buildkite/PyTorch CI JSON·MD artifact | 모델·GPU·TP/PP·동시 처리 수·output throughput·median/P99 TTFT/TPOT | 공식 문서의 continuous 경로는 4시간 주기. 코드/입력 권리 별도 | 엔진 회귀·SLO 통과 동시 처리 수 비교. 고객 workload와 동일하지 않음 | P0 |
| H11 [vLLM bench serve](https://docs.vllm.ai/en/latest/api/vllm/benchmarks/serve/) | 설치된 엔진에서 실행하는 공개 도구, JSON 결과 | RPS·goodput·실패·input/output·TTFT/TPOT/ITL/E2E | 실행 버전 고정. vLLM/입력 데이터 권리 별도 확인 | 합성 업무 부하별 SLO 만족 처리량 생성. 도구 자체는 측정 데이터가 아님 | P0 |
| H12 [SGLang bench_serving 공식 문서](https://github.com/sgl-project/sglang/blob/main/docs/docs/developer_guide/bench_serving.mdx) | 공개 CLI·결과 파일 | lengths·concurrency·지연·throughput·shared-prefix 조건 | 엔진 commit 고정. repo/입력 권리 별도 | 엔진별 동일 조건 시험. embedding은 decode TTFT/TPOT가 없음 | P1 |
| H13 [TensorRT-LLM Performance Overview](https://nvidia.github.io/TensorRT-LLM/performance/perf-overview.html) | 공개 HTML 측정 표·재현 명령 | GPU variant·TP·ISL/OSL·출력 tok/s·quantized model | 엔진 버전별 표. 데이터 재배포 조항 별도 미확인 | 공급자 실측의 교차 검증. 무한 입력률의 포화 처리량은 대화 SLO 용량 아님 | P0 |
| H14 [TensorRT-LLM benchmarking](https://nvidia.github.io/TensorRT-LLM/developer-guide/perf-benchmarking.html) | `trtllm-bench`, dataset/명령/출력 | request throughput·TTFT·TPOT·latency·parallelism | 실행 버전 고정. 엔진/모델/자료 권리 별도 | 구성별 재현. 외부 네트워크·계약 availability 포함 안 됨 | P1 |
| H15 [AIPerf profile export schema](https://docs.nvidia.com/aiperf/reference/json-export-schema) | JSON summary·CSV·요청 JSONL·telemetry | percentile·실패·configuration/provenance·GPU별 계측 | schema version과 실행 버전 고정. AIPerf Apache-2.0, 입력 권리 별도 | 엔진과 API endpoint를 같은 측정 형식으로 비교 | P0 |
| H16 [NVIDIA H200 SKU 사양](https://www.nvidia.com/en-gb/data-center/h200/) | 공개 제품 표 | 141GB HBM3e·4.8TB/s, SXM/NVL의 전력·interconnect | 제품 개정 단위. 제품 문서 권리 적용 | 메모리·토폴로지 제약. peak bandwidth와 tok/s를 동일시하지 않음 | P0 |
| H17 [NVIDIA MIG 지원·profile 표](https://docs.nvidia.com/datacenter/tesla/mig-user-guide/supported-gpus.html) | 공개 문서·GPU instance profile | 제품·메모리·SM fraction·instance 수 | driver/제품별 변화. NVIDIA 문서 권리 적용 | 공유 GPU의 격리·탑재 판단. full-GPU 성능을 fraction대로 나누면 안 됨 | P1 |
| H18 [AMD MI355X 제품 brief](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/product-briefs/amd-instinct-mi355x-gpu-brochure.pdf) 및 [ROCm 사양](https://rocmdocs.amd.com/en/latest/reference/gpu-arch/mi350.html) | 공개 PDF·HTML | 288GB HBM3E·8TB/s peak·CDNA4·interconnect | 제품/ROCm 버전별. 문서 권리 적용 | AMD 탑재·엔진 호환 후보. 제품 수치는 실측 대역폭이 아님 | P0 |
| H19 [Qwen3-32B config/model card](https://huggingface.co/Qwen/Qwen3-32B/blob/817577ec4edcf5edf303ad459b566514e9ce6339/config.json) | 공개 config/tokenizer/weight index·HF API | layers·KV heads·head_dim·context·dtype·모델 라이선스 | revision 고정. Qwen3-32B 카드 Apache-2.0 | 메모리 초기 추정·tokenizer 연결. 활성 파라미터만으로 MoE 총 가중치를 계산하지 않음 | P0 |
| H20 [NVIDIA NCCL Tests](https://github.com/NVIDIA/nccl-tests) | 공개 도구 출력·실행 기록 | ranks·message bytes·collective time·algbw/busbw·정합성 | hardware/NCCL commit별. 도구 repo 라이선스 확인 | TP/EP 통신 병목 검증. collective 측정은 추론 처리량 자체가 아님 | P1 |
| H21 [NVIDIA DCGM field IDs](https://docs.nvidia.com/datacenter/dcgm/latest/dcgm-api/dcgm-api-field-ids.html) | 계측 API·exporter 시계열 | W·mJ·온도·메모리·ECC/XID·PCIe/NVLink | 계측 버전/장치별. 고객 연결은 보류, 개발 fixture 가능 | 실측 전력·장애 근거. 단기 오류 건수는 MTBF나 계약 SLA가 아님 | P1 |

추가로 [SPECpower_ssj2008 공개 결과](https://www.spec.org/power_ssj2008/results/)는 서버의 idle·여러 부하 수준 전력 자료를 제공합니다. CPU 기반 Java 업무의 전력 곡선이므로 LLM GPU 전력이나 tokens/J로 변환하지 않습니다. P2로 두고 호스트 고정 전력 가정을 보강할 때만 사용합니다. SPEC 도구 이용권과 공개 결과 이용 조건을 구분해야 합니다.

유료·라이선스 자료도 범위에 포함합니다. [SemiAnalysis의 기관 API·모델·자문](https://semianalysis.com/)과 [ClusterMAX 평가 기준](https://clustermax.semianalysis.com/criteria)은 공급자 네트워크·운영 품질을 보강할 후보입니다. 공개 자료만으로 유료 feed의 field schema·가격·상업 재배포 범위를 확인하지 못했습니다. 구매 여부와 무관하게 공개 자료로 시연을 진행하고, 계약 시 데이터 제공 범위·업데이트·embedding/파생값·화면 노출·보관·재배포 조건을 확인합니다. 공개 등급을 장애 확률 숫자로 변환하지 않습니다.

## 4. 하드웨어 사양에서 실행 가능성으로 연결

### 메모리 초기 추정

일반적인 decoder attention의 초기 계산식은 다음과 같습니다. 이는 필터용 추정식이며 엔진의 실제 메모리 측정을 대신하지 않습니다.

`대략의 가중치 bytes = 저장한 전체 파라미터 수 × 저장 dtype bytes + scale/metadata`

`대략의 KV bytes = 2 × layers × KV heads × head_dim × cache dtype bytes × 보관 중인 token 수`

가중치·KV·activation·workspace·CUDA graph·통신 buffer·메모리 여유를 함께 봅니다. TP마다 모든 항목이 균등하게 나뉜다는 가정도 피합니다. MLA, sliding window, hybrid attention/SSM, KV 압축, shared prefix는 다른 계산이 필요합니다. 공개 모델 config와 엔진 로그를 연결하는 이유입니다. [KV cache 전략](https://huggingface.co/docs/transformers/v4.50.0/kv_cache)

검산 예로 Qwen3-32B 공개 config는 layers 64, KV heads 8, head_dim 128, BF16입니다. 일반 KV가 BF16이라고 가정하면 토큰당 `2×64×8×128×2 = 262,144 bytes`입니다. 공유가 없는 8,192토큰 세션 하나는 KV 약 2GiB, 32개는 약 64GiB입니다. 가중치와 workspace는 별도입니다. 이름의 32B를 정확한 저장 파라미터 수로 쓰거나 이 계산으로 GPU 탑재를 확정하지 않습니다. [고정 revision config](https://huggingface.co/Qwen/Qwen3-32B/blob/817577ec4edcf5edf303ad459b566514e9ce6339/config.json)

GPU는 H100/H200 같은 이름만 저장하지 않고 `board/SXM/NVL variant + usable VRAM + interconnect + power limit + driver + host + network`까지 보존합니다. 예를 들어 TensorRT-LLM 표는 B200 180GB와 GB200 192GB를 구분합니다. 제품군 이름만으로 메모리·전력·처리량을 합치면 다른 시스템을 같은 후보로 만들게 됩니다. [측정 하드웨어 표](https://nvidia.github.io/TensorRT-LLM/performance/perf-overview.html)

### 통신·네트워크·스토리지

TP는 GPU 간 동기화, EP는 전문가 간 전달, PP는 단계 간 전달, prefill/decode 분리는 KV 전송 비용이 생깁니다. GPU 수 외에 topology·NVLink/NVSwitch·PCIe·NIC 수와 속도·RDMA·oversubscription·collective 종류·message size를 조건으로 기록합니다. [NCCL Tests](https://github.com/NVIDIA/nccl-tests)의 algbw/busbw는 네트워크 검증 근거입니다. 이를 곧바로 토큰 처리량으로 환산하지 않습니다.

스토리지는 cold model loading·복제본 시작·checkpoint 접근·KV offload/복구에서 영향을 줍니다. steady-state GPU resident 결과와 cold-start를 구분합니다. offload 후보는 GPU·host RAM·스토리지/네트워크 IO·cache hit·재사용 거리·eviction·동시 복구를 함께 시험해야 합니다. [SGLang HiCache runtime storage](https://sgl-project.github.io/advanced_features/hicache_storage_runtime_attach_detach.html)는 backend별 구성이 달라질 수 있음을 보여줍니다. 계층형 캐시 옵션이 있다는 사실만으로 지연이 개선된다고 판정하지 않습니다.

## 5. 소프트웨어 최적화의 비교 조건

| 변경 | 기록할 조건 | 판정 기준 |
|---|---|---|
| continuous batching / scheduler | 최대 batched tokens·동시 처리 수·request arrival·prefill chunk·queue | 처리량 증가와 P99 TTFT/ITL 악화를 함께 확인 |
| prefix caching | tokenizer/template·공유 prefix 길이·cold/warm·cache hit·eviction·routing | prefill 절감. 생성 구간의 속도가 같은 비율로 개선된다고 계산하지 않음 |
| speculative/MTP | draft/MTP revision·추가 메모리·acceptance·batch·출력 길이·target 품질 | 같은 부하의 E2E/goodput로 비교. 공개 speedup 비율을 고정 할인율처럼 적용하지 않음 |
| weight quantization | weights revision·형식·bit·scale·calibration corpus·kernel | 해당 정밀도의 업무 품질 통과 여부와 메모리/속도를 동시에 확인 |
| KV quantization/offload | cache dtype·scale/calibration·head/layer별 방식·host/storage | 장문 품질과 TTFT/ITL/메모리 실측. weight dtype와 별도 저장 |
| multi-replica routing | prefix/session routing·affinity·불균형·실패 복구 | 캐시 재사용과 전체 pool goodput. 한 worker의 peak를 전체 용량으로 확대하지 않음 |

[vLLM prefix cache 문서](https://docs.vllm.ai/en/latest/features/automatic_prefix_caching/)는 재사용이 prefill을 줄이며 decode 자체를 줄이지 않는다고 설명합니다. [speculative decoding](https://docs.vllm.ai/en/latest/features/speculative_decoding/)과 [speculative sampling 원논문](https://arxiv.org/abs/2302.01318)의 결과는 구현·draft·부하 조건과 함께 사용합니다. [FP8 KV 문서](https://docs.vllm.ai/en/latest/features/quantization/quantized_kvcache/)는 기본 scale과 calibration 방식, 지원 backend를 구분합니다. 정밀도별 결과는 같은 모델 이름이라도 별도 품질 후보입니다.

### 전력·에너지

GPU TDP와 power limit는 장치 설계·설정 값입니다. 실제 workload 평균 전력이나 시설 에너지가 아닙니다. [DCGM](https://docs.nvidia.com/datacenter/dcgm/latest/dcgm-api/dcgm-api-field-ids.html)은 장치 W·driver reload 이후의 누적 mJ·온도·power/thermal violation 등을 제공합니다. 측정 시작/종료와 장치 수를 맞춰 에너지 차이를 계산해야 합니다. 일부 계측은 샘플링·평활·장치 지원 차이가 있습니다.

GPU 에너지에 host·NIC·storage·냉각 전력이 자동으로 포함되지는 않습니다. 시설 에너지 비용을 추정할 때 GPU telemetry에 전기 단가를 곱한 값은 GPU 부분 비용으로 표시합니다. 시설 전력은 가능하면 wall/rack meter로 측정하고, 그렇지 않으면 host·network·PUE 가정과 중복 포함 여부를 기록합니다. [MLPerf Power](https://docs.mlcommons.org/inference/power/)는 SUT 전원을 분석기에 연결한 측정을 안내합니다. 지역 전력 요금·피크 요금·전압·계약 조건은 별도 전력비 조사와 연결합니다.

`출력 에너지/토큰`은 전체 GPU 에너지를 출력 토큰으로 나눈 값일 수 있습니다. prefill 에너지까지 포함한 분모 선택이므로 출력 단계만의 에너지와 같지 않습니다. 입력·출력·전체·성공 요청당 분모를 명시합니다.

## 6. 제품의 비교·계획 그래프에 연결

| 화면/판단 | 입력과 계산 제안 | 반드시 표시할 제약 |
|---|---|---|
| 비용-SLO Pareto | 같은 품질·length/trace·hardware recipe에서 비용/성공 업무와 P99 TTFT/ITL 또는 완료 시간을 비교 | 품질 미검증 점은 확정 후보에서 제외. 서로 다른 업무를 한 순위로 합치지 않음 |
| 수요-용량 가능성 | 시간대별 arrivals/길이/burst와 같은 조건의 SLO goodput, 물리 칩·replica·계약 공급량 연결 | 공개 peak·추정 용량·계약 확보량을 별도 표시 |
| GPU 구성 비교 | VRAM 여유·모델/캐시 탑재·병렬도·네트워크·재현 측정 | full GPU/MIG·single-node/multi-node·SXM/PCIe를 구분 |
| 운영 신뢰성 | 실패율·timeout·context overflow·시험 유효성·telemetry·실행 반복 결과·공급자 SLA | benchmark 실패와 공급자 장기 availability는 다름 |
| 예산/계약 조달안 | API·시간 임대·예약·직접 운영 후보에 같은 업무 품질/SLO 조건 적용 | 약정·최소 구매·리드타임·계약 수량·통화·단가 유효일 필요 |

용량의 초기 상한은 `SLO를 만족한 실측 requests/s × 서비스 가능 초 × 검증한 복제본 수`로 탐색할 수 있습니다. 그 뒤 burst·장애·여유·배포 시간을 반영합니다. 여유 계수는 근거 없는 고정 70% 같은 기본값으로 확정하지 않고, 시연 가정/측정 근거를 구분합니다. 평균 입출력 토큰만 있는 경우 길이 분포와 작업 혼합이 빠져 있음을 표시합니다. raw request 기록이 없으면 aggregate percentile만으로 정확한 goodput을 복원할 수 없습니다.

성능 비교의 최소 키는 다음을 제안합니다.

`model/revision + quality_evaluation + precision/quantization + tokenizer/template + engine/image + GPU variant/count + TP/EP/PP/DP + topology + workload/corpus/revision + lengths/distribution + concurrency/arrival + cache/cold_warm + speculative/offload + SLO + measurement_date + source_id`

출처 ID를 보존한 채 최신 조회 결과와 고정 snapshot을 구분합니다. p50·p90·p99를 없는 값에서 추정하지 않으며, 0과 누락을 분리합니다. source_date·retrieved_at·recipe version·license 상태도 원자료와 함께 저장하는 방식을 제안합니다.

## 7. 개발 단계의 최소 적용 순서와 남은 확인

1. InferenceX availability와 필요한 모델의 조건별 행을 고정합니다. latency/throughput은 전력 유무와 무관하게 저장하고, 검증 전력은 별도 필터로 선택합니다.
2. MLPerf summary의 품질·scenario·Units·시스템 수·버전을 가져와 독립 비교 근거를 연결합니다. summary의 `has_power`, `inferred`, `design_power_watts`를 실측 전력으로 오인하지 않습니다.
3. 공개 model config와 GPU 사양으로 탑재 불가능한 후보를 제외합니다. 가능한 후보의 실제 엔진 측정이 없으면 추정으로 표시합니다.
4. 고객 데이터 대신 길이·동시 처리 수·SLO가 명시된 합성 업무 3~4종과 날짜 고정 AgentX corpus를 사용합니다. 공개 workload를 고객 사용량·품질로 표시하지 않습니다.
5. prototype의 Pareto·수요 용량·구성 비교에 source/date/조건을 함께 표시합니다. 실제 예약·고객 실측·계약 체결은 별도 상태로 유지합니다.

이번 조사에서는 live API·MLPerf CSV header·공개 모델 config·라이선스 표시를 확인했고, 선택한 strictV2 19행을 CSV로 보관했습니다. CSV의 행 수·빈 값·단위·출처 필드를 점검했습니다. 실제 GPU 부하 시험, 고객 데이터 수집, 유료 데이터 구매, 전체 DB 덤프 복원과 원시 artifact 검증은 수행하지 않았습니다. 따라서 공개 결과의 적용 가능성을 판단할 자료는 갖췄지만 특정 고객의 운영 용량·장애 확률·절감 성과를 확정하지는 않습니다.
