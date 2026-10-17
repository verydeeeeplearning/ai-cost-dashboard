# 표시 fixture scope 보완과 이름 locator 수정

## 모바일 표 accessible name 수정

hostile-03 실행 `a29cb92c-ed8a-4ff1-a84f-a115e2ceae3c`는2실패입니다. scope·원래 그래프 렌더·겹침 기하 확인을 지나 표의 정확한 accessible name에서 실패했습니다. 실제320px snapshot은 rowheader가 ‘수요 100,000’, cell이 ‘대안 {전체 이름}’입니다. 모바일 data-label의 pseudo 내용이 accessible name에 포함됩니다.

실행 종료 확인 뒤 hostile.spec.ts의 exact locator를 해당 접두사까지 포함하도록 수정했습니다. 대안 전체 이름과 수요를 함께 사용하고 count1을 유지합니다. cell의 DOM 원문은 접두사가 없는 전체 대안명과 정확히 같아야 한다는 assertion을 추가했습니다. 뒤의 미확인200,000 행도 같은 전제를 고쳤고 비용 추이의 예산·전망은 원래 첫 heading ‘구분’을 포함한 exact rowheader로 선택합니다. `.first()`나 행 순번으로 실패를 우회하지 않았습니다. 제품·원값·fixture를 바꾸지 않았고 재실행은 부모에게 남습니다.

## 후속 case 읽기 stub 보완

실행 `ef5d3611-939f-4777-b529-b55cc0a37c3e`는 exit1이며 이름4시험은 통과, hostile2시험은 실패했습니다. trace network를 읽으면 workspace view·분석status·검토목록 stub은200이고 현재 case GET `/enterprise/decision-cases/{fixtureCaseId}`만404입니다. `DecisionWorkspaceRecord`가 이 읽기를 초기 실행하고 원래 권리 거절 처리가 전체 workspace를 비워 summary가 detached됐습니다.

부모가 실행 종료를 확인한 뒤 `hostile.spec.ts`에 정확한 현재 case GET만 `fixture.workspace.decisionCase`의 typed 응답으로 추가했습니다. 이 값은 새 workflow fixture와 같은 scope·case·revision이며 currentDecisionRecordId=null입니다. `record-case-display-stub` 읽기가 실제 발생해야 한다는 assertion도 추가했습니다. wildcard나 제품의 권리 검사·오류 처리는 바꾸지 않았습니다. 실제 DB case 조회200·실제 사용자 권리 검증을 주장하지 않는 provenance를 유지합니다. 수리 후 실행은 부모에게 남았으며 담당자는 실행하지 않았습니다.

visual-01은9시험 중3통과·6실패입니다. 그 실행이 종료됐다는 부모 확인 뒤 담당 소유의 fixture·시험만 수정했습니다. 추가 실행이나 제품·서버 수정은 하지 않았습니다. X01 이름320/390의 기존 통과와 S/D02 행렬의 부분 실측·공통 D03/D04/Main/PUBLIC 통과 범위는 부모의 원실행 기록을 따릅니다.

## 실패 원인과 변경

초기 legacy GET을 workflow 조회와 같다고 취급한 제안은 잘못됐으며 실제404로 종료됐습니다. 순수 workflow fixture로 바꾼 뒤에도 fixture 기본 조직과 실제 Clerk 조직이 달라 Next client가 API 읽기 전에 조직 조회 권한 메시지를 표시했습니다. 이 실패를 서버 저장이나 그래프 기능 실패와 섞지 않습니다.

`decisionWorkspaceScreenFixture(scope = decisionScope)`에 선택 scope를 추가했습니다. 원래 기본 호출의 값·의미는 유지합니다. caseRevision·targets·alternative·component target·record·표시 identity의 scope를 **workflow generator 호출 전에** 복사 입력으로 전달합니다. 이미 생성한 document나 fingerprint를 사후에 바꾸지 않습니다.

`uiuxHostileFixture`는 현재 bootstrap.scope를 위 generator에 전달합니다. 새 sensitivity model/policy·operating assumptions scope·cash model과 cash flows, cost-graphs의 before/after/trend도 생성 전에 같은 scope로 맞춥니다. 반환 workspace/status/job의 scope·case/evaluation ID·fingerprint는 같은 새 합성 표현 문맥을 따릅니다. 이 문서와 hash는 실제 DB 저장 문서가 아니며 권리·고정·저장 검증의 통과 증거가 아닙니다.

S 이름 시험의 strict2 일치는 option과 visible span의 텍스트가 같아서 생겼습니다. 이름 locator를 해당 후보 안의 정확한 전체 이름 span으로 한정하고 count1·visible·원문·range 우측·ellipsis·루트 넘침 assertion은 유지했습니다. option을 클릭하거나 `.first()`로 임의 일치에 의존하지 않습니다. X01 통과 부분의 assertion은 바꾸지 않았습니다.

공통 helper 원문은 변경 전에 SHA-256 `d95eb2be2bec34ee2120fce38eeb391e7a475bff2bdc41d825018ebcc2ae5165.before`에 정확한 bytes로 보존했습니다. 변경 파일은 `test/support/decision-workspace-screen.ts`, `test/support/uiux-hostile-fixture.ts`, `test/e2e/uiux/hostile.spec.ts`, `test/e2e/uiux/names.spec.ts`입니다. 부모의 서식·타입·실제 렌더 재검증 전 상태이며 실패나 미실행을 완료로 바꾸지 않습니다.
