# R-4 S 화면의 상태 설명 보완 준비

## 실제 계약 초안 caller 보완

최종 사실 검토는 기존 view 상태3곳의 수정만으로 끝나지 않았습니다. `InvestmentFieldsEditor`의 계약 draft.status가 p에서 raw hypothesis로 남았습니다. 실제 원컴포넌트를 렌더하는 RED1개를 추가했고 부모 실행 `run-608ed358-a27b-4220-87e5-77b29aff81b0/red-contract-state-caller-01.log`에서 기대 한글 설명 없음으로1실패·5필터 제외를 확인했습니다. 필터 제외는 새로운 전체5시험 실패나 이번 수리의 skip 우회가 아닙니다.

부모가 native zoom 실행 종료와 QA 없음, 최소GREEN을 승인한 뒤 원문 bytes를 `ac58705bf8c5614c6b3f5c0330202570289b41156f7a0728a6a7ec8556ac9934.before`에 보존했습니다. UI 편집 직전 craft-floor와 설치한 Next의 `node_modules/next/dist/docs/01-app/03-api-reference/01-directives/use-client.md`를 읽었습니다.

계약 초안 상태 한 곳에 기존 ServerReadableState를 연결하고 p를 div로 바꿨습니다. 기존 'use client' 경계·DTO typealias·통화·기간·원enum·이벤트·계산·편집 동작은 유지합니다. 담당자는 시험·서버·빌드를 실행하지 않았고 부모의 서식·GREEN·최종 audit 전입니다.

## 승인 뒤 GREEN 준비

부모가 실제 RED `run-7b9e663b-9038-40ba-af78-8bbeedace548/red-readable-states-01.log`의 missing module suite1실패·실행시험0을 확인했습니다. browser-visual03의 소유 실행 중단과 현재 QA 없음 확인 뒤 GREEN을 승인했습니다. 이에 신규 ServerReadableState와 정확한3caller만 구현했습니다. 원래 복구·명령·엔진은 수정하지 않았습니다. 계약 상태의 p는 div로 바꿔 native details를 유효한 HTML로 제공합니다. 비용 범위는 기존 supplyChainCoverageLabels를 재사용합니다.

UI 편집 전 읽은 스킬은 `C:/Users/aquap/.agents/skills/impeccable/reference/craft-floor.md`와 `C:/Users/aquap/.codex/skills/korean-plain-writing/SKILL.md`입니다. 바꾸기 직전 원문 bytes를 flat evidence의 SHA-256 `.before`에 보존했습니다: server-workspace-client `6c354bf069b00656900f00222cfc2b6009608ce13939968683f4eb8d36c020de`, server-investment-panel `6330030d22b1d88bd4092084853cb5a636ed534175631352165eb432e9c2b75b`, server-decision-panel `69abafcabb5dc51d73cf3c81b98505e89cdedf4f46b4a443db6e2949f8f95eed`입니다.

담당자는 시험·빌드·서버를 실행하지 않았습니다. GREEN은 부모의 서식·타입·5시험 및 실제 S 문구 재검증 전입니다. 아래 ‘미구현’ 기록은 최초 RED 준비 시점의 이력입니다.

최종 DA 사실·문구 검토에서 S 업무 요약의 proposed, 계약의 hypothesis, 검토 표의 unknown이 설명 없이 노출됐습니다. 승인된 U03의 문구 보완이며 새 방향·계산 변경이 아닙니다. 한국어 문체와 impeccable craft-floor를 읽었습니다.

## 의미와 정확한 소유 범위

- `src/app/enterprise/server-workspace-client.tsx`의 Overview: business-service.ts의 lifecycleState proposed/active/suspended/retired입니다. proposed를 ‘제안 · 활성화 전’으로 읽게 하며 활성 업무로 표시하지 않습니다.
- `src/app/enterprise/server/server-investment-panel.tsx`의 계약 상태 표시만: commercial-contract.ts의 hypothesis/quote/executed입니다. hypothesis는 ‘가정 · 계약 체결 아님’, quote는 ‘견적 · 계약 체결 아님’으로 구분합니다. 공개 가격·견적이 체결 상태를 생성한다는 뜻이 아닙니다. 복구·명령·멱등·선택 로직은 수정하지 않습니다.
- `src/app/enterprise/server/server-decision-panel.tsx`의 고정 서버 후보 비용 범위만: a.costCoverage입니다. 기존 supply-chain-display-labels.ts의 direct_only/full_tca/unknown 표시를 재사용합니다. unknown을 전체 영역에서 같은 의미로 치환하지 않습니다.
- NEW 제안 `src/presentation/enterprise/server-readable-state.tsx`: domain별 typed props에 맞는 일반 한글 설명과 native ‘상태 원문’ details를 제공합니다. enum 원문은 code로 보존합니다. contract의 현재 p 안에 block details를 넣지 않도록 해당 표시 부분만 유효한 div로 바꾸는 계획입니다.

## RED 준비

NEW `test/unit/presentation/enterprise/server-readable-states.test.tsx`에5시험을 작성했습니다. 업무 제안/활성화 전, 가정·견적/체결 구분, 비용 범위 미확인과 직접비/전체 범위, 닫힌 기술 상세의 원문과 명시 열기, 기존 CostValueCell의0·음수·미확인·부분합·통화·상태 DOM 불변을 다룹니다. 구현 모듈이 아직 없어 최초 import 실패가 예상되며 실제 RED 실행은 부모가 수행합니다. 기대 동작도 함께 작성했으므로 import 유무만 확인하는 시험이 아닙니다.

아직 제품 파일을 수정하지 않았고 테스트·빌드·서버를 실행하지 않았습니다. 부모의 RED 실패 확인과 GREEN 승인, 현재 browser-final 종료 전에는 제품 소스를 바꾸지 않습니다. GREEN 직전에 영향받는 기존 제품 파일의 정확한 bytes와 SHA-256을 flat `.before`로 보존합니다. 이후 대상 실제 S 화면의 문구·기술 상세와 원값을 부모가 재검증해야 합니다.
