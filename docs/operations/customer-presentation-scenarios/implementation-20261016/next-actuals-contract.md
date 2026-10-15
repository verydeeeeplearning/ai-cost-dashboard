후속 구현과 실행 결과는 [실적 비교 구현 기록](actuals-implementation.md)과 source-checkpoint-07.json을 따릅니다. 아래는 구현 착수 전 조사 기록입니다.

# 다음 작업: 월간 후속 비교

2026-10-16 소스 확인입니다. 아직 G 전체의 실행 검증이 아닙니다. 시작점은 `source-checkpoint-06.json`이며 원래 전체 목표는 유지합니다.

- G01은 U01 9월, G02는 U02 9월, G03은 U05 9월, G04는 U06 8월의 기존 월간 묶음을 사용합니다. G05의 서로 다른 기간 비교에는 U07 8월·9월을 사용합니다. 원문·계획·실적·정정은 이미 `presentation-monthly-seed.ts`에 있습니다.
- 정상 후속 비교는 선택·실행 계획·적용 관측만으로 계산하지 않습니다. `decision-followup-comparison.ts`는 고정 적용 범위가 없으면 `APPLICATION_COVERAGE_UNFIXED`를 반환합니다. 이를 없애거나 임의 범위를 넣지 않습니다.
- `IngestDecisionFacts.ingestBatch`로 적용 사건을 저장한 뒤, `RecordDecisionApplicationCoverage`와 `/application-coverages/from-feed`를 사용합니다. feed 항목은 고정 선택·계획·관측·실제 저장 fact의 ID와 hash, 원문 권리와 같은 업무·모집단·cohort를 연결해야 합니다. 자체 입력의 native 근거도 보존합니다.
- `DrizzleEnterpriseObservationUnitOfWork`의 두 번째 인자에 `DecisionFollowupInfrastructureDependencies`를 전달해야 후속 비교·적용 범위 포트가 생깁니다. `createDecisionFollowupServices`와 `createDecisionFollowupRoutes`가 정상 명령입니다. src에서 test/support를 가져오지 않습니다.
- 저장 원천의 읽기·처리와 현재 정정 사슬은 `decision-application-coverage-source-reader.ts`와 `decision-followup-source-reader.ts`가 확인합니다. 비교를 저장한 뒤 현재 원문 권리와 이전 고정 결과도 재조회합니다.
- G03은 1,200,000원 원본과 1,100,000원 정정을 각각 참조하는 비교를 보존합니다. G04는 null 실적을 0으로 대체하지 않습니다. G05는 기간·모집단·시간대 불일치를 성공 비교로 바꾸지 않습니다.
- G06은 같은 사건의 사용 추정·청구 표현을 수입 미리보기에서 구분하고 올바른 표현을 선택하는 별도 작업입니다. 중복된 비용 원장을 만들어 합산한 뒤 결과만 고치지 않습니다.

원래 계획의 시각 규칙은 기록 시각·대상 기간·처리 시각을 구분하고 다음 기간 적용을 명시적으로 수행하는 것입니다. 월간 원문의 과거 계획 기준일은 `assumed_historical_input`이며 현재 플랫폼 등록 시각과 다릅니다. 과거 계획이 플랫폼에서 그때 고정됐다는 근거는 없습니다. 이를 표현·보고에서 사실로 승격하거나 인증·권리·감사 시각을 과거로 바꾸지 않습니다.

출발 코드의 정상 경로 예시는 `test/support/decision-followup-execution-fixture.ts`와 `decision-followup-sql.ts`입니다. fixture의 직접 초기화·정답·인증을 제품 코드로 복사하지 않고 호출 계약과 실제 판독 조건을 참고합니다. G의 새 구현·정상/실패/복구 증거는 다음 checkpoint에 추가합니다.
