# 데이터·계산·검증 구현 계획

2026-10-13 현재 설계 개정 2의 구현 계획이며 작업·시험은 모두 **planned**입니다. 실제 worktree는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다. 소스·시험·fixture를 조회했으며 구현·시험 실행·빌드·DB·고객·push는 하지 않았습니다.

원본은 [현재 범위 판단](../../design/token-supply-chain-optimization/09-enterprise-scope-reduction.md), [자료 계약](../../design/token-supply-chain-optimization/03-data-and-evidence-contracts.md), [계산 명세](../../design/token-supply-chain-optimization/04-decision-calculation-spec.md), [수용 기준](../../design/token-supply-chain-optimization/acceptance.json)입니다. 핵심 9개 책임, 현재 64개 planned·16개 retired 기준, 보호 예제 E 11개·V 5개를 사용합니다. 연구 원천 12군은 inventory이며 모두 수집할 완료 조건이 아닙니다. 범용 지표 registry·DAG·검증 플랫폼·RAG 튜닝·scheduler·minimax를 되살리지 않습니다.

## 1. 실제 소스에서 확인한 연결과 간극

아래 경로의 존재·내용과 시험 정의를 확인했습니다. API 호출·신규 변경 PASS의 증거는 아닙니다.

| 실제 경로 | 확인한 책임과 연결할 간극 |
| --- | --- |
| [AA parser](../../../src/infrastructure/ingestion/artificial-analysis/free-connector.ts)·[compiler](../../../src/infrastructure/publication/model-performance-compiler.ts)·[typed snapshot](../../../src/application/reference-data/model-performance-snapshot.ts) | 가격/cache·median TTFT/TTFA/E2E는 sourceValues로 보존하지만 application record는 scores 중심입니다. 사용하는 값만 단위·조건·출처를 가진 typed 소비에 연결합니다. [AA 시험](../../../test/unit/infrastructure/ingestion/artificial-analysis-free.test.ts)의 null·페이지·version을 확장합니다. |
| [InferenceX 변환](../../../src/infrastructure/ingestion/inferencex/benchmark-rows.ts)·[schema](../../../src/infrastructure/ingestion/inferencex/inferencex-schema.ts)·[goodput](../../../src/domain/goodput/throughput.ts) | p99 row/hash·단위 검증과 손실 중복·정수 올림이 있습니다. 고정 공개44행 p99 부재를 fixture와 대사합니다. [tail 시험](../../../test/unit/infrastructure/ingestion/inferencex-tail-adapter.test.ts)으로 median 대체를 막습니다. |
| [기존 요구 HTTP](../../../src/infrastructure/http/routes/enterprise-service-outcomes-api.ts)·[dataset](../../../src/domain/enterprise/measurement-dataset.ts) | outcomes kind=requirement와 WorkloadRequirement/OutcomeDefinition의 service·period·population·검수·최대 시도를 재사용합니다. 등록 결과의 표본·누락·정정 binding을 보강하며 새 profile/ValidationPlan은 없습니다. [HTTP 시험](../../../test/integration/http/enterprise/service-outcomes-api.test.ts)이 경계입니다. |
| [대사](../../../src/domain/enterprise/decision-cost-reconciliation.ts)·[공유 배부](../../../src/domain/tca/shared-resource-allocation.ts) | fact v1·economicEventKey·coverage·credit/refund·명시적 lineage를 보존합니다. 전체 trace는 필요한 안건만 확장합니다. [fact fixture](../../../test/support/decision-facts.ts)와 [대사 HTTP 시험](../../../test/integration/http/enterprise/decision-cost-reconciliation.test.ts)을 사용합니다. |
| [분석 job](../../../src/application/enterprise/use-cases/run-decision-analysis-job.ts)·[engine registry](../../../src/infrastructure/enterprise/decision-analysis-engine-registry.ts)·[chart mapper](../../../src/application/enterprise/mappers/decision-analysis-chart.ts) | 기존 TCA·cost_graphs/sensitivity·artifact·lease/CAS·취소·receipt를 재사용합니다. 새 format은 codec/executor/DTO/reader까지 연결합니다. [job 시험](../../../test/integration/http/enterprise/decision-analysis-jobs.test.ts)의 재현·현재 접근을 확장합니다. |
| [KEPCO leaf](../../../src/infrastructure/enterprise/kepco-public-electricity-leaf.ts)·[요금 엔진](../../../src/domain/enterprise/korean-electricity-cost.ts)·[FX mapper](../../../src/application/enterprise/mappers/decision-fx-reference.ts) | 공지 숫자의 season/adjustments/invoice 누락·처리 권리 제한을 유지합니다. 고정 공개 입력의 unit·FX·전력 포함·partial을 연결합니다. [전력 fixture](../../../test/support/korean-electricity.ts)는 합성 요금이며 공식 수치가 아닙니다. |
| [운영 공수](../../../src/domain/enterprise/operating-time.ts)·[공개 임금](../../../src/infrastructure/enterprise/published-decision-analysis-labor-inputs.ts)·[현금](../../../src/domain/enterprise/contract-cash-schedule.ts)·[D04 reader](../../../src/application/enterprise/use-cases/read-decision-followup.ts) | 활동/대기·기간 원가/현금·적용 coverage·고정 예상/관측·현재 권리를 보존합니다. [cohort 시험](../../../test/unit/domain/enterprise/decision-followup-cohort.test.ts)·[후속 fixture](../../../test/support/decision-followup-fixture.ts)를 재사용합니다. |

snapshot schema/reader·connector registry·TCA·lineage·cash/followup 구현도 조회했습니다. 파싱 존재와 계산/화면 소비 완료는 다릅니다.
## 2. 최소 자료와 작업 후보

등록 원장/청구의 최소 집계를 먼저 사용합니다. 같은 집단의 직접 joint와 비용 coverage가 있으면 원가를 계산하고 trace/원인 분해 부재는 상세만 unknown입니다. joint 부재는 단위 원가 미산정이며 주변 비율을 곱하지 않습니다. HR/ERP 전체·prompt/response·개인 급여는 기본 수집하지 않습니다. 고객 feed는 보류하고 합성 저장·정정·재조회를 완성합니다.

DCV는 통합 계획 I01~I24에 연결할 근거 묶음이며 별도 추가 작업이 아닙니다.

| planned 근거 묶음·선행 | RED → GREEN 산출물 → REFACTOR·수용 연결 |
| --- | --- |
| DCV-01 F01; 기존 parser/snapshot | sourceValues 단위·조건·null·권리 반례 → 필요한 AA/ECI/GPU typed 원값·근거 → v2 decoder 재사용. A001~004 |
| DCV-02 F02; DCV-01 | 저가 SLO fail·정책 unknown·다른 cohort 반례 → 기존 requirement/dataset의 분리 적격성·표본/누락·확인 조건 → 공통 검증 재사용. A005~008/A018/A020/A049~052 |
| DCV-03 F07; DCV-01 | token/root/추정·청구·credit/공유 중복 반례 → 고유 사건 원가·같은 분모·부분합/잔차·구성 부가비용 → 기존 대사/TCA 재사용. A025~031/A074 |
| DCV-04 F03; DCV-01/02, 원가 DCV-03 | 변조 참조·scope·stale hash·중복 저장 반례 → 모델/GPU N01 무쓰기/N02 명시 초안·같은 조건 → 기존 대안 개정/strict body 유지. 가격없는 초안 unknown 허용. A009~012 |
| DCV-05 F09; DCV-01/02/03 | p99 부재·MIG 칩 혼동·수요 경계·공통 기반 반례 → 필요/확보/부족·선언 공급안의 마감/비용 → 기존 goodput/tail 재사용. 해당 용량 안건만. A033~039 |
| DCV-06 F11; DCV-01/02/03, GPU 수량 DCV-05 | 전력/PUE 중복·누락 요금·FX 날짜 반례 → 동등 API/임대/보유/신규의 원가·현금·유한 감도 → 기존 engine 재실행. A041~044 |
| DCV-07 F12; DCV-02/03, 장비안 DCV-06 | 저가 전환의 잔여 지급 누락 반례 → 유지/전환 미래 현금·의무·증분 → 기존 cash/X01 한도·공유 root·필수 인력/자원 재사용. A045~048 |
| DCV-08 F14; DCV-01과 실제 binding | 재전송/GET 신호 중복·과거 덮어쓰기 반례 → 영향 안건·diff·확인 조건 → 기존 work signal 자연키/권한 재사용. 미사용 연구 변경의 일괄 알림 없음. A053~056 |
| DCV-09 F15; DCV-01/02/03와 기존 실행 증거 | 승인만 있는 성과·cohort 불일치·늦은 청구·시간 가치=현금 반례 → 고정 예상/관측·joint·누락·부분 적용·공수/지급 → 기존 D04 재사용. A057~060 |
AA는 키 설정 없이 허용 참조·합성 응답으로 개발하고 사용권 제한을 유지합니다. F09/F11은 recipe의 지원 domain만 소비합니다. 요금·계약·배정 미확인은 합성 조건·affected partial을 구현하며 전체 개발 gate가 아닙니다.

GREEN은 parser→typed→engine→DTO→reader→표/그래프→freeze의 원값·단위·조건·hash·합성 의존을 대사합니다. source head/권리 변경에도 과거 금액은 불변이고 현재 read/process/export는 재검사합니다. N06/N07의 명시 버전·job/receipt를 연결하며 old decoder에 새 fields를 끼워 넣지 않습니다. engine 변경은 새 artifact로 등록하고 보존본을 덮어쓰지 않습니다.

## 3. 독립 oracle과 meaningful coverage

값은 [04 §16](../../design/token-supply-chain-optimization/04-decision-calculation-spec.md)·[06 §4](../../design/token-supply-chain-optimization/06-synthetic-scenario-and-validation.md)의 **독립 합성 사례**입니다. 기간·통화·cohort를 따로 고정하고 Decimal 원값/분수·상태를 assert합니다. 기존 oracle이 없을 때만 사례를 추가합니다.

| 사례 | assert할 원값·분모·의미 | 작업·시험 경계 |
| --- | --- | --- |
| E01 | 비용 120원, joint 0건, 단위 원가 null. 요청당 12원으로 대체 금지 | DCV-03/09; unit·DTO·표의 ZERO_ACCEPTED_DENOMINATOR |
| E02 | attempt 3.4+1.5+tool 0.6=5.5원. 추정 5.7은 대사 차이 -0.2. credit 뒤 5원/joint 1건 | DCV-03; token 포함 관계·coverage·net billed·cash 관점 가산 금지 |
| E03 | indexing 20+query 2×7.7=35.4원, 직접 joint 2건으로 17.7원/건 | DCV-03; 등록 검색 구성 비용·배부. Recall 0.9는 분모 아님 |
| E04 | 3시간 수요 201→required3/provisioned4·120원; 401→5/8·240원; 0도 최소4·120원 | DCV-05/06; 정수 경계·최소 약정·수요0 |
| E06 | 공유 30+50+미배부20=100원, 전용10+15로 조직125원. 배부 감소에도 공유 지급 유지 | DCV-03/07; 공유 fixture·조직합계·현금 구분 |
| E07 | 유지300원/전환450원. 추가 지급+150원·현금 절감-150원. 과거500원 제외 | DCV-07; cash schedule·D03 표·승인/지급 사건 분리 |
| E08 | root20건 종단 nearest-rank p95=12초. 비용8원/root·총160원. 단계p95 합/최대3~4초 금지 | DCV-05; 등록 구성 SLO 보호. 신규 DAG 편집 시험 아님 |
| E09 | IT20kWh→시설30kWh, 에너지4,500원·합성 전체6,720원. 임대9,000원에 전력 추가 금지 | DCV-06; 전력 fixture·PUE 1회·기본료 unknown 시 partial |
| E10 | 같은 날짜 USD/EUR1.25·KRW/EUR1,750→KRW/USD1,400. USD10=14,000원 | DCV-06; FX 방향·다른 날짜 unknown·원통화 보존 |
| E11 | A5원/SLO fail 제외, B7원/pass 적격, C6원/정책unknown 조건부 | DCV-02/04; 비교 순위·검토용 고정/적격 선택 분리 |
| E12 | 기준1,000분/변경500분·시간 가치500원, 변경 기간원가600원·현금1,100원. 직접 joint70→60/7원 | DCV-03/09; 검수/이관 포함·시간 가치/급여 지급·분모 구분 |
| V01 | 4root·직접joint2. gross5.5USD-credit0.5=net5USD→2.5USD/건 | DCV-02/03; gateway 중복 금지. 누락 검수비 있으면 청구 부분 원가 |
| V02 | input100k=일반20k+cache80k, output20k 내 reasoning10k. 0.216USD | DCV-03; parser→DTO 원값·0.22 표시와 계산 분리 |
| V03 | net5USD/joint0→null. 요청당1.25USD로 대체 금지 | DCV-03/09; 표/근거/고정 출력 같은 상태 |
| V04 | 수요160건/h÷replica100→2replica·16물리칩·40USD. 시설16.8kWh·에너지1,680원 | DCV-05/06; 임대 포함 전력 중복 금지·전체 요금 partial·FX 부재 합산 금지 |
| V05 | fail/unknown/pass는 E11 상태. unknown 유효 packet 고정 가능, 적격 선택·운영 권고 불가 | DCV-02/04; 현재 권리·구조 실패면 고정도 거부 |

E05/E13과 retired A013~017/A019/A021~024/A032/A040/A061~064는 필수 시험에서 제외합니다. 보호 의미는 현재 A026/A028/A057/A060/A065~080 등에 유지합니다. 현재 64기준별 환경·fixture·manifest·원값·실패/미실행을 기록하며 시험 수로 PASS를 대체하지 않습니다.

## 4. 실행 전 gate와 최종 검증 계획

첫 RED 전에 변경 직전 소스·모든 호출자·codec/fixture·Next.js 로컬 문서를 대조합니다. 필요한 등록 source만 선택하며 source12 일괄 수집·고객 API/파일/CI·키 설정은 하지 않습니다. 미확인 응답·공식 전체 요금은 해당 값/권리를 제한하고 합성 구현을 막지 않습니다.

저장 gate의 원본은 최신 [ACTIVE.md](../../operations/enterprise-decision-workflow/full-delivery-20261011/ACTIVE.md), [현행 budget](../../../test/support/enterprise-test-storage-budget.mjs), [디스크 fixture 관리](../../../test/support/enterprise-test-storage.ts), [guard 시험](../../../test/unit/support/enterprise-test-storage.test.ts)입니다. 최신 승인 상한은 **24GiB(25,769,803,776bytes)**이며 이전 8/16GiB 문구는 역사입니다. Node의 `maxFixtures=8`은 **실행당 새 디스크 DB 최대 8개**이고 종료 뒤에도 슬롯을 회수하지 않습니다. 동시 run 8개 제한이 아닙니다. 단일 fixture 512MiB·최소 디스크 여유16GiB와 누적 상한을 따로 확인합니다.

현재 Python 경로는 `output/enterprise-decision-implementation-20261010/run.py` → `../run-enterprise-resume-20261010.py`의 24GiB override → `../run-integration-final-gates.py`입니다. `reservationArithmeticalOnly=True`는 보존량+요청 예약량(일반352MiB/전체빌드1GiB)의 산술 검사이며 동시 예약 등록·8run 차단은 없습니다. 통합 담당은 무거운 전체 검사를 직렬로 실행하고 실행 직전 현재 보존량·요청 예약량·여유를 다시 측정합니다. 이번 계획에서 현재 사용량/여유는 **미측정**이므로 과거 기록으로 충족을 판정하지 않습니다. 부족하면 해당 실행을 미실행으로 남기며 상한·guard 코드 변경, 기존 증거 삭제·우회는 하지 않습니다.

검증 순서는 unit oracle → parser/typed/engine 계약 → HTTP/격리 DB·권한/CAS/멱등/취소 → 공개 전달·고정 재조회·D04 브라우저 → 전체 회귀입니다. unknown/실제0/미확인0·p99≠median·scope/customer 보류·privacy·token 포함/credit/direct joint·권리 회수의 파생값/출력 반례를 확인합니다. 합성 회사 기존3업무를 사용합니다.

성능 시험은 **한 DB에 50업무를 준비하고 동시 HTTP 요청20개**를 보내는 규모입니다. Node의 실행당8DB 제한·Python 산술 예약과 별개입니다. summary p95 2초·preview p95 3초·job 접수2초는 **제안 예산이며 미달성**입니다. seed·hardware·cold/warm·SQL·응답 크기·latency/오류·누락·저장량을 측정해 판정합니다. 제약으로 미실행이면 PASS로 쓰지 않습니다.

최종 명령은 [AGENTS.md](../../../AGENTS.md)·[package.json](../../../package.json)의 `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`, `pnpm db:check`, `pnpm test:coverage`, `pnpm test:e2e`, `pnpm test:e2e:platform`, `pnpm check:static`, `pnpm build`, `pnpm audit --prod`입니다. 국소 시험 통과 뒤 guard·환경을 갖춰 실행합니다. platform 환경·고객/운영 확인은 별도 상태입니다. 과거 PASS·실패·BLOCKED·미검증 이력은 보존하며 신규 완료 증거로 대체하지 않습니다.
