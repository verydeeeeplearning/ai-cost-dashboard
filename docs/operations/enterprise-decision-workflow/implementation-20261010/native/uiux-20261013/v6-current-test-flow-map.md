# v6 실패의 현재 UI·시험 helper 연결

2026-10-14 읽기 전용 준비입니다. session49525/source149 동결을 유지하며 제품·시험·runner를 변경하거나 실행하지 않았습니다. c076 완결 playwright-results.json에서 실패16개를 확인했습니다. 기존 `v6-current-boundary-triage.md`의 원인·미검증 경계를 재사용합니다. 아래는 전체 실행 종료 뒤 별도 지시로 적용할 후보입니다.

## 최소 공통 helper 후보

| 책임 | 실제 현재 선택자/행동 | 연결할 시험 |
| --- | --- | --- |
| 고정 TC 읽기 | `region: 저장 TC 고정 근거 추적` → `textbox: 근거 조회 TC 실행 ID`에 실제 고정run ID → `button: 현재 권한으로 고정 TC 근거 조회` → 해당region의 고정 실행/지문 확인 | boundaries:147/:242, repair:53, shell-context:51, tca-lineage:7, zz-current-rights:63 |
| TC 원값·근거 | 새 `table: 현재 권한의 고정 TC 금액`; `button: 총비용 근거 · <원값>`, `유효 결과당 비용 근거 · <원값>`, `금액 근거 · <원천키> · <원값>`; `고정 TC 전체 CSV 다운로드`/`고정 TC 제한 메타 CSV 다운로드` | 위 시험들의 예전 tca-fingerprint/tc-fixed-unit-cost/table 기대를 이 조회 후 실제 고정GET 원문과 함께 대조합니다. |
| 후보 완성 | 후보별 `안건 선택 · 후보 N` → `고정 평가 선택 · 후보 N` → `대안 선택 · 후보 N`; 값은 실제 server list/read의ID로 선택합니다. `후보 추가`는 빈 draft를 만듭니다. | baseline-mapping:12, journeys:156, repair:390 |
| 실적 파일 읽기 | actuals의 `tab: 실적·경제성`, `input/file label: 실적 자료 파일`; `같은 종류의 실적 예시 불러오기` | journeys:253, repair:155. 예전 ‘합성 실적 파일’과 ‘같은 종류의 합성 실적 예시 불러오기’ 기대를 현재 실제라벨로 맞춥니다. |
| 현재 화면 재선택 | 기존 `button: 전사 메뉴`의 Enter/Escape/focus 유지, home link는 `결정 현황` | boundaries:219, shell-context:9. 링크 라벨만 맞추고 현재 항목 재선택 후 닫힘/문맥을 그대로 확인합니다. |
| 오류 의미 | conflict alert는 `다른 변경이 있습니다. 표시 결과를 초기화했습니다. 최신 내용을 다시 조회하고 남은 입력과 비교하세요.` | states:147의409 숫자 기대. 실제409와counts/원문/입력 보존 oracle은 별도로 유지합니다. |

새 helper 파일을 쓰게 된다면 `test/e2e/enterprise-ui-v6v7/current-ui-flows.ts` 같은 시험 전용 위치를 제안합니다. 기존 `repair-flows.ts`의 click/laborUnknown/decimalGoodput와 목적이 겹치는 부분만 재사용합니다. 제품 helper·도메인·엔진에 시험 편의를 넣지 않습니다. TC reader의 버튼을 클릭한 뒤 단순 제목만 확인하는 helper가 아니라 정확run ID/fingerprint/금액/권리를 받는 helper여야 합니다. raw UUID를 새로 만들거나 최신run을 자동 선택하지 않습니다.

## 준비 순서와 현재 계약의 제한

1. TC 고정POST201/GET200 oracle에서 얻은 run/fingerprint를 보존합니다. `server-tca-panel.tsx:200`의 fixedResult 분기 때문에 이전자동table/testid 대신 `server-tca-lineage-panel.tsx:240` 이후 명시조회가 필요합니다. 새로운 reader의 HTTP가 정상인지 먼저 대사한 뒤 UI를 확인합니다. 권리회수 뒤에는 같은region의 원문·금액 삭제/restricted CSV를 검사합니다.
2. portfolio 저장 전 모든 후보를 완성합니다. `server-investment-panel.tsx:572` 이후 `portfolioChoiceFromDraft` 실패는 저장차단 조건입니다. 첫행복제·가짜지문·disabled 강제click으로 우회하지 않습니다. 선택한평가의대안·고정period·네참조·일정·역할·의존/resource 참조를 원래fixture와대조합니다. mapping 여정에 투자조합 전체구성이 불필요하면 실제저장조합의정확ID로직접시작하는기존API준비안을검토할수있지만 원래mapping no-write oracle은 그대로둡니다.
3. actuals는 `server-workspace-client.tsx:186`이 ServerDemoClient를 실적·경제성으로 시작하지만 sessionStorage에 이전tab이있으면 `server-demo-client.tsx:127`이복원합니다. 따라서 실제tab을명시선택하고 파일loader가보이는상태를확인합니다. 파일선택은 `.text()` 비동기후JSON/파일명이적용되므로 기대입력또는파일명으로완료를기다립니다. sleep/timeout증가는사용하지않습니다. 정의/cohort/기간과 dataset정정·원문bytes/hash·경제평가금액은바꾸지않습니다.
4. ‘업무 운영’은 `operations-screen.tsx:132`의 PlatformTabs 접근이름입니다. 현재 S service는ServerServicePanel+ServerWorkloadPanel, S operations는ServerOperationsPanel입니다. 보존시안의운영tab을 S server 화면에없는데있다고찾는안은제외합니다. 실제tab이필요한현대operations-screen 경로와 S server 경로를명시적으로구분해야합니다.

## 전체16실패의 분리

위 mapping 대상은 baseline-mapping1, boundaries3, journeys2, repair의TC/실적/portfolio3, shell-context2, states1, tca-lineage1, current-rights1입니다. 남은 native-zoom1과 repair:449 계약전환 미리보기1은 이 helper만으로해결된다고주장하지않습니다. native-zoom startup/profile은 `native-current-candidate-triage.md`를 따르고, 계약전환은필수날짜·저장선행·현재권리·비활성사유를별도대사해야합니다.

journeys:156에는 organization-period-context softFAIL도 함께있습니다. 새 header 문맥의조직/기간이실제fixture와일치하는지우선확인하고문자열삭제로PASS를만들지않습니다. 수정된선택자의성공은기존16FAIL 전체해결증거가아닙니다. engine/pin·보안검사·numeric oracle·timeout·원래시험ID를유지합니다. 새실행은현재전체E2E 종료와부모의별도지시뒤에만진행합니다.
