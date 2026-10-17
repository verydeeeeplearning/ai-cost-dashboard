from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import subprocess
import uuid

root = Path(__file__).resolve().parents[2]
base = root / 'output/reference-data-pipeline-20261015'
owned = json.loads((root / 'docs/operations/reference-data-pipeline-20261015/owned-files.json').read_text(encoding='utf-8'))
status = json.loads((root / 'docs/operations/reference-data-pipeline-20261015/validation-status.json').read_text(encoding='utf-8'))
assert status['type']['exitCode'] == status['ownedLint']['exitCode'] == 0
assert status['ownedFormat']['status'] == 'passed'
assert status['requiredE2e']['allRequiredPassed'] is False
assert '- [ ] P05' in (root / 'docs/plans/PLAN_reference-data-pipeline.md').read_text(encoding='utf-8')
handoff_lines = [line for line in (root / 'HANDOFF.md').read_text(encoding='utf-8').splitlines()
                 if line.startswith('2026-10-16 공개 자료 파이프라인:')]
assert len(handoff_lines) == 1 and '관련 30파일 200건' in handoff_lines[0]
freeze = json.loads((base / 'source-freeze.json').read_text(encoding='utf-8'))['files']
files = [*owned, 'HANDOFF.md']
assert len(set(files)) == len(files)
assert sum((root / name).stat().st_size for name in files) < 512 * 1024 * 1024
identifier = str(uuid.uuid4())
destination = base / 'source-review' / identifier
destination.mkdir(parents=True, exist_ok=False)
extended_root = Path(chr(92) * 2 + '?' + chr(92) + str(root))
extended_destination = Path(chr(92) * 2 + '?' + chr(92) + str(destination))
rows = []
for name in files:
    assert not Path(name).is_absolute() and '..' not in Path(name).parts
    assert not Path(name).name.startswith('.env')
    data = (extended_root / name).read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if name in owned:
        assert freeze[name] == digest, '최종 대상 소스 변경: ' + name
    copy = extended_destination / name
    copy.parent.mkdir(parents=True, exist_ok=True)
    copy.write_bytes(data)
    rows.append({'path': name, 'bytes': len(data), 'sha256': digest,
                 'scope': 'shared handoff' if name == 'HANDOFF.md' else 'owned change inventory'})

def git(*args):
    return subprocess.check_output(['git', '-c', 'safe.directory=' + root.as_posix(), *args],
                                   cwd=root, text=True, encoding='utf-8').strip()

manifest = {
    'utc': datetime.now(timezone.utc).isoformat(), 'workspace': root.as_posix(),
    'branch': git('branch', '--show-current'), 'head': git('rev-parse', 'HEAD'),
    'ownedCount': len(owned), 'fileCount': len(rows), 'files': rows,
    'includesPreExistingWip': True, 'exclusiveAuthorshipClaimed': False,
    'boundary': 'complete current files for review, including existing and concurrent WIP; not an exclusive patch or commit; no push/deploy/production DB action',
    'wholeCoveragePassed': False, 'whole380E2ePassed': False,
}
(destination / 'manifest.json').write_bytes((json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
(base / 'final-source-review.json').write_bytes((json.dumps({
    'manifest': (destination / 'manifest.json').relative_to(root).as_posix(),
    'ownedCount': len(owned), 'fileCount': len(rows), 'includesPreExistingWip': True,
}, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
print('SOURCE_REVIEW', destination.as_posix(), flush=True)
