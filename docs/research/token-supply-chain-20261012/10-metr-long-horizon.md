# METR의 장기 작업 지표와 ACP 활용 판단

조사일은 **2026-10-12**입니다. METR 공식 사이트·저장소·연구 논문을 중심으로 확인했습니다. 이 문서는 연구와 기능 후보이며 제품 구현·고객 데이터 연결·업무 합격 검증을 수행한 기록이 아닙니다. 일반 품질·RAG·코딩·도구 평가원은 [06-quality-workload.md](06-quality-workload.md)를 함께 봅니다.

## 1. 활용 판단

**METR 시간 지평을 외부 후보 선정과 검증 설계에 활용하는 것은 타당합니다.** 고객 업무의 처리 시간·성공 확률·공수 절감·노동 대체율에 직접 넣는 것은 타당하지 않습니다. ACP의 판단 단위는 `업무 + 모델 버전 + 실행 도구/흐름 + 자원 예산 + 수락 기준`이어야 합니다.

최신 확인에서 중요한 조건은 다음과 같습니다.

- METR 시간 지평 페이지는 **2026-09-08부터 적극적인 갱신을 중단**했다고 표시합니다. 현재 선택은 TH1.0/TH1.1과 **50%/80% 성공 수준**입니다. 페이지는 **16시간 초과 측정의 신뢰성 제한**도 표시합니다. [현재 공식 페이지](https://metr.org/time-horizons/)
- 공식 정적 YAML은 현재도 공개 GET이 가능합니다. 결과·과제별 결과·분석 코드의 갱신 시점이 같지는 않습니다. 공개 GET 성공이 최신 모델을 빠짐없이 평가한다는 뜻은 아닙니다. [현재 결과 YAML](https://metr.org/assets/benchmark_results_1_1.yaml), [과제별 YAML](https://metr.org/assets/task_results_1_1.yaml)
- 현재 시간 지평 논문은 **arXiv v4, 2026-07-10**입니다. 과거 v2와 제목·그림·분석·권리 표기를 혼용하지 않습니다. [현재 논문 기록](https://arxiv.org/abs/2503.14499)
- 2026-07-21 METR는 **Expenditure Horizon**을 제안했습니다. 같은 예산으로 얻는 인간·에이전트의 성과 곡선이 만나는 지점입니다. ACP의 추가 예산 판단에 참고할 수 있으나 예비 NanoGPT 연구의 금액을 고객 업무에 옮기지는 않습니다. [공식 연구](https://metr.org/blog/2026-07-21-expenditure-horizon/)
- `eval-analysis-public` README는 LICENSE를 참조하지만 조사한 고정 revision의 root에는 그 파일이 없고 GET은 404입니다. 이 분석 코드·원시 결과를 **MIT라고 확정할 수 없습니다.** 별도 HCAST·RE-Bench 저장소의 MIT를 여기에 확대하지 않습니다. [분석 저장소](https://github.com/METR/eval-analysis-public), [고정 tree](https://api.github.com/repos/METR/eval-analysis-public/git/trees/52cb829c7a2efb2d659285c4b1768d191d97f8d2?recursive=1)

**제안:** ACP의 공개 분석에는 지표의 의미·버전·CI·제약·출처를 먼저 추가합니다. 고객 검증 전에는 `외부 벤치마크 참고`, `합성 시연`, `실측 보정 전`을 구분합니다. 모델 순위가 없는 경우 ‘능력 부족’ 대신 ‘측정 자료 없음’으로 표시합니다.

## 2. 시간 지평이 측정하는 것

시간 지평의 x축은 **전문가가 해당 과제를 성공적으로 끝내는 데 필요한 시간**입니다. 모델이 실제로 실행된 시간은 다른 값입니다. METR는 과제의 인간 소요시간과 에이전트 성공/실패를 연결해 logistic 곡선을 맞춥니다. 그 곡선이 성공 수준 50% 또는 80%에 도달하는 인간 과제 길이가 p50 또는 p80입니다. [현재 방법론 논문](https://arxiv.org/html/2503.14499v4)

| 용어 | 뜻 | ACP에서의 표시 제안 |
| --- | --- | --- |
| p50 time horizon | 해당 평가 분포의 곡선이 성공 50%를 예측하는 **인간 기준 과제 길이** | `외부 과제 길이, 전문가 기준, 50% 성공` |
| p80 time horizon | 같은 방식으로 성공 80%를 예측하는 인간 과제 길이 | `외부 과제 길이, 전문가 기준, 80% 성공` |
| horizon confidence interval | 표본·적합에 따른 지평 추정의 불확실성 | CI 수준·방법·원본 버전 함께 표시 |
| task success rate | 고정 과제의 여러 실행에서 성공한 비율 | 성공 수/실행 수와 수락 기준 표시 |
| agent wall time | 에이전트 실행의 실제 경과 시간 | 처리 시간/timeout용 별도 축 |
| human active time | 고객 담당자의 실제 수행·검토 시간 | 공수 비교용 별도 축 |
| end-to-end time | 요청부터 최종 수락까지 걸린 시간 | 업무 SLO용 별도 축 |

**제안:** p50를 latency의 50백분위수와 같은 필드에 저장하지 않습니다. 같은 `p50` 이름이라도 여기서는 성공 수준이며 latency는 시간 분포의 분위수입니다. API·차트 축·내보내기에 `success_threshold`와 `latency_percentile`을 분리합니다.

METR의 인간 baseline은 익숙한 사내 담당자의 평소 속도와 같지 않습니다. 과제 배경이 적은 전문가의 수행 시간을 사용하는 경우가 많으며 일부 시간은 실측이 아니라 추정입니다. 현재 TH1.1 발표는 8시간 이상 과제 31개 중 실제 인간 baseline을 측정한 것은 5개라고 설명합니다. [TH1.1 발표](https://metr.org/blog/2026-1-29-time-horizon-1-1/)

따라서 ‘p50가 2시간’은 특정 고객의 2시간 업무를 절반의 확률로 처리한다는 뜻이 아닙니다. 업무 도메인·사전 맥락·수락 기준이 다르면 별도 보정이 필요합니다. 같은 시간 등급 안에서도 과제별 실패 패턴이 다릅니다. **제안:** 평균 지평보다 어떤 과제군에서 실패하는지와 반복 결과를 함께 봅니다.

## 3. 버전·표본·불확실성

### 3.1 TH1.0과 TH1.1

[2026-01-29 발표](https://metr.org/blog/2026-1-29-time-horizon-1-1/)에서 TH1.1은 과제를 170개에서 228개로 늘리고, 73개를 추가·15개를 제거·53개를 수정했습니다. 평가 인프라는 Vivaria에서 Inspect로 전환했습니다. 과제 구성과 scaffold 변화도 결과에 영향을 주므로 두 버전을 이어 붙여 같은 표본의 성능 변화라고 설명하면 안 됩니다.

**제안:** 비교 화면은 같은 suite·모델 ID·설정에서만 직접 차이를 계산합니다. 다른 조건은 ‘비교 조건 다름’으로 표시하고 point estimate를 단일 순위로 강제하지 않습니다. 과제/평가 버전 수정은 가격 변경과 별개의 사건으로 관리합니다.

### 3.2 CI의 의미

현재 v4 논문은 **95% hierarchical bootstrap CI**를 설명합니다. 과제군→과제→실행의 세 층을 다시 뽑아 불확실성을 계산합니다. 이것은 개별 고객 업무를 95% 확률로 성공한다는 뜻이 아닙니다. 논문 분석은 **10,000 bootstrap samples**를 명시하지만 조사한 TH1.1 공개 pipeline `params.yaml`은 **1,000**을 명시합니다. 논문·공개 pipeline·사이트 산출물을 동일 설정이라고 단정하지 않습니다. [논문 방법론](https://arxiv.org/html/2503.14499v4), [고정 pipeline 설정](https://raw.githubusercontent.com/METR/eval-analysis-public/52cb829c7a2efb2d659285c4b1768d191d97f8d2/reports/time-horizon-1-1/params.yaml)

공식 YAML은 `estimate, ci_low, ci_high`를 제공하지만 그 값 안에 `ci_level`이 별도 필드로 들어 있지는 않습니다. **제안:** 원본 필드와 문서에서 확인한 CI 계약을 나눠 저장하고, 문서 revision을 남깁니다. 현재 사이트의 과제별 logistic 곡선은 bootstrap 구간을 그리지 않는다고 별도 설명합니다. 차트의 모든 곡선에 CI가 있다고 쓰지 않습니다. [사이트 설명](https://metr.org/time-horizons/)

현재 공개 UI는 p50/p80를 지원합니다. p95·p99 horizon을 안전 업무 기준처럼 계산해 공개하면 안 됩니다. METR는 높은 성공 수준의 정확한 측정에 더 많은 적절한 과제와 낮은 label noise가 필요하다고 설명합니다. [v4 논문의 극단 성공 수준 한계](https://arxiv.org/html/2503.14499v4)

### 3.3 모델·scaffold·자원 예산

METR는 model과 scaffold를 결합해 작은 dev set에서 도구·상호작용 흐름을 조정한 뒤 별도 test set을 평가합니다. 현재 FAQ는 과제당 여러 실행, token/time limit, reward-hack 검토와 예산 충분성 점검을 설명합니다. 이것은 비용을 최소화한 기업용 설정과 다를 수 있습니다. [평가 실행 절차](https://metr.org/time-horizons/)

**제안:** capability가 높다는 점과 경제성이 높다는 점을 구분합니다. 같은 모델이어도 API 버전·추론 강도·system prompt·도구·검색·context·권한·시간·토큰·실험 GPU·실행 횟수가 다르면 다른 대안으로 비교합니다. METR baseline 설정을 그대로 고객 운영 설정이라고 표기하지 않습니다.

## 4. 실제 공개 데이터·파일·API 상태

### 4.1 바로 읽을 수 있는 정적 파일

2026-10-12 무키 GET으로 다음을 확인했습니다. 별도의 안정적인 **공식 REST query API·API key 상품·rate-limit/SLA 문서**는 이번 조사에서 확인하지 못했습니다. 아래는 정적 공개 파일이며 API 제품 계약으로 표현하지 않습니다.

| 공개 경로 | 결과·크기 | 주요 필드·용도 |
| --- | --- | --- |
| [benchmark_results_1_1.yaml](https://metr.org/assets/benchmark_results_1_1.yaml) | 200, 16,255 bytes | `benchmark_name, long_tasks_version, results`, 모델별 `metrics.average_score`, `p50_horizon_length`, `p80_horizon_length`, 각 `estimate/ci_low/ci_high`, `release_date, scaffolds` |
| [benchmark_results_1_0.yaml](https://metr.org/assets/benchmark_results_1_0.yaml) | 200, 14,328 bytes | TH1.0의 같은 종류 지표; TH1.1과 별도 series |
| [task_results_1_1.yaml](https://metr.org/assets/task_results_1_1.yaml) | 200, 686,419 bytes | `benchmark_name, long_tasks_version, swaa_version, agents`, 모델별 `coefficient, intercept, release_date`, 과제별 `task_id, human_minutes, n_successes, n_runs, task_weight` |
| 추정 `benchmark_results.yaml` | 404 | version 없는 이름을 만들어 호출하지 않음 |

YAML의 horizon 단위는 인간 기준 **분**이며 화면에서 시간으로 바꿔 표시할 수 있습니다. 정적 결과의 `release_date`는 모델 발매일입니다. 평가 수행일·공개 데이터 갱신일과 구분합니다. coefficient·intercept로 얻는 곡선은 METR 과제 분포에 대한 적합이며 고객 acceptance curve로 재사용하지 않습니다.

현재 확인한 TH1.1 내부 식별자는 `long_tasks_version=799cc9c4b4483a93fc3445623a49ea1bd74fdeb2`, `swaa_version=f6cc84052e2a79dd540766c8a1b15ff399696371`입니다. **사이트 결과 파일의 SHA256**은 각각 다음과 같습니다. 전체 자료 파일을 산출물에 복사하지 않고 식별 정보만 남겼습니다.

- 결과 YAML: `aae31902b0519a4da73e16643915e5e8aca13cd3315c3aac893ce3d6dfe92ad9`
- 과제 YAML: `4f85fbf03cbf8b43af102ff17db6bbb4963b3c98784e90f81fb71a146cf26b07`

### 4.2 분석 저장소와 원시 실행

[공식 GitHub](https://github.com/METR/eval-analysis-public)의 조사 당시 main은 `52cb829c7a2efb2d659285c4b1768d191d97f8d2`, commit 날짜는 **2026-03-06**입니다. 사이트가 2026-09-08 안내를 가진 것과 같은 갱신 날짜가 아닙니다. [commit 메타](https://api.github.com/repos/METR/eval-analysis-public/commits/main)

| 저장소 경로 | 확인한 내용 |
| --- | --- |
| `reports/time-horizon-1-0/data/raw/runs.jsonl` | GitHub tree 크기 24,022,538 bytes. 전체 다운로드하지 않음 |
| `reports/time-horizon-1-1/data/raw/runs.jsonl` | tree 크기 15,008,064 bytes. **HTTP Range 0–16,383**, 206 응답으로 첫 행만 해석함 |
| `reports/time-horizon-1-1/params.yaml` | 200, 6,348 bytes. benchmark task SHA·bootstrap 수·모델/plot 조건 |
| `reports/<version>/dvc.yaml`, `dvc.lock` | 분석 pipeline과 고정 입력을 검토하는 경로 |
| `data/external/release_dates.yaml` | 모델 발매일 연결 |
| `reports/<version>/data/wrangled/logistic_fits/*.csv` | README가 설명하는 **pipeline 실행 뒤 생성물**. 현재 Git tree에 그 결과가 있다고 확인한 것은 아님 |

고정 raw 경로는 `https://raw.githubusercontent.com/METR/eval-analysis-public/52cb829c7a2efb2d659285c4b1768d191d97f8d2/reports/time-horizon-1-1/data/raw/runs.jsonl`입니다. 첫 행의 필드는 다음과 같습니다.

`task_id, task_family, run_id, alias, model, score_cont, score_binarized, fatal_error_from, human_minutes, human_score, human_source, task_source, generation_cost, human_cost, time_limit, started_at, completed_at, task_version, tokens_count, cloned, scaffold, equal_task_weight, invsqrt_task_weight`

**실제 샘플에서 확인:** 과제 `acdc_bug/fix_checkpointing`, `task_source=HCAST`, `human_source=baseline`, `task_version=1.0.11`, `score_binarized=0`, `tokens_count=402019`, `generation_cost=0`, `time_limit=null`이 있습니다. 이것은 공개 연구 샘플이며 합성 고객 시연이 아닙니다. 한 행만으로 전체 필드의 완전성·정확도를 보증하지 않습니다.

### 4.3 비용·토큰·실행 시간을 이용할 때의 경계

`generation_cost`와 `human_cost`는 필드가 존재합니다. **0이 실제 무료라는 뜻은 확인되지 않았습니다.** 현재 v4 논문도 일부 모델의 cost 정보가 없는 사례를 명시합니다. 원본의 0을 임의로 바꾸지는 않되 `raw_value=0`, `cost_validity=unverified`로 나누는 방식을 제안합니다. 통화·청구 기준·가격일·cached/reasoning tokens·GPU·검토비 포함 여부를 확인하기 전에는 가격 대비 지평 순위를 만들지 않습니다. [현재 논문 비용 한계](https://arxiv.org/html/2503.14499v4)

`tokens_count`도 존재합니다. 공개 plot 설정은 이를 `Allowed Tokens per Run` 축으로 쓰지만, `score_over_resource.py`는 관측값의 cost/token cutoff 뒤 성공을 제거하는 방식으로 budget 곡선을 만듭니다. 실제 입력/출력/추론/누적 token의 정확한 집계 계약을 확인하지 못했으므로 운영 청구 token과 같다고 쓰지 않습니다. [설정](https://raw.githubusercontent.com/METR/eval-analysis-public/52cb829c7a2efb2d659285c4b1768d191d97f8d2/reports/time-horizon-1-1/params.yaml), [자원별 분석 코드](https://raw.githubusercontent.com/METR/eval-analysis-public/52cb829c7a2efb2d659285c4b1768d191d97f8d2/src/horizon/wrangle/score_over_resource.py)

타임스탬프는 raw에 있습니다. 공개 `cost.py`는 차이를 `60×1000`으로 나눠 분으로 계산합니다. 따라서 **그 코드의 timestamp 해석**은 milliseconds입니다. 그러나 provider·동시성·설치·재시작·timeout·인간 대기 조건을 맞추지 않은 실행 시간은 기업 SLO와 같지 않습니다. 해당 코드의 비용식도 실패시 인간 대체비용을 넣는 연구 계산이며, ACP가 필요한 실패한 agent 시도·검토·복구까지 포함한 전체 업무 원가를 보증하지 않습니다. 그대로 사업 절감 계산기로 복사하지 않습니다. [고정 비용 분석 코드](https://raw.githubusercontent.com/METR/eval-analysis-public/52cb829c7a2efb2d659285c4b1768d191d97f8d2/src/horizon/wrangle/cost.py)

## 5. HCAST·RE-Bench와 관련 METR 연구

### 5.1 HCAST

[HCAST 논문](https://arxiv.org/html/2503.17354v1)은 소프트웨어·ML·보안·일반 추론의 189개 과제를 설명합니다. 공개/비공개 과제와 답을 구분하며 모든 문제를 공개 다운로드할 수 있는 것은 아닙니다. [공개 저장소](https://github.com/METR/hcast-public)는 task별 코드·환경을 제공하고 일부 assets를 DVC에서 받도록 안내합니다. 대표 경로는 `debug_small_libs/`, `esolang/`, `hypothesis_testing/`, `make_web_server/` 등입니다.

저장소 [LICENSE](https://github.com/METR/hcast-public/blob/main/LICENSE)는 MIT이며 학습 데이터 유입·과적합·보호되지 않은 정답 공개를 피하라는 **추가 informal request**가 있습니다. 이 요청과 법적 MIT 조건을 같은 조항으로 적지 않습니다. 문제 asset·외부 의존성의 권리도 따로 봅니다. **용도 제안:** 고객용 전체 HCAST 실행보다 과제 정의·인간 baseline·반복 실행·자동 수락 조건의 설계 원칙을 참고합니다.

### 5.2 RE-Bench

[공식 발표](https://metr.org/blog/2024-11-22-evaluating-r-d-capabilities-of-llms/)는 7개 ML 연구·엔지니어링 환경에서 정해진 예산 안의 연속 성과를 비교합니다. GPU kernel·훈련 성능·scaling law 등의 최적화 업무입니다. 짧은 예산에서의 강점과 긴 예산에서의 결과가 같지 않으며 best-of-k와 단일 실행을 구분합니다.

[공식 저장소](https://github.com/METR/RE-Bench)는 `ai_rd_fix_embedding/`, `ai_rd_triton_cumsum/` 등의 task·`assets/score.py`와 [MIT LICENSE](https://github.com/METR/RE-Bench/blob/main/LICENSE)를 제공합니다. 일부 asset는 password-protected ZIP입니다. 이번에 password나 보호 asset를 찾거나 해제하지 않았습니다. 논문의 최신 arXiv는 v2, 2025-05-27이며 배포 license는 arXiv non-exclusive입니다. **저장소 MIT와 논문/그림 권리는 다릅니다.** [논문 기록](https://arxiv.org/abs/2411.15114)

**용도 제안:** 최적화 업무의 `고정 목표 + 실행 budget + 반복 검증 + 연속 score`를 설계합니다. 금융·계약·조직 업무의 품질이나 고객 운영 GPU 가격을 RE-Bench 원가로 대체하지 않습니다.

### 5.3 도메인 차이·자동 판정과 수락의 차이

[2025-07 도메인 연구](https://metr.org/blog/2025-07-14-how-does-time-horizon-vary-across-domains/)는 9개 기존 benchmark의 인간 시간 추정과 공개 점수로 지평을 분석했습니다. 절대 지평은 도메인에 따라 크게 다르고 일부 값은 관측 길이 밖의 외삽입니다. 기업 문서/협업/승인에 소프트웨어 지평을 공통 적용할 근거가 되지 않습니다.

[2025-08 holistic 평가](https://metr.org/blog/2025-08-12-research-update-towards-reconciling-slowdown-with-time-horizons/)는 18개 실제 repository 과제에서 기능적 정답과 사람이 그대로 쓸 수 있는 결과의 차이를 확인했습니다. 시험·형식·코드 품질이 수락을 가를 수 있습니다. **제안:** ACP의 수락 조건은 자동 시험과 업무 담당자의 승인·수정 필요성을 따로 저장합니다. ‘테스트 통과’ 또는 ‘JSON 유효’만으로 실제 완료를 계산하지 않습니다.

### 5.4 생산성 RCT와 후속 연구

[2025-07 RCT](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/)는 16명의 숙련된 공개 소프트웨어 개발자가 익숙한 저장소의 246개 실제 과제를 수행하는 상황을 조사했습니다. 당시 도구를 허용했을 때 수행 시간이 19% 늘었습니다. 이는 특정 시기·참여자·과제의 결과이며 전체 개발자의 생산성 저하나 현재 모델의 효과로 일반화할 수 없습니다.

관련 최신 후속은 [2026-02-24 연구 설계 변경](https://metr.org/blog/2026-02-24-uplift-update/)입니다. 이전 참여자와 새 참여자의 속도 개선 추정이 나왔지만 CI가 감소/증가 양쪽을 포함하고, 참여·과제 선택·보수 변경·동시 에이전트 시간 기록 문제가 있어 **현재 효과의 크기를 신뢰하기 어렵다**고 설명합니다. ‘AI는 늘 느리다’ 또는 ‘현재 18% 개선이 확정됐다’는 결론을 만들지 않습니다.

[2026-05-11 조사](https://metr.org/blog/2026-05-11-ai-usage-survey/)는 349명의 자기 보고를 다룹니다. 가치와 속도를 구분하고 표본 선택·응답 편향·counterfactual 추정의 불확실성을 명시합니다. 실현 ROI의 측정 자료나 고객 절감률 입력값으로 쓰지 않습니다.

**제안:** 도입 전후에 같은 품질의 수락 업무·실제 작업/검토 시간·전체 비용을 비교합니다. 도구 도입 뒤 업무 구성이 달라졌다면 기존 업무 바구니, 새 업무 바구니, 사업 가치를 나눕니다. [2026-05-08 Task Substitution and Uplift](https://metr.org/blog/2026-05-08-task-substitution-and-uplift/)가 이 구분을 설명합니다. 특정 단순화 가정 아래의 관계식을 모든 회사에 성립하는 법칙으로 구현하지 않습니다.

### 5.5 Expenditure Horizon: ACP와 연결할 새 후보

[2026-07-21 공식 연구](https://metr.org/blog/2026-07-21-expenditure-horizon/)는 인간과 agent의 성과-비용 곡선이 만나는 예산을 정의합니다. token·실험 compute·인간 노동 비용을 함께 보는 방식입니다. NanoGPT 연구는 human effort 추정·하드웨어 noise·재검증·merge 가능성 등 큰 불확실성을 포함합니다. 공개 그래프의 오차대가 **±1 표준편차**인 경우도 있으므로 시간 지평의 95% CI와 같은 범례로 쓰지 않습니다.

이 지표는 같은 시작 상태·같은 목표에서의 autonomous optimization에 적용한 제안입니다. 사람이 AI의 도움을 받는 hybrid 성과는 별도 시험이 필요하고, 곡선이 만나지 않으면 horizon 자체가 정의되지 않을 수 있습니다. 이번에 별도 안정 API·전체 trajectory/비용 원장 다운로드는 확인하지 못했습니다. **제안:** 원문 수치 수입보다 ‘추가 예산이 추가 수락 성과를 만드는가’라는 내부 curve 기능으로 발전시킵니다. 절감액은 교점의 x값과 같지 않습니다.

## 6. 상업 이용·재배포 조건을 구분한 판단

| 자료 | 확인한 권리 | 개발에서의 처리 제안 |
| --- | --- | --- |
| `eval-analysis-public` 분석 코드·raw runs | README의 LICENSE 안내와 실제 파일 부재가 불일치. root LICENSE 404, tree에 표준 LICENSE 없음 | 상업 이용·재배포 허가를 확정하지 않음. 우선 출처 링크·독립적인 사실 요약으로 사용 |
| METR 사이트 결과/task YAML | 공개 GET 확인. 파일 자체의 별도 license/재배포 조건은 미확인 | 공개 파일 수집 허용과 제품 외부 제공을 분리하고 권리 상태를 미확인으로 기록 |
| HCAST 공개 저장소 | MIT + 별도 informal anti-training 요청 | copyright/license를 보존. 원본 task·해답을 모델 학습/공개 답안에 넣지 않는 요청을 존중 |
| RE-Bench 공개 저장소 | MIT + 별도 informal anti-training 요청 | 외부 asset·보호 ZIP·환경/모델 조건을 따로 확인 |
| 현재 time-horizon 논문 v4 | arXiv 링크에서 **CC-BY-4.0** 확인 | 저자·버전·논문·license·수정 표시. 원문 그림의 외부 구성 요소는 별도 확인 |
| HCAST 논문 v1 | arXiv **CC-BY-4.0** 확인 | 논문 사용 조건과 task source 권리를 구분 |
| RE-Bench 논문 v2 | arXiv perpetual non-exclusive distribution license | arXiv 배포 허가를 제3자의 자유 상업 재배포 허가로 해석하지 않음 |
| 개발자 RCT 논문 v2 | arXiv **CC-BY-4.0** 확인 | 실제 RCT 모집단·시기를 남겨 인용 |
| METR 블로그·사이트 그림 | 사이트 footer `All rights reserved`; 그림별 다른 조건은 이번에 미확인 | 원문 그림을 복제하기 전에 확인. 사실/방법을 인용하고 자체 도식은 출처·추론을 구분 |

권리 근거: [현재 time-horizon 논문](https://arxiv.org/abs/2503.14499), [HCAST 논문](https://arxiv.org/html/2503.17354v1), [RE-Bench 논문](https://arxiv.org/abs/2411.15114), [RCT 논문](https://arxiv.org/abs/2507.09089), [HCAST LICENSE](https://github.com/METR/hcast-public/blob/main/LICENSE), [RE-Bench LICENSE](https://github.com/METR/RE-Bench/blob/main/LICENSE). 이 표는 확인한 라이선스와 미확인 범위를 정리한 것이며 모든 상업 사용 형태의 법적 판정은 아닙니다.

## 7. 어떤 사업 결정을 지원하는가

아래는 **ACP 기능·판단 제안**입니다. 공개 지평을 고객 확률로 바꾸는 계산은 포함하지 않습니다.

| 결정 | METR로 얻을 수 있는 근거 | 필요한 추가 내부 근거 | 지원하지 않는 결론 |
| --- | --- | --- | --- |
| 장기 작업 후보 모델/agent 선정 | 관련 소프트웨어 과제의 p50/p80·실패 과제·scaffold | 실제 업무 acceptance pack, 한국어/사내 맥락, 버전/도구 설정 | 고객 과제 완료 확률 확정 |
| 사람과 agent의 업무 배분 | 긴 작업의 반복 신뢰성과 관측 실패 유형 | 위험도·변경 권한·담당자 수락·복구 비용 | 직무 전체 대체·인력 축소 |
| 실행 예산/중단/전환 | token/compute budget 대비 성과 정체의 연구 방식 | 같은 업무의 비용-품질-지연 곡선, fallback/검토 비용 | 공개 horizon만으로 최적 운영 예산 계산 |
| 긴 업무를 분해할지 판단 | 일관된 장기 과제와 독립 반복 작업의 구분 | 의존성·상태·중간 검증·재작업 자료 | 1,000개의 독립 1시간 작업을 1,000시간 horizon으로 취급 |
| human-only/agent-only/hybrid 투자 비교 | RE-Bench/Expenditure Horizon의 성과-비용 비교 방법 | 같은 시작 상태·가치·품질·기회비용 | NanoGPT 교점 금액을 모든 업무의 ROI로 수입 |
| 공급자/설정 변경 승인 | 외부 버전·scaffold 민감도 | 고정 내부 시험, 수락률·SLO·cost 회귀 | 모델 이름이 같으면 품질도 동일 |
| 운영 rollout 확대 | 비교 후보를 좁히는 외부 proxy | 실제 완료·권한·실패·복구·검토 실측 | 공개 벤치마크를 고객 승인 또는 실제 연결 완료로 기록 |

### 7.1 현재 앱 보강 후보

이 목록은 이번 Agent가 앱 소스를 검사한 결과가 아닙니다. **실제 현재 기능 여부는 별도 앱 조사와 대사해야 합니다.** 미구현·중복으로 확정하지 않습니다.

1. **외부 지표 의미 표시:** `모델 일반 능력`, `외부 장기 과제`, `한국어`, `도구`, `내부 수락`을 구분하고 METR 축에 인간 기준 시간·성공 수준을 표시합니다.
2. **버전/측정 조건 검사:** suite/task/model/scaffold/budget/date가 달라지면 순위·비용 차이를 잠정값으로 표시합니다. 측정 자료가 없으면 0점으로 채우지 않습니다.
3. **과제군·신뢰성 보기:** p50/p80·CI·sample count와 task별 success/run count를 함께 보여 줍니다. 원본 p99 지평은 새로 만들지 않습니다.
4. **업무 수락 보정 묶음:** 합성 pack부터 rubric·정답·근거·오류 종류·수락/수정시간을 고정·비교합니다. 실제 고객 연동을 활성화할 필요는 없습니다.
5. **전체 완료 원가:** retry·fallback·도구·GPU·review·rollback을 포함한 수락 업무당 비용을 기존 가격 비교와 연결합니다.
6. **예산-성과 곡선:** 같은 수락 기준 아래 token/time/compute budget을 바꾸며 추가 수락 성과와 p95 완료 시간을 비교합니다. 교점 미관측은 계산 불가로 표시합니다.
7. **통제 가능한 전환 조건:** timeout·반복 오류·예산·권한 단계에서 중단/상위 모델/사람 검토로 전환하는 계획을 시연합니다. 공개 horizon이 실제 쓰기 권한을 자동 부여하지 않게 합니다.
8. **고정 업무와 가치 변화 분리:** 시간 확보·새 산출물 증가·수락 가치·현금 절감을 구분합니다. 자기 보고는 실측에 덮어쓰지 않습니다.

**우선순위 제안:** 1~3은 외부 자료의 올바른 읽기를 돕는 보강입니다. 4~5는 의사결정의 기반입니다. 6~8은 측정 자료를 모은 뒤 추가합니다. METR benchmark 전체 runner·모든 고객 시스템 연동·범용 노동 대체 모델은 이 단계의 선행 조건이 아닙니다.

## 8. 기업 업무에 연결할 최소 보정 계약

**제안:** 공개 지평과 내부 성공률 사이에 모델별 고정 배율을 두지 않습니다. 먼저 업무군을 정의하고 아래 정보만 모읍니다. 실제 고객 자료 연결이 보류되어 있으므로 현재는 합성 시연으로 계약과 계산을 만들 수 있습니다.

| 최소 항목 | 필요한 의미 | 합성 시연 때의 처리 |
| --- | --- | --- |
| task family·task version | 같은 종류의 수락 결과 비교 | 합성 업무 ID·rubric hash |
| domain·language·context | SW/문서/RAG/계약·한국어·사전 맥락 | 가정 값을 명시 |
| baseline time·source | 익숙한 담당자 실측/외부 전문가/추정 구분 | `estimated_synthetic`, customer baseline 아님 |
| complexity | 상태 의존 단계·도구 수·피드백 간격·암묵 조건·오류 영향 | 단순 반복과 의존형 업무를 구분 |
| acceptance criteria | 자동 검증·중요 오류·담당자 수락 | 정답·필수 근거·금액/조건 보존 |
| candidate contract | model revision·prompt/scaffold/tool·reasoning·context·자원 예산 | 동일 fixture에서 버전 고정 |
| outcome | attempted/accepted/partial/rejected/aborted, 실패 유형·복구 | 합성 실행 결과임을 표시 |
| cost/time | token·API/tool/GPU·review, active/wall/end-to-end time | 가정 단가와 실제 시연 경과 시간 구분 |
| repetitions | 같은 task 반복과 과제군 표본 수 | run 수·seed·재시도/독립 실행 구분 |

**제안한 보정 순서:** 공개 근거로 후보를 줄이고 → 독립된 내부 검증 과제에서 같은 예산으로 실행하고 → 자동 기준과 담당자 수락을 함께 판정하고 → 통과 후보끼리 원가/SLO를 비교합니다. 고객 자료가 없으면 검증 상태를 합성으로 유지합니다. 실제 보정 후에도 domain 밖 extrapolation은 표시합니다.

### 합성 예시

**아래는 설계 설명용 가상 예시이며 METR 결과·고객 실측이 아닙니다.** 한국어 계약 검토 업무를 정의했다고 가정합니다. 담당자가 계약 금액·예외·기간·수정할 근거를 모두 수락해야 합격입니다. 같은 합성 문서에서 후보 A는 20회 중 16회, 후보 B는 20회 중 18회 수락했다고 가정할 수 있습니다. A의 agent 비용이 낮더라도 실패·재시도·사람 검토·총 완료 시간이 더 크면 B의 수락 업무당 비용이 낮을 수 있습니다. 표본이 작으므로 이 결과를 고객 모집단의 80%/90% 성공 보장으로 표시하지 않습니다.

계약 검색→요약→판정→승인 제안이 모두 성공해야 하는 흐름에서는 **각 단계 성공률을 자동으로 곱하지 않습니다.** 같은 근거 누락·context·도구 오류가 단계에 함께 영향을 줄 수 있습니다. 반복 실패도 같은 원인이면 독립 시행이 아닙니다. 전체 흐름을 직접 검증하고, dependency·shared failure·조건부 전환을 기록합니다. 공개 p80를 단계의 성공 확률로 가져오거나 `1-(1-p)^k`를 근거 없이 retry 성공률로 사용하는 기능은 제안하지 않습니다.

## 9. 확인 범위와 남은 조건

이 조사에서는 공식 페이지·현재 논문 버전·정적 YAML·GitHub commit/tree·task/code license를 확인했습니다. 원시 JSONL은 Range GET으로 16KiB 이하만 요청하고 첫 행을 해석했습니다. 메타·hash·증거 요약은 [10-public-get-evidence.json](10-public-get-evidence.json)에 남깁니다. 공개 YAML 두 개는 16KiB/670KiB 정도이며 연구 문제·보호 asset·큰 raw run 파일 전체는 받지 않았습니다.

benchmark·모델 추론·bootstrap pipeline·고객 acceptance·부하·현행 앱 소스 검증·운영은 실행하지 않았습니다. `eval-analysis-public` 및 사이트 YAML의 상업 재배포 조건, 각 raw field의 전체 집계 의미·완전성은 미확인입니다. 비용·지연·고객 성공률·실현 ROI를 확정하려면 앞의 내부 보정 자료가 필요합니다. 제품 구현·고객 API·계정·비밀 값·서버·설치·push는 변경하지 않았습니다.
