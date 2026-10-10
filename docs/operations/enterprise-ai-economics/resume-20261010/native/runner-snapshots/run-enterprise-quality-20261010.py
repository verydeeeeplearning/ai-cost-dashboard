from pathlib import Path
import importlib.util
import json
import sys
import uuid
import hashlib
import subprocess

root = Path(__file__).parent / 'enterprise-integration'
spec = importlib.util.spec_from_file_location('gates', root.parent / 'run-integration-final-gates.py')
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
g.root = root
g.cap = 8 * 1024**3
g.run_id = str(uuid.uuid4())
g.report = root / 'docs/operations/enterprise-ai-economics/resume-20261010/native' / ('quality-' + g.run_id)
receipt = root / 'docs/operations/enterprise-ai-economics/resume-20261010/native/storage-policy-1-result.json'
g.roots = [Path(row['root']) for row in json.loads(receipt.read_text())['postflight']['roots']]
g.roots += [root / 'output/playwright', root / '.omc/reviews']
g.report.mkdir(parents=True, exist_ok=False)
git = ['git', '-c', 'safe.directory=' + root.as_posix()]
source_paths = subprocess.check_output(git + ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'test', 'scripts', 'drizzle', 'package.json', 'pnpm-lock.yaml', 'next.config.ts', 'tsconfig.json', 'vitest.config.mts', 'playwright.config.ts'], cwd=root, text=True).splitlines()
manifest = [{'path': path, 'sha256': hashlib.sha256((root / path).read_bytes()).hexdigest()} for path in sorted(set(source_paths)) if (root / path).is_file()]
(g.report / 'source-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
(root.parent / 'enterprise-resume-quality-latest.txt').write_text(str(g.report), encoding='utf-8')
group = sys.argv[1]
print('OUTPUT', g.report, flush=True)
if group == 'cheap':
    results = []
    for name, args in [('type', ['typecheck']), ('lint', ['lint']), ('format', ['format:check']), ('architecture', ['lint:arch']), ('database', ['db:check']), ('static', ['check:static']), ('audit', ['audit', '--prod'])]:
        results.append({'name': name, 'exitCode': g.execute(name, args, 320 * 1024**2, {'DATABASE_URL_UNPOOLED': ''})})
    (g.report / 'summary.json').write_text(json.dumps(results, indent=2) + '\n')
    sys.exit(0 if all(result['exitCode'] == 0 for result in results) else 1)
if group == 'coverage':
    paths = ['output/playwright/phase7-backup.aicdb', 'output/playwright/phase7-backup-check.json', '.omc/reviews/phase2c-1-performance.json']
    originals = {path: (root / path).read_bytes() for path in paths if (root / path).exists()}
    try:
        code = g.execute('coverage', ['test:coverage', '--maxWorkers=2', '--reporter=default', '--reporter=json', '--outputFile=' + str(g.report / 'tests.json'), '--coverage.reportsDirectory=' + str(g.report / 'coverage'), '--coverage.reportOnFailure'], 768 * 1024**2, {'DATABASE_URL_UNPOOLED': '', 'V5_EVIDENCE_DIRECTORY': str(g.report / 'v5-restore')})
    finally:
        saved = g.report / 'generated-evidence'
        saved.mkdir(exist_ok=True)
        for path, before in originals.items():
            current = root / path
            if current.read_bytes() != before:
                (saved / current.name).write_bytes(current.read_bytes())
                (saved / ('before-' + current.name)).write_bytes(before)
                current.write_bytes(before)
    sys.exit(code)
if group == 'build':
    original = (root / 'tsconfig.json').read_bytes()
    try:
        code = g.execute('build', ['build', '--webpack'], 1024**3, {'DATABASE_URL_UNPOOLED': '', 'NODE_ENV': 'production', 'NEXT_DIST_DIR': '.data/enterprise-test-runs/' + g.run_id + '/build'})
    finally:
        generated = (root / 'tsconfig.json').read_bytes()
        if generated != original:
            (g.report / 'tsconfig-before.json').write_bytes(original)
            (g.report / 'tsconfig-generated.json').write_bytes(generated)
            (root / 'tsconfig.json').write_bytes(original)
    sys.exit(code)
raise RuntimeError('지원하지 않는 실행 묶음입니다.')
