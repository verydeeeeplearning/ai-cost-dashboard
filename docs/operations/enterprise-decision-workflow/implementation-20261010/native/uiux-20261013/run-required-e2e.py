"""원 380개 ID의 전용 실행 문맥과 승인된 복구 산출물의 보존을 연결합니다."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import subprocess
import sys
import uuid

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
parser = argparse.ArgumentParser()
parser.add_argument('--build-record', required=True)
parser.add_argument('--stage')
parser.add_argument('--file')
args = parser.parse_args()
if args.file and not args.stage:
    parser.error('--file에는 원 stage가 필요합니다.')
resolution = json.loads((HERE / 'main-e2e-preservation-resolution.json').read_text(encoding='utf-8'))
assert resolution['status'] == 'restored_user_approved_canonical' and resolution['allCanonicalHashesMatch']
sources = json.loads((HERE / 'owned-source-files.json').read_text(encoding='utf-8'))
def hashes(names):
    return {name:hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in names}
expected = {row['path']:row['canonicalHash'] for row in resolution['files']}
assert hashes(expected) == expected
legacy_captures = {}
if (HERE / 'main-capture-preservation-incident.json').exists():
    namespace_file = HERE / 'main-capture-namespace-proof.json'
    if not namespace_file.is_file():
        raise RuntimeError('Main의 고정 캡처 writer 분리가 확인되기 전에는 후속 전체 E2E를 시작하지 않습니다.')
    namespace = json.loads(namespace_file.read_text(encoding='utf-8'))
    assert namespace['allMainWritersNamespaced'] and hashes(namespace['sourceFiles']) == namespace['sourceFiles']
    retained = json.loads((HERE / 'main-capture-preservation-resolution.json').read_text(encoding='utf-8'))
    assert retained['status'] == 'retained_current_outputs_user_authorized' and retained['retainedFiles'] == 105
    legacy_captures = {row['path']: row['retainedCurrentHash'] for row in retained['files']}
    assert hashes(legacy_captures) == legacy_captures
protected_expected = {**expected, **legacy_captures}
browser = Path('C:/Users/aquap/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe')
assert browser.is_file()
out = HERE / ('quality-required-e2e-' + str(uuid.uuid4()))
out.mkdir()
before = hashes(sources)
(out / 'source-before.json').write_text(json.dumps(before, indent=2), encoding='utf-8')
(out / 'protected-before.json').write_text(json.dumps(protected_expected, indent=2), encoding='utf-8')
command = [sys.executable, str(ROOT / 'output/token-supply-chain-final-quality-20261013/fixture-suite-run.py'), 'run', '--build-record', args.build_record]
if args.stage:
    command += ['--stage', args.stage]
if args.file:
    command += ['--file', args.file]
print('WRAPPER_REPORT', out, flush=True)
with (out / 'wrapper.log').open('wb') as log:
    child = subprocess.run(command, cwd=ROOT, env={**os.environ, 'PLAYWRIGHT_CHROMIUM_EXECUTABLE':str(browser), 'PYTHONIOENCODING':'utf-8'}, stdout=log, stderr=subprocess.STDOUT)
after = hashes(sources)
protected = hashes(protected_expected)
raw = (out / 'wrapper.log').read_text(encoding='utf-8', errors='replace')
record = {'stage':'required-e2e','selectedStage':args.stage,'selectedFile':args.file,
          'requiredCount':380,'partialDiagnostic':bool(args.stage),
          'exitCode':child.returncode,'sourceUnchanged':before==after,
          'canonicalArtifactsUnchanged':all(protected[name]==value for name,value in expected.items()),
          'legacyCapturesUnchanged':all(protected[name]==value for name,value in legacy_captures.items()),
          'legacyCaptureCount':len(legacy_captures),'protectedArtifacts':len(protected_expected),
          'changedSourceFiles':[name for name in before if before[name]!=after[name]],
          'changedProtectedFiles':[name for name in protected_expected if protected[name]!=protected_expected[name]],
          'adapterOutput':[line[7:] for line in raw.splitlines() if line.startswith('OUTPUT ')],
          'guardReached':'OUTPUT ' in raw,'command':command}
(out / 'source-after.json').write_text(json.dumps(after,indent=2),encoding='utf-8')
(out / 'protected-after.json').write_text(json.dumps(protected,indent=2),encoding='utf-8')
(out / 'result.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
print(raw,flush=True)
print(json.dumps(record),flush=True)
raise SystemExit(child.returncode or (0 if before==after and protected==protected_expected else 1))
