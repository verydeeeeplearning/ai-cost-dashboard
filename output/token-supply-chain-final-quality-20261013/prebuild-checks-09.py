import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
runner = root / 'output/enterprise-decision-implementation-20261010/run.py'
results = []
for name, args in [
    ('tsc-current-typecheck-19', ['typecheck']),
    ('tsc-request-limits-and-clock-regression-01', [
        'exec', 'vitest', 'run', '--project', 'node', '--project', 'db',
        'test/unit/application/enterprise/supply-chain-analysis-job.test.ts',
        'test/integration/http/enterprise/supply-chain-request-limits.test.ts',
        '--maxWorkers', '1', '--no-coverage',
    ]),
]:
    result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), name, *args], cwd=root)
    results.append({'name': name, 'exitCode': result.returncode})
    print(json.dumps(results[-1]), flush=True)
    if result.returncode:
        break
raise SystemExit(0 if all(row['exitCode'] == 0 for row in results) else 1)
