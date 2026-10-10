from pathlib import Path
import datetime
import hashlib
import importlib.util
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
import urllib.error
import uuid

root = Path(__file__).parent / 'enterprise-integration'
spec = importlib.util.spec_from_file_location('gates', root.parent / 'run-integration-final-gates.py')
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
g.root = root
g.cap = 8 * 1024**3
receipt = root / 'docs/operations/enterprise-ai-economics/resume-20261010/native/bridge-native-1-result.json'
g.roots = [Path(row['root']) for row in json.loads(receipt.read_text())['postflight']['roots']]
g.roots.append(root.parent / 'enterprise-shared-guard-20261010')
g.roots += [root / 'output/playwright', root / '.omc/reviews']
run_id = str(uuid.uuid4())
output = root / '.data/enterprise-test-runs' / run_id
port = 3194
with socket.socket() as probe:
    probe.settimeout(1)
    if probe.connect_ex(('127.0.0.1', port)) == 0:
        raise RuntimeError('격리 시험 포트가 이미 사용 중입니다.')
before = g.guard((320 + 1024) * 1024**2)
output.mkdir(parents=True, exist_ok=False)
git = ['git', '-c', 'safe.directory=' + root.as_posix()]
paths = subprocess.check_output(git + ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'test', 'scripts', 'drizzle', 'package.json', 'pnpm-lock.yaml', 'next.config.ts', 'tsconfig.json'], cwd=root, text=True).splitlines()
manifest = [{ 'path': p, 'sha256': hashlib.sha256((root / p).read_bytes()).hexdigest() } for p in sorted(set(paths)) if (root / p).is_file()]
(output / 'source-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
original_tsconfig = (root / 'tsconfig.json').read_bytes()
(output / 'tsconfig-before.json').write_bytes(original_tsconfig)
env = os.environ.copy()
for key in list(env):
    if key.startswith('DATABASE_URL') or 'CLERK' in key or 'VERCEL' in key:
        env.pop(key)
for key in ['NEXT_HTTP', 'CANONICAL_BRIDGE', 'J01', 'PROVIDER_INPUTS']:
    env['ENTERPRISE_UI_' + key] = 'true'
for key in ['BILLING_SCOPE', 'TCA', 'SERVICE', 'MEASUREMENT', 'VALUE', 'REVENUE', 'RESOURCE', 'CONTRACT', 'PORTFOLIO', 'REVIEW_EXPORT', 'CUSTOMER_REVIEW']:
    env['ENTERPRISE_' + key + '_WRITES_ENABLED'] = 'true'
env.update(ENTERPRISE_UI_SERVER_PORT=str(port), NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT=str(port), ENTERPRISE_TEST_STORAGE_RUN_ID=run_id, ENTERPRISE_UI_OUTPUT_DIRECTORY=str(output), ENTERPRISE_UI_REPAIR_OUTPUT=str(output / 'browser-run'), NEXT_DIST_DIR=output.relative_to(root).as_posix() + '/next', NEXT_TELEMETRY_DISABLED='1')
record = {'runId': run_id, 'port': port, 'cwd': str(root), 'output': str(output), 'before': before, 'newRunCapBytes': 1024 * 1024**2, 'oldSessionGrowthBufferBytes': 320 * 1024**2, 'deleted': False}
(output / 'launch.json').write_text(json.dumps(record, indent=2), encoding='utf-8')
(root.parent / 'enterprise-resume-browser-latest.txt').write_text(str(output), encoding='utf-8')
flags = subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0
print('OUTPUT', output, flush=True)
server = browser = None
def budget():
    state = g.guard(320 * 1024**2)
    script = "import {enterpriseTestStorageBytes} from './test/support/enterprise-test-storage-budget.mjs'; console.log(await enterpriseTestStorageBytes(" + json.dumps(output.as_posix()) + "));"
    own = int(subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=root, text=True))
    if own > record['newRunCapBytes']:
        raise RuntimeError('새 실행의 1GiB 한도를 초과했습니다.')
    with (output / 'guard.jsonl').open('a', encoding='utf-8') as log:
        log.write(json.dumps({'utc': state['utc'], 'totalBytes': state['totalBytes'], 'ownBytes': own, 'freeBytes': state['freeBytes']}) + '\n')

try:
    with (output / 'server.log').open('w', encoding='utf-8') as log:
        server = subprocess.Popen(['node', '--import', 'tsx', 'test/support/enterprise-ui-canonical-next-entry.ts'], cwd=root, env=env, stdout=log, stderr=subprocess.STDOUT, creationflags=flags)
        record['serverPid'] = server.pid
        (output / 'launch.json').write_text(json.dumps(record, indent=2), encoding='utf-8')
        started = time.monotonic()
        while True:
            if server.poll() is not None:
                raise RuntimeError('격리 서버가 준비 전에 종료됐습니다.')
            budget()
            with socket.socket() as probe:
                probe.settimeout(1)
                if probe.connect_ex(('127.0.0.1', port)) == 0:
                    break
            if time.monotonic() - started > 180:
                raise RuntimeError('서버 준비 제한 시간을 초과했습니다.')
            time.sleep(5)
        command = ['node', str(g.pnpm), 'exec', 'playwright', 'test', '--config', 'test/support/enterprise-ui-canonical-playwright.config.ts', *(sys.argv[1:] or ['canonical-service-bridge.spec.ts'])]
        # 소켓 개방과 실제 Next 동적 경로 준비는 별도로 확인합니다.
        fixture_url = f'http://localhost:{port}/__ui-fixture/bootstrap'
        fixture_request = urllib.request.Request(fixture_url, headers={'Authorization': 'Bearer synthetic-session'})
        bootstrap = json.loads(urllib.request.urlopen(fixture_request, timeout=20).read())
        ready_url = f"http://localhost:{port}/api/organizations/{bootstrap['scenario']['tca']['organizationId']}/enterprise/tca-evaluations/{bootstrap['initialRunId']}?dataMode=demo"
        ready_at = time.monotonic()
        record['readiness'] = []
        while True:
            budget()
            ready_request = urllib.request.Request(ready_url, headers={'Authorization': 'Bearer synthetic-session', 'x-ui-next-http': '1'})
            try:
                with urllib.request.urlopen(ready_request, timeout=60) as response:
                    ready_body = json.loads(response.read())
                    ready = response.status == 200 and response.headers.get('X-UI-Test-Transport') == 'actual-next-http-webpack' and ready_body['runId'] == bootstrap['initialRunId']
                    record['readiness'].append({'status': response.status, 'ready': ready})
                    if not ready:
                        raise RuntimeError('실제 Next 준비 응답의 고정 실행 ID가 일치하지 않습니다.')
                    break
            except urllib.error.HTTPError as error:
                record['readiness'].append({'status': error.code, 'ready': False})
                if error.code != 404 or time.monotonic() - ready_at > 90:
                    raise RuntimeError('실제 Next 동적 API 준비를 확인하지 못했습니다.') from error
            time.sleep(5)
        with (output / 'browser.log').open('w', encoding='utf-8') as blog:
            browser = subprocess.Popen(command, cwd=root, env=env, stdout=blog, stderr=subprocess.STDOUT, creationflags=flags)
            while browser.poll() is None:
                budget()
                time.sleep(5)
        record['browserExitCode'] = browser.returncode
        print('BROWSER_EXIT', browser.returncode, flush=True)
except Exception as error:
    record['error'] = str(error)
    print('ERROR', str(error), flush=True)
finally:
    if browser is not None and browser.poll() is None:
        subprocess.run(['taskkill', '/PID', str(browser.pid), '/T', '/F'], capture_output=True)
    if server is not None and server.poll() is None:
        try:
            req = urllib.request.Request(f'http://localhost:{port}/__ui-fixture/shutdown', method='POST', headers={'Authorization': 'Bearer synthetic-session'})
            urllib.request.urlopen(req, timeout=10).read()
            server.wait(timeout=20)
        except Exception:
            subprocess.run(['taskkill', '/PID', str(server.pid), '/T', '/F'], capture_output=True)
    changed = (root / 'tsconfig.json').read_bytes()
    if changed != original_tsconfig:
        (output / 'tsconfig-generated.json').write_bytes(changed)
        (root / 'tsconfig.json').write_bytes(original_tsconfig)
    record['serverExitCode'] = server.poll() if server else None
    record['after'] = g.guard()
    (output / 'result.json').write_text(json.dumps(record, indent=2), encoding='utf-8')
    print('CLOSED', record['serverExitCode'], flush=True)
sys.exit(0 if record.get('browserExitCode') == 0 and 'error' not in record else 1)
