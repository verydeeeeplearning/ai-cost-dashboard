"""제품 전체 완료를 주장하지 않고 이번 소스와 보호 설정의 지문을 보존합니다."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import sys

root = Path.cwd()
base = root / 'docs/operations/customer-presentation-scenarios/implementation-20261016'
previous = base / 'source-checkpoint-25.json'
x = json.loads(previous.read_text(encoding='utf-8'))
old = {r['path']: r['sha256'] for r in x['sourceFiles']}
paths = set(old)
for folder in ['src/app/enterprise/presentation', 'test/unit/presentation/enterprise']:
    paths.update(str(p.relative_to(root)).replace('\\', '/') for p in (root / folder).rglob('*')
                 if p.is_file() and p.suffix in ['.ts', '.tsx', '.css'])
for pattern in ['presentation-*.mjs', 'presentation-*.py', 'verify-presentation-*.py',
                '*presentation-assessment.py', '*presentation-final-source.py',
                'validate-presentation-delivery.py']:
    paths.update(str(p.relative_to(root)).replace('\\', '/') for p in (root / 'test/support').glob(pattern))
paths.update(['drizzle/0088_current_decision_model_source_artifact.sql', 'drizzle/meta/0088_snapshot.json',
              'test/fixtures/presentation-g04-plan.json',
              'test/integration/db/enterprise/observation-references-coverage.test.ts',
              'test/support/compare-storage-scanners.mjs', 'test/support/enterprise-test-storage-scan.py'])
digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
protected = {
    'src/infrastructure/persistence/synthetic-company-settings-schema.ts': '4b688d02e4e09b7d8eeeed0425cb6278048d1fd9938daeb78a08aed8ae06cdaa',
    'tsconfig.json': 'c51ea7841dcd4d274efea1bfc93a2ea5af166f25a558fb56eed8c2678a283d9d',
    'next.config.ts': '16a229fa79c98fa10baa48d4ee3f2d8c5ea0c0d05afacfcbfa22e6026b33f66f',
}
assert all(digest(root / p) == h for p, h in protected.items()), '보호 설정 원문이 달라졌습니다.'
rows = [dict(path=p, sha256=digest(root / p), bytes=(root / p).stat().st_size) for p in sorted(paths)]
result = dict(format='presentation-source-checkpoint/26', capturedAt=datetime.now(timezone.utc).isoformat(),
              complete=False, sourceCaptured=True,
              note='최종 판정 시점의 소스 지문입니다. 성능·공통 품질·GET 무쓰기·간헐 통신의 미결이 있어 전체 84개 완료를 뜻하지 않습니다. 실행 근거의 빌드 버전은 별도로 구분합니다.',
              previousCheckpoint=str(previous.relative_to(root)).replace('\\', '/'),
              sourceFiles=rows, changedSince25=[r['path'] for r in rows if old.get(r['path']) != r['sha256']],
              compiledBuild=sys.argv[1], ordinaryBuild=sys.argv[2],
              coverageRun='911327d4-0494-48aa-ad14-be0fec18c7f0', protectedFiles=protected,
              sourceFilesHash=hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest())
out = base / 'source-checkpoint-26.json'
with out.open('x', encoding='utf-8') as f:
    f.write(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(dict(output=str(out), sourceFiles=len(rows), changedSince25=len(result['changedSince25']),
                      protectedUnchanged=True), ensure_ascii=False))
