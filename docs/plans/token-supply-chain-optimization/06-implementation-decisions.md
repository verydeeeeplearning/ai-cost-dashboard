# 최적화 설계 구현 결정

2026-10-13 사용자가 구현을 승인했습니다. 실제 작업은 enterprise-integration worktree의 기존 브랜치에서 진행합니다. 이 문서는 I01의 구현 선택이며 새 기능의 시험 통과나 운영 적용 증거가 아닙니다.

## 1. 기존 계약과 새 의미의 구분

| 축 | 선택 | 기존 자료 보호 |
| --- | --- | --- |
| 업무 요구 entity | 기존 schemaVersion=1과 요구 저장·부모·권한·감사를 재사용합니다. 선택적 supplyChain에는 workload-supply-chain-requirement/version1과 능력·언어·context·정책을 한정해 넣습니다. | 이전 payload에 기본값을 주입하지 않습니다. 기존 품질·종단 지연·시도 한도와 정의는 그대로 사용합니다. |
| 업무 요구 HTTP | 새 필드는 contractVersion=token-supply-chain/1의 명시 분기로만 받습니다. | 구형 strict body의 허용 필드·추가 필드 거부를 유지합니다. |
| 공개 값 | AA/ECI snapshot v1/v2 원문과 contentHash를 유지하고 읽기 투영에 referenceValues를 추가합니다. | 가격 4meter·median 4지표의 Decimal/null·원값·단위·출처를 유지합니다. median을 p99로 바꾸지 않습니다. |
| 고객 fact | DecisionFactEnvelope/schemaVersion1·batch/version1·기존 9kind와 저장 경로를 유지합니다. | 새 decision-fact-observation은 같은 scope/업무/기간/cohort/configuration의 등록 fact와 선택 상세를 묶는 분석 입력입니다. feed2·trace 필수 조건은 만들지 않습니다. |
| 비교 fragment | 새 token-supply-chain-comparison/version1을 사용합니다. | UI는 서버의 원가·직접 joint·분리 적격성·허용 행동을 표현합니다. 구형 reader를 새 형식으로 재해석하지 않습니다. |
| 초안 분석 | analysisKind=supply_chain_comparison과 token-supply-chain-draft/version1 입력을 명시 분기합니다. job entity schemaVersion=2는 유지하고 draft의 evaluationRunId는 null입니다. | 기존 cost_graphs/sensitivity의 평가 anchor·입력·normalize·lease·재생은 보존합니다. fake 평가를 만들지 않습니다. |
| 분석 결과 | 새 결과 version2는 supply_chain_comparison 형식만 받습니다. 기존 result version1은 그대로 읽습니다. | codec·resultRef·완료 revision FK·hash·consumer/reader를 함께 변경합니다. |
| 고정 평가 | ai-cost-dashboard/token-supply-chain-evaluation/version1·token-supply-chain/1 엔진을 별도로 등록합니다. | 기존 두 format/engine CHECK를 유지하고 새 분기만 추가하는 최소 migration이 필요합니다. 기존 version1/engine 이름으로 새 의미를 저장하지 않습니다. |
| N01/N02/N06/N07 HTTP | contractVersion=token-supply-chain/1과 명시 strict body를 사용합니다. 각 API의 Next wrapper·composition·인증 client를 해당 작업에서 연결합니다. | 기존 model-costs GET query·freeze 4,000bytes/period_cost body와 공개 whitelist는 유지합니다. |

업무 요구의 JSONB 존재만으로 저장 검증이 끝난 것은 아닙니다. 새 선택 필드도 codec·같은 정의·부모·원 hash·SQL round-trip을 검증합니다. 등록 결과의 pack/config/cohort·표본/누락·동등성은 기존 definitionKey 매핑과 따로 판단합니다.

## 2. 물리 저장과 호환 시험

현재 requirement/case/alternative의 entity schema는 1입니다. workflow analysis_job은 schema2와 null evaluation 참조를 허용하지만, domain·입력·normalize/sameRequest·anchor/latest·codec/reader는 아직 draft를 지원하지 않습니다. I10에서 해당 경로를 함께 연결합니다.

고정 평가의 현재 strict projection은 새 unit·joint·정책·receipt를 보존하지 못하므로 새 format을 선택했습니다. I11에서 Drizzle schema·최소 migration·decoder/repository·mixed old/new reader·hash·FK·복원 시험을 함께 변경합니다. migration 번호는 기존 journal의 실제 다음 번호로 배정하며 운영 DB는 변경하지 않습니다. 새 table은 만들지 않습니다.

구형 행의 원 bytes와 hash는 유지합니다. 새 결과가 실패하거나 지원되지 않으면 명시 오류로 처리하고 구형 sensitivity나 workflow 평가로 읽지 않습니다. 복원 시험은 기존 행과 새 행을 같은 격리 DB에서 읽고 입력/금액/분모/해시를 대사합니다.

## 3. 병렬 파일 소유와 실행 제약

I02는 공개 typed 소비와 관련 시험, I03/I04는 기존 업무 요구와 등록 결과 검증, I05는 좁은 분석 fact 관측 packet을 맡습니다. 공용 SQL·engine registry·analysis input/result·composition·API client·통합 fixture는 통합 담당이 인계합니다. 다른 담당의 미커밋 변경을 되돌리지 않습니다.

2026-10-13 첫 실행 측정은 보존량 25,083,272,855bytes, 상한 25,769,803,776bytes, 디스크 여유 173,663,698,944bytes입니다. 일반 352MiB 산술 예약은 가능하고 전체 빌드 1GiB 예약은 현재 불가능합니다. 이 값은 당시 측정이며 매 실행 전에 다시 확인합니다.

메모리 국소 시험부터 기존 runner와 고유 이름으로 실행합니다. 무거운 전체 검증은 직렬로 진행합니다. 실행당 새 디스크 DB 최대8개·fixture512MiB·최소 여유16GiB·24GiB 상한을 유지합니다. 예약은 동시 실행을 추적하는 락이 아니므로 시험 실행 담당을 한 명씩 지정합니다. 기존 자료를 삭제하거나 guard를 우회하지 않습니다.

## 4. 구현 중 확정한 경계

위 저장량과 24GiB 상한은 최초 기준선입니다. 같은 날 사용자가 “32GiB로 확대하고 전체 검증 진행”을 승인해 Python 예약과 Node 누적 자료 상한을 32GiB로 변경했습니다. 변경 전 원본·해시·승인 문장은 native/storage-cap-32gib-20261013에 보존했습니다. 최소 여유와 fixture 제한, 기존 자료 삭제 금지는 유지합니다.

- 신규 저장 분기는 실제 다음 이행 번호인 `0079_token_supply_chain`입니다. 기존 행의 format·engine·원문·hash를 변경하지 않으며 운영 DB에는 적용하지 않았습니다.
- `minimumQualityScore`는 개별 QA 점수 한도입니다. 선택적 `minimumQualityPassRate`와 `minimumSloPassRate`는 각각 전체 모집단의 통과율 조건입니다. 원 QA cutoff가 다르면 기존 counts는 보존하고 새 분모와 단가는 미확인으로 둡니다.
- 초안의 `scenarioSelection`은 `automatic` 또는 `explicit`입니다. HTTP에서 목록을 생략하면 현재 안건 revision에 이미 고정한 조건을 자동 재사용하고, 명시한 빈 목록은 조건 적용을 끕니다. 같은 요청 키에서도 두 의미를 구분합니다.
- 공개 v1의 신뢰된 bundle은 실제 정규화 문서 hash와 고정 출처·권리를 검증한 읽기 투영에서만 사용합니다. `normalized_document/1`과 배포 ZIP의 원 hash를 구분하며 원문이나 기존 parser를 바꾸지 않습니다.
- 직접 공동 결과의 처리량은 선택적 `exactQuantity`의 정수 분자·분모로 replica 수를 올림합니다. 화면의 round12 표시를 계산 입력으로 역산하지 않습니다. 0과 미확인 값은 별개입니다.
- 새 D03는 기존 검토 요청·투자 선택·승인·예산·지급 분류를 재사용하며 명시한 새 고정 형식으로 읽습니다. 제공 원가만 있는 결과를 전체 TCA로 승격하지 않고, 검토 완료를 투자 승인이나 지급 완료로 표시하지 않습니다.
- 계산 원문 72개를 새 공급망 엔진 hash `f0536f4a272cf243ba52ebce1baa86a49891a149a58f25f50cb98743238b0d88`로 고정했습니다. 변경 전 e6ea/f22c/e5787/26e4 원문과 독립 bundle은 별도 보존·재현 registry를 사용합니다. 이 기록 자체는 최종 정적 검사나 복원 시험의 통과 증거가 아닙니다.

서식 정리 전 f0536f/b7b562/5c73a4/bc4e16/a64160의 원문과 독립 실행 bundle도 보존했습니다. 현재 공급망 해시는 `6e7e617693c90dc52e42c36600ea5c97146e62e2fa79380279f4b43d86109382`입니다. 기존 저장 자료는 해당 과거 해시의 bundle로 재현합니다. 정적 검사는 새 `archive-token-supply-chain-format-pins.mjs`와 기존 보존 검사를 함께 실행합니다.
