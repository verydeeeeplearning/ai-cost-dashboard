# S 탐색·D02 요약·비활성 사유 시험 준비

## GREEN 준비 상태

사용자가 48GiB 확대를 승인한 뒤 부모가 guarded RED를 실행했습니다. 부모가 전달한 결과는 `run-9a66c172-b5c1-4da2-b306-5983598df87c/red-ui-01.log`의 7실패·2통과입니다. 이후 소유한 컴포넌트와 순수 표시 함수를 구현했습니다. 담당자는 시험·서버·빌드를 실행하지 않았고 부모의 GREEN 실행을 기다립니다. 아래 ‘실행하지 않았습니다’는 최초 시험 준비 시점의 기록입니다.

`ServerScreenNavigation`은 Next Link의 `onNavigate`를 `(href, event)` callback으로 전달합니다. 부모는 event.preventDefault()로 일반 client 이동을 막고 실제 href를 확인 대화상자에 보관할 수 있습니다. 수정키를 누른 새 탭 열기는 Next 기본 동작을 유지합니다. 닫힌 native details/summary, Escape 닫기·summary 초점 복원, 현재 항목, 세 그룹을 제공합니다. 화면명은 `server-screen-definitions.ts` 한곳에 두며 기존 app 타입 파일의 하단에서 재export합니다. presentation에서 app을 가져오지 않습니다.

제품 원문 세 파일은 수정 전에 SHA-256 이름의 `.before`로 보존했습니다. screen-primitives는 `7fb01f5033e0868f31d8c89885ca636ba0523d4f505fd0bd866e4129cf5fdcde`, contract-screen은 `fc4809beba29cf36cff7128dcdecca82c522810e08ddbb53131cdf97fecf4288`, server-workspace-types는 `495a5372c01b61a494c691c95801bb7944a952e98b1ac8cace3defdf59e2a7c2`입니다. craft-floor와 Emil 기준을 구현 직전에 읽었습니다. 담당 시험 세 파일의 타입·조건·기대값을 읽어서 검토했으며 실행 검증을 대신하지 않습니다.

2026-10-13에 시험을 작성했습니다. 저장 한도 전검사가 실패한 상태에서 runner, 제품 구현, 빌드, DB, 서버를 실행하지 않았습니다. 아래는 실행 전 계약 제안이며 RED 실행 확인이나 구현 완료 증거가 아닙니다.

## 시험과 API 제안

- `server-screen-navigation.test.tsx`: 기본으로 접힌 native details/summary, 세 그룹의 실제 S 링크 11개, 현재 화면 표시, typed 조직·자료 문맥, 방향키 비선택과 Tab 링크 탐색을 확인합니다. 제안 API는 `ServerScreenNavigation({ screenId, context? })`입니다. 호출 위치는 `src/app/enterprise/server-workspace-client.tsx`의 별도 탐색 목록입니다.
- `supply-chain-decision-summary.test.ts`: 세 eligibility, rank null, 실제 0, unknown과 knownPartial, direct_only, 실패/미확인 조건, missingEvidence-only, 빈 rows, 공동 충족 분모 0을 확인합니다. 제안 API는 `buildSupplyChainDecisionSummary(dto)`이며 입력은 DTO의 `projectionHash`, `rows`, `selectionRecommended`입니다. 반환은 같은 projectionHash와 selectionRecommended, 대안별 `source`, `failedChecks`, `unknownChecks`, `violatedConstraints`, `undeterminedConstraints`, `missingEvidence`입니다. source는 원래 대안의 금액·판정·순위를 보존합니다. 표시 함수는 비용이나 순위를 계산하지 않습니다. 호출 위치는 `src/app/enterprise/decision-supply-chain-comparison.tsx`입니다.
- `screen-primitives.test.tsx`: 기존 HTML 시험을 보존하고 visible reason과 aria-describedby, 사유별 중복 명령 차단, 서로 다른 설명 id, 활성 행동, 날짜 미선택의 실제 `ContractScreen`을 추가합니다. `ScreenAction`의 기존 props를 유지하며 설명 id를 자동 생성하는 방식을 제안합니다. 날짜 누락 caller는 `src/presentation/enterprise/contract-screen.tsx:125`입니다. `server-contract-transition-panel.tsx`에는 별도의 고정 참조·시점 사유가 이미 있으며 두 흐름을 합치지 않습니다.

기존 시험 원문은 `c990f691b7f6d9f4e720d400ad2a5e466be3bd63532081f09620d7030d335d9b.before`에 정확한 bytes로 보존했습니다. 파일 이름은 저장 전 SHA-256입니다.

## 실제 브라우저에 남긴 확인

jsdom은 summary의 Enter/Space 기본 펼침을 구현하지 않으므로 native 키보드 열기와 두 번 선택 이동은 실제 브라우저에서 확인해야 합니다. 시험에서 이를 모방하는 제품 코드를 만들지 않았습니다. 그래프 근접·동일 좌표의 정확한 터치/Enter/Space 선택, 44px 또는 명확한 표 대체 경로, 320/390px와 실제 200%의 긴 이름·큰 값·음수·0/미확인, reduced-motion의 computed transform과 focus/색 유지도 실제 브라우저 증거가 필요합니다. 이 문서와 DOM 시험을 UXA-055~063의 실측 통과로 취급하지 않습니다.

누락된 두 구현 모듈을 가져오는 시험에는 실제 기대 동작을 함께 작성했습니다. 구현 없이 import 실패만 실행 확인하더라도 동작 기준의 통과를 뜻하지 않습니다. 아직 시험 runner를 실행하지 않았습니다.
