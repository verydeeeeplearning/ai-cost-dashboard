# DWI-19 고정 평가의 비용·품질 그래프 조회

상태는 `in_progress`입니다. 실제 SQL에 고정한 공통 평가에서 G03·G04 조회 계약과 HTTP 경로를 연결했습니다. 화면·브라우저 검증과 G04 정량 품질의 고정 저장은 남아 있습니다. DWI-19 전체 완료 증거가 아닙니다.

## 조회 계약

`GET .../decision-cases/:caseId/evaluations/workflow/:evaluationRunId/comparison-graphs?dataMode=demo`는 고정 평가의 원값을 반환합니다. `pointId`를 추가하면 같은 고정 대안의 상세만 반환합니다. 조직·모드·안건·평가·대안 키를 검증하며 알 수 없는 상세는 404입니다. 중복 query와 알 수 없는 필드는 400입니다. 모든 응답은 `private, no-store`입니다.

새 조회는 `EnterpriseDecisions.readWorkflowEvaluation`을 직접 호출합니다. 현재 회원·원천 읽기 권한, 고정 원천 연결, 엔진 재현을 기존 두 snapshot에서 검사합니다. 권한이 철회되면 전체 그래프와 point 상세 모두 금액을 반환하지 않습니다. 업무 행을 쓰거나 현재 head를 과거 고정 값으로 대체하지 않습니다.

그래프 points와 대체 표는 같은 payload입니다. tooltip과 상세는 같은 point의 비용·비교 제한·고정 TCA 참조를 사용합니다. 금액은 Decimal 문자열을 그대로 제공하며 Number 변환과 표시 반올림을 하지 않습니다. 평가 ID·지문·입력/result hash·엔진 아티팩트·정책·경계 개정과 비교 기간·통화·인식 기준을 고정 문서에서 함께 제공합니다.

## 제한 보존

- G03은 전체 금액과 알려진 부분합의 상태를 그대로 제공합니다. 순위는 고정 평가의 `fullTcaRanking`만 사용합니다. 부분합으로 전체 최저가를 계산하지 않습니다. 통화·기간·분모·비용 경계·서비스의 비교 제한을 그대로 남깁니다.
- 현재 고정 문서에는 시나리오 low/high가 없습니다. `scenarioRange:null`과 `NOT_FIXED_IN_EVALUATION`을 반환하며 임의 최소·최대 범위를 만들지 않습니다.
- 현재 고정 문서에는 정량 품질의 numerator·denominator·threshold·sample·unit이 없습니다. G04는 고정 `constraintResults`만 제공하며 숫자 value·축 단위는 null입니다. 필수 제약의 `undetermined`는 그대로 남고 0점·통과로 바꾸지 않습니다. 실제 정량 품질 저장과 그래프 점은 후속 구현입니다.
- 합성 의존은 고정 평가의 표시를 보존합니다. 이번 54,500,000원은 기존 합성 시험 원장의 기간 원가이며 고객 실측·공식 시장 가격이 아닙니다.

## 검증

기존 실제 SQL·HTTP 저장 fixture를 재사용해 고정→그래프→상세→회원 권한 회수 흐름을 검증합니다. 그래프·표·상세의 금액과 평가·manifest 일치, 조회 전후 SQL payload 보존, 모드 격리·미존재 point·중복 query 거부를 확인합니다. 정밀 부분합·비교 제한·미확인 품질 상태의 mapper 반례도 같은 회귀에 포함했습니다.

실행 로그는 `native/dwi19-graphs-red*`, `native/dwi19-graphs-green*`, `native/dwi19-graphs-type*`, `native/dwi19-graphs-lint*`에 보존합니다. 최초 GREEN의 시험 SQL 열 이름 오류도 남기고 `payload`로 수정했습니다. UI·브라우저·전체 빌드·전체 품질 gate·운영 DB·배포·push는 이번 검증 범위가 아닙니다. 미래 대사 결과도 같은 고정 평가 조회 계약을 사용하며 현재 대사 구현 완료를 주장하지 않습니다.
