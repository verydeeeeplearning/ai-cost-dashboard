# DWI-27 미리보기와 고정 검토의 화면 일치

기존 D03 `ServerDecisionPanel`의 legacy `evaluations/preview → evaluations` 경로를 유지했습니다. 서버 미리보기의 실제 대안 금액·비용 범위·제약 기준과 판정을 Main의 `ScreenTable`·`CostValueCell`로 보여줍니다. 지문·입력/결과 hash는 접힌 식별 근거에서 확인합니다. 고정 확인은 기존 `ScreenDialog`를 사용하며 새 금액이나 UUID 입력을 요구하지 않습니다.

고정 요청의 기대 개정은 현재 화면에서 다시 읽은 개정이 아닌 사용자가 본 `preview.caseRevisionId`입니다. 저장 응답과 현재 권한으로 다시 조회한 결과의 조직·mode·안건 개정·fingerprint·입력/결과 hash·실제 결과 본문이 미리보기와 모두 같아야 일치 완료로 표시합니다. 금액이나 지문이 다른 응답을 자동으로 새 미리보기나 검토 기록으로 바꾸지 않습니다.

stale 또는 fingerprint 충돌이면 이전 미리보기·초안·검토 이유를 보존합니다. 고정과 이전 명령 재시도를 막고, 사용자가 현재 안건의 새 미리보기를 명시적으로 실행하도록 안내합니다. 500 응답은 이전 미리보기를 남기고 같은 본문·명령 키로 재시도합니다. 고정 뒤 현재 조회가 403이면 캐시 금액과 완료 표시를 제거합니다. 공통 `useServerCommand`의 전역 동작은 변경하지 않았습니다.

## 검증

- `dwi27-preview-red-01`: 미리보기 결과 표 부재, stale 초안 소실, 다른 지문의 응답도 고정 결과로 표시하는 3개 실패를 확인했습니다.
- `dwi27-preview-green-04`: 실제 기존 평가 엔진으로 만든 금액·제약 fixture를 사용한 5개 화면 시험이 통과했습니다. 정상 미리보기/고정/현재 재조회, stale 보존·재미리보기, 지문 불일치 차단, 500 동일 명령 재시도, 403 캐시 제거를 확인했습니다.
- 최종 형식·lint·관련 Main 비용 셀 회귀와 source SHA는 `DWI-27-preview-review/result.json`에 기록합니다. 테스트의 미지원 `getByRole exact` 옵션은 제거했습니다.

## 별도로 남은 D02·D03 연결

D02 workspace는 `DecisionWorkspaceApiClient.evaluate`에서 automatic workflow를 바로 고정합니다. 모델 비용 검토는 projection hash를 고정하며 전체 workflow 미리보기 문서와는 다른 계약입니다. 이를 이번 legacy 화면의 완료 경로로 합치지 않았습니다.

초기 검토에서는 `EnterpriseDecisions.record`가 legacy 평가 저장 형식만 조회하여 workflow E1 ID를 전달하면 `NOT_FOUND`가 발생하는 경계를 확인했습니다. 이 근거는 당시 코드 검토 기록이며 이번 UI 시험의 실제 HTTP 실행 증거가 아닙니다.

이후 [DWI-29-workflow-record.md](DWI-29-workflow-record.md)에서 workflow E1의 결정 기록 API와 실제 HTTP·SQL 시험으로 해당 API 경계를 해결했습니다. D02에서 같은 고정 평가를 D03으로 여는 화면 연결과 보고서 경계는 남아 있습니다. 선택을 승인·계약·지급으로 바꾸지 않습니다.

이번 범위는 기존 D03 화면 동작 수정입니다. DWI-27 전체 카드, D02 workflow 미리보기·선택 연결, 실제 Clerk/브라우저 재검증, 고객 연결 완료를 주장하지 않습니다. 공통 모델·DTO·UoW·DB·registry·route client와 계획 원장 갱신은 root가 맡습니다.
