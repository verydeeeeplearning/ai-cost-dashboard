from pathlib import Path
import importlib.util
import json
import sys
import uuid

root = Path(__file__).parent / 'enterprise-integration'
spec = importlib.util.spec_from_file_location('gates', root.parent / 'run-integration-final-gates.py')
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
g.root = root
# 2026-10-12 사용자가 전체 구현·검증의 저장 상한을 24GiB로 승인했습니다.
g.cap = 24 * 1024**3
g.run_id = str(uuid.uuid4())
g.report = root / 'docs/operations/enterprise-ai-economics/resume-20261010/native'
live = root.parent / 'enterprise-ui-v6v7/output/enterprise-ui-v6v7/user-preview/canonical-ready-2c6a19d2-3b4a-49b3-b811-38687dfaf7d2/launch-plan.json'
paths = json.loads(live.read_text(encoding='utf-8'))['roots']
paths += json.loads((root.parent / 'integration-preview-guard-verdict-20261009.json').read_text(encoding='utf-8'))['normativeRootsForNextPreview']
paths += [str(root / 'docs/operations/enterprise-ai-economics' / name / 'native') for name in ['canonical-ui-assembly', 'provider-offerings-common', 'legacy-service-bridge', 'provider-input-consumers', 'canonical-bridge-seed']]
paths += [str(g.report)]
paths += [str(root.parent / 'enterprise-shared-guard-20261010')]
paths += [str(root / 'output/playwright'), str(root / '.omc/reviews')]
unique = sorted(set(Path(p).absolute() for p in paths), key=lambda p: (len(p.parts), str(p).lower()))
g.roots = []
for path in unique:
    if not any(path == parent or parent in path.parents for parent in g.roots):
        g.roots.append(path)

name = sys.argv[1]
if name == 'measure':
    print(json.dumps(g.guard(320 * 1024**2), indent=2))
else:
    if len(sys.argv) < 3:
        raise SystemExit('명령이 필요합니다.')
    g.guard(320 * 1024**2)
    g.report.mkdir(parents=True, exist_ok=True)
    raise SystemExit(g.execute(name, sys.argv[2:], 320 * 1024**2, {'DATABASE_URL_UNPOOLED': ''}))
