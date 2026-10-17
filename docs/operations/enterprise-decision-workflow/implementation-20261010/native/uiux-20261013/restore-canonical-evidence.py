"""사용자가 선택한 보관 시점의 51개 파일만 복구합니다. 직전 원문 복원은 주장하지 않습니다."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5].resolve()
approval = json.loads((HERE / 'canonical-recovery-user-approval.json').read_text(encoding='utf-8'))
assert approval['userAnswer'] == '검증된 보관 원본으로 되놓고 계속'
assert approval['affectedFiles'] == 51 and approval['exactPreCommandEquality'] == 'unconfirmed'
proposal = json.loads((HERE / 'main-e2e-canonical-recovery-proposal.json').read_text(encoding='utf-8'))
written = json.loads((HERE / 'main-e2e-written-artifacts/manifest.json').read_text(encoding='utf-8'))
preserved = {row['path']: row for row in written['files']}
rows = proposal['files']
assert len(rows) == len({row['destinationRelativePath'] for row in rows}) == 51
destination_roots = [(ROOT / path).resolve() for path in ['output/enterprise-ui-v6v7/final/evidence', 'output/playwright/enterprise-ui']]
source_roots = [(ROOT / path).resolve() for path in ['docs/operations/enterprise-ai-economics/ui-worker-v6v7/evidence/browser', 'docs/operations/enterprise-ai-economics/full-regression/font-evidence']]
def digest(data):
    return hashlib.sha256(data).hexdigest()
prepared = []
for row in rows:
    source = (ROOT / row['sourceRelativePath']).resolve()
    target = (ROOT / row['destinationRelativePath']).resolve()
    assert source == Path(row['sourcePath']).resolve() and target == Path(row['destinationPath']).resolve()
    assert any(source.is_relative_to(base) for base in source_roots)
    assert any(target.is_relative_to(base) for base in destination_roots)
    assert source.is_relative_to(ROOT) and target.is_relative_to(ROOT)
    assert source.is_file() and target.is_file() and not source.is_symlink() and not target.is_symlink()
    source_bytes = source.read_bytes()
    assert digest(source_bytes) == row['sourceHash']
    assert digest(target.read_bytes()) == row['observedWrittenDestinationHash']
    retained = preserved[row['destinationRelativePath']]
    assert retained['sha256'] == row['observedWrittenDestinationHash']
    assert digest((HERE / retained['copy']).read_bytes()) == retained['sha256']
    prepared.append((row, source, target, source_bytes))
result_path = HERE / 'main-e2e-preservation-resolution.json'
journal_path = HERE / 'canonical-recovery-journal.jsonl'
assert not result_path.exists() and not journal_path.exists()
results = []
with journal_path.open('x', encoding='utf-8') as journal:
    for row, source, target, data in prepared:
        assert digest(source.read_bytes()) == row['sourceHash']
        before = digest(target.read_bytes())
        assert before == row['observedWrittenDestinationHash']
        target.write_bytes(data)
        after = digest(target.read_bytes())
        assert after == row['sourceHash']
        record = {'path':row['destinationRelativePath'], 'source':row['sourceRelativePath'],
                  'beforeHash':before, 'afterHash':after, 'canonicalHash':row['sourceHash'],
                  'exactPreCommandHash':None, 'utc':datetime.now(timezone.utc).isoformat()}
        journal.write(json.dumps(record, ensure_ascii=False) + '\n')
        journal.flush()
        results.append(record)
assert all(digest(target.read_bytes()) == row['sourceHash'] for row, _, target, _ in prepared)
result = {'status':'restored_user_approved_canonical', 'restoredFiles':len(results),
          'exactPreCommandEquality':'unconfirmed', 'userApproval':'canonical-recovery-user-approval.json',
          'allCanonicalHashesMatch':True, 'postIncidentBytesRetained':True,
          'sourceArchivesModified':False, 'files':results,
          'scope':'사용자가 승인한 보관 시점으로 복구; 사고 직전 원문과의 완전 동일성을 주장하지 않음'}
with result_path.open('x', encoding='utf-8') as stream:
    json.dump(result, stream, ensure_ascii=False, indent=2)
print(json.dumps({key:value for key,value in result.items() if key!='files'}, ensure_ascii=True))
