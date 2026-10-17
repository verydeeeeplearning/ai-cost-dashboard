# DWI-30 투자 승인·예산 명령의 서버 선택 목록

2026-10-11 후속 구현입니다. 고정 투자 평가를 기준으로 현재 선택·승인·예산 head와 연결 가능한 프로젝트 예산을 조회합니다. 전체 DWI-30 카드와 실제 PostgreSQL 동시성의 완료를 뜻하지 않습니다.

## 계약과 금액의 의미

GET `/api/organizations/:organizationId/enterprise/views/portfolios/:portfolioId/command-options`는 `dataMode=demo`, `evaluationId`, `fingerprint`를 모두 요구합니다. 중복·잘못된 query를 거절하고 `private, no-store`로 응답합니다. 고객 모드는 기존 연결 보류를 유지합니다.

`InvestmentCommandOptions`는 기존 `DecisionPortfolioView`와 명령별 허용 여부, 비용 기준별 승인 가능 여부, 프로젝트·현재 승인 예산·고정 기간 매핑·금액의 선택 목록을 제공합니다. 투자 한도는 사용자가 결정합니다. 선택안의 TCA 총액, 투자 한도, 프로젝트 예산 배정액을 서로 바꾸거나 합산하지 않습니다.

프로젝트 후보는 같은 조직의 활성 프로젝트와 현재 approved 기준선에서 조회합니다. 매핑은 같은 자료 모드의 현재 고정 개정만 사용합니다. 매핑이 없으면 금액을 null로 남기고 `BASELINE_MAPPING_REQUIRED`로 차단합니다. 기간·통화·예산 기준, 양수 금액, 현재 한도 잔액과 이미 연결한 기준선을 검사합니다. 자동으로 기간 해석이나 고객 자료를 만들지 않습니다. 합성 시연 fixture가 실제 프로젝트 계산·기준선 승인·명시적 기간 매핑을 먼저 저장하여 입력 없는 정상 선택 여정을 준비합니다.

선택·승인은 현재 포트폴리오 head와 같은 고정 평가에만 제공합니다. SQL 명령도 포트폴리오 행을 잠근 뒤 같은 head인지 확인합니다. 새 예약·연결은 과거 포트폴리오 head를 거절합니다. 현재 승인·원천 처리 권한과 유효 배정이 있는 명시적 해제는 현재 포트폴리오 개정이 바뀌어도 허용합니다. 이 정리 경로를 새 선택·승인 권한과 묶지 않습니다.

## 권한과 고정 매핑 읽기

권한 판단은 snapshot에서 DB가 다시 읽은 현재 actor를 사용합니다. 선택·승인·프로젝트 읽기를 각각 확인하며, 후보 권한의 거절이 다른 조회 권한의 누적 검사에 섞이지 않도록 현재 actor의 권한을 먼저 검사합니다. 두 번째 snapshot에서 현재 시각을 갱신하고 응답 전체를 다시 비교합니다. head나 권한·원천 이용권이 바뀌면 이전 옵션을 반환하지 않습니다.

기존 mapping writer는 공개 `user_assumption`의 명시적 기간 해석을 저장합니다. 개별 `readBaselineMapping`의 구형 불투명 가정 조회 계약은 보존합니다. 파생 투자·예산 GET과 새 연결 명령은 실제 고정 UUID evidence/applicability와 현재 target·권리를 확인합니다. 불투명 demo ID를 권리 검증에서 면제하는 방안을 검토했지만, 기존 고정 target 누락 반례를 약화하므로 제거했습니다.

정상 UI fixture는 격리 publisher의 초기 자격을 준비한 뒤 기존 E02의 ReviseEvidence, 권리 검토, 상태 변경, native capture, applicability 명령으로 합성 기간 해석의 UUID 근거를 저장합니다. 실제 공개 원문의 license를 바꾸거나 확인한 것이 아니며 작성한 합성 가정에만 권리를 설정합니다. 기존 link-positive 시험도 이 같은 정상 고정 proof를 사용합니다. 현재 source 권리·target 검사를 건너뛰지 않습니다.

옵션은 평가 목록을 1개로 제한하고 명시적으로 요청한 고정 평가를 별도로 읽습니다. 같은 transaction 안에서 같은 평가의 process proof를 한 번만 검사합니다. 현재 actor의 액션별 권한은 각각 확인하고, release가 다른 평가를 참조하면 그 proof를 따로 검사합니다. 두 번째 snapshot에는 proof를 공유하지 않으며 현재 시각을 갱신합니다. 합성 시험은 GET과 명령별 시간·SQL 조회 수를 기록하여 중복 읽기의 영향을 확인합니다.

명령은 기존 select/authorize/reserve/link/release/split API를 재사용합니다. 새 migration이나 엔진·보관 hash 변경은 없습니다.

## 검증 기록

- `dwi30-command-unit-red-01`: 미구현 옵션 use-case에서 정상 선택 목록·현재 권한·fresh head 기대가 실패했습니다. 5건 모두 실패한 RED입니다.
- `dwi30-command-unit-green-01` 이후 unit GREEN: 기간·통화·누락 매핑, 0·음수 금액, source 권리 제한의 금액 제거, current head 변경, 두 번째 snapshot의 권한 회수·시각 갱신과 과거 개정 해제의 분리 시험을 추가했습니다.
- `dwi30-command-http-green-01`: 새 0074의 parent FK 생성 순서 오류로 fixture migration이 실패했습니다. 옵션 논리의 RED로 집계하지 않습니다. 해당 담당자가 수정하고 별도 migration 시험을 통과했습니다.
- `dwi30-command-http-green-02`: 새 선택 head 검증이 전체 명령 record를 identity scope에 넘겨 strict schema가 거절하는 결함을 발견했습니다.
- `dwi30-command-http-diagnosis-01`: 실패한 HTTP 뒤 별도 transaction에서 직접 명령을 호출하여 Zod 오류의 실제 stack을 확인했습니다. 진단 명령은 정상 실행돼도 강제 rollback하도록 작성했고 이후 제거했습니다. head 검증에는 조직·자료 모드만 전달하도록 수정했습니다.

- `dwi30-command-http-green-06`: 실제 선택·양수 한도 승인·예약·연결·파생 GET·현재 head 변경 뒤 과거 배정 해제와 기존 target 누락 거절 시험을 통과했습니다. 두 파일 실행은 187초입니다.
- `dwi30-command-cache-red-01`: 미구현 raw 조회 재사용에서 중복 실행·자료 분리·snapshot 종료 기대가 실패했습니다. 최소 구현 뒤 GREEN을 확인했습니다. 타입별 매개변수, 동시 실행 공유, 실패 제거, 날짜·바이너리 복사, 함수·잠금·복수 문장 제외와 새 snapshot 분리 반례를 추가했습니다.
- `dwi30-command-http-profile-07`: GET은 11.804초, 13,786회 SQL입니다. 캐시 분리 실행 분기가 실제로 변경되지 않은 수정 실수를 확인했습니다. 이 실행을 분리 최적화의 성과로 기록하지 않습니다.
- `dwi30-command-http-profile-08`: 실제 분기 수정 뒤 GET은 7.608초, 8,050회 SQL입니다. 각 읽기 snapshot에서 재사용 6,491회, 새 실행 53회이며 `lower`를 사용하는 applicability 조회에서 한 번 캐시를 비웠습니다.
- `dwi30-command-http-profile-09`: 상위 반복 SQL에 확인된 다섯 테이블을 명시적으로 추가한 뒤 GET은 5.304초, 2,272회 SQL입니다. snapshot마다 재사용 9,380회, 새 실행 62회입니다. 다음 상위 다섯 테이블도 같은 기준으로 추가했습니다.

- `dwi30-command-http-green-10`: 최종 명령 전체여정과 strict target 누락 반례 2개 파일 28건이 통과했습니다. runner 115.37초이며 정상 GET은 4.068~6.682초와 702~1,348회 SQL입니다. 권한 회수 GET403은 277ms와 100회 SQL입니다. 쓰기 명령에는 캐시를 적용하지 않았습니다.
- 최종 typecheck와 담당 source ESLint, 옵션·캐시 단위 16건이 통과했습니다. API source를 동결하고 SQL 슬롯을 브라우저 통합 담당에게 넘겼습니다. 브라우저 확인은 상위 통합 기록을 따릅니다.

캐시는 DB가 repeatable read/read only를 설정한 Enterprise·Observation의 `readSnapshot`에서만 생성합니다. 공통 read-port factory는 쓰기 transaction에서도 사용하므로 캐시를 만들지 않습니다. 정해진 테이블의 일반 SELECT raw 결과만 같은 콜백 안에서 재사용하며, 반환 자료를 매번 복사합니다. 함수·잠금·세션 값·복수 문장은 제외하고 캐시를 비웁니다. allowlist 밖의 일반 SELECT는 실행하되 기존 캐시를 지우지 않습니다. 이 분류는 저장소가 생성하는 SQL 범위에 적용하며 범용 SQL 보안 분석기가 아닙니다. 현재 권한·read/process 목적·시각·head 판단은 호출마다 실행합니다. 쓰기 snapshot과 다음 읽기 snapshot은 공유하지 않습니다.

실제 SQL/HTTP GREEN과 최종 타입·lint·format·통합 UI/브라우저 결과는 최종 실행 기록과 상위 인수인계를 따릅니다. 구형 불투명 가정의 단순 조회와 새 파생 GET의 target 요구 수준을 구분합니다. 기존 target 누락·권리 회수 반례를 유지하고 정상 UUID proof의 link 후 GET 회귀를 확인합니다. 인위적인 SQL RED로 표시하지 않습니다.

사용자가 승인한 16GiB 보존 상한과 352MiB 일반 실행 예약을 따릅니다. 기존 자료를 삭제하지 않았습니다. 실제 고객 연결·운영 DB·push·배포·자동 지급·계약 실행은 진행하지 않았습니다. 실제 PostgreSQL 동시 경쟁과 운영 검증은 후속 범위입니다.
