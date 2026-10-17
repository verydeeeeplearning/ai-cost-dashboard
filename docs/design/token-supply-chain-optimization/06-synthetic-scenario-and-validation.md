# 합성 회사·수치 사례·전체 여정 검증 설계

작성일은 2026-10-13, 현재 설계 개정은 2입니다. [전체 설계](README.md)의 수정된 제품 책임에 대한 구현 후 검증 계획입니다. 현재 제품의 검증 결과가 아닙니다. 기존 [시연 회사와 검증 범위](../enterprise-decision-backend/06-demo-verification-and-delivery.md)를 이어받습니다. 개정 1의 원본은 [보관본](history/20261013-full-design-v1.zip)에 있습니다. 실제 고객 시스템·계정·파일 수입은 보류하며, 합성 자료로 등록 결과 연결·비교·저장·고정·관측 흐름을 검증합니다.

## 1. 회사와 세 업무

가상의 국내 전자상거래 기업 A를 사용합니다. 실제 고객명·계약·급여·매출을 차용하지 않습니다. 기존 고객지원·정책 RAG·상품 콘텐츠의 세 업무를 유지합니다. 개정 1에서 추가한 개발 보조 agent 시나리오는 현재 검증 범위에서 제외하고 이력으로 보존합니다. 세 업무는 한 회사 안에서 비용·인력·공유 자원을 사용합니다. 이 사례는 내부 합성 검증 자료이며 고객의 실제 선택 빈도·업무 요구를 확인한 증거가 아닙니다.

아래 수요·목표는 **설계용 합성 조건**입니다. 현행 서비스의 달성값이나 고객 요구사항이 아닙니다. 기간과 품질 기준을 바꾸면 새 requirement revision과 계산을 만듭니다.

| 업무 | 비교할 구성 | 합성 규모·수요 조건 | 확인할 결과와 제약 |
| --- | --- | --- | --- |
| 고객지원 | 등록된 현재 API+예외 이관·저가 1차+fallback·강한 모델 1차와 선언한 실시간/예비 공급안 | 월 root 업무 100,000건. 피크 1시간 8,000건, 입력 길이 구간과 고객 데이터 등급을 분리 | 같은 rubric의 해결·채택, 종단 응답 SLO 8초, 사람 검수·이관. 공개 모델 지수가 해결률을 대신하지 않음 |
| 사내 정책 RAG | 등록된 전체 문맥·hybrid retrieval+rerank·요약+cache 구성의 비용/결과 비교 | 월 질문 20,000건, 합성 문서 500개, 재인덱싱과 질의 비용 분리 | 근거 회수·인용·최종 채택·SLO 공동 결과. Recall을 답변 합격으로 바꾸지 않으며 top-k/chunk/KV/TTL 튜닝은 제외 |
| 상품 콘텐츠 | 등록된 단일 초안·여러 후보+검수·편집자 보완과 선언한 batch/긴급 공급안 | 월 산출물 30,000건, 제출 마감 4시간인 batch와 긴급 요청 분리 | 정책 준수·채택·재작업·편집 공수. 반복 후보의 공통 오류를 독립 확률로 가정하지 않으며 root별 일정 생성·자동 배분은 제외 |

합성 회사의 6개월 관측을 제안합니다. 비교 기간은 기존 12개월/36개월 시나리오에 연결합니다. 월간 표본과 시간대 용량 분석의 기간은 섞지 않습니다. 시간대는 Asia/Seoul이며 timestamp는 UTC로 저장하고 표시·기간 경계에서 변환합니다. 계산 기간은 시작 포함·종료 제외입니다.

## 2. 자료 출처와 생성 책임

| 자료 | 설계상 제공 경로 | 검증에서 허용하는 주장 |
| --- | --- | --- |
| 공개 가격·성능·환율·임금 | 기존 registry·허용 snapshot·고정 revision. [원천 계약](source-contracts.json)의 접근/권리 상태를 확인 | 해당 출처·기준일·조건에서 확인한 참조. 전체 원천·현재 운영 수집 완료로 확대하지 않음 |
| 국내 전력 | 확인된 요금 계약이 있으면 고정 참조. 미확인 전체 요금은 partial | 아래 산술 단가는 합성 요금. 공개 SMP를 기업 소매 전기요금으로 사용하지 않음 |
| 사용·청구·결과·공수·자원·계약·예산·적용·매출 | 기존 DecisionFactFeed의 9종 합성 fixture, 등록된 synthetic 어댑터 | 합성 조건의 저장·계산·비교·정정 흐름. 실제 고객 관측·체결·지급·실현 성과 아님 |
| 업무 요구·안전·정책·검수 | 버전 있는 합성 BusinessService/OutcomeDefinition/profile | 이 회사 시나리오의 요구. 고객 책임자의 실제 정책 확정 아님 |
| 등록 업무 평가 결과 | 기존 measurement/fact/evidence에 연결한 자체 합성 결과와 허용 공개 참조 | 같은 rubric·모집단·구성·기간의 결과 연결·표본·누락 검증. 별도 ValidationPlan·pack/holdout 운영이나 유료 모델 평가 실행 아님 |

`dataMode=demo`, `adapterKind=synthetic`, fact `sourceKind=synthetic_fixture`를 분리합니다. 공개 자료는 해당 sourceKind와 권리를 그대로 보존하고 상위 결과에는 회사 사실의 `syntheticDependency=true`가 이어집니다. `customer` mode의 격리용 합성 fixture는 실제 고객 연결 증거가 아닙니다.

AA·METR 등의 실제 공개 점수처럼 보이는 가상 값을 공개 source ID에 넣지 않습니다. 수치 oracle의 합성 단가는 별도 fixture 이름을 사용합니다. 공개 참조가 없거나 권리를 확인하지 못한 셀은 unknown/권한 제한/부분 coverage로 남깁니다. 정확한 값처럼 임의 0을 생성하지 않습니다.

## 3. 재현 가능한 fixture 계약

[synthetic-scenarios.json](synthetic-scenarios.json)은 **설계용 oracle 자료**입니다. 실행 중인 feed나 runtime configuration이 아닙니다. 후속 구현에서는 기존 fixture 형식으로 변환하고 domain engine을 통해 계산합니다. UI에 예상 결론을 직접 하드코딩하지 않습니다.

| 요소 | 고정 규칙 |
| --- | --- |
| seed·clock | 기존 seed `tsc-company-a-20261013-v1`과 clock `2026-10-13T00:00:00Z`를 유지하고 개정 2의 활성 시나리오 목록을 함께 고정합니다. 제외한 시나리오를 삭제·재생성하지 않으며 현재 시각에 따라 결과가 바뀌지 않음 |
| 식별 | 기존 조직/개정 UUID 형식과 sourceRecordKey를 사용. rootTask/attempt/economicEvent의 범위를 별도로 정의 |
| 사건 | 원 사건·재전송·정정·취소·credit를 별도 chain으로 생성. 추가 원천 관측은 같은 경제 사건의 대사 |
| 결과 집단 | rubric·configuration·population·기간·산출물 단위 고정. joint 결과는 task 행에서 직접 집계 |
| 포함 관계 | cached input과 reasoning output의 부분집합 조건을 source 계약에 고정 |
| 통화·금액 | 원 통화·원 단위·Decimal 문자열·FX revision 보존. 표시 반올림으로 예상값을 만들지 않음 |
| 공개 참조 | 실제 확보한 revision/hash·측정 조건·권리만 manifest에 포함. 전체 raw 파일이 없으면 재현 범위를 제한 |
| 정정 사례 | 새로운 sourceRecord revision과 supersedes 관계. 과거 evaluation/approval를 수정하지 않음 |
| 규모 시험 | 작은 손 계산 pack → 기간 집계 → 50개 업무/동시 20개 검증. 대규모 자료는 새 승인 없는 저장 상한 변경/삭제 없이 마련 |

9종 feed가 고객의 9개 시스템 연결을 뜻하지 않습니다. CI/gateway/FinOps 집계를 한 feed로 재사용하고 결론에 필요한 outcome·policy·contract만 연결하는 구조입니다. 현재는 이 연결의 형식을 합성 어댑터로 검증합니다.

## 4. 독립 수치 oracle

### V01. 공동 합격과 모든 시도의 원가

같은 cohort의 task 4건이 모두 완료됐습니다. task 01/02는 품질과 SLO를 모두 통과해 채택됐습니다. task 03은 품질만, task 04는 SLO만 통과합니다. 품질 3건과 SLO 3건의 비율을 곱하지 않습니다. 직접 공동 채택은 **2건**입니다.

초기 시도 청구 4USD와 별도 fallback 청구 1.5USD의 gross는 5.5USD입니다. credit -0.5USD를 반영한 net billed는 5USD입니다. gateway의 5.5USD 관측은 같은 사용의 대사이고 추가 비용이 아닙니다. net billed basis의 공동 채택 업무당 원가는 `5/2=2.5USD`입니다. 검수·도구 등 필수 비용이 없으면 이 값은 해당 청구 부분의 단위 원가이며 완전 총원가라고 표시하지 않습니다.

### V02. cache·reasoning 부분집합

전체 시도의 input 100,000token은 일반 20,000과 cache read 80,000으로 구성됩니다. output 20,000token 안에 reasoning 10,000이 포함됩니다. 합성 단가는 일반 input 2USD/Mtoken, cache 0.2USD/Mtoken, output 8USD/Mtoken입니다.

`20,000×2/1,000,000 + 80,000×0.2/1,000,000 + 20,000×8/1,000,000 = 0.216USD`입니다. reasoning을 추가하면 안 됩니다. 소수 둘째 자리의 표시는 0.22USD일 수 있으나 계산과 manifest는 0.216을 보존합니다. source 계약을 모르면 부분집합을 추정하지 않습니다.

### V03. 분모가 0인 경우

net billed 5USD, 직접 공동 채택 0건이면 `unitCost=null`이며 reason은 ZERO_ACCEPTED_DENOMINATOR입니다. 0USD나 요청당 비용 1.25USD를 공동 채택 원가로 대신하지 않습니다. 비용과 표본은 계속 확인할 수 있습니다.

### V04. 정수 replica·물리 칩·전력 포함

합성 동일 recipe의 8칩 replica 한 개가 해당 SLO·품질을 충족하는 100건/시간을 처리한다고 가정합니다. 수요 160건/시간에는 `ceil(160/100)=2` replica, 물리 칩 **16개**가 필요합니다. 이 fixture는 prefilling/decoding 전체에 걸친 8칩 수를 replica 기준으로 사용합니다. prefill 8+decode 8을 각각 다시 세지 않습니다. 실제 InferenceX 행은 장비 구성과 strictV2 coverage를 별도로 읽습니다.

replica 시간당 임대 20USD, 1시간 분석이면 40USD입니다. replica의 GPU 6kW가 포함된 전체 IT는 host 1kW를 합한 7kW, PUE 1.2면 시설 8.4kWh입니다. 두 replica는 16.8kWh입니다. 합성 100KRW/kWh의 에너지 항목은 1,680KRW이며 기본료·조정료·VAT·기금이 미확인이면 **전체 요금은 partial**입니다. 임대 40USD에 전력이 포함되면 1,680KRW를 다시 더하지 않습니다. 같은 FX/basis가 없으면 KRW와 USD를 임의 합산하지 않습니다.

### V05. 더 싼 후보가 제외되는 경우

A는 단위 비용 5, 품질 pass·SLO fail·정책 pass입니다. B는 7, 모두 pass입니다. C는 6, 품질/SLO pass·정책 unknown입니다. A는 excluded, C는 pending_validation, B만 eligible입니다. C의 가정 원가와 누락 조건은 보존할 수 있습니다. **unknown을 포함한 분석 packet 고정은 허용할 수 있으나 C를 확정 적격 선택·운영 권고로 표시하지 않습니다.** source 접근이나 구조적 유효성 검사가 실패하면 packet 자체의 저장/고정도 거부합니다.

### V06. 그 밖의 산술

[04 계산](04-decision-calculation-spec.md)의 E01~E04·E06~E12, 총 11개 예제를 현재 독립 oracle로 사용합니다. 위 V01~V05와 합쳐 **16개 산술·상태 점검**입니다. E05의 예산 곡선/중단 solver와 E13의 minimax regret는 개정 1 이력으로 보존하며 현재 oracle에서 제외합니다. V06은 이 11개 예제를 가리키는 연결 절이며 추가 oracle 수로 세지 않습니다.

등록 RAG 구성 비용 35.4/2=17.7, 정수 임대 120/240, 기존 공유 비용 조합 125, 유지/전환 미래 현금 300/450, 등록 종단 trace의 p95 12초, 합성 전체 전력 6,720, 같은 날짜 USD10→KRW14,000, 시간 가치/현금의 구분을 유지합니다. E08은 등록 종단 trace와 단계 p95의 차이를 확인하며 일반 DAG 생성/편집을 요구하지 않습니다. 각 예제의 단가·기간·통화는 독립적입니다. V01과 E02의 net 5는 분모와 통화가 다르므로 한 사례처럼 결합하지 않습니다.

## 5. 전체 여정과 예상 상태

| 여정 | 단계·자료 | 예상 행동과 확인할 증거 |
| --- | --- | --- |
| J01 공개 후보→회사 초안 | PUBLIC 후보/조건, 회사 업무 profile, N01/N02 | preview에 쓰기 없음. 조건/근거 검증 후 명시적 저장, D02 재조회에 동일 개정. 평가·승인 없음 |
| J02 같은 조건 비교 | 요구·recipe·정책·가격·근거 manifest | fail/unknown/pass와 비용 basis 분리. 더 싼 불합격 제외. 누락한 기간/환율은 비교 제한 |
| J03 등록 결과·확인 조건 | 기존 measurement/fact/evidence의 합성 결과 참조와 업무 정의 | 같은 rubric/cohort/config/기간·현재 권리·표본·누락·정정을 확인. 다른 결과는 연결 거부/제한. 제공된 split/holdout 의미와 공개 proxy를 보존하고 기존 안건에 남은 확인 조건·담당·중단 조건 연결. 새 N04/N05 workflow 없음 |
| J04 전체 원가 | 모든 root/attempt·billing·credit·cache/reasoning | V01/V02 원값과 정확한 표/TSO-G07 동일. 반복 feed와 추가 관측으로 중복 비용이 생기지 않음 |
| J05 등록 처리 구성 | 구성별 전체 유료 시도·검수·종단 결과 참조 | 등록 구성 비용/업무 결과를 같은 조건으로 비교. 단계 p95 합/최대를 종단 p95로 쓰지 않고 공통 실패·이관·누락 보존. 일반 DAG·H/A/M 곡선·교점/중단 solver 없음 |
| J06 등록 RAG 구성 비용 | 기존 구성의 retrieval/rerank/indexing/context/cache driver | F07 원가표로 통합. 전체 구성 비용·최종 공동 채택, Recall/답변 합격 구분, 공유 인덱싱 한 번. RAG/top-k/chunk/KV/TTL 튜닝 UI 없음 |
| J07 공급·용량 | 관련 안건의 등록 길이/동시성/queue·정수 자원과 선언한 실시간/batch/예비 공급안 | F09 표/필요한 부하 그래프. 공개 처리량/배정량·필요/확보/부족·마감·미처리·unknown·공통 기반 구분. root별 schedule/자동 배분 없음 |
| J08 인프라·약정 | API/임대/자가 운영·전력·FX·잔여 의무 | period_cost와 cash 별도, 정수 계단·초기 지급·중복 운영, 임대 전력 중복 금지 |
| J09 분석→고정 검토 | N06 receipt, N07 기대 hash/CAS, D03 | 새 format의 module·입력·결과를 고정. 계산·선택·승인·예산·지급을 각각 확인 |
| J10 적용→관측 | 기존 실행 계획·합성 적용 증거·D04 | 승인만 있고 적용이 없으면 관측 성과 없음. 같은 configuration/cohort의 joint funnel·누락·공수/현금 별도 |
| J11 변경 영향 | 새 price/metric/rights/source revision·D01 | 영향 안건과 바뀐 조건을 설명. 과거 평가/승인을 수정하거나 자동 runtime 변경하지 않음 |
| J12 기존 투자 조합 | X01 고정 후보·공유 root·cash·필수 인력/자원·의존 | 여러 안건이 공유 제약을 가질 때 기존 유한 조합 비교·고정 재사용. 공유 root 한 번, 한도·필수 인력·자원·승인 유지. 신규 minimax/정보가치/직종 bucket optimizer 없음 |
| J13 범위·권한 | 조직 A/B와 mode, viewer/editor/승인자 | 현재 권한으로 매 조회/명령/replay 재검사. 파생 차액·순위·tooltip·내보내기로 내부값 노출 없음 |
| J14 실패·경합 | stale hash·source 오류·중복 key·cancel/늦은 완료 | 안전한 오류, draft 보존, 멱등 receipt. 취소 뒤 자동 고정 없음. 오류를 빈 시장/0으로 표시하지 않음 |
| J15 화면 접근 | 키보드·표·mobile·Light/Dark·print | 같은 수치/상태/근거, hover 없는 핵심 설명, 정보/명령의 손실 없음. 기존 Main 직접 경로 회귀 |
| J16 호환·보존 | v1 fact·v2 snapshot·old model-costs/job, 자료 처분 | 기존 decoder에 새 fields 강제 없음. 고객 활성화/원문 삭제/상한 변경 없음. 삭제 의무·보존 금지 충돌은 담당 결정으로 기록 |

모든 여정은 [07 수용 기준](07-delivery-traceability-acceptance.md)의 현재 64개 active 기준에 연결합니다. 제외/통합한 16개 retired 기준은 기존 80개 ID의 이력으로 보존하며 현재 시험의 필수 기능으로 되살리지 않습니다. 화면을 여는 것만으로 저장·성능·권한 시험 완료가 되지 않습니다. 비교표/필요한 그래프, API 원값, DB 개정, audit/receipt, fixture 출처를 증거로 남깁니다. 신규 API는 N01/N02/N06/N07의 네 책임이며 요구 개정은 기존 `POST services/:serviceId/outcomes`의 `kind=requirement`, 결과 연결은 기존 measurement/fact/evidence를 재사용합니다.

## 6. 검증 순서와 완료 기록

1. 손 계산 oracle·같은 사건 재전송·분모 0·부분집합 위반·부호/단위 경계의 domain 시험을 먼저 만듭니다.
2. parser→compiler→typed DTO→계산→projection→graph/table→freeze manifest에서 한 지표의 의미와 원값을 추적합니다.
3. HTTP/DB는 scope·현재 권한·CAS·idempotency·rollback·legacy decoder·cancel 결과를 검증합니다.
4. 대표 회사의 J01~J16을 브라우저에서 수행하고 키보드·테마·모바일·인쇄·저장/재조회를 확인합니다.
5. 실제 변경 영역의 시험과 저장소 공통 품질 명령을 실행합니다. platform 환경·현재 시험 상한 같은 선행 조건이 없으면 그 검증만 미확인으로 기록합니다. 관련 없는 고객 연결을 선행 조건으로 두지 않습니다.
6. 현재 active 기준만 planned→검증 증거 있는 상태로 바꾸며 retired ID·기존 DWI/180 기준과 별도 기록합니다. 운영 배포·고객 도입·실현 효과는 따로 확인합니다.

시험 산출물에는 commit/worktree·fixture version·clock·명령·exit status·허용 scope·출처 coverage·실패/중지 이유를 남깁니다. timeout·서버 시작·중간 로그를 PASS로 쓰지 않습니다. 기존 자료·시연 서버·미커밋 변경은 보존합니다. 현재 24GiB 상한을 임의로 늘리거나 기존 시험 기록을 삭제하지 않습니다.

## 7. 이 설계에서 확인한 것

문서 작성 시 V01~V05와 현재 E 예제 11개의 산술·상태, JSON의 활성/제외 구분을 문서 정합성으로 점검합니다. 원본의 18개 점검 기록은 당시 이력이며 개정 2의 현재 점검 범위는 16개입니다. 제품 코드, 실제 AA 계정 응답, 유료 평가, 실측 국내 전체 전기요금, 회사 연결, 브라우저/E2E·부하 시험은 실행하지 않습니다. 설계 점검 결과는 [문서 검증 기록](document-validation-20261013.json)에 별도로 남깁니다. 이 문서의 변경만으로 수용 기준 PASS나 고객 관측을 선언하지 않습니다.
