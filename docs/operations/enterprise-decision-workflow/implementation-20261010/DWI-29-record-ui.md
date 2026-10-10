# DWI-29 고정 평가의 검토 기록 화면

시작 HEAD는 `28466d13`입니다. D02의 고정 평가 아래에 선택·보류·기각과 현재 저장 기록 재열기를 연결했습니다. 기존 Main `ScreenPanel`·`ScreenNotice`·`ScreenAction`과 편집 토큰, `EnterpriseDecisionApiClient`를 재사용했습니다. 금액·UUID·hash를 직접 입력하지 않습니다.

## 입력과 저장 경계

새 `DecisionWorkspaceRecord`는 `api`, 고정 `view`, 별도 `canRecord`, `onDenied`를 받습니다. 부모 통합은 root가 맡았습니다. `canRecord`는 평가 권한에서 복제하지 않고, 환경 writer 활성과 `decision.record` 권한으로 전달합니다. 서버의 현재 권한 검사가 최종 판정입니다.

처음 열거나 다시 열 때 기존 안건 GET에서 현재 기록 ID를 확인하고 기록 GET으로 읽습니다. 새 저장은 화면의 `context.caseRevisionId`·`evaluationRunId`, 마지막으로 확인한 `currentDecisionRecordId`를 그대로 보냅니다. 선택 대안은 같은 고정 평가의 표에서 고르며, 보류·기각은 대안 ID를 `null`로 보냅니다. POST 응답을 받은 뒤에도 기록 GET이 성공하고 검토한 본문과 일치해야 저장 완료를 표시합니다.

현재 기록이 다른 고정 평가에 속하면 따로 안내합니다. 현재 안건 개정이 고정 평가와 다르거나 안건이 보관되면 새 저장을 막습니다. UUID와 기록 ID는 접힌 식별 근거에서만 보여줍니다. 선택을 승인·예산·계약·지급으로 표시하지 않습니다. 비용·품질 미확인을 추천으로 바꾸지 않습니다.

## 충돌·권한·재시도

- 409 충돌은 검토 초안을 보존하고 저장을 막습니다. 사용자가 현재 기록을 다시 열어 확인한 뒤 새 CAS로 저장합니다.
- 500 또는 응답 결과 미확정은 캡처한 동일 body·멱등 키를 보존합니다. 이때 초안 변경과 새 저장은 막고 같은 요청만 재확인합니다. 진행 중 중복 클릭도 차단합니다.
- 401·403·404는 저장 기록·초안·미확정 명령을 지우고 부모에도 전달합니다. POST가 성공했더라도 후속 GET에서 접근을 잃으면 응답 내용을 보여주지 않습니다.
- 조직·mode·case·고정 평가·개정·fingerprint가 바뀌면 keyed panel을 새로 열고 이전 요청을 취소합니다. 늦은 응답을 다음 평가에 표시하지 않습니다.

## 검증 범위

전용 DOM 시험은 실제 API client를 사용하지만 HTTP 응답은 합성 mock입니다. 별도의 기존 `workflow-decision-record.test.ts`는 실제 PGlite·제품 HTTP에서 선택·보류·기각·재조회·멱등 경계를 검사합니다. 이 두 근거를 실제 Next·Clerk·전체 브라우저 E2E로 합쳐 주장하지 않습니다.

`dwi29-record-ui-red-01`에서 기록 UI 동작 부재를 확인했습니다. `GREEN01`의 재열기 판정은 본문과 textarea의 같은 문자열이 겹쳐 실패했으며 저장 기록 영역으로 조회 범위를 좁혔습니다. `GREEN03`의 부모 회귀 실패는 mock이 `/views/decision-cases`도 안건 GET으로 분기한 원인이며, 제품 경로와 판정은 바꾸지 않고 정확한 안건 경로로 수정했습니다. 로그는 보존합니다.

브라우저는 기존 CUA 연결 불가 상태에서 환경 변화 없이 다시 시도하지 않았습니다. 실제 화면·모바일·Clerk 검증, 과거 기록 전체 목록, 보고서 연결, 고객 연결 완료는 이 문서의 범위가 아닙니다. 계획·ledger·commit·push는 수정하거나 수행하지 않았습니다.

## 최종 결과

`dwi29-record-ui-green-final`에서 전용 UI 8개·부모 화면 5개·기존 미리보기 5개·실제 workflow 기록 HTTP 1개, 총 4파일 19개 시험이 통과했습니다. `dwi29-record-ui-lint-final`은 경고 0건입니다. 소유 파일은 새 기록 컴포넌트, 새 전용 시험, 부모 시험의 목적별 HTTP mock 분기와 readonly 권한 판정, 이 문서와 result입니다. 부모 제품 통합과 전체 type·arch 검사는 root 소유입니다.
