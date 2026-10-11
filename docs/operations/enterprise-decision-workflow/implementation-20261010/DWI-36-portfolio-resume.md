# DWI-36 투자 조합 조회·화면 재개 기록

2026-10-11 사용자의 구현 재개 지시에 따라 중단 상태의 투자 조합 조회를 실제 Next 페이지에 연결했습니다. 작업 위치는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`이며, 시작 커밋은 `e859ab53`입니다. 원본 폴더의 정적 시연과 이 통합 구현은 서로 다른 실행 대상입니다.

## 변경 범위

- 저장 평가 조회는 `GET /api/organizations/:organizationId/enterprise/views/portfolios/:portfolioId`를 사용합니다. 목록과 명시적으로 지정한 평가·비교, 현재 선택·승인·예산 대사를 함께 조회합니다. Next API와 구성 루트 연결은 통합 담당자가 관리합니다.
- 제품 진입 주소는 `/enterprise/:organizationId/portfolios/:portfolioId/decision?dataMode=demo`입니다. 기존 UUID 조합 주소에서 `dataMode=demo`를 지정하면 같은 조합의 새 검토 주소로 이동합니다. 브라우저의 PF-Q4 시연 주소는 기존 시연을 계속 사용합니다.
- 평가와 비교는 ID와 지문을 함께 URL에 보존합니다. 최신 평가를 자동으로 선택하지 않습니다. 잘못된 ID·지문, 중복 query, 평가 없는 비교는 거부합니다. 저장 목록의 다음 페이지에서도 현재 고정 선택을 유지합니다.
- 조회 문맥은 session·actor·조직·권한을 포함합니다. 문맥이 바뀌면 조회를 다시 시작하고 이전 응답을 버립니다. 권리 확인에 실패하면 금액과 열린 근거를 지웁니다. 서버는 목록·고정 평가·연결 원천을 확인하고 응답 직전에 현재 권리를 다시 검사합니다.
- 원가, 현재 조합 선택, 한도 승인, 예산 배정과 지급을 구분합니다. 전체 미확인과 확인된 부분 원가를 나누며, 조합 적합을 최적 투자·실현 ROI·기술 SLO로 표시하지 않습니다.
- 고정 조합의 통화와 비용 기준별 비교 문맥을 표시합니다. 서로 다른 비용 기준을 합산하지 않습니다. 고정 제약은 자원명·제약 종류·선택 대안의 조건으로 설명하며, 비교 제한도 한국어로 표시합니다. 원문 ID·사유 코드·지문은 근거 drawer에 보존합니다.
- HTTP fixture의 멱등 transaction을 실제 Enterprise unit of work로 연결했습니다. 화면 fixture는 명시적인 v2 문서를 사용합니다. 타입 단언으로 billing transaction을 숨기거나 계산 엔진을 바꾸지 않았습니다.

## 검증과 남은 경계

신규 페이지와 인증 문맥, URL 복원·선택 해제, 목록 pagination, 기존 주소 연결 시험을 추가했습니다. 중단된 공개 원천 읽기권 철회 시험을 포함한 [review-portfolio-view-resume-01 로그](native/review-portfolio-view-resume-01.log)는 **8개 파일·32건 통과, exit 0**입니다. worker 1개로 순서대로 실행했습니다. [실행 결과](native/review-portfolio-view-resume-01-result.json)의 postflight 사용량은 8,055,076,364바이트이며 8GiB 상한을 지켰습니다. 소유 파일의 [format 실행](native/portfolio-resume-format-01.log)도 통과했습니다. 전체 타입·구성 루트·다른 작업과의 통합 검증은 통합 담당자의 최종 기록을 기준으로 합니다. 이 제한된 시험으로 DWI-36 전체 완료를 선언하지 않습니다.

실제 고객 연결은 계속 보류합니다. 로그인 설정이 없으면 저장 공간 안내를 표시합니다. 실제 PostgreSQL 동시성, 실제 Clerk 계정·브라우저 여정, 운영 migration과 배포를 이번 변경으로 완료했다고 기록하지 않습니다. 새 실행 의존성, 엔진·보관 artifact·migration 0072 변경은 없습니다.

후속 표현 검증은 [portfolio-label-dom-02](native/portfolio-label-dom-02.log)의 **3개 파일·18건 통과**입니다. 현금·기간 원가 문맥의 기존 동작과 여러 비용 기준 문맥, 한국어 제약·비교 안내와 근거 원문 보존을 확인했습니다. [최종 format](native/portfolio-label-format-02.log)도 통과했습니다.

브라우저 검증은 격리한 SQL fixture 두 개와 실제 제품 HTTP route·React를 연결한 로컬 harness를 사용합니다. [v1 서버 결과](native/review-portfolio-browser/server-final.json)는 검토 요청 저장·대체·완료와 투자 조합 조회의 실제 요청·응답, SQL 건수를 보존합니다. 보호 서버 3192·3193은 변경하지 않았습니다. v2는 빌드 자료만 보존하며 실행하지 않았습니다. 최종 UI의 v3는 `native/review-portfolio-browser-v3/`에 따로 저장했습니다. 이 harness는 합성 session을 사용하며 Next·Clerk 실행의 증거가 아닙니다. 최종 화면 수용 결과는 통합 담당자가 확인한 기록을 기준으로 합니다.
