# DWI-19 고정 자동 원천의 기준안 품질

2026-10-11 기록입니다. 고객 자료는 합성 시연으로 구현합니다. 이 기록은 G04에 연결할 기준안 품질 조회와 계산의 작업 범위입니다. 기존 G04 그래프, 고정 workflow 문서와 비용·성과 순수 엔진은 변경하지 않았습니다.

## 계산과 표시 계약

`deriveDecisionServiceQuality`는 고정 outcome 원천의 `jointPassedCount / (eligibleCount - missingCount)`를 계산합니다. 기존 `assertEnterpriseMeasurement`의 정수 건수·공동 건수 검증과 고정 정의·요건 검증을 재사용합니다. 원래 모집단, 대상, 누락, 완료, 공동 통과 건수와 계산 분모를 보존합니다. Decimal의 결과 문자열과 원래 건수를 함께 반환하므로 표시 반올림과 원값을 구분할 수 있습니다.

이 값은 측정한 부분의 공동 품질·SLO 통과율입니다. 표본 1,000건에서 얻은 비율을 전체 업무의 완료 성과로 바꾸지 않습니다. 기존 `summarizeOutcomeMeasurements`가 요구하는 전체 모집단·닫힌 코호트 자료를 임의로 만들지 않으며, `populationOutcome`과 `constraintAssessment`는 `not_derived`로 유지합니다. 기준안만 원천이 있으면 다른 대안에 수치를 복제하지 않습니다. 공개 벤치마크나 사용자 가정도 고객 품질로 바꾸지 않습니다.

서버가 명시한 `{definitionKey, definitionRevisionId, requirementRevisionId, policyVersion}` binding을 입력과 결과 manifest에 보존합니다. 고정 workflow의 정의·요건 개정과 일치해야 합니다. 고정 ID가 없으면 최신 정의를 조회하지 않고 미확인으로 반환합니다. 기간·업무·모집단·원천 정의 이름도 일치해야 합니다.

`direct_joint`가 없거나 분모가 0이면 미확인입니다. 주변 품질·SLO 비율을 곱하지 않습니다. 겹치는 원천, 미해결·취소 사슬, 분할 배부, 매핑이나 원천 hash 불일치도 미확인입니다. 누락을 제외한 측정 부분을 계산하는 경우에는 부분 측정이라는 이유를 남깁니다. 합성 원천은 `assumed`와 합성 의존으로 표시합니다.

원천이 정의·모집단·필수 건수 필드를 미확인으로 선언했다면 값 문자열이 있어도 계산하지 않습니다. 알려진 `missingCount`와 아직 측정하지 못한 요청은 구분합니다. 계획 fixture는 알려진 누락 1,000건을 보존하고, 측정하지 못한 요청의 범위를 별도 표시합니다.

## 실제 조회 경로

`HydrateDecisionServiceQuality.execute(context, {scope, caseId, evaluationRunId}, binding)`은 저장한 workflow의 기준안 TCA, 비용 장부와 전체 입력 snapshot을 조회합니다. 전체 의존 fact와 사슬 개정을 고정 키로 읽고 hash·ID를 확인합니다. 이후 정정 원천을 최신값으로 대체하지 않습니다. 고정 매핑을 다시 해석하고, snapshot 전체 자료의 현재 읽기 권리와 정의·요건의 읽기 권리를 확인합니다.

응답 전에 별도 읽기 snapshot에서 같은 조회와 현재 권한 검사를 반복합니다. 결과나 고정 근거가 달라지면 반환을 거부합니다. 원문, snapshot, 평가, 장부를 저장하거나 수정하지 않습니다.

반환값은 `{result, fixedSources, persisted:false}`입니다. `fixedSources`는 workflow/TCA fingerprint, 장부 hash, 정의·요건 hash를 포함합니다. `result.manifest`는 명시 binding, 업무 개정, 기간, 전체 입력 snapshot hash와 outcome fact의 고정 참조를 포함합니다.

## 검증과 남은 연결

- `dwi19-quality-red-01`은 초기 7개 시험이 통과한 기록입니다. 실패 확인으로 세지 않습니다.
- `dwi19-quality-red-02`는 미해결 품질 사슬을 제외하고 0.93을 확정하는 실패 1건을 확인했습니다. 이후 outcome 종류를 가진 모든 고정 사슬을 검사하도록 수정했습니다.
- `dwi19-quality-green-02`는 단위 11개와 실제 로컬 SQL fixture 조회 3개, 총 14개를 통과했습니다. 표본 계산, 주변치 금지, 정의 누락·불일치, 겹침, 0과 미확인, 누락 분모, 권한회수와 조직·모드 격리를 확인했습니다.
- `dwi19-quality-owned-lint`는 경고 0으로 통과했습니다. 최종 `dwi19-quality-green-03`도 14개 시험을 통과했고, `dwi19-quality-final-lint`도 경고 0으로 통과했습니다.
- `dwi19-quality-owned-types`에는 reader의 service 대상 narrowing 오류가 있었고 수정했습니다. 동시에 다른 agent 소유의 sensitivity capacity 타입 오류가 있었습니다. 전체 타입·아키텍처 검사는 root 최종 통합 검증에서 확인합니다.
- `dwi19-quality-partial-red-01`은 실제 snapshot의 `PARTIAL_FACT` 표시를 일괄 차단해 알려진 관측 분모의 비율도 미확인으로 만든 실패를 확인했습니다. 이 표시만 허용하고 다른 범위·매핑·사슬 문제는 계속 차단합니다.
- `dwi19-quality-planning-green-11`은 단위 11개, 품질 SQL 4개와 기존 비용 SQL 6개, 총 21개를 순차 실행하여 통과했습니다. 새 계획 fixture의 실제 모델 고정 POST와 기준안 품질 0.93, 원천 정정 후 고정값·manifest 불변, 숫자 조회 후 권한회수 거부를 확인했습니다.
- 최종 `dwi19-quality-final-owned-lint-02`는 경고 0으로 통과했습니다. root도 통합 타입·린트 통과를 확인했습니다. 전체 작업의 마지막 회귀 결과는 root의 통합 기록에서 확인합니다.
- 마지막 `dwi19-quality-denominator-red-01`은 대상·누락 건수를 원천이 미확인으로 선언했는데도 분모로 사용하는 실패 2건을 확인했습니다. 이를 차단한 `dwi19-quality-denominator-green-01`은 3개 파일 23개 시험을 통과했습니다. `dwi19-quality-denominator-lint-01`도 경고 0으로 통과했습니다.

## 계획 fixture 연결

`createDecisionPlanningBrowserFixture()`는 기존 fixture 호출을 유지하면서 기준안·API 대안·GPU 미확인 대안을 만듭니다. `ServiceOutcomes.save`로 실제 정의·요건 개정을 저장하고 case에 고정합니다. 명시 binding은 이 시험에서 생성한 UUID를 대상으로만 만듭니다. 정의의 이름·설명에서 외부 key를 추론하지 않으며, 임의 고객 정의에 이 정책을 적용하지 않습니다.

자동 합성 outcome 원천은 대상 100,000건, 누락 1,000건, 공동 통과 92,070건입니다. 관측 부분의 분모 99,000건으로 나눈 비율은 0.93입니다. `synthetic_sample`과 부분 측정 표시를 보존합니다. 기존 청구 부분의 관측·추정 비용과 품질 분모를 섞지 않습니다.

두 운영 모델은 기존 `EnterpriseOperations.save`로 저장합니다. 공수·추가 고정비는 private 합성 원문, 권리, 캡처와 업무 적용 근거를 저장해 고정합니다. 운영 단가에도 실제 공개 Flash/Flash Lite 단가와 고정 ECB 환율로 환산한 KRW/백만 토큰을 저장합니다. G05의 같은 가격과 일치함을 확인했으며, 미확인 가격을 0으로 저장하지 않습니다.

공개 원천은 `preparePublishedPublicEconomicSources`와 기존 출처·권리·available 명령을 거쳐 실제 DB의 `price_publisher` 권한으로 등록합니다. 모델 고정은 `analysis-models` POST를 호출하고 실제 SQL 저장 결과를 읽습니다. 범위는 월 업무량 50,000~200,000건, 배율 1, 공개 자료의 `snapshot_reference` 가정입니다. GPU 대안의 운영 모델·가격은 미확인으로 유지합니다.

정식 0033 운영 migration과 0066 모델 migration을 사용합니다. 운영 문서 DDL을 대신 실행하지 않습니다. 공통 UoW와 운영 저장소에 같은 고정 시험 시계를 주입하여 권리 확인보다 이른 시각으로 평가하지 않습니다. 권리 검사를 완화하지 않았습니다. 작업 중 발견한 모델 정책의 통계 전용 필드와 SQL manifest/FK 문제는 모델 담당자가 수정했으며, 이 파일에서 순수 엔진을 변경하지 않았습니다.

기존 실제 SQL fixture는 고정 정의·요건 ID가 없는 안건이므로 품질 미확인도 검증합니다. 새 계획 fixture는 시험 전용 factory이며 제품 bootstrap 완료를 뜻하지 않습니다. D02의 품질 자동 연결은 이번 범위에서 보류합니다. 품질 API·mapper·화면 연결, 브라우저 확인, 전체 업무 성과 판정과 고객 실측 검증은 이 기록의 완료 범위에 포함하지 않습니다.

root는 고정 모델 API·G05 실제 SQL·Desktop 화면 흐름을 별도로 확인했습니다. 이는 품질 화면 연결의 검증을 뜻하지 않습니다. 390px viewport 요청에도 도구의 실제 너비가 1280px로 유지되어 모바일 실측은 미완료입니다.

## 소유 파일

- `src/application/enterprise/dtos/decision-service-quality.ts`
- `src/application/enterprise/derive-decision-service-quality.ts`
- `src/application/enterprise/use-cases/hydrate-decision-service-quality.ts`
- `test/unit/application/enterprise/decision-service-quality.test.ts`
- `test/integration/application/enterprise/hydrate-decision-service-quality.test.ts`
- `test/support/decision-workspace-browser-fixture.ts`의 호환 가능한 계획 옵션과 새 factory
- 이 문서와 `DWI-19-service-quality/result.json`

미검증: D02 품질 자동 연결과 화면 확인, 전체 고객 성과 판정입니다. 실제 고객 자료·운영 DB·고객 API·비밀 파일은 사용하지 않았습니다.
