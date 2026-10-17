# verified 70개 수용 기준의 독립 의미 감사

이번 읽기 감사의 판정은 **현재 전체 완료 보류**입니다. 기준별 근거는 sufficient 60개, partial 10개, missing 0개로 분류합니다. 이는 원장 상태 변경이나 새 시험 결과가 아니며, partial은 제품 결함 확정과 다릅니다. 실제 원문 조건에 대한 직접 증거와 조합 추론·최신성 공백을 구분했습니다.

실제 작업 폴더는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다. 아래 `E/`는 이 보고서가 있는 `docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/`을 뜻합니다. 수용 원본은 `docs/plans/uiux-diagnostic-improvements/acceptance.json`이며 78개 중 현재 verified_local인 70개만 의미 판정했습니다. 나머지 8개를 자동 승격하지 않습니다. 한국어 문체와 원 조건·수치·확정 수준을 별도로 검토했습니다.

최신 coverage 573a83d5는 진행 중이고 후속380·플랫폼·새 DA는 미완료입니다. 이것과 proposal/conditionVerified 선언을 PASS로 사용하지 않았습니다. 제품·시험·runner·원장·DA 원본을 수정하지 않았고 서버/테스트/build/formatter/QA CLI를 실행하지 않았습니다. 디자인 A/B 점수의 재평가는 담당하지 않았습니다.

## 분류와 현재 소스의 관계

- **sufficient**: 원 given/when/then의 좁은 조건을 직접 실행 assertion·원자료 또는 요구에 적합한 source/문서 대사로 뒷받침합니다. 과거 집중 시험의 유효 범위를 인정한 것이며 현재 전체 제품 품질 통과를 의미하지 않습니다.
- **partial**: 실제 근거는 있으나 원 조건의 일부 직접 assertion, 현재 소스 적용성 또는 종료·복원 근거가 남습니다.
- **missing**: 관련 원시 근거가 없는 경우입니다. 이번 70개에서는 전부 선언만 있는 기준은 확인하지 않았습니다. 다만 연결된 초안/파일 존재 그 자체는 통과 근거가 아니므로 아래 실제 로그와 assertion까지 내려가 확인했습니다.

과거 P/F manifest와 현재를 비교하면 네 제품 파일(server-workspace-client, server-decision-panel, server-investment-panel, investment-fields-editor)이 후속 상태 표시 변경으로 달라졌고 fixture/spec/guard도 달라졌습니다. 따라서 당시 전체 suite를 현재 177개 통과로 재사용하지 않습니다. 표시 helper/DTO와 호출부 수리는 code-review-final-delta 및 L의 14개 시험 범위를, Main grid는 별도 RED/GREEN의 좁은 범위를 인정합니다. API keyset·DTO 권리 경계, 숫자 요약 함수와 대부분의 선택/복구 핵심 source는 해당 원문과 연결해 해석했습니다. manifest가 없다는 이유만으로 직접 assertion 자체를 무효화하지 않고, byte 차이가 있다는 이유만으로 새 제품 회귀를 단정하지도 않았습니다.

## 원시 실행 근거 위치

기준별 표의 한 글자 식별자는 다음 **실제 경로**와 그 옆의 result/source-manifest를 참조합니다. 브라우저 원자료는 `output/playwright/<동일 UUID>/uiux/results.json`의 test status와 JSON attachment를 함께 읽었습니다.

| 식별자 | E/ 아래 실제 로그 경로 | 실제 관찰 범위 |
| --- | --- | --- |
| A | `run-c5f7c229-2f94-461c-946f-f5c70832f5d4/green-api-02.log` | 4파일45시험 PASS, SQL/HTTP/client |
| P | `run-1bb4c538-ced4-4b8c-81db-808fcc4278b5/green-postwrite-recovery-01.log` | 8파일49시험 PASS, 선택·복구·권리·draft |
| V | `run-1d8110c8-eb63-4019-b8f7-e118b1f5b034/green-portfolio-display-01.log` | 2파일14시험 PASS, 고정 이름·권리·이동 guard |
| U | `run-1ace5596-dd9b-4e66-af36-130a03d30590/green-ui-01.log` | 3파일17시험 PASS, 공통 사유·메뉴·요약 |
| D | `run-c8cf8d30-15d4-4aa5-bde3-cba13fc06cfc/green-d02-01.log` | 1파일11시험 PASS, D02 요약·원값 |
| C | `run-06aa0764-e5e8-414f-9077-7ee59993e10f/green-command-error-01.log` | 5파일21시험 PASS, 오류·고정 preview·현금 |
| F | `run-a195862a-7b08-4e16-9a76-98c6a3e0d27c/browser-functional-04.log` | 11개 중8PASS/3FAIL; J08 실패는 R 후속과 분리 |
| R | `run-7d3136d5-adbe-4fb4-a332-a9046b900a43/browser-recovery-05.log` | 4PASS; J03 fault 및 실제 J08 세 종류 |
| H | `run-51252fad-4f73-4875-9cd4-fde802001aa4/browser-hostile-05.log` | 3PASS; 320/390 표시 그래프와 모바일 이동 취소 |
| N | `run-ef5d3611-939f-4777-b529-b55cc0a37c3e/browser-hostile-names-02.log` | 6개 중 이름4PASS/hostile2FAIL; hostile 후속은 H |
| M | `run-3009b768-76c4-41ed-bba0-61daaa47a3e4/browser-visual-04.log` | 2PASS; 30행 viewport/theme·motion 및 공통 셸 |
| Z | `run-39782129-2dfa-4f57-a766-5a11965d6645/browser-native-focus-final.log` | 1PASS; 실제 Chrome200%와 focus |
| I | `run-5ddd3f19-e75a-4a17-9af2-9cf392a46d25/green-preview-invalidation-01.log` | 8PASS; preview/확인 무효화·race·자원 |
| T | `run-b1beb3a7-5ce2-466c-aec6-6efe26b1b883/dom-regression-uiux-01.log` | 181파일1396시험 PASS, 당시 DOM 전체; 현재 전체 coverage 아님 |
| L | `run-55e8d696-7f8d-4ecd-bfc1-ea8dcb465091/green-contract-state-caller-02.log` | 2파일14시험 PASS; 실제 상태 caller6 + 기존 무효화8 |

M 원자료는 S/D02/X01 각320/390/768/1440/1920×light/dark의30행입니다. reduced는 transform=none·transitionDuration=0s·motionPreference=true이며 당시 compositor scale=2는 desktop zoom 증거에서 제외됐습니다. Z는 chrome.tabs zoom=2·DPR1→2·CSS zoom1 유지·CSS 폭1414→707을 기록했습니다. H는 점 영역 약7.31px와 표 버튼 44px 이상/정확 원천 선택을 함께 기록하며 realDatabaseReadVerified=false·realUserRightsVerified=false를 보존합니다. N은 comparisonAvailable=true 및 표시 stress임을 기록합니다.

## 70개 기준별 대사

### UXA-001 · 기준선 보존 — sufficient

- given: 구현을 재개하는 시점입니다.
- when: HEAD·dirty·검토 소스 해시를 기록합니다.
- then: 미커밋 변경을 포함한 기준선과 보호 대상이 식별되고 기존 파일을 되돌리지 않습니다.
- 실제 근거: baseline.json; baseline-files/<SHA>.bin
- 충족·부족 판단: HEAD·branch·dirty 1,134행과 390개 원문을 기록했습니다. 390개 bin의 이름 SHA와 실제 bytes SHA를 모두 대사해 불일치 0개입니다. 뒤의 산출물 사고를 숨기는 무변경 보증은 아니며 그 영향은 077에서 따로 판정합니다.

### UXA-002 · 화면 구분 — sufficient

- given: S 화면과 현대 D02가 존재하는 경우입니다.
- when: 동일 진단 항목의 route/contract를 확인합니다.
- then: U01/U02의 S 범위와 현대 D02/X01 범위가 구분됩니다.
- 실제 근거: 02-screen-and-interaction-spec.md(계획); architecture-review-pass3.md; src/presentation/enterprise/server-screen-definitions.ts
- 충족·부족 판단: S의 11개 경로와 현대 D02/X01의 호출 책임을 실제 source/route 및 계획 범위에서 구분합니다. 같은 진단 번호를 서로 다른 화면에 자동 적용하지 않습니다.

### UXA-003 · 기존 실패 보존 — sufficient

- given: 원래 380개 기록을 인용하는 경우입니다.
- when: 기존 품질 상태를 기록합니다.
- then: 336 통과·41 실패·3 미실행을 이번 UI의 완료율로 바꾸지 않습니다.
- 실제 근거: docs/plans/token-supply-chain-optimization/09-live-verification-ledger.md:220; baseline.json
- 충족·부족 판단: 원 380개 관찰을 336 PASS·41 FAIL·3 미실행으로 기록하고 allRequiredPassed=false를 유지합니다. 이번 UI의 70/78 문서 상태와 분리돼 있습니다.

### UXA-006 · 고정 검사 범위 — sufficient

- given: 제품 코드를 수정하기 전입니다.
- when: S·현대 D02/D04/X01 및 공통 회귀 시나리오를 고정합니다.
- then: 이전 진단용 BLOCKED를 조작하지 않고 새 구현 검사 범위가 보존됩니다.
- 실제 근거: design-plan-prepared.json; design-reverification-procedure.md의 원 plan SHA 대사; docs/plans/uiux-diagnostic-improvements/05-verification-and-acceptance.md
- 충족·부족 판단: 제품 편집 전 별도 구현 run에서 고정한 계획의 SHA 7a6610567172d2ebb2b00734830039c18dccdf0caa0dae629c68ae7bf397d4e0가 식별됩니다. 준비안 존재만 인정한 것이 아니라 기존 frozen 계획/현재 project 입력의 연결을 대사한 기록입니다. 최종 DA 통과는 이 조건에 포함하지 않습니다.

### UXA-007 · 세 형식 계약 — sufficient

- given: legacy/workflow/supply-chain 평가가 있는 경우입니다.
- when: 각 형식의 선택 항목을 정의합니다.
- then: format/version과 원래 ID·지문·고정 개정·대안이 손실 없이 표현됩니다.
- 실제 근거: A; test/integration/http/enterprise/decision-evaluation-options-api.test.ts:237
- 충족·부족 판단: 실제 SQL에 같은 안건의 세 형식을 저장하고 format, fingerprint, caseRevisionId 및 3형식 개수를 응답과 직접 비교합니다. 실제 고객 연결을 증명하지 않습니다.

### UXA-008 · scope cursor — sufficient

- given: 다른 조직·mode·case·개정 필터의 cursor가 주어진 경우입니다.
- when: 목록 요청을 구성합니다.
- then: 다른 문맥의 cursor와 중복 query를 거부하는 계약이 명시됩니다.
- 실제 근거: A; test/integration/db/enterprise/decision-evaluation-options.test.ts:104; HTTP 시험 query 행렬
- 충족·부족 판단: cursor의 조직/mode/안건/개정/sort/version을 각각 바꿔 거절합니다. HTTP 중복 dataMode·잘못된 query는 읽기 전 거절하며 새 데이터 노출이나 쓰기가 없습니다.

### UXA-009 · 읽기만 확장 — sufficient

- given: 이름과 참조가 기존 고정 자료에 있는 경우입니다.
- when: 조회 구조를 설계합니다.
- then: 새 불변 document 필드·엔진 변경·DB migration을 기본 요구로 만들지 않습니다.
- 실제 근거: architecture-review-pass3.md; code-review-final-delta.md; quality-repair-code-review.md; src/infrastructure/persistence/enterprise-document-registry.ts
- 충족·부족 판단: 이름 투영·표시 DTO는 읽기 확장입니다. 후속 portfolio v2 dispatcher 호환 수리는 있었지만 불변 document 필드·계산 엔진·DB migration을 새로 요구하지 않았습니다. 거대한 기존 dirty 전체를 이번 변경으로 취급하지 않습니다.

### UXA-010 · 페이지 완전성 — partial

- given: 21개 이상·동률 createdAt·세 형식의 데이터가 있는 경우입니다.
- when: 끝까지 다음 목록을 읽습니다.
- then: 안정적인 순서이며 누락·중복이 없고 nextCursor=null로 끝납니다.
- 실제 근거: A; F(J02 PASS); test/integration/db/enterprise/decision-evaluation-options.test.ts:53; HTTP 시험 :237
- 충족·부족 판단: 동률 25개를 20/5로 읽어 SQL 정렬 전체와 비교하고 nextCursor=null·고유 ID 25개를 확인합니다. 다만 이 25개는 같은 평가의 단일 형식 복제입니다. 세 형식 양성은 별도 3건 HTTP 시험입니다. 원 given의 세 형식과 동률 21개 이상을 함께 관찰한 직접 증거와, 공통 keyset/reader 경로를 조합한 추론을 구분해야 합니다. 임의의 모든 조합 행렬을 추가 요구하지 않습니다.

### UXA-011 · 과거 이름 — sufficient

- given: 고정 평가 뒤 현재 안건/대안의 이름이 변경된 경우입니다.
- when: 평가 선택 항목을 읽습니다.
- then: 평가가 참조한 고정 이름을 반환하고 현재 이름으로 덮지 않습니다.
- 실제 근거: V; test/integration/application/enterprise/decision-portfolio-view.test.ts의 current head 이름 변경 시험; A
- 충족·부족 판단: 현재 head 이름을 바꾸고 페이지 밖 과거 선택·비교의 고정 이름과 지문을 비교합니다. 목록 전용 reader도 고정 개정을 읽으며 현재 이름으로 대체하지 않습니다.

### UXA-012 · 파생 권리 — sufficient

- given: 목록 처리 중 membership 또는 비선택 대안의 근거가 회수된 경우입니다.
- when: 동일 목록을 반환하려고 합니다.
- then: 기존 접근 검사 수준으로 거부하고 제한된 이름·금액·개수를 새로 노출하지 않습니다.
- 실제 근거: A; V; test/integration/http/enterprise/decision-evaluation-options-api.test.ts:267
- 충족·부족 판단: 실제 두 번째 snapshot 직전에 비선택 대안의 권리를 회수하고 전체 목록을 거절합니다. 단순 부분 필터나 합성 브라우저 403만으로 판단하지 않습니다. membership 검사와 각 전용 형식 접근 검사를 함께 유지합니다.

### UXA-013 · HTTP 입력과 자료 모드 — sufficient

- given: 정상 demo/합성 customer 요청과 요청 mode-참조 mode 불일치·잘못된 query가 있는 경우입니다.
- when: 새 GET을 호출합니다.
- then: 정상인 두 모드는 각 scope에서 읽히고 불일치·잘못된 query만 계약대로 거부합니다.
- 실제 근거: A; test/integration/http/enterprise/decision-evaluation-options-api.test.ts
- 충족·부족 판단: 정상 demo/합성 customer HTTP, mode 불일치, query 반례를 직접 실행했습니다. customer fixture는 실제 고객 계정·자료 검증이 아닙니다.

### UXA-014 · GET 무쓰기 — sufficient

- given: 정상 평가 목록을 읽기 전후입니다.
- when: GET을 반복 호출합니다.
- then: 평가·선택·예산·감사 사건이 추가되지 않고 고정 지문이 같습니다.
- 실제 근거: A; F(J02); HTTP 시험 :101; integration.spec.ts:147
- 충족·부족 판단: 반복 GET 전후 저장 테이블 count와 응답을 비교하고 SQL 쓰기 query 0개를 확인합니다. J02 witness도 전후 동일합니다. 표시 목록 GET이 선택·예산·감사 사건을 추가한 증거는 없습니다.

### UXA-015 · client 취소와 Next 연결 — sufficient

- given: 조회 중 취소와 정상적인 소유 Next 경로가 주어진 경우입니다.
- when: client를 취소하고 실제 Next GET도 호출합니다.
- then: 취소가 빈 목록으로 바뀌지 않고 실제 GET이 연결된 factory의 no-store 응답에 도달합니다.
- 실제 근거: A; F(J02); API client 시험 :50; integration.spec.ts:121
- 충족·부족 판단: AbortError를 그대로 거부하고 대체 쓰기 요청을 보내지 않는 assertion이 있습니다. 실제 Next 응답의 no-store 및 actual-next-http transport header도 관찰했습니다. 현재 hook의 취소·세대 검사와 연결하며 취소를 빈 성공 목록으로 바꾸지 않습니다.

### UXA-016 · 종속 선택 — sufficient

- given: 안건과 평가/대안을 선택한 상태입니다.
- when: 안건 또는 평가를 변경합니다.
- then: 안건 변경은 평가·대안·지문을 비우고 평가 변경은 대안을 다시 선택하게 합니다.
- 실제 근거: P; portfolio-choice-draft.test.ts:113; portfolio-choice-selector.test.tsx:34
- 충족·부족 판단: 평가 교체 시 대안/자원 확인과 이전 고정 표시를 비우고, 선택 해제 시 참조·대안이 사라집니다. 안건 선택 controller의 reset 경로와 같은 상태 모델을 사용합니다.

### UXA-017 · 늦은 응답 — sufficient

- given: 조직/mode/session 변경 직전의 요청이 지연된 상태입니다.
- when: 새 문맥으로 바꾼 뒤 이전 응답을 받습니다.
- then: 이전 이름·선택·cursor·오류가 새 문맥에 나타나지 않습니다.
- 실제 근거: P; portfolio-choice-options.test.tsx:99; src/app/enterprise/server/use-portfolio-choice-options.ts
- 충족·부족 판단: 지연 목록과 안건 변경 직전 오류를 버리는 직접 회귀가 있습니다. 직접 rerender는 session 변경이고, 조직/mode 영향은 scope 검사·문맥 의존성과 세대 무효화 source로 대사한 부분입니다. 조직×mode×session 전체 브라우저 행렬을 실행했다고 주장하지 않습니다.

### UXA-018 · 목록 상태 — sufficient

- given: 0건·권한 오류·다음 페이지가 각각 존재하는 경우입니다.
- when: 선택기를 조회합니다.
- then: 빈 목록·실패·일부 범위가 구분되고 목록 밖 선택은 안정적인 ID로 유지됩니다.
- 실제 근거: P; F(J02); portfolio-choice-options/selector/draft 시험
- 충족·부족 판단: 0건 안내, 422와 권리 오류의 구별, 403 후 안건 이름/cursor 제거, 자동 선택 금지, 페이지 밖의 현재 권리로 확인한 네 참조 복원이 직접 assert됩니다. 20/5 페이지 관찰과 함께 일부 범위 상태를 구분합니다.

### UXA-019 · 복사 없는 구성 — partial

- given: 후보가 0건인 조합과 허용된 4개 고정 후보가 있는 경우입니다.
- when: 후보 4개를 선택해 저장·미리보기·고정합니다.
- then: UUID·지문을 타이핑하거나 복사하지 않고 정확한 네 참조가 서버에 저장됩니다.
- 실제 근거: P; F(J01 PASS); test/e2e/uiux/integration.spec.ts:18; output/playwright/a195862a-7b08-4e16-9a76-98c6a3e0d27c/uiux/results.json의 stored-reference-proof
- 충족·부족 판단: 빈 후보 추가와 이름으로 네 후보를 골라 실제 201 저장·preview·freeze·reload한 증거가 있습니다. 그러나 selected.caseRevisionId는 optional이며 실제 값이 채워지지 않습니다. 서버 응답은 평가 ID·대안 개정 ID·평가 지문 3개만 비교합니다(:65~67). 안건 개정 ID를 포함한 네 참조 전부의 실제 저장 일치는 직접 증거가 부족합니다. selector/draft 단위 증거와 같은 것으로 확대하지 않습니다.

### UXA-020 · 불완전 후보 — sufficient

- given: 평가/대안을 선택하지 않았거나 의존 후보를 제거하려는 상태입니다.
- when: 저장 또는 제거를 실행합니다.
- then: 가짜 ID/hash를 전송하지 않고 필요한 선택·관계 수정의 이유를 표시합니다.
- 실제 근거: P; portfolio-choice-draft.test.ts:47, :89, :126; portfolio-choice-editor-recovery.test.tsx
- 충족·부족 판단: 불완전 후보 변환 null, 잘못된 UUID 거절, 품질 제약/선행 의존 후보 제거 차단과 사유, 동시 두 실패 뒤 숨은 참조 저장 차단을 확인합니다. 이전의 유효하지 않은 자원 문자열만으로 자원 반례를 주장하지 않으며 I의 유효 UUID 차단을 함께 읽습니다.

### UXA-021 · 현재와 과거 분리 — sufficient

- given: 고정 후 이름·후보·시작/준비 시각을 각각 변경하고 이전 요청이 지연된 상태입니다.
- when: preview·확인 dialog·현재 명령과 과거 출력을 확인합니다.
- then: 세 변경 모두 preview/dialog를 무효화하고 현재 명령을 차단하며 늦은 응답이 복원하지 않습니다. 과거 출력은 이전 평가임을 명시하고 자원 참조 불일치/미확인은 저장을 막습니다.
- 실제 근거: I; L; uxp021-evidence-followup.md; server-investment-preview-invalidation.test.tsx
- 충족·부족 판단: 이름/후보/시작/준비 시각의 각 독립 편집, 열린 확인/preview 무효화, 지연 preview/freeze 미복원, 이전 평가 export와 유효 자원 연결 차단 8개가 실제 통과했습니다. L도 같은 8개를 포함합니다. native modal 뒤 마우스 편집을 관찰한 시험은 아닙니다.

### UXA-022 · 고정 이름 표시 — sufficient

- given: 이름/시간이 같고 고정 개정이 다른 평가가 있는 경우입니다.
- when: X01 목록을 읽습니다.
- then: 고정 당시 이름·기간·저장 시각과 안정적인 구분으로 평가를 구별합니다.
- 실제 근거: P; V; F(J04); portfolio-choice-selector.test.tsx:66; decision-portfolio-screen.test.tsx
- 충족·부족 판단: 동일 이름·개정·시각의 평가도 전체 안정 참조로 구분합니다. 고정 이름/기간/저장 시각·개정은 투영하고 current head 이름 변경으로 과거 표시를 덮지 않는 SQL 증거와 저장 복원을 함께 확인합니다.

### UXA-023 · 선택 보존 — sufficient

- given: 선택·비교 평가가 현재 페이지 밖에 있는 상태입니다.
- when: 다음 페이지·새로고침·고정 URL을 엽니다.
- then: ID+지문 쌍이 유지되고 최신 평가를 자동 선택하지 않습니다.
- 실제 근거: P; V; F(J04); decision-portfolio-client.test.tsx:25
- 충족·부족 판단: 다음 페이지 요청에도 선택 evaluationId와 fingerprint를 유지하고 명시 선택/해제를 URL로 전달합니다. 미선택 상태에서 최신 평가를 만들지 않는 assertion과 고정 링크 재조회가 있습니다.

### UXA-024 · 문서 불변 — sufficient

- given: 표시 DTO를 추가하기 전후입니다.
- when: 기존 평가를 다시 읽습니다.
- then: 저장 document·fingerprint·세 형식 결과와 현재 권리 검사가 그대로입니다.
- 실제 근거: A; V; decision-portfolio-view.test.ts; portfolio registry v1/v2 수리 증거
- 충족·부족 판단: 세 전용 형식 읽기와 과거 document/fingerprint의 동일성 및 현재 권리 재검사를 확인합니다. 후속 dispatcher가 portfolio v2를 읽도록 바뀐 사실은 별도 호환 수리이며 원문·엔진 변경으로 숨기지 않습니다.

### UXA-025 · 두 번 이동 — sufficient

- given: 미저장 변경이 없는 390px S 화면입니다.
- when: 화면 이동을 열고 목적지를 누릅니다.
- then: 2회 선택으로 11개 중 어느 화면에도 이동하며 기본 상태에 11개 링크가 펼쳐져 있지 않습니다.
- 실제 근거: U; F의 J05 11개 목적지 PASS; integration.spec.ts:269
- 충족·부족 판단: 390px의 접힌 summary를 연 뒤 각 실제 링크로 이동하는 반복을 실행했습니다. 기본 details.open=false·11링크의 hidden 상태도 DOM에서 확인합니다. default 링크가 항상 펼쳐진 화면으로 통과시키지 않습니다.

### UXA-026 · 키보드 확정 — sufficient

- given: S 메뉴가 접힌 상태입니다.
- when: Enter/Space로 열고 Tab/Enter로 목적지를 선택합니다.
- then: 탐색만으로 이동하지 않고 현재 항목·이름을 읽을 수 있으며 닫으면 초점이 복귀합니다.
- 실제 근거: U; F의 J05 PASS; integration.spec.ts:269; server-screen-navigation.tsx
- 충족·부족 판단: Enter/Space·Tab/Enter와 Escape 닫기를 확인하고 탐색 중 URL 불변, summary focus 복귀, 현재 화면 이름/aria-current를 검사합니다. 단순 unit keydown만 근거로 삼지 않습니다.

### UXA-027 · 문맥 유지 — sufficient

- given: 조직/mode·서비스 개정·기간·비용 기준이 있는 주소입니다.
- when: S 목적지 링크를 만듭니다.
- then: 허용된 typed context를 보존하고 다른 scope/무관한 query를 무조건 복제하지 않습니다.
- 실제 근거: U; F의 J05/J06; src/presentation/enterprise/enterprise-shell.tsx:50
- 충족·부족 판단: source는 typed 조직/mode/서비스 개정/기간/시간대/recognitionBasis 등을 목적지에 설정합니다. 현재 주소의 무관한 query를 복제하는 방식이 아니며 단위 링크에서 fingerprint 비복제, 실제 Next에서 조직/mode 유지가 확인됩니다. 모든 필드를 각각 browser assert한 것으로 확대하지 않습니다.

### UXA-028 · 이동 취소 — sufficient

- given: 미저장 투자 초안에서 새 메뉴를 선택한 상태입니다.
- when: '계속 편집'을 선택합니다.
- then: URL·이름·후보·업무 설정이 유지되고 원래 조작점으로 초점이 돌아갑니다.
- 실제 근거: V; F; H의 J05/J06 PASS; integration.spec.ts:215
- 충족·부족 판단: 계속 편집 뒤 이름·후보 check·scale·평가/대안·URL·focus를 직접 비교합니다. 후속 H에서도 같은 실제 모바일 취소 여정이 통과했습니다.

### UXA-029 · 명시적 폐기 — sufficient

- given: 미저장 초안에서 이동을 확인하는 상태입니다.
- when: '변경 버리고 이동'을 선택합니다.
- then: 추가 저장 없이 목적지로 이동하며 과거 고정 기록은 바뀌지 않습니다.
- 실제 근거: V; F; H; integration.spec.ts:262
- 충족·부족 판단: 명시 폐기 뒤 계약 화면으로 이동하고 관찰한 POST/쓰기 배열이 비어 있습니다. 단위 push 1회와 서버 witness/고정 기록 경계도 함께 확인합니다.

### UXA-030 · 보존 범위 명시 — sufficient

- given: 직접 URL/새로고침/뒤로가기를 시험하는 경우입니다.
- when: 저장된 고정 참조를 다시 엽니다.
- then: 저장 참조는 복원하되 모든 이동에서 미저장 초안을 복원하는 기능이 완료됐다고 주장하지 않습니다.
- 실제 근거: F(J01 reload/J04 고정 URL); code-review-pass3.md; docs/plans/PLAN_uiux-diagnostic-improvements.md
- 충족·부족 판단: 저장된 고정 참조를 다시 읽는 실증과 URL/조회 경로가 있습니다. 저장 참조의 복원과 모든 이동의 미저장 초안 영구 복원을 구분하며 후자를 완료했다고 주장하지 않습니다. 모든 back/refresh 조합을 새로 요구하지 않습니다.

### UXA-031 · 분모 설명 — sufficient

- given: 공동 충족 원가/건수를 표시하는 경우입니다.
- when: D03/D04를 읽습니다.
- then: 같은 모집단의 직접 관측·품질과 서비스 기준·누락·단위가 드러납니다.
- 실제 근거: D; T; supply-chain-followup-comparison.test.tsx:60; supply-chain-display-labels.ts
- 충족·부족 판단: D03/D04에서 같은 관측 모집단·품질/서비스 기준·직접 공동 건수·누락·단위를 설명하며 0/미확인/적용 없음 반례를 직접 assert합니다. 실제 고객 표본이나 실측 정당성을 인증하는 증거는 아닙니다.

### UXA-032 · 원값 보존 — sufficient

- given: 0·음수·미확인·분모 0 사례가 있는 경우입니다.
- when: 라벨 수정 전후를 비교합니다.
- then: 금액/단위/원값·null/0·현금/기간 원가가 그대로입니다.
- 실제 근거: D; P; T; H; decision-supply-chain-comparison.test.tsx:192, :250
- 충족·부족 판단: 실제 0·unknown·분모 0/null·부분합·원 통화·음수 차이를 DOM으로 비교합니다. H에는 안전 정수보다 큰 금액 문자열·0·미확인·음수 원값도 있습니다. 라벨 수정이 새 계산을 만든 것으로 취급하지 않습니다.

### UXA-033 · 내부 용어 위치 — sufficient

- given: X01 제목·일반 안내를 확인하는 경우입니다.
- when: 해당 화면과 근거 상세를 읽습니다.
- then: 설명 없는 G번호/joint는 일반 표현에서 빠지고 추적 원문은 상세에 남습니다.
- 실제 근거: P; C; decision-portfolio-screen.test.tsx의 고정 제약 한국어 설명 시험
- 충족·부족 판단: 일반 제목/제약은 한국어이며 원 G번호·원문 사유는 근거 상세에 보존됩니다. 표시 전용 변경이며 긴 날짜의 가독성 문제를 원문 누락으로 혼동하지 않습니다.

### UXA-034 · 기술 원문 보존 — sufficient

- given: 상세에 있는 기술 참조가 필요한 경우입니다.
- when: 근거 상세를 엽니다.
- then: 원래 ID/지문/형식/엔진을 정확히 읽을 수 있으며 수정 필드가 아닙니다.
- 실제 근거: P; C; F(J04); decision-portfolio-screen.tsx; server-command-error-view.test.tsx
- 충족·부족 판단: 고정 원천 drawer와 접힌 오류 상세에서 ID/지문/format/engine 및 원 code/HTTP/requestId가 표시됩니다. 해당 값은 편집 input이 아니라 읽기 근거입니다. payload와 표시의 source 연결을 확인합니다.

### UXA-035 · 정확한 대상 — partial

- given: 선택 평가와 비교 평가가 다른 경우입니다.
- when: 각 근거를 엽니다.
- then: 각각의 고정 이름·기간·참조를 표시하고 혼합하지 않습니다.
- 실제 근거: N의 이름 4개 PASS; output/playwright/ef5d3611-939f-4777-b529-b55cc0a37c3e/uiux/results.json; names.spec.ts:230
- 충족·부족 판단: selected/comparison의 각 근거를 실제 제공된 서로 다른 평가 ID로 열고 지문·URL ID를 비교했습니다. attachment의 comparisonAvailable=true를 확인했으므로 conditional branch를 미실행 양성으로 추정한 것이 아닙니다. 그러나 원자료의 두 평가 지문은 같은 값이며 stress한 후보 이름도 두 대상에 같은 값으로 넣습니다. 따라서 서로 다른 이름·기간·고정 참조 payload를 섞는 경우를 이 실행만으로 구별했다고 확대할 수 없습니다. selected/comparison을 별도로 찾는 현재 source는 구현 근거이며, 실제로 구별되는 대상의 drawer 원값 대사는 남습니다. 이름은 표시 stress stub이며 실제 저장 이름 변경과 구분합니다.

### UXA-036 · 권리 변경 — sufficient

- given: 상세가 열린 동안 권리가 회수되거나 평가가 교체된 경우입니다.
- when: 새 조회 결과를 적용합니다.
- then: 이전 민감 이름/금액/상세가 남지 않습니다.
- 실제 근거: P; R(J03); decision-portfolio-client.test.tsx:81; D의 projection 교체 시험
- 충족·부족 판단: 열린 drawer에서 현재 권리 재조회 실패 시 민감 금액/그림/drawer가 사라집니다. 평가 교체 시 상세 닫기와 session 지연 응답 제거도 assert합니다. 브라우저 403은 transport fault이며 실제 SQL 권리 회수는 A/V에서 보충합니다.

### UXA-037 · 판정 무변경 — sufficient

- given: 서버의 세 eligibility·rank null·부분 원가가 주어진 경우입니다.
- when: 요약을 만듭니다.
- then: 서버 판정/순위/금액/selectionRecommended:false가 바뀌지 않습니다.
- 실제 근거: U; D; supply-chain-decision-summary.test.ts:32
- 충족·부족 판단: 세 eligibility·rank null·부분 원가와 selectionRecommended=false를 원 source와 비교하고 입력 불변을 assert합니다. 화면 요약이 서버 판정을 재계산하지 않습니다.

### UXA-038 · 필수 차이 — sufficient

- given: 위반 조건과 미확인 조건이 함께 있는 경우입니다.
- when: 요약을 만듭니다.
- then: 미충족과 미확인을 구분하고 missingEvidence-only도 누락하지 않습니다.
- 실제 근거: U; D; supply-chain-decision-summary.test.ts:61, :84
- 충족·부족 판단: failed/unknown을 분리하고 checks 통과 + missingEvidence-only 조합도 누락하지 않는 실제 경계 시험입니다.

### UXA-039 · 빈 상태와 0 구분 — sufficient

- given: rows 없음·실제 0·unknown·분모 0 사례가 있는 경우입니다.
- when: 요약을 읽습니다.
- then: 각각 별도 상태이며 가상 후보·가상 금액·분모 계산을 만들지 않습니다.
- 실제 근거: U; D; P; supply-chain-decision-summary.test.ts:96
- 충족·부족 판단: rows=[]는 후보/금액을 만들지 않고, 실제 0과 unknown 및 분모 0을 별개로 유지합니다. 목록의 자동 최신 선택 금지 증거도 함께 읽습니다.

### UXA-040 · 요약 우선 — sufficient

- given: 비교가 준비된 D02입니다.
- when: 데스크톱/모바일 상단을 읽습니다.
- then: 판단 범위·막힌 조건·다음 확인이 표 전체를 정독하기 전에 식별됩니다.
- 실제 근거: D; F(J07 PASS); M의 D02 5너비×2테마 관찰
- 충족·부족 판단: DOM에서 요약이 표보다 앞이고 실제 화면에서 현재 범위·막힌 조건·다음 확인이 보입니다. 이는 순서와 식별성의 확인이며 실제 고객의 정독 시간이나 만족을 측정한 결론은 아닙니다.

### UXA-041 · 근거 연결 — partial

- given: 서로 다른 대안 2개가 있는 경우입니다.
- when: 각 요약의 근거 보기를 선택합니다.
- then: 선택한 대안과 같은 projectionHash의 상세만 열립니다.
- 실제 근거: D; F(J07); test/unit/presentation/enterprise/decision-supply-chain-comparison.test.tsx:121; test/e2e/uiux/integration.spec.ts:190
- 충족·부족 판단: D02 unit은 미확인 후보 한 개의 dialog 제목을, J07은 첫 근거 버튼 뒤 dialog 존재를 assert합니다. 서로 다른 두 대안 각각의 원천 identity와 동일 projectionHash 상세를 실제 Next에서 대사한 assertion은 없습니다. source의 같은 projection/id 전달은 구현 근거이나 두 대상의 HTTP/DOM 직접 검증을 대신하지 않습니다.

### UXA-042 · 이전 결과 — sufficient

- given: 새 분석 중이거나 실패 후에 이전 결과를 표시하는 경우입니다.
- when: 고정 행동을 확인합니다.
- then: 이전 조건 표지가 있고 새 조건의 현재 결과로 고정할 수 없으며 access 실패 시 제거됩니다.
- 실제 근거: T; D; decision-supply-chain-workspace.test.tsx:408, :458
- 충족·부족 판단: 503/자료 한도에서는 이전 완료 결과 표지와 원값을 유지하고 고정 disabled·onFrozen 미호출을 직접 검사합니다. 원천 권리/read_again/session 변화에는 이전 표를 제거하는 반례도 있습니다.

### UXA-043 · 사실 보존 — sufficient

- given: 합성·부분 원가·고정 평가 화면입니다.
- when: 안내를 정리합니다.
- then: 모드/자료 범위/선택·승인·지급의 구분을 여전히 찾을 수 있습니다.
- 실제 근거: C; P; M; task-observation-final.md의 화면 문구 읽기
- 충족·부족 판단: 합성·부분 원가·고정 조건과 선택/승인/지급 구분을 source 및 실제 화면 기록에서 찾았습니다. 현금/기간 원가 분리 시험과 실현 ROI·실측을 주장하지 않는 문구가 유지됩니다.

### UXA-044 · 경고 발견 — sufficient

- given: 상시 안내와 새 오류가 동시에 존재하는 경우입니다.
- when: 화면을 읽습니다.
- then: 새 경고의 원인과 복구가 공통 설명보다 명확하게 나타납니다.
- 실제 근거: C; R(422); server-command-error-view.test.tsx; server-investment-panel.tsx
- 충족·부족 판단: 공통 합성 안내와 별도로 현재 오류는 업무 원인·보존 상태·복구를 role=alert로 먼저 제시하고 원문은 details에 둡니다. 실제 422 후 수정/복구가 assert됩니다. 모든 경고색 대비 인증으로 확대하지 않습니다.

### UXA-045 · 정보 대안 — sufficient

- given: 중요한 조건을 상세로 옮기려는 경우입니다.
- when: 접힌 기본 상태를 확인합니다.
- then: 결정을 막는 조건은 숨기지 않고 상세 원문으로 이어집니다.
- 실제 근거: D; F(J07); decision-supply-chain-comparison.tsx; P
- 충족·부족 판단: fail/unknown/missingEvidence 조건과 다음 확인은 기본 상태에 남고 기술 원문만 상세로 이어집니다. X01 고정 제약 기본 표시도 직접 DOM assertion이 있습니다.

### UXA-046 · 날짜 사유 — sufficient

- given: 전환 날짜가 없는 경우입니다.
- when: 계약 비교 버튼을 읽습니다.
- then: 전환 시점 선택 안내가 보이고 서버 미연결로 표시되지 않습니다.
- 실제 근거: U; screen-primitives.test.tsx:66
- 충족·부족 판단: 실제 계약 화면을 전환 날짜 없이 렌더하고 날짜 선택 사유와 accessible description, 서버 미연결 문구 부재를 assert합니다. 단순 사유 문자열 fixture만의 결과가 아닙니다.

### UXA-047 · 사유 분류 — sufficient

- given: busy·권한·선택·연결 조건이 주어진 경우입니다.
- when: 각 비활성 행동을 읽습니다.
- then: 사유가 실제 원인과 일치하며 처리 중에는 중복 명령이 나가지 않습니다.
- 실제 근거: U; P; R; action-reason-classification.json; acceptance-semantic-final-review.json의 staticCallerAudit
- 충족·부족 판단: 사유5종의 DOM 표시·disabled 클릭 미호출과 실제 hook busy 중복 차단, recovery caller를 연결합니다. 160개 caller의 source 조건별 분류와 투자3곳을 별도로 대사합니다. 163곳 전부를 실제 브라우저에서 눌렀다는 주장은 아닙니다.

### UXA-048 · 접근 가능한 이유 — partial

- given: 키보드/터치 사용자가 사용하는 경우입니다.
- when: 비활성 버튼 주변 설명을 읽습니다.
- then: title/hover 없이도 사유와 필요한 행동을 확인할 수 있습니다.
- 실제 근거: U; M; Z; screen-primitives.test.tsx:38
- 충족·부족 판단: title/hover 없이 눈에 보이는 사유·aria-describedby와 disabled 클릭 차단은 직접 입증됩니다. 그러나 Z의 키보드 관찰은 활성 control의 focus이며 비활성 버튼 주변 사유를 키보드/터치로 읽는 구체 관찰과 같지 않습니다. 원 verification의 대표 키보드·터치 읽기 근거를 보강해야 합니다.

### UXA-049 · 원인과 복구 — sufficient

- given: 대표 오류 5종이 주어진 경우입니다.
- when: S 화면에 오류를 표시합니다.
- then: 첫 문장에서 원인·보존 상태·다음 행동을 읽고 기술 값은 상세에 남습니다.
- 실제 근거: C; P; R; server-workspace-command-error.test.tsx
- 충족·부족 판단: 401/403/409/422/500와 응답 유실의 업무 설명·기술 상세를 실제 시험합니다. 보존을 허용하는 오류와 가리는 권리 오류를 분리하고 복구 행동도 source와 브라우저에서 확인합니다.

### UXA-050 · 충돌 — sufficient

- given: 저장 중 409가 발생한 경우입니다.
- when: 최신 조회와 같은 요청의 재시도를 구분합니다.
- then: 입력을 허용 범위에서 보존하고 자동 덮어쓰기/새 키로 재시도하는 동작이 없습니다.
- 실제 근거: P; R의 실제 경쟁 개정 409 PASS; recovery.spec.ts:245
- 충족·부족 판단: 원 초안을 보존하고 명시 비교→기준 적용 후에만 새 CAS/키로 저장합니다. 비교 GET의 연결/서버 실패에서도 초안을 유지하는 후속 회귀가 있습니다. 네트워크 동일 요청 재시도와 충돌 기준 변경을 혼동하지 않습니다.

### UXA-051 · 권리 회수 — sufficient

- given: 403 또는 근거 회수가 발생한 경우입니다.
- when: 오류 복구 화면을 엽니다.
- then: 제한된 값을 제거하고 모든 입력을 보존한다는 거짓 문구를 표시하지 않습니다.
- 실제 근거: P; R(J03); A/V의 SQL 권리 회수
- 충족·부족 판단: 403 후 같은 조직의 모든 후보 이름·선택·cursor·숨은 저장 참조를 제거합니다. 제한된 입력도 모두 보존한다는 문구는 제거됐습니다. 실제 DB 권리와 브라우저 fault가 별도라는 provenance를 유지합니다.

### UXA-052 · 사건 분리 — sufficient

- given: preview→저장→고정→선택 흐름입니다.
- when: 각 단계의 UI와 서버 기록을 비교합니다.
- then: 고정이 선택/승인/지급으로 표시되지 않고 기존 전이만 수행합니다.
- 실제 근거: F(J01 witness); P; C; R
- 충족·부족 판단: preview·저장·freeze는 원래 사건을 수행하며 J01 전후 decisions 수는 3→3입니다. 원문과 UI는 선택/한도 승인/지급을 별도 기록으로 표시합니다. 고정을 승인·실측·지급으로 해석하지 않습니다.

### UXA-053 · 미확정 재전송 — sufficient

- given: 서버 결과의 응답이 유실된 경우입니다.
- when: 동일 요청을 명시적으로 재시도합니다.
- then: 기존 키/본문으로 처리하며 중복 선택/고정이 생기지 않습니다.
- 실제 근거: P; R의 응답 유실 PASS; recovery.spec.ts:59
- 충족·부족 판단: 서버가 실제 저장한 응답만 abort한 뒤 같은 key/body·같은 revision을 돌려받고 audit가 1회 증가한 뒤 추가 증가하지 않는 witness를 비교합니다. 가짜 성공 응답으로 중복 없음만 추정하지 않습니다.

### UXA-054 · 오래된 표시 차단 — sufficient

- given: scope·평가·권리가 바뀐 후 이전 응답이 도착한 경우입니다.
- when: 상세/버튼/요약을 확인합니다.
- then: 이전 민감 자료가 복원되지 않고 현재 참조와 일치하지 않는 명령은 비활성입니다.
- 실제 근거: P; I; T; R; portfolio-choice-editor-recovery/decision-portfolio-client 시험
- 충족·부족 판단: 권리·session·참조 변경 뒤 늦은 목록/preview/freeze의 재등장을 막고 현재 참조 불일치의 명령은 차단합니다. HTTP fault와 SQL 권리 회수는 앞의 별도 원시 근거로 연결합니다.

### UXA-055 · 누름 영역 — sufficient

- given: 고립 점과 근접 점이 있는 그래프입니다.
- when: 실제 CSS 영역과 터치 선택을 측정합니다.
- then: 44px 목표 또는 명확한 동등 선택 경로를 제공하고 작은 SVG 수치만으로 PASS를 판정하지 않습니다.
- 실제 근거: H; output/playwright/51252fad-4f73-4875-9cd4-fde802001aa4/uiux/results.json; hostile.spec.ts:136
- 충족·부족 판단: 실제 점 영역은 약 7.31px로 작으며 44px 직접 점 목표를 달성했다고 하지 않습니다. 같은 그림의 표 근거 버튼 44×44 이상 실측과 touch 선택이라는 동등 경로를 직접 검사합니다. 표시 stub의 영역 확인이며 실제 저장/권리를 증명하지 않습니다.

### UXA-056 · 겹침 정확성 — sufficient

- given: 같거나 가까운 좌표에 여러 대안이 있는 경우입니다.
- when: 원하는 대안을 선택합니다.
- then: 확대한 투명 영역 때문에 다른 대안이 열리지 않고 목록/표에서 정확히 선택합니다.
- 실제 근거: H; hostile.spec.ts:136~178
- 충족·부족 판단: 동일 좌표 2점·1px 미만 근접점을 기하로 확인한 뒤 각 정확한 이름/수요 행의 표 버튼을 touch하고 해당 manifestHash·원금액 drawer를 확인합니다. 확대 투명 영역으로 다른 대안을 여는 방식이 아닙니다.

### UXA-057 · 키보드·표 유지 — sufficient

- given: 마우스를 쓰지 않는 경우입니다.
- when: Enter/Space와 표의 근거 버튼을 사용합니다.
- then: 동일 고정 근거가 열리고 focus/name/desc가 유지됩니다.
- 실제 근거: H; hostile.spec.ts:185~195; Z
- 충족·부족 판단: 그래프 점 Enter/Space, aria-describedby, drawer의 같은 manifest와 닫은 뒤 원점 focus를 실제 assert합니다. 표 touch 경로도 같은 원천을 확인합니다. 표시 반례 범위의 확인입니다.

### UXA-058 · 이름 구분 — sufficient

- given: 같은 접두사와 다른 접미사를 가진 긴 자료 2개가 있는 경우입니다.
- when: 320/390px에서 읽습니다.
- then: title/hover 없이 전체 이름을 구별합니다.
- 실제 근거: N의 이름4개 PASS; names.spec.ts; name-projection-proof
- 충족·부족 판단: 320/390에서 공통 긴 접두사·서로 다른 접미사를 가진 S/X01 이름을 span/상세의 원문·range·ellipsis 부재로 비교했습니다. title/hover에 의존하지 않습니다. 표시 DTO만 stress했으며 실제 저장 이름을 변경한 증거는 아닙니다.

### UXA-059 · 수치 보존 — sufficient

- given: 큰 값·음수·0·미확인 값이 있는 경우입니다.
- when: 표와 상세를 비교합니다.
- then: 숫자/단위/부호를 자르거나 0과 미확인을 합치지 않습니다.
- 실제 근거: D; H; hostile.spec.ts:202~229
- 충족·부족 판단: 큰 정밀 문자열·음수·0·미확인을 표/상세와 직접 대사합니다. 표 overflow 영역 안에 원문 수치를 유지하며 unknown을 0으로 합치지 않습니다.

### UXA-060 · 확대 읽기 — sufficient

- given: 브라우저를 200% 확대한 경우입니다.
- when: 자료 표와 근거 행동을 사용합니다.
- then: 필요한 표만 자체 스크롤하며 내용·행동이 잘리거나 페이지 밖에 숨지 않습니다.
- 실제 근거: Z; output/playwright/39782129-2dfa-4f57-a766-5a11965d6645/uiux/results.json의 native-zoom-proof; native-zoom.spec.ts
- 충족·부족 판단: chrome.tabs zoom=2, DPR 1→2, CSS zoom=1 불변, CSS 폭 1414→707 및 scrollWidth=699를 S/D02/X01에서 관찰했습니다. 표와 control focus도 유지합니다. 이전 M의 compositor scale=2만으로 desktop zoom을 증명하지 않았습니다.

### UXA-061 · 움직임 감소 — sufficient

- given: prefers-reduced-motion:reduce 설정입니다.
- when: 버튼을 누릅니다.
- then: scale이 적용되지 않고 색/테두리/문구 반응은 유지됩니다.
- 실제 근거: M; viewport-and-motion-proof; src/presentation/enterprise/screens.module.css의 reduce 분기
- 충족·부족 판단: reduce=true에서 실제 mousedown의 computed transform=none, transitionDuration=0s가 기록됐고 버튼 enabled와 후속 동작을 유지합니다. 색/테두리·문구는 source의 비변형 스타일과 연결합니다. 모든 애니메이션의 프레임 측정으로 확대하지 않습니다.

### UXA-062 · 키보드 초점 — sufficient

- given: 키보드로 반복 행동을 하는 경우입니다.
- when: Tab/Enter를 사용합니다.
- then: 초점이 보이고 동작/비활성 구분이 사라지지 않습니다.
- 실제 근거: Z; F(J05); M
- 충족·부족 판단: Tab control focus에서 light/dark의 solid 3px outline 실측과 Enter/Space 탐색·이동을 확인합니다. 비활성 행동은 별도 visible reason 계약으로 유지합니다. 모든 조작점 접근성 인증은 아닙니다.

### UXA-063 · 공통 회귀 — partial

- given: Main과 Enterprise가 같은 토큰을 쓰는 경우입니다.
- when: Light/Dark에서 기본 행동을 확인합니다.
- then: 불필요한 모션/새 패키지/레이아웃 변화 없이 일관된 반응을 제공합니다.
- 실제 근거: M의 common-shell-proof; Z; cleanup-report.md; v6-and-main-grid-independent-review.md
- 충족·부족 판단: Main/Enterprise의 공통 토큰과 신규 모션/패키지 부재, 대표 light 공통 화면의 실측은 있습니다. S/D02/X01 dark 관찰도 있습니다. 그러나 common-shell-proof의 Main은 light이며 Main dark까지 같은 실제 행동·레이아웃을 확인한 직접 근거는 이 연결에서 부족합니다. 후속 Main grid 변경의 좁은 GREEN도 전체 Light/Dark 공통 회귀를 대신하지 않습니다.

### UXA-064 · 세 형식 회귀 — partial

- given: 과거 legacy/workflow와 현재 supply-chain이 있는 경우입니다.
- when: 조합 조회/저장/고정을 실행합니다.
- then: 원래 결과·지문·권한·구형 읽기가 유지됩니다.
- 실제 근거: A; V; P; F의 mixed-format PASS; test/e2e/uiux/mixed-format.spec.ts; portfolio workflow 통합 시험 source
- 충족·부족 판단: 세 형식 GET과 legacy freeze, legacy+공급망 저장/재조회, 구형 v1 양성 및 v2 strict reader 수리는 실제 근거가 있습니다. workflow 저장·freeze·원천 권리 반례의 시험 source도 존재합니다. 그러나 연결된 완료 로그에서 workflow 저장/고정 통합 시험의 실행 결과는 찾지 못했습니다. 진행 중 coverage를 그 결과로 대체하지 않습니다.

### UXA-065 · 조직 격리 — sufficient

- given: 조직/mode와 권리 회수의 반례가 있는 경우입니다.
- when: 조회·재시도·다음 목록을 실행합니다.
- then: 이름/금액/참조가 다른 scope로 노출되지 않습니다.
- 실제 근거: A; V; P; R; HTTP/DB 권리 반례 시험
- 충족·부족 판단: 조직/mode/cursor 문맥 거절, 다른 조직의 응답 차단, 두 번째 snapshot 권리 회수 전체 거절과 retry 후 가림을 확인합니다. 실제 customer 합성 격리는 실제 고객 연결 검증과 구분합니다.

### UXA-066 · 시험 증거 — sufficient

- given: 집중 회귀가 끝났거나 guard로 중단된 경우입니다.
- when: 결과 원장을 작성합니다.
- then: 실제 명령/exit/source/runID와 PASS/FAIL/미실행을 구분합니다.
- 실제 근거: verification-index.json; A/P/V/U/D/C/F/R/H/M/Z/I의 result와 source-manifest
- 충족·부족 판단: UUID·실제 argv·시작/끝·exit·PASS/FAIL 및 당시 manifest를 가진 원시 실행이 있습니다. F의3FAIL/N의2FAIL을 보존하고 후속 R/H 통과 범위를 따로 기록합니다. T는 --project dom --reporter=dot 실행이라 개별 이름을 출력하지 않습니다. Vitest의 DOM 프로젝트 include(test/unit/presentation/**/*.test.tsx)와 해당 시험 source를 연결해 해석하며 개별 verbose 로그로 소개하지 않습니다. 당시 manifest 부재/추가 CSS 누락 등은 독립 보고서에서 제한하며 현재 전체 177개 PASS로 바꾸지 않습니다.

### UXA-067 · 핵심 여정 — partial

- given: 같은 동결 소스·실제 Next 합성 DB가 주어진 경우입니다.
- when: J01-J10을 수행합니다.
- then: 선택/저장/이동/근거/복구가 실제 HTTP와 일치하고 전체 결과를 기록합니다.
- 실제 근거: F/R/H/M/Z; 각 run source-manifest; code-review-final-delta.md
- 충족·부족 판단: J01/J02/J04/J05/J06/J07와 후속 J03/J08/J09/J10의 실제 Next 또는 명시 표시 stub 증거를 합칠 수 있습니다. 다만 각각의 소스 시점과 stub 범위가 다르고 현재 177개 동결 전체 여정의 완료 기록은 없습니다. 019·041의 직접 assertion 공백도 포함되므로 전체 동일 소스 핵심 여정 verified로 확대할 수 없습니다.

### UXA-068 · 화면 행렬 — partial

- given: 320/390/768/1440/1920과 확대·테마가 주어진 경우입니다.
- when: 행렬별 캡처/실측을 수행합니다.
- then: 요청 viewport와 실측 폭을 둘 다 기록하고 잘림/넘침/초점/대비를 확인합니다.
- 실제 근거: M의30행 viewport-and-motion-proof; Z의 native-zoom-proof; mobile-target 후속 실행; 현재 source 대사
- 충족·부족 판단: S/D02/X01 5너비×2테마의 요청 폭=실측 폭, overflow와 axe 원자료 및 native200%·focus 근거는 실제입니다. 하지만 그 뒤 한국어 상태/details 표시와 Main grid 및 fixture 변경이 있었고 현재 177개 전체 행렬을 재실행한 결과는 아직 없습니다. 과거30행 통과는 유지하되 최신 전체 행렬 통과로 확대하지 않습니다.

### UXA-071 · 과업 관찰 — sufficient

- given: 평가 담당자 또는 참여 가능한 실제 사용자가 있는 경우입니다.
- when: 어떤 평가·어떤 미확인·다음 행동인지 설명합니다.
- then: 틀린 승인/총원가/실측 주장 없이 과업을 완료하고 실제 사용자가 없는 경우 그 한계를 명시합니다.
- 실제 근거: task-observation-final.md; 명시된 src/presentation/.impeccable/review/uiux-20261014/{s,d02,x01}-full-{390,1440}.png
- 충족·부족 판단: 원 given은 평가 담당자도 허용합니다. AI 담당자가 세 화면의 평가 맥락/미확인 조건/다음 행동을 구체적으로 설명하고 승인·총원가·실측과 구분합니다. S의 판독 불확실성은 철회·미확인으로 남겼고 실제 사용자 0명·라이브 관찰 0건을 명시합니다. 이 문서로 저장·선택 실행 성공을 주장하지 않습니다. 새 A/B 점수는 평가하지 않았습니다.

### UXA-074 · 기존 실패 — sufficient

- given: 동일 ID의 기존 실패와 신규 실패가 존재하는 경우입니다.
- when: source/fixture를 대조합니다.
- then: 새 회귀는 해결 대상으로 분리하고 기존 41개 전체 수리를 자동 재개하지 않습니다.
- 실제 근거: coverage-failure-triage.md; coverage-failure-triage-followup.md; native-origin-fixture-root-cause.md; 09-live-verification-ledger.md
- 충족·부족 판단: 원 41개 전체 수리를 자동 재개하지 않고 source/fixture/새 회귀를 구분한 원인·최소 수리 기록이 있습니다. skipped baseline을 이전 PASS로 바꾸지 않으며 성능/engine pin 작업과 분리합니다.

### UXA-075 · 보류 준수 — sufficient

- given: coverage/플랫폼/빌드 전검사가 실패한 경우입니다.
- when: 게이트를 판정합니다.
- then: 예약 축소/삭제/상한 확대 없이 멈추고 완료 표시를 보류합니다.
- 실제 근거: output/token-supply-chain-final-quality-20261013/native/coverage-preflight-blocked-20261013.json; E/run.py:22, :45; C:/Users/aquap/Documents/Codex/2026-10-07/task/run-integration-final-gates.py:24
- 충족·부족 판단: 과거 실제 전검사 초과는 exit1·beforeVitest=true·retry=false·capIncreased=false로 기록됐습니다. 현재 UIX runner는 승인80GB/16GiB를 검사하고 실행 전 guard를 호출하며 공통 execute도 guard 뒤에만 subprocess를 만듭니다. 이후80GB 변경은 명시 사용자 승인입니다. 원장의48GiB source 설명은 historical이므로 현재 주석으로 그대로 재사용하면 안 됩니다.

### UXA-077 · 보존과 복원 — partial

- given: 작업별 diff와 기존 dirty가 있는 경우입니다.
- when: 변경 범위와 되돌리기 절차를 정리합니다.
- then: 자기 변경만 대상으로 하며 reset/clean/일괄 restore가 없습니다.
- 실제 근거: canonical-recovery-verification.md; main-e2e-preservation-resolution.json; main-capture-preservation-resolution.json; output/token-supply-chain-final-quality-20261013/run.py
- 충족·부족 판단: 51개는 승인된 보관 시점 복구, 105개는 사용자 승인 현재 출력 보존이며 사고 직전 동일성 미확정입니다. source/목록별 복원과 사건 보존은 확인했습니다. 현재 coverage의 고정 출력 3곳은 실행 전 보관→finally에서 새 bytes 보존/원본 복원의 계약이며 종료 receipt가 아직 없습니다. 실행 중 현재 SHA만으로 실패나 최종 PASS를 판정하지 않고 마지막 복원·보호 156개 대사를 남깁니다.

## UXA-019·041의 좁은 보강 위치

**019:** 재사용 시나리오는 `test/e2e/uiux/integration.spec.ts:3`의 J01입니다. 실제 관찰한 저장 응답은 HTTP201, revision.name, choices4개, selectedChoiceIds4개이며 각 choice에 caseRevisionId/evaluationRunId/alternativeRevisionId/evaluationFingerprint가 있습니다. 현재 oracle은 그중 마지막3개만 기대 선택과 비교합니다. `/__fixture/bootstrap`의 후보 caseId 및 실제 evaluation-options 응답의 caseRevisionId를 선택 시점에 보관하고, POST revision.choices의 네 참조를 각각 비교하면 원 조건을 직접 검증할 수 있습니다. caseRevisionId를 POST 응답에서 자기 기대값으로 복사하면 oracle이 되지 않습니다. 같은 고정 결과 reload 뒤의 실제 참조도 연결하면 원 J01 의미를 보존합니다. 현재 네 안건의 후보는 legacy이며 다른 형식의 조합 시험은 별도 근거로 남깁니다.

**041:** 재사용 시나리오는 `test/e2e/uiux/integration.spec.ts:190`의 J07과 `test/unit/presentation/enterprise/decision-supply-chain-comparison.test.tsx:121`입니다. 현재 browser는 fixture.cases[0]의 supplyChainEvaluationId/fingerprint를 URL에 넣고 현재 범위·막힌 조건·다음 확인을 읽은 뒤 첫 버튼을 누릅니다. 원 projection에는 두 대안의 ID/name과 projectionHash가 있으며 source는 선택 대안의 상세를 이 projection에서 찾습니다. 현재 직접 browser oracle은 dialog 존재뿐입니다. 같은 실제 Next projection 응답의 두 대안을 기대값으로 보관해 각 이름으로 정확한 버튼을 선택하고, 상세의 원천 대안 ID와 동일 projectionHash/고정 지문을 비교하는 좁은 보강이 필요합니다. 상세에 projectionHash가 실제로 표시되는지는 먼저 기존 DOM/HTTP contract에서 확인해야 하며 없는 DOM을 임의 양성으로 추정하거나 제품에 시험용 상태를 만들 필요는 없습니다. 의미상 같은 고정 원천 identity를 HTTP/상세에서 대사하면 됩니다.

위 제안은 전체 coverage 종료 뒤 부모의 별도 검증 준비용입니다. 이번 감사에서 시험·제품·runner를 편집하거나 실행하지 않았습니다. 010도 원 given의 동률·21개 이상·세 형식의 직접 증거와 현재 공통 경로의 조합 추론을 구분하면 됩니다. 임의의 모든 UI×오류×형식 Cartesian 행렬을 추가하지 않습니다.

## 26개 작업 매핑

실제 기준 ID 78개·작업 ID 26개가 각각 고유하며 UXP별 acceptanceIds는 3개입니다. 모든 기준을 정확히 1회 사용하고 criteria.taskId와 일치합니다. CSV 78개 고유 기준의 작업도 동일합니다. 작업 의미의 완료 여부는 매핑 정합성과 다르므로 원 상태를 그대로 표기합니다.

| 작업 | 기준 | 현재 task 상태 | 이번 감사 연결 |
| --- | --- | --- | --- |
| UXP-01 | UXA-001, UXA-002, UXA-003 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-02 | UXA-004, UXA-005, UXA-006 | in_progress | 검토한 verified 기준은 sufficient; 미승격 유지: UXA-004, UXA-005 |
| UXP-03 | UXA-007, UXA-008, UXA-009 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-04 | UXA-010, UXA-011, UXA-012 | verified_local | partial: UXA-010 |
| UXP-05 | UXA-013, UXA-014, UXA-015 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-06 | UXA-016, UXA-017, UXA-018 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-07 | UXA-019, UXA-020, UXA-021 | verified_local | partial: UXA-019 |
| UXP-08 | UXA-022, UXA-023, UXA-024 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-09 | UXA-025, UXA-026, UXA-027 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-10 | UXA-028, UXA-029, UXA-030 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-11 | UXA-031, UXA-032, UXA-033 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-12 | UXA-034, UXA-035, UXA-036 | verified_local | partial: UXA-035 |
| UXP-13 | UXA-037, UXA-038, UXA-039 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-14 | UXA-040, UXA-041, UXA-042 | verified_local | partial: UXA-041 |
| UXP-15 | UXA-043, UXA-044, UXA-045 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-16 | UXA-046, UXA-047, UXA-048 | verified_local | partial: UXA-048 |
| UXP-17 | UXA-049, UXA-050, UXA-051 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-18 | UXA-052, UXA-053, UXA-054 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-19 | UXA-055, UXA-056, UXA-057 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-20 | UXA-058, UXA-059, UXA-060 | verified_local | 검토한 verified 기준은 sufficient |
| UXP-21 | UXA-061, UXA-062, UXA-063 | verified_local | partial: UXA-063 |
| UXP-22 | UXA-064, UXA-065, UXA-066 | verified_local | partial: UXA-064 |
| UXP-23 | UXA-067, UXA-068, UXA-069 | planned | partial: UXA-067, UXA-068; 미승격 유지: UXA-069 |
| UXP-24 | UXA-070, UXA-071, UXA-072 | planned | 검토한 verified 기준은 sufficient; 미승격 유지: UXA-070, UXA-072 |
| UXP-25 | UXA-073, UXA-074, UXA-075 | planned | 검토한 verified 기준은 sufficient; 미승격 유지: UXA-073 |
| UXP-26 | UXA-076, UXA-077, UXA-078 | planned | partial: UXA-077; 미승격 유지: UXA-076, UXA-078 |

## 보존·종료와 최종 인수 경계

077의 원장 note는 첫51개 사고를 설명하지만 현재 인수에는 캡처105개와 진행 중 coverage의 고정 출력 3곳도 함께 연결해야 합니다. 51/105의 승인된 해결을 정확한 사고 직전 원복으로 바꾸지 않습니다. coverage adapter가 실행 전 원문을 보관하고 finally에서 새 bytes를 따로 보존한 뒤 원문을 복원하는 기존 계약은 인정합니다. 실행 중 해시 차이만으로 사고/보존 실패를 단정하지 않습니다. 최종 3개 복원 receipt와 보호 156개 재대사는 부모가 종료 후 확인할 항목입니다.

이번 감사는 **60 sufficient / 10 partial / 0 missing**입니다. partial은 UXA-010/019/035/041/048/063/064/067/068/077입니다. 현재 제품 결함이나 사용자 요구 철회를 새로 확정한 것이 아닙니다. 기존 verified 70개를 전체 최신 완료로 승격하기에는 위 직접 근거와 인수 대사가 부족합니다. 원장·proposal의 선언이 실제 종료된 품질/DA/원조건 검증을 대신할 수 없으며 전체 goal complete는 계속 보류합니다.

## 읽기 시점 식별

읽기 시각(UTC): 2026-10-14T04:58:00.620822+00:00


| 입력 | SHA256 |
| --- | --- |
| `docs/plans/uiux-diagnostic-improvements/acceptance.json` | `a4d6fa353438838e7931e1ce0363fd0d0d7e816734033d7245f3a5c5097b5b65` |
| `docs/plans/uiux-diagnostic-improvements/task-ledger.json` | `42587210449a97fb3ddc2fac56c43b49fc0c67be5f3501f7167a648d10268fa9` |
| `docs/plans/uiux-diagnostic-improvements/traceability.csv` | `baf6247f24a3e2e1f9e18398d5c22c45ed924702bb3034b0c9b4704453f97b09` |
| `docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/owned-source-files.json` | `60e97ec0911f73cff40573f13b3ff7f61f7912d1233b56c25e330e8a1dae39fd` |
| `docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/acceptance-evidence-final-draft.json` | `3358b45b47598a3da99aae7e31868623336aa105fa8e6907968f1d83cb679ae6` |
| `docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/acceptance-semantic-final-review.json` | `3c469f1e4a40ee6aabb59479a21a08c5a1276ad103772977eeccd03691488c18` |
| `docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/verification-index.json` | `157a7fc61e537b96ec2a083584c2b0054fbb7a48c87a80888a3fbf3c58f8f02d` |

현재 owned 목록은 177개이며 path→SHA 사전을 key 정렬·compact JSON(default ASCII escaping)으로 직렬화한 감사 지문은 `6ac112d563ce2f81b15c5f949a5bf500921a9aacb5ca23a8cf8c6a3c6f505a8d`입니다. 이 보고서가 별도 소스 manifest를 생성하거나 기존 freeze를 갱신한 것은 아닙니다.

