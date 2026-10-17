# Token Supply Chain Optimizer 최적화 설계 구현 계획

작성일은 **2026-10-13**입니다. [현재 설계 개정 2](../design/token-supply-chain-optimization/README.md)를 실제 소스·시험·저장 제약과 대조한 구현 계획입니다. 계획 작성 당시 **4단계·24개 작업은 모두 planned**였습니다. 이후 사용자가 구현을 승인하여 2026-10-13부터 로컬 구현과 검증을 시작합니다. 현재 상태는 실행 원장을 따르며 실제 고객 연결·운영 변경·push·배포는 별도 승인 경계를 유지합니다.

제품 목표는 품질·시간·보안·용량·예산에 맞는 업무 결과를 제공할 모델·공급·처리 구성을 고르는 것입니다. 후보 탐색→회사 비교→같은 근거의 고정 검토→적용 후 관측을 연결합니다. [범위 축소](../design/token-supply-chain-optimization/09-enterprise-scope-reduction.md)의 핵심 9개·통합 4개·신규 비범위 2개·기존 재사용 1개를 유지합니다. 어려운 핵심 계산은 구현하고 minor한 제품 책임을 다시 추가하지 않습니다.

## 1. 작업 원본과 현재 위치

실제 작업 위치는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`, 확인한 현재 브랜치는 `codex/windows-enterprise-integration`입니다. Desktop 원본 checkout으로 구현을 옮기거나 기존 미커밋 변경을 초기화하지 않습니다. 기존 55개 작업·180개 기준·48 DWI와 ACP 구현/Design Autopilot의 완료·BLOCKED 기록은 보존합니다. 이번 24개 작업을 그 진행률에 합산하지 않습니다.

| 문서 | 책임 |
| --- | --- |
| [실행 원장](token-supply-chain-optimization/implementation-ledger.json) | TSC-I01~I24의 단계·선행·파일 소유·산출물·상태·수용 기준 주 책임 |
| [구현 결정·현재 진행](token-supply-chain-optimization/07-implementation-progress.md) | 후속 로컬 구현·시험·남은 기준과 Notes & Learnings |
| [24개 작업 카드](token-supply-chain-optimization/04-task-cards.md) | 각 작업의 입력·호출자·파일·반례·최소 구현·리팩터링·종료 증거 |
| [백엔드 변경 지도](token-supply-chain-optimization/01-backend-change-map.md) | 실제 domain/use-case/port/HTTP/Next 진입·구성·UOW·codec/repo/SQL·버전과 신규 제안 구분 |
| [UI 변경 지도](token-supply-chain-optimization/02-ui-change-map.md) | 기존 route/PageClient/client/screen·Main 콜백·reader/DTO·표현·권한·상태·브라우저 회귀 |
| [데이터·계산·검증 지도](token-supply-chain-optimization/03-data-calculation-validation-map.md) | 파싱된 값의 typed 소비·집계·원가·공급·국내 비용·현금·관측·16개 수치 사례와 실행 guard |
| [64개 기준 주 책임](token-supply-chain-optimization/acceptance-task-map.csv) | 현재 각 TSC-A의 유일한 주 책임 작업·단계·증거 종류. 관련 소비자 시험은 공동 수행 |
| [계획 검토](token-supply-chain-optimization/05-plan-review.md) | 범위·실제 파일·저장·호환·의존·계획 준비도 대사 |
| [계획 문서 검증](token-supply-chain-optimization/plan-validation-20261013.json) | 작업/기준/링크·의존·명세/제안 구분의 문서 점검. runtime 결과가 아님 |

설계의 [scope-decisions](../design/token-supply-chain-optimization/scope-decisions.json), [64개 현재 기준](../design/token-supply-chain-optimization/acceptance.json), [현재 그래프·화면](../design/token-supply-chain-optimization/ux-spec.json), [계산 규칙](../design/token-supply-chain-optimization/04-decision-calculation-spec.md)이 의미의 원본입니다. 계획의 BC/UI/DCV는 파일 지도에 쓰는 근거 묶음이며 별도 작업을 더하지 않습니다. 원장의 24개만 구현 작업 단위입니다.

## 2. 구현할 범위와 기존 기능 보호

| 현재 책임 | 구현 결과 |
| --- | --- |
| F01 공개 근거 | 선택한 AA/ECI·GPU·가격·조건·권리·원값을 typed 소비하고 과거 snapshot을 재해석하지 않습니다. |
| F02 업무·정책 적격성 | 실제 기존 WorkloadRequirementRevision/OutcomeDefinition과 등록 결과를 사용합니다. 능력·품질/SLO·처리/보관·권리는 별도로 판정하고 표본·누락·동등성을 설명합니다. |
| F03 공개 선택 전달 | model_endpoint/gpu_recipe의 서버 preview→명시적 초안→분석/고정→D03을 연결합니다. Main의 기존 적용 의미는 유지합니다. |
| F07 전체 시도 총원가 | 집계-only·선택 상세를 모두 지원하고 모든 고유 유료 시도·부가 구성·검수·credit·직접 joint를 기존 대사/TCA에 연결합니다. |
| F09 조건부 용량 | 해당 용량/마감 안건에서 확인된 부하·정수 자원·확보/필요/부족과 선언 실시간/batch/예비안을 비교합니다. |
| F11 공급 방식 | 같은 조건의 API/임대/보유/신규 장비와 국내 전력/임금·FX·유한 원가 감도를 비교합니다. |
| F12 약정·현금 | 잔여 의무·미사용·초기 지급·중복 운영·전환·추가 현금을 기존 계약/한도/지급 책임으로 연결합니다. |
| F14 결정 변경 영향 | 고정 참조에 실제 영향을 주는 변경만 기존 안건·신호·D01에 연결합니다. |
| F15 적용 후 비교 | 고정 구성·적용 증거와 같은 집단의 결과·누락·원가·검수·현금을 D04에 연결합니다. |

F05는 F02 근거, F08은 F07 구성 비용, F10은 F09 선언 공급안, F13은 F02 정책 열로 통합합니다. 기존 X01의 유한 조합·공유 root 한 번·예산/필수 자원·인력 제약·선택/승인도 유지합니다. 신규 DAG·개선곡선/효용 solver·RAG/KV/TTL 튜닝·root scheduler·minimax/직종/정보가치 최적화·독립 ValidationPlan은 만들지 않습니다. 연구 12군·24Q·원안16F를 전체 수집/완료 조건으로 되돌리지 않습니다.

기존 Main 공통 셸·AA/ECI·GPU·가격·TCA·ECharts/SVG·정확한 표·테마/상단 도구와 Enterprise 조직·권한·UOW·평가·명령·계약·관측을 먼저 재사용합니다. 그래프 목적 7개는 7개 신규 차트나 독립 executor가 아닙니다. 비교에 필요한 표/기존 그래프를 사용하고 UI에서 비용·joint·적격성·순위를 다시 계산하지 않습니다.

## 3. 먼저 닫을 일곱 구현 결정

아래 결정은 TSC-I01과 관련 카드의 선행 산출물입니다. 고객 연결이나 모든 공개 원천 확보를 기다리는 gate가 아닙니다. 코드를 쓰기 전에 선택·근거·호환·시험 영향을 짧게 기록합니다.

| 결정·주 책임 | 선택해야 할 것 | 금지되는 지름길 |
| --- | --- | --- |
| D1 입력/출력·버전: 통합/서버 | 현재 HTTP body·entity schema·fixed-input·result format·view fragment의 각 축. 새 계약을 old와 명시 분기 | job entity schemaVersion=2를 새 result/input format의 버전과 같은 뜻으로 사용 |
| D2 요구·결과: 서버/도메인 | 기존 outcomes kind=requirement의 bounded 필드·저장과 대안의 등록 결과 참조/동등성 binding | 정의 key 매핑을 pack/cohort/config 결과 검증으로 간주, 별도 profile/ValidationPlan 복제 |
| D3 공개 선택: 데이터/서버 | model/endpoint/price와 GPU recipe/offer의 실제 registry·고정 참조·권리 resolver | 특정 고정 InferenceX reader를 범용 resolver로 간주, 클라이언트 가격·임의 URL 수용 |
| D4 초안 분석: 서버/계산 | immutable draft fixed-input·normalize/sameRequest·anchor/latest/SQL round-trip·codec/consumer/reader | evaluationRunId가 필요한 현재 입력에 fake 평가를 만들어 넣거나 live head를 job 중간에 재조회 |
| D5 고정/물리 저장: 서버/DB | 기존 evaluation format이 단위·근거·joint·receipt·제한을 모두 보존하는지; 불가능하면 최소 CHECK/codec/repo/reader migration | JSONB이므로 migration이 없다고 단정, old format/engine 이름으로 새 의미 저장 |
| D6 소비 UI: 통합/UI | 같은 버전 fragment·actions와 별도 읽기 selection callback·인증 회사 caller | 공개 whitelist에 회사 API 추가, Main 기존 onScenarioChange/onComparisonChange를 저장으로 교체 |
| D7 실행·증거: 통합/검증 | 현재 baseline diff·필수 회귀·storage reservation·격리 환경·trial/성능 범위 | 과거 PASS로 신규 완료 판정, 저장 guard/고객 보류 우회 |

**SQL 제약을 먼저 확인합니다.** 현재 requirement/case/alternative revision은 schema=1 제약이 있고, 고정 evaluation은 두 기존 format/engine의 version1만 허용합니다. workflow의 evaluation 참조는 nullable이어서 draft anchor를 재사용할 가능성은 있지만 domain/codec/normalize/latest/SQL reader 확장은 별도입니다. 필요한 제약 확장은 기존 행·원 bytes/hash·mixed reader·FK·rollback을 포함해 테스트합니다. 새 table을 기본 해법으로 정하지 않고 migration 번호·운영 적용일을 미리 배정하지 않습니다.

기존 model-costs GET의 dataMode/evaluationRunId query, freeze의 현재 필드·period_cost·4,000bytes는 유지합니다. 새 selection/cash/pipeline/contractVersion을 old body에 넣지 않습니다. 새 analysis kind의 입력/결과 codec·executor·reader·artifact·archive를 함께 등록하고 이전 engine/고정 결과를 덮어쓰지 않습니다.

## 4. 네 단계와 검토 가능한 결과

| 단계 | 결과 | 종료점 |
| --- | --- | --- |
| DP1 I01~I07 | 실제 저장/호환 선택, 선택 공개 값·업무/정책·등록 결과·집계 비용과 공통 비교 fragment | parser→typed→원가/joint/적격성→reader의 같은 원값/근거·반례. 새 실험/전수 trace 없이도 유효 집계 경로가 동작 |
| DP2 I08~I14 | 공개 선택→N01→N02→N06→N07→D03와 D02 비교표·D01 영향 목록 | 탐색/preview 무쓰기, 명시 저장·동일 멱등·CAS/rollback, 같은 receipt의 재조회·고정과 제한된 행동 |
| DP3 I15~I20 | 관련 용량·공급 TCA·국내 비용·계약 현금·기존 X01·세 업무 적용/관측 | 조건부 자료가 없으면 affected 판단만 제한. 공유 root/한도·직접 joint·미확인 요금/배정과 D04 재조회 |
| DP4 I21~I24 | 현재 64개 기준 증거·기존 회귀·상한/성능·전체 품질·복원/인수 | 실제 명령/exit status·fixture/manifest·SQL/API/브라우저 증거. 실패·skip·환경 보류를 PASS와 구분 |

단계는 전체 barrier가 아닙니다. I15/I16/I17/I19는 각각의 DP1 선행이 준비되면 DP2 UI와 병렬로 시작할 수 있습니다. 공개 전달은 N06/N07 전체 완성을 기다리지 않고 무쓰기 preview와 초안까지 먼저 검토할 수 있습니다. I16은 I03/I04의 요구/결과 계약과 등록된 기존 goodput 근거를 받아 비교 계산을 준비하며, 새 I15 필요자원/선언 공급안까지의 전체 F11 연결은 I18에서 검증합니다. 각 작업의 최종 통합은 원장 dependsOn을 따릅니다.

## 5. 24개 작업 요약

```mermaid
flowchart LR
  A["I01<br/>버전·저장·기준선"] --> B["I02~I06<br/>근거·요구·결과·집계·원가"]
  B --> C["I07<br/>공통 비교 계약"]
  C --> D["I08→I09→I10→I11<br/>preview→초안→분석→고정"]
  D --> E["I12~I14<br/>공개 전달·D02·D03·영향"]
  B --> F["I15~I17<br/>용량·TCA·현금"]
  D --> O["I19<br/>동등 관측"]
  E --> G["I18/I20<br/>조건별 화면·세 업무 여정"]
  F --> G
  O --> G
  G --> H["I21~I24<br/>보호·브라우저·품질·인계"]
```

그림은 책임 묶음의 연결입니다. I12는 I08/I09 뒤 먼저 연결할 수 있고, I15~I19의 정확한 선행은 아래 원장을 따릅니다.

체크박스는 실제 완료 후에만 바꿉니다. 수정 파일·RED/GREEN/REFACTOR·출구 증거는 [작업 카드](token-supply-chain-optimization/04-task-cards.md)에 있습니다.

| 작업 | 단계 | 산출물 책임 | 소유 lane | 선행 |
| --- | --- | --- | --- | --- |
| [ ] TSC-I01 | DP1 | 실제 기준선·호환·저장 결정 | integration | 없음 |
| [ ] TSC-I02 | DP1 | 선택 공개 근거의 typed 소비 | data | I01 |
| [ ] TSC-I03 | DP1 | 기존 요구 명령의 능력·정책 확장 | backend | I01 |
| [ ] TSC-I04 | DP1 | 등록 결과 참조의 동등성 binding | backend | I01, I03 |
| [ ] TSC-I05 | DP1 | 집계·선택 상세 fact의 최소 계약 | data | I01 |
| [ ] TSC-I06 | DP1 | 전체 시도·구성 비용·대사 연결 | calculation | I02, I05 |
| [ ] TSC-I07 | DP1 | 공통 비교 fragment·근거 계약 | integration | I02, I03, I04, I06 |
| [ ] TSC-I08 | DP2 | N01 무쓰기 선택 preview | backend | I07 |
| [ ] TSC-I09 | DP2 | N02 대안 초안·멱등·CAS | backend | I08 |
| [ ] TSC-I10 | DP2 | N06 초안 fixed-input·job·receipt | backend | I07, I09 |
| [ ] TSC-I11 | DP2 | N07 동일 receipt 평가 고정 | backend | I10 |
| [ ] TSC-I12 | DP2 | PUBLIC 선택·회사 전달 UI | ui | I08, I09 |
| [ ] TSC-I13 | DP2 | D02 비교표·근거·다음 행동 | ui | I07, I10, I11 |
| [ ] TSC-I14 | DP2 | 고정 D03·D01 영향 안건 | backend_ui | I02, I11, I13 |
| [ ] TSC-I15 | DP3 | SLO·정수 용량·선언 공급안 | calculation | I03, I04, I06 |
| [ ] TSC-I16 | DP3 | 공급 TCA·국내 전력·임금·FX | calculation | I02, I03, I04, I06 |
| [ ] TSC-I17 | DP3 | 약정·잔여 의무·추가 현금 | calculation | I03, I06 |
| [ ] TSC-I18 | DP3 | 조건별 공급·현금 UI와 기존 X01 | ui | I13, I15, I16, I17 |
| [ ] TSC-I19 | DP3 | 적용·동등 관측 projection | backend | I04, I05, I06, I11 |
| [ ] TSC-I20 | DP3 | 세 업무 합성 저장·D04 여정 | ui_data | I12, I13, I18, I19 |
| [ ] TSC-I21 | DP4 | 조직·현재 권리·파생값·호환 회귀 | verification | I14, I18, I19, I20 |
| [ ] TSC-I22 | DP4 | 브라우저·접근성·Main 회귀 | verification | I14, I18, I20 |
| [ ] TSC-I23 | DP4 | 상한·성능·전체 품질 명령 | verification | I21, I22 |
| [ ] TSC-I24 | DP4 | 64개 증거·복원·인수 정리 | integration | I23 |

## 6. GPT-6.1 Sol 병렬 실행과 공유 파일

동시에 다룰 수 있는 최대 작업 수를 늘리는 것보다 파일 소유·계약 인계를 먼저 정합니다. 이번 대화 환경의 4개 slot 기준으로 통합 담당 1개와 독립 작업 최대 3개를 사용합니다. session을 새로 만들 때도 같은 설정을 확인합니다.

| 실행 묶음 | 나눌 작업 | 통합 조건 |
| --- | --- | --- |
| W0 | I01 단독 | 현재 scope·버전/저장·반례와 DTO/신규 파일 이름을 고정 |
| W1 | 데이터 I02 / 서버 I03→I04 / fact I05 | shared fixture·DTO/codec는 통합 담당이 인계. I06은 I02/I05 뒤 |
| W2 | I06·I07 통합 후 서버 I08→I09→I10→I11 / UI 계약 fixture·PUBLIC I12 / 조건 계산 I15·I16·I17 | 공유 registry/UOW/job/HTTP DTO·API client·schema는 한 담당. UI는 확정 fixture에 연결하고 실API 검증 전 완료로 표시하지 않음 |
| W3 | D02/D03·D01 I13/I14 / 공급/X01 I18 / 관측 I19→I20 | 공용 shell/theme·route composition·exports·세 업무 seed/fixture는 단일 담당 |
| W4 | 관련 회귀 후 I21→I22→I23→I24 | 전체 coverage/build/성능은 guard·공유 자원 조건에 맞춰 통합 담당이 실행. 중복 전체 시험을 병렬로 돌리지 않음 |

shared DTO·persistence codec·server-container/enterprise-composition·engine registry·DB schema/migration·공통 API clients·fixture와 스타일은 누가 바꾸는지 작업 전에 기록합니다. 각 agent는 자신이 혼자 작업하는 것이 아니며 타 변경을 되돌리지 않는다는 지침을 받습니다. 현재 worktree를 재사용하며 임의 새 checkout/branch·전체 staging을 하지 않습니다.

## 7. 신규 HTTP의 구현 순서

신규 제안은 **N01/N02/N06/N07 네 개**입니다. 실제 prefix·typed 입력/응답·제안 파일은 [백엔드 지도](token-supply-chain-optimization/01-backend-change-map.md)의 4절을 따릅니다.

1. N01은 기존 auth/origin/body-limit 경로의 exempt POST와 readSnapshot을 사용합니다. 현재 조직/업무/요구·source/price/GPU/rights를 확인하고 normalized preview/hash·미확인·actions만 반환합니다. 업무/감사/멱등/job/신호를 쓰지 않습니다.
2. N02는 같은 선택·현재 권리/preview를 재검사하고 case CAS·대안/참조·audit·멱등 완료를 한 UOW에 저장합니다. 저장과 평가/승인/실행을 합치지 않습니다.
3. N06은 새 canonical draft 입력 branch를 기존 actor/UUID command 자연키·job/lease/consumer/receipt에 연결합니다. 중첩 멱등 transaction을 만들지 않습니다. 예약/완료는 짧은 transaction, 계산은 밖이며 취소·늦은 결과·권리 회수를 검사합니다.
4. N07은 같은 성공 job/engine·scope와 case/input/source/result/projection 기대 hash를 확인해 새 evaluation/manifest를 고정합니다. unknown은 제한된 검토용이고 구조/권리 실패는 거부합니다. 고정 성공을 적격 추천·승인·지급으로 표시하지 않습니다.

공개 서비스는 credentials omit/공개 경로 whitelist·조직 자료 거부를 유지합니다. 회사 caller는 별도 인증 client이고 UI slug와 API UUID를 구분합니다. query·정렬·범례·drawer를 여는 것만으로 저장/수집/job을 실행하지 않습니다. 로그/오류에는 원문·금액·SQL·키를 노출하지 않습니다.

## 8. 테스트·완료 증거·진행 기록

각 하위 작업은 **RED 실패 확인→GREEN 최소 연결→REFACTOR 관련 회귀**를 따릅니다. 기존 시험을 먼저 확장하고 돈/권한/동시성/호환/상태 경계의 반례를 사용합니다. 구현 그대로를 반복하는 테스트나 미변경 스타일의 별도 시험을 만들지 않습니다. 11개 E 예제와 V01~V05는 독립 합성 oracle이며 표시 반올림으로 계산하지 않습니다.

현재 64개 기준의 primary owner는 [연결표](token-supply-chain-optimization/acceptance-task-map.csv)에 각 1개입니다. 주 책임은 최종 대사를 담당하고 생산자/소비자도 관련 회귀를 제출합니다. 예를 들어 I04의 결과 binding 구현만으로 A020의 고정 여정이 verified가 되지 않습니다. I11의 고정·I13/D03 재조회 등 해당 소비자 증거를 함께 받아 기준을 판정하며, 생산자는 먼저 implemented_local로 기록할 수 있습니다. 이 공동 판정을 이유로 역방향 작업 의존을 추가해 순환을 만들지 않습니다. excluded16·E05/E13은 구현 요구가 아닙니다. 공통 A065~080·집계-only 원가·cache rights/TTL/정정·old payload·다른 cohort·joint0·전체 시도/부분집합·credit·cash·칩/전력·기존 Main 콜백/URL은 계속 검증합니다.

- 구현 증거: 현재 commit/worktree·변경 파일/해시·실행 전후·artifact/fixture version·입력 manifest·원값/분모·권리/scope·사용한 명령/exit status입니다.
- integration 증거: SQL round-trip/rollback/CAS·동일 receipt 재생·현재 권한 회수·다른 조직/mode·GET/preview 전후 무쓰기입니다.
- UI 증거: 실제 API 원값과 표/graph·저장/재조회·late response/409/cancel·키보드·320/390px·양 테마/인쇄·Main 회귀입니다.
- 상태: 원장에서 planned·in_progress, 구현 후 implemented_local, 증거 확인 뒤 verified_local을 기록합니다. verified_local은 운영/고객 완료가 아닙니다. 실패·skip·외부 환경 미준비는 구체적 이유를 남깁니다.

하위 작업을 마치면 실제 변경 파일만 stage하고 프로젝트의 한국어 커밋/품질 규칙을 따릅니다. 이번 TSC 단계/ID를 커밋 설명에 포함해 추적하며 2C/2D 기존 작업에 손댄 부분은 그 계획과 함께 기록합니다. push·main 반영·태그·운영 DB/환경은 별도 명시 승인을 따릅니다. 계획 작성 당시에는 commit/push나 상태 완료를 실행하지 않았습니다. 후속 로컬 구현은 기존 변경을 보존하고 해당 작업 증거만 기록합니다.

## 9. 저장·환경·최종 품질 gate

최신 [ACTIVE.md](../operations/enterprise-decision-workflow/full-delivery-20261011/ACTIVE.md)의 **24GiB** 승인·기존 자료 삭제 금지·시연 서버/미커밋 보존을 유지합니다. 현재 보존량·동시 예약·디스크 여유는 이 계획에서 미측정입니다. 실행 전 현재 guard/runner로 보존량·최소 여유16GiB·fixture512MiB를 대사합니다. Node guard의 maxFixtures=8은 실행당 새 디스크 DB 수이며 종료 후에도 슬롯을 회수하지 않습니다. Python runner의 일반352MiB/전체 build1GiB 예약은 합계+요청 예약의 산술 검사이고 동시 예약 등록/차단이 아닙니다. 통합 담당이 무거운 시험을 직렬로 실행하고 현재 사용량·기존 실행을 확인합니다. 상한/guard를 임의 변경하지 않습니다.

50개 업무/HTTP 동시20은 하나의 성능 시험 run 내부 요청 규모입니다. 50개 업무를 한 격리 fixture DB에 만들고 20개 요청을 대조합니다. 실행당 새 디스크 DB 최대8개와 HTTP 동시성, Python 산술 예약은 별도 조건입니다. runner가 동시 실행의 예약을 자동 추적한다고 가정하지 않습니다. summary p95 2초·preview p95 3초·job 접수2초는 목표이며 측정 전 달성으로 기록하지 않습니다. guard 부족이면 해당 실행을 미실행으로 남기고 기존 자료 삭제/cap 변경/guard 우회를 하지 않습니다. 독립 구현·작은 허용 회귀는 계속할 수 있습니다.

최종 품질 명령은 현재 package.json/AGENTS의 `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`, `pnpm db:check`, `pnpm test:coverage`, `pnpm test:e2e`, `pnpm test:e2e:platform`, `pnpm check:static`, `pnpm build`, `pnpm audit --prod`입니다. 국소 회귀가 통과하고 환경/guard를 갖춘 뒤 전체 명령을 실행합니다. 기존 archive/check 생성기의 출력 위치·hash도 사전에 확인합니다. 완료한 고정 artifact는 수정/삭제하지 않고 새 artifact를 추가합니다.

실제 Next route 작업 전에 이 checkout의 node_modules/next/dist/docs를 읽습니다. test/build/Next 서버는 고유 run/output/port로 격리하고 실제 고객/운영 DB·환경값을 비웁니다. 플랫폼 로그인/실제 PostgreSQL 등 외부 환경이 없으면 해당 검증만 보류·미실행으로 기록합니다. GitHub CI·실제 고객 연결을 개발 선행 조건으로 두지 않습니다.

## 10. 복원·외부 의존·인계

현재 고객 사실은 합성 어댑터·등록 fixture로 개발합니다. API dataMode=demo/customer, adapterKind=synthetic/customer, sourceKind는 별도이며 customer-mode fixture도 고객 연결 증거가 아닙니다. 공식 요금/권리/배정/계약 미확인은 affected 값과 권고만 제한합니다. 유료 평가·계정·약관·키·고객 API/파일·운영 수집은 자동 활성화하지 않습니다.

실제 반영 전에 old/new decoder와 보존 fixture·DB restore의 같은 금액/분모/해시를 확인합니다. 실패하면 신규 연결을 중지하고 이전 허용 reader/engine 경로로 돌아갈 수 있게 합니다. 도입 중 저장한 새 사건·원본 데이터·기존 자료를 삭제하는 rollback은 계획하지 않습니다. 필요 migration은 백업·격리 복원·혼합 행 검증과 별도로 다룹니다.

I24는 새24작업/현재64기준/retired16의 결과를 기존55/180/DWI·운영/고객 보류와 분리해 인수인계합니다. 범위가 실제로 달라지면 사용자 의도·현재 설계·원장/카드를 함께 갱신하고 제외된 기능을 조용히 복구하지 않습니다. 이번 계획은 실제 고객 과업·도입 효과·사용성·p95·전체 품질의 통과를 확정하지 않습니다.
