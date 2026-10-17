"""Format only the explicitly owned UIX files, retaining pre-format content hashes."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import uuid

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
files = set()
existing = HERE / 'owned-source-files.json'
if existing.exists():
    files.update(json.loads(existing.read_text(encoding='utf-8')))
repair_snapshot = HERE / 'regression-repair-before.json'
if repair_snapshot.exists():
    for row in json.loads(repair_snapshot.read_text(encoding='utf-8'))['files']:
        if hashlib.sha256((ROOT / row['path']).read_bytes()).hexdigest() != row['sha256']:
            files.add(row['path'])
for name in ['test/e2e/enterprise-ui-v6v7/current-ui-flows.ts',
             'test/unit/infrastructure/enterprise-ui-runtime-paths.test.ts',
             'src/presentation/components/experiments-screen.module.css']:
    if (ROOT / name).is_file():
        files.add(name)
for name in ['ui-owned-files.json', 'investment-owned-files.json']:
    files.update(json.loads((HERE / name).read_text(encoding='utf-8')))
files.update('''src/application/enterprise/dtos/decision-evaluation-options.ts
test/e2e/enterprise-ui/followup.spec.ts
test/e2e/enterprise-evidence-acceptance/v1.spec.ts
playwright.config.ts
src/infrastructure/persistence/enterprise-document-registry.ts
test/unit/infrastructure/enterprise-document-registry.test.ts
test/integration/db/enterprise/v5-format-reader-matrix.test.ts
test/unit/infrastructure/db/supply-chain-fixed-proof-snapshot.test.ts
test/unit/application/enterprise/decision-review-view.test.ts
test/unit/application/enterprise/review-work-items.test.ts
test/unit/support/enterprise-test-storage-byte-count.test.ts
src/application/enterprise/dtos/server-readable-state.ts
src/presentation/enterprise/server-readable-state.tsx
src/presentation/enterprise/investment-fields-editor.tsx
src/presentation/components/app-shell.module.css
src/application/enterprise/use-cases/read-decision-evaluation-options.ts
src/application/enterprise/ports/enterprise-evaluation-repository.ts
src/application/enterprise/ports/enterprise-unit-of-work.ts
src/infrastructure/db/repositories/enterprise-evaluation-repository.ts
src/infrastructure/db/enterprise-unit-of-work.ts
src/infrastructure/http/routes/enterprise-decision-evaluation-options-api.ts
src/infrastructure/http/routes/enterprise-composition.ts
src/infrastructure/api-client/enterprise-decision-api-client.ts
src/app/api/organizations/[organizationId]/enterprise/decision-cases/[caseId]/evaluation-options/route.ts
src/application/enterprise/dtos/decision-portfolio.ts
src/application/enterprise/use-cases/read-decision-portfolio.ts
src/application/enterprise/use-cases/investments.ts
src/application/enterprise/dtos/portfolio-choice-display.ts
src/application/enterprise/mappers/portfolio-choice-display.ts
src/app/enterprise/decision-supply-chain-comparison.tsx
src/app/enterprise/server-workspace-client.tsx
src/app/enterprise/server/server-navigation-guard.tsx
test/unit/presentation/enterprise/server-navigation-guard.test.tsx
test/unit/presentation/enterprise/server-investment-preview-invalidation.test.tsx
test/unit/presentation/enterprise/server-readable-states.test.tsx
test/unit/presentation/enterprise/decision-supply-chain-comparison.test.tsx
test/unit/application/enterprise/decision-evaluation-options.test.ts
test/unit/infrastructure/api-client/decision-evaluation-options-api-client.test.ts
test/integration/db/enterprise/decision-evaluation-options.test.ts
test/integration/http/enterprise/decision-evaluation-options-api.test.ts
test/integration/application/enterprise/decision-portfolio-view.test.ts
test/support/project-http.ts
test/support/token-supply-chain-demo-journey.ts
test/support/uiux-next-entry.ts
test/support/uiux-next-server.ts
test/support/uiux-playwright.config.ts
test/support/uiux-warmup.ts
test/e2e/uiux/integration.spec.ts
test/e2e/uiux/visual.spec.ts
test/e2e/uiux/native-zoom.spec.ts
test/e2e/uiux/recovery.spec.ts
test/e2e/uiux/hostile.spec.ts
test/e2e/uiux/names.spec.ts
test/e2e/uiux/mixed-format.spec.ts
test/e2e/uiux/finish-capture.spec.ts
test/e2e/uiux/mobile-target.spec.ts
test/support/uiux-hostile-fixture.ts
test/support/decision-workspace-screen.ts
test/support/enterprise-test-storage-budget.mjs'''.splitlines())
files = sorted(files)
assert all((ROOT / name).is_file() for name in files)
out = HERE / ('format-' + str(uuid.uuid4()))
out.mkdir()
before = {}
for name in files:
    data = (ROOT / name).read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    before[name] = digest
    copy = HERE / (digest + '.format-before')
    if not copy.exists():
        copy.write_bytes(data)
(HERE / 'owned-source-files.json').write_text(json.dumps(files, indent=2), encoding='utf-8')
result = subprocess.run([sys.executable, str(HERE / 'run.py'), 'format-owned', 'exec', 'node', str(HERE / 'format-owned.mjs')], cwd=ROOT)
after = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in files}
(out / 'result.json').write_text(json.dumps({'exitCode': result.returncode, 'before': before, 'after': after}, indent=2), encoding='utf-8')
raise SystemExit(result.returncode)
