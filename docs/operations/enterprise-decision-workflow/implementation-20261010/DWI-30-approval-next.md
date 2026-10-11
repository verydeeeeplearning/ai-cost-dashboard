# DWI-30 양수 승인과 프로젝트 예산 연결

2026-10-11 재개 작업입니다. 공급 입력에서 투자 승인·예산 연결까지 실제 합성 SQL/HTTP 여정을 추가하고 신규 0원 예약을 거절하도록 보완했습니다. DWI-30의 전체 완료를 뜻하지 않으며 상태는 `in_progress`를 유지합니다.

## 구현 범위

`test/support/provider-to-authorization.ts`의 `createProviderToAuthorizationFixture`는 기존 투자 fixture의 격리 DB와 정상 migration을 재사용합니다. 저장한 공급 상품·가격·미확인 공개 성능/기술 측정 채널을 고정 공급 입력으로 만들고 `ProviderInputConsumers`가 typed input ID·hash·priceBasis를 보존한 원장을 저장합니다. 실제 `TcaEvaluations`와 `EnterpriseDecisions.freezeWorkflow`로 고정한 비용을 portfolio v2의 workflow overlay로 소비합니다. 수동 candidate 원가를 고정 TCA 비용에 더하지 않습니다.

단가는 기존 공개 GPU catalog 파일을 그대로 읽습니다. 공급 근거는 합성이며 상품 가격은 `hypothesis`, 사용량은 합성 100시간입니다. 추가 지원·기타 범주의 비해당은 시연 경계에 명시한 가정입니다. 공개 원문 수입, 실견적, 고객 실측, 계약 체결, 실현 성과의 증거가 아닙니다. 기술 측정·공개 성능 채널은 미확인으로 유지합니다.

HTTP 시험에서 명시적 선택과 양수 한도 승인을 각각 저장합니다. 기존 프로젝트·계산 실행의 승인 예산을 승인 API로 만들고 고정 기간 매핑을 저장합니다. 같은 금액의 예약을 현재 승인 기준선에 연결합니다. 선택안 비용, 투자 한도, 프로젝트 배정 금액은 별개입니다. 연결 전후 프로젝트 예산의 ID·상태·snapshot은 같으며 예산을 다시 승인하지 않습니다.

신규 승인·예약은 application use-case에서 0원과 음수를 거절합니다. 현재 조직·원천 권한, 평가 지문, 현재 선택, 승인 head, 배정 CAS, 잠금, 멱등 응답과 감사 기록은 기존 경로를 재사용합니다. 과거 domain·보관 기록의 0원 판독 정책과 배정 ID의 불변 규칙은 유지합니다. 해제 뒤에는 새 배정 ID로 재배정합니다.

## RED와 GREEN

- `dwi30-next-red-01`: fixture의 TCA currentAccess 누락으로 초기화 실패했습니다. 요구 조건의 RED로 집계하지 않습니다.
- `dwi30-next-red-02`: typed provider 입력부터 양수 승인까지 통과한 뒤, 0원 예약이 HTTP 201로 저장되어 422 기대가 실패했습니다. 실제 결함의 RED입니다.
- `dwi30-next-green-01`: 최소 금액 검증을 적용한 뒤 1개 파일·1개 전체 여정 시험이 통과했습니다. 정식 wrapper 실행 시간은 123.68초입니다.

전체 여정은 승인/예약의 0·음수·다른 통화, 같은 요청 키 재전송, 정확한 프로젝트 예산 연결, 해제의 과거 head 충돌, 승인 교체 후 과거 current 승인 거절, 새 배정으로 한도 전액 사용, 같은 잔액에 추가 배정 거절, 감사 실패의 transaction rollback, 현재 역할 회수 후 과거 성공 요청 재전송 거절을 확인합니다. 실패 앞뒤 SQL 링크·승인·감사 건수를 대조합니다. 동일 잔액 시험은 순차 SQL 시험이며 실제 PostgreSQL 동시 경쟁의 증거가 아닙니다.

GREEN 후 formatter를 적용했습니다. fixture의 `Clock.now`를 기존 타입에 맞는 문자열 반환으로 고치고 브라우저 재사용을 위해 typed `providerInputs`를 반환합니다. 이 마지막 변경까지의 통합 회귀와 타입 결과는 상위 작업 기록을 따릅니다. `dwi30-next-type-01`에서는 이 Clock 오류와 병렬 D03 작업 중 오류가 발견됐으며 Clock 오류를 수정했습니다. 범위 lint·최종 format 기록은 `native/dwi30-next-*`를 따릅니다.

마지막 GREEN 측정은 8,107,738,288bytes이며 8GiB 상한과 352MiB 실행 예약을 유지했습니다. DB fixture 1개를 사용했고 추가 template·migration은 만들지 않았습니다. 기존 증거를 삭제하지 않았습니다.

## 남은 검증

D03에서 승인·배정 대상과 현재 프로젝트 예산을 실제 선택하는 options/명령 UI, 브라우저 양수 승인·예산 전체 여정, DWI-44의 실제 PostgreSQL 동시성, 실제 Next·Clerk와 운영 검증은 남습니다. 이번 범위는 HTTP와 격리 SQL을 연결한 로컬 검증이며 실제 고객 연동·운영 DB·자동 지급·계약 실행·push·배포는 수행하지 않았습니다.
