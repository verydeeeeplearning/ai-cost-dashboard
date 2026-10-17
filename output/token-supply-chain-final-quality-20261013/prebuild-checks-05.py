import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
runner = root / 'output/enterprise-decision-implementation-20261010/run.py'
checks = [
    ('tsc-current-typecheck-15', 'typecheck'),
    ('tsc-lint-arch-06', 'lint:arch'),
    ('tsc-lint-full-06', 'lint'),
    ('tsc-final-format-check-08', 'format:check'),
]
result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), 'tsc-repair-style-write-12', 'exec', 'prettier', '--write',
    'src/application/enterprise/use-cases/decisions.ts',
    'src/infrastructure/http/routes/enterprise-decision-analysis-jobs-api.ts',
    'test/integration/http/enterprise/supply-chain-stored-artifact-read.test.ts'], cwd=root)
if result.returncode != 0: raise SystemExit(result.returncode)
results = []
for name, command in checks:
    result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), name, command], cwd=root)
    results.append({'name': name, 'exitCode': result.returncode})
    print(json.dumps(results[-1]), flush=True)
raise SystemExit(0 if all(row['exitCode'] == 0 for row in results) else 1)
