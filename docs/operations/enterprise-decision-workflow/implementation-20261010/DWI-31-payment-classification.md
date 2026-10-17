# DWI-31 초기 단계·자본 성격의 고정 지급 분류

2026-10-11 후속 구현입니다. 기존 D03의 초기·자본 지급 미확인을 근거가 있는 부분에서 계산하도록 보완했습니다. 초기 지급은 단계이며 자본 지급은 성격입니다. 같은 지급이 두 차원에 동시에 해당할 수 있으며 두 합계를 더해 전체 현금으로 표시하지 않습니다.

## 저장과 명시 선택

합성 구매 원천은 고정 계약 개정과 지급 사건 ID별로 초기·운영 단계, 자본·운영 성격, 고정 근거와 이유를 정상 POST로 저장합니다. 금액과 지급일은 HTTP 입력에서 받지 않습니다. 서버는 같은 평가의 대안 component에 고정한 계약과 사건을 확인합니다. 감가상각비나 원장 원가에서 지급액을 추정하지 않습니다.

`enterprise_payment_classifications`의 문서는 불변입니다. 조직·자료 모드·안건 개정·평가·지문·정책 버전·payload hash·작성자·시각·합성 의존을 보존합니다. 부모 분류 ID는 같은 문맥의 과거 문서만 참조합니다. 부모를 선택해 새 문서를 작성해도 이전 문서를 바꾸지 않으며 최신 head를 만들지 않습니다.

- POST `/decision-cases/:caseId/payment-classifications`: `dataMode`, `evaluationRunId`, `evaluationFingerprint`, `parentClassificationId`, `lines`를 받습니다. line에는 `contractRevisionId`, `cashEventId`, `phase`, `nature`, `evidence`, `reason`만 있습니다.
- GET 같은 경로: `dataMode`, `evaluationRunId`, `fingerprint`로 고정한 후보를 제공합니다. 후보에는 ID·제목·작성 시각·hash·행 수·합성 구분이 있습니다.
- GET `/payment-classifications/:classificationId?dataMode=demo`: 명시한 문서를 현재 권리로 다시 검사합니다.
- D03 review GET의 `paymentClassificationId`는 선택 사항입니다. 생략하면 후보가 있어도 초기·자본 지급은 미확인을 유지합니다. 옛 평가에 새 분류를 자동으로 주입하지 않습니다.

## 금액과 지원 범위

각 대안의 `paymentClassification`은 평가 기간 안에 있는 고정 `payment` 사건의 지출을 제공합니다. 원래 지급 상태와 근거 수준도 유지합니다. 환급·매각·순운영 현금은 이 지급 분류의 지원 범위에 포함하지 않으며 음수 운영 현금을 자본 지급으로 합성하지 않습니다. 지원 종류를 DTO에 명시합니다.

각 차원은 다른 차원과 독립적으로 완전성·확인 부분·미분류 사건을 제공합니다. 예를 들어 초기 단계가 미확인이어도 자본 성격이 고정되어 있으면 자본 지급은 계산할 수 있습니다. 분류가 미선택이거나 기간 안에 지급이 없으면 unknown이고 확인 부분 0원도 만들지 않습니다. 명시적으로 운영 성격인 지급만 있는 경우의 자본 지급 0원은 근거 있는 계산입니다. 다른 통화는 임의 환산하지 않고 미확인 사유를 표시합니다.

상위 초기·자본 지급은 같은 평가의 현재 선택 대안이 있을 때만 그 대안의 값입니다. 현재 선택이 없으면 `ALTERNATIVE_SELECTION_REQUIRED`로 남깁니다. 다른 대안의 지급을 더하거나 승인 한도·예산 배정액과 혼동하지 않습니다. 기존 계약 현금과 기간 원가·미지급 의무는 그대로 유지합니다.

## 권한과 무결성

새 저장에는 demo 모드, 저장 가능 설정, 현재 계약 변경 권한과 평가·근거 처리 권한이 필요합니다. 조회와 성공 재전송에서도 현재 조직·계약·원천 권리를 다시 검사합니다. 새 snapshot에서 현재 시각을 다시 받습니다. 저장·감사·성공 멱등 기록은 같은 트랜잭션입니다.

0074 migration은 문서의 UPDATE·DELETE를 금지합니다. DB에서도 payload·메타데이터 일치, 정확한 평가·지문, 고정 대안의 계약, 지원 지급 사건, 두 독립 차원, 중복 행과 같은 부모 문맥을 검사합니다. 기존 0073까지의 SQL과 snapshot, 순수 엔진·보관 artifact는 바꾸지 않았습니다.

## RED와 GREEN 증거

- [도메인 RED](native/dwi31-classification-scope-red-01.log): 다른 조직의 분류가 같은 계약 합계에 사용될 수 있는 반례를 확인했습니다. 분류와 조회 범위의 일치 검사를 추가했습니다.
- [단위 최종](native/dwi31-classification-unit-final-01.log): 3개 파일·10건이 통과했습니다. 독립 차원의 중첩, 부분 분류, 미선택·기간 밖의 근거 없는 0원 방지, 다른 통화와 다른 조직, 지급 외 현금 종류, 기존 검토 조회와 새 감사 action을 확인합니다.
- [실제 SQL·HTTP GREEN](native/dwi31-classification-sql-green-02.log): 정상 합성 API 저장 201, 멱등 원문과 감사 수 불변, 금액 입력 400, 평가 밖 지급 422, 후보·개별 조회와 명시 선택, 부분 문서와 부모 보존, 불변 UPDATE·DELETE 거부, 현재 조직 자격 회수 후 조회·재전송 404를 확인했습니다. 초기 400만원·자본 200만원은 중첩을 유지하며 기존 현금 610만원·기간 원가 305만원을 바꾸지 않습니다.
- [기존 D03 회귀](native/dwi31-classification-sql-green-01.log): 기존 `decision-review-view.test.ts`는 통과했습니다. 같은 실행의 신규 시험은 평가 밖 사건을 400으로 예상했으나 도메인 검증이 올바르게 422를 반환해 실패했습니다. 기대값을 422로 수정한 뒤 위 GREEN을 확인했습니다.
- [형식 최종](native/dwi31-classification-format-final-01.log)과 [변경 범위 lint](native/dwi31-classification-lint-01.log)를 통과했습니다. 최종 형식 이후 의미를 바꾸는 소스 수정은 없습니다.

표준 schema 생성에서는 0074 SQL·snapshot과 journal의 새 항목만 만들었습니다. 생성기의 새 `when`이 0073보다 작아 새 migration을 건너뛸 수 있는 문제를 발견했고 0074의 값을 이전 값 다음으로 조정했습니다. 생성 SQL의 self FK가 대상 unique index보다 먼저 실행되어 최초 통합 migration에서 42830이 발생했습니다. 0074 안의 생성 순서를 고친 후 실제 SQL migration과 조회·저장 시험을 통과했습니다. 실패 증거는 보존합니다.

합성 feed 재사용 함수는 `test/support/payment-classification-feed.ts`의 `recordSyntheticPaymentClassification(f)`입니다. `createDecisionReviewCashFixture()`가 만든 계약·고정 평가에 대해 실제 factory POST를 사용합니다. 사용자가 분류 행을 반복 입력하는 폼은 만들지 않습니다.

## 적용 범위와 남은 확인

사용자가 확대 승인한 저장 상한 16GiB와 기존 자료 보존 규칙을 따랐습니다. 최신 schema 비교·전체 타입과 품질 명령·브라우저·실제 Next와 Clerk 검증은 통합 담당의 증거와 함께 판정합니다. 이 기록만으로 DWI-31 전체나 전체 제품을 완료로 표시하지 않습니다. 실제 고객 원천 연동·고객 검증·운영 migration·push·배포는 수행하지 않았습니다. 한 평가의 후보는 현재 99개까지 제공하며 더 큰 목록은 별도 페이지 처리가 필요합니다.
