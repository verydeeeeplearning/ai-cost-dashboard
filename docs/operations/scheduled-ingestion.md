# 출처 그룹별 예약 수집과 교차 검증 운영 절차

**상태**: 2D 단계 7-4의 로컬 구현을 마쳤다(2026-10-01). `vercel.json`의 예약 작업, 운영 환경 변수 `CRON_SECRET`·`INGESTION_CRON_ENABLED`, 운영 DB의 출처 등록, 마이그레이션 0014의 운영 적용은 사용자 승인을 받은 뒤 진행한다.
**관련 계획**: [2D 계획](../plans/PLAN_phase2d-enhancement.md)의 단계 7(Test 7.10, 7.11, Task 7.12, 7.13), [가격 자동 수집 운영 절차](price-ingestion.md)

## 구성

예약 수집은 출처 그룹마다 예약 작업 1개가 일일 수집 경로(I6)를 호출한다(E3). 먼저 그룹에 속한 출처의 그날 실행을 만들고 수집하며, 다음으로 남은 시간 안에서 그룹의 확인 작업을 실행한다. 한 요청의 시간 한도는 240초이고, 확인 작업은 남은 시간이 60초보다 적으면 시작하지 않는다. 따라서 시작하지 못한 확인 작업은 같은 날짜의 다음 호출이 이어서 실행한다.

그룹, 예약 시각, 커넥터의 그룹은 코드 1곳에서 관리한다. 예약 시각은 `src/infrastructure/ingestion/scheduled-groups.ts`의 `INGESTION_GROUP_SCHEDULES`에 있고, 커넥터의 그룹은 `src/infrastructure/ingestion/registered-source-connectors.ts`의 등록부에 있다. 또한 `vercel.json`에 수집 예약 작업이 있으면, 시험(`scheduled-groups.test.ts`)이 `ingestionCronEntries()`와 같은지 확인한다.

| 그룹 | 예약 시각(UTC) | 한국 시간 | 경로 | 확인 작업 |
| --- | --- | --- | --- | --- |
| `exchange-rates` | 00:05 | 09:05 | `/api/internal/ingestion/daily?group=exchange-rates` | 없음(검증한 환율은 수집 실행이 참고 fx 개정으로 추가) |
| `inference-api` | 00:10 | 09:10 | `/api/internal/ingestion/daily?group=inference-api` | 없음 |
| `gpu-rental` | 00:25 | 09:25 | `/api/internal/ingestion/daily?group=gpu-rental` | 없음 |
| `aggregators` | 00:40 | 09:40 | `/api/internal/ingestion/daily?group=aggregators` | 집계기 교차 검증 |
| `benchmarks` | 00:55 | 09:55 | `/api/internal/ingestion/daily?group=benchmarks` | Epoch AI 성능 자료 변경 확인 |

그룹을 지정하지 않은 호출(`/api/internal/ingestion/daily`)은 기존과 같이 모든 자동 수집 출처를 수집하고, 확인 작업은 실행하지 않는다. 반면 등록하지 않은 그룹 이름은 422(`VALIDATION_FAILED`)로 거부한다. 인증, Production 조건, `INGESTION_CRON_ENABLED` 조건은 [가격 자동 수집 운영 절차](price-ingestion.md)의 일일 예약 수집 절과 같다.

## 등록 출처

출처 행의 `connector_type`과 `parser_version`은 아래 표의 값과 같아야 한다. 값이 다르면, 수집 API는 `SOURCE_NOT_COLLECTABLE`로 거부한다. 출처 행은 운영 DB에 쓰기 전에 사용자 승인을 받아야 하며, 자동 발행(`auto_publish`)은 기본값인 끔으로 등록한다.

| 그룹 | `connector_type` | `parser_version` | 요청 대상 |
| --- | --- | --- | --- |
| inference-api | `anthropic-pricing-page` | `anthropic-pricing-md/1` | https://platform.claude.com |
| inference-api | `openai-pricing-page` | `openai-pricing-md/1` | https://developers.openai.com |
| inference-api | `deepinfra-models` | `deepinfra-models/1` | https://api.deepinfra.com |
| inference-api | `novita-models` | `novita-models/1` | https://api.novita.ai |
| inference-api | `cerebras-models` | `cerebras-models/1` | https://api.cerebras.ai |
| inference-api | `sambanova-models` | `sambanova-models/1` | https://api.sambanova.ai |
| inference-api | `gemini-pricing-page` | `gemini-pricing-md/1` | https://ai.google.dev |
| inference-api | `xai-models-page` | `xai-models-md/1` | https://docs.x.ai |
| inference-api | `cloudflare-workers-ai-pricing` | `cloudflare-workers-ai-md/1` | https://developers.cloudflare.com |
| inference-api | `aws-bedrock-price-list` | `aws-bedrock-price-list/1` | https://pricing.us-east-1.amazonaws.com |
| inference-api | `azure-foundry-prices` | `azure-foundry-prices/1` | https://prices.azure.com |
| inference-api | `oci-price-list` | `oci-generative-ai/1` | https://apexapps.oracle.com |
| gpu-rental | `azure-retail-prices` | `azure-retail-prices/1` | https://prices.azure.com |
| gpu-rental | `aws-price-list` | `aws-price-list/1` | AWS Price List API(공식 SDK) |
| gpu-rental | `oci-gpu-price-list` | `oci-gpu-prices/1` | https://apexapps.oracle.com |
| gpu-rental | `aws-ec2-on-demand-prices` | `aws-ec2-ondemand/1` | https://b0.p.awsstatic.com |
| gpu-rental | `verda-instance-types` | `verda-instance-types/1` | https://api.verda.com |
| gpu-rental | `vultr-plans-metal` | `vultr-plans-metal/1` | https://api.vultr.com |
| gpu-rental | `coreweave-pricing-page` | `coreweave-pricing-html/1` | https://www.coreweave.com |
| gpu-rental | `nebius-pricing-page` | `nebius-prices-html/1` | https://nebius.com |
| gpu-rental | `crusoe-pricing-page` | `crusoe-pricing-html/1` | https://www.crusoe.ai |
| gpu-rental | `digitalocean-gpu-pricing-page` | `digitalocean-gpu-html/1` | https://www.digitalocean.com |
| gpu-rental | `hyperstack-pricing-page` | `hyperstack-pricing-html/1` | https://www.hyperstack.cloud |
| gpu-rental | `hot-aisle-pricing-page` | `hot-aisle-pricing-html/1` | https://hotaisle.xyz |
| gpu-rental | `runpod-pricing-page` | `runpod-pricing-html/1` | https://www.runpod.io |
| gpu-rental | `google-cloud-gpu-pricing-page` | `google-cloud-accelerator-html/1` | https://cloud.google.com |
| aggregators | `openrouter-models` | `openrouter-models/1` | https://openrouter.ai |
| benchmarks | `inferencex-benchmarks` | `inferencex-benchmarks/1` | https://inferencex.semianalysis.com |
| exchange-rates | `frankfurter-ecb-rates` | `frankfurter-ecb/1` | https://api.frankfurter.dev (출처 종류 `fx`) |

## 예약 작업 적용 절차

예약 작업은 사용자 승인을 받은 뒤 적용한다. 먼저 사용자가 Vercel의 Production 환경에만 `CRON_SECRET`(32바이트 이상의 임의 값)과 `INGESTION_CRON_ENABLED=true`를 추가한다. 다음으로 `vercel.json`에 아래 항목을 추가하고, 사용자 승인을 받아 main에 반영한다. 반영하면 마이그레이션 0014(`scheduled_checks`)도 운영 DB에 적용된다. 마지막으로 다음 날 가격 관리 화면의 출처·수집 탭과 예약 확인 결과(I7)를 확인한다.

```json
"crons": [
  { "path": "/api/internal/ingestion/daily?group=inference-api", "schedule": "10 0 * * *" },
  { "path": "/api/internal/ingestion/daily?group=gpu-rental", "schedule": "25 0 * * *" },
  { "path": "/api/internal/ingestion/daily?group=aggregators", "schedule": "40 0 * * *" },
  { "path": "/api/internal/ingestion/daily?group=benchmarks", "schedule": "55 0 * * *" }
]
```

또한 Vercel 요금제의 예약 작업 개수와 실행 시각 정밀도 제한을 적용 전에 확인해야 한다. 요금제가 예약 작업 4개를 허용하지 않으면, 그룹을 지정하지 않은 작업 1개로 수집하고, 집계기 교차 검증과 성능 자료 확인은 `?group=aggregators`, `?group=benchmarks` 호출을 수동으로 실행한다.

## 집계기 교차 검증

집계기 교차 검증은 현재 공개 릴리스의 1차 단가와 집계기 4곳(OpenRouter, models.dev, LiteLLM, Shadeform)의 값을 비교한다. 집계기 값은 원본으로 발행하지 않으며, 결과는 날짜별 보고서 1건으로 `scheduled_checks`에 저장한다(L8). 따라서 교차 검증은 가격 후보, 변경 세트, 현재 가격 포인터를 바꾸지 않는다. 보고서의 항목은 3가지다.

| 항목 | 기준 | 담당자 조치 |
| --- | --- | --- |
| 경고(`warnings`) | 1차 값과 집계기 값의 차이가 20%를 넘는다. 지역별 1차 값이 여러 개이면 가장 가까운 값과 비교한다 | 1차 출처의 원문을 다시 확인한다. 1차 값이 맞으면 조치하지 않고, 1차 값이 틀리면 해석기를 수정한다 |
| 집계기 기준 가격(`references`) | 1차 출처가 없는 공급업체에서 서로 다른 집계기 2곳 이상이 같은 값을 기록했다 | 필요하면 공급업체 공식 페이지를 확인한 뒤 수동 입력으로 발행한다. 집계기 기준 가격을 그대로 발행하지 않는다 |
| 수동 확인 대상(`unresolved`) | 1차 출처가 없고, 집계기 2곳 이상의 값이 서로 다르다 | 공급업체 공식 페이지를 확인한다 |

비교 대상은 1차 가격이 있는 모델(다른 공급업체의 1차 가격 포함)과 GPU다. 예를 들어 2026-09-30 원문의 집계기 값과 1차 가격 6건(gpt-oss-120b와 claude-opus-5-5의 입력 단가 4건, H100 GPU 가격 2건)으로 실행하면, 집계기 기준 가격은 12건, 수동 확인 대상은 3건이었다. 수동 확인 대상 중 Crusoe gpt-oss-120b 입력 단가는 LiteLLM 0.8, models.dev 0.05(USD/100만 토큰)로 조사 결과와 같은 불일치였다. 반면 번들 목록의 Nebius H100 가격 3.85와 Shadeform 값 3.87~3.98의 차이는 0.4~3.4%로 경고 기준보다 작다.

보고서는 가격 관리 권한(catalog.edit)으로 `GET /api/ingestion/checks`(I7)에서 조회한다. 응답은 확인 종류별 최신 결과이며, `payload.summary`는 개수와 집계기별 조회 상태, `payload.report`는 항목 전체다. 집계기 일부가 실패하면 나머지 집계기로 보고서를 만들고, 실패한 집계기를 `summary.feeds`에 `failed`로 기록한다. 반면 모든 집계기가 실패하면 보고서를 저장하지 않으므로, 같은 날짜의 다음 호출이 다시 시도한다.

## 성능 자료 변경 확인

성능 그룹은 InferenceX 성능 곡선을 수집한 뒤, Epoch AI 벤치마크 자료(CC BY 4.0)의 압축 파일을 내려받아 SHA-256을 번들 최신 모델 성능 스냅숏의 원문 해시와 비교한다. 결과의 `changed`가 true이면, 관리자는 `pnpm models:snapshot`으로 새 스냅숏을 만들고 검토한 뒤 커밋한다. 예약 실행은 스냅숏 파일을 만들거나 바꾸지 않는다. 또한 배포한 스냅숏 파일은 수정하거나 삭제하지 않는다.

## 수집 실패 복구

I6 응답의 `runs[].outcome`과 `checks[].outcome`으로 결과를 확인한다. 출처별 오류 코드의 조치는 [가격 자동 수집 운영 절차](price-ingestion.md)의 일일 조치 절을 따른다. 수집 실패와 확인 작업 실패는 모두 마지막 발행 버전을 유지하므로, 화면의 금액은 바뀌지 않는다.

| 결과 | 의미 | 조치 |
| --- | --- | --- |
| `runs[].outcome = executed` | 이번 호출에서 수집했다 | 실행 상태(`status`)가 `completed`가 아니면 일일 조치 절을 따른다 |
| `runs[].outcome = not_started` | 시간 한도 때문에 시작하지 않았다 | 조치하지 않는다. 다음 예약 호출이 먼저 재개한다 |
| `runs[].outcome = in_progress` | 다른 요청이 같은 실행을 진행 중이다 | lease(60초)가 끝난 뒤 결과를 확인한다 |
| `runs[].outcome = error` | 저장 오류 같은 서버 오류다 | 서버 로그의 요청 ID로 원인을 확인한다. 실행은 lease 만료 뒤 다음 호출이 재개한다 |
| `checks[].outcome = not_started` | 수집 뒤 남은 시간이 60초보다 적었다 | 같은 그룹을 수동으로 한 번 더 호출한다. 이미 끝난 실행은 다시 수집하지 않는다 |
| `checks[].outcome = error` | 모든 집계기 또는 Epoch AI 조회가 실패했다 | 오류 코드를 확인하고, 원인이 해결되면 같은 그룹을 수동으로 호출한다 |

수동 호출은 운영 배포의 `CRON_SECRET`으로 인증한다. 키 값은 터미널 기록, 문서, 채팅에 남기지 않으며, 셸 환경 변수로만 전달한다.

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" "https://<운영 도메인>/api/internal/ingestion/daily?group=aggregators"
```

## 출처 추가 절차

새 출처는 다음 순서로 추가한다. 먼저 공급업체의 약관이 자동 수집을 허용하는지 확인하고, 계정 생성, 약관 동의, API 키 발급이 필요하면 사용자가 직접 수행한다. 다음으로 코드에 5가지를 추가한다.

1. 요청 범위: `source-registry.ts`의 `SOURCE_ENDPOINTS`에 origin, 경로 접두어, 필요하면 응답 크기 한도(`maxBytes`)를 등록한다. 경로 접두어는 '/'로 끝나지 않아야 한다.
2. 커넥터: 원문에 적힌 숫자만 사용하고, 단위 환산은 `units/source-units.ts`의 소수점 이동으로 정확하게 수행한다. 구조가 다른 응답은 `SOURCE_STRUCTURE_CHANGED`로 거부한다.
3. fixture와 시험: 실제 공개 응답을 `test/support/ingestion/`에 저장하고, 커넥터 시험과 공통 계약 시험(`connector-contracts.test.ts`)에 사례를 추가한다.
4. 등록부: `registered-source-connectors.ts`의 등록부에 커넥터 종류, 가격·성능 종류, 출처 그룹, 요청 방식, 생성 함수를 추가한다. 새 그룹이면 `INGESTION_GROUP_SCHEDULES`에 예약 시각도 추가한다.
5. 화면 문구: `catalog-management.ts`에 커넥터 이름과 새 문제 코드의 문구를 추가한다.

마지막으로 품질 명령을 통과한 뒤 사용자 승인을 받아 main에 반영하고, 사용자 승인을 받아 운영 DB에 출처 행을 등록한다. 해석기를 바꾸면 해석기 버전을 올리고, 출처 행의 `parser_version`도 같은 값으로 갱신한다.

## 알려진 제한

- CoreWeave 가격 페이지는 2026-10-01에 404를 반환했다. 따라서 운영 등록 전에 주소를 다시 확인해야 한다.
- Shadeform 문서는 API 키를 요구하지만, 2026-09-30에는 키 없이 응답했다. 인증이 추가되면 Shadeform 조회는 실패로 기록되고, 나머지 집계기로 보고서를 만든다.
- Google Cloud 가격 페이지는 약 5.9MB이므로 응답 한도를 8MiB로 설정했고, 페이지가 지역을 표기하지 않아 지역을 기록하지 않는다.
- 공급업체별 약관의 자동 수집 조항(DeepInfra, Novita, Cerebras, SambaNova, CoreWeave, Nebius, Verda, Shadeform, OpenRouter)은 운영 등록 전에 사용자가 확인해야 한다.
