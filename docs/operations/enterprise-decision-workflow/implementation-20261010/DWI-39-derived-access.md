# DWI-39 현재 조회와 CSV 접근

기존 portfolio·decision·tca·economic의 영속 보고서와 공유 계약은 보존합니다. D04의 선택한 비교와 고정 가치 귀속, X02의 고정 상품·매출·인식 정책은 현재 권리로 직접 CSV를 받습니다. 새 영속 보고 종류나 DB migration은 추가하지 않습니다.

## 연결 계약

`createEnterpriseDerivedCsvRoutes`는 `commercial`, `followup` 핸들러를 반환합니다. `EnterpriseDerivedCsvApiClient`는 같은 이름의 메서드에서 기존 `ReviewExportFile`을 반환합니다. 요청 취소 signal과 인증 토큰을 전달하며 파일 내용의 SHA-256을 검증합니다.

- 상품: `GET /api/organizations/:organizationId/enterprise/views/commercial-plans/:planRevisionId/csv`. Query는 `dataMode`, `recognitionPolicy`, `expectedPlanHash`, 선택한 `revenueRevisionId`와 `expectedRevenueHash`입니다. 매출 ID와 해시는 함께 지정합니다.
- 비교: `GET /api/organizations/:organizationId/enterprise/views/decision-cases/:caseId/followup-comparisons/:comparisonId/csv`. Query는 `dataMode`, `decisionRecordId`, `expectedComparisonHash`입니다.

CSV 응답은 `private, no-store`이며 `X-Content-Hash`, `X-Fixed-Fingerprint`, `X-Output-Policy`를 포함합니다. 고정 ID와 해시를 기존 조회 값에서 선택하며 사용자에게 원천 UUID나 금액 재입력을 요구하지 않습니다. 중복 query와 다른 고정 선택은 거절합니다.

## 권리와 값 보존

읽기 권리와 보고 목적의 `internal_report` 권리를 각각 검사합니다. B 담당 비교·귀속 원천 reader의 목적 인자를 재사용하며 보고 요청을 `process`나 `value.review`로 바꾸지 않습니다. 비교 원천에 현재 제한이 있으면 출력하지 않습니다. 귀속의 현재 검토 상태와 제한은 고정 주장과 함께 표시하며 확정 재무 성과로 바꾸지 않습니다.

상품의 공급 입력과 합성 매출 원천도 현재 보고 권리를 검사합니다. 두 읽기 스냅숏에서 고정 값과 현재 상태를 대사한 뒤, CSV 생성과 해시 계산 이후 새 시각의 스냅숏으로 다시 검사합니다. 권리 회수나 상태 변경이 확인되면 만든 바이트를 반환하지 않습니다. 이 요청은 저장된 고정 해시를 수정하지 않습니다.

기존 CSV 셀 escape를 사용합니다. 정밀 금액 문자열·단위·기간·매출 인식 정책·미확인 사유·합성 의존을 보존합니다. 합성 매출과 상품 가정은 실제 고객 매출이나 실현 성과로 표시하지 않습니다. source pin과 전체 고정 비교 문서에 평가 ID·fingerprint 및 원천 목록을 포함합니다.

## 검증 기록

- `dwi39-access-clock-red-01` → `dwi39-access-clock-green-02`: D03/X01의 과거 요청 시각 재사용 반례를 확인하고 기본 현재 시각을 복원했습니다. 명시 시험 clock은 보존합니다.
- `dwi39-commercial-purpose-red-03` → `dwi39-commercial-purpose-green-04`: 읽기 허용·보고 거부를 구분했습니다.
- `dwi39-derived-unit-09`: 3개 파일, 19개 시험이 통과했습니다. 선택·해시 불일치, 직렬화 도중 권리 회수, 정밀 CSV 값·정책·AbortSignal 및 인증 누락을 확인했습니다.
- `dwi39-derived-type-08`: 전체 타입 검사가 통과했습니다. 이후 SQL fixture 추가의 타입 검사는 재실행합니다.
- `dwi39-derived-http-green-12`: 정상 준비한 합성 상품 fixture 1개에서 매출 저장, 실제 CSV HTTP, 중복 query 거절, 보고 권리 회수 후 읽기 허용·CSV 거절과 고정 해시 보존을 확인했습니다. 실행 시간은 18.46초입니다.
- `dwi39-derived-lint-13`: 담당 변경 파일의 lint가 통과했습니다.
- `dwi39-derived-type-14`: 담당 변경의 타입 오류는 없습니다. 당시 B의 공유 배부 원천 1건과 root 다운로드 UI 시험의 override 2건은 해당 담당에서 수정 중입니다.

root의 Next 연결·브라우저 검증은 아직 수행 중입니다. D04 비교·귀속의 실제 SQL 목적 검증과 보고 원천 모델·공유 배부 대사는 B 담당의 검증 기록을 함께 확인해야 합니다. 실제 고객 연결·외부 업로드·전송·운영 배포는 수행하지 않습니다.
