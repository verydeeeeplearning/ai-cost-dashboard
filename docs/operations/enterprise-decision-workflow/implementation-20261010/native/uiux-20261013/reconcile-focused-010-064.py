"""종료된 직접 회귀와 독립 의미 검토로 두 기준만 다시 대사합니다."""
from pathlib import Path
from datetime import datetime, timezone
import collections
import copy
import csv
import hashlib
import io
import json
import re
import subprocess
import uuid

ROOT = Path(__file__).resolve().parents[6]
OUT = Path(__file__).resolve().parent
BASE = ROOT / 'docs/plans/uiux-diagnostic-improvements'
FOLLOWUP = OUT / 'acceptance-semantic-followup-010-064.md'
PROOF = OUT / 'verification-gaps-21-green-proof.json'
EXPECTED_REVIEW = '030590a54825d2629ca73490b9b434457a7580b75d6d5d27df822b8b2d4c51f3'
sha = lambda data: hashlib.sha256(data).hexdigest()
assert sha(FOLLOWUP.read_bytes()) == EXPECTED_REVIEW
proof = json.loads(PROOF.read_text(encoding='utf-8'))
result = json.loads((ROOT / proof['focusedTests']['result']).read_text(encoding='utf-8'))
assert result['exitCode'] == 0 and result['guardStopped'] is False
assert proof['focusedTests']['passed'] == 21 and proof['focusedTests']['failed'] == 0
names = json.loads((OUT / 'owned-source-files.json').read_text(encoding='utf-8'))
current_sources = {name: sha((ROOT / name).read_bytes()) for name in names}
assert len(current_sources) == 177 and current_sources == proof['sourceHashes']

paths = [BASE / name for name in ['acceptance.json', 'task-ledger.json', 'traceability.csv', '04-task-cards.md']]
before = {path: path.read_bytes() for path in paths}
a = json.loads(before[paths[0]].decode('utf-8'))
t = json.loads(before[paths[1]].decode('utf-8'))
original_a, original_t = copy.deepcopy(a), copy.deepcopy(t)
assert len(a['criteria']) == 78 and len({c['id'] for c in a['criteria']}) == 78
assert len(t['tasks']) == 26 and len({c['id'] for c in t['tasks']}) == 26
assert sum(c['status'] == 'verified_local' for c in a['criteria']) == 60
assert sum(c['status'] == 'verified_local' for c in t['tasks']) == 14
selected = {'UXA-010', 'UXA-064'}
task_ids = {'UXP-04', 'UXP-22'}
utc = datetime.now(timezone.utc).isoformat()
review_rel = FOLLOWUP.relative_to(ROOT).as_posix()
proof_rel = PROOF.relative_to(ROOT).as_posix()
notes = {
    'UXA-010': '혼합25행·동률23행·세 형식이 같은 실제 SQL에 있으며, 별도 SQL 순서와 HTTP20/5·25개 고유 ID·마지막 cursor null·원문 지문·현재 권리·무쓰기를 확인했습니다. 기존 Next J02는 단일 legacy 범위의 별도 근거입니다.',
    'UXA-064': 'workflow의 실제 HTTP/SQL 저장·preview·freeze·동일키·원문 변조 거부·현재 권리 회수·v1 읽기5개 완료 로그를 추가했습니다. 기존 형식별 회귀 및 legacy+supply-chain 브라우저 근거와 연결하며 세 형식을 한 브라우저 조합으로 저장했다고 확대하지 않습니다.',
}
for c in a['criteria']:
    if c['id'] in selected:
        assert c['status'] == 'in_progress'
        c['status'] = 'verified_local'
        for evidence in [proof_rel, review_rel, proof['focusedTests']['result'], proof['focusedTests']['log']]:
            if evidence not in c['evidence']:
                c['evidence'].append(evidence)
        c['verificationNotes'] += ' 이전 설명은 당시 근거입니다. 2026-10-14 후속 확인: ' + notes[c['id']]
        c.setdefault('verificationReassessments', []).append({
            'utc': utc, 'previousStatus': 'in_progress', 'currentStatus': 'verified_local',
            'review': review_rel, 'reviewSha256': EXPECTED_REVIEW,
            'classification': 'sufficient', 'reason': notes[c['id']],
            'historicalEvidencePreserved': True, 'wholeQualityPassed': False,
        })
for task in t['tasks']:
    if task['id'] in task_ids:
        assert task['status'] == 'in_progress'
        assert all(next(c for c in a['criteria'] if c['id'] == cid)['status'] == 'verified_local' for cid in task['acceptanceIds'])
        task['status'] = 'verified_local'
        for evidence in [proof_rel, review_rel]:
            if evidence not in task['evidence']:
                task['evidence'].append(evidence)
        task['notes'] += ' 앞의 검증 공백은 이전 감사 시점의 기록입니다. 2026-10-14 종료된21개 회귀와 독립 후속 의미 검토로 해당 공백을 보완했습니다. 전체 품질은 별도 FAIL 기록을 유지합니다.'
assert a['wholeQualityPassed'] is False
for old, new in zip(original_a['criteria'], a['criteria']):
    if old['id'] not in selected:
        assert old == new
    for key in ['id', 'taskId', 'issues', 'title', 'given', 'when', 'then', 'verification']:
        assert old[key] == new[key]
for old, new in zip(original_t['tasks'], t['tasks']):
    if old['id'] not in task_ids:
        assert old == new
    for key in old:
        if key not in ['status', 'evidence', 'notes']:
            assert old[key] == new[key]

rows = list(csv.reader(io.StringIO(before[paths[2]].decode('utf-8-sig'))))
original_rows = copy.deepcopy(rows)
cid_col, state_col = rows[0].index('수용기준'), rows[0].index('상태')
assert len(rows) == 79
for row in rows[1:]:
    if row[cid_col] in selected:
        assert row[state_col] == 'in_progress'
        row[state_col] = 'verified_local'
for old, new in zip(original_rows, rows):
    assert all(x == y for i, (x, y) in enumerate(zip(old, new)) if i != state_col)
    if old[cid_col] not in selected:
        assert old == new
csv_text = io.StringIO(newline='')
csv.writer(csv_text, lineterminator='\r\n').writerows(rows)
cards = before[paths[3]].decode('utf-8')
for tid in sorted(task_ids):
    pattern = r'(?ms)^## ' + tid + r' · .*?(?=^## UXP-|\Z)'
    match = re.search(pattern, cards)
    assert match and match.group().count('- [ ] 로컬 수용 확인') == 1
    section = match.group().replace('- [ ] 로컬 수용 확인', '- [x] 로컬 수용 확인', 1)
    section += '**2026-10-14 후속 확인:** 실제 회귀21개와 [독립 의미 대사](../../operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/acceptance-semantic-followup-010-064.md)로 직접 근거 공백을 보완했습니다. 원 조건과 이전 감사 기록을 보존하며 전체 품질은 완료하지 않았습니다.\r\r\n\r\r\n'
    cards = cards[:match.start()] + section + cards[match.end():]

backup = OUT / ('focused-reconciliation-' + str(uuid.uuid4()))
backup.mkdir(exist_ok=False)
records = []
for i, path in enumerate(paths):
    original = backup / f'{i:02d}.before'
    original.write_bytes(before[path])
    assert sha(original.read_bytes()) == sha(before[path])
    records.append({'path': path.relative_to(ROOT).as_posix(), 'beforeFile': original.relative_to(ROOT).as_posix(), 'beforeSha256': sha(before[path])})
new_bytes = [
    (json.dumps(a, ensure_ascii=False, indent=2) + '\n').encode('utf-8'),
    (json.dumps(t, ensure_ascii=False, indent=2) + '\n').encode('utf-8'),
    csv_text.getvalue().encode('utf-8-sig'), cards.encode('utf-8'),
]
for path, content in zip(paths, new_bytes):
    assert path.read_bytes() == before[path]
    temporary = path.with_name(path.name + '.focused-' + backup.name)
    temporary.write_bytes(content)
    temporary.replace(path)
subprocess.run(['pnpm.cmd', 'exec', 'prettier', '--write', str(paths[0]), str(paths[1])], cwd=ROOT, check=True)
assert json.loads(paths[0].read_text(encoding='utf-8')) == a
assert json.loads(paths[1].read_text(encoding='utf-8')) == t
assert {name: sha((ROOT / name).read_bytes()) for name in names} == current_sources
for record, path in zip(records, paths):
    record['afterSha256'] = sha(path.read_bytes())
receipt = {
    'utc': utc, 'criteriaPromoted': sorted(selected), 'tasksPromoted': sorted(task_ids),
    'criterionCounts': dict(collections.Counter(c['status'] for c in a['criteria'])),
    'taskCounts': dict(collections.Counter(c['status'] for c in t['tasks'])),
    'originalConditionsAndMappingUnchanged': True, 'otherCriteriaAndTasksUnchanged': True,
    'historicalEvidencePreserved': True, 'files': records,
    'independentReview': review_rel, 'independentReviewSha256': EXPECTED_REVIEW,
    'focusedProof': proof_rel, 'sourceCount': 177, 'sourceUnchanged': True,
    'wholeQualityPassed': False, 'implementationAccepted': False,
}
assert receipt['criterionCounts']['verified_local'] == 62
assert receipt['taskCounts']['verified_local'] == 16
with (backup / 'receipt.json').open('x', encoding='utf-8') as f:
    json.dump(receipt, f, ensure_ascii=False, indent=2)
print(json.dumps({'receipt': str(backup / 'receipt.json'), 'criterionCounts': receipt['criterionCounts'], 'taskCounts': receipt['taskCounts'], 'wholeQualityPassed': False}, ensure_ascii=False))
