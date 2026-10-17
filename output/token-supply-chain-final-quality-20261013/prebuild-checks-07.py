import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
runner = root / 'output/enterprise-decision-implementation-20261010/run.py'
files = [
    'scripts/archive-tca-63f660-engine.mjs',
    'scripts/archive-tca-63f660-engine.d.mts',
    'test/unit/infrastructure/persistence/tca-63f660-archive.test.ts',
    'src/infrastructure/tca/engine-artifact-registry.ts',
    'src/infrastructure/persistence/tca-result-schema.ts',
    'package.json',
    'test/e2e/enterprise-evidence-acceptance/v1.spec.ts',
    'test/e2e/enterprise-ui-v6v7/states.spec.ts',
    'test/e2e/privacy.spec.ts',
    'test/e2e/crossover.spec.ts',
    'src/presentation/components/nav-rail.module.css',
    'src/presentation/components/context-bar.module.css',
    'src/presentation/components/condition-table.module.css',
    'docs/plans/token-supply-chain-optimization/07-implementation-progress.md',
    'docs/plans/token-supply-chain-optimization/09-live-verification-ledger.md',
    'docs/plans/token-supply-chain-optimization/10-local-delivery-evidence.md',
    'docs/plans/token-supply-chain-optimization/implementation-ledger.json',
    'HANDOFF.md',
]
assert len(files) == len(set(files)) and all((root / path).is_file() for path in files)
result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), 'tsc-tca-repair-style-write-15',
                         'exec', 'prettier', '--write', *files], cwd=root)
if result.returncode != 0:
    raise SystemExit(result.returncode)
results = []
for name, command in [
    ('tsc-current-typecheck-17', 'typecheck'),
    ('tsc-lint-arch-08', 'lint:arch'),
    ('tsc-lint-full-08', 'lint'),
    ('tsc-final-format-check-13', 'format:check'),
]:
    result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), name, command], cwd=root)
    results.append({'name': name, 'exitCode': result.returncode})
    print(json.dumps(results[-1]), flush=True)
raise SystemExit(0 if all(row['exitCode'] == 0 for row in results) else 1)
