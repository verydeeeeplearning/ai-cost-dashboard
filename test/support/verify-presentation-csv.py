"""독립 검산 기대값의 CSV 표시와 실제 브라우저 다운로드 원문을 대조합니다."""
from pathlib import Path
from decimal import Decimal, InvalidOperation, localcontext
from datetime import datetime, timezone
import csv, json, hashlib, re, sys, uuid

base = Path('docs/operations/customer-presentation-scenarios/verification-20261016').resolve()
folder = Path(sys.argv[1]).resolve()
oracle = Path(sys.argv[2]).resolve()
assert folder.is_relative_to(base) and oracle.is_relative_to(base)
expected = json.loads(oracle.read_text(encoding='utf-8'))
assert expected['whole60NumericVerified'] and min(expected['caseChecks'].values()) > 0
labels = dict(re.findall(r"^\s*([A-Za-z_][A-Za-z_0-9]*): '([^']*)',", Path('src/presentation/enterprise/presentation-values.ts').read_text(encoding='utf-8'), re.M))
browser = {}
browser_manifests = ([Path(sys.argv[3]).resolve()] if len(sys.argv) > 3 else
    [*sorted(base.glob('browser-final07-?.json')), *sorted(base.glob('browser-final09-overlay*.json')),
     *sorted(base.glob('browser-final10-H-*.json'), key=lambda p:p.stat().st_mtime)])
assert browser_manifests and all(file.is_relative_to(base) for file in browser_manifests)
for file in browser_manifests:
    for row in json.loads(file.read_text(encoding='utf-8'))['rows']:
        browser[row['key']] = row
assert set(browser) == {f'CS-{family}{n:02d}' for family in 'ABCDEFGHIJ' for n in range(1,7)}
errors, checks, files, skipped = [], [], [], []
digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
with localcontext() as context:
    context.prec = 60
    for family in 'ABCDEFGHIJ':
        for n in range(1,7):
            key = f'CS-{family}{n:02d}'
            path = folder / (key+'.csv')
            rows = list(csv.reader(path.read_text(encoding='utf-8-sig').splitlines()))
            valid = path.read_bytes().startswith(b'\xef\xbb\xbf') and rows[0] == ['사례','구분','항목','값'] and len(rows)>1 and all(len(r)==4 and r[0]==key for r in rows[1:])
            if not valid: errors.append(dict(case=key,kind='shape_or_case'))
            if re.search('시연|합성|mock|demo', '\n'.join(','.join(r) for r in rows), re.I): errors.append(dict(case=key,kind='origin_marker'))
            ui = Path(browser[key]['download'])
            same = digest(path) == digest(ui)
            if not same: errors.append(dict(case=key,kind='browser_bytes_differ',source=str(ui)))
            numeric = []
            for r in rows[1:]:
                try: numeric.append(Decimal(r[3]))
                except InvalidOperation: pass
            textvalues = {r[3] for r in rows[1:]}
            count=0
            for item in [r for r in expected['checks'] if r['case']==key]:
                value = item['expected']
                reference_only = isinstance(value, (list,dict)) or (isinstance(value,str) and re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',value))
                not_csv_scope = item['path'] in ['budget.reconcile','execution.observations','originalDraft.candidates'] or (key=='CS-J03' and item['path'].startswith('fixedCost.'))
                if reference_only or not_csv_scope or isinstance(value,bool) or value is None or (item['path'].endswith('.status') and isinstance(value,int)) or item['path'].startswith('gpu.'):
                    skipped.append(dict(case=key,path=item['path'],reason='관계·내부상태는독립산술검사에서확인하며CSV열로간주하지않음')); continue
                try:
                    number = Decimal(str(value))
                    present = any(abs(number - v) <= Decimal('0.000000000001') for v in numeric)
                except InvalidOperation:
                    present = labels.get(str(value),str(value)) in textvalues
                count += 1
                checks.append(dict(case=key,path=item['path'],expected=value,present=present))
                if not present: errors.append(checks[-1])
            if count == 0: errors.append(dict(case=key,kind='zero_expected_value_checks'))
            files.append(dict(case=key,csv=str(path),sha256=digest(path),rows=len(rows)-1,browser=str(ui),browserSha256=digest(ui),browserMatches=same,expectedValueChecks=count))
output=base/('csv-verification-'+str(uuid.uuid4())+'.json')
result=dict(format='independent-csv-and-browser/1',createdAt=datetime.now(timezone.utc).isoformat(),oracle=str(oracle),oracleSha256=digest(oracle),scope='숫자 정답은 별도의 독립 산술 proof에서 읽습니다. 이 검사는 사례별 CSV 표시와 브라우저 바이트 일치를 확인하며 계산 엔진을 가져오지 않습니다.',sourceHash=digest(Path(__file__)),files=files,checks=checks,skipped=skipped,errors=errors)
output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(output=str(output),cases=len(files),checks=len(checks),browserMatches=sum(r['browserMatches'] for r in files),errors=errors),ensure_ascii=True))
sys.exit(1 if errors else 0)
