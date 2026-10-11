from pathlib import Path
import json, subprocess, sys

root = Path.cwd()
git = ['git', '-c', f'safe.directory={root.as_posix()}', '-c', 'core.safecrlf=false']
sources = sorted(set(subprocess.check_output(git + ['diff', '--name-only', '--', 'src', 'test', 'drizzle']).decode().splitlines() + subprocess.check_output(git + ['ls-files', '--others', '--exclude-standard', '--', 'src', 'test', 'drizzle']).decode().splitlines()))
Path('output/enterprise-decision-implementation-20261010/decision-next-sources.json').write_text(json.dumps(sources, indent=2), encoding='utf8')
mode, name = sys.argv[1:]
ts = [p for p in sources if p.endswith(('.ts', '.tsx'))]
if mode == 'format-write': args = ['exec', 'prettier', '--write', *ts, 'drizzle/meta/_journal.json']
elif mode == 'format': args = ['exec', 'prettier', '--check', *[p for p in sources if p.endswith(('.ts', '.tsx', '.json'))]]
elif mode == 'lint': args = ['exec', 'eslint', '--max-warnings=0', *ts]
elif mode == 'tests':
    tests = sorted(set([p for p in sources if '.test.' in p] + [
        'test/integration/http/enterprise/investment-authorization-api.test.ts',
        'test/integration/http/enterprise/investment-baseline-mapping-api.test.ts',
        'test/integration/http/enterprise/decision-review-requests.test.ts',
        'test/integration/application/enterprise/decision-portfolio-workflow-view.test.ts',
        'test/integration/application/enterprise/decision-portfolio-view.test.ts',
        'test/integration/db/enterprise/decision-workflow-storage.test.ts',
        'test/integration/db/enterprise/observation-workflows.test.ts',
        'test/integration/http/enterprise-observations.test.ts',
        'test/unit/infrastructure/persistence/decision-workflow-schema.test.ts',
        'test/unit/infrastructure/enterprise/observation-parser.test.ts',
        'test/unit/presentation/enterprise/decision-workspace-client.test.tsx',
        'test/unit/presentation/enterprise/decision-workspace-page.test.tsx',
        'test/unit/presentation/enterprise/decision-workspace-record.test.tsx',
        'test/unit/presentation/enterprise/decision-workspace-review-requests.test.tsx',
        'test/unit/presentation/enterprise/decision-portfolio-client.test.tsx',
    ]))
    Path('output/enterprise-decision-implementation-20261010/decision-next-tests.json').write_text(json.dumps(tests, indent=2), encoding='utf8')
    args = ['exec', 'vitest', 'run', *tests, '--maxWorkers=1', '--no-file-parallelism', '--reporter=default', '--reporter=json', '--outputFile=docs/operations/enterprise-decision-workflow/implementation-20261010/native/' + name + '-tests.json']
else: raise ValueError(mode)
raise SystemExit(subprocess.call([sys.executable, '-X', 'utf8', 'output/enterprise-decision-implementation-20261010/run.py', name, *args]))
