"""현재 수용 원장의 증거와 추적표를 대사하며 상태를 승격하지 않습니다."""
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
import csv
import hashlib
import io
import json

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
PLAN = ROOT / 'docs/plans/uiux-diagnostic-improvements'
acceptance_path = PLAN / 'acceptance.json'
tasks_path = PLAN / 'task-ledger.json'
acceptance_bytes = acceptance_path.read_bytes()
task_bytes = tasks_path.read_bytes()
acceptance = json.loads(acceptance_bytes)
tasks = json.loads(task_bytes)
criteria = {row['id']: row for row in acceptance['criteria']}
assert len(criteria) == 78
assert {row['id'] for row in tasks['tasks']} == {f'UXP-{number:02}' for number in range(1, 27)}

pending_reasons = {
    'UXA-004': '보강한 전체 root의 guard 기록은 있으나, 과거 출력 root 누락과 중단 기록을 최종 대사해야 합니다. 사용자 승인 80GB 상한으로 후속 검증을 재개합니다.',
    'UXA-005': '잘못된 일반 E2E의 3192 연결 시도와 출력 격리 누락을 보존합니다. 수정한 전용 실행의 최종 소유 범위 대사는 남았습니다.',
    'UXA-069': '마지막 UI 서버의 정상 종료와 설정 복원은 확인했습니다. 후속 전체 검증의 실행·종료 대사는 미완료입니다.',
    'UXA-070': '독립 A/B 28/40·P0/P1 미해결 0건의 자료가 있습니다. 최종 원장의 명시 범위·최신 소스 연결을 확정해야 합니다.',
    'UXA-072': 'DA의 실제 최종 판정은 DELIVERED_WITH_LIMITATIONS입니다. 마지막 craft 기록 누락과 순서 오류는 보존하며 최신 모든 게이트의 성공은 미확인입니다.',
    'UXA-073': '공통 11개 명령은 현재 원 quality matrix를 따릅니다. 80GB 승인 뒤 대용량 검증을 재개하며 아직 끝나지 않은 실행은 통과로 기록하지 않습니다.',
    'UXA-076': '이 대사는 현재 상태·증거 경로·추적표를 연결합니다. 최종 실행 결과와 문서의 수용 상태 확정은 남았습니다.',
    'UXA-078': '실제 고객·push·운영 DB·환경·배포는 실행하지 않았습니다. 최종 전달 보고의 경계를 확정해야 합니다.',
}

rows = []
missing = []
for key, criterion in criteria.items():
    task = next(row for row in tasks['tasks'] if row['id'] == criterion['taskId'])
    assert key in task['acceptanceIds']
    evidence = []
    for reference in criterion.get('evidence', []):
        path = ROOT / reference
        exists = path.is_file()
        evidence.append({'path': reference, 'exists': exists,
                         'sha256': hashlib.sha256(path.read_bytes()).hexdigest() if exists else None})
        if not exists:
            missing.append({'criterion': key, 'path': reference})
    if criterion['status'] == 'verified_local':
        assert evidence or criterion.get('verificationNotes'), key
    else:
        assert key in pending_reasons, key
    rows.append({'id': key, 'taskId': criterion['taskId'], 'status': criterion['status'],
                 'title': criterion['title'], 'evidence': evidence,
                 'verificationNotes': criterion.get('verificationNotes'),
                 'remainingReason': pending_reasons.get(key)})
assert not missing, missing

csv_path = PLAN / 'traceability.csv'
csv_before = csv_path.read_bytes()
reader = csv.DictReader(io.StringIO(csv_before.decode('utf-8-sig')))
fields = reader.fieldnames
csv_rows = list(reader)
assert len(csv_rows) == 78 and {row['수용기준'] for row in csv_rows} == set(criteria)
for row in csv_rows:
    criterion = criteria[row['수용기준']]
    assert row['작업'] == criterion['taskId']
    row['상태'] = criterion['status']
buffer = io.StringIO(newline='')
writer = csv.DictWriter(buffer, fieldnames=fields, lineterminator='\n')
writer.writeheader()
writer.writerows(csv_rows)
after = buffer.getvalue().encode('utf-8')
if after != csv_before:
    backup = HERE / (hashlib.sha256(csv_before).hexdigest() + '.traceability-sync-before')
    if not backup.exists():
        with backup.open('xb') as stream:
            stream.write(csv_before)
    csv_path.write_bytes(after)

assert acceptance_path.read_bytes() == acceptance_bytes
assert tasks_path.read_bytes() == task_bytes
result = {'generatedAt': datetime.now(timezone.utc).isoformat(),
          'scope': 'current evidence references and status traceability; no semantic or runtime revalidation',
          'acceptanceStatusPromoted': False, 'acceptanceSourceUnchanged': True,
          'taskSourceUnchanged': True, 'allReferencedEvidenceFilesExist': True,
          'criteriaCounts': dict(Counter(row['status'] for row in rows)),
          'taskCounts': dict(Counter(row['status'] for row in tasks['tasks'])),
          'traceabilityStatusCounts': dict(Counter(row['상태'] for row in csv_rows)),
          'traceabilityChanged': after != csv_before,
          'traceabilityBeforeSha256': hashlib.sha256(csv_before).hexdigest(),
          'traceabilityAfterSha256': hashlib.sha256(after).hexdigest(),
          'wholeQualityPassed': False, 'finalImplementationAccepted': False,
          'criteria': rows}
target = HERE / 'acceptance-current-audit.json'
if target.exists():
    previous = target.read_bytes()
    backup = HERE / (hashlib.sha256(previous).hexdigest() + '.current-audit-before')
    if not backup.exists():
        with backup.open('xb') as stream:
            stream.write(previous)
target.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({key: result[key] for key in ['criteriaCounts', 'taskCounts', 'traceabilityStatusCounts',
      'traceabilityChanged', 'allReferencedEvidenceFilesExist', 'acceptanceStatusPromoted']}))
