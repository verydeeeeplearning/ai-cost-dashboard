"""실제 RED/GREEN과 현재 소스를 연결합니다. 수용 상태와 DA 기록은 변경하지 않습니다."""
from pathlib import Path
import argparse
import base64
import datetime
import difflib
import hashlib
import json

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
parser = argparse.ArgumentParser()
parser.add_argument('--unit-run', required=True)
parser.add_argument('--browser-run', required=True)
parser.add_argument('--server-run', required=True)
args = parser.parse_args()

def read(path):
    return json.loads(path.read_text(encoding='utf-8'))

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def manifest(run):
    rows = read(HERE / ('run-' + run) / 'source-manifest.json')['files']
    return {row['path']: row['sha256'] for row in rows}

def result(run):
    directory = HERE / ('run-' + run)
    files = list(directory.glob('*-result.json'))
    assert len(files) == 1
    data = read(files[0])
    assert not data.get('guardStopped') and not data.get('postflightError')
    return {'path': files[0].relative_to(ROOT).as_posix(),
            'sha256': digest(files[0]), 'name': data['name'], 'exitCode': data['exitCode']}

baseline = read(HERE / 'p1-ordinary-repair-before-25d4c2b0-f396-4af2-989f-2864ba7562de/receipt.json')
names = read(HERE / 'owned-source-files.json')
current = {name: digest(ROOT / name) for name in names}
assert len(names) == 177 and set(current) == set(baseline['sourceHashes'])
allowed = {row['path'] for row in baseline['beforeFiles'][:5]}
changed = {name for name in names if current[name] != baseline['sourceHashes'][name]}
assert changed <= allowed
red_unit = '6eb61d28-9452-4a1a-8506-3da8a7bcc553'
red_browser = '388cb164-5a72-4f49-8458-f07d1d0d86e1'
for run in [red_unit, red_browser]:
    assert result(run)['exitCode'] == 1
    hashes = manifest(run)
    assert set(hashes) == set(current)
    assert all(hashes[name] == baseline['sourceHashes'][name]
               for name in names if not name.startswith('test/'))
for run in ['b429dbd4-9a6e-49b4-8007-c6187f99b836', args.unit_run, args.browser_run]:
    assert result(run)['exitCode'] == 0
    assert manifest(run) == current
assert manifest(args.server_run) == current
assert result(args.server_run)['exitCode'] == 0
browser_file = ROOT / 'output/playwright' / args.browser_run / 'uiux/results.json'
browser = read(browser_file)
assert browser['stats']['expected'] == 25
assert all(browser['stats'][key] == 0 for key in ['unexpected', 'skipped', 'flaky'])
def specs(suites):
    for suite in suites:
        yield from suite.get('specs', [])
        yield from specs(suite.get('suites', []))
drawer_proof = None
for spec in specs(browser['suites']):
    if 'UXA035' in spec['title']:
        for test in spec['tests']:
            for execution in test['results']:
                for attachment in execution.get('attachments', []):
                    if attachment['name'] == 'actual-distinct-fixed-targets':
                        drawer_proof = json.loads(base64.b64decode(attachment['body']))
assert drawer_proof is not None and len(drawer_proof['evidence']) == 2
assert drawer_proof['writes'] == []
drawer_measurements = []
for row in drawer_proof['evidence']:
    for key in ['initialDrawer', 'expandedDrawer']:
        bounds = row[key]
        assert bounds['scrollWidth'] == bounds['clientWidth'] == 374
        assert bounds['scrollLeft'] == 0
    drawer_measurements.append({key: row[key] for key in
                                ['evaluationId', 'fingerprint', 'initialDrawer',
                                 'expandedDrawer', 'visibleBounds']})
server_file = HERE / ('server-' + args.server_run) / 'server-final.json'
server = read(server_file)
assert server['databaseCloseCount'] == 1 and server['verified'] is True
preservation_file = HERE / ('run-' + args.server_run) / 'preserved/preservation.json'
preservation = read(preservation_file)
assert len(preservation) == 2
assert all(row['beforeHash'] == row['restoredHash'] == digest(ROOT / row['path'])
           for row in preservation)
canonical = read(HERE / 'main-e2e-preservation-resolution.json')
retained = read(HERE / 'main-capture-preservation-resolution.json')
assert canonical['status'] == 'restored_user_approved_canonical'
assert retained['status'] == 'retained_current_outputs_user_authorized'
protected = {row['path']: row['canonicalHash'] for row in canonical['files']}
protected.update({row['path']: row['retainedCurrentHash'] for row in retained['files']})
assert len(protected) == 156
assert all(digest(ROOT / name) == expected for name, expected in protected.items())
diffs = []
for row in baseline['beforeFiles'][:5]:
    before = ROOT / row['beforeFile']
    assert digest(before) == row['sha256']
    after = ROOT / row['path']
    diffs.extend(difflib.unified_diff(before.read_text(encoding='utf-8').splitlines(True),
                                    after.read_text(encoding='utf-8').splitlines(True),
                                    fromfile=row['beforeFile'], tofile=row['path']))
with (HERE / 'p1-ordinary-current.diff').open('x', encoding='utf-8', newline='') as file:
    file.writelines(diffs)
proof = {
    'utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'sourceCount': len(current), 'sourceHashes': current, 'changedFiles': sorted(changed),
    'red': [result(red_unit), result(red_browser)],
    'redMeaning': {'unit': '기존 1통과·새 10실패',
                   'browser': '실제 모바일 Drawer clientWidth374·scrollWidth643'},
    'green': [result('b429dbd4-9a6e-49b4-8007-c6187f99b836'),
              result(args.unit_run), result(args.browser_run)],
    'priorFocusedRegression': result('6c7ecb95-c395-4c27-ac12-3da4a237929b'),
    'priorFocusedRegressionMeaning': '이후 문구·유효 비용 fixture 보완 전 3파일·29통과',
    'initialTypeFailurePreserved': result('ca2e1dad-d073-4159-bf10-252661b16aea'),
    'browserResult': {'path': browser_file.relative_to(ROOT).as_posix(),
                      'sha256': digest(browser_file), 'stats': browser['stats'],
                      'drawerMeasurements': drawer_measurements},
    'normalServerExit': result(args.server_run),
    'serverFinal': {'path': server_file.relative_to(ROOT).as_posix(),
                    'sha256': digest(server_file), 'databaseCloseCount': 1, 'verified': True},
    'configurationRestoration': {'path': preservation_file.relative_to(ROOT).as_posix(),
                                 'sha256': digest(preservation_file)},
    'protectedArtifactsAtClosure': {'count': 156, 'allApprovedHashesMatch': True},
    'wholeQualityPassed': False, 'independentVisualReassessmentPending': True,
    'controllerRecordEdited': False, 'acceptanceStatusesChanged': False,
    'customerIntegration': False,
}
with (HERE / 'p1-ordinary-current-proof.json').open('x', encoding='utf-8') as file:
    json.dump(proof, file, ensure_ascii=False, indent=2)
print(json.dumps({'sourceCount': len(current), 'changedFiles': sorted(changed),
                  'wholeQualityPassed': False}, ensure_ascii=False))
