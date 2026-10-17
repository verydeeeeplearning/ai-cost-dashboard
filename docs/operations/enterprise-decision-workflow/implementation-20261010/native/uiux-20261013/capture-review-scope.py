import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
baseline = {item['path']: item for item in json.loads((HERE / 'baseline.json').read_text(encoding='utf-8'))['files']}
paths = json.loads((HERE / 'owned-source-files.json').read_text(encoding='utf-8'))
result = []
for name in paths:
    data = (ROOT / name).read_bytes()
    old = baseline.get(name)
    result.append({'path': name, 'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data), 'baselineCopy': str(HERE / 'baseline-files' / old['copy']) if old else None, 'baselineSha256': old['sha256'] if old else None})
(HERE / 'review-scope.json').write_text(json.dumps({'scope': 'UIX-owned-files-only', 'existingDirtyMustBePreserved': True, 'notWholeGitDiff': True, 'files': result}, indent=2), encoding='utf-8')
print(json.dumps({'files': len(result), 'scope': 'UIX-owned-files-only'}))
