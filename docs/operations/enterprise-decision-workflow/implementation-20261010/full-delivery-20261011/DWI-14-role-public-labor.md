# DWI14 역할별 공개 임금 적용

고정 운영 자료의 검토·채택 후 조정·대체 수행·운영 공수를 명시된 역할에 귀속합니다. 단계 이름이나 임금 비율로 역할을 추정하지 않습니다. 합성 기업의 역할 정책은 정상 E02 수집·권리 검토·근거 저장 명령으로 고정하며, 화면은 이 근거를 확인하고 공개 임금 참조를 선택합니다. 사용자가 역할별 시간이나 금액을 다시 입력하지 않습니다.

`decision-analysis-model/3`과 `decision-model-costs/3`은 역할별 임금 근거와 공수 구성을 보존합니다. 같은 공수 구성은 한 역할에만 귀속하며, 역할 비용을 합산한 인건비 원장 행은 하나입니다. 미분류 공수와 사용자 부담은 미확인으로 남깁니다. 전국 전체 직무 평균을 특정 역할의 실제 급여나 현금 절감으로 표시하지 않습니다.

역할 준비 POST는 고정 평가의 원가 원장에 연결된 모델에서 운영 개정·해시·기간을 찾습니다. 요청 본문은 `dataMode`와 `evaluationFingerprint`만 받습니다. 명시한 평가와 운영 자료의 현재 권리, 보존 상태, 원문 해시를 같은 transaction에서 확인합니다. GET은 근거를 생성하지 않습니다. 공통 읽기 포트의 stateless 역할 reader는 D04와 보고 조회에도 동일한 근거 검증을 적용합니다.

기존 모델1·2와 단일 역할 적용은 보존합니다. 변경 전 분석 `f999b2b8…`, TCA `44ec57a6…`, legacy projection `475de534…`의 실행 archive를 먼저 추가했습니다. 새 분석 artifact는 `e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83`입니다. 0077은 새 역할 문서·원장의 검증 함수와 분기만 추가하며 0000~0076 SQL과 기존 snapshot을 수정하지 않습니다.

검증 기록은 다음과 같습니다.

- `dwi14-role-labor-unit-red-01`: 새 계산 모듈이 없어 실패했습니다.
- `dwi14-role-labor-final-unit-01`: 중복·미선언 역할·미분류 공수와 역할 선택 화면을 포함해 3파일 14건이 통과했습니다.
- `dwi14-role-labor-final-type-01`, `dwi14-role-labor-arch-01`: 타입과 계층 검사가 통과했습니다.
- `dwi14-role-labor-model2-regression-01`: 기존 단일 역할의 공개 임금 적용·native 원장·새 평가·권리 회수 2건이 통과했습니다.
- `dwi14-role-labor-sql-green-05`: 정상 합성 운영 자료→정상 E02 역할 근거→모델3→native source3 원장→새 평가가 통과했습니다. 고정 해시 변조를 거절하고 감사 기록을 늘리지 않으며, 고정 재조회도 쓰기를 하지 않습니다. 사용자 부담 미확인과 원래 모델·평가를 보존합니다.
- `dwi14-role-labor-final-artifacts-01`: 새 분석 artifact와 기존 분석 archive 검사가 통과했습니다.
- `dwi14-role-labor-final-tca-artifacts-01`: TCA·legacy의 새 artifact와 과거 archive 검사가 통과했습니다. 변경 파일 lint·format 검사도 통과했습니다.
- 마지막 fixture 정리 후 `dwi14-role-labor-final-type-02`는 타입 진단 없이 저장 guard의 `TEST_STORAGE_LINK` 감지로 중단됐습니다. 이전 타입 검사는 통과했으며, 병렬 시험의 임시 링크가 정리된 뒤 최종 타입 검사를 다시 수행해야 합니다. guard를 완화하거나 기존 자료를 삭제하지 않았습니다.

실제 고객 공수·급여 연결과 고객 검증을 완료했다는 의미는 아닙니다. 공개 임금 원문과 권리 근거는 기존 고정 공개 자료를 사용합니다.
