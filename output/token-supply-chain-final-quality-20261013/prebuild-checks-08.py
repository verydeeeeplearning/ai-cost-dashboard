import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
runner = root / 'output/enterprise-decision-implementation-20261010/run.py'
files = [
    'src/application/enterprise/use-cases/run-decision-analysis-job.ts',
    'src/app/enterprise/decision-supply-chain-workspace.tsx',
    'test/unit/application/enterprise/supply-chain-analysis-job.test.ts',
    'test/unit/presentation/enterprise/decision-supply-chain-workspace.test.tsx',
    'test/unit/presentation/enterprise/decision-supply-chain-expired-lease.test.tsx',
    'test/support/enterprise-test-storage-budget.mjs',
    'test/unit/support/enterprise-test-storage-byte-count.test.ts',
    'docs/plans/token-supply-chain-optimization/07-implementation-progress.md',
    'docs/plans/token-supply-chain-optimization/09-live-verification-ledger.md',
    'docs/plans/token-supply-chain-optimization/10-local-delivery-evidence.md',
    'docs/plans/token-supply-chain-optimization/implementation-ledger.json',
    'HANDOFF.md',
]
assert len(files) == len(set(files)) and all((root / path).is_file() for path in files)
result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), 'tsc-final-repair-style-write-17',
                         'exec', 'prettier', '--write', *files], cwd=root)
if result.returncode != 0:
    raise SystemExit(result.returncode)
results = []
for name, command in [
    ('tsc-current-typecheck-18', 'typecheck'),
    ('tsc-lint-arch-09', 'lint:arch'),
    ('tsc-lint-full-09', 'lint'),
    ('tsc-final-format-check-14', 'format:check'),
]:
    result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), name, command], cwd=root)
    results.append({'name': name, 'exitCode': result.returncode})
    print(json.dumps(results[-1]), flush=True)
raise SystemExit(0 if all(row['exitCode'] == 0 for row in results) else 1)
