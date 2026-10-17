import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
runner = root / 'output/enterprise-decision-implementation-20261010/run.py'
checks = [
    ('tsc-current-typecheck-16', 'typecheck'),
    ('tsc-lint-arch-07', 'lint:arch'),
    ('tsc-lint-full-07', 'lint'),
    ('tsc-final-format-check-10', 'format:check'),
]
result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), 'tsc-repair-style-write-14', 'exec', 'prettier', '--write',
    'scripts/check-client-bundle.mjs',
    'test/unit/scripts/check-client-bundle.test.mjs',
    'src/presentation/components/condition-table.module.css',
    'src/presentation/components/app-shell.module.css',
    'src/presentation/components/nav-rail.module.css',
    'src/presentation/components/context-bar.module.css',
    'src/presentation/components/crossover-screen.module.css',
    'src/presentation/components/report-view.module.css',
    'src/presentation/components/evidence-drawer.module.css',
    'src/presentation/components/experiment-workload-table.module.css',
    'test/e2e/layout.spec.ts',
    'test/e2e/report.spec.ts',
    'test/e2e/enterprise-evidence-acceptance/v1.spec.ts',
    'test/e2e/enterprise-local-shares/shares.spec.ts',
    'test/e2e/enterprise-evidence-followup/security.spec.ts',
    'test/support/enterprise-evidence-acceptance-playwright.config.ts',
    'test/support/enterprise-local-share-playwright.config.ts',
    'test/support/enterprise-evidence-security-playwright.config.ts',
    'output/token-supply-chain-final-quality-20261013/fixture-stage.config.ts',
    'output/token-supply-chain-final-quality-20261013/fixture-stage-runner.mjs',
    'output/token-supply-chain-final-quality-20261013/fixture-server-entry.ts',
], cwd=root)
if result.returncode != 0: raise SystemExit(result.returncode)
results = []
for name, command in checks:
    result = subprocess.run([sys.executable, '-X', 'utf8', str(runner), name, command], cwd=root)
    results.append({'name': name, 'exitCode': result.returncode})
    print(json.dumps(results[-1]), flush=True)
raise SystemExit(0 if all(row['exitCode'] == 0 for row in results) else 1)
