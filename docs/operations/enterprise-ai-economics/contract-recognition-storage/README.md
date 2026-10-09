# 계약 인식 정책의 실제 저장·조회 연결

EE-UX-08의 leaf f5ba6f3a를 49b33b93으로 수신한 뒤 동일 transaction 저장과 조회를 연결합니다. 입력은 명시적 demo user_assumption이며 실제 고객 계약·지급·승인·절감 실적으로 확대하지 않습니다.

POST `/api/organizations/{org}/enterprise/contracts/{contractId}/recognition-policies`의 엄격한 body는 `{dataMode,expectedRevisionId,expectedGeneration,fields:{method,lines:[{cashEventId,servicePeriod,inclusion,exclusionReason}]}}`입니다. method는 as_reported/calendar_days/equal_months입니다. 클라이언트는 지급 시각·금액·상태나 정책 ID/hash를 생성하지 않습니다. 기존 지급 사실을 보존한 새 계약 개정과 정책을 CAS·감사·멱등과 같은 transaction에서 저장합니다. 최초 정책의 before parent는 null이며 이후 정책은 이전 고정 정책과 연결합니다.

GET `/api/organizations/{org}/enterprise/contract-recognition-policies/{policyRevisionId}?dataMode&contractRevisionId`는 고정 계약의 정책 ID/metadata/hash 및 모든 지급 사건·서비스 기간·명시적 제외 사유를 대사합니다. 조회는 현재 역할과 read를 확인합니다. calculation용 ContractRecognitionPolicies.readFixed는 현재 read/process/internal_report를 확인하고 응답 전 fresh snapshot으로 재검사합니다. schemaVersion1 strict parser와 deferred 양방향 SQL FK/trigger는 자기일치 hash의 미등록 필드나 다른 계약 연결도 거부합니다. 정식 append0051이며 적용된 이전 migration은 수정하지 않습니다.

composition은 enterpriseInvestmentComparisonRoute에 이 실제 reader를 주입합니다. 정책이 없는 과거 개정의 기간 원가는 RECOGNITION_POLICY_UNCONFIRMED입니다. preview는 persisted:false/authorizationCreated:false/claimEligibility.realizedSavings:false를 유지합니다. overdue due 사건은 PAYMENT_TIMING_UNCONFIRMED이며 0으로 확정하지 않습니다. equal_months로 미확인인 부분 기간은 calendar_days policy를 명시적으로 저장해 비교합니다.

단위·합성 DB와 실제 고객 범위를 구분합니다. 원천이 synthetic_fixture인 가정 계약 시험은 실제 E02 원천 권리의 증거가 아닙니다. 견적·체결 조직 근거는 새 계약 개정에 맞는 적용 판단을 요구하며 이전 적용 판단을 자동 재발행하지 않습니다. 이번 경로의 고객 저장은 비활성입니다. 현재 역할 회수와 멱등 replay, SQL strict/immutable, 실제 정식 migration/PGlite/암호화 backup/strict reader는 native 시험으로 확인합니다. S07 실제 브라우저·고객/Clerk/live PostgreSQL 두 연결·전체180 인수는 별도 미실행입니다.

초기 SQL 인덱스 순서·JSON 연산자 오류 및 새 시험의 오라클 교정 로그를 삭제하지 않습니다. 추가 필드의 HTTP 400은 기존 MALFORMED_REQUEST 계약, immutable SQL P0001은 기존 protect_enterprise_revision 계약입니다. 최종 시험은 4개 금액/시점 projection을 같은 응답에서 확인하고 지급 사실과 과거 정책 hash를 재조회합니다. raw 명령 결과 및 SHA256는 proof-manifest.json으로 연결합니다.
