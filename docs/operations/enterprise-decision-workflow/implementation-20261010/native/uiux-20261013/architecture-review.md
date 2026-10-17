# 독립 구조 검토

판정은 **WATCH**입니다. 확인한 코드에서 권한 경계, 고정 평가 원문·지문, 기존 쓰기 payload 또는 S/현대 화면 경로를 바꾸는 구조 BLOCK은 발견하지 못했습니다. 이는 전체 구현 완료나 운영 반영 승인이 아닙니다.

검토 시점은 architecture-review.json의 reviewedAtUtc입니다. review-scope.json에 있는 123개 파일을 해시 대사했고 모두 일치했습니다. 123개 전체의 바이트 동일성 확인과 핵심 계약의 코드 읽기 검토를 구분합니다. 전체 dirty diff는 이번 변경의 원본으로 사용하지 않았습니다. 제품·시험·서버·DB를 실행하거나 수정하지 않았습니다. 한국어 문서는 korean-plain-writing 스킬을 적용했습니다.

## 확인한 경계

- 새 GET은 application DTO/읽기 port → DB adapter → HTTP → app 호출 → presentation 선택기로 나뉩니다. read-decision-evaluation-options.ts:118,127의 두 snapshot은 안건 권리를 검사하고 세 형식의 기존 전용 reader를 다시 실행합니다. 같은 파일:40~100은 고정 개정의 이름을 투영하고 원문 지문을 반환합니다. 지원하지 않는 형식·버전은 목록 전체를 실패시킵니다.
- enterprise-evaluation-repository.ts:59~143은 조직·mode·안건·개정·정렬과 cursor를 결합합니다. created_at의 마이크로초 키와 ID를 사용하므로 표시용 밀리초 변환으로 페이지 위치를 잃지 않습니다. query 중복은 enterprise-decision-evaluation-options-api.ts:39에서 거부합니다. cursor는 인증 토큰이 아니며 실제 조회 권한 검사가 별도로 유지됩니다.
- portfolio-choice-draft.ts:140 이후 변환은 네 참조와 기존 부가 필드만 payload로 반환합니다. 불완전 행과 자원 확인이 끝나지 않은 행은 전송하지 않습니다. server-investment-panel.ts:118의 편집 처리는 preview·확인 상태·CSV를 무효화합니다. 기존 저장 평가가 남아도 dirty 동안 명령을 막고 과거 결과로 표시합니다.
- investments.ts:424~458의 표시 이름 투영은 의존 권리 확인 뒤 수행하며 두 번째 snapshot에서도 참조·고정 표시를 다시 확인합니다. read-decision-portfolio.ts:176~186은 목록의 각각 고정 portfolioRevision에서 이름을 가져옵니다. display는 document 밖에 있고 두 번째 snapshot의 전체 결과 비교는 그대로 유지합니다(:343).
- server-screen-navigation.tsx:63은 S 전용 11개 경로로 이동합니다. server-navigation-guard.tsx:33~38은 소유한 이동 메뉴에만 미저장 확인을 적용합니다. server-workspace-client.tsx:185의 투자 panel 연결과 guard 상태는 S 화면 안에 있습니다. shell·브라우저 뒤로가기까지 보호한다는 계약은 만들지 않았습니다.
- supply-chain-decision-summary.ts:6~26은 같은 projection의 checks·constraints·missingEvidence를 분류합니다. 새 순위·가격·적격성을 계산하지 않습니다. 계산 source artifact 두 manifest와 이번 소유 파일의 경로 교집합은 없었습니다. portfolio 생성기는 evaluate-portfolio.ts의 runtime import만 추적합니다(scripts/portfolio-engine-artifact.mjs:7,52~74). 표시 mapper가 계산 artifact를 확장하는 연결은 발견하지 못했습니다.
- server-workspace-session.ts:49~56의 입력별 멱등 키와 :97~100의 동일 callback 재시도는 유지됩니다. 새 조회는 쓰기 port 호출을 추가하지 않습니다. 테스트 원문에는 SQL GET 무쓰기, 세 형식, 두 번째 snapshot의 비선택 대안 회수, 동률 keyset 사례가 있습니다. 이 검토에서 테스트를 재실행하지는 않았습니다.

## WATCH와 선택의 비용

**ARCH-W01 — 선택 목록 오류 원인 전달.** use-portfolio-choice-options.ts:190은 미지원 형식의 422, 권한 거절, 전송 실패를 모두 ‘현재 권한으로 다시 조회’로 합칩니다. 서버의 안전한 미지원 형식 사유(:26)가 UI에 도달하지 않습니다. 권한 실패 시 참조와 이름을 지우므로 정보 유출 BLOCK은 아닙니다. 하지만 사용자가 권한을 바꾸면 해결될 문제로 오해할 수 있습니다. 안전한 HTTP 상태·오류 코드별 이유를 전달하고 이름·ID 초기화는 유지하는 국소 보완을 권고합니다. raw 형식이나 제한 항목 정보를 노출하지 않는 것이 조건입니다.

**ARCH-W02 — 후보 수에 비례하는 읽기 비용.** portfolio-choice-editor.tsx:38은 각 후보 행에서 독립 hook을 실행합니다. hook은 시작할 때 안건 첫 페이지를 읽습니다(:199~218). 새 서버 목록은 항목마다 전용 reader를 두 snapshot에서 실행합니다(read-decision-evaluation-options.ts:122~139). X01 이름 투영도 각각 고정 개정을 읽습니다(read-decision-portfolio.ts:176~186). 안전한 권한 경계를 재사용한 선택은 합리적이지만 후보가 늘면 같은 scope의 요청과 의존 읽기가 늘어납니다. 동일 scope/session의 요청 공유 및 snapshot 내 중복 읽기 절감을 추후 계측할 수 있습니다. 현재 권리 재검사를 생략하거나 장기 캐시로 바꾸는 최적화는 권고하지 않습니다. 실제 지연·부하 실패를 이번 읽기 검토만으로 확정하지 않습니다.

## 판단 범위와 미확인

최종 브라우저 수정, 전체 품질 명령과 78개 기준의 최종 대사는 미확인입니다. 전달받은 API·portfolio·DOM 부분 PASS는 위 개별 문제를 면제하지 않으며 직접 실행 증거로 주장하지 않습니다. 기존 성능/RAG 중단, 고객 연결·push·운영 보류와 원본 보존을 유지합니다. 검토 시점 뒤 수정된 파일은 해시를 갱신하고 해당 계약을 재검토해야 합니다. 형식·라벨 취향이나 미확인 성능 추측을 구조 BLOCK으로 확대하지 않았습니다.

## W02 기준선 대사 부록 — 2026-10-14

기존 보고서의 W02를 신규 계약 결함으로 읽어서는 안 됩니다. 원문 파일과 대사한 결과, X01의 전체 목록 fixed 검사와 execute의 두 snapshot 전체 view 비교는 이번 변경 전부터 있었습니다. 기준선 사본 bf47369c8e4d815323dd726bd407cc7bbd468ddfd3c6876a44fbe388892080fd.bin의 실제 SHA-256도 review-scope의 baselineSha256과 일치합니다. 기준선 :152는 모든 목록 항목을 fixed로 읽으며 :306~312는 전체 view의 두 번째 snapshot과 canonicalJson 비교를 수행합니다. 따라서 ‘X01 전체 두 snapshot 재투영’ 전체를 이번 추가 비용으로 귀속하면 부정확합니다.

이번 추가 읽기는 현재 read-decision-portfolio.ts:176~186에서 목록 항목이 참조하는 고정 portfolioRevision의 display를 만드는 부분입니다. 현재 revision 및 이미 읽은 같은 revision은 readRevisions Map을 사용하고, 아직 읽지 않은 과거 개정마다 readPortfolioInSnapshot이 한 번 추가됩니다. 선택 상세 :88은 choice별 고정 안건·대안 이름을 projectPortfolioChoiceDisplays로 읽는 부분이 추가됐습니다. 고정 이름과 기존 의존 권리 검사를 결합하기 위한 비용이며, 그 필요성을 벗어난 계산이나 쓰기 side effect는 확인하지 못했습니다.

새 evaluation-options API의 기본20·최대50과 두 권리 snapshot은 사전에 승인된 03-data-api-and-compatibility.md의 계약입니다. 후보별 안건 GET은 독립 행의 scope/session과 실패 초기화를 유지하는 구현입니다. 공유 캐시를 도입하면 권리 회수·오류·문맥 교체 때 모든 소비 행의 이름과 선택을 함께 무효화해야 하므로 단순한 요청 수 감소만으로 더 나은 설계라고 판정할 수 없습니다.

실제 Next 로그 run-4eac4acc-0db9-4751-9161-f1b6452a0fd8/serve-uiux.log:21~22에서 첫20개 조회는 총6.4초, Next4.8초, application1587ms였고 다음 목록은 총143ms, application115ms였습니다. 이는 한 실행의 관찰입니다. p95·부하·동시 권리 회수·대규모 후보의 결과를 증명하지 않습니다. 로그의 cold compile 시간을 application 반복 계산 지연으로 귀속하지 않습니다.

W02의 정확한 분류는 **추적할 비용 가설과 잔여 불확실성**입니다. 확정된 신규 계약 결함·추가 구현 요구·이번 완료의 구조 BLOCK이 아닙니다. 성능 반복 최적화의 기존 사용자 중단은 유지합니다. 권한 재검사를 줄이는 최적화를 시작하라는 권고가 아니며, 이번 범위에서 추가 부하 시험이나 수정도 수행하지 않았습니다. W01 수정 뒤의 새 해시 검토는 별도로 남습니다.
