# DWI-33 실행 실적 비교와 DWI-34 가치 귀속

2026-10-12 기준 구현·검증 기록입니다. 실제 고객 연결은 활성화하지 않았습니다. 저장·선택·검토 흐름은 격리 SQL의 합성 기업 자료로 검증합니다.

## 고정 비교

비교 문서는 원래 평가·선택·실행 계획·실행 관측·명시 적용 범위와 조정 계획/실적 원장·측정 자료의 ID와 해시를 함께 보존합니다. GET은 저장하거나 최신 평가를 선택하지 않습니다. 현재 선택 변경, 실행 원천 정정, 관측 정정, 실패·취소·rollback은 현재 제한 사유로 별도 반환합니다. 과거 결과와 현재 상태를 섞지 않습니다.

실행 observation v1의 `partial` 설명문이나 fact의 coverage 문자열에서 적용 비율을 추론하지 않습니다. 서버의 typed feed가 적용 수·대상 수·단위·실제 적용 시각을 명시하고 정상 coverage POST로 저장합니다. 기술 sourceId와 이용 권리 근거 UUID도 별도로 고정합니다. 원천 fact와 선택·계획·관측의 범위를 서버에서 검사합니다.

원래 계획 금액은 바꾸지 않습니다. 비교 금액은 같은 기간·통화·인식 기준·원가 범위를 선언한 별도 조정 원장과 실적 원장을 기존 `compareActualCost`로 비교합니다. 적용 비율로 연간 비용을 임의 배분하지 않습니다. 품질과 공수는 같은 정의·모집단·cohort·기간의 고정 자료를 기존 측정 함수로 계산합니다. 공수 변화는 현금 감소와 합산하지 않습니다.

새 품질 결과는 계산에 사용한 `denominator`와 `denominatorBasis: expected_population`를 보존합니다. 이전 문서의 분모는 optional이며, 조회할 때 비율에서 역산하거나 새 값을 채우지 않습니다. 실제 집계 모집단과 선언한 분모가 다르면 해당 품질 비율은 unknown입니다.

## 자동 판단용 sample

sample DTO는 `decision-followup-sample.ts` 한 곳에서 정의합니다. 비용은 `cost_delta`, 공동 품질 비율은 `quality_ratio`, 공수 변화는 `labor_time_delta`, 성과 수는 정의에 따른 `valid_outcomes` 또는 `completion_count`입니다.

`observedAt`은 원가 fact의 실제 관측 시각 또는 고정 측정 자료의 observedUntil입니다. 비교 생성·조회 시각을 관측 시각으로 사용하지 않습니다. 관측 시각이 없으면 value는 null이고 status는 unknown입니다. 동일 실제 원천을 새 comparison ID로 저장해도 economicSampleKey와 실제 관측 시각은 보존합니다.

기존 monitor target·condition·policy는 그대로 두고 새 sample pin을 별도로 전달합니다. consumer는 비교 산술을 다시 계산하지 않습니다. 같은 transaction의 저장 hook으로만 소비하며 GET에는 hook이 없습니다. 0075만 적용한 구성은 monitorSamplesEnabled를 끕니다. 0076을 포함한 구성은 이를 명시적으로 켭니다.

## 가치 검토와 귀속

가치 귀속은 기존 value claim의 검토 결과와 고정 비교를 참조합니다. 합성 자료를 finance_confirmed로 바꾸지 않습니다. 같은 경제 사건의 정체성은 원장·dataset의 재생성 ID와 가치 종류에 의존하지 않습니다. 조직·모드별 대표 효과 소유자를 같은 transaction에서 예약하여 다른 안건이나 주장 엔터티의 중복 대표 귀속을 거부합니다.

`ManageDecisionValueAttribution.listInSnapshot`은 귀속 문서·고정 원래 주장·현재 검토 개정의 상태를 분리합니다. 현재 주장이 반려되거나 고정 개정과 다르면 제한 사유를 표시합니다. 원래 reviewed 기록을 덮어쓰거나 최신 주장을 대신 주입하지 않습니다.

현재 원천 어댑터는 고정 원가와 공수의 검토 후보를 연결합니다. 매출·기여이익·자본 회수의 귀속 원천은 아직 미연결입니다. 재배치 계획은 선택적 불변 pin으로 연결하며 같은 실제 공수 dataset·운영 모형·역할·기간·단위를 대사합니다. 합성 계획 2000분과 배정 확인 1800분은 단계별로 표시하며 합산하지 않습니다. 실제 재배치 실행 관측이 없으면 확정 실적으로 표시하지 않습니다. 이를 0원이나 확정 가치로 채우지 않습니다. 실제 재무 확인·인과 효과·실현 절감은 이번 비교의 완료 주장에 포함하지 않습니다.

## 저장과 API

0075는 비교·명시 적용 범위·가치 귀속·대표 효과 소유자 표를 추가합니다. 기존 SQL·snapshot·엔진 artifact는 변경하지 않았습니다. 불변성, 고정 선택/평가 해시, 조직·모드·업무 범위, 명시 실행 fact, 동일 transaction 감사 제약을 적용했습니다.

공통 URL의 앞부분은 `/api/organizations/:organizationId/enterprise/decision-cases/:caseId`입니다.

- POST `/application-coverages/from-feed`: dataMode와 서버 feedId만 받습니다.
- POST `/followup-comparisons`: 명시된 평가·실행·자료 ID를 고정합니다. 금액은 입력받지 않습니다.
- GET `/followup-comparisons/:comparisonId`: 고정 문서와 현재 제한 사유를 조회합니다.
- POST `/value-attributions`: 고정 비교·검토 주장 ID/해시와 대표/제외 결정을 저장합니다.
- GET `/value-attributions/:attributionId`: 고정 귀속을 현재 권리로 조회합니다.

`createDecisionFollowupServices`는 observation UoW의 nested leaf 포트를 재사용합니다. 중첩 DB transaction을 만들지 않습니다. 읽기는 별도 snapshot의 현재 권리 검사와 마지막 실제 요청 시각의 만료 검사를 수행합니다.

## 검증과 남은 연결

- 0075 생성: `dwi33-followup-generate-01` 통과. journal 시각은 0074 이후인 1791770400010입니다.
- 기존 실행 SQL·HTTP: `dwi33-followup-migration-green-01` 2건 통과했습니다.
- 비교 SQL·HTTP: `dwi33-followup-sql-green-03` 1건 통과했습니다. 적용 60/100, 원가 차이 -1000000, 성과 80→70, 품질 0.7, 공수 12000→9000을 확인했습니다. GET의 감사 증가 0과 문서 불변성도 확인했습니다.
- 기존 모듈 타입 검사: `dwi33-34-final-types-01` 통과했습니다.
- 분모 불일치·옛 문서 보존·긴 조회 중 권리 만료·원천 사건 정체성·현재 반려 표시의 단위 반례를 각각 RED→GREEN으로 확인했습니다.
- DWI34 정상 검토→귀속 SQL·HTTP: `dwi34-followup-attribution-sql-green-01` 통과했습니다. 정상 검토 고정, 재전송, 중복 대표 귀속 거부와 합성 재무 확인 거부를 확인했습니다.
- 재배치 고정 연결 SQL·HTTP: `dwi34-redeployment-sql-green-01` 통과했습니다. 같은 fixture의 명시 고정 계획과 실제 공수 자료를 사용했습니다.
- 보고 목적 권리 분리: `dwi39-followup-report-unit-green-02` 3개 파일 20건 통과했습니다. 처리 이용권 거부와 보고 이용권을 분리하고, 보고 이용권 거부를 일반 조회 허용으로 우회하지 못합니다.
- DWI32의 원천 execution fact→명시 case/선택/plan mapping→정상 실행 명령 자동 feed는 아직 제품에 미연결입니다. 통합 fixture는 정상 명령과 명시 typed coverage를 사용하지만 자동 운영 producer의 완료 증거로 취급하지 않습니다.

브라우저·D04 화면·Next composition과 0076 monitor의 실제 SQL 검증 기록은 각 담당자의 별도 기록을 따릅니다.

## 보고 조회 경계

명시 비교의 보고 조회는 고정 평가의 기존 review packet과 비교·귀속·dataset·지급 범위·재배치 근거를 같은 snapshot에서 재인가합니다. `internal_report`는 `read`와 보고 이용권을 요구하며 처리 권한이나 가치 검토 권한으로 대체하지 않습니다. 조회는 저장하지 않습니다. 원래 고정 검토와 현재 주장 상태는 별도 값으로 보존합니다.

모델 비용·공유 배부·지원료·과거 계획 원장은 기존 원장 조회 검증을 재사용합니다. 모델 공개 가격·임금은 기존 보고 이용권 검사를 수행하고 처리 거부만 별도로 구분합니다. 지원료는 고정 연결 원장까지 같은 보고 목적을 전달합니다. 공유 배부는 고정 내부 pool과 배부 자료의 현재 자료 권한을 검사합니다. 과거 계획은 불변 proof를 보존하며 고정 릴리스와 성능 출처의 현재 철회를 다시 확인합니다. 조회 cache는 actor·목적·snapshot별로 분리합니다.

`dwi39-followup-full-report-unit-green-01`에서는 보고 목적을 허용하지 않던 기존 입력 검증의 실패를 확인했습니다. 최소 목적 확장 후 `dwi39-followup-full-report-unit-green-02` 3개 파일 41건과 `dwi39-followup-legacy-report-unit-green-01` 1건이 통과했습니다. `dwi39-followup-full-report-type-04` 전체 타입 검사와 `dwi39-followup-full-report-lint-01` 변경 파일 lint가 통과했습니다. 이 기록은 합성 원천에 대한 제품 검증이며 고객 보고 권리의 확인을 뜻하지 않습니다.

실제 모델 보고 조회는 `dwi39-model-report-sql-green-01` 1개 fixture에서 통과했습니다(19.70초). 처리 이용권 거부 후에도 보고 허용을 확인했습니다. 과거 계획 보고는 readonly factory 바인딩 누락을 첫 SQL에서 발견한 뒤 같은 읽기 포트에 메서드를 전달했으며 `dwi39-legacy-report-sql-green-02` 정상 저장·고정 보고 조회가 통과했습니다(28.43초). `dwi39-followup-report-regression-unit-01` 8개 파일 25건과 `dwi39-followup-full-report-arch-02`도 통과했습니다.

담당 경로와 공동 변경 경로는 `followup-backend-manifest.txt`에 기록했습니다. 공동 파일의 다른 담당자 변경, 기존 0074까지의 SQL/snapshot, 0076 담당자 변경, 고정 엔진·원천 artifact, 기존 합성 기록은 보존해야 합니다.
