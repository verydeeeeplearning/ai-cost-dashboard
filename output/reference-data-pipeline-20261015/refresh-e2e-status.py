import json
from pathlib import Path

root = Path(__file__).resolve().parents[2]
status_path = root / 'docs/operations/reference-data-pipeline-20261015/validation-status.json'
status = json.loads(status_path.read_text(encoding='utf-8'))
suite = root / 'output/token-supply-chain-final-quality-20261013/native' / ('fixture-suites-' + status['requiredE2e']['suiteId'])
rows = []
for stage in json.loads((suite / 'required-suite-plan.json').read_text(encoding='utf-8'))['stages']:
    directory = suite / stage['name']
    result_path, proof_path = directory / 'playwright-results.json', directory / 'stage-proof.json'
    if not result_path.exists():
        continue
    stats = json.loads(result_path.read_text(encoding='utf-8'))['stats']
    proof = json.loads(proof_path.read_text(encoding='utf-8')) if proof_path.exists() else {}
    rows.append({'stage': stage['name'], 'passed': stats['expected'], 'failed': stats['unexpected'],
                 'skipped': stats['skipped'], 'stageExitCode': proof.get('exitCode'),
                 'serverExitCode': proof.get('serverExitCode'), 'failure': proof.get('failure')})
status['requiredE2e']['stageEvidence'] = rows
status_path.write_bytes((json.dumps(status, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
print(json.dumps(rows, ensure_ascii=False))
