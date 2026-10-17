"""회귀 시험 계약 수리 전 원문을 보존합니다. 제품 파일을 변경하지 않습니다."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
fixed = [
    'test/e2e/layout.spec.ts',
    'test/e2e/phase2a-carryovers.spec.ts',
    'test/e2e/model-performance.spec.ts',
    'test/e2e/new-review.spec.ts',
    'test/e2e/api-candidate.spec.ts',
    'test/e2e/enterprise-local-shares/shares.spec.ts',
    'test/e2e/enterprise-ui-exports/exports.spec.ts',
    'test/e2e/enterprise-ui-final/screens.spec.ts',
    'test/e2e/enterprise-ui-server/server.spec.ts',
    'test/e2e/enterprise-ui-server-demo/followup.spec.ts',
    'test/support/enterprise-ui-runtime-paths.ts',
    'test/support/enterprise-ui-v6v7-server.ts',
    'output/token-supply-chain-final-quality-20261013/fixture-suite-run.py',
    'output/token-supply-chain-final-quality-20261013/fixture-stage-runner.mjs',
    'output/token-supply-chain-final-quality-20261013/fixture-stage.config.ts',
    'output/token-supply-chain-final-quality-20261013/fixture-server-entry.ts',
]
fixed += [p.relative_to(ROOT).as_posix() for p in (ROOT/'test/e2e/enterprise-ui-v6v7').glob('*.ts')]
target = HERE/'regression-before'
target.mkdir(exist_ok=True)
rows = []
for name in sorted(set(fixed)):
    source = ROOT/name
    data = source.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    backup = target/(digest+'.bin')
    if not backup.exists():
        with backup.open('xb') as stream:
            stream.write(data)
    assert backup.read_bytes() == data
    rows.append({'path':name, 'sha256':digest, 'bytes':len(data),
                 'backup':backup.relative_to(ROOT).as_posix()})
receipt = {'utc':datetime.now(timezone.utc).isoformat(), 'files':rows,
           'sourceMutationPerformed':False, 'allBackupsVerified':True}
with (HERE/'regression-repair-before.json').open('x',encoding='utf-8') as stream:
    stream.write(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'files':len(rows),'bytes':sum(r['bytes'] for r in rows),'allBackupsVerified':True}))
