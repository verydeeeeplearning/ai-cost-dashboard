"""최종 대사의 읽기 전용 제안을 만듭니다. 수용·작업 원장과 추적표는 변경하지 않습니다."""
from pathlib import Path
from datetime import datetime, timezone
import argparse
import csv
import hashlib
import json
import uuid

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
PLAN = ROOT / 'docs/plans/uiux-diagnostic-improvements'
REL = HERE.relative_to(ROOT).as_posix()
parser = argparse.ArgumentParser()
parser.add_argument('--proof-record', required=True,
                    help='원 조건·현재 소스·명령 결과·디자인을 대사한 최종 증거 확인 기록')
args = parser.parse_args()
proof_path = Path(args.proof_record).resolve()
assert proof_path.is_relative_to(HERE.resolve()) and proof_path.is_file()
proof = json.loads(proof_path.read_text(encoding='utf-8'))
assert proof['format'] == 'uiux-final-reconciliation-proof/1'
assert proof['originalScopeAudited'] is True
assert proof['criterionCount'] == 78 and proof['taskCount'] == 26
names = json.loads((HERE / 'owned-source-files.json').read_text(encoding='utf-8'))
assert len(names) == len(set(names))
current_sources = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in names}
assert proof['currentSourceHashes'] == current_sources
assert proof['qualityMatrixSha256'] == hashlib.sha256((HERE / 'quality-matrix.json').read_bytes()).hexdigest()
required_records = {'UXA-004', 'UXA-005', 'UXA-069', 'UXA-070', 'UXA-072',
                    'UXA-073', 'UXA-076', 'UXA-077', 'UXA-078'}
approved = {row['id']: row for row in proof['criteria']}
assert len(proof['criteria']) == len(approved) and set(approved) == required_records
assert type(proof['designCurrentContractMet']) is bool
assert isinstance(proof['remainingLimitations'], list)
for key, row in approved.items():
    assert row['conditionVerified'] is True and row['verificationNotes'].strip()
    assert row['evidence']
    for evidence in row['evidence']:
        path = (ROOT / evidence['path']).resolve()
        assert path.is_relative_to(ROOT.resolve()) and path.is_file()
        assert hashlib.sha256(path.read_bytes()).hexdigest() == evidence['sha256']
resolution = HERE / 'main-e2e-preservation-resolution.json'
recovered = json.loads(resolution.read_text(encoding='utf-8')) if resolution.exists() else {}
if recovered.get('status') not in ['restored_all_original_hashes', 'restored_user_approved_canonical'] or not recovered.get('allCanonicalHashesMatch') or recovered.get('restoredFiles') != 51:
    raise RuntimeError('기존 검증 산출물 51개 경로의 쓰기 영향이 해결되지 않았습니다. 최종 기준을 일괄 승격하지 않습니다.')
if recovered.get('status') == 'restored_user_approved_canonical':
    assert json.loads((HERE / recovered['userApproval']).read_text(encoding='utf-8'))['userAnswer'] == '검증된 보관 원본으로 되놓고 계속'
assert len(recovered['files']) == len({row['path'] for row in recovered['files']}) == 51
assert all(hashlib.sha256((ROOT / row['path']).read_bytes()).hexdigest() == row['canonicalHash']
           for row in recovered['files'])
retained = json.loads((HERE / 'main-capture-preservation-resolution.json').read_text(encoding='utf-8'))
assert retained['status'] == 'retained_current_outputs_user_authorized' and retained['retainedFiles'] == 105
assert len(retained['files']) == len({row['path'] for row in retained['files']}) == 105
assert all(hashlib.sha256((ROOT / row['path']).read_bytes()).hexdigest() == row['retainedCurrentHash']
           for row in retained['files'])
quality = json.loads((HERE / 'quality-matrix.json').read_text(encoding='utf-8'))
assert len(quality['commands']) == 11
assert all(row['status'] in ['PASS', 'FAIL', 'NOT_RUN'] for row in quality['commands'])
acceptance_path = PLAN / 'acceptance.json'
tasks_path = PLAN / 'task-ledger.json'
csv_path = PLAN / 'traceability.csv'
original_bytes = {path: path.read_bytes() for path in [acceptance_path, tasks_path, csv_path]}
acceptance = json.loads(acceptance_path.read_text(encoding='utf-8'))
tasks = json.loads(tasks_path.read_text(encoding='utf-8'))
criteria = {row['id']: row for row in acceptance['criteria']}
assert len(acceptance['criteria']) == len(criteria) == 78
assert set(criteria) == {f'UXA-{number:03}' for number in range(1, 79)}
task_ids = {row['id'] for row in tasks['tasks']}
assert len(tasks['tasks']) == len(task_ids) == 26
assert task_ids == {f'UXP-{number:02}' for number in range(1, 27)}
for task in tasks['tasks']:
    assert len(task['acceptanceIds']) == len(set(task['acceptanceIds'])) == 3
    assert all(criteria[key]['taskId'] == task['id'] for key in task['acceptanceIds'])
immutable = {key: {field: row[field] for field in ['id', 'taskId', 'issues', 'title', 'given', 'when', 'then', 'verification']} for key, row in criteria.items()}
for key, row in approved.items():
    requirement = json.dumps(immutable[key], sort_keys=True, separators=(',', ':')).encode('utf-8')
    assert row['requirementSha256'] == hashlib.sha256(requirement).hexdigest()
updates = {key: ([evidence['path'] for evidence in row['evidence']], row['verificationNotes'])
           for key, row in approved.items()}
for key, (paths, note) in updates.items():
    evidence = paths
    assert all((ROOT / p).is_file() for p in evidence), evidence
    row = criteria[key]
    row['status'] = 'verified_local'
    row['evidence'] = list(dict.fromkeys([*row.get('evidence', []), *evidence]))
    row['verificationNotes'] = note
assert immutable == {key: {field: row[field] for field in immutable[key]} for key, row in criteria.items()}
for row in criteria.values():
    assert row['evidence'] or row.get('verificationNotes'), row['id']
    assert all((ROOT / path).is_file() for path in row['evidence']), row['id']
whole_quality = all(row['status'] == 'PASS' for row in quality['commands'])
local_accepted = whole_quality and proof['designCurrentContractMet'] and all(row['status'] == 'verified_local' for row in criteria.values())
acceptance['status'] = 'verified_local' if local_accepted else 'implemented_local_with_limitations'
acceptance['wholeQualityPassed'] = whole_quality
acceptance['finalImplementationAccepted'] = False
acceptance['remainingLimitations'] = proof['remainingLimitations'] + ([] if whole_quality else ['공통 11개 품질 명령 전체 통과 아님'])
for task in tasks['tasks']:
    rows = [criteria[key] for key in task['acceptanceIds']]
    if all(row['status'] == 'verified_local' for row in rows):
        task['status'] = 'verified_local'
    task['evidence'] = list(dict.fromkeys([*task.get('evidence', []), *[p for row in rows for p in row['evidence']]]))
tasks['status'] = acceptance['status']
tasks['wholeQualityPassed'] = whole_quality
tasks['finalImplementationAccepted'] = False
with csv_path.open('r', encoding='utf-8-sig', newline='') as stream:
    reader = csv.DictReader(stream)
    fields = reader.fieldnames
    records = list(reader)
assert len(records) == 78 and {row['수용기준'] for row in records} == set(criteria)
for row in records:
    assert row['작업'] == criteria[row['수용기준']]['taskId']
    row['상태'] = criteria[row['수용기준']]['status']
index = {'generatedAt': datetime.now(timezone.utc).isoformat(),
         'scope': 'READ-ONLY PROPOSAL for all78 original criteria and26 tasks; declarations are not runtime verification',
         'proposalOnly': True, 'authoritativeLedgerMutationPerformed': False,
         'criterionCount': 78, 'taskCount': 26, 'finalImplementationAccepted': False,
         'qualityStatusesFromInput': {row['command']:row['status'] for row in quality['commands']},
         'declaredDesignContractMet': proof['designCurrentContractMet'],
         'declarationsSuggestLocalAcceptance': local_accepted,
         'requiresIndependentRequirementByRequirementAudit': True,
         'proofRecord': proof_path.relative_to(ROOT).as_posix(),
         'originalLedgerHashes': {path.relative_to(ROOT).as_posix():hashlib.sha256(data).hexdigest()
                                  for path,data in original_bytes.items()},
         'proposedAcceptance': acceptance, 'proposedTasks': tasks, 'proposedTraceability': records}
target = HERE / ('acceptance-reconciliation-proposal-' + str(uuid.uuid4()) + '.json')
with target.open('x', encoding='utf-8') as stream:
    json.dump(index, stream, ensure_ascii=False, indent=2)
assert all(path.read_bytes() == data for path,data in original_bytes.items())
print(json.dumps({'proposalOnly':True,'authoritativeLedgerMutationPerformed':False,
                  'finalImplementationAccepted':False,'proposal':target.relative_to(ROOT).as_posix()}))
