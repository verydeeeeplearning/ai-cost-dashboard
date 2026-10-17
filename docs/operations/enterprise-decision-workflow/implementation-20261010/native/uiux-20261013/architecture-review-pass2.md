# 독립 구조 재검토 pass2

판정은 **BLOCK**입니다. 최초 W01은 해결됐지만 새 오류 복구의 두 상태 경계가 기존 대상·CAS와 편집 초안 보존을 잃게 합니다. 이는 소스에서 확인한 경로입니다. 테스트·제품·DB·서버는 실행하거나 수정하지 않았고 기존 보고서는 보존했습니다.

현재 review-scope.json의 127개 해시를 모두 대사했으며 불일치는 없습니다. 시각·scope 해시·개별 파일 해시는 architecture-review-pass2.json에 있습니다. pass1 대비 제품 delta는 use-portfolio-choice-options.ts, portfolio-choice-editor.tsx, server-investment-panel.tsx입니다. 추가·변경한 시험은 원문만 읽었습니다. 부모의 GREEN02·브라우저·전체 품질 결과는 이 소스 판단과 별도입니다.

## ARCH-B01 — 성공한 쓰기와 후속 표시 조회의 결과를 분리해야 합니다

근거는 server-investment-panel.tsx:277~296입니다. save는 create/revise가 반환한 r를 받으면 session 참조를 기록합니다(:289). portfolio일 때 추가 api.read를 기다립니다(:291~294). 하지만 성공한 r의 identity·revision·generation을 view에 반영하는 시점은 추가 GET 이후(:296)입니다.

POST는 성공했고 GET만 422로 실패하면 catch(:163~165)가 recovery=input을 만들고 기존 view 또는 null을 유지합니다. 사용자가 입력을 수정하면 edited(:137)가 이를 none으로 풀고 다음 save가 가능합니다. 다음 save(:276~287)는 기존 view 유무로 revise/create를 고릅니다. create가 이미 성공했어도 view가 null이면 수정한 본문의 새 키로 또 create를 할 수 있습니다. revise가 성공했으면 이전 revision/generation으로 요청합니다. rememberServerRef가 기록돼 있어도 save는 그 값을 쓰기 대상으로 사용하지 않습니다.

이는 단순 표시 실패가 성공한 쓰기 대상을 잃게 하는 계약 문제입니다. POST 성공을 인지한 순간 반환한 identity/CAS를 보존하고, 표시 이름 GET 실패는 그 기록을 대상으로 하는 읽기 복구로 처리해야 합니다. 실패한 GET 때문에 성공한 POST를 새 본문·새 생성으로 대체하지 않아야 합니다. 원문·엔진 변경은 필요하지 않습니다. 생성/개정 각각에서 POST 성공→GET 422/전송 실패→복구 행동의 대상·CAS·중복 방지를 확인하는 것이 수정 확인의 초점입니다.

## ARCH-B02 — 비교 읽기 실패가 명시적 초안 보존 경계를 해제합니다

근거는 server-investment-panel.tsx:331~341과 :170~179입니다. 409 뒤 최신 개정 비교는 lastOperation=read로 command.run을 시작합니다. 이 GET이 TypeError 또는 5xx로 실패하면 recovery=conflict가 read로 바뀝니다. 따라서 conflict의 비교·명시 기준 적용 UI(:397~431)가 사라지고 일반 다시 조회 버튼이 활성화됩니다(:510).

일반 load(:235~240)는 조회한 최신 이름·draft·choices를 현재 입력에 덮습니다. 최초 409에서 지키려던 ‘최신 내용과 비교하고 명시적으로 기준을 선택하기 전까지 내 초안 보존’ 경계가 비교 GET 오류 하나로 풀리는 셈입니다. 비교 조회 실패는 conflict와 초안을 유지하고 비교 재시도를 제공해야 합니다. 일반 재조회와 초안 폐기를 연결한다면 명시적 확인이 필요합니다. 전체 원문·DB 변경이나 새 영구 초안 저장을 요구하는 문제는 아닙니다.

## 해결 및 유지한 구조

ARCH-W01은 해결됐습니다. use-portfolio-choice-options.ts:40~57은 401/403, 422, 400, 409와 연결 오류의 사유를 나누고 errorDetails를 전달합니다. 평가 조회 거절은 안건 cursor와 이름도 지우며(:259~281), 부모 editor의 accessDenied와 :311~330의 함수형 전체 선택 초기화가 다른 행의 늦은 성공으로 표시를 복구하지 못하게 합니다. 권리 재확인 성공 뒤 choiceGeneration으로 editor를 새로 만드는 경계도 있습니다(server-investment-panel.tsx:250,454).

함수형 row 갱신(portfolio-choice-editor.tsx:356~364)은 동시 오류의 선택 초기화를 누적합니다. 422에서 기존 view/CAS를 보존하고 수정 뒤 새 키로 저장하는 기본 경로, 응답 유실 뒤 입력을 잠그고 동일 callback·본문·키로 다시 확인하는 기본 경로는 개선됐습니다. 다만 위 두 혼합 실패 경로는 그 기본 경로와 다릅니다.

세 reader·두 권리 snapshot·안정 cursor·고정 이름·document 밖 display·기존 네 참조 payload·S 메뉴 경로·D02 서버 projection 경계는 제품 delta에 포함되지 않았으며 pass1 결과를 유지합니다. W02는 비용 가설과 잔여 미검증 조건입니다. X01 전체 fixed 검사와 두 snapshot 대사는 기준선에 있었습니다. 이번 추가 고정 이름 읽기를 전체 재투영 비용으로 귀속하지 않습니다. 기본20/최대50 및 두 권리 snapshot은 승인 계획의 원칙이고 후보별 독립 scope/session은 공유 캐시와 권리 회수 전파의 tradeoff가 있습니다. 기존 성능 재최적화 중단을 유지하며 추가 최적화 규칙을 만들지 않습니다.

## 제한

두 BLOCK은 새 명령·초안 상태 전이에 관한 것입니다. 실제 고객 연결·운영 반영·전체 성능·브라우저 수용 PASS를 주장하지 않습니다. 수정 뒤 새 해시로 해당 경로를 재검토해야 합니다. 한국어 독해 검토와 의미 보존 검토를 각각 수행했으며 확정 코드 경로와 미실행 검증을 구분했습니다.
