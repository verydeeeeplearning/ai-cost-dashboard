"""기존 전체 보존 범위와 승인된 120GB 상한으로 UI/UX 명령을 직렬 실행합니다."""
from pathlib import Path
import contextlib
import hashlib
import io
import json
import runpy
import sys

ROOT = Path(__file__).resolve().parents[6]
OUT = Path(__file__).resolve().parent
name, *args = sys.argv[1:]
saved_argv = sys.argv
try:
    sys.argv = ['run.py', 'measure']
    with contextlib.redirect_stdout(io.StringIO()):
        inherited = runpy.run_path(str(ROOT / 'output/enterprise-decision-implementation-20261010/run.py'))
finally:
    sys.argv = saved_argv
g = inherited['g']
assert g.cap == 120_000_000_000 and g.min_free == 16 * 1024**3
g.roots.append(ROOT / 'output/token-supply-chain-final-quality-20261013')
g.roots.append(OUT)
unique = sorted(set(p.absolute() for p in g.roots), key=lambda p: (len(p.parts), str(p).casefold()))
g.roots = []
for path in unique:
    if not any(path == parent or parent in path.parents for parent in g.roots):
        g.roots.append(path)
reservation = 352 * 1024**2
if name == 'serve-uiux':
    reservation = 1024**3
elif args and args[0] == 'test:coverage':
    reservation = 768 * 1024**2
elif args and args[0] == 'build':
    raise RuntimeError('build는 설정 보존을 포함한 기존 전체 품질 adapter로 실행합니다.')
if name == 'measure':
    receipt = g.guard(reservation)
    target = OUT / ('measure-' + g.run_id + '.json')
    with target.open('x', encoding='utf-8') as f:
        json.dump(receipt, f, ensure_ascii=False, indent=2)
    print(json.dumps({k:v for k,v in receipt.items() if k != 'roots'}, ensure_ascii=True))
else:
    if (not args and name != 'serve-uiux') or any(c not in 'abcdefghijklmnopqrstuvwxyz0123456789-_' for c in name):
        raise RuntimeError('명령과 안전한 실행 이름이 필요합니다.')
    g.guard(reservation)
    g.report = OUT / ('run-' + g.run_id)
    g.report.mkdir(exist_ok=False)
    owned_manifest = OUT / 'owned-source-files.json'
    if owned_manifest.exists():
        names = json.loads(owned_manifest.read_text(encoding='utf-8'))
        source_records = []
        for relative in names:
            source = (ROOT / relative).resolve()
            if not source.is_relative_to(ROOT.resolve()) or not source.is_file():
                raise RuntimeError('소유 소스 명세의 파일 범위가 다릅니다.')
            data = source.read_bytes()
            source_records.append({'path': relative, 'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data)})
        with (g.report / 'source-manifest.json').open('x', encoding='utf-8') as f:
            json.dump({'scope': 'uiux-owned-source-at-command-start', 'files': source_records}, f, ensure_ascii=False, indent=2)
    print('OUTPUT', g.report, flush=True)
    if name == 'serve-uiux':
        helpers = runpy.run_path(str(ROOT / 'output/token-supply-chain-final-quality-20261013/run.py'))
        preserved = g.report / 'preserved'
        snapshots = helpers['capture'](['tsconfig.json', 'next-env.d.ts'], preserved)
        try:
            code = g.execute(name, ['exec', 'tsx', 'test/support/uiux-next-entry.ts'], reservation, {
                'DATABASE_URL': '', 'DATABASE_URL_UNPOOLED': '', 'CLERK_SECRET_KEY': '',
                'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY': '', 'VERCEL_OIDC_TOKEN': '',
                'NEXT_PUBLIC_CATALOG_MODE': 'bundled', 'NODE_ENV': 'development',
                'NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT': '3201',
                'ENTERPRISE_UIUX_NEXT_PREVIEW': 'true',
                'NODE_OPTIONS': '--max-old-space-size=6144',
            })
        finally:
            helpers['restore'](snapshots, preserved)
    else:
        code = g.execute(name, args, reservation, {'DATABASE_URL_UNPOOLED':'', 'NEXT_PUBLIC_CATALOG_MODE':'bundled'})
    result = json.loads((g.report / (name + '-result.json')).read_text(encoding='utf-8'))
    if result.get('guardStopped') or result.get('postflightError'):
        code = code or 1
    raise SystemExit(code)
