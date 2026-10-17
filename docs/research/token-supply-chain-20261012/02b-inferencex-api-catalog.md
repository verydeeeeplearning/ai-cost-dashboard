# InferenceX 공개 API 50개와 추가 활용 범위

확인일은 2026-10-12입니다. [공식 API 문서](https://inferencex.semianalysis.com/api)와 [OpenAPI JSON](https://inferencex.semianalysis.com/api/openapi.json)을 확인했습니다. 공개 명세에는 **50개 경로·50개 GET 작업**이 있습니다. [원본 명세](inferencex-openapi-20261012.json)와 [파라미터·응답 스키마 목록 CSV](02b-inferencex-api-inventory.csv)를 보관했습니다. 로컬 파일 SHA-256은 `7b761617fc7915588442b319de56784e2f1501ce6b45d6a1992c0e78fcfbb8af`입니다. JSON 저장 때의 UTF-8 표현을 포함한 로컬 파일 해시입니다.

문서는 공개 읽기 작업이 인증을 요구하지 않는다고 명시합니다. 이번에 모든 경로를 실호출한 것은 아닙니다. `views`는 Beta 화면 데이터이며, 실측·보간·기본 가격·계산 결과가 섞일 수 있습니다. raw 측정의 단위·권리·측정 경계와 실제 19행 전력 표본은 [하드웨어 조사](02-inference-hardware.md)를 따릅니다.

## 1. 전체 경로 목록

모든 경로의 base는 `https://inferencex.semianalysis.com`입니다. 아래 활용 설명은 제품 설계 제안입니다. 응답 스키마·필수 파라미터는 CSV와 원본 명세에 있습니다.

| 그룹 | GET 경로 | 자료·Enterprise 판단 연결 |
| --- | --- | --- |
| views | `/api/v1/views/options` | 모델·하드웨어·엔진·지표·단위·기본 조건의 탐색 |
| views | `/api/v1/views/inference` | 동일 부하의 지연–처리량 비교 |
| views | `/api/v1/views/historical` | 엔진·하드웨어 조합의 과거 성능 변화 |
| views | `/api/v1/views/calculator` | 목표 응답 속도에서 보간한 처리량과 비용 |
| views | `/api/v1/views/fleet` | 전력 제약 아래 장비 수와 수명 기간의 계산 시나리오 |
| views | `/api/v1/views/evaluation` | 양자화·엔진별 평가 결과 비교 |
| views | `/api/v1/views/reliability` | 벤치마크 실행 성공/실패 분포 |
| views | `/api/v1/views/gpu-specs` | GPU의 사양·제품 변형과 비용 가정 |
| views | `/api/v1/views/overview` | 모델·GPU 비용 비교 행렬 |
| views | `/api/v1/views/rankings` | 선택한 조건에서의 GPU 비교 |
| views | `/api/v1/views/compare` | GPU 두 구성의 차이 |
| views | `/api/v1/views/first-token` | 첫 토큰 대기 병목 비교 |
| views | `/api/v1/views/cache-reuse` | 공유 prefix·캐시 재사용 부하 비교 |
| views | `/api/v1/views/profit-estimator` | 칩 시간당 수익/비용의 가정 계산 |
| views | `/api/v1/views/profit-estimator-per-gigawatt` | 전력 규모 기준의 수익 가정 계산 |
| views | `/api/v1/views/collectivex` | EP·KV 전송·swap 비용 비교 |
| views | `/api/v1/views/submissions` | 제출·측정 coverage 확인 |
| views | `/api/v1/views/current-inferencex-image` | 서빙 이미지 버전 확인 |
| views | `/api/v1/views/gpu-metrics` | 지정한 실행의 GPU 계측 |
| views | `/api/v1/views/video` | 영상 근거와 관련 비교 자료 |
| views | `/api/v1/views/ubenchx` | 메모리 대역폭 등 하위 하드웨어 병목 |
| external | `/api/v1/pareto` | 원 지표의 frontier와 hinterland 경계 |
| core | `/api/v1/availability` | 측정 자료가 존재하는 구성 찾기 |
| core | `/api/v1/benchmarks` | 실측 성능·유효한 전력·구성 행 |
| core | `/api/v1/benchmarks/history` | 실측 행의 시간 변화 |
| core | `/api/v1/workflow-info` | 실행·commit·재현 조건 |
| core | `/api/v1/evaluations` | task·정밀도·엔진·평가 지표 |
| core | `/api/v1/reliability` | 하드웨어/날짜별 성공 및 전체 실행 수 |
| external | `/api/v1/tco-feed` | 업무 길이·속도 조건별 처리량 점 또는 가중 점수 |
| external | `/api/v1/submissions` | 자료의 제출 coverage |
| external | `/api/v1/framework-releases` | 엔진 최신 release 확인 |
| external | `/api/v1/latest-images` | 최신 runtime image 확인 |
| datasets | `/api/v1/datasets` | 사용한 workload corpus 등록 정보 |
| datasets | `/api/v1/datasets/{slug}` | corpus의 고정 버전·구성 |
| datasets | `/api/v1/datasets/{slug}/conversations` | 대화 구조 목록 |
| datasets | `/api/v1/datasets/{slug}/conversations/{convId}` | 대화/하위 에이전트의 구조 |
| collectivex | `/api/v1/collectivex/latest` | 최신 통신 측정 sweep과 coverage |
| collectivex | `/api/v1/collectivex/runs` | 측정 run 목록 |
| collectivex | `/api/v1/collectivex/runs/{runId}` | 고정 run의 통신 측정 |
| diagnostics | `/api/v1/agentic-aggregates` | 에이전트 실행 지표의 분포 |
| diagnostics | `/api/v1/benchmark-siblings` | 관련 측정점과 구성 |
| diagnostics | `/api/v1/derived-agentic-metrics` | 에이전트 파생 지표 |
| diagnostics | `/api/v1/request-timeline` | 요청·큐·실행 시간 흐름 |
| diagnostics | `/api/v1/server-log` | 측정 서버 로그 |
| diagnostics | `/api/v1/server-log-search` | 전체 로그의 조건 검색 |
| diagnostics | `/api/v1/server-log-files` | 보관 로그 파일 목록 |
| diagnostics | `/api/v1/log-availability` | 로그 존재 여부 |
| diagnostics | `/api/v1/trace-availability` | trace 존재 여부 |
| diagnostics | `/api/v1/trace-histograms` | 요청 지연·trace 분포 |
| diagnostics | `/api/v1/trace-server-metrics` | 해당 측정의 서버 지표 |

그룹별 수는 views 21, core 6, external 5, datasets 4, collectivex 3, diagnostics 11입니다. API 경로의 `availability`는 공개 측정 구성의 존재 여부이며 공급업체 GPU 재고 API가 아닙니다.

## 2. 추가 활용과 잘못된 해석을 막는 조건

| 자료 | 확보 가능한 내용 | 적용 제안·경계 |
| --- | --- | --- |
| Pareto | rawModel·sequence·x/y metric·선호 방향을 명시한 비지배 관측 경계. 보간 없음 | 비용·지연·전력의 후보를 줄입니다. quality·지역·계약·예산 조건을 통과하지 않은 점은 제품의 최적 대안이 아닙니다. |
| TCO feed | ISL×OSL·목표 tok/s/user·날짜·points/scores·가중치·input 가치비. JSON/CSV | 처리량 근거로 사용합니다. 가중 점수는 고객 현금 원가가 아닙니다. 보간 여부·경계·근거 날짜를 보존합니다. |
| Calculator | Pareto 곡선의 Steffen–Hermite 보간·clamp·최근 측정점, costh/costr, input/output/total 비용 기준 | 직접 측정과 보간을 구분합니다. 목표의 상/하단 밖 결과를 확정 용량으로 사용하지 않습니다. 기본 해외 TCO 가정을 국내 요금으로 치환해야 합니다. |
| Fleet·profit | 전력 예산·활용률·단가·장비 수·기간·이용한 가격 근거 등 시나리오 | 상각 원가·임대료·수익 단가가 실제 계약/매출이 아닙니다. 자체 GPU 대안의 계산 방법을 참고하되 기업 사업성은 별도로 계산합니다. |
| Evaluation | task·metric·모델·엔진·정밀도·칩 구성·run provenance | 양자화/엔진 변경의 품질 퇴행 후보를 찾습니다. 고객 업무 수용률을 대신하지 않습니다. |
| Reliability | `n_success`, `total`, hardware, date | 벤치마크 재현 실패의 신호입니다. API 공급자 uptime·GPU 고장 확률·고객 SLA가 아닙니다. |
| CollectiveX | version 1 필수, EP/KV/swap sweep·run·commit·coverage·skip/fail, 일부 복사 지연 μs·payload GB/s | 대형 MoE·prefill/decode 분리·offload 병목의 근거입니다. payload bytes를 여러 번 세지 않고 pool별 조건을 유지합니다. 실행별 coverage와 미측정 조건을 표시합니다. |
| Trace·timeline·logs | 원인 확인 가능한 측정 실행별 시간·분포·계측·로그 존재 | 성능 이상을 조사합니다. 고객 production 로그나 모든 장애 이력이 아닙니다. |

정확한 필드·값·허용 파라미터는 [보관한 명세](inferencex-openapi-20261012.json)를 기준으로 합니다. `collectivex/latest`는 upstream refresh 실패 시 저장 run을 반환할 수 있으므로 이름의 latest보다 run 시점·source SHA를 확인합니다. 기본 응답에 모든 가능한 실측 필드가 채워진다고 가정하지 않습니다.

## 3. 실제 GET 확인과 다음 확보 순서

`/api/v1/views/options`를 무인증 GET으로 확인하고 [응답](02b-inferencex-options-sample.json)을 보관했습니다. `view`, `apiVersion`, `params`, 모델·시퀀스·정밀도·hardware·framework·specMethods·percentiles·metrics·defaults와 calculator/fleet 조건 영역이 반환됐습니다. 이 파일은 사용 가능한 선택 조건의 표본이며 실제 고객 가격·용량·결과가 아닙니다.

먼저 options → availability → benchmarks/evaluations를 연결해 측정 조건과 품질·SLO 비교를 만듭니다. 그다음 필요한 고정 run의 전력·trace·CollectiveX를 가져옵니다. TCO feed·calculator는 보간과 원가 가정의 교차 확인에 사용합니다. 모든 진단 API와 전체 DB를 초기 수집 대상으로 삼을 필요는 없습니다.

전체 50개 작업과 중복 없는 경로 목록을 기계적으로 검사했습니다. 나머지 49개를 이 보완 조사에서 모두 호출하지 않았으며, 앞선 조사에서 확인한 benchmarks/availability 결과는 02 문서에 있습니다. 원자료·화면 결과의 상업 재배포 범위는 개별 권리 확인이 남아 있습니다. 앱 코드는 복사하지 않았고 설치·제품 코드·고객 시스템·운영 설정은 변경하지 않았습니다.
