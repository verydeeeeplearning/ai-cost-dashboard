# 64개 기준의 구현·실행 증거 대사 초안

2026-10-13 작성한 독립 검토 초안입니다. 원목록은 [acceptance.json](../../design/token-supply-chain-optimization/acceptance.json)의 revision 2입니다. 현재 기준 64개와 제외한 기준 16개를 각각 대사합니다. 이 문서는 기존 설계의 `planned` 상태, CSV, 작업 원장, 인수인계의 완료 상태를 바꾸지 않습니다.

계산·서버 계약·합성 저장 흐름에는 실행 증거가 있습니다. 브라우저, PostgreSQL 경쟁, 전체 품질 명령, 성능 목표와 최종 원천 감사는 아직 완료 증거가 없습니다. 자료 확인 범위는 아래에 이름과 시각을 적은 실행까지이며 마지막 확인 실행은 2026-10-12 23:24:07 UTC에 종료했습니다. 뒤에 이루어진 수정은 그 실행으로 검증됐다고 보지 않습니다. 실제 고객·Clerk·운영 배포·새 공개 자료 수집은 확인 범위에 없습니다.

## 1. 판정 방법

- **로컬 확인(confirmed local)**: 해당 기준의 좁은 계산 계약을 실제 실행과 선택한 반례로 확인했습니다. 제품 전체 인수, 사용성, 실제 고객 결과를 뜻하지 않습니다.
- **부분 확인(partial)**: 구현 또는 실행 증거가 있지만 기준의 모든 조건·현재 소비자·환경을 확인하지 못했습니다. 각 행에 남은 확인을 적습니다.
- **대기(pending)**: 필요한 실행이 없거나 실패했습니다. 시험 소스 작성, 컨테이너 준비, 구현 존재만으로 통과시키지 않습니다.

아래 판정은 로컬 확인 3개, 부분 확인 57개, 대기 4개입니다. **64개 전체 PASS 판정이 아닙니다.** 여러 ID가 같은 시험을 참조해도 독립 시험 수로 다시 세지 않습니다. 성공 시험 수를 기준 수로 환산하지 않습니다. `green`이라는 실행 이름도 통과 근거가 아닙니다. `result.exitCode`, `guardStopped`, 실제 로그와 실행 명령을 함께 봅니다.

## 2. 실행 증거 목록

모든 실행 자료는 [native 폴더](../../operations/enterprise-decision-workflow/implementation-20261010/native/)에 있습니다. 아래 링크의 `start`는 대상 파일·명령·시작 시각, `result`는 종료 시각·종료 코드·가드 중단 여부, `log`는 실제 결과입니다. 날짜는 모두 **2026-10-12 UTC**입니다. 표의 약호는 4절에서 사용합니다.

| 약호 | 실행과 UTC 구간 | 실제 결과 | 적용 한계 |
|---|---|---|---|
| R1 | `tsc-i02-refactor-01`, 18:01:04→18:01:20 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i02-refactor-01-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i02-refactor-01-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i02-refactor-01.log)) | exit 0, guardStopped=false, 7파일 65시험 | AA/기존 Epoch·schema·reader·비교 회귀입니다. 뒤에 추가한 음수 8필드 반례는 별도 혼합 실행 R12의 AA 하위 파일에서 확인합니다. |
| R2 | `tsc-i03-regression-01`, 18:07:43→18:07:58 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i03-regression-01-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i03-regression-01-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i03-regression-01.log)) | exit 0, false, 6파일 36시험 | 요구·품질 binding 단위 회귀입니다. |
| R3 | `tsc-i03-http-green-01`, 20:05:22→20:05:54 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i03-http-green-01-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i03-http-green-01-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i03-http-green-01.log)) | exit 0, false, 1시험 PASS·4 skipped | `-t 명시 공급 요구`만 실행한 메모리 SQL HTTP 증거입니다. 5시험 전체 통과로 기록하지 않습니다. |
| R4 | `tsc-i05-refactor-01`, 18:19:44→18:19:59 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i05-refactor-01-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i05-refactor-01-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i05-refactor-01.log)) | exit 0, false, 6파일 47시험 | fact·lineage·대사·포함 관계의 단위 증거입니다. |
| R5 | `tsc-foundation-green-04`, 19:28:19→19:28:34 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-foundation-green-04-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-foundation-green-04-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-foundation-green-04.log)) | exit 0, false, 12파일 241시험 | 원가·국내 비용·용량·기존 goodput/GPU/전력/자본/FX 함수 회귀입니다. 나중의 유리수 정확 올림은 R10에 대응합니다. |
| R6 | `tsc-integrated-node-green-09`, 20:28:20→20:28:35 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-integrated-node-green-09-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-integrated-node-green-09-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-integrated-node-green-09.log)) | exit 0, false, 11파일 **100시험** | 전달 preview/save, 원가·비교·job·freeze·codec 계약입니다. 실제 PostgreSQL 경쟁 증거가 아닙니다. |
| R7 | `tsc-policy-projection-node-green-04`, 21:35:48→21:36:06 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-policy-projection-node-green-04-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-policy-projection-node-green-04-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-policy-projection-node-green-04.log)) | exit 0, false, 10파일 58시험 | 등록 정책·capture·scenario·후속 원천 경계입니다. |
| R8 | `tsc-pins-projections-node-green-05`, 22:13:01→22:13:21 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-pins-projections-node-green-05-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-pins-projections-node-green-05-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-pins-projections-node-green-05.log)) | exit 0, false, 13파일 77시험 | 자동 scenario pin·현재 접근·D01·trusted 공개 투영·후속 계산입니다. |
| R9 | `tsc-integration-dom-green-05`, 22:32:50→22:33:26 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-integration-dom-green-05-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-integration-dom-green-05-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-integration-dom-green-05.log)) | exit 0, false, 8파일 46시험 | DOM 소비자 증거입니다. 실제 레이아웃·브라우저 확대·인쇄·키보드 사용성을 보증하지 않습니다. |
| R10 | `tsc-i18-i21-artifacts-node-green-06`, 22:40:07→22:40:37 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i18-i21-artifacts-node-green-06-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i18-i21-artifacts-node-green-06-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i18-i21-artifacts-node-green-06.log)) | exit 0, false, 12파일 86시험 | scenario 정확 수량·capacity codec·현재 report 권리·legacy replay의 선택한 반례입니다. 모든 원문 복원 여정의 통과와 다릅니다. |
| R11 | `tsc-demo-journey-db-green-09`, 22:55:22→22:56:26 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-demo-journey-db-green-09-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-demo-journey-db-green-09-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-demo-journey-db-green-09.log)) | exit 0, false, 1파일 2시험 | 한 메모리 SQL DB의 합성 3업무 등록→분석→고정→선택→적용→후속 조회입니다. PUBLIC 가격의 적용일은 미확인이며 성공 발행·전달을 강요하지 않았습니다. |
| R12 | `tsc-dp1-shared-red-01`, 18:26:41→18:26:56 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-dp1-shared-red-01-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-dp1-shared-red-01-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-dp1-shared-red-01.log)) | **exit 1**, false | AA 15시험은 통과했지만 원가·등록 결과·국내 비용의 RED가 포함된 혼합 실행입니다. 전체 PASS가 아닙니다. |
| R13 | `tsc-foundation-mixed-green-07`, 19:51:28→19:51:44 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-foundation-mixed-green-07-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-foundation-mixed-green-07-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-foundation-mixed-green-07.log)) | **exit 1**, false | 등록 결과·cash 시험은 실패 목록에 없고 job schema의 2시험이 실패했습니다. 해당 하위 계약의 증거로만 사용합니다. |
| R14 | `tsc-i18-zero-i19-joint-red-green-02`, 21:13:11→21:13:28 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i18-zero-i19-joint-red-green-02-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i18-zero-i19-joint-red-green-02-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i18-zero-i19-joint-red-green-02.log)) | **exit 1**, false, 3실패·102통과 | cash 8시험·국내 비용 등 통과한 하위 파일과 zero/빈 cost/joint RED를 구분합니다. joint 후속 GREEN은 R8, zero capacity는 R10, 합성 빈 비용 GREEN은 R7입니다. R11은 저장 여정을 확인합니다. |
| R15 | `tsc-i14-i20-db-green-06`, 22:41:38→22:42:26 ([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i14-i20-db-green-06-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i14-i20-db-green-06-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i14-i20-db-green-06.log)) | **exit 1**, false, I14 1시험 PASS·I20 2실패 | `supply-chain-persistence.test.ts` 하위 파일의 순차 SQL/CAS/재시도/권리 증거입니다. 최종 독립 GREEN 재실행은 아직 필요합니다. |

혼합 실행 R12~R15의 하위 파일 판독은 `start`의 대상 파일, `log`의 실패 파일 목록·전체 집계, 해당 assert를 함께 대조한 결과입니다. 조용한 reporter가 통과 파일 이름을 생략하는 경우가 있으므로, 전체 실행 PASS를 대신하지 않습니다.

공통 타입 검사 `tsc-current-typecheck-06`은 23:07:35→23:08:12 UTC에 exit 0·guardStopped=false입니다([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-current-typecheck-06-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-current-typecheck-06-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-current-typecheck-06.log)). 이는 타입 검사만 확인합니다. 앞선 typecheck 01~05의 실패를 삭제하거나 전체 QA PASS로 바꾸지 않습니다.

## 3. 제품 소비자와 시험의 연결

아래 약호는 실제 제품 파일입니다. 같은 이름의 시험이 있어도 제품이 그 값을 읽는 경로를 따로 적었습니다. 이 경로의 존재만으로 runtime 통과를 주장하지 않습니다. 시험 약호의 기본 경로는 `test/unit/`이며, 표에 예외를 적었습니다.

| 소비자 약호 | 제품 경로 | 선택한 시험 파일 |
|---|---|---|
| C1 공개 값 | `src/application/reference-data/model-performance-snapshot.ts` → `src/infrastructure/reference-data/{json,http,published}-model-performance-repository.ts`, `bundled-model-performance-projection.ts` → `src/presentation/components/model-performance-screen.tsx` | `infrastructure/ingestion/artificial-analysis-free.test.ts`, `infrastructure/reference-data/model-performance-snapshot-schema.test.ts`, `infrastructure/reference-data/bundled-model-performance-projection.test.ts`; repository 두 시험은 `test/integration/infrastructure/` |
| C2 요구·결과 | `src/domain/enterprise/workload-requirement.ts`, `src/application/enterprise/use-cases/service-outcomes.ts`, `registered-workload-result.ts`, `verify-fixed-workload-result-packets.ts` | `domain/enterprise/workload-supply-chain-requirement.test.ts`, `application/enterprise/registered-workload-result.test.ts`; HTTP는 `test/integration/http/enterprise/service-outcomes-api.test.ts` |
| C3 공개 전달 | `src/application/enterprise/use-cases/evidence-transfers.ts`, `src/infrastructure/enterprise/registered-public-selection-reader.ts`, `src/infrastructure/http/routes/enterprise-evidence-transfers-api.ts` → `src/app/enterprise/public-evidence-transfer.tsx` | `application/enterprise/evidence-transfers.test.ts`, `infrastructure/http/enterprise-evidence-transfers-api.test.ts`, `infrastructure/enterprise/public-evidence-transfer-persistence.test.ts`, `presentation/enterprise/public-evidence-transfer.test.tsx` |
| C4 집계·원가 | `src/domain/enterprise/decision-fact-observation.ts`, `token-supply-chain-cost.ts` → `src/application/enterprise/supply-chain-comparison.ts` | `domain/enterprise/{decision-fact-observation,token-supply-chain-cost}.test.ts`, `application/enterprise/supply-chain-comparison.test.ts` |
| C5 공급·국내 비용 | `src/domain/enterprise/supply-chain-capacity.ts`, `src/application/enterprise/supply-chain-domestic-costs.ts`, `registered-supply-chain-{scenarios,scenario-money,scenario-capture,endpoint-policy}.ts` | `domain/enterprise/supply-chain-capacity.test.ts`, `application/enterprise/{supply-chain-domestic-costs,registered-supply-chain-scenarios,registered-supply-chain-scenario-money,registered-supply-chain-scenario-read,registered-supply-chain-endpoint-policy}.test.ts` |
| C6 현금 | `src/domain/enterprise/supply-chain-contract-cash.ts` → `registered-supply-chain-scenario-money.ts` → comparison의 `contractCash` | `domain/enterprise/supply-chain-contract-cash.test.ts`, `application/enterprise/registered-supply-chain-scenario-money.test.ts` |
| C7 분석·고정 | `src/application/enterprise/use-cases/{resolve-supply-chain-analysis-job,freeze-supply-chain-evaluation,read-supply-chain-evaluation}.ts`, `registered-supply-chain-hydrator.ts`, `src/infrastructure/http/routes/enterprise-supply-chain-analysis-api.ts` → `src/app/enterprise/decision-supply-chain-workspace.tsx` | `application/enterprise/{resolve-supply-chain-analysis-job,supply-chain-analysis-job,freeze-supply-chain-evaluation,read-supply-chain-evaluation,supply-chain-fixed-result-integrity}.test.ts`, `infrastructure/persistence/token-supply-chain-job-schema.test.ts` |
| C8 검토·선택 | `src/app/enterprise/decision-supply-chain-comparison.tsx`, `decision-workspace-record.tsx`, `decision-workspace-review-requests.tsx`, `src/application/enterprise/supply-chain-selection.ts` | `presentation/enterprise/{decision-supply-chain-comparison,decision-workspace-record,supply-chain-decision-review-consumer}.test.tsx`, `application/enterprise/supply-chain-selection.test.ts` |
| C9 영향 안건 | `src/application/enterprise/use-cases/read-decision-home.ts`와 기존 signal/monitor reader → 기존 D01 | `application/enterprise/{read-supply-chain-home,read-decision-home}.test.ts`, `infrastructure/db/supply-chain-monitor-reference.test.ts` |
| C10 적용·후속 | `src/application/enterprise/{read-registered-supply-chain-observation,supply-chain-followup}.ts`, `src/domain/enterprise/supply-chain-followup.ts` → `src/presentation/enterprise/supply-chain-followup-comparison.tsx` | `application/enterprise/{read-registered-supply-chain-observation,supply-chain-followup,read-supply-chain-followup}.test.ts`, `domain/enterprise/supply-chain-followup.test.ts`, `presentation/enterprise/supply-chain-followup-comparison.test.tsx` |
| C11 보고·보존 | `src/application/enterprise/mappers/supply-chain-review-summary.ts`, 기존 review reader/engine registry, `src/application/enterprise/supply-chain-engine-artifact.ts` | `application/enterprise/supply-chain-review-output.test.ts`, `infrastructure/db/supply-chain-review-reader.test.ts`, `infrastructure/enterprise/{decision-e6ea-replay,decision-f22c-replay,portfolio-e5787-replay}.test.ts`; 복원은 `test/integration/db/enterprise/supply-chain-backup-restore.test.ts` |
| C12 실제 합성 저장 | 기존 HTTP·DB UOW·ServiceOutcomes·ManageExecution에 연결한 `test/support/token-supply-chain-demo-journey.ts` | `test/integration/http/enterprise/token-supply-chain-demo-journey.test.ts`; 브라우저 준비는 `test/e2e/token-supply-chain-ui/flows.spec.ts` |

## 4. 현재 64개 기준별 대사

시험 이름은 전체 시험 제목의 핵심 문구를 적었습니다. R 번호는 실행 증거, C 번호는 제품 소비자입니다. “남은 확인”은 기준의 원문을 축소하는 변경이 아닙니다. 반복되는 브라우저·최종 권리·환경 확인은 그대로 필요합니다.

| ID | 판정 | 실제 증거·assert → 소비자 | 남은 확인 |
|---|---|---|---|
| TSC-A001 | 부분 확인 | R1/R8/R9, AA 단위·null/0 및 Main/서버 동일 투영 hash, 공개 CI/median 원값 표시 → C1/C3 | 서로 다른 recipe·시점의 PUBLIC 표·그래프·상세가 같은 원문을 보여 주는 실제 브라우저 대사 |
| TSC-A002 | 대기 | C1의 현재 metric enum/schema는 Epoch·AA입니다. 해당 METR success-level/horizon/scaffold 계약의 실행 assert를 찾지 못했습니다. | 인간 전문가 소요 시간·성공 수준·CI·방법·외삽·갱신 종료를 분리하는 소비자와 실행 증거 |
| TSC-A003 | 부분 확인 | R8/R10, source hash 변경 manifest 분리·trusted v1 원문/ZIP 보존·fixed fingerprint 재검사 → C1/C7/C11 | 전체 원문 복원, source head 변경 후 실제 D03 읽기와 현재 권리 대사 |
| TSC-A004 | 부분 확인 | R1/R8, v1/v2·기존 index/accuracy·잘못된 metric/schema 거부 → C1 | 새 duration/score/CI v3의 성공 소비 계약은 미확인입니다. AA 가격 투영을 v3 전체 지원으로 해석하지 않습니다. |
| TSC-A005 | 부분 확인 | R2/R3, 구형 기본값 미주입·명시 공급 요구 저장 HTTP 1시험 → C2 | 현재 UI→저장→재조회, scope/auth/audit의 전체 경우; skipped 4시험은 이 실행의 증거 아님 |
| TSC-A006 | 부분 확인 | R2/R6/R7, 빈 검사 적격 금지·저가 QA 실패·policy unknown·예산 위반 제외 → C2/C4/C5 | 전 요구 행렬과 현재 parent 소비자; 공개 성능 점수를 회사 합격 판정으로 쓰지 않는 브라우저 확인 |
| TSC-A007 | 부분 확인 | R13의 등록 결과 파일, 다른 구성·cohort·split·QA 한도 거부, R9 공개 값/회사 checks 구분 → C2/C3 | rubric·누락 조건의 실제 상세 표시와 공개 고득점 후보 여정 |
| TSC-A008 | 부분 확인 | R2/R6, SLO 실패 제외·현재 대상 변경 시 비용 분모 재사용 금지 → C2/C4 | E11의 요구 개정 뒤 현재 API/UI 재평가 전체 여정 |
| TSC-A009 | 부분 확인 | R6/R9, N01 현재 권리 재검사·무쓰기, GPU price=null 초안·offer/확보/원가 unknown → C3 | 실제 Main/PUBLIC callback→인증 부모→N01. I20의 적용일 미확인 가격은 성공 전달 증거가 아님 |
| TSC-A010 | 부분 확인 | R6, N02 같은 UOW revise·strict body·receipt 재시도/다른 본문 409·기존 사적 원가 권리 철회 → C3 | 실제 SQL N02 성공/동시 CAS/감사 원자성; 임의 숫자·점수 입력 없이 부모에 새 revision 반영 |
| TSC-A011 | 부분 확인 | R9, 이전 preview 취소·늦은 응답 버림·409 선택 보존·같은 key 재시도 → C3 | 실제 브라우저의 뒤섞인 네트워크·편집·안건 전환과 focus/복구 |
| TSC-A012 | 부분 확인 | R6/R15, unknown 검토용 freeze·현재 권리/CAS·pending 선택 409·보류 기록 → C7/C8 | 새 D03 현재 consumer와 승인·예산 연결 완료/재실행 |
| TSC-A018 | 부분 확인 | R13/R7/R8, 같은 direct joint/hash 반환·다른 config/split/시도 한도·부족한 root 거부, process/read 분리 → C2/C7 | 모든 correction·holdout·표본/누락 조합의 실제 저장/회수; 혼합 R13을 전체 PASS로 올리지 않음 |
| TSC-A020 | 부분 확인 | R6/R15, unknown 검토용 고정·선택 차단·missing 원값 보존 → C2/C7/C8 | D03 후속 확인 조건의 실제 표시/검토 요청 연결; 자동 검증 계획 생성은 비범위 |
| TSC-A025 | 로컬 확인 | R4/R5/R6, 포함 cache/reasoning 중복 금지·부분집합 초과 거부·cache write 별도·100k/80k/20k/10k=0.216USD → C4 | 실제 고객 meter 확인은 범위 밖이며, 화면 전 구간의 동일 단위 표시와 최종 QA는 별도 |
| TSC-A026 | 부분 확인 | R4/R5/R8, trace 없이 확인 청구5USD/direct joint2건=2.5USD·누락 비용 knownPartial → C4/C10 | 상세 tool/검수/retry/fallback lineage의 모든 실제 저장 경로. trace 부재를 총 단가 계산 불가로 바꾸지 않음 |
| TSC-A027 | 부분 확인 | R5/R6, net credit 재차감 금지·미확인 credit 미차감·미대사 invoice 부분합 보존 → C4 | E02 gateway/provider/list/effective/payment 관점 전체와 정정/환급/잔여의 화면·등록 대사 |
| TSC-A028 | 부분 확인 | R5/R14/R8, joint0 분모 대체 금지·같은 사실 중복 제거·공유 지급100/배부30→0 구분 → C4/C6/C10 | E01·E06의 배부/미배부 조직 합계와 실제 재조회 전체 |
| TSC-A029 | 부분 확인 | R5/R6의 범위별 cost·공통 기간/통화/basis 검사 → C4/C5 | E03 RAG index/retrieval/generation 고정/변동 전체 숫자 oracle는 해당 실행 목록에서 별도 대응을 확보하지 못함. 튜닝 job은 요구하지 않음 |
| TSC-A030 | 부분 확인 | R13/R6, related 결과·다른 QA 기준을 업무 합격으로 승격 금지 → C2/C4 | retrieval 지표와 최종 QA/SLO/채택을 분리하는 실제 RAG 등록 예제/표시 |
| TSC-A031 | 부분 확인 | R2/R4, 문맥 한도 검증·token 부분집합/정수·null 보존 → C2/C4 | tokenizer·입출력 한도·잘림·도메인별 가용성의 전체 소비 경로와 chars→token 가정 금지 반례 |
| TSC-A033 | 부분 확인 | R5/R7/R10, config/길이/동시성 불일치 거부·public 성능으로 tenant 확보 pass 금지·관측 기간 정규화 → C5 | 실제 선언안별 QA/SLO/direct joint와 제공량/확보량 표의 브라우저 대사 |
| TSC-A034 | 부분 확인 | R5/R10, p99 값 부재 unknown·fallback 단독 시간으로 종단 p95 보증 금지 → C5 | burst/queue 평균↔tail 전체 자료와 실제 QA/SLO 공동 범위 표시 |
| TSC-A035 | 부분 확인 | R5/R10, 정수 replica/임대 묶음 올림·0수요 최소 약정 유지·정확 유리수 1/3 올림 보호 → C5 | E04 선언 수요0에서 기간 원가/현금/칩 계단을 끝까지 대사하는 화면 |
| TSC-A036 | 부분 확인 | R5/R7/R10, 다른 길이/동시성/기간·related 측정 거부·미등록 loss 유리수 혼용 금지 → C5 | precision·간섭·curve 밖의 모든 경계와 미확인 출력; 외삽 solver는 추가하지 않음 |
| TSC-A037 | 부분 확인 | R7/R10/R11, 서로 배타적인 scenario별 costs 보존·같은 대안 복수 조건 pending → C5/C7 | 같은 수요/마감의 real-time/batch/reserve 비교를 실제 UI로 대사. scheduler/대기시간 보장은 비범위 |
| TSC-A038 | 부분 확인 | R5/R10, fallback1초≠실패/대기 포함 종단p95 12초, 직접 E08 p95 유효 → C5 | retry 전체 비용과 관측 종단 지연의 같은 경계/기간 화면 표시 |
| TSC-A039 | 부분 확인 | R5/R10, 같은 failure domain 독립 복구 보장 금지·확보 부족/메모리 불가 제외 → C5 | 금지 recovery/region/quota와 정책 조합의 실제 선언안 전 경계 |
| TSC-A041 | 부분 확인 | R5/R7/R10/R11, 2replica/16칩·MIG7slice≠7칩·등록 API의 물리자원 비적용 → C5 | API/임대/자가 전체 동등성·strict V2·shared pool 대사. 공개 token/s를 회사 goodput으로 전환하지 않음 |
| TSC-A042 | 로컬 확인 | R5/R14, E09 IT2kW·PUE1.5 한 번·30kWh 원가4500+고정요금=6720KRW, 60kWh에도 조정500 유지·facility PUE 거부·임대 포함 전력 재가산 금지 → C5 | 알려진 구성의 계산 확인입니다. 실제 국내 계약 전체 요금의 완전성을 주장하지 않음 |
| TSC-A043 | 로컬 확인 | R5/R14, 일부 요금 unknown/knownPartial·날짜/방향 FX 일치·FX 부재 원통화/임금 보존 → C5 | 실제 공급자의 전체 요금·환율 적용일은 추가 원천 확인 대상. affected 총액/순위 unknown을 유지 |
| TSC-A044 | 부분 확인 | R5/R14, 자본 초기1200·3개월 기간원가300 분리·정수 공급·최소 약정 유지 → C5/C6 | 기존/신규 장비·수명/효력·곡선 범위의 전체 조건과 화면. 임의 연속 교점은 비범위 |
| TSC-A045 | 부분 확인 | R13/R14, E07 유지300/전환450/증분150/절감-150·과거paid500 제외·잔여 unknown → C6 | 갱신·부분 해지·미지급 overdue·선택된 비교안의 현재 저장/재조회 전체 |
| TSC-A046 | 부분 확인 | R13/R14, E06 배부30→0·공유 지급100→100·현금절감0, 선납 미사용300≠환급 → C6/C4 | 계약 효력·잔여 최소 의무·미배부 합계와 X01 연결의 전체 대사 |
| TSC-A047 | 부분 확인 | R11 합성 선택/적용 저장, R14 cash 및 R9 기존 record 소비 → C6/C8/C12 | D03 투자조합·승인/예산·지급 사건 실제 소비자 보완 중. 승인을 지급/실현 절감으로 표시하지 않음 |
| TSC-A048 | 부분 확인 | R14 알려진 지급·미확인 해지·초기cash/기간원가 분리, R11 realizedSavings=false → C6/C8/C12 | 실제 D03 부분 계약/임금/단가 unknown freeze 여정·payback 제한·자동 구매 부재 확인 |
| TSC-A049 | 부분 확인 | R2/R7, 같은 요구의 synthetic policy pass·license/보존/tenant 누락 unknown·공개 가격/AA/QA만으로 policy pass 금지 → C2/C5 | 실제 endpoint 처리/저장 region을 각각 표시하고 고정 source/currentrights 대사 |
| TSC-A050 | 부분 확인 | R5/R10, public 성능≠tenant 확보·확보0/맥락없는0 구분 → C5 | quota·예약·EOL·상태·효력의 모든 등록 source와 현재 UI |
| TSC-A051 | 부분 확인 | R2/R6/R15, 빈 check 적격 금지·저가 후보 QA fail 제외·unknown freeze 허용/선택409 → C2/C7/C8 | 실제 D03에서 적격·검토 가능·승인·선택의 구분 |
| TSC-A052 | 부분 확인 | R5/R7/R8, common failure domain·금지 조건·source process/read/currentrights 검사 → C2/C5/C7 | source status가 미래 확률/독립성 보장이 아닌지 전체 UI 및 역산 출력 보안 |
| TSC-A053 | 부분 확인 | R8/R10, D01 같은 fixedID/fingerprint 영향 링크·monitor reader 현재권리 → C9 | 가격·모델·방법·EOL·policy 개정별 실제 dependency 범위와 next action; 모든 안건 알림 금지 |
| TSC-A054 | 부분 확인 | R8/R15, 읽기·same key 순차 재시도 count 불변 → C9/C7 | 동일 source event 신호 dedup의 저장 경쟁과 반복 notification GET 부작용 전체 |
| TSC-A055 | 부분 확인 | R8 과거 고정 읽기/접근 검사·현재 D01 pin → C9/C11 | 종료/지연 source의 실제 빈 화면·갱신 불가·과거 coverage/검토 표시 브라우저 |
| TSC-A056 | 부분 확인 | R8/R15, hash 변경 manifest 분리·권리 회수 원값 차단·과거 fixed fingerprint 유지 → C7/C9/C11 | 새 검토 UI와 과거 선택/승인 불변 전체, 허용 metadata만 남기는 현재권리 경계 |
| TSC-A057 | 부분 확인 | R4/R5/R8, direct joint·fullpopulation·같은 cohort·joint0 보존·주변율 곱 금지 → C4/C10 | E01/E12 전 집계 등식과 safety/채택 분모의 실제 등록/출력 전체 |
| TSC-A058 | 부분 확인 | R8/R11, applied pin/발생 순서·고정 예상 ID·관측 evidence selector·synthetic=true → C10/C12 | 실제 D04 브라우저와 부분 적용 coverage. 합성 적용을 고객 실행으로 표시하지 않음 |
| TSC-A059 | 부분 확인 | R8/R11, correction 원값/expected 불변·다른 cohort/config/분모 거부·causalEffect=false → C10 | 수요·난이도·가격·동시 변경별 raw/adjusted 비교 전체와 실제 제한 표시 |
| TSC-A060 | 부분 확인 | R8/R9/R11, period cost≠cash saving·financeConfirmed/realizedSavings=false·공수 원값 보존 → C10/C6 | E12 시간가치·여유·재배치·매출/ROI의 모든 oracle와 이중 편익 반례 |
| TSC-A065 | 부분 확인 | R6/R7/R8/R15, org/mode/source/current access·strict refs·고정 원문 변조 거부 → C1/C3/C7/C11 | 모든 상세/cache/export 경로의 실제 격리·공개 허용 범위·브라우저. customer 합성 fixture는 연결 완료 아님 |
| TSC-A066 | 부분 확인 | R6/R8/R10/R15, N02 전체 receipt 사적 근거·freeze/replay·read/report 현재권리 재확인 → C3/C7/C11 | currentroles/membership 전체·실제 CSV/print·캐시·bulk·복원 이후. 과거 actor/hash는 현재 허가를 대체하지 않음 |
| TSC-A067 | 부분 확인 | R6/R15, samebody/key receipt·differentbody409·순차 CAS·실패 후 counts 불변 → C3/C7 | 실제 PostgreSQL 동시 save/freeze 경쟁·감사/idem 원자성은 미실행 |
| TSC-A068 | 부분 확인 | R6, N01 readSnapshot 무쓰기·키 없는 인증POST·strict 숫자/점수 거부, R15 조회/재시도 count 불변 → C3/C7 | 전 GET/evidence/preview의 job·signal·approval 불변 및 실제 로그 비밀/무조건 원값 출력 감사 |
| TSC-A069 | 부분 확인 | R11 실제 합성3업무 저장 흐름·mode=demo·synthetic·PUBLIC price unknown → C12/C7/C10 | 제품 Next/browser 같은 저장 경로. 고객 API/지급/실효과 보류를 그대로 유지 |
| TSC-A070 | 부분 확인 | R6/R8/R9/R15, known0·quality/result unknown 구분·unknown freeze·pending 선택409 → C4/C7/C8 | 그래프·표·상세·고정·선택의 실제 일관된 표시 및 모든 affected output |
| TSC-A071 | 부분 확인 | R10, CSV 원값/null/basis 보존·제한 raw 차단·두 번째 report 권리 철회·다른 fingerprint 차단 → C11 | 차액/순위/좌표/interval/tooltip/count 역산, bulk와 실제 print/CSV/currentroles의 전 경로. 글자 마스킹만으로 허용하지 않음 |
| TSC-A072 | 부분 확인 | R1/R6/R8/R10/R15, old schema no defaults·new explicit codec·unsupported 거부·구형 결과1 재조회·legacy replay → C1/C7/C11 | legacy 전체 DTO/등록 executor/decoder/비용 그래프·감도와 old artifacts 복원 후 동일 bytes 최종 감사 |
| TSC-A073 | 부분 확인 | R6/R8/R9/R15, 취소/lease·stale hash/CAS·omitted vs explicit pin·늦은 preview 무시 → C3/C7 | 실제 경쟁·late result/freeze 브라우저; editing 보존과 현재 process 회수 재검사 |
| TSC-A074 | 부분 확인 | R4/R5/R8/R14, 경제 사건 중복·credit 포함·동일cohort분모·currency/basis 분리·공유cash 부분집합 → C4/C6/C10 | opening+delta+residual=closing와 배부/미배부 조직 합계의 전체 oracle, 표시 반올림 전 대사 |
| TSC-A075 | 부분 확인 | R1/R12, AA 페이지 원문/종료 metadata 상충 거부·누락null·안정 ID → C1 | 필터/페이지/총계/순위/cursor/asOf/dataThrough의 실제 모든 read DTO와 오류·빈 시장 구분 |
| TSC-A076 | 부분 확인 | R8/R15, 같은 head 저장 IDs 재사용·다른 head 미주입·현재 rights·fixed result process/read 분리 → C1/C7/C9 | 등록 cache TTL 만료·정정 chain·sourceversion·currentrevision 전체 저장/브라우저 회귀. 신규 TTL 튜닝은 제외 |
| TSC-A077 | 대기 | R9 DOM 표/명시행동, C8/C10/C11 및 준비된 I22 spec은 존재합니다. 실제 브라우저 증거가 없습니다. | keyboard/filter/drawer/dialog/focus recovery·Light/Dark·Print·hover 없는 의미 대사 |
| TSC-A078 | 대기 | C3/C8/C10/C12 및 I22 320/390px/desktop·200% 시험 소스 준비만 확인 | 실제 모바일에서 전체 의미/확인/취소/복구/가로스크롤·클리핑·키보드 drawer 실행 |
| TSC-A079 | 대기 | 성능 RED 아래 참조. bounds/timeout 소스·시험 준비는 존재 → C7/C12 | 50workload/20HTTP와 정해진 분모의 p95 실측·정확성·긴 계산/재시도. proposed budget을 달성치로 기록하지 않음 |
| TSC-A080 | 부분 확인 | R10 legacy replay·immutable4 검증·신규 kernel pin·백업 RED의 복원/bytes/replay 구간 → C11 | 복원 시험 마지막 권리 거부 oracle 수정 후 미재실행·old/new bytes 전체/currentrights/retention metadata/disposition 최종 감사 |

## 5. 실패·보존·완료 주장 경계

**D03 현재 소비자:** `tsc-i14-review-consumers-green-red-02`는 23:23:46→23:24:07 UTC, exit 1·guardStopped=false, 2실패/9통과입니다([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i14-review-consumers-green-red-02-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i14-review-consumers-green-red-02-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i14-review-consumers-green-red-02.log)). 실제 인증 client를 사용하는 consumer의 검토 요청 기능이 연결되는지 실패했습니다. R9의 기존 DOM PASS를 이 보완의 완료 증거로 쓰지 않습니다. 검토용 고정, 실행 적격, 투자 선택, 승인, 예산, 지급, 적용은 별도 상태입니다.

**성능:** `tsc-i23-performance-red-01`은 23:15:48→23:16:07 UTC에 exit 1·false이며 `COMPARISON_SCOPE_MISMATCH`로 끝났습니다([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-red-01-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-red-01-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-red-01.log)). preview·enqueue 등 표본0의 항목은 `unexecuted`, p95와 targetPassed는 null입니다. 요청20개와 fixture8개를 같은 동시성 제한으로 보지 않습니다. Node `maxFixtures=8`은 실행당 새 디스크 DB 최대8개이며 종료 후 슬롯도 회수하지 않습니다. fixture512MiB·최소free16GiB·현재 승인 상한은 실제 runner 설정/현재 usage로 대사합니다. R10의 상한은 32GiB입니다. 과거24GiB 기록을 임의 변경하지 않습니다. Python `reservationArithmeticalOnly=true`는 산술 검사이며 동시 예약 등록/8run 차단을 증명하지 않습니다. 무거운 실행은 통합 담당이 직렬 관리합니다. 증거 삭제나 추가 상한 승인을 이 문서로 대신하지 않습니다.

**PostgreSQL:** 준비 실행 `tsc-i21-postgres-prepare-01`의 exit 0은 localhost55447 고유 컨테이너 준비입니다. 실제 PostgreSQL 경쟁 시험 PASS가 아닙니다. R11/R15는 메모리 SQL의 순차 흐름입니다.

**고정 코드·원문 보존:** `tsc-engine-pins-refresh-01` 23:09:04→23:09:07 UTC의 exit 0·false 로그는 아래 old source/bundle 검증과 신규 pin을 기록합니다([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-engine-pins-refresh-01-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-engine-pins-refresh-01-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-engine-pins-refresh-01.log)).

- 신규 kernel: `f0536f4a272cf243ba52ebce1baa86a49891a149a58f25f50cb98743238b0d88`, 72 pinned files
- legacy immutable source4: `e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83`, `f22c72c21c7a7b1e5ef1d14667b62f1af87a1b820cd348722a869b8a4f24d2d6`, `e5787ac1f7995ee00a66dc0f06d98aaa21d11931fbb7b88bbea3636179dc4293`, `26e483ad545bde266fd1681d8d289602f74b895d2cb2d90e49b815a75ec302d5`

원 source/bundle 보존 확인과 복원 전체 통과는 다릅니다. `tsc-supply-chain-backup-red-01`은 23:12:07→23:13:33 UTC에 exit 1·false입니다([start](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-supply-chain-backup-red-01-start.json), [result](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-supply-chain-backup-red-01-result.json), [log](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-supply-chain-backup-red-01.log)). 복원·old/new bytes·같은 key replay 구간 뒤 마지막 권리 거부에서 예상 `EVIDENCE_ACCESS_REVOKED`와 실제 `VALIDATION_BLOCKED`가 달랐습니다. 반환 원값이 없다는 사실을 기록할 수 있으나 전체 PASS는 아닙니다. oracle를 실제 422 계약에 맞춘 뒤 재실행이 필요합니다. 허용된 read/report와 신규 process 권리를 분리합니다. hash가 있다는 이유로 원 bytes·계속되는 권리·완전 재현을 주장하지 않습니다.

전체 `lint`, `format:check`, `lint:arch`, `db:check`, coverage, static, build, audit, E2E/플랫폼 E2E의 현재 소스 전체 완료는 이 초안에서 확인하지 않았습니다. 부분 format/lint 또는 과거 Quality PASS를 신규 구현의 완료 증거로 쓰지 않습니다. 실제 Clerk 인증 PASS, 고객 청구·효과, 운영 배포 PASS도 주장하지 않습니다.

## 6. 계속 제외하는 16개 기준

아래 16개는 원목록의 `retired_from_current_design`입니다. 대기 구현으로 되살리지 않으며 현재64의 분모에 넣지 않습니다. 기존 보존 기능·보호 규칙은 연결한 현재 기준에서 계속 확인합니다.

| ID | 이번 설계에서 제외한 책임 | 보존하는 연결 |
|---|---|---|
| TSC-A013 | TSO-F04 신규 범용 DAG 책임 | 등록 구성 비용·종단 SLO |
| TSC-A014 | TSO-F04 신규 범용 DAG 책임 | 고정 입력·현재 권리 |
| TSC-A015 | TSO-F04 신규 범용 DAG 책임 | 기존 등록 결과 동등성 |
| TSC-A016 | TSO-F04 신규 범용 DAG 책임 | 원가 중복/공동 분모 보호 |
| TSC-A017 | 독립 검증 계획 운영 | TSC-A018 등록 결과 동등성 |
| TSC-A019 | 신규 holdout 운영 | TSC-A018 split/표본/누락 보호 |
| TSC-A021 | TSO-F06 신규 예산·효용 곡선/solver 책임 | 기존 한도·승인 보호 |
| TSC-A022 | TSO-F06 신규 예산·효용 곡선/solver 책임 | 등록 QA/SLO 조건 |
| TSC-A023 | TSO-F06 신규 예산·효용 곡선/solver 책임 | 유한 선언안/범위별 감도 |
| TSC-A024 | TSO-F06 신규 예산·효용 곡선/solver 책임 | 기존 원가/현금 구분 |
| TSC-A032 | cache TTL 튜닝 | TSC-A076 현재 권리/cache 보호 |
| TSC-A040 | 신규 scheduler/routing 흐름 | TSC-A012/A068/A069/A073 고정·무자동실행 |
| TSC-A061 | TSO-F16 신규 portfolio/minimax/정보가치/직종 최적화 책임 | 기존 X01 유한 조합·필수 자원 |
| TSC-A062 | TSO-F16 신규 portfolio/minimax/정보가치/직종 최적화 책임 | 기존 한도·공유 root·승인 |
| TSC-A063 | TSO-F16 신규 portfolio/minimax/정보가치/직종 최적화 책임 | 필요한 미확인·다음 확인 표시 |
| TSC-A064 | TSO-F16 신규 portfolio/minimax/정보가치/직종 최적화 책임 | 기존 인력 제약·공수/현금 구분 |

이번 대사는 원목록64+16, 실행 triplet, 선택한 assert, 실제 소비자 경로를 연결한 문서 검토입니다. 자료를 다시 수집하거나 고객·운영 원천을 활성화하지 않았습니다. 기존 미커밋 변경, 원문, archive, 실패 실행 기록을 보존합니다. 최종 원장에는 브라우저·경쟁·전체 QA·성능·복원 재실행의 실제 결과를 추가한 뒤 상태를 반영해야 합니다.
