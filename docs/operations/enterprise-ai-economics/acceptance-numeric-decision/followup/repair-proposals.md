# 통합 담당 소유권 조율용 재현과 제안

제품 변경은 하지 않았다. 아래 경로는 수정 제안이며 이번 leaf commit에 포함하지 않는다. 원문 기대와 실제 요청/응답은 criterion-evidence와 native runtime 증거가 판단 기준이다.

## R1: 기준안 누락 안내 계약

원문 EE-FLOW-02: 기준안이 없으면 미결정과 다음 입력을 표시하고 새 기준안으로 자동 대체하지 않는다.

재현: 실제 DecisionCase HTTP factory에 demo·같은 서비스·baseline/api 후보2개·baselineKey=missing을 POST한다. 요청 전체는 evidence/runtime/residual-http-contracts.json의 generic422.request다. 실제 응답은422, code=VALIDATION_FAILED, message=입력 항목을 확인한다, retryable=false이며 명시적 미결정 상태/누락 기준안/다음 입력이 없다. 이전 고정 evaluation bytes는 같다.

소유 후보: src/application/enterprise/dtos/decisions.ts, src/application/enterprise/use-cases/decisions.ts, src/infrastructure/http/routes/enterprise-decisions-api.ts, UI 담당의 안건 입력/평가 화면.

제안: 안건 draft에서 기준안 미지정 상태를 명시적으로 표현하거나, 현재 strict validator의 거부를 유지할 경우 응답에 baseline-missing와 다음 입력 계약을 제공한다. 기준안 자동 생성/대체와 기존 evaluation 수정은 하지 않는다. 정확한 DTO·저장 계약은 통합/E03 담당이 결정한 뒤 독립 정상·반례를 추가한다.

## R2: 고정 평가의 재검토 target

원문 EE-FLOW-04/EE-MODEL-13: 고정한 결정은 재검토 필요를 표시하고 동일 원인의 신호는1개이며 과거 결정을 자동 변경하지 않는다.

재현: 같은 org/demo/service의 genuine definition+complete requirement+boundary를 사용하는 실제 저장 decision evaluation ID를 review_condition.targetRevisionId로 POST한다. evaluation과 case 소유관계는 실제 DB에서 읽는다. 실제 응답404 NOT_FOUND. 같은 고정 case revision target은201이다. 요청/응답과 고정 bytes는 evidence/runtime/residual-http-contracts.json에 있다.

소유 후보: src/infrastructure/db/enterprise-observation-unit-of-work.ts의 DrizzleObservationReferenceReader.require/reviewData, observation ports/dtos 및 UI 담당의 고정 평가 후속 표시. evaluation_run 분기는 이미 decision evaluation→fixed case→same-service 대사를 지원하지만 target_revision 분기는 서비스/안건/대안과 dataset/evidence만 허용한다.

제안: 고정 evaluation target의 목적별 read/process 검증을 기존 typed evaluation reader로 공유한다. org/mode, case의 모든 service target, 현재 권한, 목적별 source 권리, 과거 fixed hash를 대사한다. foreign org/service와 존재하지 않는ID는404를 유지하고 read에 processing 권리를 소급 요구하지 않는다. 신호 cause 유일성과 동일tx 감사/rollback을 보존한다.

## R3: p99 raw row 계약

원문 G04: 같은 측정 행의 p99 TTFT·ITL로 조건을 검사하고 평균만 있는 행은 p99 충족 미확인이다.

합성 계약 probe의 raw ttft_p99_ms=900, itl_p99_ms=80은 실제 benchmarkRowsSchema에서 탈락하고 평균60TPS만 가진 행과 동일 normalized 결과가 된다. 독립 한도800/70ms에서는 둘 다 미충족이어야 한다. 합성 probe는 공개 측정 검증을 대신하지 않으며 전체 G04는 UNRUN이다.

소유 후보: src/domain/platform/benchmarks/benchmark-group.ts, src/infrastructure/ingestion/inferencex/inferencex-schema.ts, src/infrastructure/ingestion/inferencex/benchmark-rows.ts, goodput 조건 evaluator와 raw 근거 저장 포트.

제안: 원시행 식별자/hash·실험 조건·명시적인 TTFT/ITL p99 단위와 누락 상태를 typed 계약에 보존한다. 같은 행을 조건 evaluator가 소비하고 평균만 있으면 unknown을 반환한다. 확인한 공개 raw 고정 자료를 확보한 후 공개 positive/negative와 평균-only 반례를 별도 검증한다.

## R4: 단가 차원과 GB/GiB 변환

원문 T08: 통화·분모·GB/GiB 불일치에서 변환 근거 없는 금액을 생성하지 않는다.

실제 비용행 strict schema의 quantity에는 unit이 있으나 rate는 Money와 numeric rateUnitQuantity만 있다. rateUnit=GiB를 추가하면 unknown key로 거부한다. 따라서 quantity1GB/rate1KRW perGiB를 typed 계약으로 표현할 수 없다. 현재 차원 없는 quantity1/rate1/denominator1의 산정1원을 GB/GiB 일치 증거로 사용하지 않는다. 독립 byte식1e9/2^30=0.931322574615.

소유 후보: src/domain/tca/cost-line.ts, src/domain/tca/cost-ledger.ts, src/infrastructure/persistence/tca-ledger-schema.ts 및 통합 담당의 typed 저장/migration/strict backup.

제안: rate denominator 차원·변환 정책/근거 고정 참조를 versioned 계약으로 추가한다. 차원이 다르면 명시 변환 근거 없이 금액을 제한한다. GB/GiB·token/request·분/시간의 정상 변환과 누락·변조 반례, 기존 저장 개정 호환성은 계약 확정 후 검증한다.

## 남은 facade 연결

8bfac33105790d86eb80a0c14391ae15c344615a의 immutable billing projection/readerUoW와 correction helper 계약은 읽기만 했다. billing-contract-read.json은 원문 blob SHA와 checkout 가용성을 기록한다.

실제 billing confirm→new head는 동작하나 자동review signal은0이다. 후속 시험은 별도 명시적 observationHTTP 요청으로 helper fields 계약을 소비했다. service mapping·현재replacement head·동일tx callback·오류시rollback, V11 실제 브라우저 ROI 카드, 7절 계약·효과 CSV의 전체 결합은 통합/UI/원천 담당 검증이 필요하다.
