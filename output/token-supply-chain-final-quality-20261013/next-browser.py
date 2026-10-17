from pathlib import Path
import contextlib
import io
import runpy
import sys

root = Path(__file__).resolve().parents[2]
saved_argv = sys.argv
try:
    sys.argv = ['run.py', 'measure']
    with contextlib.redirect_stdout(io.StringIO()):
        inherited = runpy.run_path(str(root / 'output/enterprise-decision-implementation-20261010/run.py'))
finally:
    sys.argv = saved_argv

g = inherited['g']
helpers = runpy.run_path(str(Path(__file__).with_name('run.py')))
name = 'tsc-next-browser-02'
reservation = 1024**3
if g.cap != 32 * 1024**3 or g.min_free != 16 * 1024**3:
    raise RuntimeError('승인된 32GiB 상한과 최소 여유16GiB가 필요합니다.')
if any((g.report / (name + suffix)).exists() for suffix in ['-start.json', '-result.json', '.log']):
    raise RuntimeError('기존 브라우저 실행 증거는 덮어쓰지 않습니다.')
g.guard(reservation)
preserved = g.report / (name + '-preserved-' + g.run_id)
preserved.mkdir(parents=True, exist_ok=False)
snapshots = helpers['capture'](['tsconfig.json', 'next-env.d.ts'], preserved)
helpers['save_json'](preserved / 'parent.json', {
    'runId': g.run_id, 'name': name, 'actualClerkAuthentication': False,
    'realCustomerIntegration': False, 'configurationRestoration': 'exact-original-bytes',
})
print('PARENT', g.run_id, flush=True)
try:
    code = g.execute(name, ['exec', 'tsx', 'output/token-supply-chain-next-20261013/entry.ts'], reservation, {
        'DATABASE_URL': '', 'DATABASE_URL_UNPOOLED': '', 'CLERK_SECRET_KEY': '',
        'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY': '', 'VERCEL_OIDC_TOKEN': '',
        'NEXT_PUBLIC_CATALOG_MODE': 'bundled', 'NODE_ENV': 'development',
        'ENTERPRISE_TOKEN_SUPPLY_CHAIN_NEXT_PREVIEW': 'true',
        'NODE_OPTIONS': '--max-old-space-size=6144',
    })
finally:
    helpers['restore'](snapshots, preserved)
g.guard()
raise SystemExit(code)
