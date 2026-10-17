# 투자 선택 UI 구현 기록

작업 위치는 통합 worktree이며 담당 범위는 UXP-06~08과 UXP-10의 dirty 통보 계약입니다. UXP-20은 이 담당 화면의 긴 이름 표시를 보완합니다. 실행은 부모 담당자가 저장 guard를 거쳐 직렬로 수행합니다. 이 기록은 전체 구현 완료나 78개 기준 통과 판정이 아닙니다.

## 파일 소유권과 변경

- `src/presentation/enterprise/investment-fields-editor.tsx`: portfolio 후보 영역을 선택기 슬롯으로 바꿨습니다. 공유 자원·계약 조건과 조합 제약 편집은 기존 경로를 사용합니다.
- `src/app/enterprise/server/server-investment-panel.tsx`: 임시 후보와 기존 저장 payload를 분리합니다. sessionKey별 재마운트, onDirtyChange, 편집 세대에 따른 이전 응답 거부, 현재 미리보기와 이전 저장 평가의 행동을 구분합니다.
- `src/presentation/enterprise/portfolio-choice-draft.ts`: 빈 후보, 명시적 평가·대안 선택, 저장 후보 변환과 선행 의존 제거 제한을 담당합니다. 새 후보의 UUID는 후보 행 자체의 식별자이며 가짜 안건·평가·대안 참조가 아닙니다.
- `src/presentation/enterprise/portfolio-choice-selector.tsx`, `portfolio-choice-selector.module.css`: 이름·기간·형식으로 선택하고 네 참조는 읽기 전용 근거에 표시합니다. 기본 선택을 만들지 않습니다. 긴 선택 이름은 select 밖에서도 줄바꿈하여 읽습니다.
- `src/app/enterprise/server/use-portfolio-choice-options.ts`: 조직·자료 모드·UI 조회 세대와 요청 순번, AbortController로 늦은 응답을 거부합니다.
- `src/app/enterprise/server/portfolio-choice-editor.tsx`: 후보마다 독립적인 조회 controller를 사용합니다. 일부 목록·다음 목록·빈 목록·조회 오류·연결 자원 재확인과 업무 설정을 제공합니다.
- `src/presentation/enterprise/decision-portfolio-screen.tsx`, `decision-portfolio-screen.module.css`: 고정 개정에서 조회한 display를 평가 선택 라벨에 표시하며 페이지 순번을 평가 이름으로 사용하지 않습니다.
- `test/unit/presentation/enterprise/portfolio-choice-draft.test.ts`, `portfolio-choice-options.test.tsx`, `portfolio-choice-selector.test.tsx`: 임시 후보·권리·늦은 응답·실제 렌더 선택을 검증합니다.
- `test/unit/presentation/enterprise/decision-portfolio-screen.test.tsx`, `test/support/decision-portfolio-ui.ts`: 고정 표시 DTO와 이름·기간·개정 라벨의 시험을 보완합니다.

## 현재 증거와 후속 확인

최초 RED는 `run-a39b46df-a3e0-4fa2-b364-d402a2c50c33/red-investment-01.log`의 두 새 모듈 부재와 `run-0d45b7d1-b2a4-45d0-be75-274ffab0daee/red-selector-01.log`의 선택기 모듈 부재입니다. 부모의 첫 실행 `run-28268e6e-8aa8-4520-b7e5-7d300987424b/investment-ui-first-01.log`에서 S 새 7개 시험은 통과했고 X01 새 이름 표시 시험은 실제 실패했습니다. 그 뒤 X01 라벨을 구현했고 실제 후보 추가·이름 선택, 응답 scope·저장 후보 표시 검증 시험을 보강했습니다. 최신 시험 결과는 부모의 후속 실행 기록을 따릅니다.

원문 보존은 `investment-ui-before/manifest.json`과 세 원소스 `.before`, 추가 X01 CSS `.before`에 있습니다. 별도 확대 소유한 기존 fixture·시험의 수정 전 원문 복사는 놓쳤으며 이 제한을 부모에게 전달했습니다. 자료 삭제·다른 담당자의 변경 되돌림·새 패키지·고객 연결·push·커밋은 수행하지 않았습니다.

부모 기준선에서 X01 시험 원문은 `baseline-files/e8b5387c0984f5afa5c66b275db55cafe7a6cff757dc40927a1e6e27b534a608.bin`에 보존된 것을 확인했습니다. fixture는 표시 필드만 추가했으며 기존 필드를 지우지 않았습니다. 후속 조회 scope RED는 `run-7cfb4e8c-678d-404c-89ca-036aeb1f07a7/red-case-scope-01.log`에서 1개 실패했고, 저장 후보 복원 RED는 `run-67d2873d-74e0-4ab7-be10-6c53265e594e/red-restored-choice-01.log`에서 1개 실패했습니다. 두 반례에 맞춰 응답 scope와 복원의 네 참조·표시 필수 값 검사를 추가했습니다.

사용자 제목에서 G08·G09를 제거했으며 추적 ID는 고정 원천 drawer에 남겼습니다. 관련 client 시험은 접근 이름의 문자만 바꿨고 값·금액 검증은 유지했습니다. `test/unit/presentation/enterprise/decision-portfolio-client.test.tsx`의 수정 전 원문은 `investment-ui-before/decision-portfolio-client.test.tsx.before`에 추가 보존했습니다.

후속 `run-91087dc4-d47b-4fea-993b-9fca4c99a1dd/red-candidate-reference-01.log`에서 품질 제약 참조와 잘못된 평가 UUID의 두 반례가 실패했습니다. 품질 제약이 참조한 후보 제거를 막고 저장 변환에서 모든 후보·안건·대안·평가·자원·선행 UUID와 지문을 검사하도록 보완했습니다. 후보마다 선택 label은 ‘안건 선택 / 고정 평가 선택 / 대안 선택’으로 맞췄으며 동일 개정·이름·시각의 평가는 평가 ID 접두부가 충돌하면 표시 길이를 늘려 구분합니다.

타입·lint·계층 검사에서 확인한 오류를 보완했습니다. presentation의 후보 타입은 application DTO alias를 통해 읽습니다. 렌더 중 ref를 바꾸는 대신 effect와 EffectEvent를 사용합니다. 새 문맥은 상태의 context로 즉시 가리고, layout cleanup과 요청 순번·취소 신호로 이전 응답을 버립니다. 초기 목록 요청은 살아 있는 effect의 microtask에서 시작합니다. 이 후속 변경의 실제 통과 판정은 부모의 재검증을 기다립니다.

실제 Next+SQL의 0→4후보 저장·미리보기·고정, 권리 회수, 목록 밖 복원, 이름·대안·일정 변경의 지연 응답, 새 메뉴의 이동 취소와 실제 viewport·Light/Dark·확대 검증은 아직 이 기록에서 통과로 판정하지 않습니다. 공통 품질·실제 브라우저 결과도 부모의 직렬 검증이 필요합니다.

## 독립 검토 발견의 후속 수리

독립 코드 검토 CR-01~04와 구조 검토 ARCH-W01을 읽었습니다. `run-13528ce9-546b-41ce-a96a-661b27bf5912/red-review-recovery-01.log`에서 후보 조회·동시 초기화의 3개 반례가 실패했습니다. `run-29f16afd-aacc-43e4-a82b-2b494f679ada/red-investment-recovery-01.log`에서 생성 응답 유실·422 입력 복구·409 초안 보존의 3개 반례도 실패했습니다. 수정 전 세 제품 파일은 `investment-review-repair-before/`의 원문과 별도 bytes·SHA256 manifest에 보존했습니다.

401/403에서는 해당 요청의 안건 목록·cursor·선택을 비우고, 같은 부모 scope의 모든 후보와 투자 패널의 기존 이름·금액·결과를 함께 가립니다. 상태별로 권리 회수, 지원 형식·조회 조건 오류, 목록 변경, 연결 실패를 구분합니다. 코드·HTTP·요청 ID는 접힌 오류 상세로 전달합니다. 후보 상태는 함수형 갱신으로 누적하고 실패 당시의 배열로 다른 후보의 초기화를 덮지 않습니다.

저장·고정·선택의 결과가 미확정이면 입력을 잠그고 기존 command의 같은 closure·본문·키를 명시적으로 다시 실행합니다. 422에서는 원래 identity와 CAS를 보존하며 입력 수정 후 새 요청 키로 개정합니다. 409에서는 최신 개정을 별도로 읽고 초안을 유지합니다. 사용자가 최신 CAS 기준 적용을 선택한 뒤 동일 대상의 개정 저장을 진행합니다. 이전 요청이 더 새로운 편집 세대를 덮지 않도록 읽기·미리보기·저장·고정·선택·출력 응답을 확인합니다. 권리 회수 상태는 조회가 실패했다는 이유로 해제하지 않습니다.

추가 렌더 시험은 두 후보 중 한 후보의 403에 따른 전체 가림과 조합 고정 응답 유실의 같은 개정·미리보기 지문·키 재전송을 확인합니다. 이 후속 GREEN·타입·브라우저 검증과 독립 재검토는 부모 실행을 기다립니다. 이 기록으로 이전 1396 DOM이나 17개 후속 시험의 통과를 수리 이후 증거로 재사용하지 않습니다.

첫 후속 GREEN `run-9e8f8e77-e4a1-4917-9fec-5ecb32049574`는 9개 통과·2개 실패입니다. 409 시험은 같은 최신 이름이 요약과 접힌 상세에 함께 있어 일반 text 조회가 두 요소를 찾았으므로 요약 접두부로 조회 대상을 좁혔습니다. 동시 실패 시험은 오류 표시 commit과 부모 참조 초기화의 passive effect commit 사이를 확인했습니다. 기다리는 시간을 늘려 통과시키지 않고, 조회 catch에서 최신 상태를 받는 후보 무효화 callback을 바로 호출해 오류 표시와 부모 참조 제거를 같은 갱신 묶음에 넣었습니다. 함수형 누적과 ‘오류 표시가 나타나면 두 참조가 모두 비어야 한다’는 기존 기대를 유지합니다. `type-uiux-05` 통과는 이 마지막 수정 전의 결과이며 후속 재검증을 기다립니다.

## 추가 복구 경계의 RED 준비

후속 GREEN02는 부모 실행에서 6개 파일 25개 시험이 통과했습니다. 독립 구조 재검토에서 두 추가 경계가 BLOCK으로 확인됐으므로 제품 소스를 유지한 채 server-investment-recovery.test.tsx에 6개 반례를 추가했습니다. 409 비교 GET의 TypeError·503 뒤에도 비교 재시도와 초안을 유지하고 일반 재조회로 초안을 덮지 않아야 합니다. 조합 create/revise POST 성공 뒤 GET 422·503은 쓰기 응답 유실과 다르며, 알려진 대상·고정 개정 자료의 GET만 다시 확인해야 합니다. 조회 복구 전 입력·새 저장을 막고, 복구 후 같은 identity와 반환된 새 CAS로 개정해야 합니다.

최소 GREEN 방향은 두 가지입니다. 비교 조회 실패는 기존 conflict 상태를 유지하고 별도 비교 행동을 다시 제공합니다. 쓰기 성공 응답을 별도 알려진 저장 결과로 보관하고, 이어지는 자료 조회 실패를 hydration 상태로 구분합니다. 이 상태의 재시도는 받은 identity·revision의 GET만 수행하며 POST를 재전송하지 않습니다. 권리 회수 시 민감 표시는 가리고 저장 대상 식별은 숨긴 내부 상태로 보존합니다. 이전 미확정 쓰기의 같은 본문·키 재확인 계약과 기존 도메인·API payload는 바꾸지 않습니다.

이 6개 시험의 실제 RED와 제품 수정은 부모의 현재 브라우저 job 종료 뒤 직렬 실행을 기다립니다. 아직 제품 소스를 수정하지 않았습니다.
추가 경계 RED는 run-f3cfc51e-8402-4719-a3d1-4d32144f22a3/red-postwrite-recovery-01.log에서 새 6개가 모두 실패했고 기존 4개는 통과했습니다. 그 뒤 panel만 수정했습니다. 저장 응답의 identity·revision·generation과 편집 세대를 별도 receipt로 보관하고, 자료 조회 단계 실패는 입력 오류·미확정 쓰기로 바꾸지 않습니다. 재시도는 받은 identity·revision의 GET만 실행합니다. 원래 미확정 POST의 같은 키 재전송 행동은 그대로입니다. 409의 비교 조회 실패는 conflict와 초안을 유지합니다.

401/403의 민감 표시 제거는 유지합니다. 권리 회수 세대가 바뀐 뒤 이전 조회 응답은 활성화하지 않으며, 사용자가 권리를 명시적으로 다시 확인해 성공한 조회만 허용합니다. 더 새로운 편집이 있으면 저장 결과의 CAS를 연결하되 편집 값은 덮지 않습니다. 이 후속 제품 수정의 GREEN·타입 검증은 아직 부모 실행을 기다립니다. 제품 수정 전 파일은 investment-review-repair-before/server-investment-panel-postwrite.before와 별도 manifest에 보존했습니다.