"""원 작업 카드의 조건은 유지하고 확인한 상태·교훈만 갱신합니다."""
from pathlib import Path
import hashlib
import json
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
PLAN = ROOT / 'docs/plans/uiux-diagnostic-improvements'
path = PLAN / '04-task-cards.md'
before = path.read_bytes()
backup = HERE / (hashlib.sha256(before).hexdigest() + '.task-cards-before')
if not backup.exists():
    backup.write_bytes(before)
tasks = json.loads((PLAN / 'task-ledger.json').read_text(encoding='utf-8'))['tasks']
notes = {
1: '원문 390개의 보존본 해시가 모두 일치합니다. 기존 dirty·333개 진단 소스·336/41/3 품질 기록과 이번 결과를 구분합니다.',
2: '48GiB 전검사와 구현 전 검사 계획 고정을 확인했습니다. 마지막 소유 서버는 DB close 1회와 설정 원문 복원을 확인했고, 이전 OOM의 정상 종료 미수신은 보존합니다.',
3: '읽기 전용 DTO·cursor·세 평가 형식의 고정 이름·권리 계약을 구현했습니다. API·SQL·client 묶음 45시험의 근거를 연결했습니다.',
4: 'SQL 동률 25행·20/5 페이지·마이크로초 경계·문맥 불일치와 브라우저 목록을 확인했습니다. 첫 페이지를 전체 목록으로 취급하지 않습니다.',
5: '실제 SQL/HTTP의 세 형식·customer 합성 모드·두 snapshot 권리·GET 무쓰기를 확인했습니다. 실제 고객 연결 완료는 아닙니다.',
6: '요청 세대·scope·늦은 응답·403 가림을 검증했습니다. 검토에서 찾은 조회 실패와 오래된 응답의 복구 경계를 추가로 수리했습니다.',
7: '빈 후보에서 이름 선택·기존 payload 변환·저장·고정까지 실제 Next 여정을 확인했습니다. 후보 참조를 바꾸면 이전 자원 연결을 명시적으로 해제해야 합니다.',
8: '고정 이름 투영과 X01 실제 표시를 연결했습니다. 저장 목록 밖 선택·비교에서도 원문·지문을 유지하며 긴 이름을 구분합니다.',
9: '3개 그룹·11개 목적지·현재 위치·키보드·모바일 이동을 확인했습니다. 공통 바로가기의 실제 겹침 RED 뒤 위치를 수정하고 Main 영향도 확인했습니다.',
10: '실제 입력 화면에서 메뉴 취소 뒤 URL·이름·후보 포함·참조·규모·초점을 보존했습니다. 새 메뉴 밖 전역 이동 보호로 확대하지 않습니다.',
11: 'D03/D04의 공동 충족·분모와 S 내부 상태 설명을 정리했습니다. 가정 계약·미확인을 체결·0으로 바꾸지 않고 원 enum을 상세에 보존합니다.',
12: '고정 지문·형식·원값을 유지한 상세의 Enter/Escape·초점 복귀와 인쇄 범위를 확인했습니다. 기술 원문이 모두 사라졌다고 표현하지 않습니다.',
13: '같은 projection의 판단·신호를 분류합니다. 새 원가·순위·추천을 계산하지 않으며 단위 반례와 화면 회귀로 확인했습니다.',
14: '판단 요약을 표 앞에 연결하고 기존 근거·다음 행동으로 이동합니다. 실제 Next 핵심 과업의 4단계가 통과했습니다.',
15: '고정·선택·승인과 자료 범위의 경계를 유지했습니다. 독립 읽기 검토의 28/40과 모바일 안내 길이 등 잔여 P2를 함께 기록합니다.',
16: '실제 caller의 원인별 visible reason과 날짜 설명을 대사했습니다. 160 caller·40파일 및 투자 3사유의 확인 범위를 보존하며 모든 조합을 시험했다고 주장하지 않습니다.',
17: '업무 오류와 기술 상세를 분리하고 기존 코드·발생 문맥을 유지했습니다. 상태별 실제 복구 행동은 UXP-18 증거와 연결합니다.',
18: '응답 유실·422·409·403, 저장 성공 뒤 GET 실패와 비교 GET 실패를 구분했습니다. 실제 중복 없음과 현재 시각 합성 조합의 복구 4PASS를 확인했습니다.',
19: '동일·근접 점은 정확한 표 선택으로 접근합니다. 320/390px 터치 대체·Enter/Space·Escape·초점 복귀와 같은 manifest/hash를 확인했습니다.',
20: 'S/X01 긴 이름 4시험과 그래프 극단 자료, 큰 소수·음수·0·미확인·통화·실제 200%를 확인했습니다. 반응형 카드가 맞는 폭에 불필요한 스크롤을 강제하지 않습니다.',
21: 'reduced-motion에서 active transform=none·transition=0을 실측했습니다. 두 테마·실제 200%의 초점과 공통 셸을 확인했고 모션 패키지는 추가하지 않았습니다.',
22: '읽기 권한·형식·원문·지문·저장 명령의 집중 회귀와 독립 코드 APPROVE·구조 CLEAR를 연결했습니다. 전체 품질 결과는 별도 원장을 따릅니다.',
23: '실제 Next 기능·복구·5폭×2테마 30행·Chrome 200%·극단 자료를 확인했습니다. axe 자동 판정 불가 3규칙과 OOM/수동 중지 기록을 보존합니다.',
24: '독립 A/B는 28/40, P0/P1 미해결 0건입니다. 실제 사용자 관찰 0명이며 DA는 마지막 craft 수록 오류가 있는 DELIVERED_WITH_LIMITATIONS입니다. 최신 별도 확인을 최종 게이트 성공으로 바꾸지 않습니다.',
25: '11개 공통 명령의 실제 결과와 미실행 사유는 quality-matrix.json을 기준으로 갱신합니다. 이전 전체 실패와 UI의 국소 통과는 구분합니다.',
26: '원장·추적표·최종 보고서·인수인계에서 수용 증거와 잔여 제한을 연결합니다. 실제 고객·push·운영 반영과 관련 없는 성능/RAG 중단은 유지합니다.',
}
text = before.decode('utf-8')
for task in tasks:
    number = int(task['id'].split('-')[1])
    pattern = rf'(## {task["id"]} .*?)(?=\n## UXP-|\Z)'
    match = re.search(pattern, text, re.S)
    assert match, task['id']
    block = match.group(1)
    checked = 'x' if task['status'] == 'verified_local' else ' '
    block = re.sub(r'- \[[ x]\] 완료 ·', f'- [{checked}] 로컬 수용 확인 ·', block, count=1)
    block = re.sub(r'- \[[ x]\] 로컬 수용 확인 ·', f'- [{checked}] 로컬 수용 확인 ·', block, count=1)
    block = re.sub(r'\*\*Notes & Learnings:\*\*[^\n]*', '**Notes & Learnings:** ' + notes[number], block, count=1)
    text = text[:match.start()] + block + text[match.end():]
path.write_text(text, encoding='utf-8')
print(json.dumps({'taskCards':len(tasks),'checkedLocal':sum(t['status']=='verified_local' for t in tasks),'conditionsChanged':False}))
