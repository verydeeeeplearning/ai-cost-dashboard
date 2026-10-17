from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib.util
import json
import os
import shutil
import stat
import subprocess
import sys
import uuid
import time

root = Path(__file__).resolve().parents[2]
base = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('existing_quality_gates', root.parent / 'run-integration-final-gates.py')
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
g.root = root
# 2026-10-17 사용자 승인: 로컬 QA 합계만 128GB로 변경합니다.
g.cap = 128_000_000_000
g.run_id = os.environ.get('REFERENCE_PIPELINE_QA_ID') or str(uuid.uuid4())
g.report = base / 'quality' / g.run_id
survey = root / 'docs/operations/customer-presentation-scenarios/verification-20261016/storage-union-edc71579-2f04-41c7-9b77-b262143c01e9.json'
declared = [Path(p['root']).absolute() for p in json.loads(survey.read_text(encoding='utf-8'))['roots']]
declared.extend([base, root / 'docs/operations/reference-data-pipeline-p05-20261017', root / '.data/reference-data'])
declared.extend(root / name for name in [
    'docs/operations/customer-presentation-scenarios/remediation-20261017',
    'docs/operations/customer-presentation-scenarios/verification-20261016',
    'docs/operations/vercel-build-20261017'])
g.roots = []
for path in sorted(set(declared), key=lambda p: (len(p.parts), str(p).casefold())):
    if not any(path == parent or parent in path.parents for parent in g.roots):
        g.roots.append(path)
assert all(any(path == parent or parent in path.parents for parent in g.roots) for path in declared)
assert g.cap == 128_000_000_000 and g.min_free == 16 * 1024**3

# 이전 파이프라인의 실제 strict guard 범위를 그대로 유지합니다.
# 전체 보존 영역은 추가 계측하되, 격리해 둔 기존 연결을 이동하거나 따라가지 않습니다.
strict_record = root / 'output/reference-data-pipeline-20261015/quality/9793763a-bce7-4081-bca7-35816cb201a6/source-review-final-start.json'
strict_roots = [Path(p['root']) for p in json.loads(strict_record.read_text(encoding='utf-8'))['preflight']['roots']]
strict_roots.extend([base, root / 'docs/operations/reference-data-pipeline-p05-20261017'])
global_roots = g.roots
g.roots = []
for p in sorted(set(strict_roots), key=lambda p: (len(p.parts), str(p).casefold())):
    if not any(p == parent or parent in p.parents for parent in g.roots):
        g.roots.append(p)
original_guard = g.guard
inventory_path = base / 'link-inventory-c62ac905-847b-4b12-9b88-f32284d64228.json'
approved_links = {os.path.normcase(p['path']): p for p in json.loads(inventory_path.read_text(encoding='utf-8'))['links']}
assert len(approved_links) == 15

def union_bytes():
    started = time.monotonic()
    seen_links = set()
    counts = [0] * len(global_roots)

    def scan(item):
        index, path = item
        count = 0
        links = set()
        directories = []

        def inspect(path, info):
            nonlocal count
            tag = getattr(info, 'st_reparse_tag', 0)
            if stat.S_ISLNK(info.st_mode) or tag in [0xA000000C, 0xA0000003]:
                key = os.path.normcase(str(path))
                system = Path(chr(92) * 2 + '?' + chr(92) + str(path.absolute()))
                prior = approved_links.get(key)
                if prior is None or prior['target'] != os.readlink(system) or prior['tag'] != tag or prior['bytes'] != info.st_size:
                    raise RuntimeError('TEST_STORAGE_LINK: 등록하지 않은 보존 영역 연결: ' + str(path))
                links.add(key)
                count += info.st_size
            elif stat.S_ISDIR(info.st_mode):
                directories.append((index, path))
            else:
                count += info.st_size

        system = Path(chr(92) * 2 + '?' + chr(92) + str(path.absolute()))
        try:
            info = os.lstat(system)
        except FileNotFoundError:
            return index, count, links, directories
        inspect(path, info)
        if directories:
            directories.clear()
            with os.scandir(system) as entries:
                for entry in entries:
                    try:
                        info = entry.stat(follow_symlinks=False)
                    except FileNotFoundError:
                        continue
                    inspect(path / entry.name, info)
        return index, count, links, directories

    pending = list(enumerate(global_roots))
    # 경로별 논리 크기를 모두 읽으며 inode 중복 제거와 링크 탐색은 하지 않습니다.
    with ThreadPoolExecutor(max_workers=16) as pool:
        while pending:
            batch = pending[-16:]
            del pending[-16:]
            for index, count, links, directories in pool.map(scan, batch):
                counts[index] += count
                seen_links.update(links)
                pending.extend(directories)
    if seen_links != set(approved_links):
        raise RuntimeError('보존한 연결 목록이 바뀌었습니다.')
    items = [{'root': str(path), 'bytes': count} for path, count in zip(global_roots, counts)]
    return {'roots': items, 'totalBytes': sum(counts), 'preservedReadOnlyLinks': len(seen_links),
            'linksFollowed': False, 'seconds': time.monotonic() - started}

def guard(reservation=0):
    strict = original_guard(reservation)
    union = union_bytes()
    free = shutil.disk_usage(root).free
    result = {**strict, **union, 'strictFixtureGuard': strict, 'reservationBytes': reservation,
              'maxTotalBytes': g.cap, 'freeBytes': free, 'minFreeBytes': g.min_free,
              'preservedLinkInventory': inventory_path.as_posix()}
    if union['totalBytes'] + reservation > g.cap:
        raise RuntimeError('TEST_STORAGE_TOTAL: ' + json.dumps(result))
    if free < g.min_free:
        raise RuntimeError('TEST_STORAGE_FREE: ' + json.dumps(result))
    return result

g.guard = guard


def isolate_environment():
    allowed = {'PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'USERPROFILE',
               'HOME', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH', 'NUMBER_OF_PROCESSORS'}
    for key in list(os.environ):
        if key.upper() not in allowed:
            os.environ.pop(key)
    os.environ['UV_THREADPOOL_SIZE'] = '32'

def save(path, value):
    path.write_bytes((json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))

def source():
    result = subprocess.run(['rg', '--files', '--hidden', 'src', 'test', 'scripts', 'api', 'drizzle'],
                            cwd=root, text=True, encoding='utf-8', capture_output=True, check=True)
    names = [p.replace('\\', '/') for p in result.stdout.splitlines() if not Path(p).name.startswith('.env')]
    names += ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'next-env.d.ts', 'next.config.ts',
              'vitest.config.mts', 'playwright.config.ts', 'playwright.platform.config.ts',
              '.prettierignore', '.prettierrc.json']
    return {n: hashlib.sha256((root / n).read_bytes()).hexdigest() for n in sorted(set(names)) if (root / n).is_file()}

def main():
    name, *args = sys.argv[1:]
    isolate_environment()
    if name == 'self-check':
        assert any(path == root / 'output' for path in global_roots)
        assert any(path == root / '.data/enterprise-test-runs' for path in g.roots)
        print(json.dumps({'sameGuard': 'run-integration-final-gates.py', 'cap': g.cap, 'minimumFree': g.min_free,
                          'normativeRootsCovered': len(declared), 'deduplicatedGlobalRoots': len(global_roots),
                          'strictRoots': len(g.roots), 'preservedReadOnlyLinks': len(approved_links),
                          'sourceFiles': len(source()), 'cleanup': False}))
        raise SystemExit(0)
    g.report.mkdir(parents=True, exist_ok=False)
    env = {'DATABASE_URL': '', 'DATABASE_URL_UNPOOLED': '', 'CLERK_SECRET_KEY': '',
           'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY': '', 'VERCEL_OIDC_TOKEN': ''}
    if name == 'contracts':
        args = ['exec', 'vitest', 'run',
                'test/integration/db/enterprise/observation-commercial-coverage.test.ts',
                'test/integration/http/enterprise/decision-derived-csv.test.ts',
                '--maxWorkers=1', '--reporter=default', '--reporter=json', '--outputFile=' + str(g.report / 'vitest.json')]
    elif name == 'coverage':
        args = ['test:coverage', '--maxWorkers=1', '--reporter=default', '--reporter=json',
                '--outputFile=' + str(g.report / 'vitest.json'), '--coverage.reportsDirectory=' + str(g.report / 'coverage')]
    elif name == 'build':
        args = ['build', '--webpack']
        env.update(NEXT_DIST_DIR='.data/enterprise-test-runs/' + g.run_id + '/build', NODE_ENV='production', NEXT_PUBLIC_CATALOG_MODE='bundled')
    elif name == 'platform':
        args = ['test:e2e:platform', '--output=' + str(g.report / 'platform')]
    settings = {p: (root / p).read_bytes() for p in ['tsconfig.json', 'next-env.d.ts']} if name == 'build' else {}
    before = source()
    save(g.report / 'source-before.json', before)
    for p, data in settings.items():
        (g.report / (p + '.before')).write_bytes(data)
    print(json.dumps({'runId': g.run_id, 'name': name, 'report': g.report.as_posix()}, ensure_ascii=False), flush=True)
    try:
        code = g.execute(name, args, 1024**3 if name in ['build', 'e2e'] else 512 * 1024**2, env)
    finally:
        for p, data in settings.items():
            (g.report / (p + '.generated')).write_bytes((root / p).read_bytes())
            (root / p).write_bytes(data)
        after = source()
        changed = [p for p in sorted(before.keys() | after.keys()) if before.get(p) != after.get(p)]
        save(g.report / 'source-check.json', {'changed': changed, 'unchanged': not changed, 'files': after})
    record = json.loads((g.report / (name + '-result.json')).read_text(encoding='utf-8'))
    raise SystemExit(code or int(bool(changed or record.get('guardStopped') or record.get('postflightError'))))


if __name__ == "__main__":
    main()
