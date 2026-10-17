"""소유 서버를 닫은 뒤 공통 정적 품질 명령을 직렬로 실행합니다."""
from pathlib import Path
import json
import subprocess
import sys
import time
import uuid

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
REPORT = HERE / ('final-checks-' + str(uuid.uuid4()))
REPORT.mkdir()
print('REPORT', REPORT, flush=True)
checks = [('final-typecheck', ['typecheck']), ('final-lint', ['lint']),
          ('final-format-check', ['format:check']), ('final-lint-arch', ['lint:arch']),
          ('final-db-check', ['db:check']), ('final-audit-prod', ['audit', '--prod'])]
records = []
for name, args in checks:
    print('CHECK', name, flush=True)
    started = time.monotonic()
    child = subprocess.run([sys.executable, str(HERE / 'run.py'), name, *args], cwd=ROOT,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    output = child.stdout.decode('utf-8', errors='replace')
    (REPORT / (name + '-wrapper.log')).write_bytes(child.stdout)
    records.append({'name': name, 'arguments': args, 'exitCode': child.returncode,
                    'seconds': time.monotonic() - started,
                    'wrapperLog': name + '-wrapper.log',
                    'startedAfterGuard': 'OUTPUT ' in output})
    print(output, flush=True)
    (REPORT / 'final-static-checks.json').write_text(json.dumps(records, indent=2), encoding='utf-8')
    if child.returncode and 'OUTPUT ' not in output:
        print('PRECHECK_STOP: later commands were not started.', flush=True)
        break
