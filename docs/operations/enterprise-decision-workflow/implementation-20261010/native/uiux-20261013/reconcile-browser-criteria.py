"""원 조건과 실제 브라우저 근거를 대사한 일곱 기준만 갱신합니다."""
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
sha = lambda data: hashlib.sha256(data).hexdigest()
review = OUT / 'acceptance-semantic-followup-browser-20261014.md'
assert sha(review.read_bytes()) == 'b20bc8cbf258fe4e38abb9fe4467e433040dc488e49892b63a008495a8819821'
proof_path = OUT / 'browser-verification-gaps-closure.json'
proof = json.loads(proof_path.read_text(encoding='utf-8'))
assert proof['runs'][0]['exitCode'] == 1 and proof['runs'][1]['exitCode'] == 0
assert proof['initialFailurePreserved'] and proof['configuredTestsWithCompletedPass'] == 25
assert proof['wholeQualityPassed'] is False
owned = json.loads((OUT / 'owned-source-files.json').read_text(encoding='utf-8'))
sources = {p: sha((ROOT / p).read_bytes()) for p in owned}
assert len(sources) == 177 and sources == proof['sourceHashes']
paths = [BASE / name for name in ['acceptance.json', 'task-ledger.json', 'traceability.csv', '04-task-cards.md']]
before = {p: p.read_bytes() for p in paths}
a, t = [json.loads(before[p].decode('utf-8')) for p in paths[:2]]
original_a, original_t = copy.deepcopy(a), copy.deepcopy(t)
assert len(a['criteria']) == 78 and len(t['tasks']) == 26
assert sum(c['status'] == 'verified_local' for c in a['criteria']) == 62
assert sum(c['status'] == 'verified_local' for c in t['tasks']) == 16
notes = {
    'UXA-019': 'J01에서 네 후보의 caseRevisionId/evaluationRunId/alternativeRevisionId/fingerprint를 실제 저장·재조회와 대사했고 preview·freeze·선택 사건 불변을 확인했습니다.',
    'UXA-035': '서로 다른 실제 고정 개정·이름·지문의 선택/비교를 각각 조회하여 자기 이름·기간·통화·참조와 반대 대상의 부재를 확인했습니다. 표시 stress와 구분합니다.',
    'UXA-041': '같은 실제 서버 projection의 서로 다른 두 대안을 각각 정확한 이름으로 열고 개별 조건·근거와 같은 projectionHash 및 읽기 무쓰기를 확인했습니다.',
    'UXA-048': '실제 비활성 사유를 키보드 이동과390px touch 에뮬레이션에서 확인했습니다. aria-describedby·사유 bounding box·쓰기0·witness 불변이며 실제 인간/물리 기기 시험은 아닙니다.',
    'UXA-063': 'Main 포함 공통4경로×두 테마×세 폭24행에서 테마 전환·초점·누른 상태·reduce transform·넘침을 확인했습니다. 전체 모션 또는 접근성 인증으로 확대하지 않습니다.',
    'UXA-067': '현재 같은177소스에서 J01-J10 선택·저장·이동·근거·복구와 실제 HTTP를 확인하고 전체 결과를 기록했습니다. 첫 전체24PASS/1FAIL과 capture-only 단일1PASS를 구분하며 원 then의 결과 기록을 전체 exit0로 바꾸지 않습니다. 품질11개 통과와 정상 서버 종료는 별도입니다.',
    'UXA-068': 'S/D02/X01의30행과 공통24행,320/390/768/1440/1920·두 테마·실제Chrome200%·실측/캡처·초점·표 접근을 대사했습니다. 자동 실측과 대표 시각 검토의 범위입니다.',
}
selected = set(notes)
review_rel, proof_rel = [p.relative_to(ROOT).as_posix() for p in [review, proof_path]]
utc = datetime.now(timezone.utc).isoformat()
for c in a['criteria']:
    if c['id'] in selected:
        assert c['status'] == 'in_progress'
        c['status'] = 'verified_local'
        for p in [review_rel, proof_rel]:
            if p not in c['evidence']:
                c['evidence'].append(p)
        c['verificationNotes'] += ' 앞의 설명은 당시 근거입니다. 2026-10-14 후속 확인: ' + notes[c['id']]
        c.setdefault('verificationReassessments', []).append({
            'utc': utc, 'previousStatus': 'in_progress', 'currentStatus': 'verified_local',
            'classification': 'sufficient', 'review': review_rel,
            'reviewSha256': sha(review.read_bytes()), 'reason': notes[c['id']],
            'historicalEvidencePreserved': True, 'wholeQualityPassed': False,
        })
promoted_tasks = []
for task in t['tasks']:
    if any(cid in selected for cid in task['acceptanceIds']):
        if all(next(c for c in a['criteria'] if c['id'] == cid)['status'] == 'verified_local' for cid in task['acceptanceIds']):
            assert task['status'] == 'in_progress'
            task['status'] = 'verified_local'
            promoted_tasks.append(task['id'])
        for p in [review_rel, proof_rel]:
            if p not in task['evidence']:
                task['evidence'].append(p)
        task['notes'] += ' 앞의 직접 근거 공백은 이전 감사 시점입니다. 2026-10-14 같은177소스의 실제 브라우저 결과와 독립 후속 의미 대사로 해당 기준을 확인했습니다. 최초 FAIL·단일 재확인·서버 OOM과 전체 품질 미완료는 구분합니다.'
for old, new in zip(original_a['criteria'], a['criteria']):
    for key in old:
        if key not in ['status', 'evidence', 'verificationNotes', 'verificationReassessments']:
            assert old[key] == new[key]
    if old['id'] not in selected:
        assert old == new
for old, new in zip(original_t['tasks'], t['tasks']):
    for key in old:
        if key not in ['status', 'evidence', 'notes']:
            assert old[key] == new[key]
assert a['wholeQualityPassed'] is False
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
for tid in sorted(promoted_tasks):
    match = re.search(r'(?ms)^## ' + tid + r' · .*?(?=^## UXP-|\Z)', cards)
    assert match and match.group().count('- [ ] 로컬 수용 확인') == 1
    section = match.group().replace('- [ ] 로컬 수용 확인', '- [x] 로컬 수용 확인', 1)
    section += '**2026-10-14 후속 확인:** [실제 브라우저 종료 근거](../../operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/browser-verification-gaps-closure.json)와 독립 의미 대사에서 직접 근거를 확인했습니다. 원 조건과 이전 감사 기록을 보존하며 전체 품질·고객·운영 완료로 확대하지 않습니다.\r\r\n\r\r\n'
    cards = cards[:match.start()] + section + cards[match.end():]
backup = OUT / ('browser-criteria-reconciliation-' + str(uuid.uuid4()))
backup.mkdir(exist_ok=False)
records = []
for i, p in enumerate(paths):
    saved = backup / f'{i:02d}.before'
    saved.write_bytes(before[p])
    assert sha(saved.read_bytes()) == sha(before[p])
    records.append({'path': p.relative_to(ROOT).as_posix(), 'beforeFile': saved.relative_to(ROOT).as_posix(), 'beforeSha256': sha(before[p])})
new_bytes = [
    (json.dumps(a, ensure_ascii=False, indent=2) + '\n').encode('utf-8'),
    (json.dumps(t, ensure_ascii=False, indent=2) + '\n').encode('utf-8'),
    csv_text.getvalue().encode('utf-8-sig'), cards.encode('utf-8'),
]
for p, content in zip(paths, new_bytes):
    assert p.read_bytes() == before[p]
    tmp = p.with_name(p.name + '.browser-' + backup.name)
    tmp.write_bytes(content)
    tmp.replace(p)
subprocess.run(['pnpm.cmd', 'exec', 'prettier', '--write', str(paths[0]), str(paths[1])], cwd=ROOT, check=True)
assert json.loads(paths[0].read_text(encoding='utf-8')) == a
assert json.loads(paths[1].read_text(encoding='utf-8')) == t
assert {p: sha((ROOT / p).read_bytes()) for p in owned} == sources
for record, p in zip(records, paths):
    record['afterSha256'] = sha(p.read_bytes())
receipt = {
    'utc': utc, 'criteriaPromoted': sorted(selected), 'tasksPromoted': sorted(promoted_tasks),
    'criterionCounts': dict(collections.Counter(c['status'] for c in a['criteria'])),
    'taskCounts': dict(collections.Counter(c['status'] for c in t['tasks'])),
    'originalConditionsAndMappingUnchanged': True, 'historicalEvidencePreserved': True,
    'firstSuiteExit1AndOomPreserved': True, 'files': records,
    'independentReview': review_rel, 'independentReviewSha256': sha(review.read_bytes()),
    'sourceCount': 177, 'sourceUnchanged': True, 'wholeQualityPassed': False,
    'implementationAccepted': False,
}
assert receipt['criterionCounts']['verified_local'] == 69
assert receipt['taskCounts']['verified_local'] == 21
with (backup / 'receipt.json').open('x', encoding='utf-8') as f:
    json.dump(receipt, f, ensure_ascii=False, indent=2)
print(json.dumps({'receipt': str(backup / 'receipt.json'), 'criterionCounts': receipt['criterionCounts'], 'taskCounts': receipt['taskCounts'], 'wholeQualityPassed': False}, ensure_ascii=False))
