from pathlib import Path
import argparse
import contextlib
import hashlib
import io
import json
import runpy
import sys

ROOT = Path(__file__).resolve().parents[2]
ADAPTER = Path(__file__).resolve().parent
FIXED_COVERAGE = [
    'output/playwright/phase7-backup.aicdb',
    'output/playwright/phase7-backup-check.json',
    '.omc/reviews/phase2c-1-performance.json',
]


def digest(value):
    return hashlib.sha256(value).hexdigest()


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as stream:
        stream.write(data)


def save_json(path, value):
    save(path, (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))


def fixed_path(relative):
    path = ROOT / relative
    if not path.resolve().is_relative_to(ROOT.resolve()):
        raise RuntimeError('보존 대상이 workspace 밖입니다.')
    if any(parent.is_symlink() for parent in [path, *path.parents] if parent != ROOT.parent):
        raise RuntimeError('보존 대상의 링크는 변경하지 않습니다.')
    return path


def capture(paths, directory):
    snapshots = []
    for index, relative in enumerate(paths):
        path = fixed_path(relative)
        before = path.read_bytes() if path.exists() else None
        name = f'{index}-{path.name}'
        if before is not None:
            save(directory / ('before-' + name), before)
        snapshots.append((relative, path, before, name))
    return snapshots


def restore(snapshots, directory):
    records = []
    for relative, path, before, name in snapshots:
        fixed_path(relative)
        generated = path.read_bytes() if path.exists() else None
        if generated is not None:
            save(directory / ('after-' + name), generated)
        changed = generated != before
        if changed:
            if before is None:
                # 실행 전에 없던 정확한 파일만 새 보존본을 만든 뒤 정리합니다.
                if generated is not None:
                    path.unlink()
            else:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(before)
        restored = path.read_bytes() if path.exists() else None
        if restored != before:
            raise RuntimeError('기존 산출물의 원본 복원이 다릅니다.')
        records.append({
            'path': relative, 'existedBefore': before is not None,
            'beforeHash': None if before is None else digest(before),
            'afterHash': None if generated is None else digest(generated),
            'restoredHash': None if restored is None else digest(restored),
            'changed': changed, 'createdFileRemoved': before is None and generated is not None,
        })
    save_json(directory / 'preservation.json', records)


def read_build_record(value):
    record_path = Path(value).resolve()
    if not record_path.is_relative_to((ADAPTER / 'native').resolve()) or record_path.name != 'build-ready.json':
        raise RuntimeError('이번 adapter의 성공한 build-ready.json만 재사용합니다.')
    record = json.loads(record_path.read_text(encoding='utf-8'))
    relative = record['distDir']
    parts = Path(relative).parts
    if (record.get('format') != 'token-supply-chain-final-build/1' or record.get('exitCode') != 0
            or record.get('catalogMode') != 'bundled' or len(parts) != 4
            or parts[:2] != ('.data', 'enterprise-test-runs') or parts[3] != 'build'
            or parts[2] != record['runId']):
        raise RuntimeError('현재 격리 build 계약이 다릅니다.')
    import uuid
    if str(uuid.UUID(record['runId'])) != record['runId']:
        raise RuntimeError('build run ID는 고유 UUID여야 합니다.')
    for name, expected in record['files'].items():
        if name not in ['BUILD_ID', 'prerender-manifest.json', 'build-manifest.json']:
            raise RuntimeError('build 대사 파일 범위가 다릅니다.')
        if digest(fixed_path(relative + '/' + name).read_bytes()) != expected:
            raise RuntimeError('성공 후 고정한 build 파일이 바뀌었습니다.')
    if set(record['files']) != {'BUILD_ID', 'prerender-manifest.json', 'build-manifest.json'}:
        raise RuntimeError('build 대사 파일이 누락됐습니다.')
    return record_path, record


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('stage', choices=['self-check', 'coverage', 'build', 'static', 'main-e2e', 'platform'])
    parser.add_argument('--build-record')
    options = parser.parse_args()
    if options.stage == 'main-e2e':
        parser.error('일반 서버 하나로 원 380개를 실행할 수 없습니다. 고유 port/output과 기존 시험 ID를 보존하는 fixture-suite-run.py run --build-record <성공한 build-ready.json>을 사용합니다.')
    if (options.stage in ['static', 'main-e2e']) != bool(options.build_record):
        parser.error('static/main-e2e만 --build-record가 필요합니다.')
    saved_argv = sys.argv
    try:
        sys.argv = ['run.py', 'measure']
        with contextlib.redirect_stdout(io.StringIO()):
            inherited = runpy.run_path(str(ROOT / 'output/enterprise-decision-implementation-20261010/run.py'))
    finally:
        sys.argv = saved_argv
    g = inherited['g']
    if g.cap != 120_000_000_000 or g.min_free != 16 * 1024**3:
        raise RuntimeError('현재 승인된 120GB/여유16GiB guard가 필요합니다.')
    g.report = ADAPTER / 'native' / g.run_id
    if not any(ADAPTER == path or path in ADAPTER.parents for path in g.roots):
        g.roots.append(ADAPTER)
    reservation = {'self-check': 352 * 1024**2, 'coverage': 768 * 1024**2, 'build': 1024**3,
                   'static': 352 * 1024**2, 'main-e2e': 352 * 1024**2, 'platform': 1024**3}[options.stage]
    g.guard(reservation)
    g.report.mkdir(parents=True, exist_ok=False)
    if options.stage == 'self-check':
        original = g.report / 'original.bin'
        missing = g.report / 'new.bin'
        save(original, b'original\x00\xff')
        snapshots = capture([str(path.relative_to(ROOT)) for path in [original, missing]], g.report / 'preserved')
        original.write_bytes(b'generated')
        save(missing, b'new-generated')
        restore(snapshots, g.report / 'preserved')
        assert original.read_bytes() == b'original\x00\xff' and not missing.exists()
        assert (g.report / 'preserved/after-1-new.bin').read_bytes() == b'new-generated'
        try:
            save(original, b'overwrite')
        except FileExistsError:
            pass
        else:
            raise RuntimeError('wx가 기존 파일을 허용했습니다.')
        original_runner = (ROOT / 'output/enterprise-decision-implementation-20261010/platform-runner.mjs').read_text(encoding='utf-8')
        platform_runner = (ADAPTER / 'platform-runner.mjs').read_text(encoding='utf-8')
        assert platform_runner == original_runner.replace('output/enterprise-decision-implementation-20261010/platform-isolated.config.ts',
                                                           'output/token-supply-chain-final-quality-20261013/platform-isolated.config.ts')
        assert "source.CLERK_SECRET_KEY.startsWith('sk_test_')" in platform_runner
        assert "source.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.startsWith('pk_test_')" in platform_runner
        assert "assert.equal(scrub('sk_test_redaction_oracle'), '[redacted-clerk-key]')" in platform_runner
        config = (ADAPTER / 'platform-isolated.config.ts').read_text(encoding='utf-8')
        assert 'reuseExistingServer: false' in config and '--max-connections 3' in config
        assert 'playwright.platform.config' in config and 'executablePath' in config
        save_json(g.report / 'self-check.json', {'originalRestored': True, 'newArtifactPreserved': True,
                                                'createdFileRemoved': True, 'overwriteRejected': True,
                                                'platformRunnerOnlyConfigPathChanged': True,
                                                'platformTestKeyAndRedactionGuardsRetained': True})
        g.guard()
        print('SELF_CHECK', g.report, flush=True)
        return 0
    env = {
        'DATABASE_URL': '', 'DATABASE_URL_UNPOOLED': '', 'CLERK_SECRET_KEY': '',
        'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY': '', 'CLERK_PUBLISHABLE_KEY': '',
        'CLERK_WEBHOOK_SIGNING_SECRET': '', 'VERCEL_OIDC_TOKEN': '',
        'NEXT_PUBLIC_CATALOG_MODE': 'bundled', 'PLATFORM_REQUIRED': '',
        'DECISION_HTTP_E2E': '0', 'ENTERPRISE_TOKEN_SUPPLY_CHAIN_NEXT_PREVIEW': 'false',
        'ENTERPRISE_DECISION_NEXT_PREVIEW': 'false',
    }
    build = None
    if options.build_record:
        record_path, build = read_build_record(options.build_record)
        env['NEXT_DIST_DIR'] = build['distDir']
        save_json(g.report / 'build-reference.json', {'record': str(record_path), **build})
    if options.stage == 'coverage':
        args = ['test:coverage', '--maxWorkers=2', '--reporter=default', '--reporter=json',
                '--outputFile=' + str(g.report / 'vitest.json'),
                '--coverage.reportsDirectory=' + str(g.report / 'coverage'), '--coverage.reportOnFailure']
        env['V5_EVIDENCE_DIRECTORY'] = str(g.report / 'v5-restore')
        paths = FIXED_COVERAGE
    elif options.stage == 'build':
        env.update(NODE_ENV='production', NEXT_DIST_DIR=f'.data/enterprise-test-runs/{g.run_id}/build')
        if fixed_path(env['NEXT_DIST_DIR']).exists():
            raise RuntimeError('기존 build 디렉터리는 덮어쓰지 않습니다.')
        args, paths = ['build', '--webpack'], ['tsconfig.json', 'next-env.d.ts']
    elif options.stage == 'static':
        args, paths = ['check:static'], []
    elif options.stage == 'platform':
        installed_chromium = Path('C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe')
        if not installed_chromium.is_file():
            raise RuntimeError('이미 설치된 검증용 Chromium이 필요합니다.')
        dist = f'.data/enterprise-test-runs/{g.run_id}/platform-build'
        report = ROOT / 'docs/operations/enterprise-decision-workflow/implementation-20261010/native' / ('platform-' + g.run_id)
        if fixed_path(dist).exists() or report.exists():
            raise RuntimeError('기존 플랫폼 빌드·증거는 덮어쓰지 않습니다.')
        env.update(PLAYWRIGHT_CHROMIUM_EXECUTABLE=str(installed_chromium),
                   NEXT_DIST_DIR=dist, TSC_FINAL_PLATFORM_DIST_DIR=dist)
        args, paths = ['exec', 'node', str(ADAPTER / 'platform-runner.mjs'), 'full'], ['tsconfig.json', 'next-env.d.ts']
    else:
        installed_chromium = Path('C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe')
        if not installed_chromium.is_file():
            raise RuntimeError('이미 설치된 검증용 Chromium이 필요합니다.')
        env['PLAYWRIGHT_CHROMIUM_EXECUTABLE'] = str(installed_chromium)
        env.update(NODE_ENV='production', TSC_FINAL_BUILD_DIR=build['distDir'],
                   TSC_FINAL_REPORT_DIR=str(g.report))
        args, paths = ['exec', 'playwright', 'test', '--config',
                       str(ADAPTER / 'main-e2e.config.ts')], []
    snapshots = capture(paths, g.report / 'preserved')
    save_json(g.report / 'adapter-start.json', {
        'runId': g.run_id, 'stage': options.stage, 'reservationBytes': reservation,
        'reservationArithmeticalOnly': True, 'fixedPaths': paths,
        'distDir': env.get('NEXT_DIST_DIR'), 'platformExecuted': False,
        'platformRequested': options.stage == 'platform',
        'actualClerkTestAuthenticationRequested': options.stage == 'platform',
        'realCustomerIntegration': False,
    })
    print('OUTPUT', g.report, flush=True)
    try:
        code = g.execute(options.stage, args, reservation, env)
    finally:
        restore(snapshots, g.report / 'preserved')
    result = json.loads((g.report / (options.stage + '-result.json')).read_text(encoding='utf-8'))
    if result.get('guardStopped') or result.get('postflightError'):
        code = code or 1
    if options.stage == 'build' and code == 0:
        record = {'format': 'token-supply-chain-final-build/1', 'runId': g.run_id,
                  'exitCode': code, 'catalogMode': 'bundled', 'distDir': env['NEXT_DIST_DIR'],
                  'files': {name: digest(fixed_path(env['NEXT_DIST_DIR'] + '/' + name).read_bytes())
                            for name in ['BUILD_ID', 'prerender-manifest.json', 'build-manifest.json']}}
        save_json(g.report / 'build-ready.json', record)
    g.guard()
    return code


if __name__ == '__main__':
    raise SystemExit(main())
