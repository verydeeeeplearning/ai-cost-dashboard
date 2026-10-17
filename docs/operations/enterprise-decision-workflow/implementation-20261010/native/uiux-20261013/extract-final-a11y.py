from pathlib import Path
import base64
import hashlib
import json

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
run_id = '3009b768-76c4-41ed-bba0-61daaa47a3e4'
path = ROOT / f'output/playwright/{run_id}/uiux/results.json'
data = path.read_bytes()
report = json.loads(data)
def attachments(suite):
    for spec in suite.get('specs', []):
        for test in spec['tests']:
            for result in test['results']:
                for item in result.get('attachments', []):
                    yield result['status'], item
    for child in suite.get('suites', []):
        yield from attachments(child)

rows = []
for suite in report['suites']:
    for status, item in attachments(suite):
        if item['name'].endswith('-axe'):
            value = json.loads(base64.b64decode(item['body']))
            rows.append({'name': item['name'], 'testStatus': status,
                         'violations': len(value['violations']),
                         'incomplete': [{'id': row['id'], 'nodes': len(row.get('nodes', []))} for row in value['incomplete']]})
assert len(rows) == 30
assert all(row['testStatus'] == 'passed' and row['violations'] == 0 for row in rows)
out = {'runId': run_id, 'rawReport': path.relative_to(ROOT).as_posix(),
       'rawReportSha256': hashlib.sha256(data).hexdigest(),
       'scope': 'S/D02/X01 x 320/390/768/1440/1920 x light/dark',
       'rows': rows, 'accessibilityCertification': False,
       'limitation': 'incomplete는 자동 판정 불가입니다. 위반 0건을 접근성 인증·실제 사용자 검증으로 표시하지 않습니다.'}
target = HERE / 'final-a11y-matrix.json'
with target.open('x', encoding='utf-8') as stream:
    json.dump(out, stream, ensure_ascii=False, indent=2)
print(json.dumps({'matrixRows': len(rows), 'violations': 0, 'incompleteRules': sorted({entry['id'] for row in rows for entry in row['incomplete']})}))
