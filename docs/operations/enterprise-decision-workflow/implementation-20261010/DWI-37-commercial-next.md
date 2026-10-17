# DWI-37 상품 경제성 연결

X02는 기존 상품 엔진과 매출 import의 미리보기·검증·확정 명령을 사용합니다. 가격·수요·품질·원가는 상품 가정이며, 합성 거래의 매출 합계와 구분합니다. 합성 매출은 `assumed`이고 실제 고객 실매출로 승격하지 않습니다. 매출 자료가 없어도 상품 가정과 내부 업무의 결정 흐름을 조회할 수 있습니다.

## 고정 조회와 화면

`createDecisionCommercialRoutes`는 아래 두 factory를 제공합니다.

- GET `.../enterprise/views/commercial-plans/:planRevisionId?dataMode=demo&revenueRevisionId=<선택 UUID>&recognitionPolicy=service_period|cash_received`
- POST 같은 경로의 `/synthetic-revenue`: `dataMode`, `feedKey: standard|refund`, 선택적 `datasetId`, `expectedRevisionId`, `expectedGeneration`, 선택적 `recognitionPolicy`(기본 service_period)

사용자는 원천 ID·mapping ID·매출 원문을 다시 입력하지 않습니다. 화면은 준비한 feed를 선택·고정하거나 현재 매출 head를 갱신합니다. API는 기존 명령의 현재 권리, CAS, 멱등성과 audit를 재사용합니다. feed 쓰기는 현재 actor의 write 권리와 원천 process 권리를 먼저 확인한 뒤 기존 상품 revise CAS와 같은 `observation_entities` identity row를 `FOR UPDATE`로 잠급니다. write 잠금 포트가 없으면 `VALIDATION_REQUIRED`로 거절하며 unlocked 경로로 진행하지 않습니다. read-only 포트에는 잠금 메서드를 노출하지 않습니다. 한 transaction에서 미리보기·검증·확정을 수행하며 실패하면 함께 rollback합니다.

`DecisionCommercialClient`는 `api`, `scope`, `planRevisionId`, 선택적 `initialRevenueRevisionId`, `identityKey`, `writerEnabled`, 선택적 `onRevenueRevision`, `initialRecognitionPolicy`(기본 service_period), `onRecognitionPolicy`를 받습니다. URL의 인식 기준을 조회와 합성 feed 저장에 전달하고 다른 기준의 응답을 거절합니다. 기준을 전환하면 이전 자료를 지웁니다. 조직·모드·고정 상품·매출이 응답과 다르면 이전 값을 표시하지 않습니다. 재조회·쓰기·권한 오류와 대상 변경 시 화면 자료를 제거하고 이전 요청을 취소합니다.

새 reader는 고정 상품·매출 hash와 현재 head를 fresh 시각의 두 읽기 snapshot에서 대사합니다. 기존 `Observations.commercialPreview`는 동일한 응답을 유지하며 내부 snapshot helper를 공유합니다. G10과 표의 수요 0/0.5/1/1.5/2배 계산은 기존 상품 엔진을 사용합니다. 지원비가 원가에 포함되지 않고 미확인이면 단위 원가와 기여는 미산정입니다. 가정 기여와 합성 거래 기준 기여를 따로 표시하며 같은 지원비를 이중 차감하지 않습니다. 수요 0의 단위 원가와 미확인 품질·원가는 0으로 채우지 않습니다. 그래프에 표시할 수 없는 큰 값은 정확한 원통화 표를 유지합니다.

## 합성 feed 준비와 조회의 분리

GET에서 bootstrap이나 원천 자료를 생성하지 않습니다. 별도 합성기업 prepare POST가 `prepareSyntheticCommercialFeed`를 호출하고 반환한 `PreparedSyntheticCommercialFeed`를 지속 registry에 저장합니다. 기존 service와 outcome definition의 조직·기간을 먼저 대사합니다. 이 helper는 정상 E02 명령으로 합성 source, 작성한 가정의 내부 이용권, available 상태와 native JSON identity mapping 근거를 저장합니다. 실제 공개 원문의 이용권·고객 권리를 확인하거나 변경하지 않습니다.

준비 기록은 조직·demo 모드, service ID, definition revision ID, 기간, 청구 단위, source revision ID, mapping revision ID, mapping hash와 `mappingPurpose: commercial-revenue-json-identity/1`을 포함합니다. mapping ID는 임의로 만든 허위 대응표 ID가 아니라 해당 의미를 명시한 고정 evidence revision ID입니다. mapping hash와 source·단위·업무·definition·기간을 조회에서 다시 확인합니다.

`createPreparedSyntheticCommercialFeedResolver(prepared)`는 준비 기록을 읽는 resolver입니다. 임의 first source를 선택하지 않으며 다른 service·조직·기간·단위의 mapping을 재사용하지 않습니다. 일반 outcome measurement의 `item` mapping을 상품 `effective_completion` 매출로 자동 재해석하지 않습니다. 준비 기록이 없거나 일치하지 않으면 `SYNTHETIC_FEED_UNAVAILABLE`, 현재 head가 달라지면 `STALE_REVISION`, 현재 저장 권한·원천 이용권이 부족하면 해당 사유로 저장을 막습니다. 상품 가정 조회는 계속 가능합니다.

합성 feed는 거래별 원매출·할인/credit·환불·인식 매출을 분리합니다. refund feed의 두 번째 거래는 원매출 1,000, 할인 100, 환불 200, 인식 합성 매출 700입니다. 할인·환불은 한 번만 차감하며 이전 feed의 거래를 새 dataset에 누적하지 않습니다. 갱신은 새 import와 고정 개정을 만들고 과거 hash를 보존합니다.

## 검증 기록

- `dwi37-commercial-unit-red-01`: 미구현 민감도에서 수요0·지원비 미확인·단위/품질/원가 반례 3건이 실패했습니다.
- `dwi37-commercial-unit-green-01` 이후: 기존 상품 산술 재사용, 이중 snapshot의 권한·원천 process 회수와 current head 변화, 매출 누락, customer 보류, 합성 할인·환불 중복 차감 방지, HTTP query/취소 전달과 ID 경계를 검증합니다.
- `dwi37-commercial-unit-green-04`: G10/표 일치, 지원 원가 미확인 그래프 제한, feed 선택 버튼과 권한 재조회 오류 후 이전 자료 제거를 검증했습니다.

실제 SQL/HTTP 시험은 기존 provider consumer fixture 하나에서 정상 E02 mapping 준비와 feed 고정·갱신·과거 조회·stale 갱신 거절을 검증하도록 작성했습니다. `dwi37-commercial-http-green-01`에서 최신 0076 DDL을 사용한 fixture1개/3시험을 통과했습니다. runner는14.03초입니다. 정상 E02 source·mapping 준비, standard→refund→standard 고정/갱신, 과거 조회/hash 보존, stale 갱신 거절, 조직/customer/중복 query와 확정 뒤 audit 실패 rollback을 확인했습니다. SQL 슬롯은 가치 귀속 담당에게 넘겼습니다. DB·서버 경계와 컴포넌트는 검증했으며 제품 브라우저·지속 registry 연결은 root 통합 검증을 따릅니다. 담당 source ESLint와 기존 상품 엔진을 포함한 unit 5개 파일 22건은 통과했습니다. 인식 기준 전달·전환·응답 불일치 반례와 write 잠금 포트 누락·잠금 뒤 stale 상품 거절도 통과했습니다. 실제 고객 연동·운영 DB·push·배포·대시보드 SaaS 과금은 추가하지 않습니다.


DWI-44의 실제 PostgreSQL 후속 시험에는 상품 revise와 feed 저장의 경합, 서로 다른 actor의 source/identity 잠금 순서, 같은 매출 head의 동시 갱신, read/source 권리 회수와 멱등 replay 경합, serialization 실패의 정상 rollback과 재시도를 포함합니다. 현재 PGlite·단위 시험을 실제 PostgreSQL 동시성 완료로 기록하지 않습니다.

실행 파일·Git 기준 SHA·현재 수정 파일 hash·fixture/engine 버전·expected/actual·남은 항목은 [DWI-37/result.json](DWI-37/result.json)에 기록했습니다.
