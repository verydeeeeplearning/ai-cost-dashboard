"""기존 전량 합산과 병렬 합산의 값·링크 거부 계약을 실제 보존 입력으로 대조합니다."""
from pathlib import Path
from unittest.mock import patch
import ast
import importlib.util
import json
import os
import subprocess
import uuid

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
spec = importlib.util.spec_from_file_location('pipeline_quality', HERE / 'run.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
prior = subprocess.run(['git', '-c', 'safe.directory=' + ROOT.as_posix(), 'show',
    '721ad038:output/reference-data-pipeline-p05-20261017/run.py'],
    cwd=ROOT, capture_output=True, check=True, encoding='utf-8').stdout
function = next(node for node in ast.parse(prior).body
    if isinstance(node, ast.FunctionDef) and node.name == 'union_bytes')
old_globals = dict(vars(module))
exec(compile(ast.Module(body=[function], type_ignores=[]), '<721ad038-union-bytes>', 'exec'), old_globals)
original_roots, original_links = module.global_roots, module.approved_links
results = []

def configure(roots, links):
    module.global_roots = roots
    module.approved_links = links
    old_globals.update(global_roots=roots, approved_links=links)

def compare(name, roots, links):
    configure(roots, links)
    old, new = old_globals['union_bytes'](), module.union_bytes()
    assert {k: v for k, v in old.items() if k != 'seconds'} == {k: v for k, v in new.items() if k != 'seconds'}
    results.append({'case': name, 'bytes': new['totalBytes'], 'passed': True,
        'oldSeconds': old['seconds'], 'newSeconds': new['seconds']})
    return new

def rejected(name, roots, links):
    configure(roots, links)
    for counter in [old_globals['union_bytes'], module.union_bytes]:
        try:
            counter()
        except RuntimeError:
            pass
        else:
            raise AssertionError(name + ': 보호 조건이 거부하지 않았습니다.')
    results.append({'case': name, 'passed': True})

try:
    links = {k: dict(v) for k, v in original_links.items()}
    paths = [Path(v['path']) for v in links.values()]
    sample = HERE / 'e2e-driver-preimages-7b7649dc-3569-4880-a5fd-c44f08815c8f'
    compare('regular-files-and-all-15-preserved-links', [sample, *paths], links)
    compare('missing-path-has-zero-bytes', [HERE / ('absent-' + str(uuid.uuid4()))], {})
    changed = {k: dict(v) for k, v in links.items()}
    first = next(iter(changed))
    changed.pop(first)
    rejected('unregistered-link-rejected', paths, changed)
    for field, value in [('target', 'unapproved-target'), ('tag', 0), ('bytes', -1)]:
        changed = {k: dict(v) for k, v in links.items()}
        changed[first][field] = value
        rejected('changed-link-' + field + '-rejected', paths, changed)
    rejected('missing-preserved-link-rejected', paths[1:], links)
    workspaces = [ROOT / '.data/enterprise-test-runs' / run / 'build-workspace'
        for run in ['3d215996-4b68-465c-9f4a-da69e2737d63', 'a1054d6a-2631-4c7b-8a66-9fe9bed82f0c']]
    hardlinks = [workspace / 'src/.design-autopilot/project/acceptance.json' for workspace in workspaces]
    assert os.path.samefile(*hardlinks), '실제 보존된 hardlink 쌍이 필요합니다.'
    value = compare('same-inode-counts-both-logical-paths', hardlinks, {})
    assert value['totalBytes'] == sum(p.stat().st_size for p in hardlinks)
    configure([sample], {})
    with patch.object(module.os, 'scandir', side_effect=PermissionError('synthetic read error')):
        try:
            module.union_bytes()
        except PermissionError:
            results.append({'case': 'read-error-rejected', 'passed': True})
        else:
            raise AssertionError('읽기 오류를 무시했습니다.')
finally:
    module.global_roots, module.approved_links = original_roots, original_links
assert module.g.cap == 128_000_000_000 and module.g.min_free == 16 * 1024**3
for name in ['docs/operations/customer-presentation-scenarios/remediation-20261017',
        'docs/operations/customer-presentation-scenarios/verification-20261016',
        'docs/operations/vercel-build-20261017']:
    path = ROOT / name
    assert any(path == parent or parent in path.parents for parent in module.global_roots)
results.append({'case': 'new-common-qa-records-included', 'passed': True})
with patch.dict(module.os.environ, {'Path': 'synthetic-path', 'APPDATA': 'synthetic-app',
        'DATABASE_URL': 'synthetic-secret', 'CLERK_SECRET_KEY': 'synthetic-secret'}, clear=True):
    module.isolate_environment()
    assert {k.upper(): v for k, v in module.os.environ.items()} == {'PATH': 'synthetic-path', 'APPDATA': 'synthetic-app',
        'UV_THREADPOOL_SIZE': '32'}
    results.append({'case': 'child-environment-allows-os-values-only', 'passed': True})
output = HERE / ('guard-counter-self-check-' + str(uuid.uuid4()) + '.json')
record = {'baselineCommit': '721ad038', 'results': results, 'maximumBytes': module.g.cap,
    'minimumFreeBytes': module.g.min_free, 'logicalPathAccounting': True,
    'existingArtifactsChanged': False, 'newLinksCreated': False, 'linksFollowed': False}
with output.open('x', encoding='utf-8', newline='\n') as stream:
    stream.write(json.dumps(record, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'output': str(output), 'passed': len(results), 'maximumBytes': module.g.cap}))
