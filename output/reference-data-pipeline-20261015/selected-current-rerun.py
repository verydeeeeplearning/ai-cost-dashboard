from pathlib import Path
import json
import subprocess
import sys
import uuid

root = Path(__file__).resolve().parents[2]
output = root / 'output/reference-data-pipeline-20261015' / ('selected-files-' + str(uuid.uuid4()))
output.mkdir()
build = 'output/token-supply-chain-final-quality-20261013/native/19b76e93-e7f6-4d77-9cc9-161bd96854cf/build-ready.json'
rows = []
for name, stage, file in [
    ('e2e-lineage-current', 'v6', 'enterprise-ui-v6v7/tca-lineage.spec.ts'),
    ('e2e-rights-current', 'v6', 'enterprise-ui-v6v7/zz-current-rights.spec.ts'),
    ('e2e-public-candidates-current', 'native', 'enterprise-ui-v6v7/public-api-candidates.spec.ts'),
]:
    command = [sys.executable, 'output/reference-data-pipeline-20261015/quality.py', name,
               'exec', 'python', 'output/token-supply-chain-final-quality-20261013/fixture-suite-run.py',
               'run', '--build-record', build, '--stage', stage, '--file', file]
    print('SELECTED_FILE', name, file, flush=True)
    result = subprocess.run(command, cwd=root)
    rows.append({'name': name, 'stage': stage, 'file': file, 'exitCode': result.returncode})
    (output / 'execution.json').write_bytes((json.dumps({
        'rows': rows, 'requiredCount': 380, 'whole380Passed': False,
        'boundary': 'each file is a separate guarded isolated fixture; required IDs outside the selected file remain unexecuted',
    }, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
print('SELECTION_RECORD', output.as_posix(), flush=True)
raise SystemExit(1)
