"""기존 보존 adapter를 실행하고 이번 UI 소스와 결과를 별도로 연결합니다."""
from pathlib import Path
import argparse
import hashlib
import json
import subprocess
import sys
import uuid

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
parser = argparse.ArgumentParser()
parser.add_argument('stage', choices=['coverage', 'build', 'static', 'main-e2e', 'platform'])
parser.add_argument('--build-record')
args = parser.parse_args()
if args.stage == 'main-e2e':
    parser.error('일반 adapter의 비격리 main-e2e는 차단했습니다. 기존 fixture-suite-run.py의 원 380개 ID·전용 port/output 실행 계약을 사용합니다.')
report = HERE / ('quality-' + args.stage + '-' + str(uuid.uuid4()))
report.mkdir()
names = json.loads((HERE / 'owned-source-files.json').read_text(encoding='utf-8'))

def hashes():
    return {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in names}

before = hashes()
(report / 'source-before.json').write_text(json.dumps(before, indent=2), encoding='utf-8')
command = [sys.executable, str(ROOT / 'output/token-supply-chain-final-quality-20261013/run.py'), args.stage]
if args.build_record:
    command += ['--build-record', args.build_record]
print('WRAPPER_REPORT', report, flush=True)
with (report / 'wrapper.log').open('wb') as log:
    result = subprocess.run(command, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT)
after = hashes()
output = (report / 'wrapper.log').read_text(encoding='utf-8', errors='replace')
record = {'stage': args.stage, 'exitCode': result.returncode, 'sourceUnchanged': before == after,
          'changedFiles': [name for name in before if before[name] != after[name]],
          'adapterOutput': [line[7:] for line in output.splitlines() if line.startswith('OUTPUT ')],
          'guardReached': 'OUTPUT ' in output, 'command': command}
(report / 'source-after.json').write_text(json.dumps(after, indent=2), encoding='utf-8')
(report / 'result.json').write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding='utf-8')
print(output, flush=True)
print(json.dumps(record, ensure_ascii=False), flush=True)
raise SystemExit(result.returncode or (0 if before == after else 1))
