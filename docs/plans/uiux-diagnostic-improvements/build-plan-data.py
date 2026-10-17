"""계획 원장·작업 카드·추적표를 같은 정의에서 작성합니다. 제품 코드는 실행하지 않습니다."""
from pathlib import Path
import csv
import json
import hashlib
import re

BASE = Path(__file__).resolve().parent
REPO = BASE.parents[2]
if (BASE / 'task-ledger.json').exists() and json.loads((BASE / 'task-ledger.json').read_text(encoding='utf-8')).get('implementationAuthorized'):
    raise RuntimeError('구현을 시작한 원장입니다. 이 최초 계획 생성기로 실행 상태와 증거를 덮어쓸 수 없습니다. 현재 원장과 문서를 직접 갱신하세요.')
aliases = {'V':'src/presentation/enterprise/','W':'src/app/enterprise/','PC':'src/presentation/components/','AD':'src/application/enterprise/dtos/','AU':'src/application/enterprise/use-cases/','AP':'src/application/enterprise/ports/','IC':'src/infrastructure/api-client/','HTTP':'src/infrastructure/http/routes/','DB':'src/infrastructure/db/repositories/','TP':'test/unit/presentation/enterprise/','TI':'test/unit/infrastructure/api-client/','TA':'test/unit/application/enterprise/','TH':'test/integration/http/enterprise/','IA':'test/integration/application/enterprise/','TE':'test/e2e/'}
def expand(s):
    proposed=s.startswith('NEW:')
    s=s.removeprefix('NEW:')
    head, sep, tail=s.partition('/')
    path=aliases.get(head,head+'/')+tail if sep and head in aliases else s
    return {'path':path,'kind':'proposed' if proposed else 'existing'}
tasks=[]
def task(n,stage,title,issues,deps,owner,files,tests,goal,red,green,refactor,criteria,size='중간'):
    tasks.append(dict(id=f'UXP-{n:02}',stage=stage,title=title,issues=issues.split(','),dependencies=[f'UXP-{x:02}' for x in deps],owner=owner,status='planned',size=size,files=[expand(x) for x in files.split('|')],tests=[expand(x) for x in tests.split('|') if x],goal=goal,red=red,green=green,refactor=refactor,criteria=criteria,evidence=[]))

task(1,'P0','기준선·화면 책임·기존 실패 고정','ALL',[],'통합',
'HANDOFF.md|docs/plans/token-supply-chain-optimization/11-known-limitations.md|src/app/enterprise/decision-workspace-client.tsx','',
'실제 worktree와 미커밋을 포함한 코드, S/현대 화면 구분, 기존 실패를 구현 기준선으로 남깁니다.',
'진단의 333개 소스 해시와 현재 소스를 비교하고 차이가 있으면 해당 발견의 현재성을 미확정으로 처리합니다.',
'작업 경로·브랜치·HEAD·변경 파일 해시·화면별 route/contract를 기록합니다. 기존 336/41/3 기록을 별도 기준선으로 둡니다.',
'원본·통합·과거 캡처의 역할을 한 표로 정리합니다. 기존 계획 상태는 갱신하지 않습니다.',[
('기준선 보존','구현 재개 시점','HEAD·dirty·검토 소스 해시를 기록한다','미커밋 포함 기준선과 보호 대상이 식별되고 기존 파일을 되돌리지 않는다','문서·해시 대사'),
('화면 구분','S와 현대 D02가 존재할 때','동일 진단 항목의 route/contract를 확인한다','U01/U02의 S 범위와 현대 D02/X01 범위가 구분된다','route/source 대사'),
('기존 실패 보존','원380개 기록을 인용할 때','기존 품질 상태를 기록한다','336 통과·41 실패·3 미실행을 이번 UI의 완료율로 바꾸지 않는다','검증 원장 대사')], '작음')
task(2,'P0','실행 조건·검사 계획·증거 위치 확정','ALL',[1],'통합',
'test/support/enterprise-test-storage-budget.mjs|test/support/token-supply-chain-ui-playwright.config.ts|test/support/enterprise-ui-next-http-entry.ts','',
'현재 저장·실행 보류를 지키고 가능한 검증만 시작할 수 있게 합니다.',
'기존 roots 합집합·예약량·DB 수·최소 여유를 확인합니다. 실패하면 시험이 시작되지 않는 상태를 확인하고 미실행으로 기록합니다.',
'읽기 전용 전검사 후 허용된 새 UUID·소유 PID·포트·DB·output을 정합니다. 신규 Design Autopilot 구현 실행의 과업·화면·상태 검사 계획을 구현 전에 고정합니다.',
'명령·소스해시·요청 viewport·실측 viewport·결과·종료를 같은 evidence index에 연결합니다. 예약을 줄이거나 root를 숨기지 않습니다.',[
('상한 준수','40GiB·16GiB 여유·DB 최대8개 각512MiB 조건','원래 전검사와 예정 예약량을 적용한다','실패 시 서버·Vitest·build가 시작되지 않으며 삭제·상한 변경·우회가 없다','guard receipt/미실행 기록'),
('소유 실행','전검사를 통과한 경우','새 UUID와 소유 포트/PID/DB를 할당한다','3192/3193과 다른 작업자의 process/DB를 건드리지 않는다','실행 manifest'),
('고정 검사 범위','제품 코드 수정 전','S·현대 D02/D04/X01 및 공통 회귀 시나리오를 고정한다','이전 진단용 BLOCKED를 조작하지 않고 새 구현 검사 범위가 보존된다','검사 계획 해시')])
task(3,'P1','평가 선택 DTO·cursor·권한 계약 확정','U01,U03',[1],'조회 계약',
'AP/enterprise-evaluation-repository.ts|AD/decisions.ts|AD/decision-commands.ts|AD/decision-portfolio.ts|NEW:AD/decision-evaluation-options.ts','TH/decisions-api.test.ts',
'이름 기반 선택의 실제 데이터 원천과 신규 읽기 계약을 확정합니다.',
'안건 목록만으로 과거 고정 평가·지문·소속 대안을 제공할 수 없음을 예제별로 대사합니다. current 이름 혼입·다른 scope cursor 반례를 먼저 정합니다.',
'03 문서의 evaluation-options 제안을 typed DTO·세 형식 식별·안정 cursor·권리 정책으로 고정합니다. 이름은 표시이고 ID+지문은 참조라는 경계를 정합니다.',
'legacy 단건과 analysis-status를 일반 목록처럼 재사용하는 안을 제외합니다. DB migration 없이 읽을 수 있는 필드를 확인합니다.',[
('세 형식 계약','legacy/workflow/supply-chain 평가가 있을 때','각 형식의 선택 항목을 정의한다','format/version과 원래 ID·지문·고정 개정·대안이 손실 없이 표현된다','계약 예제/타입 검토'),
('scope cursor','다른 조직·mode·case·개정 필터 cursor','목록 요청을 구성한다','다른 문맥 cursor와 중복 query의 거부 계약이 명시된다','HTTP 계약 반례'),
('읽기만 확장','이름과 참조가 기존 고정 자료에 있을 때','조회 구조를 설계한다','새 불변 document 필드·엔진 변경·DB migration을 기본 요구로 만들지 않는다','source/저장 계약 대사')])
task(4,'P1','고정 평가의 안정적인 목록 조회 구현','U01',[2,3],'조회 계약',
'AP/enterprise-evaluation-repository.ts|DB/enterprise-evaluation-repository.ts|NEW:AU/read-decision-evaluation-options.ts','NEW:TA/decision-evaluation-options.test.ts|NEW:test/integration/db/enterprise/decision-evaluation-options.test.ts',
'모든 허용 형식의 고정 평가를 누락·중복 없는 페이지로 읽습니다.',
'21개 이상·동률 시각·서로 다른 개정·세 형식·누락 참조·조회 중 권리 회수에서 실패하는 의미 있는 시험을 작성합니다.',
'기존 저장소에 읽기 port를 확장하고 createdAt/id 정렬·cursor·고정 이름 투영·기존 접근 검사와 두 번째 snapshot 검사를 적용합니다.',
'DB import는 infrastructure/db 안에 둡니다. 기존 형식별 검사를 재사용하고 불필요한 공개 raw document를 줄입니다.',[
('페이지 완전성','21개 이상·동률 createdAt·세 형식 데이터','끝까지 다음 목록을 읽는다','안정 순서이며 누락·중복이 없고 nextCursor=null로 끝난다','실제 격리 SQL'),
('과거 이름','고정 평가 뒤 현재 안건/대안 이름 변경','평가 선택 항목을 읽는다','평가가 참조한 고정 이름을 반환하고 현재 이름으로 덮지 않는다','SQL/use-case 회귀'),
('파생 권리','목록 처리 중 membership 또는 비선택 대안 근거 회수','동일 목록을 반환하려 한다','기존 접근 검사 수준으로 거부하고 제한 이름·금액·개수를 새로 노출하지 않는다','권리 회수 통합시험')], '큼')
task(5,'P1','평가 목록 HTTP·client 연결','U01',[4],'조회 계약',
'HTTP/enterprise-decisions-api.ts|IC/enterprise-decision-api-client.ts|NEW:HTTP/enterprise-decision-evaluation-options-api.ts|NEW:src/app/api/organizations/[organizationId]/enterprise/decision-cases/[caseId]/evaluation-options/route.ts','TH/decisions-api.test.ts|NEW:TI/decision-evaluation-options-api-client.test.ts|NEW:TH/decision-evaluation-options-api.test.ts',
'새 조회를 실제 Next 경계까지 연결하고 읽기만 수행하게 합니다.',
'잘못된 query·권한 없음·형식 불일치·abort·GET 무쓰기 반례를 작성하고 thin route의 의존성을 검증합니다.',
'설치된 Next 가이드와 기존 defineRoute 패턴으로 query schema/factory/얇은 wrapper를 만듭니다. private/no-store·signal·정확한 scope를 전달합니다.',
'기존 안건 list/read와 중복되는 경로 생성만 재사용하고 legacy readEvaluation의 의미는 유지합니다.',[
('HTTP 입력','잘못된 limit/cursor·중복 query·다른 mode 요청','새 GET을 호출한다','명시된 query 규칙으로 거부하고 임의 기본값으로 보정하지 않는다','실제 HTTP factory'),
('GET 무쓰기','정상 평가 목록 읽기 전후','GET을 반복 호출한다','평가·선택·예산·감사 사건이 추가되지 않고 고정 지문이 같다','SQL 전후/HTTP 증거'),
('client 취소','조회 중 AbortSignal 취소','client 요청을 중단한다','취소·오류가 빈 정상 목록으로 바뀌지 않고 no-store 응답 계약을 유지한다','client/HTTP 시험')], '큼')
task(6,'P1','후보 선택 controller와 늦은 응답 차단','U01',[5],'투자 UI',
'W/server/server-investment-panel.tsx|IC/enterprise-decision-api-client.ts|NEW:W/server/portfolio-candidate-selector-client.tsx|NEW:V/portfolio-candidate-selector.tsx','NEW:TP/portfolio-candidate-selector.test.tsx|TP/decision-portfolio-client.test.tsx',
'안건→평가→대안을 고르는 상태와 권리 수명을 명확히 만듭니다.',
'조직/mode/session·안건·평가 변경 뒤 늦은 응답, 오류/빈 목록/다음 페이지, 미선택의 반례를 작성합니다.',
'app controller가 client·취소·sequence/scope 대조를 소유하고 presentation에는 options/status/callback을 전달합니다. 하위 선택과 preview를 원자적으로 초기화합니다.',
'선택 ID와 표시 이름을 분리하고 기존 key 기반 remount·AbortController 패턴을 재사용합니다.',[
('종속 선택','안건과 평가/대안을 선택한 상태','안건 또는 평가를 변경한다','안건 변경은 평가·대안·지문을 비우고 평가 변경은 대안을 다시 선택하게 한다','상태 UI시험'),
('늦은 응답','조직/mode/session 변경 직전 요청이 지연됨','새 문맥으로 바꾼 뒤 이전 응답을 받는다','이전 이름·선택·cursor·오류가 새 문맥에 나타나지 않는다','race UI시험'),
('목록 상태','0건·권한 오류·다음 페이지가 각각 존재','선택기를 조회한다','빈 목록·실패·일부 범위가 구분되고 목록 밖 선택은 안정 ID로 유지된다','UI/client 시험')])
task(7,'P1','S 투자 편집의 참조 입력을 선택기로 교체','U01',[6],'투자 UI',
'V/investment-fields-editor.tsx|W/server/server-investment-panel.tsx|src/domain/enterprise/portfolio.ts','TH/investment-portfolios-api.test.ts|TE/enterprise-ui-v6v7/journeys.spec.ts|NEW:TP/investment-candidate-editor.test.tsx',
'기존 후보 네 참조는 자동 채우고 실제 업무 설정만 편집하게 합니다.',
'첫 후보0건·첫 행 복제·다른 후보 의존·선택 변경 후 오래된 preview/평가를 현재 결과로 사용하는 반례를 작성합니다.',
'빈 UI draft→명시적 선택→검증된 PortfolioChoice 변환을 구현합니다. 네 참조를 읽기 전용 상세로 옮기고 기존 일정/규모/역할·의존을 보존합니다.',
'초안 변경과 과거 고정 조회를 분리합니다. 저장·고정·선택 payload와 CAS/멱등은 그대로 유지합니다.',[
('복사 없는 구성','후보0건인 조합과 허용된4개 고정 후보','후보4개를 선택해 저장·미리보기·고정한다','UUID·지문을 타이핑/복사하지 않고 정확한 네 참조가 서버에 저장된다','실제 Next+SQL 여정'),
('불완전 후보','평가/대안 미선택 또는 의존 후보를 제거하려는 상태','저장 또는 제거를 실행한다','가짜 ID/hash를 전송하지 않고 필요한 선택·관계 수정 이유를 표시한다','UI/HTTP 반례'),
('현재와 과거 분리','고정 평가를 만든 뒤 현재 초안 수정','현재 결과의 고정·선택·출력을 시도한다','현재 preview는 무효화되고 과거 평가 원문은 유지되며 현재 결과로 오표시되지 않는다','DOM+저장 회귀')], '큼')
task(8,'P1','X01 고정 이름 투영과 평가 선택 개선','U03',[3,5],'조회 계약·투자 UI',
'AD/decision-portfolio.ts|AU/read-decision-portfolio.ts|V/decision-portfolio-screen.tsx|W/decision-portfolio-client.tsx','IA/decision-portfolio-view.test.ts|TP/decision-portfolio-screen.test.tsx|TP/decision-portfolio-client.test.tsx|TI/decision-portfolio-api-client.test.ts',
'날짜·엔진만 보고 찾던 평가를 실제 고정 이름·기간으로 구분합니다.',
'현재 head 이름 변경·같은 이름/시간·페이지 밖 선택·같은 ID 다른 지문·권리 회수 반례를 추가합니다.',
'불변 document 바깥의 display DTO를 고정 개정에서 투영합니다. 명시 선택·비교·cursor와 ID+지문 URL을 보존합니다.',
'engine/format/hash는 상세로 이동하고 확인되지 않은 변경 사유를 생성하지 않습니다.',[
('고정 이름 표시','같은 이름/시간이며 다른 고정 개정의 평가','X01 목록을 읽는다','고정 당시 이름·기간·저장 시각과 안정 구분으로 평가를 구별한다','view/DOM 시험'),
('선택 보존','선택·비교 평가가 현재 페이지 밖에 있음','다음 페이지·새로고침·고정 URL을 연다','ID+지문 쌍이 유지되고 최신 평가를 자동 선택하지 않는다','client/Next 여정'),
('문서 불변','표시 DTO가 추가된 전후','기존 평가를 다시 읽는다','저장 document·fingerprint·세 형식 결과와 현재 권리 검사가 그대로이다','SQL/hash 회귀')])
task(9,'P2','S 화면 이동 목록을 그룹 메뉴로 변경','U02',[2],'탐색 UI',
'W/server-workspace-client.tsx|W/server/server-workspace-types.ts|V/enterprise-shell.tsx|NEW:V/server-screen-navigation.tsx','TP/route-shell.test.tsx|TE/enterprise-ui-v6v7/shell-context.spec.ts|NEW:TP/server-screen-navigation.test.tsx',
'11개 목적지를 보존하면서 모바일의 첫 판단 내용 앞을 비웁니다.',
'11개 링크의 도달성·현재항목·키보드 확정·문맥 query의 기존 동작을 먼저 고정합니다.',
'라벨 있는 펼침 메뉴와3그룹의 실제 링크를 사용합니다. 현재화면/aria-current를 표시하고 메뉴닫기·초점복귀를 구현합니다.',
'현대 D01-D04/X01와 S route를 합치지 않고 기존 screenNames·enterpriseContextHref를 재사용합니다.',[
('두 번 이동','미저장 변경이 없는390px S화면','화면 이동을 열고 목적지를 누른다','2회 선택으로11개 어느 화면에도 이동하고 기본상태에11개링크가 펼쳐져 있지 않다','모바일 브라우저'),
('키보드 확정','접힌 S 메뉴','Enter/Space로 열고 Tab/Enter로 목적지를 선택한다','탐색만으로 이동하지 않고 현재항목·이름을 읽을 수 있으며 닫으면 초점이 복귀한다','키보드 브라우저'),
('문맥 유지','조직/mode·서비스개정·기간·비용기준이 있는 주소','S 목적지 링크를 만든다','허용 typed context를 보존하고 다른 scope/무관 query를 무조건 복제하지 않는다','route 단위/Next')])
task(10,'P2','새 메뉴의 미저장 이동 취소 보호','U02,U01',[7,9],'탐색 UI·투자 UI',
'W/server/server-investment-panel.tsx|W/server-workspace-client.tsx|V/screen-dialog.tsx|W/server/server-workspace-session.ts','NEW:TP/server-draft-navigation.test.tsx|TE/enterprise-ui-v6v7/journeys.spec.ts',
'새 메뉴를 통한 이동에서 편집값이 조용히 사라지지 않게 합니다.',
'dirty 후보/이름 입력 뒤 메뉴 이동과 취소·저장 뒤 이동의 차이를 실패 시험으로 고정합니다.',
'이 작업이 소유한 이동에서 계속 편집/변경 버리고 이동을 제시합니다. 취소는 입력/초점을 유지하고 저장 참조 복원은 기존 serverRef를 사용합니다.',
'모든 브라우저 이동의 자동 draft복원을 약속하지 않습니다. 새 localStorage/영구초안 저장을 추가하지 않습니다.',[
('이동 취소','미저장 투자 초안에서 새 메뉴 선택','계속 편집을 선택한다','URL·이름·후보·업무 설정이 유지되고 원래 조작점으로 초점이 돌아간다','UI/브라우저'),
('명시적 폐기','미저장 초안에서 이동 확인','변경 버리고 이동을 선택한다','추가 저장 없이 목적지로 이동하며 과거 고정 기록은 바뀌지 않는다','네트워크/Next'),
('보존 범위 명시','직접URL/새로고침/뒤로가기 시험','저장된 고정 참조를 다시 연다','저장 참조는 복원하되 미저장초안의 모든 이동 복원을 완료로 주장하지 않는다','브라우저+인계')])
task(11,'P3','공동 결과·상태·그래프 용어 통일','U03',[1],'문구·판단 UI',
'V/decision-review-screen.tsx|V/supply-chain-followup-comparison.tsx|V/supply-chain-display-labels.ts|V/decision-portfolio-screen.tsx','TP/supply-chain-decision-review-consumer.test.tsx|TP/supply-chain-followup-comparison.test.tsx',
'재무·업무 사용자가 원가 분모와 상태를 설명할 수 있도록 합니다.',
'동일모집단 직접 joint·누락·분모0·미확인·요청/건·현금 분리 fixture에서 기존 수치/상태를 고정합니다.',
'사용자 노출 joint/G08/G09/unknown을 문맥별 설명으로 바꿉니다. 원문 key·enum·format·지문은 유지합니다.',
'공통 라벨로 의미가 같은 곳만 재사용하고 비용/품질/권리의 unknown을 하나로 합치지 않습니다.',[
('분모 설명','공동 충족 원가/건수 표시','D03/D04를 읽는다','같은모집단 직접관측·품질와서비스기준·누락·단위가 드러난다','의미 fixture/문구 검토'),
('원값 보존','0·음수·미확인·분모0 사례','라벨 수정 전후를 비교한다','금액/단위/원값·null/0·현금/기간원가가 그대로이다','DOM 값 회귀'),
('내부용어 위치','X01 제목·일반 안내','해당 화면과 근거 상세를 읽는다','설명없는 G번호/joint는 일반표현에서 빠지고 추적원문은 상세에 남는다','화면 검토')], '작음')
task(12,'P3','근거 상세와 이름 표시 규칙 정리','U03',[8,11],'문구·판단 UI',
'V/decision-portfolio-screen.tsx|V/supply-chain-followup-comparison.tsx|W/decision-supply-chain-comparison.tsx','TP/decision-portfolio-screen.test.tsx|TP/supply-chain-followup-comparison.test.tsx',
'기술 근거를 잃지 않으면서 기본 화면의 해석 부담을 줄입니다.',
'선택·비교·follow-up의 동일원문과 drawer권리회수·projection교체 반례를 작성합니다.',
'format/version/engine/지문·G번호는 라벨있는 상세에 정리하고 업무 이름·기간·현재상태를 앞에 둡니다.',
'클라이언트 재계산/명칭추정 없이 기존 상세·접근검사를 재사용합니다.',[
('기술원문 보존','숨겨진 기술참조가 필요한 경우','근거상세를 연다','원래 ID/지문/형식/엔진이 정확히 읽히고 수정필드가 아니다','DOM/원문대사'),
('정확한 대상','선택평가와 비교평가가 다름','각 근거를 연다','각각의 고정이름·기간·참조를 표시하고 혼합하지 않는다','UI상태 시험'),
('권리변경','상세가 열린 중 권리회수/평가교체','새조회 결과를 적용한다','이전 민감이름/금액/상세가 남지 않는다','client회귀')])
task(13,'P3','D02 표시 전용 판단 요약 모델','U04',[2,11],'문구·판단 UI',
'AD/supply-chain-comparison.ts|W/decision-supply-chain-comparison.tsx|NEW:V/supply-chain-decision-summary.ts','NEW:TP/supply-chain-decision-summary.test.ts',
'서버판정에서 확인범위·미충족·미확인·다음확인을 읽기 쉬운 표시로 만듭니다.',
'eligible/excluded/pending·checks pass/fail/unknown·requiredConstraints·missingEvidence-only·rank null의 fixture를 먼저 작성합니다.',
'같은 projection의 상태를 그룹으로 설명하는 순수 표시함수를 작성합니다. cost/eligibility/rank를 재계산하지 않습니다.',
'중복조건은 같은 대안·같은 의미일 때만 묶고 원인별 상세 연결은 보존합니다.',[
('판정 무변경','서버의세 eligibility·rank null·부분원가','요약을 만든다','서버판정/순위/금액/selectionRecommended:false가 바뀌지 않는다','표시함수 시험'),
('필수 차이','위반과미확인조건이 함께 있음','요약을 만든다','미충족과미확인을 구분하고 missingEvidence-only도 누락하지 않는다','혼합상태 fixture'),
('빈/0 구분','rows없음·실제0·unknown·분모0','요약을 읽는다','각각 별도상태이며 가상후보·가상금액·분모계산을 만들지 않는다','경계 fixture')])
task(14,'P3','D02 요약 배치와 정확한 다음 행동','U04',[13],'문구·판단 UI',
'W/decision-supply-chain-comparison.tsx|W/decision-supply-chain-workspace.tsx|V/decision-workspace.module.css','TP/decision-supply-chain-comparison.test.tsx|TP/decision-supply-chain-workspace.test.tsx|TE/token-supply-chain-ui/flows.spec.ts',
'표 정독 전에 현재 판단범위와 막힌이유·다음근거를 찾게 합니다.',
'요약의대안링크·이전결과·고정가능상태·projection교체 뒤 상세초기화를 시험합니다.',
'상단 요약과 기존 8열표·하단 조건목록을 역할별로 재배치합니다. 동일projection의 대안상세로 이동하며 새명령을 추가하지 않습니다.',
'이전결과는 원래조건과 함께 표시하고 current/frozen/previousResult의 수명을 그대로 유지합니다.',[
('요약 우선','비교가 준비된D02','데스크톱/모바일 상단을 읽는다','판단범위·막힌조건·다음확인이 표의 전체정독 전에 식별된다','실제화면 관찰'),
('근거 연결','서로다른대안2개','각 요약의 근거보기를 선택한다','선택한대안과 같은 projectionHash 상세만 열린다','UI+Next여정'),
('이전결과','새분석 중/실패 후 이전결과표시','고정행동을 확인한다','이전조건 표지가 있고 새조건 현재결과로 고정할 수 없으며 access실패 시 제거된다','workspace회귀')])
task(15,'P3','공통 안내와 현재 경고의 우선순위','U05,U04',[11,14],'문구·판단 UI',
'V/decision-home-screen.tsx|V/decision-review-screen.tsx|V/decision-portfolio-screen.tsx|W/decision-supply-chain-comparison.tsx','TP/decision-home-review.test.tsx|TP/decision-review-screen.test.tsx|TP/decision-supply-chain-comparison.test.tsx',
'같은안내의 반복을 줄이고 새경고·현재행동을 구별합니다.',
'합성/부분/고정/선택/승인 구분에 필요한 설명을 목록화하고 줄인 뒤 사라지는 의미가 없는지 대사합니다.',
'공통문맥은 상단, 현재판단의 제한은 본문, 기술설명은 상세로 나눕니다. 위험·미확인 안내는 기본으로 읽게 합니다.',
'같은 사실만 중복제거하고 서로다른 자료범위·공개이용권·실측제한은 합치지 않습니다.',[
('사실 보존','합성·부분원가·고정평가 화면','안내를 정리한다','모드/자료범위/선택승인지급의 구분을 여전히 찾을 수 있다','의미보존 검토'),
('경고 발견','상시안내와새오류가동시에존재','화면을 읽는다','새경고 원인과복구가 공통설명보다 명확하게 나타난다','상태화면 검토'),
('정보 대안','중요한 조건을상세로 옮기려는경우','접힌기본상태를 확인한다','결정을막는조건은 숨기지않고 상세원문으로 이어진다','기본상태 캡처')])
task(16,'P4','비활성 행동 사유 계약과 날짜 안내','U05',[2],'상태·공통 UI',
'V/screen-primitives.tsx|V/contract-screen.tsx|V/decision-portfolio-screen.tsx','TP/screen-primitives.test.tsx|TP/ui-workspace.test.tsx',
'사용자가 버튼을 누를 수 없는 실제 이유를 키보드·터치에서도 읽게 합니다.',
'날짜없음·busy·권한·선택없음·연결없음 caller를 분류하고 잘못된 기본사유 반례를 고정합니다.',
'visible reason과 aria-describedby를 연결하는 호환 가능한 props를 추가하고 영향을 받는caller에 실제사유를 전달합니다.',
'기본텍스트 전역치환과 title-only 해결을 피합니다. 공통API의 기존행동을 보존합니다.',[
('날짜 사유','전환날짜가없음','계약비교 버튼을 읽는다','전환시점 선택 안내가 보이고 서버미연결로 표시되지 않는다','DOM/브라우저'),
('사유 분류','busy·권한·선택·연결조건','각 비활성행동을 읽는다','실제원인과 일치하는 사유이며 처리중에는 중복명령이 나가지 않는다','caller행렬 시험'),
('접근 가능한 이유','키보드/터치 사용자','비활성버튼 주변 설명을 읽는다','title/hover 없이도 사유와 필요한 행동을 확인할 수 있다','키보드·터치 관찰')])
task(17,'P4','S 오류의 업무 설명·기술 상세 분리','U05',[16],'상태·공통 UI',
'W/server/server-workspace-session.ts|W/server/server-command-recovery.tsx|src/presentation/platform/platform-error.ts|NEW:V/server-command-error-view.tsx','NEW:TP/server-command-error-view.test.tsx|TP/ui-workspace.test.tsx',
'오류코드를 해석하지 않고 다음복구를 선택하게 합니다.',
'401/403·409·입력오류·결과미확정·서버오류별 보존/삭제/재조회/재시도 상태를 먼저 대사합니다.',
'기존 구조화된 오류를 업무문장과 선택가능한복구로 표시하고 code/HTTP/requestId는 기술상세로 보존합니다.',
'재시도 정책·멱등키·자동요청은 바꾸지 않습니다. 존재하지 않는 공통컴포넌트 재사용으로 문서화하지 않습니다.',[
('원인과 복구','대표오류5종','S화면에 오류를 표시한다','첫문장에서 원인·보존상태·다음행동을 읽고 기술값은 상세에 남는다','오류fixture/화면'),
('충돌','저장409 발생','최신조회와 같은요청 재시도를 구분한다','입력을허용범위에서보존하고 자동덮어쓰기/새키재시도가 없다','명령회귀'),
('권리회수','403 또는 근거회수','오류복구화면을 연다','제한값을 제거하고 모든입력보존이라는 거짓문구를 표시하지 않는다','권리회수 UI')])
task(18,'P4','미리보기·고정·선택·복구 상태 통합 회귀','U01,U04,U05',[7,14,17],'통합·상태 UI',
'W/server/server-investment-panel.tsx|W/decision-supply-chain-workspace.tsx|W/server/server-command-recovery.tsx','TH/portfolio-current-decision.test.ts|TH/portfolio-state-read.test.ts|TP/decision-supply-chain-workspace.test.tsx|TP/decision-workspace-review-requests.test.tsx',
'여러UI개선이 기존명령·권한의 수명을 약화하지 않았음을 확인합니다.',
'초안변경중확인창·느린응답·409·응답유실·권리회수·같은ID다른지문을 조합한 반례를 추가합니다.',
'필요한 최소상태 무효화와 stale응답차단을 적용하고 기존명령본문/키/대상개정을 유지합니다.',
'상태마다처리부를중복만들지않고 명시적인 현재/이전/고정 대상 구분을 공유합니다.',[
('사건 분리','preview→저장→고정→선택 흐름','각 단계UI와서버기록을 비교한다','고정이선택/승인/지급으로표시되지 않고 기존전이만 수행한다','SQL/HTTP/DOM'),
('미확정 재전송','서버결과 응답유실','동일요청을명시적으로재시도한다','기존키/본문으로 처리하며 중복선택/고정이 생기지 않는다','통합반례'),
('오래된 표시 차단','scope·평가·권리가바뀐후 이전응답도착','상세/버튼/요약을 확인한다','이전 민감자료가복원되지 않고 현재참조와일치하지 않는명령은 비활성이다','race/권리시험')])
task(19,'P5','그래프 근거 선택 영역과 겹침 확인','A11Y-01',[2],'접근성 UI',
'V/decision-analysis-graphs.tsx|V/decision-analysis-graphs.module.css','TP/decision-analysis-graphs.test.tsx|TE/enterprise-ui-v6v7/native-zoom.spec.ts',
'작은점을 누르기어려운 경우에도 정확한대안의 근거를 열게 합니다.',
'근접점·동일좌표·200%·터치·Enter/Space에서 현재 누름영역과대상선택을 실측합니다.',
'점모양을유지하며 적절한hit영역 또는 명시적목록/표선택을 제공하고 겹침우선순위를 검증합니다.',
'전역확대·금액재계산 없이 기존표대체와desc/키보드행동을 보존합니다.',[
('누름 영역','고립점과근접점이있는그래프','실제CSS영역과터치선택을측정한다','44px목표 또는 명확한동등선택경로를제공하고 작은SVG수치만으로PASS를내지않는다','기하실측+터치'),
('겹침 정확성','같거나가까운좌표의여러대안','원하는대안을선택한다','확대한투명영역때문에다른대안이열리지않고 목록/표에서정확히선택한다','브라우저반례'),
('키보드·표 유지','마우스를쓰지않음','Enter/Space와표근거버튼을사용한다','동일고정근거가열리고focus/name/desc가유지된다','키보드·DOM')])
task(20,'P5','긴 자료명·금액·모바일 읽기','A11Y-02',[2],'접근성 UI',
'V/portfolio-screen.tsx|V/portfolio-screen.module.css','TP/portfolio-screen.test.tsx|TE/enterprise-ui-final/screens.spec.ts',
'동일접두사자료와 긴이름을 구별하면서 비교수치를 보존합니다.',
'현실적인긴조직/자료명·무공백·같은접두사·큰금액/음수/0/미확인 fixture로 재현합니다.',
'자료명을줄바꿈하거나 전체명을읽는상세를제공하고 numeric열은원값을읽을수있게합니다.',
'표영역의스크롤과페이지넘침을구분하고모든셀에일괄ellipsis를적용하지않습니다.',[
('이름 구분','같은접두사와다른접미사의긴자료2개','320/390px에서읽는다','title/hover 없이전체명을구별한다','모바일·긴값캡처'),
('수치 보존','큰값·음수·0·미확인','표와상세를비교한다','숫자/단위/부호를자르거나0과미확인을합치지않는다','DOM/시각대사'),
('확대 읽기','200%브라우저확대','자료표와근거행동을사용한다','필요한표만자체스크롤하며내용·행동이잘리거나페이지밖에숨지않는다','실제확대 검증')])
task(21,'P5','움직임 감소와 반복 행동 피드백','MOTION-01',[2],'접근성 UI',
'src/presentation/styles/tokens.css','test/unit/presentation/components/app-shell.test.tsx|TE/token-supply-chain-ui/flows.spec.ts',
'움직임을줄인설정에서버튼의크기변화를없애고반응은유지합니다.',
'reduced-motion과일반모드의active변환·focus·색피드백을실제브라우저에서확인합니다.',
'해당reduce규칙에서transform도제거하고색·테두리·상태문구를유지합니다. 과도한새애니메이션을추가하지않습니다.',
'공통토큰을쓴Main/Enterprise의시각회귀를한번대조하고성능벤치마크로확대하지않습니다.',[
('움직임 감소','prefers-reduced-motion:reduce','버튼을누른다','scale이적용되지않고색/테두리/문구반응은유지된다','computed style/관찰'),
('키보드 초점','키보드로반복행동','Tab/Enter를사용한다','초점이보이고동작/비활성구분이사라지지않는다','키보드브라우저'),
('공통회귀','Main과Enterprise의같은토큰','Light/Dark에서기본행동을확인한다','불필요한모션/새패키지/레이아웃변화없이일관된반응이다','대표화면 캡처')], '작음')
task(22,'P6','집중 회귀와 읽기 권한·호환 대사','ALL',[8,10,12,15,18,19,20,21],'통합',
'test/integration/application/enterprise/decision-portfolio-workflow-view.test.ts|test/integration/db/enterprise/supply-chain-portfolio-artifact-storage.test.ts','IA/decision-portfolio-view.test.ts|TH/investment-portfolios-api.test.ts|TA/supply-chain-portfolio-reference.test.ts',
'개별수정결과를세형식·과거자료·권한·이벤트관점에서묶어확인합니다.',
'변경전허용/거부·old-document/hash·GET무쓰기 oracle을고정하고기존실패ID와분리합니다.',
'변경범위의단위·SQL/HTTP를승인된runner로직렬실행하고실제exit/결과를수집합니다.',
'중복실행횟수를성과로세지않고원인있는반례와unique시험으로정리합니다.',[
('세형식 회귀','과거legacy/workflow와현재supply-chain','조합조회/저장/고정을실행한다','원래결과·지문·권한·구형읽기가유지된다','통합회귀'),
('조직 격리','조직/mode와권리회수반례','조회·재시도·다음목록을실행한다','이름/금액/참조가다른scope로노출되지않는다','SQL/HTTP회귀'),
('시험 증거','집중회귀가끝났거나guard로중단','결과원장을작성한다','실제명령/exit/source/runID와PASS/FAIL/미실행을구분한다','evidence index')])
task(23,'P6','실제 브라우저 여정·기기·키보드 검증','ALL',[22],'통합·접근성',
'test/support/token-supply-chain-ui-playwright.config.ts|test/support/enterprise-ui-next-http-entry.ts','TE/token-supply-chain-ui/flows.spec.ts|TE/enterprise-ui-v6v7/journeys.spec.ts|TE/enterprise-ui-v6v7/shell-context.spec.ts',
'신규결정화면과기존S화면을같은소스의실제Next합성환경에서검증합니다.',
'05문서의여정J01-J10·기기/상태행렬을구현전에고정하고현재결함재현을저장합니다.',
'허용된격리Next+SQL환경에서핵심여정·Light/Dark·키보드·확대·긴값을확인합니다.모형harness를제품Next검증으로표시하지않습니다.',
'요청크기/실측크기와세션소유권·정상종료·설정복원을기록하며실패시만원인에따라재검사합니다.',[
('핵심여정','같은동결소스·실제Next합성DB','J01-J10을수행한다','선택/저장/이동/근거/복구가실제HTTP와일치하고전체결과를기록한다','Next여정'),
('화면 행렬','320/390/768/1440/1920과확대·테마','행렬별캡처/실측을수행한다','요청viewport와실측폭을둘다기록하고잘림/넘침/초점/대비를확인한다','브라우저측정'),
('안전 종료','이번검증의server/DB가실행됨','소유실행을정상종료한다','자기PID/DB만정리하고보존자료·다른서버·원래설정을유지한다','종료/복원증거')])
task(24,'P6','독립 디자인 재평가와 사용자 과업 확인','ALL',[23],'디자인 검토',
'docs/plans/uiux-diagnostic-improvements/02-screen-and-interaction-spec.md','',
'자동검사와별도로업무이해·정보순서·접근성을독립평가합니다.',
'25/40의범위와P1/P2를새화면에대응시키고동일범위가아닌점수는추세로비교하지않습니다.',
'새Design Autopilot검사후격리A/B critique·사실/한국어검토를진행하고실제사용자평가유무를구분합니다.',
'점수와개별결함의중요도를분리하고새화면/S화면별잔여문제를남깁니다.',[
('디자인 기준','동일명시범위재평가','독립A/B와사실/문구검토를수행한다','28/40이상이며P0/P1미해결0건을충족하거나미달이유를남긴다','critique/문제대사'),
('과업 관찰','평가담당또는가능한실제사용자','어떤평가·어떤미확인·다음행동인지설명한다','틀린승인/총원가/실측주장없이과업을완료하고실제사용자부재시그한계를명시한다','관찰기록'),
('기계와판단 분리','탐지0건또는일부PASS','최종상태를작성한다','a11y/사용자만족/전체기능인증으로확대하지않고DA가실제최종판정한다','gate/보고서')])
task(25,'P6','전체 품질 명령과 기존 실패의 별도 판정','ALL',[22,23],'통합',
'package.json|docs/plans/token-supply-chain-optimization/11-known-limitations.md','',
'제품완료주장에필요한품질을지키며기존실패를숨기지않습니다.',
'기존336/41/3·coverage미실행·성능중단을기준선으로고정하고새품질명령의자원조건을확인합니다.',
'05문서의11개공통명령을허용된runner로실행가능한범위만수행합니다.실행불가/기존실패/신규회귀를분리합니다.',
'이계획은성능반복이나41개전체수리로확대하지않습니다.전체게이트미완시로컬수정확인과전체품질완료를구분합니다.',[
('품질 명령','저장guard통과와실행허용조건','11개공통품질명령을검토/실행한다','명령별실제결과또는미실행이유가있으며일부PASS를전체PASS로바꾸지않는다','quality matrix'),
('기존 실패','동일ID의기존실패와신규실패가존재','source/fixture를대조한다','새회귀는해결대상으로분리하고기존41개전체수리를자동재개하지않는다','failure delta'),
('보류 준수','coverage/플랫폼/빌드전검사실패','게이트를판정한다','예약축소/삭제/상한확대없이멈추고완료표시를보류한다','미실행/guard증거')])
task(26,'P6','증거·원장·인수인계와 반영 검토','ALL',[24,25],'통합',
'docs/plans/PLAN_uiux-diagnostic-improvements.md|HANDOFF.md|docs/plans/uiux-diagnostic-improvements/task-ledger.json','',
'다음담당자가무엇이바뀌었고무엇을확인하지못했는지재현할수있게합니다.',
'78기준의주증거누락·중복ID·보류의PASS승격·보호파일변경을대사합니다.',
'변경파일/검사명령/source해시/스크린샷/잔여제한/복원기준을보고서로정리하고작업별상태와Notes를갱신합니다.',
'기존계획/진단/스냅샷은보존하고정확한새문서만연결합니다.운영반영은별도명시승인뒤의행동으로남깁니다.',[
('추적 완결','26작업·78기준의결과가준비됨','원장/추적표/근거를대사한다','모든기준에주증거또는미완사유가있고기존계획상태를오염시키지않는다','문서/ID검증'),
('보존과복원','작업별diff와기존dirty가있음','변경범위와되돌리기절차를정리한다','자기변경만대상으로하며reset/clean/일괄restore가없다','diff/복원기록'),
('반영 경계','로컬결과를전달함','사용자에게완료와제한을보고한다','main/branch/tag push·운영DB·환경·배포는별도명시승인없이실행하지않는다','최종인계')])

# 독립 계획 검토에서 확인한 실제 연결 경계와 관찰 가능한 반례를 반영합니다.
tasks[3]['files'].append(expand('AP/enterprise-unit-of-work.ts'))
tasks[4]['files'].append(expand('HTTP/enterprise-composition.ts'))
tasks[4]['criteria'][0]=('HTTP 입력과 자료 모드','정상 demo/합성 customer 요청과 요청 mode-참조 mode 불일치·잘못된 query','새 GET을 호출한다','정상 두 모드는 각 scope에서 읽히고 불일치·잘못된 query만 계약대로 거부한다','실제 HTTP factory/합성 fixture')
tasks[4]['criteria'][2]=('client 취소와 Next 연결','조회 중 취소와 정상 소유 Next 경로','client를 취소하고 실제 Next GET도 호출한다','취소가 빈 목록으로 바뀌지 않고 실제 GET이 연결된 factory의 no-store 응답에 도달한다','client시험/실제 Next GET')
tasks[3]['red']+=' 미지원 format/version에서 의존 권리를 해석할 수 없으면 항목 이름·ID·개수를 반환하지 않는 전체 요청 실패를 확인합니다.'
tasks[3]['green']+=' ReadPorts.evaluations의 Pick에도 새 읽기 메서드를 연결합니다.'
tasks[4]['green']+=' enterprise-composition의 factory 연결과 실제 Next GET 도달을 확인합니다.'
tasks[6]['criteria'][2]=('현재와 과거 분리','고정 후 이름·후보·시작/준비 시각을 각각 변경하고 이전 요청은 지연됨','preview·확인 dialog·현재 명령과 과거 출력을 확인한다','세 변경 모두 preview/dialog를 무효화하고 현재 명령을 차단하며 늦은 응답이 복원하지 않는다. 과거 출력은 이전 평가임을 명시하고 자원 참조 불일치/미확인은 저장을 막는다','각 변경의 DOM/race/저장 반례')
for t in tasks:
    for item in t['files'] + t['tests']:
        if item['path'] == 'src/app/enterprise/server/server-command-recovery.tsx':
            item['path'] = 'src/presentation/enterprise/server-command-recovery.tsx'
    for item in t['files']:
        item['access']='read_only' if item['path'].startswith('src/domain/') or t['id']=='UXP-01' or item['path'].endswith('enterprise-test-storage-budget.mjs') or item['path'].endswith('11-known-limitations.md') else 'targeted_change'

# 설명의 압축 표기를 풀고 조건·행동을 분리합니다. 식별자와 파일 경로는 건드리지 않습니다.
spacing = {
'소스해시':'소스 해시','같은모집단':'같은 모집단','동일모집단':'동일 모집단','직접관측':'직접 관측','필수조건':'필수 조건','고정평가':'고정 평가','평가목록':'평가 목록','평가뒤':'평가 뒤','세형식':'세 형식','모든형식':'모든 형식','모든UI':'모든 UI','조직격리':'조직 격리','권리회수':'권리 회수','권한회수':'권한 회수','다른조직':'다른 조직','현재권리':'현재 권리','이전응답':'이전 응답','늦은응답':'늦은 응답','이름변경':'이름 변경','참조변경':'참조 변경','초안변경':'초안 변경','미저장초안':'미저장 초안','미저장변경':'미저장 변경','같은이름':'같은 이름','같은시각':'같은 시각','다른대안':'다른 대안','같은대안':'같은 대안','다른형식':'다른 형식','현재결과':'현재 결과','이전결과':'이전 결과','원래조건':'원래 조건','새조건':'새 조건','현재초안':'현재 초안','현재판단':'현재 판단','다음행동':'다음 행동','같은사실':'같은 사실','동일요청':'동일 요청','원래ID':'원래 ID','같은ID':'같은 ID','다른지문':'다른 지문','새키':'새 키','기존키':'기존 키','기존명령':'기존 명령','명령본문':'명령 본문','자동덮어쓰기':'자동 덮어쓰기','가상후보':'가상 후보','가상금액':'가상 금액','분모계산':'분모 계산','분모0':'분모 0','후보0건':'후보 0건','후보4개':'후보 4개','상태UI':'상태 UI','대표오류':'대표 오류','입력오류':'입력 오류','서버오류':'서버 오류','기술코드':'기술 코드','기술값':'기술 값','첫문장':'첫 문장','허용범위':'허용 범위','처리중':'처리 중','입력보존':'입력 보존','모든입력':'모든 입력','일반표현':'일반 표현','업무설정':'업무 설정','투명영역':'투명 영역','누름영역':'누름 영역','실제CSS':'실제 CSS','작은SVG':'작은 SVG','같은토큰':'같은 토큰','새패키지':'새 패키지','긴자료':'긴 자료','자료명셀':'자료명 셀','모바일줄바꿈':'모바일 줄바꿈','기본상태':'기본 상태','접근검사':'접근 검사','구형읽기':'구형 읽기','고정값':'고정 값','저장된값':'저장된 값','동작회귀':'동작 회귀','사용자부재':'사용자 부재','실제사용자':'실제 사용자','기존계획':'기존 계획','현재소스':'현재 소스','같은소스':'같은 소스','검증결과':'검증 결과','기존실패':'기존 실패','신규실패':'신규 실패','신규회귀':'신규 회귀','미완사유':'미완 사유','주증거누락':'주증거 누락','중복ID':'중복 ID','단위시험':'단위 시험','통합시험':'통합 시험','회귀시험':'회귀 시험','같은동결소스':'같은 동결 소스','브라우저확대':'브라우저 확대','별도상태':'별도 상태','공통토큰':'공통 토큰','공통API':'공통 API','고정자료':'고정 자료','자료범위':'자료 범위','실측제한':'실측 제한','설명없는':'설명 없는','선택가능':'선택 가능','전체원가':'전체 원가','비용범위':'비용 범위','부분원가':'부분 원가','권한목록':'권한 목록','불완전후보':'불완전 후보','추적원문':'추적 원문','요약근거':'요약 근거','화면상단':'화면 상단','서버판정':'서버 판정','상세원문':'상세 원문','자료조회':'자료 조회','원문대사':'원문 대사','부담을줄':'부담을 줄','경고발견':'경고 발견','새경고':'새 경고','상시안내':'상시 안내','공통설명':'공통 설명','전체정독':'전체 정독','페이지밖':'페이지 밖','코드시험':'코드 시험','시험결과':'시험 결과','작업별diff':'작업별 diff','자기변경':'자기 변경','원래설정':'원래 설정','새문서':'새 문서','변경파일':'변경 파일','검사명령':'검사 명령','추가저장':'추가 저장','최근값':'최근 값','의미없는':'의미 없는','불필요한모션':'불필요한 모션','원인있는':'원인 있는','예약축소':'예약 축소','상한확대':'상한 확대','전검사실패':'전검사 실패','전체게이트':'전체 게이트','성능반복':'성능 반복','전체수리':'전체 수리','명시승인':'명시 승인','반영검토':'반영 검토','단일점':'단일 점','여러대안':'여러 대안','원하는대안':'원하는 대안','정확한대안':'정확한 대안','반복행동':'반복 행동','모든기준':'모든 기준','관련기준':'관련 기준','문서상태':'문서 상태','초점복귀':'초점 복귀','초점복원':'초점 복원','새요청':'새 요청','외부요청':'외부 요청','금액재계산':'금액 재계산','포커스반응':'포커스 반응','세션소유권':'세션 소유권','정상종료':'정상 종료','설정복원':'설정 복원','실행불가':'실행 불가','전체PASS':'전체 PASS','부분PASS':'부분 PASS','실제exit':'실제 exit','실제명령':'실제 명령','대표화면':'대표 화면','상태화면':'상태 화면','의미보존':'의미 보존','값회귀':'값 회귀','빈값':'빈 값','조회중':'조회 중','버튼주변':'버튼 주변','서버미연결':'서버 미연결','클릭가능':'클릭 가능','기존표':'기존 표','형식별검사':'형식별 검사','해당대안':'해당 대안','전환날짜':'전환 날짜','전환시점':'전환 시점','입력부족':'입력 부족','화면이동':'화면 이동','목적지링크':'목적지 링크','미지원형식':'미지원 형식','형식해석':'형식 해석','범위재평가':'범위 재평가','필요한표':'필요한 표','원380개':'원래 380개','서비스기준':'서비스 기준','품질와':'품질과','2개후보':'2개 후보','새화면':'새 화면','전체결과':'전체 결과','가로넘침':'가로 넘침','데이터토글':'데이터 토글','추가답변':'추가 답변'}
def plain(s):
    for old,new in sorted(spacing.items(),key=lambda x:-len(x[0])):
        s=s.replace(old,new)
    s=re.sub(r'(\d+)(개|건|px|GiB|MiB)(?=[가-힣A-Z])',r'\1\2 ',s)
    return s
def polite(s):
    s=plain(s)
    for old,new in [('한다','합니다'),('된다','됩니다'),('없다','없습니다'),('있다','있습니다'),('이다','입니다'),('않는다','않습니다')]:
        if s.endswith(old):return s[:-len(old)]+new
    return s
for t in tasks:
    for key in ['title','goal','red','green','refactor']:
        t[key]=plain(t[key])
    t['criteria']=[(plain(a),plain(b),polite(c),polite(d),plain(e)) for a,b,c,d,e in t['criteria']]
assert len(tasks)==26
criteria=[]
for t in tasks:
    ids=[]
    for title,condition,action,expected,method in t.pop('criteria'):
        aid=f'UXA-{len(criteria)+1:03}'
        ids.append(aid)
        criteria.append({'id':aid,'taskId':t['id'],'issues':t['issues'],'title':title,'given':condition,'when':action,'then':expected,'verification':method,'status':'planned','evidence':[]})
    t['acceptanceIds']=ids
assert len(criteria)==78
copy_path=BASE/'copy-edited-prose.json'
copy_edit_applied=False
numeric_differences=[]
if copy_path.exists():
    edits=json.loads(copy_path.read_text(encoding='utf-8-sig'))
    assert set(edits['tasks'])=={t['id'] for t in tasks}, '문구 검토의 작업 ID가 다릅니다.'
    assert set(edits['criteria'])=={a['id'] for a in criteria}, '문구 검토의 수용 기준 ID가 다릅니다.'
    for t in tasks:
        values=edits['tasks'][t['id']]
        assert set(values)=={'title','goal','red','green','refactor'}
        assert all(isinstance(v,str) and v.strip() and '\ufffd' not in v for v in values.values()), '문구 검토의 작업 설명에 빈 값 또는 깨진 문자가 있습니다.'
        for field,value in values.items():
            if re.findall(r'\d+(?:\.\d+)?',value)!=re.findall(r'\d+(?:\.\d+)?',t[field]):
                numeric_differences.append(t['id']+':'+field)
        t.update(values)
    for a in criteria:
        values=edits['criteria'][a['id']]
        assert set(values)=={'title','given','when','then','verification'}
        assert all(isinstance(v,str) and v.strip() and '\ufffd' not in v for v in values.values()), '문구 검토의 수용 기준에 빈 값 또는 깨진 문자가 있습니다.'
        for field,value in values.items():
            if re.findall(r'\d+(?:\.\d+)?',value)!=re.findall(r'\d+(?:\.\d+)?',a[field]):
                numeric_differences.append(a['id']+':'+field)
        a.update(values)
    copy_edit_applied=True
meta={'date':'2026-10-13','status':'planning_complete_implementation_not_started','sourceRoot':str(REPO),'baselineHead':'ca176a641ec14bd0edee45ea78e32f881e7f7d38','includesExistingUncommittedChanges':True,'implementationAuthorized':False,'storageCapBytes':40*1024**3}
(BASE/'task-ledger.json').write_text(json.dumps({**meta,'tasks':tasks},ensure_ascii=False,indent=2),encoding='utf-8')
(BASE/'acceptance.json').write_text(json.dumps({**meta,'criteria':criteria},ensure_ascii=False,indent=2),encoding='utf-8')
with (BASE/'traceability.csv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f);w.writerow(['문제','작업','단계','수용기준','제목','검증방법','상태'])
    for a in criteria:
        t=tasks[int(a['taskId'].split('-')[1])-1]
        w.writerow([';'.join(a['issues']),t['id'],t['stage'],a['id'],a['title'],a['verification'],'planned'])

lines=['# 26개 구현 작업 카드','', '상태는 모두 planned입니다. 아래 RED/GREEN/REFACTOR는 후속 구현의 절차이며 이번에 시험을 실행했다는 뜻이 아닙니다. 문구·CSS만 바꾸는 작은 작업은 원값·의미·동작 회귀와 실제 렌더링을 확인하며 구현 문장을 그대로 복제하는 시험을 만들지 않습니다.','', '각 작업의 실행 증거는 승인된 공통 저장량 감시 범위 안에서 고유 run ID로 보존합니다. 주증거는 소스 해시·명령·exit·실제 결과·화면/요청 범위입니다. 미실행은 이유를 남기고 통과로 바꾸지 않습니다.','', '파일은 현재 존재 여부를 검증한 기존 파일과 NEW(신규 제안)로 구분합니다. 미래 파일명은 구현 시 해당 경계에서 확정하고 문서/원장을 함께 갱신합니다.','']
for t in tasks:
    lines += [f"## {t['id']} · {t['title']}",'',f"- [ ] 완료 · 단계 {t['stage']} · 규모 {t['size']} · 담당 {t['owner']} · 문제 {', '.join(t['issues'])}",f"- 선행: {', '.join(t['dependencies']) or '없음'}",'',f"**목적:** {t['goal']}",'','**소유·수정 경계**','']
    for x in t['files']:lines.append(f"- {'읽기·계약 확인만 · ' if x.get('access')=='read_only' else ''}{'NEW · ' if x['kind']=='proposed' else ''}`{x['path']}`")
    lines += ['',f"**RED:** {t['red']}",'',f"**GREEN:** {t['green']}",'',f"**REFACTOR:** {t['refactor']}",'','**시험·검토 위치**','']
    lines += [f"- {'NEW · ' if x['kind']=='proposed' else ''}`{x['path']}`" for x in t['tests']] or ['- 코드 시험 대신 문서·해시·실행 기록을 대사합니다.']
    lines += ['','| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |','| --- | --- | --- | --- |']
    for a in [a for a in criteria if a['taskId']==t['id']]:lines.append(f"| {a['id']} · {a['title']} | 조건: {a['given']}<br>행동: {a['when']} | {a['then']} | {a['verification']} |")
    lines += ['','**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.','', '**Notes & Learnings:** 구현 후 실제 발견·결정·잔여 제한을 기록합니다. 현재는 미착수입니다.','']
(BASE/'04-task-cards.md').write_text('\n'.join(lines),encoding='utf-8')

missing=[]; existing=set(); proposed=set()
for t in tasks:
    for x in t['files']+t['tests']:
        (proposed if x['kind']=='proposed' else existing).add(x['path'])
for p in sorted(existing):
    if not (REPO/p).is_file(): missing.append(p)
ids={t['id'] for t in tasks}
bad_deps=[(t['id'],d) for t in tasks for d in t['dependencies'] if d not in ids or int(d[4:])>=int(t['id'][4:])]
broken_links=[]
markdown_files=[REPO/'docs/plans/PLAN_uiux-diagnostic-improvements.md',*sorted(BASE.glob('*.md'))]
for doc in markdown_files:
    for target in re.findall(r'\]\(([^)]+)\)',doc.read_text(encoding='utf-8')):
        target=target.strip('<>').split('#')[0]
        if not target or target.startswith(('http:','https:','mailto:')):continue
        path=Path(target) if re.match(r'^[A-Z]:[/\\]',target) else (doc.parent/target).resolve()
        if not path.exists():broken_links.append({'document':doc.name,'link':target})
result={'date':'2026-10-13','type':'document_validation_only','tasks':len(tasks),'criteria':len(criteria),'allTaskStatesPlanned':all(t['status']=='planned' for t in tasks),'allCriterionStatesPlanned':all(a['status']=='planned' for a in criteria),'existingFileReferences':len(existing),'proposedFileReferences':len(proposed),'missingExistingFiles':missing,'invalidDependencies':bad_deps,'markdownFiles':len(markdown_files),'brokenDocumentLinks':broken_links,'independentKoreanCopyEditApplied':copy_edit_applied,'copyEditNumericDifferences':numeric_differences,'productTestsRun':False}
(BASE/'plan-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(result,ensure_ascii=False))
