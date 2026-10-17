"""Link actual execution results without treating prepared code as verified acceptance."""
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
BASE = ROOT / 'docs/plans/uiux-diagnostic-improvements'
prefix = HERE.relative_to(ROOT).as_posix()
records = []
for path in sorted(HERE.glob('run-*/*-result.json')):
    result = json.loads(path.read_text(encoding='utf-8'))
    log = path.with_name(path.name.removesuffix('-result.json') + '.log')
    text = log.read_text(encoding='utf-8', errors='replace') if log.exists() else ''
    records.append({'result': path.relative_to(ROOT).as_posix(), 'log': log.relative_to(ROOT).as_posix(), 'execution': result, 'testSummary': re.findall(r'^\s*(?:Test Files|Tests|Duration)\s+.+$', text, re.M)})
(HERE / 'verification-index.json').write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding='utf-8')

path = BASE / 'task-ledger.json'
ledger = json.loads(path.read_text(encoding='utf-8'))
notes = {
  1: '390개 원문·333개 진단 소스·기존 dirty와 품질 상태를 보존했습니다.',
  2: '48GiB 전검사와 UI 구현 전 DA 계획 고정을 마쳤습니다. 새 단일 Next fixture의 실행·종료 검증은 남았습니다.',
  3: '읽기 전용 DTO·cursor·세 평가 형식의 이름과 권리 계약을 구현했습니다. API 묶음 45시험 통과 증거가 있습니다.',
  4: 'SQL 동률 25행·20/5 페이지·마이크로초 경계·문맥 불일치를 검증했습니다. 브라우저 페이지 검증은 남았습니다.',
  5: '실제 SQL/HTTP의 세 형식·customer 합성 모드·두 snapshot 권리·GET 무쓰기를 확인했습니다. 전체 품질 게이트는 남았습니다.',
  6: '요청 세대·scope·늦은 응답과 이름 선택을 구현했습니다. React 상태 규칙의 lint 보완과 후속 회귀를 진행합니다.',
  7: '빈 후보와 이름 선택·기존 payload 변환을 연결했습니다. 품질 제약의 후보 참조 차단을 보완 중이며 J01 저장 여정은 남았습니다.',
  8: 'X01/S의 고정 이름 투영 10개 SQL/HTTP 회귀가 통과했습니다. 목록 밖 선택·비교의 원문과 지문을 유지했습니다.',
  9: '현재 화면·3개 그룹·11개 링크와 native 메뉴를 구현했습니다. 실제 모바일·키보드 검증은 남았습니다.',
  10: '새 메뉴의 dirty 취소·명시 이동·Escape·초점 회귀 4개를 확인했습니다. 실제 입력 화면과의 브라우저 통합은 남았습니다.',
  11: 'D03/D04의 공동 충족·분모 설명을 보완했습니다. 원값 회귀와 독립 문구 검토를 이어갑니다.',
  12: '고정 지문·형식·원문을 상세에 보존했습니다. 실제 상세 접근과 인쇄 검증은 남았습니다.',
  13: '동일 projection의 판정과 신호를 분류하는 요약을 구현하고 단위 반례를 확인했습니다.',
  14: 'D02의 판단 요약을 표 앞에 연결했습니다. 화면 회귀 11개가 통과했고 실제 Next 확인은 남았습니다.',
  15: '자료 범위와 고정/선택/승인 경계를 유지해 안내를 정리했습니다. 독립 읽기·의미 보존 검토는 남았습니다.',
  16: 'visible reason과 날짜 사유를 구현했습니다. 공통 변경에 영향을 받는 추가 caller의 실제 원인을 분류하고 있습니다.',
  17: '업무 오류와 기술 상세를 분리했습니다. 21개 관련 회귀가 통과했고 오류 인자 전달의 후속 회귀가 남았습니다.',
  18: '이전 결과·권리 회수·응답 유실·후보 상태의 회귀를 확장 중입니다. 모든 상태의 통합 완료는 아닙니다.',
  19: '기존 정확한 표 선택을 유지하고 버튼 크기와 안내를 보완했습니다. 점 겹침·터치 실측은 남았습니다.',
  20: '긴 고정 이름을 접힌 선택기 밖에서도 읽도록 보완했습니다. 극단 자료의 실제 렌더링은 남았습니다.',
  21: '움직임 감소 설정에서 버튼 active transform을 제거했습니다. 실제 computed style·초점 검증은 남았습니다.',
}
for task in ledger['tasks']:
    number = int(task['id'][4:])
    if number in notes:
        if number != 1:
            task['status'] = 'in_progress' if number in (2, 6, 7, 16, 17, 18) else 'implemented_local'
        task['notes'] = notes[number]
        task['evidence'] = list(dict.fromkeys(task['evidence'] + [prefix + '/verification-index.json']))
path.write_text(json.dumps(ledger, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
cards = BASE / '04-task-cards.md'
text = cards.read_text(encoding='utf-8')
text = text.replace('상태는 모두 planned입니다.', '구현을 재개했습니다. 현재 작업별 상태와 실제 증거는 task-ledger.json을 따릅니다.', 1)
parts = re.split(r'(?=^## UXP-)', text, flags=re.M)
for i, part in enumerate(parts):
    match = re.match(r'## UXP-(\d+)', part)
    if match and int(match[1]) in notes:
        parts[i] = re.sub(r'\*\*Notes & Learnings:\*\*[^\n]*', '**Notes & Learnings:** ' + notes[int(match[1])], part)
cards.write_text(''.join(parts), encoding='utf-8')
print(json.dumps({'executions': len(records), 'state': 'in_progress', 'acceptanceNotAutomaticallyCompleted': True}))
