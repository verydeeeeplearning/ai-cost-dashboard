# ACP Token Supply Chain Optimizer: 공급 제약과 운영 위험 조사

조사 기준일은 2026-10-12입니다. 실제 고객 연결은 보류 상태이며, 이 문서는 공개 원본과 합성 시연 자료로 구현할 수 있는 판단 기준을 제안합니다. 공급 가격은 `03-supply-pricing.md`, 관측 연동은 `05-observability-integration.md`, 추론 하드웨어 성능은 `02-inference-hardware.md`와 연결합니다. 이 조사에서는 구현·설치·서버 실행·고객 API 호출·계정 생성·push를 하지 않았습니다.

## 1. 제품에 반영할 결론

**제안:** 최적화 단위는 모델 이름이 아니라 `모델 버전 × 판매·호스팅 경로 × 배포 방식 × 처리 지역 × 계약·정책 프로필`이어야 합니다. 같은 모델도 직접 API, Bedrock, Microsoft Foundry, 자체 호스팅에서 지역·수명·지원 기능·보관·배정 한도가 다를 수 있습니다. 적격 업무 공급은 이 경로가 업무의 품질·SLO·보안·용량 조건을 모두 충족할 때만 인정합니다.

공개 사실을 고객에게 적용한 결과는 아래 세 상태로 나눕니다.

| 판정 | 의미 | 제품 행동 제안 |
|---|---|---|
| 통과 | 필요한 조건과 적용 범위의 근거가 있습니다. | 비용·품질·처리시간 비교 후보로 포함합니다. |
| 제외 | 요구사항과 공개 또는 확정된 내부 조건이 충돌합니다. | 이유와 근거를 표시하고 배정에서 제외합니다. |
| 확인 필요 | 공개 자료로 고객별 조건을 판단할 수 없습니다. | 0이나 통과로 채우지 않고, 부족한 정책·계약·한도 근거를 표시합니다. |

**사실:** OpenAI 상태 페이지는 가용성을 tier·model·error type 전체의 합산으로 보고하며, 개별 고객의 가용성은 다를 수 있다고 명시합니다. **제안:** 공개 상태는 공급 위험 신호로 쓰고, 고객 실측 SLO와 계약 SLA는 별도 데이터로 둡니다. [OpenAI Status](https://status.openai.com/)

**사실:** Claude의 공개 rate limit은 최대 허용량이며 보장되는 최소 처리량이 아닙니다. **제안:** 공개 TPM을 확보한 공급량으로 계산하지 않습니다. `public_default_limit`, `assigned_limit`, `reserved_capacity`, `measured_qualified_throughput`을 구분합니다. [Claude rate limits](https://platform.claude.com/docs/en/api/rate-limits)

## 2. 상태·사고·정기 점검 데이터

### 확인한 공개 엔드포인트

아래 접근 확인은 웹 도구가 반환한 공식 공개 문서·JSON을 읽었다는 뜻입니다. 별도의 프로그램으로 HTTP 응답 코드·헤더·전송 지연을 시험하거나 전체 이력을 보관하지는 않았습니다. 실제 수집기의 동작 확인과 구분해야 합니다.

| 원본 | 접근 경로와 확인 | 주요 필드 | 비용·권한·갱신·한계 | 연결할 결정 |
|---|---|---|---|---|
| OpenAI 상태 | [summary JSON](https://status.openai.com/api/v2/summary.json), [incident JSON](https://status.openai.com/api/v2/incidents.json), [상태·이력 화면](https://status.openai.com/)을 읽었습니다. | `page.updated_at`, `status.indicator`, `components[].id/name/status`, `incidents[].id/status/impact/created_at/updated_at`, `incident_updates[].body/display_at` | 공개 읽기에는 키가 보이지 않습니다. 유료 tier·재배포 허락·고정 갱신 주기는 확인하지 않았습니다. API·ChatGPT·보고 경로를 component로 구분합니다. | 장애 시 해당 API 경로의 공급 배정을 줄이거나 대체 경로를 검토합니다. |
| Claude 상태 | [summary JSON](https://status.claude.com/api/v2/summary.json), [incident JSON](https://status.claude.com/api/v2/incidents.json), [upcoming maintenance JSON](https://status.claude.com/api/v2/scheduled-maintenances/upcoming.json)을 읽었습니다. | 위 공통 필드와 `started_at`, `resolved_at`, `components`, `affected_components`, `scheduled_maintenances` | 공개 읽기이며 [화면](https://status.claude.com/)에 Atom/RSS 링크도 있습니다. 예전 `status.anthropic.com` JSON은 이 웹 도구로 읽지 못해 새 공식 페이지 경로를 사용했습니다. 페이지에 사건이 없다는 사실이 모든 고객에게 장애가 없다는 증거는 아닙니다. | API 장애와 Console·사용량 보고 지연을 구분합니다. |
| Google Cloud 상태 | [incidents JSON](https://status.cloud.google.com/incidents.json)을 읽었습니다. | `id`, `begin/end`, `created/modified`, `external_desc`, `updates[].when/status/text/affected_locations`, `most_recent_update` | 키 없이 공개 JSON을 읽었습니다. 서비스·지역 적용 범위는 사건 본문과 location을 확인해야 합니다. 업데이트가 사건 시작보다 늦을 수 있습니다. | 추론뿐 아니라 storage 등 업무 경로가 의존하는 서비스의 장애도 연결합니다. |
| Statuspage 형식 | [Atlassian 공개 Status API 설명](https://status.atlassian.com/api) | summary/status/incidents 및 upcoming/active/all scheduled maintenance. 점검은 `scheduled_for`, `scheduled_until`, `status`, `components`를 제공합니다. | 공개 status 조회와 incident 등을 만드는 관리 API는 다릅니다. 예제 경로가 모든 공급사에서 지원되는 것은 아니므로 각각 검증해야 합니다. | 예정 점검과 업무 마감 시간이 겹치는 후보를 제외하거나 시간을 바꿉니다. |

**실제 관찰:** OpenAI summary에 나타난 2026-10-09 사건은 Compliance API 비용 데이터 지연이며 API Platform 요청에 영향이 없다고 설명합니다. **제안:** 보고 데이터가 늦다는 이유만으로 추론 공급을 중단하면 안 됩니다. 비용 데이터 신선도와 추론 가용성을 서로 다른 조건으로 평가합니다. [OpenAI summary 사건 본문](https://status.openai.com/api/v2/summary.json)

**실제 관찰:** Claude 2026-10-07 사건은 Console·Admin 사용량 보고 지연과 API 요청 정상 상태를 구분합니다. 다른 사건은 일부 조직이 spend limit에 도달한 것으로 잘못 처리되어 요청이 거절되었다고 설명하며 `impact: none`, `components: []`로 게시되었습니다. **제안:** `impact` 또는 component만으로 사건을 제거하지 말고 원문을 보존합니다. [Claude 공개 incident JSON](https://status.claude.com/api/v2/incidents.json)

**제안:** 수집기는 `source_id + incident_id`로 중복을 제거하고 수정 이력은 남깁니다. provider가 보고한 시작·종료와 게시·수집 시간을 분리합니다. 점검이 없는 빈 배열, source 접근 실패, 오래된 마지막 조회는 서로 다른 상태입니다. 예정 점검은 시작 전 경고이며, 실제 장애로 미리 계산하지 않습니다. 공개 사건이 모델·지역을 특정하지 않으면 해당 범위를 `unknown`으로 보존합니다.

**제안:** 기본 갱신은 status 5분, 사고 이력 1시간, 점검 1시간입니다. 이는 이 제품의 초안이며 공급사의 갱신 약속이나 권장 polling 값이 아닙니다. 실제 수집 전 rate limit·캐시·이용조건을 확인하고 실패 시 backoff합니다. 자동 fallback도 미리 통과한 대체 공급 경로 안에서만 허용합니다. 두 브랜드가 같은 호스팅 지역이나 기반 모델에 의존하면 독립적인 복구 경로로 가정하지 않습니다.

## 3. SLA와 업무 SLO는 다른 자료입니다

**사실:** [Amazon Bedrock SLA](https://aws.amazon.com/bedrock/sla/)는 계정·AWS 지역·월 청구 주기로 적용하며, 5분 구간의 요청과 HTTP 500 오류를 기준으로 가용성을 정의합니다. 99.9% 미만 구간부터 service credit 표가 있고 제외 조건과 요청 로그를 포함한 청구 절차가 있습니다. 이것은 응답 정확성·업무 마감·p95 지연을 보장하는 표가 아닙니다.

**사실:** [Vertex AI Platform SLA](https://cloud.google.com/vertex-ai/sla)는 covered service별로 수치와 조건이 다릅니다. 예를 들어 custom online prediction의 노드 조건이 있으며, 페이지에 표시된 수치를 모든 생성형 모델·모든 소비 방식에 적용할 수 없습니다. 조사 중 이 문서에서 생성형 모델별 SLA를 확정하지 않았습니다.

**사실:** Microsoft는 [deployment types](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/deployment-types)에서 Developer가 SLA 없는 평가용임을 설명하고, Batch의 24시간 목표가 더 오래 걸릴 수 있으며 실시간 SLA가 없다고 설명합니다.

**제안:** SLA 기록은 `contract_reference`, `service_scope`, `deployment_scope`, `measurement_window`, `error_definition`, `exclusions`, `claim_deadline`, `effective_date`로 보관합니다. 업무 SLO에는 품질 통과율·p95 완료시간·마감 준수율·허용 복구시간을 둡니다. 계약 목표와 공개 사고 빈도로 실제 SLO 달성을 대신 판정하지 않습니다. 현재 시연에서 계약 참조는 합성 ID이고 실제 체결·청구 권리를 의미하지 않습니다.

## 4. 모델 수명·이름·기능·용량

| 공개 원본 | 가져올 정보·접근 경로 | 접근 조건과 업데이트 | 구현에 필요한 판단 |
|---|---|---|---|
| [OpenAI deprecations](https://developers.openai.com/api/docs/deprecations)와 [changelog](https://developers.openai.com/api/docs/changelog) | 발표일, 종료일, exact model/endpoint, 대체 모델, 변경 설명을 공개 HTML에서 추출합니다. | 문서 조회에는 키가 없습니다. API 모델 목록 자체는 인증 경로이므로 이번에는 호출하지 않았습니다. 변경마다 근거 버전을 남깁니다. | 모델 ID와 API 종료를 별도로 추적합니다. 후보 종료가 업무 계획 기간 안에 들어오면 이전 비용·재평가 기간을 고려합니다. |
| [Claude model deprecations](https://docs.anthropic.com/en/docs/about-claude/model-deprecations) | Active/Legacy/Deprecated/Retired, 폐기일, 권장 대체 모델, API 파라미터 변경입니다. | 공개 모델에 최소 60일 전 안내를 설명합니다. 현행 목록은 변하므로 고정 최신 모델 이름을 보고서에서 확정하지 않습니다. | alias만 저장하지 말고 평가한 모델 버전을 남깁니다. retired 요청은 실패하므로 대체 모델의 업무 품질 검증을 먼저 준비합니다. |
| [Bedrock lifecycle](https://docs.aws.amazon.com/bedrock/latest/userguide/model-lifecycle.html) | 출시 시점에 따라 적용 정책이 다릅니다. 2026-09-07 이후 출시 모델 정책은 model card의 Legacy 기간·EOL 일자를 확인합니다. 공급 채널 날짜가 원 제작사와 다를 수 있습니다. | 공개 문서이며 실제 계정 모델 조회는 하지 않았습니다. | 원 제작사 날짜를 Bedrock에 그대로 복사하지 않습니다. Legacy에서 신규 PT 생성 제한 등이 생길 수 있어 종료일만 추적하면 부족합니다. |
| [Bedrock ListFoundationModels](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_ListFoundationModels.html) | 지역 control-plane의 `GET /foundation-models`; `modelSummaries` 안에 `modelId`, `modelArn`, `inputModalities`, `outputModalities`, `inferenceTypesSupported`, `customizationsSupported`, `modelLifecycle`이 있습니다. | AWS 인증·IAM이 필요하므로 문서만 읽었습니다. 일반 모델 목록은 해당 고객의 실제 호출 권한·배정량을 증명하지 않습니다. | 채널·지역별 후보 metadata를 구분합니다. 공개 기본값은 문서, 후속 실제 entitlement는 승인된 고객 연동에서 확인합니다. |
| [Gemini Models API](https://ai.google.dev/api/models) | `GET https://generativelanguage.googleapis.com/v1beta/models`, `models/{id}`. `name`, `baseModelId`, `version`, `inputTokenLimit`, `outputTokenLimit`, `supportedGenerationMethods`, `thinking`, `nextPageToken`입니다. | API key가 필요한 문서 예시이며 실제 API 호출은 하지 않았습니다. `pageSize`는 기본 50, 최대 1000입니다. | 입출력 문맥과 generation method를 확인합니다. 메서드 지원만으로 tool·JSON schema·고객 품질 통과를 선언하지 않습니다. |
| [OpenAI rate limits](https://developers.openai.com/api/docs/guides/rate-limits) | 공개 tier 표와 응답의 `x-ratelimit-limit/remaining/reset-requests/tokens`, `Retry-After`입니다. | 키 없는 문서 조회와 인증된 요청에서 나오는 실제 header를 구분합니다. 호출하지 않았습니다. | RPM·TPM뿐 아니라 quota/billing·ramp-rate·overload 원인을 나눕니다. 429라는 상태만으로 모든 경우를 재시도하지 않습니다. |
| [Claude rate limits](https://platform.claude.com/docs/en/api/rate-limits) | 조직 tier, RPM·ITPM·OTPM, `anthropic-ratelimit-*`, `retry-after`, 지출 상한 오류의 구분입니다. | 문서의 표준 한도와 실제 Console 한도가 다를 수 있습니다. token bucket이며 짧은 burst도 제한될 수 있습니다. | 공개 분당 한도를 일정한 초당 처리량으로 환산해 보장하지 않습니다. 입력·출력·burst를 나눠 capacity 시나리오를 계산합니다. |
| [Microsoft quotas and limits](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/quotas-limits?view=foundry) | 모델·배포 방식·지역·구독 기준의 공개 한도입니다. | 공개 문서이고 고객 Azure 구독의 실제 quota·남은 용량은 확인하지 않았습니다. | 동일 모델이어도 SKU와 region을 별도 후보로 두고 실제 배정량은 미확인으로 표시합니다. |
| [Bedrock PT 구매 조건](https://docs.aws.amazon.com/bedrock/latest/userguide/prov-thru-purchase.html) | Tokens와 Model Units 방식, 모델 지원, commitment와 MU 할당을 구분합니다. | MU를 구매하기 전 support를 통해 계정 할당 요청이 필요하다고 설명합니다. 실제 주문·승인은 하지 않았습니다. | 구매 가능한 상품과 이미 확보한 공급을 구분합니다. PTU/MU/token 수량을 같은 단위처럼 더하지 않습니다. |
| [Google Provisioned Throughput](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/provisioned-throughput) | 모델·지원 location을 지정하는 고정 비용·고정 기간의 예약 throughput입니다. | 공개 문서이며 모델별 처리량 기준이 다를 수 있습니다. 예약 생성·계약 확인은 하지 않았습니다. | 월 토큰 평균뿐 아니라 업무별 peak·마감·overage 경로를 비교합니다. |

**제안:** capability는 `모델 카탈로그에 기재`, `해당 공급 경로에서 제공`, `이 업무에서 검증`의 세 근거를 분리합니다. JSON/schema, 도구 호출, streaming, batch, multimodal, cache, fine-tuning, 문맥 길이는 모두 모델 버전과 endpoint에 연결합니다. 이름 alias 변경 또는 endpoint 기능 변경을 발견하면 관련 평가·시나리오를 재검증 대상으로 표시합니다. 카탈로그의 context limit은 품질이 유지되는 문서 길이가 아닙니다.

## 5. 처리 지역·보관·학습·DPA

**사실:** OpenAI [data controls](https://developers.openai.com/api/docs/guides/your-data)의 한국 항목은 `kr.api.openai.com`, Storage Yes, Processing No, MAM 또는 ZDR 필요로 표시됩니다. 따라서 한국 저장 지원만으로 국내 추론 조건을 충족한다고 판단할 수 없습니다. 또한 보관은 abuse monitoring과 application state를 구분하며 endpoint·기능별 예외가 있습니다.

**사실:** AWS [cross-region inference](https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html)는 geographic과 global 경로를 구분합니다. **제안:** endpoint의 출발 리전만으로 처리 위치를 확정하지 말고 inference profile의 목적지와 정책 허용 범위를 연결합니다. 원 제작사, 호스트 cloud, API gateway, 외부 tool의 처리 위치를 각각 둡니다.

**사실:** Microsoft [deployment types](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/deployment-types)는 Global·Data Zone·geography별 처리 범위를 구분합니다. **제안:** Global 또는 APAC 같은 묶음이 국내 단일 지역 정책을 자동으로 충족한다고 표시하지 않습니다.

**사실:** Anthropic [상용 조직 보관 안내](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)는 API 입출력을 통상 30일 이내 삭제한다고 설명하되 Files API, 별도 합의, Usage Policy, 법적 보관 등의 예외를 둡니다. [학습 안내](https://privacy.claude.com/en/articles/7996885-how-do-you-use-personal-data-in-model-training)는 상용 채팅·코딩 세션을 기본적으로 학습에 사용하지 않으며 개발 파트너 참여·명시적 feedback/opt-in은 별도라고 설명합니다.

**사실:** [Anthropic Covered Models 보관 정책](https://privacy.claude.com/en/articles/15425996-data-retention-practices-for-covered-models)은 지정된 모델에 30일 보관·검토가 필요하다고 설명합니다. **제안:** 조직의 ZDR 설정을 모든 모델·모든 platform에 일괄 적용하는 boolean으로 두지 않습니다. 정책이 허용하는 model/feature scope와 예외를 연결합니다.

**사실:** [Gemini API 추가 약관](https://ai.google.dev/gemini-api/terms?hl=en)은 unpaid와 paid 서비스의 데이터 사용을 구분합니다. unpaid에는 제품 개선과 human review가 있을 수 있고 민감·기밀·개인정보를 제출하지 말라고 설명합니다. paid에는 prompt/response를 제품 개선에 사용하지 않는 조건과 DPA를 설명합니다. 지역별 예외와 billing account 조건도 있어 무료 가격만으로 서비스 프로필을 정할 수 없습니다.

**사실:** Anthropic [DPA 안내](https://privacy.anthropic.com/en/articles/7996862-how-do-i-view-and-sign-your-data-processing-addendum-dpa)는 DPA가 Commercial Terms에 포함된다고 설명합니다. **제안:** 공개 표준 DPA 존재와 해당 고객 계약에 적용되는 DPA 버전을 구분합니다. 고객 프로필에는 DPA 원문 전체를 재입력하게 하지 않고 내부 계약 ID·적용일·예외 조건만 참조합니다.

**제안:** 보안 gate는 `학습 사용`, `입출력 보관`, `파일·벡터 저장`, `처리 국가 집합`, `저장 국가 집합`, `외부 tool`, `사용 약관 제품 유형`을 별도로 비교합니다. 공개 기본값은 자동 갱신하고 내부 정책은 데이터 등급별 허용 국가·최대 보관·허용 공급사 ID만 보관합니다. 신규 조건을 발견하면 기존 승인을 덮어쓰지 않고 영향을 받는 승인만 재검토 대상으로 만듭니다.

## 6. 인증 범위와 한국의 실제 제약

**사실:** KISA [CSAP 인증서 발급 현황](https://isms-p.or.kr/sttus/vrtl/selectVrtlCrtfctList.do?pageIndex=1)은 업체명·인증번호·인증범위·유효기간·유지 여부를 공개합니다. **제안:** 업체가 인증 하나를 보유한다는 이유만으로 그 업체의 모든 AI API를 통과 처리하지 않습니다. 해당 SaaS/IaaS·등급·인증범위와 실제 공급 경로가 맞는지 연결합니다. 국내 민간 기업 전체에 CSAP를 일괄 필수로 적용하는 제품 정책도 만들지 않습니다.

**사실:** [Anthropic Trust Center](https://trust.anthropic.com/)에는 ISO 27001·SOC 2·CSA STAR 관련 자료 목록이 있으나 일부 상세 자료는 접근 신청이 필요합니다. [CSA STAR](https://cloudsecurityalliance.org/star)는 공급사의 cloud assurance 자료를 확인하는 별도 registry입니다. **제안:** 마케팅 페이지의 인증 주장, 공개 증서 확인, 유효기간·서비스 범위 확인을 서로 다른 증거 수준으로 둡니다. 이번 조사에서는 비공개 SOC 상세 보고서를 받거나 고객 서비스 범위를 인증서에 대조하지 않았습니다.

**사실:** 국가법령정보센터에서 읽은 [개인정보 보호법 제28조의8](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1034292881)은 국외 제공에 조회도 포함하고 처리위탁·보관을 이전 범위로 다룹니다. 동시에 법이 정한 요건을 충족하는 경우 이전을 허용합니다. 해당 링크는 조문의 일부 항목만 표시하므로 모든 허용 요건·고지 사항을 이 발췌로 확정하지 않았습니다.

**제안:** 국내 저장 여부만으로 국외 이전 검토를 끝내지 않습니다. 개인정보가 포함되는 업무만 기존 조직 정책의 `cross_border_policy_id`에 연결하고 미확정 경로를 확인 필요로 남깁니다. 공개 법 조항에서 고객별 적법성이나 내부 승인 완료를 생성하지 않습니다.

**사실:** 국가법령정보센터에서 읽은 [인공지능기본법 제31조 제1항](https://law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1031810717)은 고영향 또는 생성형 AI를 이용한 제품·서비스 제공 시 이용자에게 AI 기반 운용 사실을 사전에 고지하는 내용을 담습니다. **제안:** 업무가 외부 이용자에게 서비스되는 경우 기존 고지 프로필을 참조합니다. 단순한 내부 비용 비교 도구라는 이유로 모든 업무가 고영향이라고 정하거나, 공급사 선택만으로 법적 의무 이행이 완료되었다고 판정하지 않습니다. 이 조사에서 개별 업무의 고영향 해당 여부와 시행령의 전체 의무는 검증하지 않았습니다.

## 7. 공개 가중치의 상업 사용과 호스팅 조건

| 원본 | 확인한 사실 | 적격 후보 판정 제안 |
|---|---|---|
| [Meta Llama 3.3 LICENSE](https://github.com/meta-llama/llama-models/blob/main/models/llama3_3/LICENSE) | 자체 Community License입니다. 재배포·표시 등 조건과 release 시점의 7억 MAU 초과 시 별도 허락 조건을 둡니다. | “공개 가중치”를 제한 없는 상업 라이선스로 표시하지 않습니다. 대상 artifact·버전·용도·조직 규모 조건을 연결합니다. |
| [DeepSeek-R1 README의 License 절](https://github.com/deepseek-ai/DeepSeek-R1/blob/main/README.md) | 코드와 weights의 MIT 적용·상업 사용을 설명합니다. Distill 모델은 Qwen 또는 Llama 원 모델과 원 라이선스를 명시합니다. | 원본 R1 설명을 모든 Distill·quantized·재배포 artifact에 일괄 복사하지 않습니다. 기반 모델과 notice chain을 보존합니다. |
| 기존 Gemma 중 [Terms의 Appendix에 열거된 모델](https://ai.google.dev/gemma/terms/)과 [Prohibited Use Policy](https://ai.google.dev/gemma/prohibited_use_policy) | 해당 약관은 Appendix의 모델에 적용됩니다. Gemma 1·2·3·3n 등을 포함하며 사용·수정·배포와 금지 용도 조건이 있습니다. Gemma 4는 이 약관의 적용 대상으로 묶지 않습니다. | 정확한 가중치 모델·버전이 Appendix 적용 대상인지 확인합니다. 해당 가중치 조건과 inference provider의 API 약관을 함께 검토합니다. |
| Gemma 4의 [공식 Apache License 2.0](https://ai.google.dev/gemma/apache_2) | Gemma Terms 첫 문단은 Gemma 4에 별도 라이선스가 적용된다고 안내하며 이 Apache 2.0 페이지로 연결합니다. | Gemma 4에는 기존 Gemma의 별도 금지 용도 약관을 라이선스 조건으로 일괄 상속시키지 않습니다. 정확한 가중치 artifact의 LICENSE·NOTICE와 공급 경로의 서비스 약관을 확인합니다. |

**제안:** `code_license`, `weights_license`, `upstream_license_refs`, `training_data_rights_evidence`, `service_terms`는 별도입니다. 코드 LICENSE만 발견한 상태에서 가중치·학습 데이터 권리까지 통과시키지 않습니다. 모델 카드가 데이터 구성을 설명하더라도 모든 데이터의 상업 권리가 증명된 것은 아닙니다. 모든 모델에 별도 법무 checklist를 반복 입력하게 하지 않고 승인된 artifact hash·license version·policy ID를 참조합니다.

## 8. 하드웨어 공급 기간과 공급사 공시는 참고 신호입니다

**사실:** NVIDIA의 [2026년 10-K](https://www.sec.gov/Archives/edgar/data/1045810/000104581026000021/nvda-20260125.htm)는 제조 lead time, 공급·용량 불확실성, 전력·데이터센터·자본 제약이 수요 충족에 영향을 줄 수 있다고 설명합니다. 이 자료는 특정 고객의 GPU 납기·가용 재고·견적을 제공하지 않습니다.

| 공개 수집 경로 | 자료와 조건 | 사용할 수 있는 결정·사용할 수 없는 결정 |
|---|---|---|
| [SEC EDGAR API 안내](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) | `https://data.sec.gov/submissions/CIK{10자리}.json`, `https://data.sec.gov/api/xbrl/companyfacts/CIK{10자리}.json`. 인증키 없이 submissions·XBRL을 제공합니다. `accession/form/filingDate/reportDate`, `taxonomy/concept/units`, 사실의 `start/end/val/filed/accn`을 출처에 연결할 수 있습니다. 자동 접근은 SEC fair access 조건 확인이 필요합니다. 이번에는 companyfacts 실호출을 하지 않았습니다. | 공급사 재무·재고·투자·공시 위험의 추세 참고입니다. companyfacts 숫자로 고객 납기, 실제 확보 GPU 수, 고객 가용 예산을 확정할 수 없습니다. 확장 concept·주석은 원 공시를 따로 읽어야 합니다. |
| [OpenDART 공시검색 공식 개발가이드](https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS001&apiId=2019001) | `https://opendart.fss.or.kr/api/list.json`; `crtfc_key`, `corp_code`, 기간·정정·pagination을 사용합니다. 결과의 `rcept_no/rcept_dt/report_nm/corp_code`를 원 공시와 연결합니다. 등록·발급한 키가 필요한 API이므로 호출·계정 생성을 하지 않았습니다. | 국내 공급사 사업·정정 공시를 갱신하는 선택 경로입니다. 공시 API에서 현장 재고나 프로젝트 납품 약속을 바로 얻을 수 없습니다. |

**제안:** 신규 장비 확보일은 견적·주문·납품·설치·업무 검증 날짜를 각각 둡니다. 공개 공급 기간으로 시연할 때는 `추정`, 범위, 기준일을 표시합니다. 기존 장비도 전력·냉각·메모리·운영 지원·정비 시간을 빼고 업무별 적격 공급량을 계산해야 합니다. GPU 구매가 완료되었다는 상태와 그 GPU로 목표 업무를 처리할 수 있다는 상태는 다릅니다. 공개 capex나 공급사 매출은 고객 예산으로 쓰지 않습니다.

## 9. 반복 수작업을 줄이는 최소 데이터 계약

**제안:** 이 단계에서는 공개 feed·문서를 기본 catalog로 제공하고 고객별 필요한 차이만 정책·계약 프로필로 참조합니다. 실제 고객 connector는 활성화하지 않으며 아래 항목을 합성 fixture로 시연합니다. 값이 없는 경우 `unknown`과 부족한 근거를 표시합니다.

| 최소 내부 참조 | 필요한 이유 | 매번 입력하지 않는 방식 |
|---|---|---|
| `data_policy_id` | 데이터 등급별 처리·저장 국가, 보관, training, tool 허용 범위를 연결합니다. | 조직의 정책 버전을 업무가 참조합니다. 공개 공급 문서 변경 시 영향 업무만 찾습니다. |
| `approved_route_profile_id` | 공급사·호스팅·배포 방식의 승인 범위를 연결합니다. | 승인된 경로 목록과 유효기간을 유지하고 새로운 모델을 같은 승인으로 자동 통과시키지 않습니다. |
| `contract_id` | 실제 SLA·지원·보관·지역 예외·최소 약정 등 공개 기본값과의 차이를 연결합니다. | 계약 문서를 통째로 수작업 전사하지 않고 판단에 쓰는 차이와 원문 위치만 저장합니다. |
| `capacity_profile_id` | 할당 quota·예약 용량·소진·유효기간을 구분합니다. | 후속 승인된 연동에서 읽을 수 있게 계약을 보존합니다. 현재는 합성 배정값을 사용합니다. |
| `workload_requirement_id` | 업무 품질·deadline·문맥·도구·peak 수요를 연결합니다. | 사용량 telemetry·작업 queue로 수요를 산정하는 설계를 유지하고 업무마다 매일 토큰 수를 입력하게 하지 않습니다. |

**제안:** 수집한 모든 조건에는 `source_url`, `source_type`, `observed_at`, `source_updated_at`, `effective_from`, `scope`, `evidence_level`, `snapshot_id`를 둡니다. `public_documented`, `contract_reference`, `tenant_observed`, `synthetic`, `estimated`를 표시하면 실제 고객 검증을 마친 것처럼 보이는 일을 막을 수 있습니다. 갱신 실패 시 이전 근거와 나이를 보여주며 미확인 값을 0으로 바꾸지 않습니다.

## 10. 구현 전 필요한 짧은 판정 사례

아래는 제품 판정을 설명하는 합성 예시이며 실제 고객 승인·실측 결과가 아닙니다.

1. 업무 정책이 국내 추론을 요구하고 후보가 한국 저장만 지원하면 제외합니다. 국내 처리 여부가 공개 원본에 없으면 확인 필요입니다.
2. 신규 업무가 모델의 EOL 이후까지 지속되면 현 모델 단독 배정은 제외하거나 이전안을 함께 계산합니다. 대체 모델은 기존 품질 평가를 자동 승계하지 않습니다.
3. API는 정상이고 usage feed만 지연되면 공급 상태를 유지하되 비용·한도 의사결정은 마지막 신뢰 가능한 시점과 추정 범위를 표시합니다.
4. 공개 TPM이 충분해도 tenant 한도를 모르면 확정 공급으로 표시하지 않습니다. 예약 용량이 있어도 데이터 정책·업무 품질 gate를 우회하지 않습니다.
5. provider가 outage를 보고해도 대체 경로의 처리 국가가 정책에 맞지 않으면 자동 fallback을 하지 않습니다.
6. CSAP 인증이 회사명으로만 발견되고 실제 AI SaaS 범위가 맞지 않으면 통과시키지 않습니다.
7. 오픈 가중치가 MIT로 배포되어도 upstream이 Llama인 Distill artifact는 기반 라이선스 근거까지 확인합니다.

## 11. 검증 범위와 남은 확인

이번 조사는 공식 공급사·법령·KISA·SEC·금융감독원·모델 제작사의 공개 자료를 읽고 비교했습니다. 유효한 공식 원본을 15개 이상 사용했으며 웹 검색의 제3자 설명은 사실 근거로 쓰지 않았습니다. 일부 Google 문서는 현행 Gemini Enterprise Agent Platform 주소로 이동하므로 수집기에서 원 URL과 최종 URL을 모두 기록해야 합니다.

공개 문서의 권한·갱신 설명과 직접 읽힌 JSON을 구분했습니다. 모든 역사 페이지를 끝까지 순회하거나 공개 사고만으로 uptime을 계산하지 않았습니다. 장애 누락·게시 지연 가능성은 관측 자료가 아니라 공개 보고 체계의 한계로 다뤘습니다. 데이터 재판매·상업적 재배포 권리는 키 없는 접근만으로 확인된 것으로 표시하지 않았습니다.

확인하지 않은 항목은 실제 고객 계약·quota·지역 설정·인증 상세 범위, 인증 API 응답, SLA 청구 권리, 실측 품질·지연·처리량, 하드웨어 실제 납기입니다. 법령 전체·시행령·개별 업무 해당 여부도 검증하지 않았으므로 공개 조항은 정책 설계의 제약 근거로 사용합니다. 이 보고서의 제안과 갱신 간격·합성 판정은 구현 완료나 운영 승인으로 기록하면 안 됩니다.
