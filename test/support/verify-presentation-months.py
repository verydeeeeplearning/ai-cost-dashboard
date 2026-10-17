"""저장된 월간 입력과 정상 명령 receipt를 독립 정수·Decimal 연산으로 대사합니다."""
from pathlib import Path
from decimal import Decimal as D
from datetime import datetime
import hashlib
import json
import sys
import uuid

p = Path('.data/enterprise-test-runs/2a37989d-1d87-47c4-bfc6-e010a7e48832/full-seed-journal/monthly.json')
rows = json.loads(p.read_text(encoding='utf-8'))['value']
checks, errors = [], []

def check(key, field, actual, expected):
    if isinstance(expected, D):
        expected = str(expected)
        passed = actual is not None and D(str(actual)) == D(expected)
    else:
        passed = actual == expected
    value = dict(key=key, field=field, actual=actual, expected=expected, passed=passed)
    checks.append(value)
    if not passed:
        errors.append(value)

check('all', 'bundleCount', len(rows), 36)
check('all', 'uniqueServices', len({r['serviceKey'] for r in rows}), 12)
check('all', 'uniqueMonths', sorted({r['month'] for r in rows}), ['2026-07', '2026-08', '2026-09'])
check('all', 'uniqueBundleKeys', len({(r['serviceKey'],r['month']) for r in rows}), 36)
for row in rows:
    raw, context = row['inputs'], row['outcome']
    key = row['serviceKey'] + ':' + row['month']
    check(key, 'sourcePlanBeforePeriod', datetime.fromisoformat(raw['planOrigin']['asOf'].replace('Z','+00:00')) < datetime.fromisoformat(context['period']['start']), True)
    for phase, qname, lname in [('planned','plannedQuality','baselineLabor'),('actual','actualQuality','actualLabor')]:
        source = raw[phase]
        if source is None:
            check(key, phase+'.qualityMissing', row[qname], None)
            check(key, phase+'.laborMissing', row[lname], None)
            check(key, phase+'.costMissing', row['costs'][phase], None)
            continue
        check(key, phase+'.inputTokens', source['inputTokens'], D(source['calls'])*D(raw['inputTokensPerCall']))
        check(key, phase+'.outputTokens', source['outputTokens'], D(source['calls'])*D(raw['outputTokensPerCall']))
        check(key, phase+'.jointWithinQuality', D(source['jointPassed']) <= D(source['qualityPassed']), True)
        check(key, phase+'.jointWithinSlo', D(source['jointPassed']) <= D(source['sloPassed']), True)
        check(key, phase+'.populationBounds', D(source['qualityPassed']) <= D(raw['demand']), True)
        quality, labor = row[qname]['revision'], row[lname]['revision']
        for name, revision in [('quality',quality),('labor',labor)]:
            check(key, phase+'.'+name+'.period', revision['period'], context['period'])
            check(key, phase+'.'+name+'.population', revision['populationId'], context['populationId'])
            check(key, phase+'.'+name+'.service', revision['serviceId'], context['service']['entityId'])
            check(key, phase+'.'+name+'.basis', revision['datumBasis'], 'assumed')
            check(key, phase+'.'+name+'.mode', revision['dataMode'], 'demo')
        qr = quality['records'][0]
        for field, source_field in [('populationCount','demand'),('qualityPassedCount','qualityPassed'),('sloPassedCount','sloPassed'),('jointPassedCount','jointPassed')]:
            check(key, phase+'.'+field, qr[field], D(raw['demand'] if source_field=='demand' else source[source_field]))
        check(key, phase+'.laborSum', str(sum((D(r['value']['quantity']) for r in labor['records']),D(0))), sum(map(D,source['labor'].values()),D(0)))
        cost = row['costs'][phase]
        original = sum((D(line['originalAmount']['value']['amount']) for line in cost['ledger']['revision']['lines']),D(0))
        check(key, phase+'.inputCost', str(original), D(source['reportedPeriodCost']))
        check(key, phase+'.evaluatedCost', cost['evaluation']['document']['result']['total']['value']['amount'], original)
    if raw['correctedCost']:
        corrected = row['costs']['corrected']
        check(key,'correctedCost',corrected['evaluation']['document']['result']['total']['value']['amount'],D(raw['correctedCost']))
        check(key,'oldCostPreserved',row['costs']['actual']['evaluation']['document']['result']['total']['value']['amount'],D(raw['actual']['reportedPeriodCost']))

output=Path('docs/operations/customer-presentation-scenarios/verification-20261016')/('months-'+str(uuid.uuid4())+'.json')
output.write_text(json.dumps(dict(input=str(p),inputHash=hashlib.sha256(p.read_bytes()).hexdigest(),sourceHash=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),bundles=36,checks=checks,errors=errors,boundary='normal seed command receipts and their original inputs; no model trace or current HTTP read implied'),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(output=str(output),checks=len(checks),errors=errors),ensure_ascii=True))
sys.exit(1 if errors else 0)
