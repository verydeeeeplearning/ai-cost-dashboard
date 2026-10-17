"""종료 판정을 보존하고 승인된 로컬 수리의 원문과 현재 원장을 준비합니다."""
from pathlib import Path
from datetime import datetime, timezone
import collections
import csv
import hashlib
import io
import json
import subprocess
import uuid

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[5]
BASE = ROOT / 'docs/plans/uiux-diagnostic-improvements'
sha = lambda data: hashlib.sha256(data).hexdigest()
owned = json.loads((OUT / 'owned-source-files.json').read_text(encoding='utf-8'))
sources = {name: sha((ROOT / name).read_bytes()) for name in owned}
assert len(sources) == 177
assert sources == json.loads((OUT / 'browser-verification-gaps-closure.json').read_text(encoding='utf-8'))['sourceHashes']
finalized_path = OUT / 'run-0193c769-7b16-4ef3-8909-bd7e345280df/finalize-current-stalled-design.log'
finalized = json.loads(finalized_path.read_text(encoding='utf-8'))
assert finalized['state'] == 'BLOCKED'
repair = json.loads((OUT / 'current-design-findings-and-repair.json').read_text(encoding='utf-8'))
decision = json.loads(repair['records'][-1]['stdout'])
assert decision['may_continue'] is False and decision['code'] == 'stalled'
server = json.loads((OUT / 'server-808c4f16-6fef-48ab-b72d-79ca1c2e3a6a/server-final.json').read_text(encoding='utf-8'))
assert server['verified'] and server['databaseCloseCount'] == 1
preservation = json.loads((OUT / 'run-808c4f16-6fef-48ab-b72d-79ca1c2e3a6a/preserved/preservation.json').read_text(encoding='utf-8'))
assert all(sha((ROOT / p['path']).read_bytes()) == p['beforeHash'] == p['restoredHash'] for p in preservation)

targets = [
    'src/presentation/enterprise/decision-portfolio-screen.tsx', 'test/e2e/uiux/names.spec.ts',
    'src/presentation/enterprise/portfolio-result-detail.tsx',
    'src/app/enterprise/server/server-investment-workflows-panel.tsx',
    'test/unit/presentation/enterprise/portfolio-result-detail.test.tsx',
]
assert all(p in owned for p in targets)
backup = OUT / ('p1-ordinary-repair-before-' + str(uuid.uuid4()))
backup.mkdir(exist_ok=False)
files = []
for i, relative in enumerate(targets):
    p = ROOT / relative
    saved = backup / f'{i:02d}.before'
    saved.write_bytes(p.read_bytes())
    assert sha(saved.read_bytes()) == sources[relative]
    files.append({'path': relative, 'beforeFile': saved.relative_to(ROOT).as_posix(), 'sha256': sources[relative]})

metadata = [BASE / 'acceptance.json', BASE / 'task-ledger.json', BASE / 'traceability.csv']
before = {p: p.read_bytes() for p in metadata}
for i, p in enumerate(metadata, start=len(targets)):
    (backup / f'{i:02d}.before').write_bytes(before[p])
a, t = [json.loads(before[p].decode('utf-8')) for p in metadata[:2]]
criterion = next(c for c in a['criteria'] if c['id'] == 'UXA-069')
assert criterion['status'] in ['planned', 'in_progress']
criterion['status'] = 'in_progress'
for evidence in [
    'critique-combined-current-fresh.md', 'critique-storage-current-fresh.json',
    'run-36a3fd4d-361e-4791-bb5a-acd732c7e9f6/craft-current-fresh.log',
    'current-design-findings-and-repair.json',
    'run-0193c769-7b16-4ef3-8909-bd7e345280df/finalize-current-stalled-design.log',
]:
    relative = (OUT / evidence).relative_to(ROOT).as_posix()
    if relative not in criterion.setdefault('evidence', []):
        criterion['evidence'].append(relative)
criterion['verificationNotes'] = criterion.get('verificationNotes', '') + ' 2026-10-14 새 독립A/B의26/40·P1두건으로 현재 디자인 기준은 FAIL입니다. 자동30캡처·5과업PASS와 합산하지 않습니다. 공식repair는 실제수리0회에서 검사이력0→0→2로stalled를 반환했고 해당run을BLOCKED로1회마감했습니다. 기록을고치지않고 승인된계획의별도로컬수리를준비합니다.'
task = next(x for x in t['tasks'] if x['id'] == criterion['taskId'])
assert task['status'] in ['planned', 'in_progress']
task['status'] = 'in_progress'
task['notes'] = task.get('notes', '') + ' 최신독립디자인26/40·P1두건으로UXA-069는in_progress입니다. 중단된DA실행과 별도로승인된로컬수리의RED/GREEN을준비하며전체인수는미완료입니다.'
assert a['wholeQualityPassed'] is False
for p, d in zip(metadata[:2], [a, t]):
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
rows = list(csv.reader(io.StringIO(before[metadata[2]].decode('utf-8-sig'))))
cid_col, state_col = rows[0].index('수용기준'), rows[0].index('상태')
for row in rows[1:]:
    if row[cid_col] == 'UXA-069':
        row[state_col] = 'in_progress'
buffer = io.StringIO(newline='')
csv.writer(buffer, lineterminator='\r\n').writerows(rows)
metadata[2].write_bytes(buffer.getvalue().encode('utf-8-sig'))
subprocess.run(['pnpm.cmd', 'exec', 'prettier', '--write', str(metadata[0]), str(metadata[1])], cwd=ROOT, check=True)
assert json.loads(metadata[0].read_text(encoding='utf-8')) == a
assert json.loads(metadata[1].read_text(encoding='utf-8')) == t
assert sum(c['status'] == 'verified_local' for c in a['criteria']) == 69
assert sum(x['status'] == 'verified_local' for x in t['tasks']) == 21

receipt = {
    'utc': datetime.now(timezone.utc).isoformat(), 'sourceCount': 177, 'sourceHashes': sources,
    'sourceUnchangedBeforeRepair': True, 'beforeFiles': files,
    'criterionCounts': dict(collections.Counter(c['status'] for c in a['criteria'])),
    'taskCounts': dict(collections.Counter(x['status'] for x in t['tasks'])),
    'closedControllerRun': '20261014-042701-f38b', 'closedControllerState': 'BLOCKED',
    'repairPermission': decision, 'controllerBudgetOrHistoryEdited': False,
    'normalOwnedServerCloseVerified': True, 'databaseCloseCount': 1,
    'configurationRestorationVerified': True, 'wholeQualityPassed': False,
    'implementationAccepted': False, 'newProductCodeApplied': False,
}
receipt_path = backup / 'receipt.json'
with receipt_path.open('x', encoding='utf-8') as f:
    json.dump(receipt, f, ensure_ascii=False, indent=2)
for i, p in enumerate([ROOT / 'HANDOFF.md', OUT / 'PROGRESS.md', OUT / 'FINAL-REPORT.md'], start=8):
    original = p.read_bytes()
    (backup / f'{i:02d}.before').write_bytes(original)
    text = original.decode('utf-8')
    link = receipt_path.relative_to(ROOT).as_posix() if p.name == 'HANDOFF.md' else receipt_path.relative_to(OUT).as_posix()
    paragraph = (
        '**2026-10-14 현재**: 새 독립A/B는26/40·P1두건이며 selector219줄의정적finding0으로 시각 문제를지우지않습니다. '
        'A는 실제CUA로8종화면과근거·초점을확인했고 B는 자신의native불가를기록한뒤 최신PNG6장으로확인했습니다. '
        '새자동검사의30캡처·5과업및기계게이트는PASS이나 review.craft는FAIL입니다. '
        '공식repair가 실제수리0회·검사이력0→0→2를stalled로판정하여20261014-042701-f38b는공식finalize로BLOCKED마감했습니다. '
        '종료된기록/예산/판정을수동으로고치지않습니다. 현재서버808c4f16/PID321312도정상종료·DBclose1·설정2원문복원을확인했습니다. '
        f'승인된계획의별도로컬수리를위한[파일5개원문과경계]({link})를보존했습니다. 아직시험/제품코드수리는적용하지않았습니다. '
        '모바일근거문단줄바꿈과 S상태/비용/승인설명 두표시파일을대상으로RED부터진행하며 새계산·숫자·권리·저장참조는바꾸지않습니다. '
        '현재수용69/78·작업21/26이며UXA-069는실제FAIL을연결한in_progress입니다. 전체coverageFAIL·원380개·platform·최종대사는남아전체품질false입니다. '
        '아래A/B·서버가실행중이라는문구는이전시점입니다.\n\n'
    )
    cut = text.index('\n') + 1
    p.write_bytes((text[:cut] + '\n' + paragraph + text[cut:]).encode('utf-8'))
assert {name: sha((ROOT / name).read_bytes()) for name in owned} == sources
print(json.dumps({'receipt': str(receipt_path), 'source177Unchanged': True, 'verifiedCriteria': 69,
                  'verifiedTasks': 21, 'controllerState': 'BLOCKED', 'wholeQualityPassed': False}))
