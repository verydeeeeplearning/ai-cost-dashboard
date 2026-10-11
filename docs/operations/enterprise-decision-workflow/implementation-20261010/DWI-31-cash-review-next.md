# DWI-31 고정 검토와 현금 일정 조회

2026-10-11 후속 구현입니다. D03의 조회는 `caseId`, `dataMode`, `evaluationRunId`, `fingerprint`를 받습니다. 최신 평가를 임의로 선택하지 않으며 GET에서 평가·검토·선택·투자 승인·예산 사건을 저장하지 않습니다. 저장된 고정 평가를 현재 조직·원천 권한으로 다시 검사합니다.

## 제공하는 자료

`DecisionReviewView`는 같은 평가의 안건 개정·대안·현재 선택·검토 요청과 관련 투자 평가를 제공합니다. workflow 평가에는 기존 `DecisionWorkspaceDto`를 포함합니다. 계약만 있는 구형 고정 평가의 workspace는 `null`입니다. 투자 조합은 고정 `choice.caseRevisionId`, `evaluationRunId`, 지문이 모두 일치하는 평가만 연결합니다. 현재 선택·승인·예산 연결과 원가를 구분하는 기존 투자 reader를 같은 snapshot에서 재사용합니다.

G06의 계약 포함 여부는 각 대안의 component에 저장한 고정 계약 target을 따릅니다. 안건의 target 목록은 적용 범위이며 대안별 지급 포함 목록으로 사용하지 않습니다. 계약 개정에 저장한 지급 사건·인식 정책에서 기존 현금·전환 함수를 호출합니다. 연간 원가를 임의로 나누거나 지급과 기간 원가·잔여 의무를 더하지 않습니다. 비교 시점은 고정 평가의 작성 시각입니다. 현재 시각은 원천 권리 검사에 별도로 사용합니다.

workflow 자료에는 TCA 평가의 고정 원장과 원래 인식 결과를 제공합니다. 원장 ID·hash와 TCA 지문을 대사하며 현금 날짜·서비스 기간·인식 기준·원래 포함 관계를 보존합니다. 계약이 없으면 현금 일정이 없다는 사유를 표시합니다. 초기 지급 분류와 자본 지급 일정이 고정되지 않았으면 unknown으로 표시합니다. 이를 0원이나 자본 비용 완료로 바꾸지 않습니다.

서버 actions는 선택·검토 요청·투자 선택·투자 승인·예산 연결을 구분합니다. 선택 권한으로 승인 권한을 만들지 않습니다. 현재 안건 개정과 저장 가능 설정·현재 processing 권리를 검사합니다. 투자 승인에는 같은 투자 평가의 현재 선택이 필요합니다. 예산 연결의 기준안 선택 목록은 아직 없으므로 `EXPLICIT_AUTHORIZATION_AND_BASELINE_REQUIRED`를 반환합니다. 다른 mutation의 개정·양수 한도·예산 검사는 해당 기존 명령에서 다시 수행합니다.

## 검증

한국어 문장은 `korean-plain-writing` 기준으로 작성하고 의미 보존을 검토했습니다.

- [의미 있는 SQL RED](native/dwi31-cash-review-sql-target-red-01.log): 안건 범위의 모든 계약을 유지 대안에 포함하면 유지 현금 300만원이 610만원으로 변하는 반례입니다.
- [SQL GREEN](native/dwi31-cash-review-sql-target-green-01.log): 각 대안의 고정 component만 포함하도록 수정한 결과입니다. 전환 현금 610만원·기간 원가 305만원·미지급 의무 610만원을 별도로 확인합니다. 같은 GET 재조회·쓰기 카운트 불변·잘못된 지문 409·중복 query 400도 확인합니다.
- [단위시험](native/dwi31-cash-review-unit-final-01.log): 고정 현금·원가·의무, 선택 권한과 승인 권한의 차이, 지문 불일치와 원천 권리 회수, 추가 조회 뒤 마지막 snapshot에서 시각을 다시 받는 만료 검사를 확인합니다.
- 기존 투자 reader 회귀는 [최종 SQL 1차](native/dwi31-cash-review-sql-final-01.log)의 2개 파일·6건이 통과했습니다. 같은 실행의 신규 시험은 조직 자격 회수 후 응답을 403으로 예상했으나 실제 격리 정책이 404를 반환하여 실패했습니다. 기대값을 404로 수정했습니다.
- [최종 SQL 2차](native/dwi31-cash-review-sql-final-02.log)는 신규 시험 1건을 통과했습니다. 위 계약·GET 검사에 더해 workflow의 같은 workspace 지문·고정 TCA 원장 제공·계약 일정 부족의 명시적 사유, 조직 자격 회수 후 404와 쓰기 카운트 불변을 확인합니다. 실행 종료 코드는 0이며 21.48초입니다.

초기 단위 RED와 SQL fixture 준비 실패는 기능 반례의 RED로 집계하지 않습니다. 첫 단위시험에는 현금 반환형·기대값 오류가 있었고, SQL fixture에는 계약 기간보다 긴 인식 기간과 안건 target 밖 component를 넣은 오류가 있었습니다. 기록은 보존합니다.

재사용할 양수 합성 fixture는 `test/support/decision-review-cash.ts`의 `createDecisionReviewCashFixture()`입니다. 실제 격리 SQL에 두 계약·고정 인식 정책·대안 평가를 저장합니다. 외부 고객 계약이나 지급을 주장하지 않으며 모두 가정과 합성 근거입니다.

## 남은 범위

DWI-31 전체 완료로 표시하지 않습니다. 초기·자본 지급 분류, 승인된 baseline 선택 목록과 예산 연결 폼, 계약 없이 원장만 있는 G06의 지급 일정, 동일 기준 원장과 계약 현금의 완전한 대사, 실제 Next·Clerk·고객 데이터와 운영 환경의 검증은 남았습니다. 관련 투자 검색은 현재 조직의 100개 저장 평가까지 조회하며 다음 페이지가 있으면 `RELATED_INVESTMENT_LIST_LIMIT`로 제한합니다. 순수 계산 엔진·보관 artifact·migration·운영 DB·환경 설정·push·배포는 변경하지 않았습니다.
