from pathlib import Path
import json
import subprocess
import sys
import time
import uuid

root = Path(__file__).resolve().parents[2]
output = root / 'output/reference-data-pipeline-20261015' / ('final-code-commands-' + str(uuid.uuid4()))
output.mkdir()
pnpm = json.loads((root / 'output/reference-data-pipeline-20261015/quality/5862c32c-a406-4590-93db-187a0451449a/type-final-current-start.json').read_text(encoding='utf-8'))['command'][:2]
assert Path(pnpm[1]).is_file()
owned = json.loads((root / 'docs/operations/reference-data-pipeline-20261015/owned-files.json').read_text(encoding='utf-8'))
code_files = [p for p in owned if p.endswith(('.ts', '.tsx', '.mts', '.mjs'))]
results = []
print('COMMAND_RECORD', output.as_posix(), flush=True)
commands = [
    ('type', ['typecheck']),
    ('ownedLint', ['exec', 'eslint', *code_files, '--max-warnings=0']),
    ('graft', ['graft:build']),
    ('globalFormat', ['format:check']),
]
if '--type-lint' in sys.argv:
    commands = commands[:2]
elif '--type-lint-graft' in sys.argv:
    commands = commands[:3]
for name, args in commands:
    start = time.monotonic()
    with (output / (name + '.log')).open('wb') as stream:
        result = subprocess.run([*pnpm, *args], cwd=root, stdout=stream, stderr=subprocess.STDOUT)
    results.append({'name': name, 'command': [*pnpm, *args], 'exitCode': result.returncode,
                    'seconds': time.monotonic() - start})
    (output / 'results.json').write_bytes((json.dumps({'results': results,
        'boundary': 'guarded together before and after commands; individual results do not change the failed global format gate'},
        ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
    print('COMMAND_RESULT', name, result.returncode, flush=True)
raise SystemExit(int(any(row['exitCode'] != 0 for row in results)))
