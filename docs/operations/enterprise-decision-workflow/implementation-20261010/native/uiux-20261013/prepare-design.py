"""Preserve the previous design contract and prepare the approved UIX refinement."""
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
PROJECT = ROOT / 'src/presentation/.design-autopilot/project'
assert (ROOT / 'package.json').is_file()

def write(name, value):
    path = PROJECT / name
    original = path.read_bytes()
    backup = HERE / (hashlib.sha256(original).hexdigest() + '.design-before')
    if not backup.exists():
        backup.write_bytes(original)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

brief = json.loads((PROJECT / 'brief.json').read_text(encoding='utf-8'))
brief['request'] = '승인된 UI/UX 진단 개선 계획 26개 작업·78개 기준을 구현하고 검증합니다.'
brief['product'] = 'ACP Token Supply Chain Optimizer'
brief['core_tasks'] = ['고정 평가를 안건·평가·대안 이름으로 선택합니다.', '모바일에서 S 화면 11개를 탐색하고 미저장 이동을 취소합니다.', '같은 서버 판정의 확인 범위·막는 조건·다음 행동을 읽습니다.', '실패 원인과 복구 행동을 확인하며 근거·접근성을 유지합니다.']
brief['facts'] = [{'fact': '26개 작업의 로컬 구현이 사용자 승인됐습니다. 실제 고객 연결·push·운영 변경은 보류합니다.', 'source': '활성 사용자 목표 및 AGENTS.md'}, {'fact': '검증 자료 보관 상한은 사용자 승인으로 48GiB이며 최소 여유 16GiB와 기존 자료 보존을 유지합니다.', 'source': 'storage-cap-48gib-approval.json'}]
brief['assumptions'] = [{'assumption': '승인된 ACP 색·타이포·구조를 계승합니다.', 'why': '기존 진단 기반 개선이며 신규 브랜드 선택이 아닙니다.'}]
brief['existing_assets']['notes'] = 'DA 코드 지문은 src/presentation에 한정됩니다. app·application·infrastructure의 변경은 별도 소스 해시와 회귀 증거로 검증합니다.'
write('brief.json', brief)
spec = {'schema_version': '0.3', 'journeys': [{'name': '투자 후보 연결', 'steps': ['안건 선택', '고정 평가 선택', '포함된 대안 선택', '후보 설정', '기존 API 저장']}, {'name': '화면 탐색', 'steps': ['화면 이동 펼치기', '목적지 링크 선택', '미저장 변경 시 명시적으로 결정']}], 'screens': [{'id': 'S', 'purpose': '기존 서버 11개 업무 화면의 이름 기반 입력과 탐색', 'states': ['loading', 'empty', 'error', 'forbidden', 'stale', 'ready', 'saving'], 'mobile_rule': '접힌 native 메뉴와 실제 링크, 취소 가능한 미저장 이동'}, {'id': 'D02', 'purpose': '서버 projection의 판단 범위·차단 조건·근거 표시', 'states': ['pending_validation', 'excluded', 'eligible', 'previous_result', 'empty'], 'mobile_rule': '요약 먼저, 표 영역만 스크롤'}, {'id': 'D03/D04/X01/PUBLIC', 'purpose': '고정 이름·자료 범위·다음 행동·접근성 유지', 'states': ['loading', 'empty', 'error', 'ready'], 'mobile_rule': '긴 이름과 수치를 읽을 수 있도록 줄바꿈'}], 'copy': {'speech_level': '합니다체', 'source': 'docs/plans/uiux-diagnostic-improvements/02-screen-and-interaction-spec.md'}, 'data': {'fixtures': '격리 합성 DB와 기존 공개 고정 자료', 'extreme_cases': ['긴 이름', '모든 상태 미확인', '0', '음수', '동일 좌표', '권리 회수', '동률 시간 cursor', '이전 응답 도착']}, 'mocked': ['실제 고객 연동 보류, synthetic 고객 모드 fixture는 고객 검증 완료가 아닙니다.']}
write('ux-spec.json', spec)
origin = 'http://localhost:3201'
screen = origin + '/enterprise/synthetic-server/screens/'
home = origin + '/enterprise/00000000-0000-4000-8000-000000000201/decision-home?dataMode=demo'
plan = {'entry': screen + 'portfolio', 'pages': [screen + x for x in ('overview', 'contracts', 'reviews')] + [home, origin + '/enterprise/demo/analysis?tab=models'], 'viewports': [320, 390, 768, 1440, 1920], 'scenarios': [{'name': 'S-menu-current-and-destination', 'steps': [{'expect_text': '투자 조합'}, {'click': 'summary:has-text("화면 이동")'}, {'click': 'a[aria-current="page"]:has-text("투자 조합")'}, {'expect_text': '투자 조합'}]}, {'name': 'S-menu-contract-navigation', 'steps': [{'click': 'summary:has-text("화면 이동")'}, {'click': 'a:has-text("계약 조건")'}, {'expect_text': '계약 조건'}]}, {'name': 'S-portfolio-name-selection-entry', 'steps': [{'expect_text': '안건 선택'}, {'expect_text': '고정 평가 선택'}]}, {'name': 'modern-case-judgment', 'start': home, 'steps': [{'click': 'a:has-text("실시간 고객 지원 안건 열기")'}, {'expect_text': '현재 확인된 범위'}, {'expect_text': '판단을 막는 조건'}, {'expect_text': '다음 확인'}]}, {'name': 'public-analysis-retained', 'start': origin + '/enterprise/demo/analysis?tab=models', 'steps': [{'expect_text': '분석 센터'}, {'expect_text': '모델 성능 비교'}, {'click': 'a:has-text("GPU 추론")'}, {'expect_text': '하드웨어 비교'}]}], 'coverage_note': '이는 DA 기계 검사용 사전 고정 범위입니다. J01~J10, 권리·cursor·초안·모든 크기/테마·200%·키보드·터치의 전체 수용은 계획의 별도 검증으로 수행합니다. 동적 ID는 실제 D01 링크로 진입합니다.'}
write('acceptance.json', plan)
(HERE / 'design-plan-prepared.json').write_text(json.dumps({'source': str(PROJECT), 'acceptanceHash': hashlib.sha256((PROJECT / 'acceptance.json').read_bytes()).hexdigest(), 'implementationNotYetVerified': True}, indent=2), encoding='utf-8')
print('Prepared preserved UIX design contract')
