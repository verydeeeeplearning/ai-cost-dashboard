# UXP-08과 S 저장 후보 복원의 표시 계약

2026-10-13 작성했습니다. 부모 담당자가 [RED 로그](run-9468296f-0ee8-44d3-8177-fd8789264315/red-portfolio-display-01.log)에서 10개 중 표시 정보 없는 3개 실패와 기존 7개 통과를 확인했습니다. 이후 아래 GREEN 구현을 작성했습니다. GREEN 검증은 아직 실행 전이며 이 작업자는 시험·DB·서버·빌드를 직접 실행하지 않았습니다.

X01의 `evaluations.items[].display`와 명시 선택·비교 `evaluation.display`는 `portfolioName`, `portfolioRevisionNo`, `period`, `currency`, `selectedChoiceCount`입니다. 이름·개정 번호·후보 수는 해당 고정 평가가 참조한 portfolioRevision에서 읽습니다. 현재 head의 이름을 과거 이름에 넣지 않습니다. 이름·개정 번호를 읽을 수 없으면 원인을 만든 대체 이름을 반환하지 않고 전체 조회를 실패시킵니다.

선택·비교 평가의 `choices[].display`는 `caseId`, `caseName`, `alternativeName`입니다. choice가 참조한 고정 caseRevision과 alternativeRevision에서 읽습니다. 기존 choices의 4개 참조와 selected 값은 유지합니다. 표시 이름을 document나 fingerprint 입력에 추가하지 않습니다.

S portfolio GET read 응답의 `choiceDisplays` 배열은 `choiceId`, `caseId`, `caseRevisionId`, `alternativeRevisionId`, `evaluationRunId`, `evaluationFingerprint`, `frozenCaseName`, `frozenAlternativeName`입니다. 과거 개정의 case identity를 복원하기 위해 `caseId`를 추가했으며, `revision.choices`와 기존 mutation 저장 payload는 변경하지 않습니다. resource·contract read는 이 배열을 반환하지 않습니다. `InvestmentServerView`는 기존 read 반환 타입에서 자동으로 이 선택적 속성을 추론합니다. 새 `PortfolioChoiceDisplay` DTO를 별도 파일로 분리했습니다.

표시 helper는 같은 snapshot에서 기존 모든 평가·대안 원천의 권리 검사를 마친 뒤 고정 참조를 투영합니다. S read는 기존 `loadPortfolioInputs`를 첫 조회와 반환 직전 snapshot에 유지하며 표시값도 대사합니다. X01은 각 목록 평가·목록 밖 선택·비교의 기존 `readEvaluationInSnapshot` 검사를 유지하고 고정 portfolioRevision을 읽습니다. 기존 execute의 전체 view 두 snapshot 대사를 그대로 유지합니다.

실제 시험은 고정 이름 양성, S 네 참조와 case identity 복원, current portfolio·case·alternative 이름 변경 뒤 과거 이름과 페이지 밖 선택·비교 유지, 다른 지문 거절, 실제 X01/S 권리 회수, 저장 평가·감사 테이블의 원문 hash 보존을 확인합니다. 화면 fixture에는 새 필수 display 값을 고정 자료에서 채워야 하며 UI 담당자에게 타입 계약을 전달했습니다.

계산 경계를 확인했습니다. `scripts/portfolio-engine-artifact.mjs`는 `evaluate-portfolio.ts`부터 runtime import만 추적하고 type-only import를 제외합니다. `src/application`의 기존 `*artifact.json`에는 변경하는 `investments.ts`, `read-decision-portfolio.ts`, `decision-portfolio.ts`와 표시 helper의 경로가 없습니다. 계산 entry·불변 document·engine archive·source pin 파일은 수정하지 않았습니다. 실제 static 전체 검증은 부모 통합 담당자가 수행합니다.
