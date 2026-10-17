from pathlib import Path
import hashlib
import json
import os
import subprocess
import sys
import uuid

root = Path(__file__).resolve().parents[2]
base = root / 'output/reference-data-pipeline-20261015'
output = base / ('final-finish-commands-' + str(uuid.uuid4()))
output.mkdir()
pnpm = json.loads((base / 'quality/5862c32c-a406-4590-93db-187a0451449a/type-final-current-start.json').read_text(encoding='utf-8'))['command'][:2]
owned = json.loads((root / 'docs/operations/reference-data-pipeline-20261015/owned-files.json').read_text(encoding='utf-8'))
rows = []

def run(name, args):
    with (output / (name + '.log')).open('wb') as stream:
        result = subprocess.run([*pnpm, *args], cwd=root, stdout=stream, stderr=subprocess.STDOUT)
    rows.append({'name': name, 'exitCode': result.returncode, 'command': [*pnpm, *args]})
    (output / 'results.json').write_bytes((json.dumps(rows, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
    print('COMMAND_RESULT', name, result.returncode, flush=True)
    return result.returncode

print('FINISH_COMMAND_RECORD', output.as_posix(), flush=True)
format_only = '--format-only' in sys.argv
lint = 0 if format_only else run('fullLint', ['lint'])
format_codes = [run(f'ownedFormat{offset // 32 + 1}', ['exec', 'prettier', '--check', '--ignore-unknown', *owned[offset:offset + 32]])
                for offset in range(0, len(owned), 32)]
fmt = int(any(format_codes))
path = root / 'docs/operations/reference-data-pipeline-20261015/validation-status.json'
before = path.read_bytes()
(output / 'validation-status.before.json').write_bytes(before)
status = json.loads(before.decode('utf-8'))
updates = [('ownedFormat', fmt)] if format_only else [('fullLint', lint), ('ownedFormat', fmt)]
if format_only:
    status['ownedFormat']['previousFailedRun'] = status['ownedFormat']['runId']
    status['ownedFormat']['previousFailureReason'] = 'Windows command-line length before formatter execution'
    status['ownedFormat']['runId'] = os.environ['REFERENCE_PIPELINE_QA_ID']
    status['ownedFormat']['batchSize'] = 32
    status['ownedFormat']['batchCount'] = len(format_codes)
    status['fullLint']['warnings'] = 52
for name, code in updates:
    status[name].update(exitCode=code, status='passed' if code == 0 else 'failed',
                        commandRecord=(output / 'results.json').relative_to(root).as_posix())
status['completionAnnotationBoundary'] = 'only this validation record is annotated after the commands; executable source must remain unchanged'
path.write_bytes((json.dumps(status, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
normalization = run('normalizeValidationRecord', ['exec', 'prettier', '--write', path.relative_to(root).as_posix()])
verification = run('verifyValidationRecord', ['exec', 'prettier', '--check', path.relative_to(root).as_posix()])
freeze_path = base / 'source-freeze.json'
freeze = json.loads(freeze_path.read_text(encoding='utf-8'))
freeze_backup = freeze_path.with_name('source-freeze-before-' + str(uuid.uuid4()) + '.json')
freeze_backup.write_bytes(freeze_path.read_bytes())
freeze['files'][path.relative_to(root).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
freeze['previousFreeze'] = freeze_backup.name
freeze_path.write_bytes((json.dumps(freeze, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
raise SystemExit(int(any([lint, fmt, normalization, verification])))
