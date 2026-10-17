# Token Supply Chain 구현 작업 카드

2026-10-13 작성. [원장](implementation-ledger.json)의 TSC-I01~24·4DP·소유/선행·primary AC64를 그대로 사용합니다. 계획 작성 당시 **모든 카드·RED/GREEN/REFACTOR·시험은 planned**였습니다. 후속 구현 상태와 실행 증거는 [현재 진행](07-implementation-progress.md)·원장을 따릅니다. related는 재사용/보호 관계입니다. [백엔드](01-backend-change-map.md) BC·[UI](02-ui-change-map.md) UI·[자료/계산/검증](03-data-calculation-validation-map.md) DCV는 같은 24개 작업의 근거묶음입니다.

worktree=`C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`, branch=`codex/windows-enterprise-integration`입니다. 공유계약/파일은 담당 간 확정하며 기존 미커밋·ZIP·증거를 보존합니다. 새profile/ValidationPlan·DAG/solver/튜닝/scheduler/minimax는 제외합니다.

## 경로와 출구 규칙

경로는 별칭+파일명입니다. 제안파일/시험은 링크없는 코드표기로 구분합니다. 빈 knownExistingFiles의 보충은 카드참조이며 원장은 수정하지 않습니다. D=src/domain/enterprise, AU/AD/AP/AE=src/application/enterprise 아래 use-cases/dtos/ports/루트, P/R/S/H/I/C=src/infrastructure 아래 persistence/db/repositories/db/schema/http/routes/enterprise/api-client, W/V/PC=src/app/enterprise·src/presentation/enterprise·src/presentation/components입니다. TI/TA/TD=test/unit 아래 infrastructure/application/enterprise/domain/enterprise, TH/TB=test/integration 아래 http/enterprise/db/enterprise, TP=test/unit/presentation/enterprise, TS=test/support, TE=test/e2e입니다. 선행 I번호는 TSC-I, related A번호는 TSC-A입니다.

출구는 검토 가능한 변경·fixture·manifest/원값·허용/거부·실행 명령/exit·관찰/잔여제한입니다. RED의 의미 있는 실패→최소GREEN→동일보호REFACTOR를 실행 전 로컬Next문서/호출자와 대조합니다. 미실행은 이유를 남기고 PASS로 쓰지 않습니다. 공식원천/키/요금 미확인은 affected출력만 제한하며 합성 개발 전체 gate가 아닙니다.
- [ ] **TSC-I01 · DP1 · 실제 기준선·호환·저장 결정**

담당 `integration`; 선행 없음; 지도 BC01/BC06·DCV §4. Primary **TSC-A072**; related A004/A067.

파일: `S/enterprise-measurements.ts`·`S/enterprise-decisions.ts`·`S/enterprise-decision-workflow.ts`·`S/enterprise-analysis-jobs.ts`·`P/decision-workflow-evaluation-schema.ts`. **제안**: `물리 확장 필요 때만 Drizzle migration(번호 미정)`.

목적/계약: SQL CHECK/entity/domain/HTTP/result를 따로 결정합니다. N07 새 format/engine이면 CHECK·codec/재현/reader 최소 migration과 old bytes/hash 복원이 gate입니다. N06 nullable SQL은 지원 완료가 아닙니다.

RED old bytes/미지원format·draft anchor 불일치 → GREEN 버전/제약·재사용/확장 결정 → REFACTOR old hash/engine/복원 보존. 시험: `TB/decision-workflow-storage.test.ts·decision-workflow-restore.test.ts(같은 폴더)`.

출구: 버전/물리선택·migration조건·old bytes SQL round trip/복원 계획.

- [ ] **TSC-I02 · DP1 · 선택 공개 근거의 typed 소비**

담당 `data`; 선행 I01; 지도 BC03·DCV-01·UI-01. Primary **TSC-A001/TSC-A002/TSC-A003/TSC-A004/TSC-A075**; related A065.

파일: `src/application/reference-data/model-performance-snapshot.ts`.

목적/계약: 선택 AA/ECI·GPU/가격의 단위/조건/권리/null을 parser→typed→reader로 소비합니다. 키·원천 전체 수집은 선행이 아닙니다.

RED 단위/CI·null/0·권리/source 반례 → GREEN 필요 typed 원값·coverage 연결 → REFACTOR v2/발행 decoder 재사용. 시험: `TI/ingestion/artificial-analysis-free.test.ts`.

출구: source→표 원값/단위/권리/null fixture.

- [ ] **TSC-I03 · DP1 · 기존 요구 명령의 능력·정책 확장**

담당 `backend`; 선행 I01; 지도 BC02·DCV-02·UI-01. Primary **TSC-A005/TSC-A008/TSC-A049/TSC-A050/TSC-A051/TSC-A052**; related A006.

파일: `D/workload-requirement.ts`.

목적/계약: 기존 WorkloadRequirement/OutcomeDefinition·kind=requirement·부모/효력/감사를 사용합니다. 새 profile identity는 없습니다.

RED 저가 fail·정책 unknown·부모 충돌 → GREEN 기존 요구 개정·분리 적격성 → REFACTOR 인증/단위/부모 검사 공유. 시험: `TH/service-outcomes-api.test.ts`.

출구: 기존요구 저장/재조회·fail/unknown 후보출력.

- [ ] **TSC-I04 · DP1 · 등록 결과 참조의 동등성 binding**

담당 `backend`; 선행 I01/I03; 지도 BC02·DCV-02·UI-01. Primary **TSC-A007/TSC-A018/TSC-A020**; related A005.

파일: `D/measurement-dataset.ts`.

목적/계약: 정의 key매핑과 실측을 구분하고 등록 결과의 정의/config/cohort/기간·split/holdout metadata·표본/누락/권리를 검사합니다.

RED 다른 cohort/config·회수 권리·허위 점수 → GREEN 등록 결과/누락·확인 조건 binding → REFACTOR 정의 매핑·정정 재사용. 시험: `TB/measurement-repository.test.ts`.

출구: binding producer 구현과 A020 검증을 구분합니다. A020 PASS는 I11 고정 등 소비자 연동 증거까지 필요하며 I04만으로 판정하지 않습니다. 역방향 의존은 추가하지 않습니다.

- [ ] **TSC-I05 · DP1 · 집계·선택 상세 fact의 최소 계약**

담당 `data`; 선행 I01; 지도 BC03·DCV-03. Primary **TSC-A026**; related A025.

파일: `D/decision-fact.ts`.

목적/계약: 집계-only/선택상세를 허용합니다. 비용/direct joint가 있으면 원가 가능, 원인만 partial입니다. v1/9kind·정정/cursor 보존.

RED trace없음 차단·주변률 곱·중복/0 → GREEN 집계·선택상세 coverage 연결 → REFACTOR v1 feed/경제사건 보존. 시험: `TB/decision-fact-ingestion.test.ts`.

출구: 집계/상세계약·원가가능범위/원인coverage.

- [ ] **TSC-I06 · DP1 · 전체 시도·구성 비용·대사 연결**

담당 `calculation`; 선행 I02/I05; 지도 BC03·DCV-03·UI-02. Primary **TSC-A025/TSC-A027/TSC-A028/TSC-A029/TSC-A030/TSC-A031/TSC-A074**; related A026.

파일: `D/decision-cost-reconciliation.ts`.

목적/계약: 모든 유료 시도/tool/검수/credit·등록 RAG·공유 root를 고유 사건에 귀속합니다. token 부분집합·직접 joint·basis를 유지합니다.

RED token/청구·sharedroot 중복·joint0 → GREEN 기존 대사/TCA에 driver 연결 → REFACTOR 통화/기간/basis·분모 공유. 시험: `TD/decision-cost-reconciliation.test.ts`.

출구: E01/E02/E03/E06/E12·V01~03 대사.

- [ ] **TSC-I07 · DP1 · 공통 비교 fragment·근거 계약**

담당 `integration`; 선행 I02/I03/I04/I06; 지도 BC09·UI-01/02·DCV-01~03. Primary **TSC-A070**; related A001.

파일: `AD/decision-workspace.ts`. **제안**: `AD/supply-chain-comparison.ts(typed fragment 제안)`.

목적/계약: 같은 manifest의 서버 원값/조건/unknown/근거/actions를 명시 version fragment로 제공합니다. UI 재계산·graph1:1은 없습니다.

RED old DTO새field·다른 평가·0치환 → GREEN 명시 version 표/근거 fragment → REFACTOR 기존 reader/표 재사용. 시험: `TP/decision-workspace-screen.test.tsx`.

출구: 지원/미지원 version·같은 표/근거payload 전달.

- [ ] **TSC-I08 · DP2 · N01 무쓰기 선택 preview**

담당 `backend`; 선행 I07; 지도 BC04·DCV-04·UI-03. Primary **TSC-A068**; related A009/A011.

파일: `H/enterprise-composition.ts`·`AP/enterprise-unit-of-work.ts`. **제안**: `AU/evidence-transfers.ts·H/enterprise-supply-chain-api.ts·AP/supply-chain-selection-reader.ts`.

목적/계약: N01은 model_endpoint/gpu_recipe를 pure readSnapshot에서 해석합니다. exempt POST auth/origin/body를 유지하고 쓰기포트/audit/idem/job/신호/재수집은 없습니다. legacy body4000 불변. N01 Next preview wrapper·인증client.preview·composition 등록을 같은 작업에서 연결합니다. wrapper/client 메서드는 제안입니다.

RED preview쓰기·임의값/scope·GPU=offer → GREEN 두 branch→hash/조건/actions → REFACTOR N02와 pure해석 공유. 시험: `제안 TH/supply-chain-api.test.ts`.

출구: preview 전후 무쓰기·두branch·auth/origin 반례.

- [ ] **TSC-I09 · DP2 · N02 대안 초안·멱등·CAS**

담당 `backend`; 선행 I08; 지도 BC05·DCV-04·UI-03. Primary **TSC-A010/TSC-A067**; related A011/A068.

파일: `H/enterprise-decisions-api.ts`·`AU/decisions.ts`·`R/decision-case-repository.ts`. **제안**: `I08의 evidence-transfers 저장 분기·wrapper(제안)`.

목적/계약: N02 key/body replay를 UOW에 맞춥니다. preview 재검사→case CAS→대안/참조→audit/idem receipt를 한 transaction에 저장합니다. 자동 분석/승인 없음. N02 Next transfer wrapper·인증client.save·composition 등록을 같은 작업에서 연결합니다. wrapper/client 메서드는 제안입니다.

RED stale head/hash·key/body·child실패 → GREEN UOW CAS/idem/rollback·재조회 → REFACTOR 기존 revise/save 공유. 시험: `TI/db/decision-case-child-batch.test.ts`.

출구: replay/동시CAS·rollback·초안재조회.

- [ ] **TSC-I10 · DP2 · N06 초안 fixed-input·job·receipt**

담당 `backend`; 선행 I07/I09; 지도 BC06/07·UI-04. Primary **TSC-A073**; related A072/A079.

파일: `D/analysis-job.ts`·`AD/decision-analysis-jobs.ts`·`H/enterprise-decision-analysis-jobs-api.ts`·`P/decision-analysis-job-schema.ts`·`AU/resolve-decision-analysis-job.ts`·`I/decision-analysis-engine-registry.ts`.

목적/계약: N06 새 immutable canonical draft union을 normalize/sameRequest·anchor·codec·SQL latest/result·등록 artifact/executor/consumer·hash/CAS까지 연결합니다. nullableSQL≠domain/codec/완료. 예약/완료는 짧은 UOW, hydrate/계산은 transaction 밖입니다. N06 Next analyses wrapper·인증client.enqueue·composition 등록을 같은 작업에서 연결합니다. wrapper/client 메서드는 제안입니다.

RED fake평가·변조hash·cancel/옛latest → GREEN draft round trip·artifact/consumer/완료 → REFACTOR old job/lease/hash 보존. 시험: `TB/decision-analysis-jobs.test.ts·decision-analysis-job-concurrency.test.ts(같은 폴더)`.

출구: draft/SQL round trip·artifact/consumer/receipt·cancel/late 재현.

- [ ] **TSC-I11 · DP2 · N07 동일 receipt 평가 고정**

담당 `backend`; 선행 I10; 지도 BC08·UI-04. Primary **TSC-A012**; related A020/A051.

파일: `H/enterprise-decision-model-costs-api.ts`·`P/decision-workflow-evaluation-schema.ts`·`R/enterprise-evaluation-repository.ts`. **제안**: `AU/freeze-supply-chain-evaluation.ts·N07 wrapper`.

목적/계약: N07 same scope/case/input/result/projection/source와 현재 권리/CAS·성공 receipt를 검사합니다. I01의 새 format/engine 판정 시 CHECK/codec/reader migration·old bytes 복원을 준비합니다. N07 Next supply-chain wrapper·인증client.freeze·composition 등록을 같은 작업에서 연결합니다. wrapper/client 메서드는 제안입니다.

RED 다른 receipt/hash·권리/경합·format위장 → GREEN 동일 hash평가 atomic고정/재조회 → REFACTOR old freeze/bytes 복원. 시험: `TB/decision-workflow-restore.test.ts`.

출구: unknown 검토/적격선택 분리·신구format 복원.

- [ ] **TSC-I12 · DP2 · PUBLIC 선택·회사 전달 UI**

담당 `ui`; 선행 I08/I09; 지도 UI-03·DCV-04. Primary **TSC-A009/TSC-A011**; related A010/A065.

파일: `W/public-analysis-client.tsx`·`W/public-analysis-services.ts`·`PC/model-performance-screen.tsx`·`PC/hardware-comparison-screen.tsx`. **제안**: `W/public-evidence-transfer.tsx·선택적 읽기 selection prop`.

목적/계약: Main mutation/Catalog vendorChoice를 보존합니다. 새읽기 selection union→Enterprise부모·별도인증 N01/N02 caller입니다. 공개 whitelist/credentials omit 유지.

RED 옛sourcecallback·중복저장·Main회귀 → GREEN 선택→N01→명시N02·초안 → REFACTOR Main callback/공개fetch 보존. 시험: `TP/public-analysis-client.test.tsx`.

출구: 클릭당1이벤트·명시1저장·409/옛source 복구.

- [ ] **TSC-I13 · DP2 · D02 비교표·근거·다음 행동**

담당 `ui`; 선행 I07/I10/I11; 지도 UI-01/02/04·BC09. Primary **TSC-A006**; related A012.

파일: `W/decision-workspace-client.tsx`. **제안**: `W/decision-supply-chain-comparison.tsx(현재 props 의미가 다를 때만)`.

목적/계약: I07값/actions·I10job·I11receipt 소비. 표→필수unknown→변수→저장/분석/고정→D03이며 상세는 같은평가/item을 읽습니다.

RED 옛결과고정·늦은응답·unknown선택 → GREEN 비교표/편집보존·고정→D03 → REFACTOR 기존 표/서랍/표현 재사용. 시험: `TP/decision-workspace-client.test.tsx`.

출구: 표/상세/편집·분석/고정·unknown 다음행동.

- [ ] **TSC-I14 · DP2 · 고정 D03·D01 영향 안건**

담당 `backend_ui`; 선행 I02/I11/I13; 지도 BC09·DCV-08·UI-05. Primary **TSC-A053/TSC-A054/TSC-A055/TSC-A056**; related A047.

파일: `W/decision-home-client.tsx`.

목적/계약: 고정pin 가격/권리/종료/조건 영향만 D01목록입니다. D03 same evaluation/fingerprint·현재action으로 검토/선택/한도/예산을 구분합니다.

RED 신호중복·과거변경·읽음=완료 → GREEN 영향diff·동일 고정승인 문맥 → REFACTOR signal자연키/action 공유. 시험: `TH/decision-work-items.test.ts`.

출구: 허용영향목록·과거불변·고정승인/현재권리.

- [ ] **TSC-I15 · DP3 · SLO·정수 용량·선언 공급안**

담당 `calculation`; 선행 I03/I04/I06; 지도 BC07·DCV-05·UI-06. Primary **TSC-A033/TSC-A034/TSC-A035/TSC-A036/TSC-A037/TSC-A038/TSC-A039**; related A050.

파일: `src/domain/goodput/throughput.ts`.

목적/계약: 같은recipe/길이/부하의 적격/필요/확보/부족·정수칩을 비교합니다. 실시간/batch/예비는 선언안이며 scheduler없음.

RED median=p99·MIG·경계0·공통장애. 저가 batch/Flex/예비/fallback도 마감 위반은 fail, 근거 미확인은 unknown이며 확정 적격 선택 금지입니다. 대체 호출 지연만으로 실패/대기 포함 종단 마감을 통과시키지 않습니다. → GREEN domain안 goodput/정수/선언안 → REFACTOR 기존 tail/단위/손실 공유. 시험: `test/unit/domain/goodput/throughput.test.ts`.

출구: E04/E08/V04·p99부재/범위밖unknown.

- [ ] **TSC-I16 · DP3 · 공급 TCA·국내 전력·임금·FX**

담당 `calculation`; 선행 I02/I03/I04/I06; 지도 BC07·DCV-06·UI-06. Primary **TSC-A042/TSC-A043/TSC-A044**; related A041.

파일: `D/korean-electricity-cost.ts`.

목적/계약: 같은requirement/binding과 등록 goodput/품질로 동등공급 원가 계산. I15새용량/공급안 전체F11연결은I18에서, 공식요금/권리누락은affected partial입니다.

RED 전력/PUE·FX날짜·요금0·cash중복 → GREEN 동등 원가/지급·affected partial → REFACTOR 기존 engine/유한감도 공유. 시험: `TD/korean-electricity-cost.test.ts`.

출구: E09/E10/V04 원통화/부분합·전체TCA제한.

- [ ] **TSC-I17 · DP3 · 약정·잔여 의무·추가 현금**

담당 `calculation`; 선행 I03/I06; 지도 BC07·DCV-07·UI-06. Primary **TSC-A045/TSC-A046/TSC-A047/TSC-A048**; related A042.

파일: `D/contract-cash-schedule.ts`.

목적/계약: 잔여 최소의무/미사용·전환/이중운영·초기지급을 기간원가와 분리합니다. 공유배부감소≠cash절감입니다.

RED 잔여/전환비 누락·배부=cash → GREEN 미래지급/증분부호·기존한도 → REFACTOR 기존 schedule/효력 공유. 시험: `TH/decision-workflow-reviews.test.ts`.

출구: E06/E07 현금/기간원가·계약unknown 고정.

- [ ] **TSC-I18 · DP3 · 조건별 공급·현금 UI와 기존 X01**

담당 `ui`; 선행 I13/I15/I16/I17; 지도 UI-06·DCV-05~07. Primary **TSC-A041**; related A033.

파일: `W/decision-portfolio-client.tsx`.

목적/계약: I15~17을 관련안건에 연결합니다. 필요한graph/동등표·기존X01유한조합/sharedroot·한도·필수인력/자원을 보존합니다.

RED 조합강제·sharedroot중복·축혼합 → GREEN 조건별 공급/현금·기존X01 → REFACTOR 기존표/지급/URL 공유. 시험: `TP/decision-portfolio-client.test.tsx`.

출구: 용량조건부·shared한도·지급/승인 예정여정.

- [ ] **TSC-I19 · DP3 · 적용·동등 관측 projection**

담당 `backend`; 선행 I04/I05/I06/I11; 지도 BC09·DCV-09·UI-07. Primary **TSC-A057/TSC-A058/TSC-A059/TSC-A060**; related A026.

파일: `D/decision-followup-comparison.ts`.

목적/계약: 고정config/실제적용·동일cohort 비용/joint/공수/cash 비교. expected불변·정정개정이며 인과ROI자동계산없음.

RED 승인=applied·cohort차이·지연0 → GREEN 적용/joint/누락 비교projection → REFACTOR expected/정정/권리 보존. 시험: `TD/decision-followup-cohort.test.ts`.

출구: E01/E12/V03·부분적용/늦은청구 reader.

- [ ] **TSC-I20 · DP3 · 세 업무 합성 저장·D04 여정**

담당 `ui_data`; 선행 I12/I13/I18/I19; 지도 UI-07·DCV §3/4. Primary **TSC-A069**; related A058.

파일: `W/decision-followup-client.tsx`.

목적/계약: 3업무 synthetic feed/demo 저장·고정·적용/관측 연결. dataMode/adapterKind/sourceKind 구분·실제고객보류입니다.

RED 합성=고객성과·다른개정복원 → GREEN 3업무 저장→고정→합성관측 → REFACTOR fixture/seed/공개원값 보존. 시험: `TP/decision-followup-client.test.tsx`.

출구: 3업무manifest·저장위치·합성의존·후속여정.

- [ ] **TSC-I21 · DP4 · 조직·현재 권리·파생값·호환 회귀**

담당 `verification`; 선행 I14/I18/I19/I20; 지도 BC10·DCV §4·UI 권리/출력. Primary **TSC-A065/TSC-A066/TSC-A071/TSC-A076**; related A067/A072.

파일: `C/enterprise-review-export-api-client.ts`.

목적/계약: 현재조직/mode·membership/권리·cache TTL/정정·파생값/CSV/print를 검사하고 old bytes/UOW경합을 대사합니다.

RED oldgrant·타scope·역산/TTL cache → GREEN 현재 허용/거부·출력projection → REFACTOR 권리 없는 브라우저 메모리 blob/표시/응답만 비우고 서버 고정자료/원문/증거는 보존. 시험: `TB/decision-workflow-references.test.ts`.

출구: SQL/HTTP/codec·current rights·파생출력/cache 대조.

- [ ] **TSC-I22 · DP4 · 브라우저·접근성·Main 회귀**

담당 `verification`; 선행 I14/I18/I20; 지도 UI §7·DCV §4. Primary **TSC-A077/TSC-A078**; related A009.

파일: `TE/enterprise-ui-v6v7/keyboard-fields.spec.ts`. **제안**: `TE/token-supply-chain-ui/flows.spec.ts(신규 여정 제안)`.

목적/계약: J01~16·320/390px·200%·키보드/테마/표/인쇄와 Main callback/source분기·URL/필터 복원을 확인합니다.

RED 잘림/hover·옛callback·중복onChange → GREEN 브라우저여정/Main회귀 → REFACTOR 기존 fixture/표fallback 공유. 시험: `TE/model-performance.spec.ts`.

출구: 뷰포트/키보드/테마/Main/출력 관찰·미실행구분.

- [ ] **TSC-I23 · DP4 · 상한·성능·전체 품질 명령**

담당 `verification`; 선행 I21/I22; 지도 DCV §4·BC10. Primary **TSC-A079**; related A073.

파일: `TS/enterprise-test-storage-budget.mjs`·`test/unit/support/enterprise-test-storage.test.ts`.

목적/계약: 사용자 승인 상한32GiB·여유16GiB·새 DB는 실행당 8개(종료 후 회수 없음)·fixture512MiB를 별도검사합니다. 2026-10-13 상한 승인과 원본 보존은 ACTIVE.md에 기록했습니다. Python 예약은 산술 검사이며 동시 실행 잠금이 없습니다. 통합 담당이 무거운 실행을 직렬화하고 현재 보존량을 측정합니다. 한 DB의 50개 업무/20개 HTTP 요청은 별도 성능 run입니다.

RED 예약/여유부족·quota·가짜PASS → GREEN guard통과 run만p95/품질측정 → REFACTOR cap/보관/runner 보존. 시험: `test/performance/enterprise-benchmarks.ts`.

출구: 예약산술/직렬화·저장/새DB측정·명령exit·50업무20HTTP·p95/미실행기록.

- [ ] **TSC-I24 · DP4 · 64개 증거·복원·인수 정리**

담당 `integration`; 선행 I23; 지도 세 지도·07 수용/인수. Primary **TSC-A080**; related A072.

파일: `docs/plans/token-supply-chain-optimization/acceptance-task-map.csv`.

목적/계약: primary64증거와 related 재사용을 구분합니다. retired16·기존55/180/DWI·미커밋·artifact/hash/복원·고객/운영보류 보존.

RED 미실행=PASS·hash=재현·원본변경 → GREEN 64ID증거/미실행·복원/인수 → REFACTOR 기존상태·권리/처분 분리. 시험: `TB/decision-workflow-restore.test.ts`.

출구: 64증거/미실행/실패·retired16·원본복원·고객/운영 분리인수.

## 최종 실행 경계

I23 gate뒤 AGENTS/package.json의 typecheck·lint·format:check·lint:arch·db:check·coverage·E2E/platform·static·build·audit를 실행합니다. 현재Nodeguard의 새 DB 8개는 실행당 누적 수이며 종료 후 회수되지 않습니다. Python352MiB/build1GiB 예약은 산술검사로 동시등록/차단이 아닙니다. 무거운실행은 직렬화하고 보존량/여유를 확인합니다. 한DB의50업무/20HTTP와 구분합니다. 부족하면 그실행을 미실행으로 남기며 cap확대·기존자료삭제·guard우회·새guard플랫폼은 없습니다.

계획 작성 당시에는 카드만 작성했습니다. 2026-10-13 구현 승인 후의 실제 실행·시험·완료 상태는 07 구현 진행 기록과 실행 원장을 따릅니다. 고객 연결·외부 계정·운영 변경은 별도 승인 범위로 유지하며 고객 실측·사용성·효과는 검증 완료로 표시하지 않습니다.
