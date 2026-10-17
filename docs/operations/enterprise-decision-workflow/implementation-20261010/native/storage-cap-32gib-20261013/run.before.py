from pathlib import Path

import contextlib, io, json, runpy, sys



root = Path(__file__).resolve().parents[2]

name, *args = sys.argv[1:]

sys.argv = ['run-enterprise-resume-20261010.py', 'measure']

with contextlib.redirect_stdout(io.StringIO()):

    inherited = runpy.run_path(str(root.parent / 'run-enterprise-resume-20261010.py'))

g = inherited['g']

g.report = root / 'docs/operations/enterprise-decision-workflow/implementation-20261010/native'

g.roots.append(g.report)

g.roots.append(root / 'docs/operations/acp-ui-20261012')
g.roots.append(root / 'src/presentation/.design-autopilot')
g.roots.append(root / 'src/presentation/.impeccable')
g.roots.append(root / 'output/acp-break-ui-20261012')
g.roots.append(root / 'docs/operations/acp-analysis-20261012')

g.roots.append(root / '.data/integration-engine-archive')

g.roots.append(root / 'output/enterprise-decision-implementation-20261010/dwi24-schema-drift-01')

g.roots.append(root / 'output/enterprise-decision-implementation-20261010/dwi24-schema-drift-02')

g.roots.append(root / 'output/enterprise-decision-implementation-20261010/dwi24-schema-drift-03')

g.roots.append(root / 'output/enterprise-decision-implementation-20261010/dwi32-schema-drift-01')

if args == ['db:check']:

    drift = root / 'node_modules/.cache/drizzle-drift'

    if drift.exists() or not drift.resolve().is_relative_to(root.resolve()):

        raise RuntimeError('기존 또는 workspace 밖의 drift cache는 변경하지 않습니다.')

    g.roots.append(drift)

reservation = (320 + 32) * 1024**2

extra_env = {'DATABASE_URL_UNPOOLED': ''}

if args and args[0] == 'build':

    reservation = 1024**3

    extra_env.update({'NEXT_DIST_DIR': '.data/enterprise-test-runs/' + g.run_id + '/build', 'NODE_ENV': 'production', 'DATABASE_URL': '', 'CLERK_SECRET_KEY': '', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY': '', 'VERCEL_OIDC_TOKEN': ''})

if 'output/decision-next-20261012/entry.ts' in args:

    reservation = 1024**3

    extra_env.update({'ENTERPRISE_DECISION_NEXT_PREVIEW': 'true', 'NODE_ENV': 'development'})

if 'output/enterprise-decision-implementation-20261010/platform-runner.mjs' in args:

    reservation = 1024**3


if name == 'acp-analysis-next':
    reservation = 1024**3
    extra_env.update({'NEXT_DIST_DIR': '.data/enterprise-test-runs/' + g.run_id + '/analysis-next', 'NODE_ENV': 'development', 'NEXT_PUBLIC_CATALOG_MODE': 'bundled', 'DATABASE_URL': '', 'CLERK_SECRET_KEY': '', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY': '', 'VERCEL_OIDC_TOKEN': '', 'NODE_OPTIONS': '--max-old-space-size=6144'})

if name == 'measure':

    print(json.dumps(g.guard(reservation), ensure_ascii=False, indent=2))

else:

    g.report.mkdir(parents=True, exist_ok=True)

    raise SystemExit(g.execute(name, args, reservation, extra_env))

