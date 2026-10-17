# 현재 v6 경계 시험 조사

2026-10-14 source149 동결 중 읽기 전용 조사입니다. src/test/output 수정·시험·서버·빌드를 수행하지 않았습니다. 실행 root는 `fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601`입니다. 단계는32개 시험 진행 중이며 전체 결과를 확정하지 않습니다.

## 정확한 최초 완료 범위

로그의 최초5개는 다음과 같습니다. 요청의 추정 번호 대신 실제 파일·행을 사용합니다.

| 실행 번호 | 시험 | 관측 |
| --- | --- | --- |
| 1 | baseline-mapping.spec.ts:12 | 저장 버튼 disabled로 click timeout입니다. |
| 2 | boundaries.spec.ts:118 | 11개 화면×다섯 viewport 넘침 검증 PASS입니다. |
| 3 | boundaries.spec.ts:147 | :178에서 기존 TC 비용 table 미발견입니다. |
| 4 | boundaries.spec.ts:219 | :236에서 ‘전사 현황’ 링크 미발견입니다. |
| 5 | boundaries.spec.ts:242 | :266에서 tca-fingerprint 미발견입니다. |

## 1. Mapping: 후보가 완성되지 않은 조합의 저장

baseline-mapping의 실제 실패는 **:62**에서 ‘서버 조합 개정 저장’을 클릭하지 못한 것입니다. snapshot은 새 후보 선택기에 안건/평가/대안 미선택 상태를 표시하고 버튼은 disabled입니다. `server-investment-panel.tsx:572~585`는 후보가 PortfolioChoice로 완성되지 않으면 저장을 막고 “각 후보의 고정 평가·대안과 연결 자원 참조를 확인하세요”로 안내합니다.

시험은 mapping POST201/GET200·no-store·원문 동일성 뒤 새 조합 화면에 들어가 기존 bootstrap 후보를 곧바로 저장한다고 가정합니다. 현재 이름 기반 후보의 명시 선택 계약과 맞지 않는 준비 단계입니다. 첫 실패는 mapping GET이나 port404가 아닙니다. 후보를 검증된 실제 선택으로 완성하거나 저장된 정확한 조합으로 시작하도록 시험 준비를 맞추는 최소안이 후보입니다. 이 뒤 mapping GET 무쓰기·고정 기준선 참조·예산 독립 연결 비활성·counts 불변·재방문·현재 read 회수 검증은 모두 유지해야 합니다. 미완성 후보를 서버에 보내도록 제품 차단을 해제하거나 가짜 지문을 넣는 수리는 금지합니다. 실제 seed 후보를 자동 복구해야 할 제품 계약이 별도로 있다면 그 요구와 fixture 원문을 먼저 대사해야 하며 현재 증거만으로 제품 결함을 확정하지 않습니다.

## 2. 모바일 메뉴: 바뀐 목적지 이름

boundaries:219는 ‘전사 메뉴’ 버튼을 찾고 Enter/Escape를 수행한 뒤 다시 열었습니다. 실제 실패는 현재 항목 링크 **‘전사 현황’**을 찾는 :236입니다. snapshot에는 열린 ‘전사 메뉴’와 **‘결정 현황’** 목적지가 있습니다. `enterprise-shell.tsx:171`도 home 라벨을 ‘결정 현황’으로 정의합니다. 접힌 메뉴 자체가 없거나 Escape가 실패한 timeout이 아닙니다.

정확한 현재 링크 이름에 시험을 맞추되 같은 현재 항목 재선택 뒤 menu closed, Escape 후 원래 버튼 focus, keyboard 확정과 URL 문맥 oracle을 유지하는 최소 시험 수리가 후보입니다. 다른 항목을 눌러 재선택 시험을 없애거나 메뉴 상태 검사를 제거하지 않습니다.

## 3. TC 두 실패: 기존 자동 결과 표시와 새 명시 근거 조회

boundaries:147은 initialRunId를 URL로 전달한 뒤 :178에서 기존 ‘서버 고정 TC 비용 행’ table을 기다렸습니다. trace에는 해당 고정 tca-evaluations **GET200**이 있습니다. boundaries:242는 previewPOST200→freezePOST201→고정GET200을 기록한 뒤 :266에서 기존 tca-fingerprint를 찾지 못했습니다. 따라서 관측된 두 실패는 초기 port/route404나 고정 저장POST 실패가 아닙니다.

두 snapshot에는 ‘저장 TC 고정 근거 추적’, 정확한 run ID 입력과 **‘현재 권한으로 고정 TC 근거 조회’** 버튼이 있지만 기존 결과 table/fingerprint는 없습니다. `server-tca-panel.tsx:200`은 fixedResult가 주어지면 기존 :215의 결과 section/table/testid 대신 fixedResult를 렌더링합니다. 현재 `server-ledger-tca-panel.tsx:290`이 ServerTcaLineageMount를 제공합니다. `server-tca-lineage-panel.tsx:70` 부근은 이전에 근거를 확인한 같은 ID만 복원하며 **새로 고정한 실행은 사용자가 근거 조회를 요청해야 한다**고 명시합니다.

따라서 기존 자동 결과 DOM을 기다리는 시험과 현재 명시적인 readonly 근거 조회 흐름이 다릅니다. 최소안은 저장/URL 조회 이후 실제 근거 조회 행동을 수행하고 반환된 고정 run/fingerprint·원문 비용·KRW를 대조하는 것입니다. 단순 testid를 다른 제목으로 바꾸고 원문을 확인하지 않는 수리는 안 됩니다. 현재 old table은 자동 표시 경로에서 제외되지만 그 금액·지문 기능을 새 reader가 실제로 제공하는지는 별도 동적 대사가 필요합니다. 본 조사에서는 새 reader를 실행하지 않았으므로 해당 전체 흐름 PASS 또는 제품의 진짜 UI 결함으로 확정하지 않습니다.

특히 zoom 시험의11개 화면 soft 넘침 계측과 이후 고정 금액 확대·긴 한국어 저장 oracle, TC 시험의 Escape/focus·두 클릭 한 번 저장·counts 증가·고정 원문 GET·재방문·비용 오류·빈/부분/전체 행동 oracle은 그대로 유지해야 합니다. 부족한 금액을 새로 계산하거나 unknown을0으로 바꾸는 방법은 제외합니다.

## 경계와 다음 판단

관측한 네 실패 중 mapping 준비·menu 라벨은 현재 선택/문구 계약 차이이고, TC 두 항목은 새 명시 readonly reader 흐름으로의 계약 차이가 강한 근거입니다. snapshot의 별도 provider/billing 안내 오류는 존재하지만 해당 고정POST/GET 성공을 무효로 해석하거나 이번 assertion의 직접 원인으로 단정하지 않습니다. 기존41개 실패였다는 사실은 면제 근거가 아니며 새 수용 oracle을 완화하지 않습니다.

현재 단계의 후속 journeys 실패도 로그에 나타났지만 요청한 최초 네 실패 조사와 구분합니다. 이 문서만으로 후속 시험의 원인이나 전체 v6 PASS/FAIL을 결정하지 않습니다. 모든 최소안은 부모 QA 종료 뒤 별도 승인·실제 fixture/현재 reader 대사를 거친 수정 후보이며 현재 변경은 없습니다.
