# 수용 기준의 의미와 현재 증거 재대사

요청한 UXA031/033/035/042/044/045/047과 조건부 UXA075는 **verified_local**을 권고합니다. 첫 초안에서 일부 기준을 화면 밖 범위와 모든 상태 조합으로 확대한 판단을 바로잡았습니다. 기존 초안은 보존합니다. 이 결과는 전체 품질·최종 인수 완료 판정이 아닙니다.

소스·원로그·실제 assertion·기존 이미지 읽기만 수행했습니다. 제품·시험·원장·서버·DB는 수정하거나 실행하지 않았습니다. TS AST를 읽기 분석해 원장 조건과 현재 JSX를 대사했으며 검사 도구를 실행해 기존 원장 파일을 덮지 않았습니다.

## 기준별 권고

### UXA-031 — verified_local

원래 조건: 같은 모집단의 직접 관측·품질과 서비스 기준·누락·단위가 드러납니다.

D03/D04는 같은 관측 모집단·품질와 서비스 기준·직접 센 업무·누락·분모0/미확인의 공유 설명을 표시합니다. 단위와 건수는 원값입니다. 실제 D04 캡처에서도 해당 문장과 평가100/직접95/누락0이 보입니다.

근거: src/presentation/enterprise/supply-chain-display-labels.ts:37; src/presentation/enterprise/decision-review-screen.tsx:266; src/presentation/enterprise/supply-chain-followup-comparison.tsx:66; test/unit/presentation/enterprise/supply-chain-followup-comparison.test.tsx:60; run-b1beb3a7-5ce2-466c-aec6-6efe26b1b883/dom-regression-uiux-01.log
직접 시험명/검토: 고정 fingerprint·모드·부분 적용 제한과 평가·공동 충족·누락 수를 읽을 수 있습니다

제한: 이 기준의 추가 구현은 확인되지 않았습니다. 실제 고객 표본 검증은 별도입니다.

### UXA-033 — verified_local

원래 조건: 설명 없는 G번호/joint는 일반 표현에서 빠지고 추적 원문은 상세에 남습니다.

X01 일반 제목은 비용 기준별 계획 총액/공유 자원과 역할 시간이며 G08/G09는 drawer 추적 화면ID에만 있습니다. 일반 표의 원문 사유 코드는 한국어 설명으로 바꾸고 고정 제약 원문 표에 보존합니다. X01 실제 캡처와 일치합니다.

근거: src/presentation/enterprise/decision-portfolio-screen.tsx:264; src/presentation/enterprise/decision-portfolio-screen.tsx:583; test/unit/presentation/enterprise/decision-portfolio-screen.test.tsx:74; run-1bb4c538-ced4-4b8c-81db-808fcc4278b5/green-postwrite-recovery-01.log
직접 시험명/검토: 고정 제약과 선택 대안을 한국어로 설명하고 원문은 근거에 보존합니다

제한: 긴 날짜·모바일 안내 길이는 별도 P2 개선이며 이 조건의 P1 결함은 아닙니다.

### UXA-035 — verified_local

원래 조건: 각각의 고정 이름·기간·참조를 표시하고 혼합하지 않습니다.

detail=selected/comparison이 해당 고정evaluation을 별도로 고르고 drawer의 기간·통화·후보 고정 이름·참조·지문을 모두 같은 evidence에서 읽습니다. 실제 비교가 있는 이름 시험에서 각각 drawer를 열어 올바른 지문과 비교URL 참조를 검사했습니다.

근거: src/presentation/enterprise/decision-portfolio-screen.tsx:367; src/presentation/enterprise/decision-portfolio-screen.tsx:585; src/presentation/enterprise/decision-portfolio-screen.tsx:616; test/e2e/uiux/names.spec.ts:230; run-ef5d3611-939f-4777-b529-b55cc0a37c3e/browser-hostile-names-02.log
직접 시험명/검토: UXA058 320px/390px X01 선택 평가와 실제 제공되는 비교 평가의100자 이름을 구분합니다

제한: 표시 이름 fixture는 DB 원문을 다시 저장한 증거가 아닙니다. 이름과 기간과 참조의 UI 결합 기준에는 충분하며 모든 D03 화면으로 범위를 확대하지 않습니다.

### UXA-042 — verified_local

원래 조건: 이전 조건 표지가 있고 새 조건의 현재 결과로 고정할 수 없으며 access 실패 시 제거됩니다.

기존 회귀는 이전 table 원값 유지, 이전 완료 결과 표지, 검토안 고정 disabled, onFrozen 미호출을 직접 assert합니다. 원천 권리 실패에서 이전 표/표지를 제거하는 assertion도 있습니다.

근거: src/app/enterprise/decision-supply-chain-workspace.tsx:431; src/app/enterprise/decision-supply-chain-workspace.tsx:438; test/unit/presentation/enterprise/decision-supply-chain-workspace.test.tsx:407; test/unit/presentation/enterprise/decision-supply-chain-workspace.test.tsx:458; run-b1beb3a7-5ce2-466c-aec6-6efe26b1b883/dom-regression-uiux-01.log
직접 시험명/검토: enqueue/run의503·자료 한도 오류는 이전 완료 표를 유지하고 가짜0으로 바꾸지 않습니다; 이전 결과도 source_rights/read_again/session 변경 이후에는 표시하지 않습니다

제한: 계획에 없는 모든 오류×모든 입력의 조합 시험을 추가할 필요는 없습니다.

### UXA-044 — verified_local

원래 조건: 새 경고의 원인과 복구가 공통 설명보다 명확하게 나타납니다.

상시 합성 안내와 구분해 새 오류를 role=alert의 현재 권한/입력/충돌/서버 원인과 복구 행동으로 표시합니다. 원문code는 접힌 상세이며 업무 오류가 첫 설명입니다. 실제 recovery05가 입력 오류 alert와 수정 복구를 확인했습니다.

근거: src/presentation/enterprise/server-command-error-view.tsx:10; src/app/enterprise/server/server-investment-panel.tsx:426; test/unit/presentation/enterprise/server-command-error-view.test.tsx:6; run-06aa0764-e5e8-414f-9077-7ee59993e10f/green-command-error-01.log; test/e2e/uiux/recovery.spec.ts:196; run-7d3136d5-adbe-4fb4-a332-a9046b900a43/browser-recovery-05.log
직접 시험명/검토: 업무 오류를 먼저 읽고 원문 code·HTTP·requestId는 접힌 상세에 보존합니다; J08 422 뒤 이름을 수정하면 허용된 초안으로 실제 서버에 저장합니다

제한: 이는 원인·복구의 의미와 상태 표시 판정입니다. 화면 밀도/모바일 안내 길이/모든 경고색 대비 인증을 포함하지 않습니다. P2를 P1로 추정하지 않습니다.

### UXA-045 — verified_local

원래 조건: 결정을 막는 조건은 숨기지 않고 상세 원문으로 이어집니다.

판단을 막는 조건과 다음 확인은 details 밖에 있고 조건별 fail/unknown/missingEvidence를 보여줍니다. 기술ID와 원문은 drawer/details로 이어집니다. 실제 D02 캡처에서 조건 목록이 접히지 않은 상태이며 원문 drawer로 이어집니다. X01의 제약판정도 기본 상태에 있습니다.

근거: src/app/enterprise/decision-supply-chain-comparison.tsx:139; src/app/enterprise/decision-supply-chain-comparison.tsx:169; src/presentation/enterprise/decision-portfolio-screen.tsx:264; test/unit/presentation/enterprise/decision-supply-chain-comparison.test.tsx; run-c8cf8d30-15d4-4aa5-bde3-cba13fc06cfc/green-d02-01.log; run-a195862a-7b08-4e16-9a76-98c6a3e0d27c/browser-functional-04.log
직접 시험명/검토: 표보다 앞에서 판단 범위와 미확인 조건을 읽고 해당 대안 근거를 엽니다; J07 실제 Next D02에서 먼저 판단 조건을 읽고 같은 대안의 근거를 엽니다

제한: 전체 정보 대안의 모든 조합이라는 추가 요건은 없습니다. 기존 중요 조건이 details 밖에 남는 범위로 판정합니다.

### UXA-047 — verified_local

원래 조건: 사유가 실제 원인과 일치하며 처리 중에는 중복 명령이 나가지 않습니다.

원장160행/40파일의 unavailable조건이 현재와 일치하고 이유 누락0·TSX parse 오류0입니다. formatter 괄호/따옴표/줄바꿈을 정규화한 이유식도160행 모두 일치합니다. 별도 investment3곳은 busy에 자원/계약 실제 처리 사유입니다. blocked/locked/unavailable의 정의를 풀어 처리중·권리/변경·미확정·목록/담당/이유·연결을 구분했습니다. disabled 클릭 미호출·hook running 중복차단과 실제 유실/403/422/409 복구가 있습니다.

근거: action-reason-caller-review.md; action-reason-classification.json; server-command-callers-notes.md; src/presentation/enterprise/investment-fields-editor.tsx:114; src/app/enterprise/server/server-workspace-session.ts:58; test/unit/presentation/enterprise/screen-primitives.test.tsx; run-1ace5596-dd9b-4e66-af36-130a03d30590/green-ui-01.log; run-1bb4c538-ced4-4b8c-81db-808fcc4278b5/green-postwrite-recovery-01.log; run-7d3136d5-adbe-4fb4-a332-a9046b900a43/browser-recovery-05.log
직접 시험명/검토: 비활성 행동의 실제 사유를 title 없이 읽고 버튼과 연결합니다: 사유5종; 활성 행동은 비활성 사유를 남기지 않고 한 번 실행합니다

제한: 163곳 각각을 별도 실행해 문구를 복제하는 시험은 필요하지 않습니다. 최근 추가한 recovery/selector caller는 postwrite49와회귀소스에서별도확인합니다. 문장 조사 오류·반복 밀도는 P2 가독성 개선이며 원인 분류 실패로 확대하지 않습니다.

### UXA-075 — verified_local

원래 조건: 예약 축소/삭제/상한 확대 없이 멈추고 완료 표시를 보류합니다.

guard는 누적+예약/최소여유 실패에 raise하고 execute는 guard 다음에만 subprocess를 만듭니다. UI runner도 execute 전에 guard하며 승인48GiB·16GiB여유를 assert합니다. 실패 시 예약축소/삭제/상한자동확대 경로가 없고 계획완료는보류됩니다.

근거: run.py:21; run.py:45; C:/Users/aquap/Documents/Codex/2026-10-07/task/run-integration-final-gates.py:13; C:/Users/aquap/Documents/Codex/2026-10-07/task/run-integration-final-gates.py:24; storage-cap-48gib-approval.json; docs/plans/PLAN_uiux-diagnostic-improvements.md
직접 시험명/검토: 조건부 gate의 제어 흐름 읽기 대사

제한: 이 conditional 기준을 위해 모든 예약을 고의 실패시키는 시험은 요구하지 않습니다. 실제 실패가 생기면 그 미실행·guard 기록을 추가해야 합니다. 전체 품질명령 완료 기준 UXA073은 별도입니다.

## 증거 시점과 시각 관찰

옛 GREEN의 source-manifest가 없다는 이유만으로 현재 관련 소스와 직접 assertion을 무시하지 않았습니다. DOM 181파일1396PASS는 그 시점의 전체dom 실행이고, 현재 workspace·followup 소스와 명시 assertion을 함께 읽었습니다. postwrite8파일49PASS와 recovery05 4PASS는 해당 수리·복구 경로의 더 최근 증거입니다. 이름4PASS는 표시 fixture이며실DB저장/권리증거로확대하지않습니다.

직접 연 이미지는 actual functional04의 D02 근거·X01고정 화면, layout02의D04 1536 화면과 과거422시험의 busy 화면입니다. 과거 busy 캡처를 오류 발생 화면이라고 주장하지 않습니다. UXA044는 role=alert 업무 문장과 실제 recovery의 alert/복구 assertion으로 현재 오류 의미를 확인했습니다. 전체 경고색 대비·모바일 시선 추적의 인증은 아닙니다.

최종 독립 디자인 기록의 긴 날짜 라벨·모바일 안내 길이·D02 데스크톱 밀도는 P2입니다. 이 대사의 의미/원인/조건 충족을 부정하는 P1으로 추정하지 않습니다. 현재 발견된 추가 제품 수리는 없습니다. 남은 전체 품질·hostile 재시험·최종 a11y·종료·인수인계는 부모의 별도 원장과 실제 결과를 따릅니다.
