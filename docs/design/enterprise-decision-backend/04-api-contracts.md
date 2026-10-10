# API와 화면 응답 계약

[전체 설계](../DESIGN_enterprise-decision-backend.md)의 HTTP 설계입니다. 아래에서 **기존**은 현재 코드에서 확인한 경로이고 **신규 제안**은 아직 구현하지 않은 경로입니다. 기존 strict body에 새 필드를 임의 추가하지 않습니다. 새 화면 응답은 기존 평가·원장 저장 형식과 별도 버전으로 관리합니다.

## 1 공통 규칙

API 공통 경로는 `/api/organizations/{organizationId}/enterprise`입니다. 신규 화면 조회는 `/views` 아래에 둡니다. 인증 actor와 현재 membership을 서버에서 확인하고 조직·자료 모드·부모 자원 범위를 검사합니다. `dataMode`는 조회 query 또는 기존 명령 body에 명시합니다. 실제 고객 진입은 보류 정책에 따라 계속 제한합니다.

조회 GET은 도메인 자료를 변경하지 않습니다. 사용자 명령과 비동기 계산 요청은 명시적인 POST입니다. 기존 미리보기는 POST 기반 명령 wrapper이므로 기존 감사·멱등 계약을 보존합니다. 신규 GET으로 옮겨 같은 부작용을 숨기지 않습니다.

금액·수량은 Decimal 문자열, 시각은 ISO, 시간대는 IANA, 영속 ID는 기존 UUID 계약을 따릅니다. 문자열 길이·배열 수·기간·분석 지점 수는 서버에서 제한합니다. 중복 query, 미등록 필드, 임의 수식·원천 URL·SQL·엔진 이름은 받지 않습니다.

## 2 조회 API 목록

모든 아래 경로는 신규 제안입니다. 신규 DTO는 조직 ID를 다시 요청받기 위한 것이 아니라 조회 문맥 검증과 표시를 위한 것입니다.

| Method와 경로 | 입력 | 반환 |
| --- | --- | --- |
| GET `/views/decision-home` | dataMode, period, service scope, assignment, work kind, limit, cursor | 현황·변화 그래프, 안건, 다음 행동, 최신성 |
| GET `/views/decision-cases/{caseId}` | dataMode, evaluationId 또는 현재 head 선택 | 결정 질문, 비교 기준, 대안, G01~G05, 필요한 확인 |
| GET `/views/decision-cases/{caseId}/review` | dataMode, evaluationId, reviewRequestId 선택 | 고정 검토 요약, G06, 선택·승인·예산 상태 |
| GET `/views/decision-cases/{caseId}/follow-up` | dataMode, decisionRecordId, 관측 기간 | 실행 계획·증거·관측·G07·후속 작업 |
| GET `/views/portfolios/{portfolioId}` | dataMode, evaluationId 또는 현재 개정 | 선택 조합, G08·G09, 공유 원천·제약 |
| GET `/views/commercial-plans/{planId}` | dataMode, 고정 개정 | 상품 조건·원가·매출, G10, 적용 제한 |
| GET `/views/decision-cases/{caseId}/graphs/{graphId}/details` | dataMode, evaluationId, 허용된 point/series 키 | 선택 요소의 계산·원천·조건·현재 접근 상태 |
| GET `/analysis-jobs/{jobId}` | dataMode | queued/running/completed/failed/cancelled, 결과 참조, 안전한 오류 |

화면 첫 조회는 필요한 요약을 한 번에 반환합니다. 모든 원천 행·전체 과거 평가를 함께 보내지 않습니다. 원장·근거 상세는 고정 참조로 지연 조회합니다. 내부에서 기존 use-case를 직접 조합하며 같은 서버의 HTTP API를 연쇄 호출하지 않습니다.

목록 기본 limit은 기존 패턴에 맞춘 20, 최대 99를 제안합니다. cursor에는 조직·mode·필터 hash·정렬 정책·조회 기준·마지막 키를 묶고 위변조를 검증합니다. 권한 변경 후 cursor를 그대로 사용해도 현재 접근을 다시 검사합니다. 자료 head 변화로 목록이 불안정하면 명시적인 새로고침과 새 cursor를 제공합니다.

## 3 화면 응답 공통 필드

| 필드 | 형식과 의미 |
| --- | --- |
| format, version | `ai-cost-dashboard/decision-view`, 정수 1 제안 |
| viewKind | home/workspace/review/follow_up/portfolio/commercial |
| context | organizationId, dataMode, service/case/evaluation 참조 |
| comparisonScope | 기간·시간대·통화·인식 기준·결과 단위·모집단·조건 개정 |
| basis | draft/live/frozen 구분, 원천 개정, manifest·엔진·정책 참조 |
| freshness | generatedAt, 원천별 dataThrough·collectedAt·상태·영향 |
| availability | ready/partial/unavailable/restricted. 지연 여부와 별개 |
| syntheticDependency | 직접 또는 간접 합성 입력 의존 |
| summary | 권한 내에서 허용된 판단 요약과 제한 |
| charts | 버전 있는 그래프 payload. 공통 단위와 상태 포함 |
| evidenceNeeds | 질문·필드·담당·영향·확인 방법과 접근 가능한 근거 |
| actions | 허용된 action, 대상, 필요 조건. 최종 실행은 다시 권한 검사 |
| notices | 누락·범위 불일치·정정·오래된 자료·재계산 상태 |
| requestId | 운영 추적용. 비밀이나 원문을 포함하지 않음 |

각 지표는 `state=known/estimated/unknown/not_applicable/restricted`, `value`, `unit`, `currency`, `recognitionBasis`, `knownPartial`, `reasonCode`, `range`, `sourceRefs`를 필요에 따라 갖는 discriminated union으로 정의합니다. 기존 `CostValue`의 calculated/unknown/not_applicable에서 새 view 상태로 명시 변환합니다. view의 estimated는 비용 값이 있다는 사실과 추정 provenance를 조합한 표시 상태이며 기존 저장 enum 변경이 아닙니다.

`unknown`은 value=null과 reasonCode가 필요합니다. knownPartial은 확인 가능한 부분합이 있을 때만 반환합니다. `restricted`에는 금액·범위·차액·순위·원천 세부값을 넣지 않습니다. 범위 정보로 원문 금액을 역산할 수 있는 경우 요약도 함께 제한합니다.

## 4 안건 검토 응답 예시

다음은 신규 view의 축약 예시입니다. 생략한 선택 필드는 없어도 되는 필드이며 `...` 같은 비정상 JSON 표기는 사용하지 않습니다. ID와 금액은 합성 예시입니다. 실제 hash 검증·서명·권한을 대체하는 실행용 fixture가 아닙니다.

```json
{
  "format": "ai-cost-dashboard/decision-view",
  "version": 1,
  "viewKind": "workspace",
  "context": {
    "organizationId": "10000000-0000-4000-8000-000000000001",
    "dataMode": "demo",
    "caseId": "10000000-0000-4000-8000-000000000101",
    "caseRevisionId": "10000000-0000-4000-8000-000000000102",
    "evaluationId": "10000000-0000-4000-8000-000000000103"
  },
  "comparisonScope": {
    "period": {
      "start": "2026-10-01T00:00:00+09:00",
      "end": "2029-10-01T00:00:00+09:00",
      "timeZone": "Asia/Seoul"
    },
    "currency": "KRW",
    "recognitionBasis": "cash",
    "quantityUnit": "request",
    "populationId": "synthetic-cs-general-v1"
  },
  "basis": { "state": "frozen", "scenarioSetId": "synthetic-cost-oracle-v1" },
  "availability": "partial",
  "syntheticDependency": true,
  "summary": {
    "question": "상담 AI의 운영 방식을 바꿀 것인가",
    "allowedConclusions": ["cost_comparison"],
    "limitations": ["자체 GPU의 업무 품질이 미확인입니다."]
  },
  "charts": [
    {
      "id": "G03",
      "kind": "alternative_cost_range",
      "unit": "KRW",
      "recognitionBasis": "cash",
      "rangeKind": "scenario_range",
      "series": [
        { "id": "current", "label": "현행 API", "base": "396000000", "low": "360000000", "high": "432000000" },
        { "id": "optimized", "label": "API 구성 개선", "base": "305400000", "low": "269400000", "high": "359400000" },
        { "id": "gpu", "label": "자체 GPU", "base": "340400000", "low": "285800000", "high": "413000000" }
      ]
    }
  ],
  "evidenceNeeds": [
    {
      "key": "gpu-business-quality",
      "question": "자체 GPU 대안이 같은 상담 품질 기준을 만족하는가",
      "status": "unknown",
      "ownerRole": "업무 품질 책임자",
      "blockedConclusions": ["quality_pass", "unconditional_selection"],
      "nextAction": "define_validation_plan"
    }
  ],
  "actions": [{ "id": "compare_alternatives", "allowed": true }],
  "notices": [{ "code": "SYNTHETIC_EXAMPLE", "message": "설계 검토용 합성 자료입니다." }],
  "requestId": "example-view-001"
}
```

실제 contract_ready 단계에는 모든 series를 `alternativeRevisionId`와 연결하고 공통 sourceRefs·정책·freshness 필드를 채웁니다. 예시의 current/optimized/gpu는 그래프의 안정된 표시 키이며 영속 대안 UUID를 대체하지 않습니다. 정식 응답에서 허용 결론은 비교 대상별로 판정하고 전체 안건의 요약은 그 범위를 설명합니다.

## 5 기존 명령과 호환

다음 경로와 핵심 body는 현재 [enterprise-decisions-api.ts](../../../src/infrastructure/http/routes/enterprise-decisions-api.ts), 147~170·365~432행에서 확인했습니다.

| 상태 | 경로 | 핵심 body |
| --- | --- | --- |
| 기존 | POST `/decision-cases/{caseId}/evaluations/preview` | dataMode, expectedCaseRevisionId |
| 기존 | POST `/decision-cases/{caseId}/evaluations` | 위 필드와 previewFingerprint |
| 기존 | GET `/decision-cases/{caseId}/evaluations/{evaluationRunId}` | query dataMode |
| 기존 | POST `/decision-cases/{caseId}/decisions` | dataMode, expectedCaseRevisionId, evaluationRunId, expectedCurrentDecisionRecordId, selectionType, selectedAlternativeRevisionId, reason, conditions |

선택 명령의 `selectionType`은 select/defer/reject입니다. 현상 유지는 기준 대안을 select하는 경우이며 reject와 같지 않습니다. 보류·기각에서는 selectedAlternativeRevisionId가 null이어야 합니다. 조건은 현재 API의 문자열 목록을 유지하며, 기계가 평가할 후속 조건은 별도 typed review condition에 연결합니다.

```json
{
  "dataMode": "demo",
  "expectedCaseRevisionId": "10000000-0000-4000-8000-000000000102",
  "evaluationRunId": "10000000-0000-4000-8000-000000000103",
  "expectedCurrentDecisionRecordId": null,
  "selectionType": "defer",
  "selectedAlternativeRevisionId": null,
  "reason": "같은 업무 조건의 GPU 품질 평가를 확인한 뒤 재검토합니다.",
  "conditions": ["품질 검증 결과가 등록되면 재검토"]
}
```

각 변경 요청은 기존 멱등 헤더 계약을 사용합니다. 동일 키·같은 요청은 같은 성공 기록을 반환하고, 동일 키·다른 요청은 충돌합니다. 재전송에서도 현재 권한을 확인합니다. 명령 성공 응답의 identity와 view 응답을 혼용하지 않고 필요하면 같은 ID로 view를 다시 읽습니다.

## 6 신규 명령 제안

| 경로 | 목적 | 필수 검사 |
| --- | --- | --- |
| POST `/decision-cases/{caseId}/analysis-jobs` | 계산 한도를 넘는 민감도 분석 | 허용 변수·범위·개수, 고정 입력·기대 개정, 현재 process 권리 |
| POST `/review-requests` | 고정 안건의 검토 요청 | case/evaluation 참조 일치, 담당·기한·정책, 현재 권한 |
| POST `/review-requests/{id}/transitions` | 제출·수정 요청·검토 완료·철회 | expectedGeneration, 허용 전이, 사유, 행위자 |
| POST `/work-items/{id}/assignments` | 담당 배정·재배정 | 현재 조직 구성원, 업무 권한, 기대 개정 |
| POST `/work-items/{id}/deferrals` | 보류와 재검토 조건 설정 | 사유와 시각 또는 typed 조건, 현재 상태 |
| POST `/execution-plans` | 확정 선택의 실행·측정 계획 저장 | DecisionRecord, 대상·담당·증거 요구·관측 정의 |
| POST `/execution-plans/{id}/observations` | 합성 실행 증거의 검증·연결 | mode, 원천·개정·대상·실행 시각·중복 |

투자 한도 승인·예산 연결은 기존 `investments.ts`의 authorize/budget 경로를 재사용합니다. 새 `/approve` 하나가 선택·투자 승인·예산·계약·지급을 연쇄 실행하지 않습니다. 검토 요청과 투자 승인은 다른 저장 책임입니다.

새 명령은 클라이언트가 계산 금액, 임의 hash, 타 조직 actor를 승인 사실로 제출할 수 없게 설계합니다. 검토 중인 평가 ID와 기대 개정을 받아 서버에서 금액과 입력을 조회합니다.

## 7 비동기 계산 계약

POST 응답 202에는 jobId, state, 입력 참조, 상태 조회 경로를 반환합니다. job state는 queued/running/completed/failed/cancelled입니다. 완료 결과는 계산 문서 또는 새 미리보기 참조이며 자동 선택·승인이 아닙니다.

```json
{
  "jobId": "10000000-0000-4000-8000-000000000301",
  "state": "queued",
  "dataMode": "demo",
  "caseId": "10000000-0000-4000-8000-000000000101",
  "result": null,
  "statusPath": "/api/organizations/10000000-0000-4000-8000-000000000001/enterprise/analysis-jobs/10000000-0000-4000-8000-000000000301"
}
```

업무와 입력 참조·엔진·정책·scenario grid가 같은 작업은 재사용할 수 있으나 조직·mode·현재 사용권을 넘어 공유하지 않습니다. 권한 회수·근거 철회 시 작업 실행 또는 결과 반환을 제한합니다. 취소가 계산 종료와 경합하면 이미 확정한 완료 결과를 손상시키지 않고 명시적인 최종 상태를 반환합니다.

폴링 간격은 서버의 재조회 힌트를 따르고 페이지를 떠나면 클라이언트 요청을 중지합니다. 브라우저 요청 취소와 서버 계산 작업 취소는 별도 의미입니다. 작업 진행률을 알 수 없으면 임의 백분율을 만들지 않습니다.

## 8 오류와 부분 응답

기존 PlatformError와 HTTP 매핑은 구현 시 보존합니다. 다음 표의 신규 업무 코드는 제안입니다. 정식 코드 등록 전에 기존 코드와 겹치는지 검사합니다.

| 상황 | 처리 원칙 |
| --- | --- |
| 형식·미등록 필드 오류 | 400 계열과 안전한 field 오류. 입력 원문 전체를 로그에 남기지 않음 |
| 현재 권한·사용권 없음 | 기존 접근 오류 정책 사용. 다른 조직 자원의 존재를 노출하지 않음 |
| 기대 개정·동시 변경 충돌 | 409 계열, 다시 읽을 대상과 검토 필요 사유 |
| 의미상 비교 불가 | 조회는 200 partial과 제한, 해당 확정 명령은 의미 오류로 거부 |
| 자료 없음 | 빈 목록 또는 unknown 지표. 0원·0%로 대체하지 않음 |
| 계산 상한 초과 | 지원 가능한 비동기 작업 또는 입력 범위 제한. 무한 계산 금지 |
| 작업 실행 일시 실패 | retryable과 다음 재시도 상태. 최종 실패와 구분 |
| 일부 원천 지연 | 마지막 허용 결과·시점·영향 범위. 전체 화면을 일괄 실패로 만들지 않음 |

오류 응답은 requestId, code, retryable, 사용자에게 필요한 설명을 포함합니다. 내부 SQL·토큰·DB 주소·원문 비밀은 반환하지 않습니다. 접근 오류를 상세 금액을 포함한 검증 메시지로 바꾸지 않습니다.

## 9 조회와 명령의 일관성

화면 조회는 같은 readSnapshot 또는 고정 manifest를 사용합니다. 느린 외부 수집을 트랜잭션 안에서 실행하지 않습니다. 공개 원문·고객 원천을 먼저 검증된 개정으로 저장하고 계산은 그 개정만 사용합니다.

사용자가 본 previewFingerprint와 현재 입력이 다르면 고정 명령이 이를 감지합니다. 새 결과로 조용히 대체하지 않습니다. 고정 후 선택은 같은 안건·평가에 포함된 대안만 허용합니다. 현재 사용권과 조직 권한은 과거 고정 여부와 별도로 검사합니다.

화면 출력의 모든 숫자와 그래프에는 evaluationId 또는 datasetRevision 참조가 있어야 합니다. CSV·보고서를 다운로드할 때도 같은 참조와 현재 접근을 사용합니다. 임시 UI 필터가 승인 범위나 고정 금액을 바꾸지 않습니다.
