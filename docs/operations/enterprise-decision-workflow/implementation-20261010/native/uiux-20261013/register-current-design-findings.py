"""신선한 critique의 실제 문제를 공식 제어기에 순서대로 기록합니다."""
from pathlib import Path
import hashlib
import json
import subprocess

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[5]
PREFIX = [
    'python', '-B', 'C:/Users/aquap/.codex/plugins/cache/design-autopilot-local/design-autopilot/0.3.1/runtime/da.py',
    '--project', str(ROOT / 'src/presentation'), '--run', '20261014-042701-f38b', '--json',
]
issues = [
    ('major', 'X01', '390px 근거 drawer의 내부 폭이374px보다 큰626px이고 열림 scrollLeft252로 제목·지문 앞부분이 잘립니다.',
     '모바일에서 고정 원천과 제약의 제목·지문을 처음부터 읽기 어렵습니다.',
     'impeccable adapt: X01 원문 문단에 기존 줄바꿈 방식을 적용하고 내부 폭·전체 원문·초점을 확인합니다.'),
    ('major', 'S 투자 조합', '상태·비용·승인 설명의 일반 본문에 unknown·COST_SCOPE_UNCONFIRMED·feasible/full_tca/head 원문 코드가 남습니다.',
     '미확인과 조건 충족·비용 범위·승인 참조를 업무 의미로 구분하기 어렵습니다.',
     'impeccable clarify: 원뜻과 숫자를 유지한 한국어 설명을 표시하고 같은 원문은 기본으로 접힌 근거에 보존합니다.'),
    ('minor', '현대 D01', '대안 구성·상세 근거의 내부 이동 링크 대상 ID가 현재 D01 본문에 없습니다.',
     '링크를 눌러도 기대한 본문 위치로 이동하지 않습니다.',
     'impeccable clarify: 현재 화면에서 유효한 내부 이동과 별도 업무 경로를 대사합니다.'),
    ('minor', 'S 투자 조합', '390px S의 긴 편집·승인 양식 뒤에 고정 판정과 다음 행동이 배치됩니다.',
     '현재 판단을 읽기 위해 긴 입력 구간을 지나야 합니다.',
     'impeccable layout: 승인된 범위에서 판단과 다음 행동의 순서를 검토하고 변경 범위를 별도로 기록합니다.'),
]
records = []
for severity, screen, claim, impact, fix in issues:
    args = ['finding', 'add', '--scope', 'main', '--dimension', 'craft', '--severity', severity,
            '--screen', screen, '--claim', claim, '--impact', impact, '--fix', fix, '--evidence', 'ev-0101']
    result = subprocess.run(PREFIX + args, cwd=ROOT, capture_output=True, text=True, encoding='utf-8')
    records.append({'args': args, 'exitCode': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr})
    if result.returncode:
        break
if all(r['exitCode'] == 0 for r in records) and len(records) == 4:
    result = subprocess.run(PREFIX + ['repair'], cwd=ROOT, capture_output=True, text=True, encoding='utf-8')
    records.append({'args': ['repair'], 'exitCode': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr})
target = OUT / 'current-design-findings-and-repair.json'
with target.open('x', encoding='utf-8') as f:
    json.dump({'critiqueEvidenceId': 'ev-0101', 'score': 26, 'maxScore': 40, 'p1Count': 2,
               'records': records, 'productEdited': False, 'wholeQualityPassed': False,
               'implementationAccepted': False}, f, ensure_ascii=False, indent=2)
print(json.dumps({'record': str(target), 'commands': [r['exitCode'] for r in records]}))
raise SystemExit(next((r['exitCode'] for r in records if r['exitCode']), 0))
