# DWI-18 G02 고정 모델 조건부 대입

고정 평가의 API 비용 원천을 기존 순차 대입 산술에 연결합니다. 이는 관측된 실제 원인 분해가 아닙니다. 기준 모델의 고정 공개 단가와 처리량·모델 구성·재시도 조건으로 계산한 차이이며, 시작·종료 TCA와 미설명 잔차를 보존합니다. 캐시 근거는 현재 고정 모델에 없어 0으로 확정하지 않습니다.

기존 native model API 행이 있으면 저장 행의 모델·개정·공개 hash를 읽습니다. 정상 materializer가 기준 대안 행을 만들지 않는 MODEL_BASELINE_IS_REFERENCE_ONLY 정책은 유지합니다. 이 경우 같은 평가·fingerprint·안건·기준 대안에 고정한 모델을 명시적으로 읽고 현재 read 권리를 재확인합니다. 최신 모델·첫 번째 공개 가격을 임의로 선택하지 않습니다.

기간·서비스 개정·결과 정의·단위·모집단·수요량과 모델 수요 범위가 맞지 않으면 조건부 그룹을 공급하지 않습니다. 그룹 비교도 같은 고정 범위와 공개 원천에 한정합니다. 단가·token profile 변화와 확인하지 못한 비용 차이를 임의 요인에 배분하지 않습니다.

단위 검증 기록은 dwi18-model-driver-red-01, green-02와 dwi18-source-driver-unit-04/07입니다. 최신 baseline reference·범위 검사·화면 설명의 검증은 준비 중입니다. dwi18-reference-type-08은 저장 링크 검사 TEST_STORAGE_LINK로 명령 시작 전에 중단됐으며 제품 타입 검사 실패나 GREEN으로 기록하지 않습니다.

정상 SQL fixture 검증은 decision-model-api-driver-flow.test.ts에서 고정 계획 fixture 한 개로 준비했습니다. migration 0077 동결을 기다리며 실제 DB 시험은 아직 실행하지 않았습니다. 최종 완료와 API 동결은 정상 경로 검증 후 판정합니다.

## 최종 검증

- dwi18-reference-unit-15: 3개 파일, 18건 GREEN입니다.
- dwi18-reference-sql-green-12: 정상 planning fixture 1개에서 실제 G02 그룹 한 개가 공급됐습니다. 원래 TCA 시작·종료와 캐시 null을 보존했습니다. 시험 38.46초입니다.
- dwi18-reference-format-13/17과 lint-16이 통과했습니다.
- 전체 type-18에서 담당 소유 오류는 없습니다. 실행 시점의 다른 담당 historical-electricity-reference 테스트가 아직 없는 모듈을 참조해 전체 명령은 실패했습니다. 전체 타입 GREEN으로 기록하지 않습니다.

최신 fixture 타입 오류(type-10/14)는 정상 안건 scope와 fixed 모델 반환형으로 수정했습니다. 저장 경계 중단(type-08/09), 테스트 준비 오류와 제품 반례 RED를 구분하며, 기존 산술 엔진과 artifact를 수정하지 않았습니다. 구성 루트는 기존 sensitivity 권리 검사와 공개 입력 reader를 연결합니다.

## 정상 이전 평가 옵션과 receipt 검증

`dwi18-model-receipt-sql-green-22`는 같은 fixture 한 개에서 정상 안건 개정·automatic 평가 고정·모델 고정·UI status의 이전 평가 후보 선택·analysis job enqueue/run/read까지 연결했습니다. 저장 receipt에 실제 조건부 그룹 하나가 포함되며 cache null과 causalAttribution=false를 보존했습니다. 시험 55.68초입니다. 같은 평가 직접 비교만 확인한 앞선 SQL12와 증거 범위를 구분합니다.

추가 권리 결함은 모델 원천의 process 재인가 누락입니다. 모델 조건부 근거는 workflow/TCA 밖 공개·운영 원천도 소비하므로 ResolveDecisionAnalysisJob의 주 평가·비교 평가 모두 기존 requireFixedAccess에 read 또는 process 목적을 전달합니다. internal_report를 읽기·처리 대신 요구하지 않습니다. 모델 없는 기존 경로와 고정 hash·산술 artifact는 유지합니다. RED19(2실패/1기존 경로 PASS)→GREEN20(3건), format21·lint24가 통과했습니다.

전체 type23은 담당 오류가 없지만 실행 당시 root의 새 routing 테스트 RED 5건으로 전체 명령은 실패했습니다. 이후 전체 타입 통합은 root가 단독 실행합니다. source freeze 목록과 SHA는 결과 JSON에 있습니다.
