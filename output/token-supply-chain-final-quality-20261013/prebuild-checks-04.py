import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
runner = root / 'output/enterprise-decision-implementation-20261010/run.py'
checks = [
    ('tsc-current-typecheck-14', 'typecheck'),
    ('tsc-lint-arch-05', 'lint:arch'),
    ('tsc-lint-full-05', 'lint'),
    ('tsc-final-format-check-07', 'format:check'),
]
results = []
for name, command in checks:
    result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), name, command], cwd=root)
    results.append({'name': name, 'exitCode': result.returncode})
    print(json.dumps(results[-1]), flush=True)
raise SystemExit(0 if all(row['exitCode'] == 0 for row in results) else 1)
