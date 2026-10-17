# UI/UX 구현 2차 코드 검토

판정은 **REQUEST CHANGES**입니다. CRITICAL 0건, HIGH 1건, MEDIUM 1건, LOW 0건입니다. 1차 CR-01~04의 직접 수리는 현재 소스에서 확인했지만 저장·충돌 복구에 두 경계가 남습니다.

## 검토 범위와 증거

실제 worktree의 UIX 전용 `review-scope.json` 127개 해시를 대사했으며 불일치는 없었습니다. manifest SHA-256은 `e2a187238bbb67d1ed47b739a5bfaf47c8bf77f9f4747827efadc271536497e9`입니다. 127개 전체를 같은 깊이로 읽었다는 뜻은 아닙니다. 상세 읽기 13개와 해시는 JSON에 기록했고, 기존 API 클라이언트는 호출 계약을 확인한 참고 파일입니다. `server-investment-panel.tsx`의 baselineCopy와 현재 저장 흐름도 비교했습니다. 전체 Git dirty를 이번 변경으로 취급하지 않았습니다.

제품 panel의 검토 해시는 `6f6dbdc40cc9d512841f6cc115cc335cb52ae8bdc816f58c8d14c014db567258`입니다. hook은 `2c71c1482c80b2d8085cd9c4fed6a82e0278837f16d383ce85fda3cccc410136`, editor는 `a9213e1c70d257a6eb2a28216343870cccddb20278899f579154cd932f358ab0`입니다.

시험·서버·빌드를 실행하거나 제품을 수정하지 않았습니다. 아래는 소스 상태 전이와 시험 코드의 assertion을 읽은 결과입니다. 부모가 후속 RED 시험 작성을 지시한 사실은 전달받았지만 추가 시험의 실행·통과를 이번 증거로 삼지 않습니다. 최종 대사 때 해당 시험 파일의 추가 편집을 확인했으며 JSON에 별도 해시로 남겼습니다. 제품 panel 해시는 유지됐습니다. 본문은 한국어 쉬운 문장 스킬로 독해와 의미 보존을 구분해 확인했습니다.

## 1차 지적 재검토

| 지적 | 현재 판단 | 확인 내용 |
| --- | --- | --- |
| CR-01 HIGH 권리 회수 뒤 이름 잔류 | 소스 수리 확인 | hook의401/403 cache·cursor·caseId 초기화, editor의 같은 조직 모든 후보 참조·이름 제거, panel의 denied와 재권리 확인 경계를 확인했습니다. hook·editor 반례 코드가 있습니다. |
| CR-02 MEDIUM 같은 요청 재시도 없음 | 정상 복구 경로 수리 확인 | write network/5xx에서 입력을 잠그고 retry가 원래 closure·key를 사용합니다. 생성·고정 단위시험과 실제 저장 후 응답 유실 E2E의 key/body·사건 수 검사를 읽었습니다. CR-06은 별도입니다. |
| CR-03 MEDIUM422 수정 저장 차단 | 저장 거절 경로 수리 확인 | POST422 뒤 필드 수정은 기존 identity/CAS를 유지하고 새 본문·key로 개정합니다. 단위·E2E 코드가 있습니다. 저장 후 GET422는 CR-06에 해당합니다. |
| CR-04 MEDIUM 동시 실패 초기화 유실 | 소스 수리 확인 | 후보별 함수형 갱신이 부모까지 전달됩니다. 두 실패 누적과 한 후보만 복구한 뒤 다른 원참조를 저장하지 않는 반례를 읽었습니다. |

## CR-06 · HIGH · 저장 성공 뒤 조회 실패가 다음 명령 대상을 바꿉니다

위치는 `src/app/enterprise/server/server-investment-panel.tsx:295`입니다. 관련 위치는162·137·277행입니다.

조합 create가201로 identity A와 revision R을 반환하고 추가 표시 GET이422/400으로 실패하면 `rememberServerRef`에는 A가 남지만 `setView`는 아직 실행되지 않습니다. 오류 callback은 이 조회 오류를 input으로 처리합니다. 사용자가 이름을 고치면 input이 해제되고 다음 save는 `view=null`을 기준으로 새 key의 create를 다시 선택합니다. 이미 저장된 조합과 별도 조합이 중복 생성될 수 있습니다. 기존 조합의 revise가 성공한 뒤 같은 조회 실패가 발생하면 이전 revision/generation이 남아 다음 저장이 오래된 CAS로 갑니다.

최소 수리는 POST 성공의 identity/revision/generation을 별도 receipt로 먼저 보존하고, 후속 GET 오류를 저장 거절과 구분하는 것입니다. 표시 자료의 권리검사를 생략해서는 안 됩니다. 실패한 GET만 다시 읽거나 명시적 조회 복구를 제공하면서 새 create·이전 CAS revise를 막아야 합니다.

create201→GET422→필드 수정에서 두 번째 create 금지·같은 identity 유지, revise201→GET422에서 새 CAS 보존 반례가 필요합니다. 현재 읽은 회귀는 POST422를 만들어 검사하므로 이 경계를 덮지 않습니다.

## CR-05 · MEDIUM · 최신 비교 실패 뒤 초안을 덮을 수 있습니다

위치는 `src/app/enterprise/server/server-investment-panel.tsx:175`입니다. 관련 위치는333·510·234행입니다.

초안 X로 revise하여409를 받은 뒤 최신 개정과 비교를 누릅니다. 비교 GET이 network/5xx로 실패하면 `lastOperation=read` 때문에 recovery가 conflict에서 read로 바뀝니다. 비교 행동은 사라지고 일반 현재 권한으로 다시 조회가 활성화됩니다. 그 GET이 성공하면 load의 `setName/setDraft/restoreChoices`가 초안을 최신 서버 값으로 덮고 dirty를false로 만듭니다. 일시적인 조회 실패만으로 충돌 초안의 보존·명시적 기준 적용 경계가 사라집니다.

최소 수리는 비교 GET의 실패에도 conflict를 유지하고 비교 재시도 오류만 표시하는 것입니다. 일반 load는 충돌 초안을 교체해서는 안 됩니다. GET422/400도 conflict를 input으로 풀지 않아야 합니다.

revise409→비교 GET network/5xx→비교 재시도 성공에서 이름·조건·후보·dirty 유지, 일반 reload 비활성, 명시 적용 뒤 최신 CAS 사용을 검사해야 합니다. 현재 단위·E2E의409 검사는 비교 GET이 성공하는 경로입니다.

## 판정의 한계

이 검토는 실제 브라우저·전체 품질·접근성 통과가 아닙니다. 기존336통과·41실패·3미실행, 성능·RAG 제한과 실제 고객·운영·push 보류를 유지합니다. 두 경계 수리 후 새 해시로 재검토해야 합니다. 기존 보고서·baseline·원본 dirty를 보존하고 이번2차 보고서 두 파일만 새로 작성했습니다.

