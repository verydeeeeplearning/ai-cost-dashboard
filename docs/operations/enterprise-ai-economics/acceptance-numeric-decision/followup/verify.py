from pathlib import Path
import hashlib
import json
import subprocess
import sys
from collections import Counter

folder = Path(__file__).resolve().parent
root = folder.parents[4]
manifest = json.loads((folder / 'manifest.json').read_text(encoding='utf-8'))
sha = lambda b: hashlib.sha256(b).hexdigest()
for name, expected in manifest['artifact_sha256'].items():
    assert sha((folder / name).read_bytes()) == expected, name
for name, expected in manifest['source_sha256'].items():
    assert sha((root / name).read_bytes()) == expected, name
official = root / 'docs/plans/enterprise-ai-economics/acceptance-task-map.csv'
assert sha(official.read_bytes()) == manifest['source_acceptance_task_map_sha256']
rows = json.loads((folder / 'criterion-evidence.json').read_text(encoding='utf-8'))
assert len(rows) == 36
assert dict(Counter(row['status'] for row in rows)) == manifest['status_counts']
own = json.loads((folder / 'evidence/green-owning-tests.json').read_text(encoding='utf-8'))
assert own['numTotalTests'] == own['numPassedTests'] == 16 and own['numFailedTests'] == 0
git = ['git', '-c', 'safe.directory=' + str(root).replace('\\', '/')]
if '--git-index' in sys.argv:
    for name, expected in manifest['artifact_sha256'].items():
        relative = str((folder / name).relative_to(root)).replace('\\', '/')
        assert sha(subprocess.check_output(git + ['show', ':' + relative], cwd=root)) == expected, relative
    for name, expected in manifest['source_sha256'].items():
        assert sha(subprocess.check_output(git + ['show', ':' + name], cwd=root)) == expected, name
old = manifest['prior_commit']
for name in manifest['preserved_prior_files']:
    assert subprocess.check_output(git + ['show', old + ':' + name], cwd=root) == (root / name).read_bytes(), name
print(json.dumps({'result': 'PASS', 'criteria': 36, 'counts': manifest['status_counts'],
                  'artifacts': len(manifest['artifact_sha256']), 'source_files': len(manifest['source_sha256']),
                  'previous_files_preserved': len(manifest['preserved_prior_files'])}, ensure_ascii=False))
