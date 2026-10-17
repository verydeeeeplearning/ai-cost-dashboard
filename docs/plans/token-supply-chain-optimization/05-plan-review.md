# Token Supply Chain 구현 계획 최종 검토

검토일은 **2026-10-13**입니다. 최종 판정은 **PLAN_READY_WITH_GATES: 구현 계획 준비도 조건부 적합**입니다. 현재 범위의 작업·파일·의존·수용 기준은 서로 연결됩니다. 구현은 I01의 계약/저장 결정과 각 실행의 실제 guard 확인을 선행합니다. 이는 계획 작성 완료의 판정이며 코드·제품 시험·고객/운영 PASS가 아닙니다.

원본은 [통합 계획](../PLAN_token-supply-chain-optimization.md), [원장](implementation-ledger.json), [24개 카드](04-task-cards.md), [64개 기준 주 책임](acceptance-task-map.csv), [현재 설계 범위](../../design/token-supply-chain-optimization/scope-decisions.json)입니다. [백엔드](01-backend-change-map.md)·[UI](02-ui-change-map.md)·[자료/계산/검증](03-data-calculation-validation-map.md)의 실제 경로·제안·호환 근거를 대조했습니다. 한국어 독해와 조건·수치·확정 수준의 의미 보존을 구분해 검토했습니다.

## 1. 범위와 기록의 정합성

| 대상 | 확인 결과 |
| --- | --- |
| 작업 | TSC-I01~I24, 24개 고유 ID·4단계이며 모두 planned입니다. 실행 증거는 비어 있습니다. BC/UI/DCV는 같은 작업의 근거 묶음이며 별도 작업 수로 더하지 않습니다. |
| 기능 | F01/F02/F03/F07/F09/F11/F12/F14/F15의 9개와 기존 X01입니다. F09는 관련 용량/마감 안건에 적용합니다. 원장에 excluded/merged/reuse-only 기능을 새 기능으로 등록하지 않았습니다. |
| HTTP | N01/N02/N06/N07의 4개입니다. N03은 기존 outcomes kind=requirement, N04/N05의 신규 plan/result workflow는 없습니다. |
| 표현 | 7개 분석 목적을 기존 graph 또는 동등한 표로 표현합니다. 새 차트 7개·독립 executor 7개를 요구하지 않습니다. |
| 수용 기준 | 현재 64개 기준마다 유일한 primary 작업이 있고 원장/CSV/카드가 일치합니다. 16개 retired ID는 primary에 없습니다. 기존 80개 ID와 55/180·DWI 기록은 별도로 보존합니다. |
| 의존 | 24개 작업의 선행 ID가 존재하고 위상 정렬이 가능하며 순환이 없습니다. 카드의 단계·선행·primary가 현재 원장과 일치합니다. |
| 실제 파일 | 원장 knownExistingFiles의 경로가 존재합니다. 지도/카드는 현존 파일과 새 제안을 구분합니다. 파일·시험 정의를 읽은 사실을 실행 통과로 쓰지 않습니다. |
| 작업 위치 | 실제 enterprise-integration worktree와 codex/windows-enterprise-integration을 사용합니다. Desktop checkout 이전·새 branch·기존 미커밋 초기화를 요구하지 않습니다. |

새 DAG·H/A/M 개선곡선·효용 solver·RAG/KV/TTL 튜닝·root scheduler·minimax/정보가치/직종 최적화·독립 ValidationPlan은 구현 책임에 남지 않습니다. 12개 원천군은 연구 inventory이며 전체 계정·원천 활성화가 완료 조건이 아닙니다. 실제 고객 연결·유료 평가·키·운영 설정은 보류합니다.

## 2. 생산자와 소비자의 구현 순서

DP1은 선택 공개 근거 I02, 기존 요구 I03와 결과 binding I04, 최소 집계 I05, 전체 원가 I06을 먼저 조립합니다. I07은 이 생산자의 같은 원값·근거·적격성·허용 행동을 명시 fragment로 제공합니다. DTO에 필드가 있다는 사실만으로 parser→typed→계산→reader→표 연결 완료라고 판정하지 않습니다.

DP2는 I08/N01→I09/N02→I10/N06→I11/N07을 연결합니다. **각 API의 factory·composition·Next wrapper·인증 client는 해당 API 작업에서 함께 연결**합니다. DP4까지 진입 연결을 미루지 않습니다. PUBLIC I12는 N01/N02를, D02 I13은 같은 fragment와 N06/N07을 소비합니다. D01/D03 I14는 고정 평가와 현재 명령을 사용합니다.

관련 계산은 준비된 선행을 따라 병렬로 만들 수 있습니다. I16은 I02/I03/I04/I06 뒤 기존 goodput/품질 근거를 입력으로 공급 원가를 계산합니다. 새 I15의 필요 자원/선언 공급안과 I17의 현금을 포함한 전체 F11 표현은 I18에서 닫습니다. I19는 등록 결과·집계 비용·고정 평가를 받은 뒤 적용/동등 actual을 투영하고, I20은 세 업무의 실제 저장/재조회 여정을 연결합니다.

primary는 기준의 최종 대사 담당입니다. I04가 결과 binding을 구현했다고 N07 고정을 포함하는 A020까지 단독 verified로 바꾸지 않습니다. 생산자의 implemented_local과 소비자 통합 증거를 구분하며 관련 소비자가 준비된 뒤 해당 기준을 검증합니다. 이를 이유로 역방향 의존을 넣어 순환을 만들지 않습니다.

공유 DTO·codec·UOW·composition·engine registry·DB schema·client·fixture는 통합 담당이 소유/인계를 조정합니다. 동시에 나눈 agent가 같은 파일을 덮어쓰거나 전체 staging을 하지 않도록 계획에 명시돼 있습니다.

## 3. API·저장·버전의 실제 경계

| 책임 | 검토한 구현 조건 |
| --- | --- |
| N01 preview | 기존 exempt POST의 인증/origin/body 상한과 readSnapshot을 재사용합니다. read-only 포트로 case/requirement·model/GPU·가격·현재 권리·고정 조건을 검사하고 preview/hash/누락/actions만 반환합니다. 업무·audit·멱등 완료·job·신호·원천 재수집은 없습니다. |
| N02 draft | 같은 조건/preview·현재 권리를 재검사하고 case CAS·새 대안/참조·audit·멱등 receipt를 같은 UOW에 저장합니다. 같은 key/body는 같은 결과, 다른 body·경합·child 실패는 충돌/rollback이며 분석·승인·지급을 자동 생성하지 않습니다. |
| N06 analysis | 기존 actor/UUID command natural key의 job 멱등·lease·consumer·receipt를 사용하고 중첩 멱등 transaction을 만들지 않습니다. 초안은 새 canonical fixed-input branch입니다. hydrate/계산은 저장 transaction 밖, 예약/완료는 짧은 UOW와 현재 처리 권리/CAS입니다. |
| N07 freeze | 성공 job/engine·현재 권리와 case/input/source/result/projection 기대 hash를 검사해 evaluation/manifest·audit·멱등을 저장합니다. unknown 유효 packet의 검토 고정과 확정 적격 선택·승인·actual은 별개입니다. |
| 요구/결과 | WorkloadRequirementRevision과 기존 outcomes 저장/감사는 재사용합니다. definitionKey 품질 매핑은 실제 pack/cohort/config 결과 binding이 아니며 새로운 참조 동등성 검사가 필요합니다. 신규 profile/ValidationPlan으로 복제하지 않습니다. |
| 버전 | 현재 job entity schemaVersion=2, result format.version=1, HTTP/body·view fragment·artifact의 각 축을 구분합니다. old model-costs query·period_cost·freeze 4,000bytes·cost_graphs/sensitivity·기존 고정 engine을 재해석하지 않습니다. |

공개 선택은 model_endpoint/gpu_recipe의 고정 참조를 서버가 해석합니다. 특정 InferenceX 고정 표본 reader와 unconfirmed 권리를 범용 선택 resolver로 승격하지 않습니다. 회사 쓰기는 공개 credentials omit/whitelist 경로에 넣지 않습니다. Main의 기존 적용 콜백과 별도 읽기 선택 콜백, 조직 slug와 API UUID를 구분합니다.

SQL에는 requirement/case/alternative schema=1과 고정 평가의 허용 format/version/engine CHECK가 있습니다. workflow의 nullable 평가 참조는 draft 저장 가능성의 근거일 뿐 domain/codec/normalize/latest/SQL 복원까지 지원한다는 증거가 아닙니다. 새 N07 format/engine이 필요하면 CHECK·codec·repo/재현·reader의 최소 migration이 필요합니다. JSONB 존재나 기존 format 이름으로 이 조건을 우회하지 않습니다.

## 4. 돈·권한·마감의 보호 범위

| 보호 조건 | 계획의 확인 경계 |
| --- | --- |
| 최소 집계 | I05/I06은 집계-only와 선택 상세를 모두 다룹니다. 전체 비용/직접 joint가 확인되면 해당 범위의 원가를 계산하고 원인별 분해 부족만 partial입니다. 전체 raw trace를 도입 선행으로 강제하지 않습니다. |
| 원가/분모 | 모든 유료 시도·tool/검색·검수·credit·공유 root를 대사합니다. cache/input·reasoning/output 포함 관계와 같은 기간/통화/basis·직접 joint·분모0를 보호합니다. 주변 비율 곱·누락0·가짜 균일 품질은 금지합니다. |
| 업무 적격성 | 능력·품질/SLO·처리/보관·권리를 별도로 판정하고 등록 결과의 cohort/config·표본/누락·제공된 split/holdout 메타를 검사합니다. 공개 지수가 고객 합격을 대신하지 않습니다. |
| 용량/마감 | I15는 실제 부하·정수 칩·확보/필요/부족·같은 기반을 구분합니다. 싼 batch/Flex/예비/fallback도 마감 위반은 fail, 미확인은 unknown이며 확정 선택을 막습니다. 대체 호출 지연만으로 종단 마감을 통과시키지 않습니다. |
| 전력/현금 | GPU/IT/시설·PUE·임대 포함 전기·국내 전체 요금/FX를 구분합니다. 기간 원가·초기 자본·잔여 의무·이중 운영·시간 가치·현금 지급을 합치지 않습니다. 기존 X01의 공유 root·한도·필수 자원/인력·승인은 유지합니다. |
| 권리/cache/출력 | 현재 조직/mode·membership/action·process/read/export를 replay/cache에도 검사합니다. TTL/효력/source 정정의 재사용 제한과 파생 역산 보호를 유지합니다. 권리 없는 브라우저 메모리/표시만 비우고 서버 고정 자료·원문·증거를 삭제하지 않습니다. |
| 후속 성과 | 적용 증거와 같은 구성/cohort·전체 비용/joint를 expected와 연결합니다. 고정 expected는 불변이며 전후 차이를 인과 절감·급여 감소·매출·실현 ROI로 자동 바꾸지 않습니다. |

E 11개와 V 5개는 합성 독립 oracle입니다. 원통화·단위·집단·기간·분수/Decimal과 상태를 대사하며 표시 반올림·source parser 값·fixture 값을 섞지 않습니다. 기존 사례의 숫자를 현재 공식 요금이나 고객 실측으로 표시하지 않습니다.

## 5. 검토에서 보완한 정합성

| 발견 | 현재 반영 |
| --- | --- |
| BC10이 네 API의 진입 연결을 DP4로 읽히게 했습니다. | 각 I08~I11에서 wrapper/client를 연결하고 DP4는 이미 연결된 진입점의 전체 회귀로 정리했습니다. |
| I16의 선행과 DCV-06 전체 F11 연결 범위가 달랐습니다. | 요구·결과 binding 선행을 추가하고 기존 근거의 원가 계산과 I18의 새 용량/현금 통합을 나눴습니다. |
| Node의 8을 동시 run 제한처럼 표현했습니다. | 실행당 새 디스크 DB 최대8·종료 뒤 슬롯 미회수로 정정했습니다. Python의 산술 예약과 HTTP 요청 동시성을 분리했습니다. |
| 카드의 마감 위반·메모리 blob 정리 범위가 약했습니다. | 저가 마감 fail/unknown의 선택 제한을 명시하고 정리 대상을 브라우저 메모리/표시로 좁혔습니다. |
| 생산자 primary만으로 전체 기준 verified를 표시할 수 있었습니다. | 구현 상태와 소비자 통합 증거가 필요한 기준 검증 출구를 구분했습니다. |

현재 문서 대사에서는 작업 순환·누락 primary·retired primary·현재 범위 밖 신규 API·현존으로 표시한 원장 파일 누락을 확인하지 못했습니다. 이름이 제안인 신규 source/test/wrapper는 존재 확인 대상의 예외이며 구현 완료로 기록하지 않습니다.

## 6. 조건부 판정의 Gate와 담당

**SQL_GATE / CONTRACT_GATE — I01 통합·서버·DB 담당:** HTTP body·entity schema·입력/결과·UI fragment·engine artifact의 각 버전과 N07 기존 format 투영의 의미 손실 여부를 결정합니다. 필요한 typed 요구/결과·draft anchor·source resolver의 저장 매핑을 고정합니다. 새 format이 필요하면 최소 DDL·old bytes/혼합 reader·FK/권한·복원 반례를 준비한 뒤 관련 구현으로 넘어갑니다. 실제 운영 DB 적용은 별도 승인입니다.

**실행 전 guard — 각 실행 담당, 전체 검증은 I23 통합 담당:** 승인 상한은 24GiB(25,769,803,776bytes), 최소 여유는 16GiB, 단일 fixture는 512MiB입니다. 현재 사용량/기존 실행/요청 예약은 미측정입니다. Node maxFixtures=8은 실행당 새 디스크 DB 수이고 슬롯을 회수하지 않습니다. Python의 일반352MiB/build1GiB 예약은 보존량+요청량의 산술 검사이며 동시 예약을 등록/잠그지 않습니다. 무거운 전체 검증은 직렬로 실행하고 직전 보존량/여유를 확인합니다. 부족하면 해당 실행만 미실행으로 남기며 cap 확대·기존 증거 삭제·guard 우회·새 guard 플랫폼은 요구하지 않습니다.

50업무/동시20 HTTP는 **한 격리 DB를 쓰는 성능 run 내부 요청 규모**입니다. 20개 run 또는 20개 DB를 만드는 뜻이 아닙니다. p95 목표·전체 품질·Next/로그인·실제 PostgreSQL 환경은 실행 증거로 판정합니다. 환경 미준비는 해당 검증만 제한하며 모든 합성 구현이나 계획 수립을 중단하는 조건이 아닙니다.

이 Gate는 새 제품 기능이나 통제 시스템이 아닙니다. 현재 계획이 실제 저장/실행 제약을 넘지 않도록 필요한 선택·측정입니다. 실제 고객 연결·유료 자료/평가·키·운영 변경·push는 지금 활성화하지 않습니다.

## 7. 검토의 근거와 한계

실제 소스·SQL 정의·route/UOW·guard·시험 정의와 문서의 경로/ID/의존을 읽고 대사했습니다. Graft는 NO GRAPH와 wiring sync를 함께 반환하고 일부 job 파일이 미색인이어서 실제 파일을 판단 원본으로 사용했습니다. 저장 guard의 일부 상위 Python runner는 repository 밖 읽기 참고이며 실행하거나 수정하지 않았습니다.

현재 파일/시험의 존재·과거 기록·산술 oracle은 새 구현의 PASS가 아닙니다. 코드·시험·build·브라우저·서버·SQL/DB·고객/공급 호출·key·push·운영 반영은 실행하지 않았습니다. 현재 24개 작업과 64개 기준은 planned이며 실제 결과 binding·draft job·N07·같은 payload의 UI/출력·전체 품질은 후속 구현과 실행 증거로 확인해야 합니다.
