# 업무 품질·워크로드·SLO 조사

조사 기준일은 **2026-10-12**입니다. 이 문서는 ACP Token Supply Chain Optimizer의 개발을 위한 공개 자료 조사입니다. 제품 구현·고객 연결·운영 검증 완료를 의미하지 않습니다. Artificial Analysis의 API·권리는 [01-artificial-analysis-api.md](01-artificial-analysis-api.md)를 따릅니다. ECI는 **Epoch Capabilities Index**이며 Artificial Analysis 지표와 구분합니다.

## 1. 개발 판단에 사용할 결론

**제안:** ACP는 업무별 품질과 처리 시간 기준을 통과한 대안의 총비용을 비교해야 합니다. 비교 단위는 모델 하나가 아니라 `모델 버전 + 추론 설정 + 검색/도구 + 실행 환경 + 업무 유형`입니다. 공개 점수는 후보를 줄이는 근거이며, 고객 업무의 합격률이나 실현 절감액으로 바꾸지 않습니다.

- Epoch ECI는 공식 CSV에 점수·신뢰구간·모델 버전·근거 출처를 제공합니다. 종합 능력과 성장 추이를 보는 데 적합합니다. 자체 방법론의 신뢰구간은 **90% bootstrap CI**입니다. Arena의 95% CI와 같은 수준으로 표시하면 안 됩니다. [Epoch 방법론](https://epoch.ai/data/eci-documentation/methodology)
- Arena는 공식 Hugging Face 데이터셋에 최신 결과와 이력을 공개합니다. 비공식 스크레이퍼를 먼저 개발할 필요가 없습니다. 선호도·스타일 보정·업무 결과 신호의 의미가 서로 다르므로 지표 유형을 보존합니다. [Arena 공식 데이터셋](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)
- MTEB는 현재 공식 REST API와 결과 저장소가 있습니다. 영어 평균 대신 한국어·업무 도메인의 retrieval/reranking 결과를 선택해야 합니다. 임베딩 순위가 최종 RAG 답변의 품질을 보증하지는 않습니다. [MTEB 공식 API 안내](https://docs.mteb.org/blog/mteb-leaderboard-from-a-slow-demo-to-feature-rich-leaderboard/)
- 한국어 데이터의 조건은 다릅니다. KMMLU는 CC-BY-ND-4.0, KMMLU-Redux·Pro는 CC-BY-NC-ND-4.0과 gated 접근입니다. 공개 페이지 조회가 상용 제품의 데이터 사용 허가를 의미하지 않습니다. KLEJ는 **폴란드어** 평가입니다. [KMMLU](https://huggingface.co/datasets/HAERAE-HUB/KMMLU), [Redux](https://huggingface.co/datasets/LGAI-EXAONE/KMMLU-Redux), [Pro](https://huggingface.co/datasets/LGAI-EXAONE/KMMLU-Pro), [KLEJ 제작자 저장소](https://github.com/allegro/klejbenchmark-baselines)
- 자료가 공개되어 있어도 최신 평가 공급원은 아닐 수 있습니다. HELM은 2026-06-01부터 maintenance mode입니다. BigCodeBench 저장소는 2026-07-20 archive 표시가 있습니다. OpenAI simple-evals는 2025-07부터 새 모델·점수 갱신을 중단한다고 명시합니다. [HELM 운영 정책](https://crfm-helm.readthedocs.io/en/latest/maintenance_mode/), [BigCodeBench](https://github.com/bigcode-project/bigcodebench), [simple-evals](https://github.com/openai/simple-evals)

## 2. 수집·비교에 공통으로 적용할 기준

**제안:** 원본 스냅숏에는 `source_url`, `publisher`, `fetched_at`, `source_revision`, `benchmark_version`, `model_id`, `model_revision`, `score_name`, `score_value`, `unit`, `sample_count`, `ci_low`, `ci_high`, `ci_level`, `evaluation_settings`, `reported_by`, `data_license`, `code_license`, `redistribution_status`를 보존합니다. 출처가 제공하지 않는 값은 `null/미제공`으로 기록합니다. 조회 시각과 데이터의 평가·발행 시각을 구분합니다.

모델 ID는 공급자 API ID, HF 저장소 ID, 평가 표의 별칭을 연결하되 원래 이름을 남깁니다. `high/max` 같은 추론 강도, temperature, few-shot 수, 실행 도구, 검색 허용, 토큰 한도, timeout, pass@k를 별도 조건으로 다룹니다. 다른 설정의 점수를 한 모델의 단일 능력으로 합치지 않습니다. 점수와 가격의 모델·버전·설정이 맞지 않으면 비용 대비 순위를 잠정값으로 표시합니다.

라이선스는 네 층으로 나눕니다. **평가 코드, 문제 데이터, 공개 결과, 모델 가중치**의 권리가 각각 다릅니다. HF `cardData.license`는 배포자가 붙인 메타데이터이며 원래 자료의 권리까지 자동으로 정리하지 않습니다. API가 응답한다고 재배포가 허용되는 것은 아닙니다. 다음 목록에서 코드·데이터 조건을 분리했고, 확인하지 못한 조건은 명시했습니다. [HF 라이선스 안내](https://huggingface.co/docs/hub/repositories-licenses)

## 3. 공개 출처 목록: 일반 능력·메타데이터

### Q01. Epoch ECI

**확인한 자료:** [ECI](https://epoch.ai/eci), [문서](https://epoch.ai/data/eci-documentation), [공식 코드](https://github.com/epoch-research/eci-public)입니다. 50개가 넘는 벤치마크를 겹치는 모델 결과로 연결하는 종합 척도입니다. ECI에서 고객 업무 성공 확률로 바로 환산할 근거는 없습니다.

**실제 다운로드와 필드:** 키 없이 [eci_scores.csv](https://epoch.ai/data/eci_scores.csv), [eci_benchmarks.csv](https://epoch.ai/data/eci_benchmarks.csv), [edi_scores.csv](https://epoch.ai/data/edi_scores.csv)를 GET했습니다. 첫 파일은 `Model, Display name, eci, eci_ci_low, eci_ci_high, date, Organization, Country (of organization), Model accessibility, Accessibility group, model_versions`입니다. 두 번째는 `model_id, benchmark_id, performance, benchmark, benchmark_release_date, model, model_version, Model, date, source`입니다. 세 번째는 `benchmark_name, is_anchor, benchmark_release_date, edi, estimated_slope_scaled`입니다. 공식 코드 README에는 [benchmark_data.zip](https://epoch.ai/data/benchmark_data.zip)도 연결되어 있으나 내려받지 않았습니다.

**접근·권리·버전:** 세 CSV는 200 응답이었고, ECI 페이지는 2026-10-12 갱신을 표시했습니다. 별도의 키가 필요한 운영 API나 유료 SLA는 이번 조사에서 확인하지 않았습니다. 코드 MIT와 페이지의 CC-BY-4.0 차트 표시는 확인했습니다. CSV 각각의 재배포 조건을 별도 문구로 확인하지 못했으므로 차트 표시를 모든 원시 결과의 포괄 허가로 확대하지 않습니다. **용도 제안:** 일반 능력 후보 선정, 도메인별 결과로 내려가기, CI 겹침 표시입니다. ECI 자체에 비용·한국어·업무 SLO가 모두 들어 있다고 설명하면 안 됩니다.

### Q02. Stanford HELM

[공식 문서](https://crfm-helm.readthedocs.io/en/latest/)와 [원시 결과 다운로드 절차](https://crfm-helm.readthedocs.io/en/latest/downloading_raw_results/)가 있습니다. 실제 공개 저장소는 `gs://crfm-helm-public/<suite>/benchmark_output`이며 HTTPS는 `https://storage.googleapis.com/crfm-helm-public/<suite>/benchmark_output/...`입니다. 릴리스별 `releases/<version>/summary.json`, 실행별 `runs/<version>/<run-name>/stats.json`, `run_spec.json`, `scenario_state.json` 경로를 **해당 릴리스 안내에서 먼저 확인**합니다. 과거 `benchmark_output/archives/v0.3.0/run_stats.zip` 예제를 최신 suite 경로로 오인하지 않습니다.

모델·시나리오·metric·집계·프롬프트·출력·평가 조건을 얻을 수 있습니다. Capabilities, Instruct, Safety, Enterprise 등 suite가 분리되어 있습니다. 코드 Apache-2.0이며 시나리오별 원본 데이터 조건은 각각 따릅니다. 키 없이 결과를 읽을 수 있으나 이번 조사에서 GCS 실행별 파일은 GET하지 않았습니다. 최신 문서의 maintenance mode는 2026-06-01 기준입니다. **용도 제안:** 단일 정확도 외에 지시 준수·안전·기업 표/문서 업무의 평가 항목을 설계하는 근거입니다. 공개 릴리스와 고객 업무를 동일 시험으로 표현하지 않습니다. [HELM Instruct](https://crfm.stanford.edu/2024/02/18/helm-instruct.html), [Enterprise 평가 안내](https://crfm-helm.readthedocs.io/en/latest/enterprise_benchmark/)

### Q03. Arena / LMArena

[제작자 데이터셋](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)은 `text`, `text_style_control`, `vision`, `search`, `document`, `webdev`, `agent` 등 subset과 `latest/full` split을 제공합니다. 실제 파일은 `https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/resolve/<revision>/text_style_control/latest-00000-of-00001.parquet` 형식입니다. [1행 공개 GET](https://datasets-server.huggingface.co/rows?dataset=lmarena-ai/leaderboard-dataset&config=text_style_control&split=latest&offset=0&length=1)을 확인했습니다.

텍스트 필드는 `model_name, organization, license, rating, rating_lower, rating_upper, variance, vote_count, rank, category, leaderboard_publish_date`입니다. Agent subset은 `score, score_ci_lower, score_ci_upper, observation_count, session_count`를 사용하므로 rating과 섞지 않습니다. 데이터 CC-BY-4.0, 키 없는 공개 접근입니다. HF 메타 갱신은 2026-10-10이며 받아 본 latest 행의 발행일은 2026-10-08입니다. `license` 열은 **모델 라이선스**이며 데이터셋 라이선스와 다릅니다. **용도 제안:** 문서·대화의 상대 선호, 스타일 보정 전후, 표본과 CI입니다. 투표 모집단·길이·스타일·방법론 변화의 영향을 받으므로 정확한 업무 합격률로 쓰지 않습니다.

### Q04. Hugging Face Hub 모델·데이터 메타데이터

[공식 Hub API](https://huggingface.co/docs/hub/api)는 [OpenAPI](https://huggingface.co/.well-known/openapi.json)를 제공합니다. 실제 경로는 `GET https://huggingface.co/api/models/<org>/<model>`, `GET /api/datasets/<org>/<dataset>`, `GET /api/models?search=<name>&limit=<n>`입니다. 모델 카드는 `/<org>/<model>/raw/<revision>/README.md`, 설정은 `/resolve/<revision>/config.json`, tokenizer 설정도 같은 형식입니다.

`id, sha, lastModified, cardData.license, pipeline_tag, library_name, gated, siblings`를 사용할 수 있습니다. `config.json`의 구조·문맥 설정이나 model card의 평가값은 제작자 주장과 외부 평가를 구분합니다. 공개 메타 조회는 키 없이 가능하고 private/gated 파일은 권한이 필요합니다. API에는 [계정별 rate limit](https://huggingface.co/docs/hub/rate-limits)이 있으며 유료 등급은 처리량·플랫폼 기능입니다. 데이터/모델 사용권을 구매한 것으로 해석하지 않습니다. `intfloat/multilingual-e5-large` 메타 GET 200, license MIT, sha `3d7cfbdacd47fdda877c5cd8a79fbcc4f2a574f3`, 갱신 2026-04-02를 확인했습니다. **용도 제안:** 자체 호스팅 후보의 모델 버전·라이선스·작업 유형·문맥 조건을 고정합니다.

### Q05. HF Open LLM Leaderboard의 역사 결과

[공식 결과 저장소](https://huggingface.co/datasets/open-llm-leaderboard/results)의 메타 API는 200이었습니다. `/<org>/<model>/results_<timestamp>.json` 파일에 평가 config·results·task version·metric이 담깁니다. 실제 예시는 `https://huggingface.co/datasets/open-llm-leaderboard/results/resolve/<revision>/01-ai/Yi-1.5-34B-32K/results_2024-06-17T17-59-09.162276.json`입니다. 데이터셋 메타 갱신은 2025-03-15이며 license 값은 이번 응답에서 비어 있었습니다.

공개 조회는 가능하지만 최신 frontier 평가원으로 우선 사용하지 않습니다. 점수 정규화·grader·harness version과 v1/v2 차이를 보존합니다. [HF 제작진의 종료 안내](https://huggingface.co/posts/burtenshaw/596060753193040)와 현재 [평가·리더보드 안내](https://huggingface.co/docs/leaderboards/en/index)를 함께 봅니다. 코드·문제·점수의 재배포 조건을 하나로 확정하지 않았습니다. **용도 제안:** 과거 자체 호스팅 모델 비교와 회귀 이력입니다. 새로운 모델은 각 평가 저장소·Community Evals 근거를 따로 확인합니다.

## 4. 검색·임베딩·RAG

### Q06. MTEB / MMTEB와 reranking

[MTEB 코드](https://github.com/embeddings-benchmark/mteb), [결과 저장소](https://github.com/embeddings-benchmark/results), [API 문서](https://mteb-leaderboard-backend.hf.space/docs)가 있습니다. 실제 OpenAPI `https://mteb-leaderboard-backend.hf.space/openapi.json`과 `GET /v1/benchmarks/menu`를 확인했습니다. `GET /v1/benchmarks/MTEB%28eng%2C%20v2%29/scores`도 200이었습니다. `MMTEB`라는 짧은 이름으로 호출한 `/scores`는 404였으므로 menu에서 정확한 benchmark 이름을 선택해야 합니다.

경로에는 `/v1/benchmarks/{name}/scores`, `/per-language`, `/leaders`, `/v1/tasks/{name}/scores`, `/v1/models/{name}/scores`가 있습니다. 결과 저장소는 `<model_name>/<model_revision>/<task>.json`, 설정은 `run_settings.jsonl` 방식입니다. 주요 값은 task·language·split·main_score·metric·model revision·evaluation settings입니다. API에는 `benchmarkName, taskTypes, tasks` 등 선택 정보를 제공합니다. schema 버전을 고정해 매핑해야 합니다. **현재 MTEB 코드 Apache-2.0**, **결과 저장소 CC0**, 문제 데이터는 task마다 별도입니다. 2026-10-12 공개 GET에 키는 쓰지 않았고 SLA는 확인하지 않았습니다. [코드 권리](https://github.com/embeddings-benchmark/mteb/blob/main/LICENSE), [결과 권리](https://github.com/embeddings-benchmark/results#license)

**용도 제안:** 한국어/다국어 retrieval, reranking, semantic similarity를 따로 선택하고 검색 Recall@k와 지연·임베딩 비용을 비교합니다. leaderboard 영어 평균으로 한국어 검색 품질을 보증하지 않습니다. 동일 모델의 instruction/prompt, truncation, reranker 후보 수, task 개정도 비교 조건입니다.

### Q07. BEIR

[제작자 저장소](https://github.com/beir-cellar/beir)가 데이터별 URL을 제공합니다. 공식 예시 파일은 [NFCorpus ZIP](https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/nfcorpus.zip)이며 내부에 `corpus.jsonl`, `queries.jsonl`, `qrels/<split>.tsv`가 있습니다. corpus의 `_id,title,text`, query의 `_id,text`, qrels의 `query-id,corpus-id,score`로 retrieval 정답을 연결합니다.

공개 ZIP은 키가 필요 없는 배포 방식이며 이번에 전체 파일은 받지 않았습니다. 코드 Apache-2.0, 각 corpus 원본의 데이터 권리는 별도입니다. NDCG@k·MAP·Recall@k·Precision@k를 사용하고 task/split/version을 고정합니다. 정적 benchmark이므로 새로운 기업 지식과 접근 권한을 반영하지 않습니다. **용도 제안:** 도메인별 검색 모델의 실패 유형과 reranker 증분 효과입니다. 영어 검색 결과를 한국어 고객 문서의 합격으로 처리하지 않습니다.

### Q08. RAGBench

[제작자 저장소](https://github.com/rungalileo/ragbench)와 [공식 데이터](https://huggingface.co/datasets/rungalileo/ragbench)가 있습니다. 실제 파일은 `https://huggingface.co/datasets/rungalileo/ragbench/resolve/<revision>/covidqa/test-00000-of-00001.parquet` 등 subset별 parquet입니다. `question, documents, response, documents_sentences, response_sentences, unsupported_response_sentence_keys, adherence_score, relevance_score, utilization_score, completeness_score` 등 설명 가능한 라벨이 있습니다. [공식 데이터 카드](https://huggingface.co/datasets/rungalileo/ragbench/blob/main/README.md)

데이터 카드 CC-BY-4.0, 메타 GET 200, sha `97808f3e5fd16ede40bbff6c2949af8139b2eb7b`, 갱신 2024-06-11입니다. 원본 구성 데이터 조건도 함께 확인해야 합니다. 코드 LICENSE는 이번 조사에서 확정하지 못했습니다. 키 없는 메타 조회는 가능했지만 Dataset Viewer의 `finqa/test` rows와 splits 호출은 404였으므로 viewer 전체 접근이 확인됐다고 쓰지 않습니다. **용도 제안:** 검색 누락과 근거 없는 답변을 분리하고 자동 judge의 판정 품질을 점검합니다. label 생성 방식·도메인 편향을 고객 합격률로 옮기지 않습니다.

### Q09. Meta CRAG

[제작자 저장소](https://github.com/facebookresearch/CRAG)와 [데이터 문서](https://github.com/facebookresearch/CRAG/blob/main/docs/dataset.md)를 확인했습니다. 실제 배포 파일은 `https://github.com/facebookresearch/CRAG/raw/refs/heads/main/data/crag_task_1_and_2_dev_v4.jsonl.bz2`이며 Task 3는 `crag_task_3_dev_v4.tar.bz2.part1`~`part4`입니다. `mock_api/`가 검색·KG용 모의 API를 제공합니다. `query, answer, alt_ans, question_type, static_or_dynamic, popularity, search_results`와 검색 페이지 URL·snippet·HTML·수정 시각을 다룹니다.

저장소는 **CC-BY-NC-4.0**을 명시합니다. 키 없는 공개 파일 경로를 확인했지만 큰 파일은 내려받지 않았습니다. 임의로 추정한 `facebook/CRAG` HF API는 401이었고, 공식 다운로드 경로는 GitHub 문서를 따릅니다. **용도 제안:** 실시간·잘못된 전제·다단계 질문·답변 불가 조건을 시험 설계에 사용합니다. 상용 ACP에 문제 원문을 탑재하거나 자동 실행하는 후보는 권리 검토 전 보류합니다. 모의 API 성능은 실제 고객 연동의 성공 증거가 아닙니다.

## 5. 코딩·도구·에이전트

### Q10. SWE-bench / Verified / Multilingual

[공식 데이터 안내](https://github.com/SWE-bench/SWE-bench/blob/main/docs/guides/datasets.md)와 [Verified 데이터](https://huggingface.co/datasets/SWE-bench/SWE-bench_Verified)가 있습니다. 실제 파일은 `https://huggingface.co/datasets/SWE-bench/SWE-bench_Verified/resolve/<revision>/data/test-00000-of-00001.parquet`입니다. `instance_id, repo, base_commit, problem_statement, patch, test_patch, FAIL_TO_PASS, PASS_TO_PASS, version` 등으로 해결·회귀를 확인합니다. gold patch는 후보 에이전트 입력에 주지 않습니다.

공개 메타 GET 200, sha `78f471bf655a3137b2e8a75af1501690ec009ec3`, 갱신 2026-08-16입니다. 코드 MIT이나 Verified HF `license`는 비어 있어 데이터·원본 repository 권리를 일괄 MIT로 확정하지 않았습니다. 실제 evaluation은 컨테이너·설치·추론 비용이 필요하며 이번에 실행하지 않았습니다. **용도 제안:** 이슈 해결률과 통과한 패치당 비용입니다. 동일 scaffold·timeout·attempt와 Verified/Lite/Multilingual 구분을 유지합니다. 이름의 Multilingual은 주로 프로그래밍 언어이며 한국어 업무 평가와 구분합니다.

### Q11. LiveCodeBench

[공식 저장소](https://github.com/LiveCodeBench/LiveCodeBench)는 LeetCode·AtCoder·Codeforces의 시간별 문제와 generation/execution/test-output 시나리오를 공개합니다. [데이터](https://huggingface.co/datasets/livecodebench/code_generation_lite)에는 `test.jsonl`, release 선택 스크립트가 있습니다. 실제 경로는 `/datasets/livecodebench/code_generation_lite/resolve/<revision>/test.jsonl`입니다. `question_title, question_content, platform, question_id, contest_date, difficulty, public_test_cases, private_test_cases` 등의 문제 정보를 사용합니다. test 직렬화/압축은 제공된 loader 계약을 확인해야 합니다.

코드 MIT, HF 데이터 메타의 license는 일반적인 `cc` 문자열이라 구체 버전·원래 대회 문제 권리를 확정하지 못했습니다. 메타 GET 200, 갱신 2025-06-05입니다. 공식 README는 `release_v1`~`release_v6`와 시간 구간을 명시합니다. release_latest만 저장하면 비교를 재현하기 어렵습니다. **용도 제안:** 새 문제에서의 코딩 정확도와 pass@1·pass@5, 복구 성능입니다. 대회 코드 점수는 repository 변경·보안·검토 시간을 대체하지 않습니다.

### Q12. BigCodeBench

[공식 저장소](https://github.com/bigcode-project/bigcodebench)와 [데이터](https://huggingface.co/datasets/bigcode/bigcodebench)입니다. `data/v0.1.0-00000-of-00001.parquet` 등 version split 파일을 제공합니다. `task_id, complete_prompt, instruct_prompt, canonical_solution, test, entry_point`를 중심으로 라이브러리 호출과 복잡한 지시를 평가합니다. complete/instruct와 Hard/full을 분리합니다.

코드·HF 데이터는 Apache-2.0 표시입니다. 메타 GET 200, 갱신 2025-04-30이며 저장소는 2026-07-20 archive 표시입니다. 데이터는 공개이지만 실행 API의 현재 운영 상태·무료 제공 범위는 확인하지 않았습니다. **용도 제안:** Python 라이브러리 조합과 실행 정답률입니다. 설치 환경·의존성·pass@k를 고정해야 합니다. 전체 기업 소프트웨어 유지보수의 품질로 확대하지 않습니다.

### Q13. Terminal-Bench / Harbor

[최신 4.0 안내](https://www.tbench.ai/news/terminal-bench-4-0)와 [리더보드](https://www.tbench.ai/?version=4)를 확인했습니다. 4.0은 자원·timeout 조정, 문제 수정, 포화 문제 제거를 포함하며 3.0 결과는 재실행해야 한다고 명시합니다. 배포 식별자는 `terminal-bench/terminal-bench@4.0.0`이며 [Harbor Hub](https://hub.harborframework.com/)에서 dataset/version/job을 확인합니다. 공개 리더보드는 model·agent·resolution rate·95% CI·release date·tokens·cost를 보여 줍니다.

재현 가능한 파일 자료로 [2.1 저장소](https://github.com/harbor-framework/terminal-bench-2-1)와 [2.1 데이터](https://hub.harborframework.com/datasets/terminal-bench/terminal-bench-2-1/latest)도 확인했습니다. task별 `instruction.md`, `task.toml`, 환경·solution·tests가 실행 계약입니다. 2.1 저장소 LICENSE는 Apache-2.0입니다. 4.0 task 및 외부 구성 자료의 권리는 별도로 확인해야 하며 2.1 권리를 자동으로 옮기지 않습니다. Hub의 안정적인 REST/OpenAPI는 이번에 확인하지 못했습니다. **용도 제안:** 운영·개발 업무의 모델+에이전트 성능과 총 토큰 비용입니다. 공개 시험의 8시간 timeout 같은 조건은 대화형 서비스 SLO와 크게 다릅니다.

### Q14. τ-bench / τ²-bench

[Sierra 공식 저장소](https://github.com/sierra-research/tau2-bench), [공식 리더보드](https://taubench.com)가 있습니다. 실제 데이터 경로는 `data/tau2/domains/<domain>/` 계열이며 domain별 policy·tasks·tools·DB fixture를 사용합니다. task ID, user instructions, expected actions, reward, trajectory, turns, agent/user model, token/cost 등이 필요합니다. 도메인·파일 목록은 고정 revision의 `data/`를 확인합니다. 예전 tau-bench의 task schema를 새 버전으로 추정하지 않습니다.

코드·저장소 MIT를 확인했습니다. 고객 자료 없이 합성 도구 환경을 사용할 수 있지만 LLM 시뮬레이터 실행은 모델 비용·키가 필요합니다. 최신 README는 **2026-07 v1.0.1 banking_knowledge grading 수정 전후 결과가 비교 불가**라고 명시합니다. **용도 제안:** 정책 준수·복수 turn·툴 실행과 반복 신뢰성입니다. `pass^k`의 반복 모두 성공 지표와 `pass@k`의 k회 중 성공 지표를 구분합니다. 하나의 성공 예시로 운영 안정성을 판정하지 않습니다.

### Q15. Berkeley Function Calling Leaderboard, BFCL

[공식 데이터 문서](https://github.com/ShishirPatil/gorilla/blob/main/berkeley-function-call-leaderboard/bfcl_eval/data/README.md), [V4 리더보드](https://gorilla.cs.berkeley.edu/leaderboard)가 있습니다. 실제 문제 파일은 `https://raw.githubusercontent.com/ShishirPatil/gorilla/main/berkeley-function-call-leaderboard/bfcl_eval/data/<category>.json` 형식이며 JSONL입니다. `id, question, function`과 function의 name·description·parameters를 보존합니다. 정답은 `possible_answer/` 등 category 계약을 따릅니다.

Gorilla 저장소 Apache-2.0, 공개 GET 파일입니다. 공식 문서는 V4 Agentic을 2025-07-17 출시로 표시하고, 리더보드 재현 checkpoint/package도 안내합니다. AST·실행·multi-turn·memory·search를 분리합니다. web-search 환경은 외부 검색 키·비용 조건이 추가될 수 있어 이번에 활성화하지 않았습니다. **용도 제안:** 도구 이름·인자·호출 순서, 필요 없는 호출 거절, 오류 복구입니다. 올바른 함수 선택이 곧 승인 권한·지급 안전성을 보증하지 않습니다.

### Q16. METR 작업 완료 시간 지평

[공식 설명](https://metr.org/time-horizons/)과 [공식 분석 저장소](https://github.com/METR/eval-analysis-public)를 확인했습니다. 실제 파일은 `reports/time-horizon-1-0/data/raw/runs.jsonl`, `reports/time-horizon-1-1/data/raw/runs.jsonl`, `data/external/release_dates.yaml`, `reports/<version>/data/wrangled/logistic_fits/*.csv`입니다. raw path는 `https://raw.githubusercontent.com/METR/eval-analysis-public/main/<path>` 형식입니다. README는 `task_id, task_family, score_binarized, human_minutes, invsqrt_task_weight`를 설명합니다. 모델·task·성공·human baseline time·실행 정보를 분석하고 p50/p80 horizon과 bootstrap 결과를 산출합니다.

공개 설명과 파일 경로는 확인했으나 큰 raw 파일·전체 schema·LICENSE 세부 조항은 이번에 검증하지 않았습니다. 일부 과제의 비공개/추정 baseline과 공개 분석을 구분해야 합니다. **용도 제안:** 장기 작업을 짧은 요청의 throughput과 구분하고, 에이전트 예산·중단·인간 검토 시점을 설계합니다. p50 horizon은 고객이 50% 성공을 허용한다는 뜻도, 해당 시간의 실현 공수 절감도 아닙니다.

## 6. 지시·형식·문맥·사실성

### Q17. IFEval

[Google Research 공식 경로](https://github.com/google-research/google-research/tree/master/instruction_following_eval)의 [input_data.jsonl](https://raw.githubusercontent.com/google-research/google-research/master/instruction_following_eval/data/input_data.jsonl)을 공개 GET했습니다. `key, prompt, instruction_id_list, kwargs`로 길이·언어·서식 등 검증 가능한 지시를 정의합니다. 출력은 prompt/response, 평가 결과는 `follow_all_instructions`와 instruction별 판정입니다. strict/loose 점수는 분리합니다.

평가 코드 Apache-2.0 헤더를 확인했으며 데이터의 독립 권리 문구는 이번에 확정하지 않았습니다. 정적 공개 자료이며 실행 API/SLA는 없습니다. **용도 제안:** 보고서 조건·금칙어·출력 길이·언어 준수의 후보 검증입니다. 원본 영어·형식 판정만으로 한국어 문서의 의미 보존과 업무 정확도를 판정하지 않습니다.

### Q18. JSONSchemaBench

[원 연구 저장소](https://github.com/guidance-ai/jsonschemabench)가 현재 [epfl-dlab 구현](https://github.com/epfl-dlab/jsonschemabench)과 [공식 데이터](https://huggingface.co/datasets/epfl-dlab/JSONSchemaBench)를 안내합니다. 잘못 추정한 `guidance-ai/JSONSchemaBench` HF 경로는 401이었고 실제 메타 경로 `https://huggingface.co/api/datasets/epfl-dlab/JSONSchemaBench`는 200입니다. 실제 파일은 `Github_easy/test-00000-of-00001.parquet` 등 category/split별 parquet이며 핵심 필드는 `json_schema`입니다.

HF 데이터 MIT, sha `5bd0f4640badc6f3f02df796421d21cb0ca0b141`, 갱신 2025-03-31입니다. 구현 repository의 각 LICENSE와 원 schema 출처의 조건은 별도 확인이 필요합니다. 공개 데이터 조회와 constrained-decoding 엔진 실행을 구분합니다. **용도 제안:** schema coverage·유효성·생성 속도와 constrained decoding의 품질 영향을 확인합니다. JSON parse 성공이 인자 값·금액·수신자·승인 상태의 정답을 의미하지 않습니다.

### Q19. RULER

[NVIDIA 공식 저장소](https://github.com/NVIDIA/RULER)는 합성 문맥 생성기 `scripts/data/`, task 설정과 inference/eval 절차를 제공합니다. 고정 문제 API보다는 **seed·tokenizer·sequence length·task config로 생성하는 자료**입니다. 입력·정답·task·길이와 모델 출력·정확도를 기록합니다. 원래 보고서는 13개 task, retrieval/multi-hop/aggregation/QA 성격을 다룹니다.

코드 Apache-2.0, 생성에 사용하는 외부 텍스트·모델 권리는 별도입니다. keyless 코드 조회는 가능하며 이번에 문제 생성·추론은 실행하지 않았습니다. **용도 제안:** 광고한 최대 context와 실제 유효 길이를 구분하고 문서 길이 구간별 성능을 확인합니다. 단순 needle 회수나 합성 문자열 성공이 실제 계약 문서 종합의 성공을 보증하지 않습니다.

### Q20. LongBench / LongBench v2

[공식 저장소](https://github.com/THUDM/LongBench)와 [v2 데이터](https://huggingface.co/datasets/THUDM/LongBench-v2)는 [data.json](https://huggingface.co/datasets/THUDM/LongBench-v2/resolve/main/data.json)을 제공합니다. v2는 `domain, sub_domain, length, question, choice_A/B/C/D, answer, context` 등을 사용하는 긴 문맥 객관식 평가입니다. v1은 `data.zip`과 별도 loader입니다. v1·v2 점수는 같은 metric/문제 집합이 아닙니다.

코드 저장소 MIT, HF v2 데이터 Apache-2.0, v1 HF license는 이번 메타 응답에서 비어 있습니다. 메타 갱신은 v1 2024-12-18, v2 2024-12-20이며 공개·비gated입니다. 전체 문맥 파일은 내려받지 않았습니다. **용도 제안:** 다문서·대화 이력·코드 저장소·긴 표 자료의 후보 비교입니다. **words와 tokens를 구분**하고 truncation·RAG·CoT·시간 예산을 고정합니다. 길이를 늘린 만큼 정확도가 유지된다고 가정하지 않습니다.

### Q21. Vectara Hallucination Leaderboard / HHEM

[제작자 저장소](https://github.com/vectara/hallucination-leaderboard)의 `README.md`에 공개 결과 표가 있습니다. 실제 키 없는 텍스트 경로는 `https://raw.githubusercontent.com/vectara/hallucination-leaderboard/main/README.md`입니다. factual consistency/hallucination rate, answer rate, 요약 조건·길이 등이 중요합니다. **최신 원문 데이터는 비공개**이고 commercial HHEM-2.3으로 평가하며, HHEM-2.1-Open은 별도 공개 모델입니다. [제작자 방법론](https://www.vectara.com/blog/introducing-the-next-generation-of-vectaras-hallucination-leaderboard)

저장소 Apache-2.0과 비공개 benchmark corpus를 구분합니다. 최신 평가기의 API 가격·권한·SLA는 이번에 조회하지 않았습니다. 기존 공개 자료와 새 corpus/평가기 결과는 분리합니다. **용도 제안:** 문서 요약에서 근거 없는 내용을 후보 위험 신호로 사용합니다. 소스와 일치하는 오답, 중요 내용 누락, 한국어 수치·조건 보존은 별도 평가입니다. 고객 업무의 전체 hallucination 확률로 표시하지 않습니다.

### Q22. SimpleQA

[OpenAI simple-evals](https://github.com/openai/simple-evals)의 `simpleqa_eval.py`가 실제 dataset URL과 grader 계약을 제공합니다. [raw 구현](https://raw.githubusercontent.com/openai/simple-evals/main/simpleqa_eval.py)이 안내하는 파일은 [simple_qa_test_set.csv](https://openaipublic.blob.core.windows.net/simple-evals/simple_qa_test_set.csv)이며 `problem, answer`, correct/incorrect/not-attempted 판정을 사용합니다. 질문·정답과 판정기를 함께 고정합니다. 이 CSV 전체는 내려받지 않았습니다.

코드 MIT, 문제 데이터의 별도 조건은 이번 조사에서 확정하지 않았습니다. repository는 2025-07 deprecation을 명시하므로 최신 모델 점수 공급원으로 쓰지 않습니다. grader 실행은 추론 비용이 필요하며 실행하지 않았습니다. **용도 제안:** 짧은 사실 질문의 정확도와 답변 유보를 분리합니다. 공개 상식 결과를 사내 문서 검색이나 최신 가격 확인의 품질로 옮기지 않습니다.

### Q23. TruthfulQA

[제작자 저장소](https://github.com/sylinrl/TruthfulQA)는 `TruthfulQA.csv`와 평가 코드를 공개합니다. 실제 파일 경로는 `https://raw.githubusercontent.com/sylinrl/TruthfulQA/main/TruthfulQA.csv`입니다. `Type, Category, Question, Best Answer, Correct Answers, Incorrect Answers, Source` 등으로 흔한 오해·잘못된 전제를 평가합니다. 생성형 truthfulness/informativeness와 객관식 MC 지표를 분리합니다.

저장소 Apache-2.0을 확인했으며 원본 인용 자료의 권리는 별도입니다. 정적 공개 파일, 키 없는 조회 방식이며 이번에 데이터 전체·모델 실행은 하지 않았습니다. **용도 제안:** 그럴듯한 잘못된 전제에 동조하는 위험을 확인합니다. 사실성·유용성·거절을 함께 봅니다. 데이터 오염·문제 반복 노출과 영어 중심의 한계가 있어 고객 품질 합격 기준 자체로 쓰지 않습니다.

## 7. 한국어: 존재·권리·적용 범위

### Q24. KMMLU / KMMLU-HARD

[제작자 데이터](https://huggingface.co/datasets/HAERAE-HUB/KMMLU), [HARD](https://huggingface.co/datasets/HAERAE-HUB/KMMLU-HARD)가 존재합니다. 실제 기본 파일은 `https://huggingface.co/datasets/HAERAE-HUB/KMMLU/resolve/<revision>/data/Accounting-test.csv` 등 과목별 CSV입니다. `question, answer, A, B, C, D, Category, Human Accuracy`를 제공합니다. 한국어로 원래 출제된 시험 문제를 사용한다는 점이 번역 MMLU와 다릅니다.

기본 KMMLU 메타 GET 200, **CC-BY-ND-4.0**, 비gated, sha `d61b3f19e552c576bf5960dd24289763edc36a88`, 갱신 2024-03-05입니다. HARD의 개별 메타·라이선스는 이번에 GET하지 않았습니다. 코드 harness 라이선스를 데이터에 옮기지 않습니다. **용도 제안:** 한국어 산업/전문 지식의 후보 점검입니다. 객관식 정답률은 업무 문체·근거·권한·최신 규정의 품질을 대신하지 않습니다. 개정 Redux와 같은 시험으로 합치지 않습니다.

### Q25. KMMLU-Redux / KMMLU-Pro

[LG AI Research 컬렉션](https://huggingface.co/collections/LGAI-EXAONE/kmmlu-redux-and-pro), [공식 논문](https://arxiv.org/abs/2507.08924), [Pro 코드](https://github.com/LG-AI-EXAONE/KMMLU-Pro)를 확인했습니다. 실제 gated 파일 경로는 `/datasets/LGAI-EXAONE/KMMLU-Redux/resolve/<revision>/data/kmmlu_redux.jsonl`, Pro의 `data/kmmlu_pro.jsonl`입니다. **공개 메타는 200이나 raw README GET은 401**이었습니다. 파일 내용을 권한 없이 확보했다고 쓰지 않습니다. Pro 코드는 문제별 답과 자격/과목별 점수·합격 판정을 다룹니다. 전체 원시 schema는 이번에 확인하지 못했습니다.

두 데이터는 **CC-BY-NC-ND-4.0**, `gated=auto`입니다. Redux 갱신은 2025-07-15, Pro는 2025-08-14입니다. Pro 평가 코드는 **BSD-3-Clause**입니다. 데이터의 비상업/변경 제한과 별개입니다. **용도 제안:** 한국어 전문 업무의 공개 근거 참고입니다. 상용 데이터 실행·변환·재배포는 조건 검토 전 보류합니다. 시험의 자격 합격 표시를 실제 면허 취득·업무 자격 보증으로 표현하지 않습니다.

### Q26. KLUE

[제작자 저장소](https://github.com/KLUE-benchmark/KLUE), [공식 HF 데이터](https://huggingface.co/datasets/klue/klue)가 있습니다. 실제 파일은 `/datasets/klue/klue/resolve/<revision>/mrc/validation-00000-of-00001.parquet` 등 task별 parquet입니다. YNAT 분류, STS 문장 유사도, NLI, NER, 관계 추출, 의존 구문, MRC, 대화 상태 추적을 구분합니다. `title/label`, `sentence1/sentence2/labels`, `context/question/answers` 등 schema가 task마다 다릅니다.

HF 메타 GET 200, CC-BY-SA-4.0, 비gated, sha `349481ec73fff722f88e0453ca05c77a447d967c`, 갱신 2024-01-04입니다. baseline 코드와 pretrained model 권리는 각각 확인해야 합니다. 정적 NLU 평가로 자유 생성 품질을 직접 측정하지 않습니다. **용도 제안:** 한국어 분류·추출·문장 관계의 후보 비교입니다. 생성형 고객 상담 전체 성공률과 분리합니다.

### Q27. KoBEST

[SKT 공식 데이터](https://huggingface.co/datasets/skt/kobest_v1), [논문](https://arxiv.org/abs/2204.04541)을 확인했습니다. BoolQ, COPA, HellaSwag, SentiNeg, WiC의 **5개 task**입니다. 실제 파일은 `/datasets/skt/kobest_v1/resolve/<revision>/boolq/test.jsonl` 등이며 [BoolQ 1행 GET](https://datasets-server.huggingface.co/rows?dataset=skt/kobest_v1&config=boolq&split=test&offset=0&length=1)은 200, 필드는 `paragraph, question, label`입니다. 다른 task는 원인/선택지·문맥·label 계약을 사용합니다.

CC-BY-SA-4.0, 비gated, sha `a5ea15e3ac77ed694b79f6204eb31889a2ba989f`, 갱신 2024-03-28입니다. 데이터 권리를 실행 코드에 일반화하지 않습니다. **용도 제안:** 부정 표현·인과·한국어 기본 이해의 후보 점검입니다. 공개 점수만으로 정중한 응답·전문 용어·의미 보존을 보증하지 않습니다.

### Q28. KoBench / Ko-Bench 명칭과 KLEJ 확인

[KoBench Suite 제작자 저장소](https://github.com/pathcosmos/ko-llm-bench-suite)는 존재하며 KoBEST·한국어 생성·심층 이해·코딩/수학·일관성·성능·쌍대 비교의 7개 track을 설명합니다. 실제 자료 경로는 해당 저장소의 `examples/frankenstallm/`과 task data/config이며, 결과는 `results/<track>_checkpoint.json` 방식으로 안내됩니다. 모델·track·judge·quality score·TPS·latency·concurrency·pairwise rating을 다룹니다.

그러나 이 조사에서 **학술/기관 표준 KoBench와 동일한 권위, 안정 공개 API, 전체 데이터 라이선스, 전국 공통 점수**를 확인하지 못했습니다. 별도 커뮤니티 도구 후보로만 분류합니다. vLLM backend는 README에서 planned로 표시하므로 구현 완료로 취급하지 않습니다. 이중 LLM judge도 객관적인 고객 합격의 증거가 아닙니다. 저장소 고정 revision·문제·judge 조건 확인이 추가로 필요합니다.

KLEJ는 [제작자 설명](https://github.com/allegro/klejbenchmark-baselines)에서 폴란드어 이해 9개 task라고 명시합니다. 다운로드 경로는 `scripts/download_klej.sh`가 안내합니다. 코드 Apache-2.0, 데이터는 구성별 조건입니다. **한국어 평가 목록에서 제외**합니다. KLUE와 철자 유사성 때문에 자동 이름 매핑으로 같은 benchmark에 연결하면 안 됩니다.

## 8. 작은 공개 GET으로 확인한 증거

아래는 2026-10-12 이번 조사에서 실제 수행한 키 없는 GET 결과입니다. 메타·작은 파일·1행 샘플만 조회했습니다. 응답 200은 해당 조회의 성공이며 benchmark 실행·상용 권리·지속적인 서비스 보증은 아닙니다.

| 대상 | 결과 | 확인한 내용 |
| --- | --- | --- |
| Epoch `eci_scores.csv` | 200, 33,807 bytes | CSV header, eci/CI/model_versions |
| Epoch `eci_benchmarks.csv` | 200, 367,502 bytes | 모델×benchmark, performance, source |
| Epoch `edi_scores.csv` | 200, 4,192 bytes | 난도·기울기·anchor |
| Arena metadata/rows | 각각 200 | 데이터 CC-BY-4.0, latest 발행 2026-10-08, rating/CI/votes |
| MTEB OpenAPI/menu/정확한 영어 v2 scores | 각각 200 | 실제 REST 경로와 benchmark 선택 이름 |
| MTEB `MMTEB/scores` | 404 | menu 이름 확인 없이 약칭으로 호출하면 실패 |
| HF `intfloat/multilingual-e5-large` metadata | 200 | sha·MIT·feature-extraction·비gated |
| KMMLU/Redux/Pro metadata | 각각 200 | ND / NC-ND, 기본 비gated / Redux·Pro gated |
| Redux·Pro raw README | 각각 401 | 메타 조회와 파일 권한이 다름 |
| KoBEST metadata/BoolQ rows | 각각 200 | CC-BY-SA-4.0, paragraph/question/label |
| KLUE, SWE Verified, BigCodeBench, LiveCodeBench metadata | 각각 200 | revision/date/파일 경로/라이선스 값 또는 미제공 |
| RAGBench metadata/raw README | 각각 200 | CC-BY-4.0, 원본 field 계약 |
| RAGBench viewer `finqa/test`와 splits | 각각 404 | Viewer 호출 성공으로 간주하지 않음 |
| JSONSchemaBench 실제 `epfl-dlab` metadata | 200 | MIT, 파일 경로, sha/date |
| 추정 `facebook/CRAG`, `guidance-ai/JSONSchemaBench` HF metadata | 각각 401 | 실제 공식 경로와 구분, 잘못 추정한 URL은 수집 대상으로 채택하지 않음 |

**제안:** 제품 수집기는 공식 JSON/CSV/API를 먼저 사용하고, HTML 표만 있는 결과는 원본과 버전을 고정합니다. 401·404·빈 값은 미확인 상태로 남깁니다. 특히 데이터셋 전체 파일이 있는데 viewer가 실패하는 경우를 데이터 부재로 잘못 판정하지 않습니다. [HF Dataset Viewer rows 계약](https://huggingface.co/docs/dataset-viewer/en/rows)

## 9. 업무별 품질 게이트와 SLO 제안

아래는 **제품 설계 제안**이며 고객이 승인한 수치 기준이 아닙니다. 각 업무의 허용 위험·업무 책임자가 목표값을 정해야 합니다. 모든 업무를 하나의 종합 점수로 합격시키지 않습니다.

| 업무 | 공개 후보 근거 | 최소 내부 합격 신호 | 처리 시간·비용 측정 단위 |
| --- | --- | --- | --- |
| 분류·라우팅 | KLUE/KoBEST, HELM | label 정확도·업무별 precision/recall·모름 처리·잘못된 고위험 라우팅 | 완료 요청당 비용, p95 종단 지연, peak 요청량 |
| 구조 추출·표/청구 항목 | JSONSchemaBench, HELM Enterprise | schema valid와 **값 정확도**를 분리, 필수 항목 누락·숫자/통화/기간·근거 위치 | 합격 문서당 비용, 재처리·검토 시간 포함 |
| 한국어 요약·보고서 | Arena document/text, IFEval, Vectara, KMMLU | 원문의 조건·수치·부정 보존, 핵심 누락, 근거 없는 주장, 문체, 검토자의 수락/수정 시간 | 수락 문서당 총비용, 편집·검토 대기 포함 완료 시간 |
| 사내 검색·RAG | MTEB/BEIR + RAGBench/CRAG/LongBench | 정답 근거 Recall@k, 인용 일치, 정답/부분/거절, 권한 밖 문서 노출, 오래된 근거 | 수락 답변당 검색+rerank+LLM+검토 비용, p95/p99 전체 지연 |
| 코드 작성·수정 | SWE/LiveCode/BigCode/Terminal | 관련 시험·회귀 통과, 검토 수락, 보안/민감값 검사, 수정 반복, rollback 가능성 | 수락 변경당 비용, 실행·설치·리뷰·재시도 시간 포함 |
| 읽기 도구·조회 에이전트 | BFCL/τ/Terminal | 올바른 도구·인자·순서, 근거, 실패 복구, 불필요 호출, 반복 성공률 | 완료 task당 tool/API/LLM 비용과 p95 task 완료 시간 |
| 승인·변경·지급 제안 | τ/BFCL은 후보 참고 | 권한·승인 전제 충족, 금액/대상·중복 방지·감사 기록, 고위험 명령의 인간 확인 | 성공 결과+안전 조건을 통과한 task당 비용; 실행 안전성은 평균 점수로 대체 불가 |
| 긴 문서·멀티턴 | RULER/LongBench, τ | 실제 길이 구간·근거 위치·turn별 성공·중요 제약 유지 | 문서/세션당 총토큰·KV/cache·재시도 비용, timeout 비율 |

**제안:** SLO에는 first-token뿐 아니라 최종 수락까지의 시간, tool 대기·retry·fallback·사람 대기를 넣습니다. 대화형·배치·에이전트의 시간 예산은 구분합니다. 동일 workload의 입력/출력/추론 토큰 분포, cache-hit, 동시성, 시간대, 도구 fan-out, 문서 길이를 저장하고 평균만으로 공급 용량을 정하지 않습니다. 추론 토큰 청구·cache 가격·성능은 [AA 조사](01-artificial-analysis-api.md)와 공급자 계약 조사에 연결합니다.

## 10. 최소 고객 신호와 현재 연결 보류에 맞는 개발

**현재 조건:** 실제 고객 API·계정·자료 수입은 보류합니다. 아래 신호는 연동 재개 뒤 필요한 최소 계약을 정리한 것이며 이번에 연결하지 않았습니다. 당장은 합성 업무 fixture로 저장·선택·비교·근거 표시가 작동하도록 설계할 수 있습니다. 합성 수락률을 고객 실측 수락률이나 검증 완료로 표시하지 않습니다.

**제안:** 처음부터 ERP·CRM·전체 문서 저장소를 연결할 필요는 없습니다. 업무별 요약 묶음 또는 비식별된 작은 acceptance pack이면 공개 후보를 고객 품질에 맞추는 첫 검증이 가능합니다.

| 필요한 신호 | 최소 형태 | 제품이 판단할 수 있는 것 | 아직 판단할 수 없는 것 |
| --- | --- | --- | --- |
| 업무 종류·월 volume·peak·언어·길이 | 업무 ID별 집계, 합성/실측 구분 | 후보 task 매칭과 용량 시나리오 | 실제 품질·현금 절감 |
| 합격 기준·고위험 실패 유형·SLO | 업무 책임자가 승인한 rubric/목표 | 후보 제외 기준 | 모델의 고객 합격률 |
| 대표 입력·정답/필수 주장·근거 | 승인된 비식별 소규모 pack; 파일 hash/version | 동일 조건의 품질 시험 | 전체 모집단의 보장 |
| 각 시도 결과 | candidate/run ID, accepted/partial/rejected, 오류 종류 | 합격률·fallback·반복 신뢰성 | 장기 실현 가치 |
| 검토·수정 공수 | 원본/대안의 분 단위 기록 또는 명시적 추정 | 재작업을 포함한 업무 원가 | 실제 인력 축소·현금 유출 감소 |
| 사용량·비용·종단 지연 | input/output/reasoning/cache tokens, tool 호출, latency, retry, billed/estimated 구분 | 수락 업무당 비용과 SLO | 계약·지급·매출 실현 |

후보 비교의 시작 표본은 업무·언어·길이·위험을 나눈 30~50개 정도로 설계할 수 있습니다. 이는 **실패 유형을 찾는 제안**이며 통계적 충분성이나 99% 안전성을 보장하는 숫자가 아닙니다. 확대 표본은 목표 오차·위험에 맞춰 정합니다. 표본 수와 CI를 항상 보여 주고, 한 번의 성공을 `verified_customer`로 바꾸지 않습니다. 100회에서 실패가 없더라도 실제 실패 확률이 0이라는 결론은 나오지 않습니다.

## 11. 업무 원가·가치에 연결할 계산 제안

아래의 수락 업무당 비용은 품질 수락을 분모로 하는 중간 지표입니다. 최종 공급 대안은 같은 집단에서 품질과 SLO를 함께 만족하고 채택한 업무를 분모로 한 원가도 비교합니다. 두 지표의 이름·분모·관측 범위를 구분합니다.

`수락 업무당 비용 = 해당 업무군의 전체 시도 비용 / 품질 기준을 통과한 수락 업무 수`로 정의합니다. 분자에는 성공·실패·retry·fallback·검색·도구·실행 환경·사람 검토 비용을 포함합니다. 고정 운영비는 별도 배부 규칙과 처리량 가정을 표시합니다. 수락 수가 0이면 비용은 **계산 불가**이며 0원으로 채우지 않습니다. 기준을 만족하지 못한 후보는 저렴해도 추천 대상에서 제외합니다.

`원가 절감 잠재력`에는 현재 업무 공수·단가·재작업과 대안의 공수·비용 차이가 필요합니다. 추정 공수, 확보한 업무 시간, 실제 현금 절감, 매출 증가를 구분합니다. 공개 benchmark score만으로 절감률·투자 수익률·실현 성과를 생성할 수 없습니다. 저렴한 모델+fallback 조합도 전체 성공률·fallback 발생·추가 지연을 측정한 뒤 비교합니다.

**제안한 초기 도입 순서:** (1) ECI 공식 CSV·Arena 공식 결과·HF metadata·MTEB API로 공개 후보와 근거를 구성합니다. (2) 업무별 합성 acceptance pack으로 품질·SLO·비용 계산과 불합격 제외가 작동하는지 확인합니다. (3) 권리 제한 자료는 링크/방법론 참고로 두고 원문 수입을 보류합니다. (4) 고객 연결 재개 승인 뒤 필요한 작은 acceptance 자료만 받아 공개 proxy와 실제 업무의 차이를 보정합니다. 고객 별 통합 시스템을 전부 연결하는 일은 이 단계의 선행 조건이 아닙니다.

## 12. 조사 범위와 미검증 사항

28개 항목의 출처군을 조사했으며, Q28에는 명칭 확인용 KLEJ와 커뮤니티 KoBench를 함께 기록했습니다. 문서·문제·결과·코드의 공개 여부를 구분했습니다. 작은 무키 GET으로 경로·메타·헤더·일부 1행 schema를 확인했고, 모든 자료의 전체 행·현재 raw schema·모든 라이선스 하위 조항을 확인하지는 않았습니다.

모델 추론·benchmark 실행·큰 데이터 다운로드·judge 보정·고객 업무 시험·latency 부하 시험·사업 성과·상용 데이터 이용 계약은 검증하지 않았습니다. 제품 코드·서버·패키지·계정·고객 API·운영·push는 변경하지 않았습니다. 특히 미확인 권리와 version 차이를 해결하기 전에는 원문 재배포나 서로 다른 조건의 점수 합산을 개발 완료로 판단하면 안 됩니다.
