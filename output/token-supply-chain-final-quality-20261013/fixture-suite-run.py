"""기존 Main 380개 검사에 전용 실행 문맥을 배정합니다. 실행은 root guard만 담당합니다."""
from pathlib import Path
import argparse
import contextlib
import hashlib
import io
import importlib.util
import json
import os
import re
import runpy
import stat
import sys

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
BASELINE = HERE / 'native/9dff610b-30d1-41a9-a0f1-1f75df77e66d/playwright-results.json'
BASELINE_SHA = '971d488cff386a5a3a38d25c146554f328de68f7f747912da4c2221c2fb63ed9'
MAIN_CONFIG_SHA = '5f37358a56e5b1b622d71453376a26f035296d8e651917ef96b00eb17f675390'
SUPPORT = 'test/support/'
STAGES = {
    'main': ('playwright.config.ts', None, 3300),
    'api': ('playwright.config.ts', 'next-http-catalog', 3301),
    'demo': (SUPPORT + 'enterprise-ui-playwright.config.ts', None, 3302),
    'security': (SUPPORT + 'enterprise-evidence-security-playwright.config.ts', None, 3303),
    'evidence': (SUPPORT + 'enterprise-evidence-acceptance-playwright.config.ts', 'enterprise-ui-export-server.ts', 3304),
    'shares': (SUPPORT + 'enterprise-local-share-playwright.config.ts', 'enterprise-ui-export-server.ts', 3305),
    'exports': (SUPPORT + 'enterprise-ui-export-playwright.config.ts', 'enterprise-ui-export-server.ts', 3306),
    'final': (SUPPORT + 'enterprise-ui-final-playwright.config.ts', 'enterprise-ui-export-server.ts', 3307),
    'server': (SUPPORT + 'enterprise-ui-server-playwright.config.ts', 'enterprise-ui-server.ts', 3308),
    'server-demo': (SUPPORT + 'enterprise-ui-server-demo-playwright.config.ts', 'enterprise-ui-server.ts', 3309),
    'v6': (SUPPORT + 'enterprise-ui-v6v7-playwright.config.ts', 'enterprise-ui-v6v7-server.ts', 3308),
    'native': (SUPPORT + 'enterprise-ui-j01-playwright.config.ts', 'enterprise-ui-next-http-entry.ts', 3308),
    'canonical': (SUPPORT + 'enterprise-ui-canonical-playwright.config.ts', 'enterprise-ui-canonical-next-entry.ts', 3308),
    'lineage': (SUPPORT + 'enterprise-ui-lineage-playwright.config.ts', 'enterprise-ui-lineage-next-entry.ts', 3308),
    'billing': (SUPPORT + 'enterprise-ui-j07-playwright.config.ts', 'enterprise-ui-next-http-entry.ts', 3308),
    'materials': (SUPPORT + 'enterprise-ui-j08-material-playwright.config.ts', 'enterprise-ui-next-http-entry.ts', 3308),
    'full-followup': (SUPPORT + 'enterprise-ui-j07-j08-native-playwright.config.ts', 'enterprise-ui-next-http-entry.ts', 3308),
    'counter': (SUPPORT + 'enterprise-ui-counter-shared-playwright.config.ts', 'enterprise-ui-next-http-entry.ts', 3308),
    'disabled': (SUPPORT + 'enterprise-ui-v6v7-playwright.config.ts', 'enterprise-ui-next-http-entry.ts', 3308),
}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def system_path(path):
    return Path(chr(92) * 2 + '?' + chr(92) + str(path.absolute())) if os.name == 'nt' else path


def private_setting_file(path):
    info = os.lstat(system_path(path))
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
            or getattr(info, 'st_reparse_tag', 0) in [0xA0000003, 0xA000000C]):
        raise ValueError('공유·연결한 설정 파일을 변경하지 않습니다: ' + str(path))


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('x', encoding='utf-8', newline='\n') as stream:
        stream.write(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def observations(document):
    rows = []
    def walk(suite, parents):
        titles = parents + ([suite['title']] if suite.get('line', 0) else [])
        for spec in suite.get('specs', []):
            for test in spec.get('tests', []):
                rows.append({'file': spec['file'].replace('\\', '/'), 'line': spec['line'],
                             'title': spec['title'], 'suiteTitles': titles,
                             'project': test.get('projectName', ''), 'status': test['status'],
                             'results': [r['status'] for r in test.get('results', [])]})
        for child in suite.get('suites', []):
            walk(child, titles)
    for suite in document.get('suites', []):
        walk(suite, [])
    return rows


def identity(row, with_line=True):
    fields = [row['file'], row['title'], row['project']]
    if with_line:
        fields.insert(1, str(row['line']))
    return json.dumps(fields, ensure_ascii=False, separators=(',', ':'))


def assign(row):
    file, title = row['file'], row['title']
    if file == 'api-candidate.spec.ts':
        return 'api'
    groups = {'enterprise-ui': 'demo', 'enterprise-evidence-followup': 'security',
              'enterprise-evidence-acceptance': 'evidence', 'enterprise-local-shares': 'shares',
              'enterprise-ui-exports': 'exports', 'enterprise-ui-final': 'final',
              'enterprise-ui-server': 'server', 'enterprise-ui-server-demo': 'server-demo'}
    prefix = file.split('/')[0]
    if prefix in groups:
        return groups[prefix]
    if prefix != 'enterprise-ui-v6v7':
        if prefix.startswith('enterprise-'):
            raise ValueError('등록하지 않은 전용 suite: ' + file)
        return 'main'
    name = file.split('/')[-1]
    if 'writer 비활성' in title:
        return 'disabled'
    if name.startswith('canonical-'):
        return 'canonical'
    if name == 'fixed-tca-lineage.spec.ts':
        return 'lineage'
    if name in ['public-api-candidates.spec.ts', 'next-http.spec.ts']:
        return 'native'
    if name in ['billing-scope.spec.ts', 'billing-measurement-regression.spec.ts']:
        return 'billing'
    if name in ['customer-materials.spec.ts', 'customer-review-server.spec.ts', 'customer-preparation.spec.ts']:
        return 'materials'
    if name in ['billing-native-full.spec.ts', 'customer-materials-full-followup.spec.ts']:
        return 'full-followup'
    if name == 'counter-shared-native.spec.ts':
        return 'counter'
    return 'v6'


def baseline_rows():
    raw = BASELINE.read_bytes()
    if sha(raw) != BASELINE_SHA:
        raise ValueError('원 Main JSON의 SHA가 다릅니다.')
    rows = observations(json.loads(raw))
    if len(rows) != 380 or len({identity(r) for r in rows}) != 380:
        raise ValueError('원 380개 검사 ID가 보존되지 않았습니다.')
    if len({identity(r, False) for r in rows}) != 380:
        raise ValueError('줄 번호 없는 조회 키가 겹칩니다.')
    for row in rows:
        row['id'] = sha(identity(row, False).encode())
        row['stage'] = assign(row)
    return rows


def workspace_identity(owner, result, run_id):
    if not re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', run_id):
        raise ValueError('고정 ordinary build ID는 UUID여야 합니다.')
    workspace = ROOT / '.data/enterprise-test-runs' / run_id / 'build-workspace'
    if (Path(owner.get('root', '')) != ROOT or Path(owner.get('workspace', '')) != workspace
            or owner.get('runId') != run_id or type(result.get('code')) is not int or result['code'] != 0
            or result.get('runId') != run_id or Path(result.get('workspace', '')) != workspace
            or 'runtime' not in owner or owner['runtime'] is not None or owner.get('bundler') != 'webpack'
            or owner.get('platform') is not False or owner.get('environment') != 'isolated-no-env-files'
            or owner.get('filesystemBuildCache') is not False):
        raise ValueError('성공한 일반 생산 빌드와 고정 workspace가 필요합니다.')
    return workspace


def read_workspace_build(run_id):
    if not re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', run_id):
        raise ValueError('고정 ordinary build ID는 UUID여야 합니다.')
    run = ROOT / '.data/enterprise-test-runs' / run_id
    owner = json.loads((run / 'build-owner.json').read_text(encoding='utf-8'))
    result = json.loads((run / 'build-result.json').read_text(encoding='utf-8'))
    workspace = workspace_identity(owner, result, run_id)
    copied = owner['copied']
    if sha(json.dumps(copied, ensure_ascii=False, separators=(',', ':')).encode()) != owner['sourceTreeHash']:
        raise ValueError('고정 입력 목록의 지문이 다릅니다.')
    verified = []
    for item in copied:
        name = item['path']
        relative = Path(name)
        if (relative.is_absolute() or relative.drive or '..' in relative.parts
                or any(p.startswith('.env') or p in ['node_modules', '.git', '_DELETE_REVIEW'] for p in relative.parts)):
            raise ValueError('고정 입력 경로의 범위가 다릅니다.')
        path = workspace / relative
        for ancestor in [workspace, path, *path.parents]:
            if ancestor == ROOT:
                break
            info = os.lstat(system_path(ancestor))
            if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_reparse_tag', 0) in [0xA0000003, 0xA000000C]:
                raise ValueError('고정 입력의 연결을 따라가지 않습니다.')
        # Next가 생성한 설정은 실행 전 원문을 보관하고 실행 뒤 정확히 복원합니다.
        if name in ['next.config.ts', 'tsconfig.json', 'next-env.d.ts']:
            continue
        if sha(system_path(path).read_bytes()) != item['sha256']:
            raise ValueError('성공한 빌드의 고정 입력이 달라졌습니다: ' + name)
        verified.append(name)
    required = ['src/infrastructure/config/server-container.ts', 'test/support/enterprise-ui-runtime-paths.ts',
                'test/support/enterprise-ui-next-http-entry.ts', 'test/support/enterprise-ui-canonical-next-entry.ts',
                'test/support/enterprise-ui-lineage-next-entry.ts', 'package.json', 'pnpm-lock.yaml']
    if not set(required).issubset(verified):
        raise ValueError('현재 원문·fixture 입력이 누락됐습니다.')
    if {item['path'] for item in owner['hashes']} != {'package.json', 'pnpm-lock.yaml', 'next.config.ts', 'tsconfig.json'}:
        raise ValueError('일반 빌드의 설정 지문이 누락됐습니다.')
    for item in owner['hashes']:
        if item['path'] not in ['package.json', 'pnpm-lock.yaml', 'next.config.ts', 'tsconfig.json']:
            raise ValueError('빌드 설정 지문 범위가 다릅니다.')
        if sha((workspace / item['path']).read_bytes()) != item['sha256']:
            raise ValueError('일반 빌드의 설정이 달라졌습니다: ' + item['path'])
    original_config_pin = next(p['sha256'] for p in copied if p['path'] == 'next.config.ts')
    if sha((workspace / 'presentation-original-next.config.ts').read_bytes()) != original_config_pin:
        raise ValueError('일반 빌드의 원래 Next 설정이 달라졌습니다.')
    artifacts = {name: sha((workspace / '.next' / name).read_bytes())
                 for name in ['BUILD_ID', 'prerender-manifest.json', 'build-manifest.json']}
    return workspace, {'format': 'ordinary-workspace-e2e-build/1', 'runId': run_id, 'distDir': '.next',
                       'sourceTreeHash': owner['sourceTreeHash'], 'workspace': str(workspace),
                       'filesystemBuildCache': False, 'verifiedInputs': len(verified), 'files': artifacts,
                       'browserSourceRoot': str(ROOT)}


def external_fixture_pins(workspace):
    owner = json.loads((workspace.parent / 'build-owner.json').read_text(encoding='utf-8'))
    if Path(owner['root']) != ROOT or Path(owner['workspace']) != workspace:
        raise ValueError('브라우저 시험의 고정 원문 경로가 다릅니다.')
    checked = set()
    for item in owner['copied']:
        path = ROOT / item['path']
        for ancestor in [path, *path.parents]:
            if ancestor in checked:
                break
            info = os.lstat(system_path(ancestor))
            if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_reparse_tag', 0) in [0xA0000003, 0xA000000C]:
                raise ValueError('브라우저 시험 원문의 연결을 따라가지 않습니다.')
            checked.add(ancestor)
            if ancestor == ROOT:
                break
        if sha(system_path(path).read_bytes()) != item['sha256']:
            raise ValueError('브라우저 시험 원문이 고정 빌드와 다릅니다: ' + item['path'])
    names = ['playwright.config.ts', 'test/support/enterprise-ui-runtime-paths.ts']
    names.extend('test/support/' + name for name in ['enterprise-ui-next-http-entry.ts',
                 'enterprise-ui-canonical-next-entry.ts', 'enterprise-ui-lineage-next-entry.ts'])
    names.extend(config for config, _, _ in STAGES.values() if config != 'playwright.config.ts')
    names.extend(str((HERE / name).relative_to(ROOT)) for name in
                 ['fixture-stage-runner.mjs', 'fixture-stage.config.ts', 'fixture-server-entry.ts'])
    pins = {'@browser-source-tree': owner['sourceTreeHash']}
    for name in sorted(set(names)):
        digest = sha((ROOT / name).read_bytes())
        # Main 설정은 빌드 입력에 없으므로 기존 원문을 별도로 고정합니다.
        if name == 'playwright.config.ts' and digest != MAIN_CONFIG_SHA:
            raise ValueError('기존 Main 시험 설정의 원문이 다릅니다.')
        if name.startswith('test/') and sha(system_path(workspace / name).read_bytes()) != digest:
            raise ValueError('기존 설정·실행 helper와 고정 입력이 다릅니다: ' + name)
        pins[name] = digest
    return pins


def select_file_rows(rows, stage, file):
    if not stage:
        raise ValueError('파일별 진단에는 기존 stage를 명시해야 합니다.')
    selected = [row for row in rows if row['stage'] == stage and row['file'] == file]
    if not selected:
        raise ValueError('원 380개에서 해당 stage에 배정한 정확한 파일만 선택할 수 있습니다.')
    return selected


def stage_env(name, output, run_id, build, plan_path=None):
    port = STAGES[name][2]
    env = {'ENTERPRISE_TEST_STORAGE_RUN_ID': run_id, 'ENTERPRISE_UI_SERVER_PORT': str(port),
           'ENTERPRISE_UI_RUN_ROOT': str(output), 'ENTERPRISE_UI_OUTPUT_DIRECTORY': str(output / 'server'),
           'ENTERPRISE_UI_REPAIR_OUTPUT': str(output / 'evidence'), 'TSC_FIXTURE_STAGE': name,
           'TSC_FIXTURE_STAGE_ROOT': str(output), 'TSC_FIXTURE_PLAN': str(plan_path or output.parent / 'required-suite-plan.json'),
           'DATABASE_URL': '', 'DATABASE_URL_UNPOOLED': '', 'CLERK_SECRET_KEY': '',
           'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY': '', 'CLERK_PUBLISHABLE_KEY': '',
           'CLERK_WEBHOOK_SIGNING_SECRET': '', 'VERCEL_OIDC_TOKEN': '', 'PLATFORM_REQUIRED': '',
           'NEXT_PUBLIC_CATALOG_MODE': 'http' if name == 'api' else 'bundled',
           'DECISION_HTTP_E2E': '1' if name == 'api' else '0',
           'NODE_ENV': 'production' if STAGES[name][1] is None else 'development',
           'ENTERPRISE_TOKEN_SUPPLY_CHAIN_NEXT_PREVIEW': 'false', 'ENTERPRISE_DECISION_NEXT_PREVIEW': 'false',
           'NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT': str(port)}
    env['NEXT_DIST_DIR'] = build['distDir'] if STAGES[name][1] is None else f'.data/enterprise-test-runs/{run_id}/fixture-{name}-next'
    if STAGES[name][1] not in [None, 'next-http-catalog']:
        env['IS_WEBPACK_TEST'] = '1'
    features = ['ENTERPRISE_UI_NEXT_HTTP', 'ENTERPRISE_UI_NEXT_HTTP_TEST', 'ENTERPRISE_UI_PROVIDER_INPUTS',
                'ENTERPRISE_UI_CANONICAL_BRIDGE', 'ENTERPRISE_UI_J01', 'ENTERPRISE_UI_J07',
                'ENTERPRISE_UI_J07_NATIVE', 'ENTERPRISE_UI_J08_MATERIALS', 'ENTERPRISE_UI_J08_FULL_FOLLOWUP',
                'ENTERPRISE_UI_COUNTER_SHARED', 'ENTERPRISE_BILLING_SCOPE_WRITES_ENABLED',
                'ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED', 'ENTERPRISE_REVIEW_EXPORT_WRITES_ENABLED']
    fixture = name in ['v6', 'native', 'canonical', 'lineage', 'billing', 'materials', 'full-followup', 'counter', 'disabled']
    for key in features:
        env[key] = 'true' if fixture else 'false'
    if name == 'v6':
        env['ENTERPRISE_UI_NEXT_HTTP'] = env['ENTERPRISE_UI_NEXT_HTTP_TEST'] = 'false'
    for key in ['ENTERPRISE_UI_BILLING_TEST', 'ENTERPRISE_UI_CUSTOMER_MATERIAL_TEST', 'ENTERPRISE_UI_CUSTOMER_REVIEW_TEST']:
        env[key] = 'disabled' if name == 'disabled' else 'enabled'
    if name == 'disabled':
        env['ENTERPRISE_BILLING_SCOPE_WRITES_ENABLED'] = env['ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED'] = 'false'
    env['ENTERPRISE_UI_SERVER_HOSTNAME'] = 'localhost' if env['ENTERPRISE_UI_NEXT_HTTP'] == 'true' else '127.0.0.1'
    return env


def suite_artifacts(output, build):
    if build.get('format') != 'ordinary-workspace-e2e-build/1':
        return output
    run_id = build.get('runId', '')
    if not re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', run_id):
        raise ValueError('고정 workspace의 빌드 ID가 다릅니다.')
    workspace = ROOT / '.data/enterprise-test-runs' / run_id / 'build-workspace'
    if Path(build.get('workspace', '')) != workspace:
        raise ValueError('시험 출력의 고정 workspace 범위가 다릅니다.')
    return workspace / 'q' / output.name.removeprefix('fixture-suites-')


def prepare(output, run_id, build):
    rows = baseline_rows()
    stages = []
    artifacts = suite_artifacts(output, build)
    for name, (config, entry, port) in STAGES.items():
        assigned = [r for r in rows if r['stage'] == name]
        if not assigned:
            raise ValueError('빈 stage는 실행하지 않습니다: ' + name)
        if not (ROOT / config).is_file() or (entry and entry != 'next-http-catalog' and not (ROOT / SUPPORT / entry).is_file()):
            raise ValueError('기존 실행 계약 파일이 없습니다: ' + name)
        stage_root = artifacts / name
        stage_root.mkdir(parents=True, exist_ok=False)
        environment = stage_env(name, stage_root, run_id, build, output / 'required-suite-plan.json')
        stages.append({'name': name, 'config': config, 'entry': entry, 'port': port,
                       'root': str(stage_root), 'expectedIds': [r['id'] for r in assigned],
                       'env': environment})
    plan = {'format': 'token-supply-chain-required-ui-suites/1', 'baseline': str(BASELINE),
            'baselineSha256': BASELINE_SHA, 'runId': run_id, 'build': build,
            'requiredCount': 380, 'rows': rows, 'stages': stages, 'artifactRoot': str(artifacts),
            'customerIntegration': 'held', 'existingPorts3192And3193': 'untouched',
            'policy': '원 ID별 단일 문맥 배정; skipped는 통과가 아니며 전체 완료를 막습니다.'}
    save(output / 'required-suite-plan.json', plan)
    return plan


def outer_guard_passed(result):
    return (isinstance(result, dict)
            and type(result.get('exitCode')) is int and result['exitCode'] == 0
            and result.get('guardStopped') is False
            and not result.get('postflightError')
            and isinstance(result.get('postflight'), dict))


def required_suite_passed(observed_count, remaining, problems, guards, interrupted):
    return (observed_count == 380 and not remaining and not problems and not interrupted
            and len(guards) == len(STAGES) and all(outer_guard_passed(result) for result in guards))


def fixture_server_passed(stage, proof):
    if stage['entry'] in [None, 'next-http-catalog']:
        return True
    owner = proof.get('owner')
    if (type(proof.get('serverExitCode')) is not int or proof['serverExitCode'] != 0
            or 'serverSignalCode' not in proof or proof['serverSignalCode'] is not None
            or not isinstance(owner, dict) or type(proof.get('serverPid')) is not int
            or owner.get('pid') != proof['serverPid']
            or owner.get('ppid') != proof.get('serverParentPid')):
        return False
    if stage['entry'] != 'enterprise-ui-export-server.ts':
        return True
    phases = proof.get('shutdownPhases')
    names = ['journal_written', 'next_closed', 'fixture_budget_closed', 'normal_exit']
    preflight = proof.get('preflight')
    directory = preflight.get('dataDirectory') if isinstance(preflight, dict) else None
    return (isinstance(directory, str) and isinstance(phases, list) and len(phases) == 4
            and all(isinstance(row, dict) for row in phases)
            and [row.get('phase') for row in phases] == names
            and all(not row.get('missing') and row.get('pid') == owner['pid']
                    and row.get('ppid') == owner['ppid']
                    and row.get('dataDirectory') == directory
                    and isinstance(row.get('utc'), str) for row in phases)
            and [row['utc'] for row in phases] == sorted(row['utc'] for row in phases))


def workspace_cache_passed(build, stage, proof):
    if build.get('filesystemBuildCache') is not False or stage['entry'] is None:
        return True
    return type(proof.get('filesystemWebpackCacheBytes')) is int and proof['filesystemWebpackCacheBytes'] == 0


def aggregate(output, plan):
    if plan.get('rows') != baseline_rows() or plan.get('requiredCount') != 380:
        raise ValueError('aggregate의 원장 ID·배정·원 line이 바뀌었습니다.')
    if [stage['name'] for stage in plan['stages']] != list(STAGES):
        raise ValueError('전체 stage 문맥이 보존되지 않았습니다.')
    artifacts = suite_artifacts(output, plan['build'])
    if Path(plan.get('artifactRoot', str(output))) != artifacts:
        raise ValueError('시험 출력의 workspace 경계가 다릅니다.')
    for stage in plan['stages']:
        assigned = [r['id'] for r in plan['rows'] if r['stage'] == stage['name']]
        if stage['expectedIds'] != assigned or Path(stage['root']) != artifacts / stage['name']:
            raise ValueError('stage ID 또는 출력 배정이 다릅니다.')
    remaining, results, problems, guards = [], [], [], []
    interrupted = (output / 'suite-interruption.json').exists()
    if interrupted:
        problems.append({'reason': '전체 실행 중단 기록 있음'})
    expected_keys = {identity(r, False): r for r in plan['rows']}
    seen = set()
    for stage in plan['stages']:
        root = Path(stage['root'])
        guard_file = output / ('fixture-' + stage['name'] + '-result.json')
        guard_result = json.loads(guard_file.read_text(encoding='utf-8')) if guard_file.exists() else None
        guards.append(guard_result)
        if not outer_guard_passed(guard_result):
            problems.append({'stage': stage['name'], 'reason': '외부 guard 정상 종료 증거 없음',
                             'resultFile': str(guard_file),
                             'exitCode': None if not isinstance(guard_result, dict) else guard_result.get('exitCode'),
                             'guardStopped': None if not isinstance(guard_result, dict) else guard_result.get('guardStopped'),
                             'postflightError': None if not isinstance(guard_result, dict) else guard_result.get('postflightError')})
        result_file, proof_file = root / 'playwright-results.json', root / 'stage-proof.json'
        if not result_file.exists() or not proof_file.exists():
            remaining.extend(stage['expectedIds'])
            problems.append({'stage': stage['name'], 'reason': '실행 또는 종료 증거 없음'})
            continue
        proof = json.loads(proof_file.read_text(encoding='utf-8'))
        if not proof.get('transportVerified') or proof.get('exitCode') != 0:
            problems.append({'stage': stage['name'], 'reason': '전송 경계 또는 실행 실패', 'proof': proof})
        if not fixture_server_passed(stage, proof):
            problems.append({'stage': stage['name'], 'reason': '소유 서버·같은 DB의 정상 종료 증거 없음'})
        if not workspace_cache_passed(plan['build'], stage, proof):
            problems.append({'stage': stage['name'], 'reason': '고정 workspace의 webpack 파일 캐시 검사 누락·실패'})
        actual = observations(json.loads(result_file.read_text(encoding='utf-8')))
        for row in actual:
            old = expected_keys.get(identity(row, False))
            if not old or old['stage'] != stage['name'] or old['id'] in seen:
                problems.append({'stage': stage['name'], 'reason': '미배정·중복·잘못된 문맥', 'actual': row})
                continue
            seen.add(old['id'])
            passed = row['status'] == 'expected' and row['results'] == ['passed']
            if not passed:
                problems.append({'stage': stage['name'], 'reason': '실패 또는 건너뜀', 'id': old['id'], 'actual': row})
            results.append({'id': old['id'], 'baselineLine': old['line'], 'actualLine': row['line'],
                            'stage': stage['name'], 'status': row['status'], 'passed': passed})
    remaining = sorted(set(remaining) | ({r['id'] for r in plan['rows']} - seen))
    report = {'format': 'token-supply-chain-required-ui-aggregate/1', 'baselineSha256': BASELINE_SHA,
              'requiredCount': 380, 'observedUniqueCount': len(seen), 'results': results,
              'remainingIds': remaining, 'problems': problems,
              'outerGuardPassedCount': sum(outer_guard_passed(result) for result in guards),
              'interrupted': interrupted,
              'allRequiredPassed': required_suite_passed(len(seen), remaining, problems, guards, interrupted)}
    save(output / 'required-suite-aggregate.json', report)
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['self-check', 'run', 'aggregate'])
    parser.add_argument('--build-record')
    parser.add_argument('--workspace-build', help='성공한 ordinary build의 고정 입력을 재사용합니다.')
    parser.add_argument('--root')
    parser.add_argument('--stage', choices=list(STAGES))
    parser.add_argument('--stages', nargs='+', choices=list(STAGES), help='원 ID를 보존해 여러 stage만 재검증하며 나머지는 미실행으로 남깁니다.')
    parser.add_argument('--file', help='기존 stage의 정확한 원 파일만 새 서버에서 진단합니다.')
    args = parser.parse_args()
    if args.stage and args.stages:
        parser.error('--stage와 --stages는 함께 사용할 수 없습니다.')
    if args.file and (args.action != 'run' or not args.stage):
        parser.error('--file은 run --stage와 함께 사용합니다.')
    if args.action == 'self-check':
        test_id = '00000000-0000-4000-8000-000000000000'
        expected_workspace = ROOT / '.data/enterprise-test-runs' / test_id / 'build-workspace'
        ordinary_owner = {'root': str(ROOT), 'workspace': str(expected_workspace), 'runId': test_id,
                          'runtime': None, 'bundler': 'webpack', 'filesystemBuildCache': False,
                          'platform': False, 'environment': 'isolated-no-env-files'}
        ordinary_result = {'code': 0, 'runId': test_id, 'workspace': str(expected_workspace)}
        suite_output = HERE / 'native' / ('fixture-suites-' + test_id)
        workspace_build = {'format': 'ordinary-workspace-e2e-build/1', 'runId': test_id,
                           'workspace': str(expected_workspace), 'distDir': '.next'}
        artifacts = suite_artifacts(suite_output, workspace_build)
        assert artifacts == expected_workspace / 'q' / test_id
        assert suite_artifacts(suite_output, {'distDir': 'legacy'}) == suite_output
        environment = stage_env('main', artifacts / 'main', test_id, workspace_build,
                                suite_output / 'required-suite-plan.json')
        assert Path(environment['ENTERPRISE_UI_RUN_ROOT']).is_relative_to(expected_workspace)
        assert environment['TSC_FIXTURE_PLAN'] == str(suite_output / 'required-suite-plan.json')
        for invalid in [{**workspace_build, 'workspace': str(ROOT)},
                        {**workspace_build, 'runId': '../outside'}]:
            try:
                suite_artifacts(suite_output, invalid)
            except ValueError:
                pass
            else:
                raise AssertionError('workspace 밖 시험 출력이 통과했습니다.')
        assert sha((ROOT / 'playwright.config.ts').read_bytes()) == MAIN_CONFIG_SHA
        assert workspace_identity(ordinary_owner, ordinary_result, test_id) == expected_workspace
        for owner, result, candidate_id in [({**ordinary_owner, 'runtime': {'fixture': True}}, ordinary_result, test_id),
                     (ordinary_owner, {**ordinary_result, 'code': 1}, test_id),
                     (ordinary_owner, {**ordinary_result, 'code': False}, test_id),
                     (ordinary_owner, {**ordinary_result, 'runId': 'different'}, test_id),
                     (ordinary_owner, {**ordinary_result, 'workspace': str(ROOT.parent)}, test_id),
                     ({**ordinary_owner, 'workspace': str(ROOT.parent)}, ordinary_result, test_id),
                     ({**ordinary_owner, 'filesystemBuildCache': True}, ordinary_result, test_id),
                     ({**ordinary_owner, 'bundler': 'turbopack'}, ordinary_result, test_id),
                     ({**ordinary_owner, 'platform': True}, ordinary_result, test_id),
                     ({**ordinary_owner, 'environment': 'unverified'}, ordinary_result, test_id),
                     (ordinary_owner, ordinary_result, '../outside')]:
            try:
                workspace_identity(owner, result, candidate_id)
            except ValueError:
                pass
            else:
                raise AssertionError('실패·fixture·범위 밖 ordinary 빌드가 통과했습니다.')
        uncached = {'filesystemBuildCache': False}
        assert workspace_cache_passed(uncached, {'entry': None}, {})
        assert workspace_cache_passed(uncached, {'entry': 'server'}, {'filesystemWebpackCacheBytes': 0})
        for invalid in [None, False, 1]:
            assert not workspace_cache_passed(uncached, {'entry': 'server'}, {'filesystemWebpackCacheBytes': invalid})
        rows = baseline_rows()
        assert len([r for r in rows if r['stage'] == 'disabled']) == 3
        assert len([r for r in rows if r['stage'] == 'api']) == 3
        assert set(r['stage'] for r in rows) == set(STAGES)
        assert all(3300 <= p <= 3309 for _, _, p in STAGES.values())
        assert len({r['id'] for r in rows}) == 380
        selected_file = next(row['file'] for row in rows if row['stage'] == 'canonical')
        selected_rows = select_file_rows(rows, 'canonical', selected_file)
        assert selected_rows and all(row['file'] == selected_file for row in selected_rows)
        for invalid_stage, invalid_file in [('v6', selected_file), (None, selected_file),
                                             ('canonical', '../../outside.spec.ts')]:
            try:
                select_file_rows(rows, invalid_stage, invalid_file)
            except ValueError:
                pass
            else:
                raise AssertionError('미배정 파일 진단 범위가 통과했습니다.')
        moved = {**rows[0], 'line': rows[0]['line'] + 17}
        assert identity(moved, False) == identity(rows[0], False)
        assert identity(moved) != identity(rows[0])
        unsupported = {**rows[0], 'file': 'enterprise-unregistered/missing.spec.ts'}
        try:
            assign(unsupported)
        except ValueError:
            pass
        else:
            raise AssertionError('미등록 전용 scope가 통과했습니다.')
        assert len({identity(r, False) for r in [rows[0], moved]}) == 1
        for name, (_, entry, _) in STAGES.items():
            environment = stage_env(name, HERE / 'self-check' / name, '00000000-0000-4000-8000-000000000000', {'distDir': 'unused-build'})
            assert not any(environment.get(key) for key in ['TURBOPACK', 'IS_TURBOPACK_TEST', 'NEXT_RSPACK'])
            assert environment.get('IS_WEBPACK_TEST') == ('1' if entry not in [None, 'next-http-catalog'] else None)
            assert environment['ENTERPRISE_UI_SERVER_HOSTNAME'] == (
                'localhost' if environment['ENTERPRISE_UI_NEXT_HTTP'] == 'true' else '127.0.0.1')
        entry_source = (HERE / 'fixture-server-entry.ts').read_text(encoding='utf-8')
        assert entry_source.index("process.env.IS_WEBPACK_TEST = '1'") < entry_source.index('await import(')
        runner_source = (HERE / 'fixture-stage-runner.mjs').read_text(encoding='utf-8')
        compact_runner = re.sub(r'\s+', '', runner_source)
        assert "require.resolve('tsx/cli')" not in compact_runner
        assert "['--max-old-space-size=6144','--require',require.resolve('tsx/preflight'),'--import',pathToFileURL(require.resolve('tsx')).href" in compact_runner
        assert "env.TSX_TSCONFIG_PATH=resolve(root,'test/support/enterprise-ui-server-tsconfig.json')" in compact_runner
        assert "'dev','--webpack','--hostname',hostname" in compact_runner
        assert "assert.equal(hostname,expectedHostname)" in compact_runner
        assert "assert.equal(process.env.ENTERPRISE_UI_SERVER_HOSTNAME,hostname)" in compact_runner
        assert "owner.hostname,hostname" in compact_runner and "owner.origin,origin" in compact_runner
        normal_server = {'serverExitCode': 0, 'serverSignalCode': None, 'serverPid': 2,
                         'serverParentPid': 1, 'owner': {'pid': 2, 'ppid': 1},
                         'preflight': {'dataDirectory': 'same-registered-db'},
                         'shutdownPhases': [{'phase': phase, 'pid': 2, 'ppid': 1,
                            'dataDirectory': 'same-registered-db', 'utc': f'2026-10-13T00:00:0{index}Z'}
                            for index, phase in enumerate(['journal_written', 'next_closed', 'fixture_budget_closed', 'normal_exit'])]}
        export_stage = {'entry': 'enterprise-ui-export-server.ts'}
        assert fixture_server_passed(export_stage, normal_server)
        assert not fixture_server_passed(export_stage, {**normal_server, 'serverSignalCode': 'SIGKILL'})
        assert not fixture_server_passed(export_stage, {**normal_server, 'serverExitCode': None})
        assert not fixture_server_passed(export_stage, {**normal_server, 'owner': {'pid': 3, 'ppid': 2}})
        assert not fixture_server_passed(export_stage, {**normal_server, 'shutdownPhases': normal_server['shutdownPhases'][:1]})
        assert not fixture_server_passed(export_stage, {**normal_server, 'preflight': {'dataDirectory': 'other-db'}})
        normal_guard = {'exitCode': 0, 'guardStopped': False, 'postflight': {}}
        normal_guards = [normal_guard.copy() for _ in STAGES]
        assert required_suite_passed(380, [], [], normal_guards, False)
        for invalid in [None, {}, {'exitCode': 0, 'guardStopped': False},
                        {**normal_guard, 'exitCode': 1}, {**normal_guard, 'guardStopped': True},
                        {**normal_guard, 'postflightError': 'TEST_STORAGE_LINK'}]:
            guards = [*normal_guards[:-1], invalid]
            assert not required_suite_passed(380, [], [], guards, False)
        assert not required_suite_passed(380, [], [], normal_guards, True)
        assert not required_suite_passed(379, ['missing'], [], normal_guards, False)
        assert not required_suite_passed(380, [], [{'reason': '실패 또는 건너뜀'}], normal_guards, False)
        print(json.dumps({'baselineSha256': BASELINE_SHA, 'requiredCount': 380, 'stageCounts':
                          {n: sum(r['stage'] == n for r in rows) for n in STAGES},
                          'disabledContexts': 3, 'apiContext': 3, 'lineAliasPreserved': True,
                          'unknownScopeRejected': True, 'ambiguousTitleDetected': True,
                          'owningWebpackSelectedBeforeImport': True,
                          'directFixtureLoaderArgvPreserved': True,
                          'sameDatabaseShutdownPhasesRequired': True,
                          'signalledFixtureNeverPasses': True,
                          'all380PassStillRejectsOuterGuardFailure': True,
                          'all380PassStillRejectsPostflightFailure': True,
                          'all380PassStillRejectsInterruption': True,
                          'ordinaryWorkspaceRejectsFixtureFailedBuildOrEscape': True,
                          'ordinaryWorkspaceRequiresMeasuredZeroWebpackCache': True,
                          'ordinaryArtifactsStayInWorkspace': True,
                          'outsideWorkspaceArtifactsRejected': True,
                          'externalMainConfigPinned': True,
                           'fileDiagnosticsPreserveRequired380': True,
                           'unassignedFileDiagnosticsRejected': True,
                          'noExecution': True}, ensure_ascii=False))
        return 0
    if args.action == 'aggregate':
        output = Path(args.root).resolve()
        if not output.is_relative_to(HERE):
            raise ValueError('aggregate 경로는 전용 output 아래여야 합니다.')
        plan = json.loads((output / 'required-suite-plan.json').read_text(encoding='utf-8'))
        if plan['baselineSha256'] != BASELINE_SHA:
            raise ValueError('원장 SHA가 다릅니다.')
        return 0 if aggregate(output, plan)['allRequiredPassed'] else 1
    if bool(args.build_record) == bool(args.workspace_build):
        parser.error('실제 build-ready.json 또는 ordinary workspace ID 하나가 필요합니다.')
    selection = select_file_rows(baseline_rows(), args.stage, args.file) if args.file else None
    # 기존 root guard와 build 검증기를 재사용하며 모든 stage가 같은 run ID/DB 슬롯을 공유합니다.
    adapter = runpy.run_path(str(HERE / 'run.py'))
    external_pins = None
    if args.workspace_build:
        workspace, build = read_workspace_build(args.workspace_build)
        external_pins = external_fixture_pins(workspace)
        spec = importlib.util.spec_from_file_location('pipeline_quality', ROOT / 'output/reference-data-pipeline-p05-20261017/run.py')
        pipeline_quality = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(pipeline_quality)
        g = pipeline_quality.g
        g.root = workspace
        pipeline_quality.isolate_environment()
    else:
        original_argv = sys.argv[:]
        try:
            sys.argv = ['run-enterprise-resume-20261010.py', 'measure']
            with contextlib.redirect_stdout(io.StringIO()):
                inherited = runpy.run_path(str(ROOT.parent / 'run-enterprise-resume-20261010.py'))
        finally:
            sys.argv = original_argv
        g = inherited['g']
        _, build = adapter['read_build_record'](args.build_record)
    output = HERE / 'native' / ('fixture-suites-' + g.run_id)
    if not any(HERE == path or path in HERE.parents for path in g.roots):
        g.roots.append(HERE)
    g.report = output
    g.guard(1024**3)
    output.mkdir(parents=True, exist_ok=False)
    plan = prepare(output, g.run_id, build)
    if external_pins:
        save(output / 'external-fixture-pins.json', external_pins)
    if args.stages:
        save(output / 'diagnostic-stage-selection.json', {
            'stages': args.stages, 'requiredCount': 380, 'baselineSha256': BASELINE_SHA,
            'policy': '선택 밖 원 ID는 미실행으로 남으며 부분 통과를 전체 통과로 바꾸지 않습니다.'})
    if selection:
        save(output / 'diagnostic-selection.json', {
            'stage': args.stage, 'file': args.file, 'expectedIds': [row['id'] for row in selection],
            'requiredCount': 380, 'baselineSha256': BASELINE_SHA,
            'policy': '선택 밖 원 ID는 미실행으로 남으며 부분 통과를 전체 통과로 바꾸지 않습니다.'})
    print('OUTPUT', output, flush=True)
    settings = [str((g.root / name).relative_to(ROOT)) for name in ['tsconfig.json', 'next-env.d.ts']]
    if args.workspace_build:
        for name in ['tsconfig.json', 'next-env.d.ts']:
            private_setting_file(g.root / name)
    snapshots = adapter['capture'](settings, output / 'preserved')
    try:
        for stage in plan['stages']:
            if args.stage and stage['name'] != args.stage:
                continue
            if args.stages and stage['name'] not in args.stages:
                continue
            if external_pins and external_fixture_pins(g.root) != external_pins:
                raise RuntimeError('검사 도중 기존 fixture·설정 입력이 달라졌습니다.')
            environment = {**stage['env'], 'TSC_FIXTURE_FILE': args.file or ''}
            code = g.execute('fixture-' + stage['name'], ['exec', 'node', str(HERE / 'fixture-stage-runner.mjs')],
                             1024**3, environment)
            result = json.loads((output / ('fixture-' + stage['name'] + '-result.json')).read_text(encoding='utf-8'))
            if code or result.get('guardStopped') or result.get('postflightError'):
                print('STAGE_FAILED', stage['name'], flush=True)
            g.guard()
    except Exception as error:
        save(output / 'suite-interruption.json', {'reason': str(error), 'allRequiredPassed': False,
             'policy': 'guard 또는 준비 실패 뒤 나머지 ID는 미실행으로 남깁니다.'})
        print('SUITE_INTERRUPTED', str(error), flush=True)
    finally:
        if args.workspace_build:
            for name in ['tsconfig.json', 'next-env.d.ts']:
                private_setting_file(g.root / name)
        adapter['restore'](snapshots, output / 'preserved')
    if args.workspace_build:
        try:
            _, checked_build = read_workspace_build(args.workspace_build)
            if checked_build != build or external_fixture_pins(g.root) != external_pins:
                raise RuntimeError('전체 검사 뒤 고정 빌드·실행 입력이 달라졌습니다.')
            save(output / 'workspace-validation.json', {'workspace': str(g.root),
                 'sourceTreeHash': build['sourceTreeHash'], 'unchanged': True})
        except Exception as error:
            name = 'workspace-validation-error.json' if (output / 'suite-interruption.json').exists() else 'suite-interruption.json'
            save(output / name, {'reason': str(error), 'allRequiredPassed': False})
    report = aggregate(output, plan)
    print('REQUIRED_AGGREGATE', report['observedUniqueCount'], report['allRequiredPassed'], flush=True)
    return 0 if report['allRequiredPassed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
