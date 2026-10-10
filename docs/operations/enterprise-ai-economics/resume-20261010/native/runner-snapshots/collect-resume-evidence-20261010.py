from pathlib import Path
import hashlib
import json
import math
import shutil

root = Path(__file__).parent / 'enterprise-integration'
report = root / 'docs/operations/enterprise-ai-economics/resume-20261010'
native = report / 'native'
browser_runs = [
    'accfc7bb-f98f-411a-b435-01298facdaa6',
    '0fc6a04a-0677-4303-980d-69327dc62204',
    '952e4e6e-4011-4fab-87c0-e6050276ce5e',
    '9b27c0b3-69b8-4dfd-b116-824d12e2db7c',
    '30490057-726f-45de-9290-9b16a8578fd7',
]
copies = []
for run in browser_runs:
    source = root / '.data/enterprise-test-runs' / run
    destination = native / ('browser-' + run)
    paths = [source / name for name in ['launch.json', 'result.json', 'source-manifest.json', 'guard.jsonl', 'browser.log', 'server.log', 'server-journal.json']]
    paths += [p for p in (source / 'browser-run').iterdir() if p.is_file() and p.suffix in ['.json', '.png', '.csv']]
    for path in paths:
        if not path.exists():
            continue
        relative = path.relative_to(source)
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists() and target.read_bytes() != path.read_bytes():
            raise RuntimeError('보존 증거를 덮어쓸 수 없습니다: ' + str(target))
        if not target.exists():
            shutil.copyfile(path, target)
        copies.append({'source': path.relative_to(root).as_posix(), 'copy': target.relative_to(report).as_posix(), 'bytes': path.stat().st_size, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})

whole = []
for suffix in ['01a267dd-0ae3-4547-88b9-9e8d25a34e13', 'cabb473e-eadb-4f68-a1ea-ed3f1753e7b5']:
    directory = native / ('quality-' + suffix)
    source = directory / 'tests.json'
    raw = source.read_bytes()
    data = json.loads(raw)
    result = json.loads((directory / 'coverage-result.json').read_text())
    summary = {
        'source': source.relative_to(root).as_posix(),
        'sourceSha256': hashlib.sha256(raw).hexdigest(),
        'commandExitCode': result['exitCode'],
        'testReportSuccess': data['success'],
        'counts': {k: v for k, v in data.items() if k.startswith('num')},
        'fileCount': len(data['testResults']),
        'failures': [
            {'file': entry['name'], 'name': test['fullName'], 'messages': test.get('failureMessages', [])}
            for entry in data['testResults'] for test in entry['assertionResults'] if test['status'] == 'failed'
        ],
    }
    (directory / 'test-summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    whole.append(summary)

coverage_dir = native / 'quality-cabb473e-eadb-4f68-a1ea-ed3f1753e7b5'
source = coverage_dir / 'coverage/coverage-summary.json'
coverage = json.loads(source.read_bytes())
shutil.copyfile(source, coverage_dir / 'coverage-summary-preserved.json')
layers = {}
for layer, threshold in [('domain',90), ('application',90), ('infrastructure',80), ('presentation',70)]:
    rows = [(path, values['branches']) for path, values in coverage.items() if '/src/' + layer + '/' in path.replace('\\','/')]
    total = sum(row['total'] for _,row in rows)
    covered = sum(row['covered'] for _,row in rows)
    layers[layer] = {
        'branches': {'total':total, 'covered':covered, 'pct':math.floor(covered/total*10000)/100},
        'requiredPct':threshold,
        'additionalCoveredBranchesWithUnchangedDenominator': max(0, math.ceil(total*threshold/100)-covered),
        'largestUncoveredFiles': [
            {'path':path.replace('\\','/').split('/enterprise-integration/')[-1], 'branches':value}
            for path,value in sorted(rows,key=lambda row:row[1]['total']-row[1]['covered'],reverse=True)[:12]
        ],
    }
(native / 'verification-index.json').write_text(json.dumps({
    'scope':'합성 로컬 검증 기록이며 전체 55개 작업·180개 기준 완료 판정이 아닙니다.',
    'rawBrowserCopies':copies,
    'wholeRuns':[{'source':w['source'],'sha256':w['sourceSha256'],'exitCode':w['commandExitCode'],'counts':w['counts']} for w in whole],
    'coverage':layers,
    'preservedWithoutCopy':'원래 traces·개발 cache·전체 tests.json·coverage HTML은 해당 실행 폴더에서 보존합니다.',
},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('COPIED',len(copies),'FILES',sum(item['bytes'] for item in copies),'BYTES')
print('COVERAGE',json.dumps({layer:row['branches'] for layer,row in layers.items()}))
