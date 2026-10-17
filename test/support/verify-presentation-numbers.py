"""일반 API 입력으로 독립 계산합니다. 제품의 계산 함수나 결과 캐시를 가져오지 않습니다."""
from pathlib import Path
from decimal import Decimal, localcontext, ROUND_FLOOR, ROUND_HALF_EVEN, ROUND_CEILING
from datetime import datetime
import json
import sys
import hashlib
import uuid

D = Decimal
root = Path(sys.argv[1]).resolve()
base = Path('docs/operations/customer-presentation-scenarios/verification-20261016').resolve()
assert root.is_relative_to(base) and root.name.startswith('readbacks-')
checks, errors, completed = [], [], []
extra_file = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
extra = json.loads(extra_file.read_text(encoding='utf-8'))['documents'] if extra_file else {}
journal_root = Path('.data/enterprise-test-runs/2a37989d-1d87-47c4-bfc6-e010a7e48832/full-seed-journal')
portfolio_inputs = {v['catalogKey']:v['portfolio']['revision'] for v in json.loads((journal_root/'portfolio.json').read_text(encoding='utf-8'))['value']}
review_receipts = {v['catalogKey']:v for v in json.loads((journal_root/'reviews.json').read_text(encoding='utf-8'))['value']}


def check(case, path, actual, expected, basis):
    if isinstance(actual,Decimal):actual=str(actual)
    if isinstance(expected, Decimal):
        passed = actual is not None and abs(D(str(actual)) - expected) <= D('0.000000000001')
        expected = str(expected)
    else:
        passed = actual == expected
    row = dict(case=case, path=path, actual=actual, expected=expected, basis=basis, passed=passed)
    checks.append(row)
    if not passed:
        errors.append(row)


def number(v):
    while isinstance(v,dict):v=v.get('value',v.get('amount'))
    return D(str(v))


def instant(text):return datetime.fromisoformat(text.replace('Z','+00:00'))


def amount(value):
    if 'amount' in value:return number(value['amount'])
    if value.get('status')=='calculated':return number(value['value']['amount'])
    return number(value['knownPartial']['amount']) if value.get('knownPartial') else None


def objects(value):
    if isinstance(value,dict):
        yield value
        for child in value.values():yield from objects(child)
    elif isinstance(value,list):
        for child in value:yield from objects(child)


def api_cost(case,sections):
    # 계획 사용량은 카탈로그와 원시 입력 계약입니다. 가격은 고정 공개 파일을 읽습니다.
    inputs={'CS-A01':(2000,3000,3000,500,1,3),'CS-A03':(5000,3000,30000,1000,3,3),'CS-A04':(30000,10000,10000,1000,1,1),'CS-A05':(12000,3000,3000,500,1,1),'CS-A06':(8000,3000,3000,500,1,3)}
    prices=json.loads(Path('src/infrastructure/reference-data/public-economic/claude-api-2026-10-16.json').read_text(encoding='utf-8'))
    rates={1:prices['models'][0],3:prices['models'][1]};unit=number(prices['unitQuantity'])
    if case=='CS-A02':
        benchmark=json.loads(Path('src/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json').read_text(encoding='utf-8'))
        curve=next(c for c in benchmark['curves'] if c['model']=='minimaxm3' and c['hardwareId']=='h100' and c['framework']=='vllm' and c['precision']=='fp8' and c['isl']==8192 and c['osl']==1024 and any(p[0]=='50.23541' and p[2]==16 for p in c['points']))
        throughput=number(next(p[1] for p in curve['points'] if p[0]=='50.23541' and p[2]==16))
        quotes=json.loads(Path('src/infrastructure/reference-data/public-economic/aws-ec2-tokyo-gpu-2026-10-11.json').read_text(encoding='utf-8'))
        quote=next(q for q in objects(quotes) if q.get('instanceType')=='p5.48xlarge' and 'rawRate' in q)
        ceil=lambda n:n.to_integral_value(rounding=ROUND_CEILING)
        monthly=ceil(D(200000)*D(9216)*D('1.2')/(throughput*D(3600)*D(744)*D('.65')))
        peak=ceil(D(1800)*D(9216)*D('1.2')/(D(60)*throughput*D('.65')))
        units=ceil(max(monthly,peak)/number(quote['gpusPerUnit']))
        expected=[D(200000)*(D(8192)*number(rates[1]['input'])+D(1024)*number(rates[1]['output']))/unit,units*D(744)*number(quote['rawRate'])]
        check(case,'gpu.monthlyRequired',monthly,D(2),'요청×총 토큰/관측 처리율/가동 시간/이용률×여유')
        check(case,'gpu.peakRequired',peak,D(605),'60초 최고 구간의 처리량과8GPU 인스턴스 단위')
    else:
        n,base,changed,out,bp,cp=map(D,inputs[case])
        baseline,comparison=rates[int(bp)],rates[int(cp)]
        input_rate=number(comparison['input']);output_rate=number(comparison['output'])
        if case=='CS-A04':input_rate=D('.3')*input_rate+D('.6')*number(comparison['cacheRead'])+D('.1')*number(comparison['cacheWrite300'])
        if case=='CS-A05':input_rate=number(comparison['batchInput']);output_rate=number(comparison['batchOutput'])
        expected=[n*(base*number(baseline['input'])+out*number(baseline['output']))/unit,n*(changed*input_rate+out*output_rate)/unit]
    costs=[s for s in sections if s['key'].startswith('cost-')]
    for s,value in zip(costs,expected):
        check(case,s['key']+'.total',amount(s['value']['document']['result']['total']),value,'고정 공개 API단가×계획 토큰; 캐시/배치의 과금 조건; GPU 인스턴스 올림')
        check(case,s['key']+'.wholeTca',s['value']['document']['result']['claimEligibility']['realizedSavings'],False,'계획 직접비로 실현 성과를 주장하지 않음')
    table=next(s['value']['table'] for s in sections if s['key']=='workflow')
    for row,value in zip(table,expected):check(case,'workflow.'+row['alternativeRevisionId'],amount(row['cost']),value,'TCA와 고정 안건의 같은 원가')


def months(a,b):
    x,y=instant(a),instant(b)
    return D((y.year-x.year)*12+y.month-x.month)


def ledger_total(ledger):
    total=D(0);unknown=[]
    b=ledger['boundary'];start,end=instant(b['period']['start']),instant(b['period']['end'])
    for line in ledger['revision']['lines']:
        if line['inclusion']!='separate':continue
        cost=line['originalAmount']
        if cost['status']!='calculated':unknown.append(cost.get('reasonCode'));continue
        value=number(cost['value']['amount'])
        if cost['value']['currency']!=b['reportingCurrency']:
            if not line['fx']:unknown.append('CHARGE_FX_REQUIRED');continue
            value*=number(line['fx']['rate'])
        if b['recognitionBasis']=='nominal_cash':
            if not line.get('cashDate'):unknown.append('PAYMENT_TIMING_UNCONFIRMED');continue
            if not start<=instant(line['cashDate'])<end:continue
        else:
            p=line['servicePeriod'];a,z=max(start,instant(p['start'])),min(end,instant(p['end']))
            if z<=a:continue
            if line['recognitionPolicy']=='equal_months':value*=months(a.isoformat(),z.isoformat())/months(p['start'],p['end'])
            elif a!=instant(p['start']) or z!=instant(p['end']):unknown.append('PARTIAL_PERIOD_POLICY_MISSING');continue
        if line['chargeType']=='credit':value=-abs(value)
        total+=value
    return total,unknown


def full_cost(case,sections):
    for s in sections:
        v=s['value'];expected,unknown=ledger_total(v['ledger']);observed=v['document']['result']['total']
        check(case,s['key']+'.total.status',observed['status'],'unknown' if unknown else 'calculated','누락·환산·부분 기간의 입력 조건')
        if unknown:
            check(case,s['key']+'.total.reason',observed['reasonCode'] in unknown,True,'원시 비용 행의 미확인 사유')
            if expected:check(case,s['key']+'.knownPartial',amount(observed),expected,'확인한 행만 더하고 포함 비용은 중복 제외')
        else:check(case,s['key']+'.total',amount(observed),expected,'현금 발생일/비용 기간·월할·환산·중복 제외의 독립 합계')


def contracts(case,sections):
    revisions={s['value']['revision']['id']:s['value']['revision'] for s in sections if s['value'].get('revision',{}).get('paymentEvents') is not None}
    policies={v['contractRevision']['revisionId']:v for k,v in extra.items() if 'contract-recognition-policies/' in k}
    for s in sections:
        v=s['value'];manifest=v.get('inputManifest')
        if not manifest or 'asOf' not in manifest or 'period' not in manifest:continue
        r=v['result'];start=max(instant(manifest['period']['start']),instant(manifest['asOf']));end=instant(manifest['period']['end'])
        for side,cash_key in [('keep','keepCash'),('change','switchCash')]:
            selected=[revisions[p['revisionId']] for p in manifest[side]]
            if side=='change':
                # 교체 입력에 빠져도 기존 미지급 의무는 자동 소멸하지 않습니다.
                ids={x['id'] for x in selected}
                selected += [revisions[p['revisionId']] for p in manifest['keep'] if p['revisionId'] not in ids]
            cash=D(0);sunk=D(0);period=D(0);timing=False
            for revision in selected:
                policy=policies.get(revision['id']);events={e['id']:e for e in revision['paymentEvents']}
                for event in events.values():
                    if event['at'] is None:timing=True;continue
                    at=instant(event['at']);value=number(event['amount']['amount'])
                    if start<=at<end:cash+=value
                    if at<start and event['paymentStatus']=='settled' and value<0:sunk-=value
                if policy:
                    for line in policy['lines']:
                        if line['inclusion']!='included':continue
                        event=events[line['cashEventId']];p=line['servicePeriod'];a,z=max(start,instant(p['start'])),min(end,instant(p['end']))
                        if z>a:
                            value=-number(event['amount']['amount'])
                            period+=value*months(a.isoformat(),z.isoformat())/months(p['start'],p['end']) if policy['method']=='equal_months' else value
            check(case,s['key']+'.cash.'+side,amount(r['cash'][cash_key]),cash,'고정 계약 지급 사건의 반개구간 합계; 부호와 발생 시점 보존')
            check(case,s['key']+'.sunk.'+side,amount(r['sunk'][side]),sunk,'기준 시점 전의 이미 지급한 현금과 향후 지출을 분리')
            observed=r['periodCosts'][side]
            if observed.get('status')=='calculated' and all(p['revisionId'] in policies for p in manifest[side]):
                check(case,s['key']+'.periodCost.'+side,amount(observed),period,'계약 서비스 기간과 비교 기간의 독립 월할')
            if timing:check(case,s['key']+'.unknownTiming.'+side,r['cash'][cash_key]['status'],'unknown','지급일이 없는 현금을 확정하지 않음')
        check(case,s['key']+'.realizedSavings',r['claimEligibility']['realizedSavings'],False,'계획 계약 조건은 실현 절감이 아님')


def portfolio(case,sections):
    original=portfolio_inputs[case];v=next(s['value']['document']['result'] for s in sections if s['key']=='portfolio')
    check(case,'portfolio.sourceRevision',v['inputManifest']['portfolioRevisionId'],original['id'],'원래 조합 입력 개정과 고정 평가 연결')
    definitions=[(D(3000000),D(3000)),(D(4000000),D(4200)),(D(5000000),D(3600)),(D(0),D(1200))]
    if case=='CS-F05':definitions=[(D(8000000),D(4800)),(D(12000000),D(7200))]
    if case=='CS-F06':definitions=[(D(10000000),None)]
    selected=set(original['selectedChoiceIds']);chosen=[(c,x) for c,x in zip(original['choices'],definitions) if c['id'] in selected]
    cash=sum((x[0]*number(c['scale']) for c,x in chosen),D(0));period=D(0)
    if original['resourcePoolRevisionIds']:
        pool=json.loads((root/'CS-D04.json').read_text(encoding='utf-8'))['sections'][0]['value']['revision']
        for line in pool['costLines']:
            if line['recognitionBasis']=='cash':cash+=number(line['cost']['value']['amount'])
            if line['recognitionBasis']=='period_cost':period+=number(line['cost']['value']['amount'])
    human=None if any(x[1] is None for c,x in chosen) else sum((x[1]*number(c['scale']) for c,x in chosen),D(0))
    check(case,'portfolio.cash',amount(v['costs']['cash']),cash,'원시 후보 투자액×비율+같은 원천의 공유 비용; 결과값을 기대값으로 복사하지 않음')
    check(case,'portfolio.periodCost',amount(v['costs']['period_cost']),period if original['resourcePoolRevisionIds'] else None,'현금 입력을 기간 원가로 자동 승격하지 않음')
    check(case,'portfolio.human',v['humanMinutesByRole'].get('operator'),human,'고정 후보 공수×적용 비율; 미확인 공수 유지')
    missing=sorted({dep for c,x in chosen for dep in c['dependsOnChoiceIds'] if dep not in selected})
    check(case,'portfolio.missingDependencies',sorted(v['missingDependencyChoiceIds']),missing,'선택 집합의 의존 항목 차집합')
    outcomes=[]
    for constraint in original['constraints']:
        value=cash if constraint['kind']=='cash' else human
        limit=number(constraint['limit'])
        status='unknown' if value is None else 'violated' if value>limit else 'feasible'
        outcomes.append(status)
        actual=next(x for x in v['constraints'] if x['id']==constraint['id'])
        check(case,'portfolio.constraint.'+constraint['kind'],actual['status'],status,'실제 필요량과 해당 역할·현금 한도의 독립 비교')
    status='violated' if missing or 'violated' in outcomes else 'unknown'
    check(case,'portfolio.status',v['status'],status,'한도·의존 위반 우선, 품질 근거는 미확인')
    check(case,'portfolio.realizedRoi',v['claimEligibility']['realizedRoi'],False,'조합 선택이 실현 ROI를 뜻하지 않음')
    for s in sections:
        if not s['key'].startswith('cash-flow'):continue
        m=s['value']['inputManifest'];r=s['value']['result'];plans=[x['revision']['plan'] for k,x in extra.items() if 'capital-plans/' in k]
        lease=next(x for x in plans if x['kind']=='lease');purchase=next(x for x in plans if x['kind']=='purchase')
        flows=[-number(purchase['purchasePrice']),number(lease['monthlyRent'])*12,number(lease['monthlyRent'])*12]
        check(case,s['key']+'.cashTotal',amount(r['cashTotal']),sum(flows,D(0)),'원래 임대 12개월×2와 신규 구매 현금 차이')
        rate=m['policy']['rate']
        if rate is None:check(case,s['key']+'.npv.status',r['npv']['status'],'unknown','할인율 미입력은 0%가 아님')
        else:check(case,s['key']+'.npv',amount(r['npv']),sum((x/(D(1)+number(rate))**i for i,x in enumerate(flows)),D(0)),'시점0·1·2 현금의 독립 현재가치 합계')


def followup(case,sections):
    if case=='CS-G06':
        ledger=next(s['value'] for s in sections if s['key']=='ledger');v=next(s['value'] for s in sections if s['key']=='comparison')
        decision=next(s['value'] for s in sections if s['key']=='billing')
        alternative=next(a for a in decision['alternatives'] if a['id']==decision['revision']['baselineAlternativeRevisionId'])
        planned=sum((number(l['cost']['value']['amount']) for c in alternative['components'] for l in c['costLines'] if l['inclusion']=='included' and l['recognitionBasis']==decision['revision']['costBasis'] and l['cost']['status']=='calculated'),D(0))
        events={r['mapping']['economicEventId']:number(r['original']['amount']) for r in v['records'] if r['original']['costKind']=='invoiced_cost'}
        actual=sum(events.values(),D(0))
        check(case,'billing.actualLedger',ledger_total(ledger)[0],actual,'선택 청구 표현과 정상 원가 원장의 같은 경제 사건')
        for key,value in [('planned',planned),('actual',actual),('delta',actual-planned)]:check(case,'billing.'+key,v['costComparison'][key],value,'같은 경제 사건의 확정 청구 표현만 사용; 사용 추정100과 청구110을 더하지 않음')
        check(case,'billing.realizedRoi',v['realizedRoi']['status'],'unknown','완료 가치 근거가 없으면 ROI 미확인')
        return
    for s in sections:
        if not isinstance(s['value'].get('document'),dict) or 'selection' not in s['value']['document']:continue
        d=s['value']['document'];r=d['result'];selection=d['selection']
        datasets={v['revision']['id']:v['revision'] for k,v in extra.items() if 'measurement-datasets/' in k}
        ledgers={v['revision']['id']:v for k,v in extra.items() if 'tca-ledger-revisions/' in k}
        planned=ledgers.get(selection['adjustedPlanLedgerRevisionId']);actual=ledgers.get(selection['actualCostLedgerRevisionId'])
        if planned and actual and planned['boundary']['period']==actual['boundary']['period']:
            p,pu=ledger_total(planned);a,au=ledger_total(actual)
            if not pu and not au and r['cost']['status']=='calculated':
                for key,value in [('planned',p),('actual',a),('delta',a-p)]:check(case,s['key']+'.cost.'+key,r['cost'][key],value,'고정된 계획·관측 원가 행을 독립 합산해 차이 계산')
        for field,result_key in [('actualOutcomeDatasetRevisionId','actual'),('adjustedOutcomeDatasetRevisionId','planned')]:
            dataset=datasets.get(selection[field])
            if dataset and r['outcome']['status']=='calculated':
                rows=[x for x in dataset['records'] if x['kind']=='quality']
                expected=sum((number(x['jointPassedCount']) for x in rows),D(0))
                check(case,s['key']+'.outcome.'+result_key,r['outcome'][result_key],expected,'같은 모집단의 공동 품질·응답 통과 건수')
        if selection['actualOutcomeDatasetRevisionId'] is None:check(case,s['key']+'.missingOutcome',r['outcome']['status'],'unknown','관측 없는 완료 건수는 0이 아님')
        if case=='CS-G05':check(case,s['key']+'.mismatch',r['cost']['status'],'unknown','관측 기간 불일치로 비교를 제한')
        labor=[datasets.get(selection[k]) for k in ['adjustedLaborDatasetRevisionId','actualLaborDatasetRevisionId']]
        if all(labor) and r['labor']['status']=='calculated':
            values=[sum((number(x['value']['quantity']) for x in d['records'] if x['kind']=='labor'),D(0)) for d in labor]
            for key,value in [('baseline',values[0]),('actual',values[1]),('saved',values[0]-values[1])]:check(case,s['key']+'.labor.'+key,r['labor'][key],value,'원시 역할별 인분 합계와 차이; 현금 절감과 분리')
        check(case,s['key']+'.realizedSavings',r['claimEligibility']['realizedSavings'],False,'차이 관측이 인과 효과·실현 절감을 뜻하지 않음')


def review(case,sections):
    if case=='CS-J06':
        check(case,'restricted.status',next(s['status'] for s in sections if s['status']==403),403,'회수한 원문은 차단하고 별도 적법 안건을 유지')
    record=next(s['value'] for s in sections if s['key']=='decision')
    if case=='CS-J01':
        check(case,'originalDraft.state',record['revision']['state'],'draft','원래 초안은 미보완 상태')
        check(case,'originalDraft.candidates',len(record['alternatives']),1,'원래 대안 부재를 성공 평가로 채우지 않음')
        return
    for alternative in record['alternatives']:
        if case!='CS-J03':check(case,'outcome.'+alternative['id'],alternative['outcome']['status'],'unknown','검토·선택 뒤에도 실제 완료 관측은 미확인')
    fixed=next((value for key,value in extra.items() if f"/decision-cases/{record['decisionCase']['id']}/evaluations/" in key),None)
    if fixed:
        for alternative in record['alternatives']:
            lines=[line for component in alternative['components'] for line in component['costLines'] if line['inclusion']=='included' and line['recognitionBasis']==record['revision']['costBasis']]
            expected=sum((number(line['cost']['value']['amount']) for line in lines if line['cost']['status']=='calculated'),D(0))
            observed=next(row for row in fixed['document']['result']['alternativeResults'] if row['alternativeRevisionId']==alternative['id'])
            if alternative['costCoverage']!='unknown' and not alternative['missingCostFields'] and all(line['cost']['status']=='calculated' for line in lines):
                check(case,'fixedCost.'+alternative['id'],amount(observed['totalCost']),expected,'원래 안건의 같은 인식 기준 원가 행을 독립 합산')
    for s in sections:
        if s['key']=='execution':
            check(case,'execution.state',s['value']['fields']['state'],'planned','선택 뒤 계획만 생성, 적용 관측은 없음')
            check(case,'execution.observations',len(s['value']['observations']),0,'실제 실행·지급으로 상태를 승격하지 않음')
        if s['key']=='budget':
            b=s['value']['summary'];check(case,'budget.reconcile',amount(b['remaining']),amount(b['limit'])-amount(b['limitUsed']),'한도=사용 한도+잔여액')
            check(case,'budget.cashPaid',amount(b['cashPaid']),D(0),'예산 연결은 지급이 아님')
    selected=next((s['value'] for s in sections if s['key']=='selection'),None)
    if selected:check(case,'selection.type',selected['selectionType'],'select','기존 선택 기록과 계획·승인을 분리')


def operating(case, sections):
    for section in sections:
        v = section['value']
        r = v.get('revision', {})
        if r.get('kind') != 'operating_model':
            continue
        p, result = r['assisted'], v['summary']['time']
        n, q = number(p['demand']['value']), number(p['acceptedFraction'])
        retry = p['retryPolicy']
        calls = n * sum((number(retry['retryFraction']) ** i for i in range(retry['maxAdditionalAttempts'] + 1)), D(0))
        expected = {
            'inquiries': n, 'calls': calls,
            'inputTokens': calls * number(p['inputTokensPerCall']),
            'outputTokens': calls * number(p['outputTokensPerCall']),
            'acceptedItems': n*q, 'fallbackItems': n*(1-q),
            'baselineMinutes': n*number(p['baselineMinutesPerItem']),
            'reviewMinutes': n*number(p['reviewMinutesPerItem']),
            'acceptedAdjustmentMinutes': n*q*number(p['acceptedAdjustmentMinutesPerItem']),
            'fallbackMinutes': n*(1-q)*number(p['fallbackMinutesPerItem']),
            'operationsMinutes': number(p['operationsMinutes']),
        }
        expected['alternativeMinutes'] = sum(expected[k] for k in ['reviewMinutes','acceptedAdjustmentMinutes','fallbackMinutes','operationsMinutes'])
        expected['netMinutes'] = expected['baselineMinutes'] - expected['alternativeMinutes']
        for k, value in expected.items():
            check(case, section['key']+'.summary.time.'+k, result[k], value, '건수×분기별 단위 공수; 유한 재시도 횟수×건당 토큰')
        threshold = (number(p['reviewMinutesPerItem'])+number(p['fallbackMinutesPerItem'])+number(p['operationsMinutes'])/n-number(p['baselineMinutesPerItem']))/(number(p['fallbackMinutesPerItem'])-number(p['acceptedAdjustmentMinutesPerItem']))
        check(case, section['key']+'.threshold', v['summary']['humanTimeThreshold'].get('fraction'), threshold, '비교 공수=기준 공수 방정식')
        check(case, section['key']+'.availableRedeploymentMinutes', v['summary']['availableRedeploymentMinutes'], max(expected['netMinutes'],D(0)), '순공수가 양수일 때만 재투입 가능')


def allocation(case, sections):
    if case == 'CS-D05':
        pool = next(s['value']['revision'] for s in sections if s['key'] == 'pool')
        usages = [s['value']['revision'] for s in sections if s['key'].startswith('usage-')]
        summary = next(s['value']['result'] for s in sections if s['key'] == 'capacity-summary')
        capacity = number(pool['capacity']['value'])
        demand = sum((number(r['quantity']['value']) for r in usages if r['kind'] == 'demand'), D(0))
        reserved = sum((number(r['quantity']['value']) for r in usages if r['kind'] == 'reservation'), D(0))
        check(case, 'capacity-summary.capacity', summary['capacity'], capacity, '고정 자원의 가용100 GPU시간')
        check(case, 'capacity-summary.demand', summary['demand'], demand, '두 업무의 수요60+50을 합산; 예약을 수요에 다시 더하지 않음')
        check(case, 'capacity-summary.reservation', summary['reservation'], reserved, '두 업무의 예약60+50을 별도 합산')
        check(case, 'capacity-summary.capacityStatus', summary['capacityStatus'], 'violated' if demand > capacity else 'feasible', '수요110>가용100이므로 용량초과')
        check(case, 'capacity-summary.actual', summary['actual'], None, '수요·예약을 실제 사용으로 표시하지 않음')
        check(case, 'capacity-summary.utilization', summary['utilization'], None, '실제 사용 미관측은 이용률0이 아님')
        check(case, 'capacity-summary.technicalSloValidated', summary['technicalSloValidated'], False, '예약 집계는 기술 SLO 검증이 아님')
        check(case, 'capacity-summary.sameBasis', all(r['poolRevisionId'] == pool['id'] and r['quantity']['period'] == pool['period'] and r['quantity']['unit'] == pool['unit'] for r in usages), True, '같은 자원·고정기간·GPU시간의 네 개 원시 입력')
        return
    pools = {s['value']['revision']['id']:s['value']['revision'] for s in sections if 'costLines' in s['value'].get('revision',{})}
    for section in sections:
        v = section['value']; r = v.get('revision',{})
        if 'sourceCostLineId' not in r:
            continue
        pool = pools[r['poolRevisionId']]
        line = next(x for x in pool['costLines'] if x['id']==r['sourceCostLineId'])
        amount = number(line['cost']['value']['amount']); minor=number(r['policy']['minorUnit'])
        weights = {x['serviceRevisionId']:number(x['weight']) for x in r['recipients']}
        divisor = sum(weights.values()) if r['policy']['kind']=='weighted' else D(1)
        exact = {k:amount*w/divisor/minor for k,w in weights.items()}
        units = {k:x.to_integral_value(rounding=ROUND_FLOOR) for k,x in exact.items()}
        target = sum(exact.values()).to_integral_value(rounding=ROUND_HALF_EVEN)
        order = sorted(exact,key=lambda k:(-(exact[k]-units[k]),k))
        for k in order[:int(target-sum(units.values()))]:
            units[k]+=1
        actual = {x['id']:x['amount']['amount'] for x in v['result']['allocations']}
        for k in sorted(weights):
            check(case, section['key']+'.allocations.'+k, actual[k], units[k]*minor, '원천 금액×비율/가중치; 최소 단위 아래 절사 후 최대 나머지와 고정 ID 순서')
        check(case, section['key']+'.total',v['result']['total']['amount'],amount,'원천 비용 입력')
        check(case, section['key']+'.unallocated',v['result']['unallocated']['amount'],amount-target*minor,'원천 총액−배부 합계')


def measurement(case, sections):
    for section in sections:
        v=section['value'];r=v.get('revision',{});kind=r.get('measurementKind')
        if not kind:
            continue
        if kind=='quality':
            if any(row['sampleMethod']!='full_population' and number(row['eligibleCount'])<number(row['populationCount']) for row in r['records']):
                check(case,section['key']+'.outcome.reasonCode',v['outcome'].get('reasonCode'),'SAMPLE_SCOPE_INCOMPLETE','표본 400개는 모집단 1,000개의 전수 공동 결과가 아님')
            elif all(row['jointPassedCount'] is not None and row['jointBasis']=='direct_joint' for row in r['records']):
                expected=sum((number(row['jointPassedCount']) for row in r['records']),D(0))
                check(case,section['key']+'.outcome',v['outcome'].get('value'),expected,'직접 공동 판정의 통과 건수 합계')
            else:
                check(case,section['key']+'.outcome.status',v['outcome']['status'],'unknown','공동 판정이 없으면 주변 비율을 곱하지 않음')
        elif kind=='outcome':
            accepted={row['outcomeId'] for row in r['records'] if row['status']=='accepted' and row['qualityPassed'] is True and row['sloPassed'] is True}
            check(case,section['key']+'.outcome',v['outcome'].get('value'),D(len(accepted)),'성공 시도의 결과 ID 집합을 한 번씩 집계')
        else:
            check(case,section['key']+'.outcome.status',v['outcome']['status'],'unknown','공수 자료를 완료 건수로 사용하지 않음')


def commercial(case, sections):
    p=next(s['value']['revision']['fields'] for s in sections if s['key']=='inputs')
    result=next(s['value']['result'] for s in sections if s['key']=='plan')
    reason = 'UNIT_MAPPING_UNKNOWN' if p['unit']!='effective_completion' and not p.get('outcomeUnitsPerBillingUnit') else 'WILLINGNESS_TO_PAY_UNKNOWN' if p['priceBasis']=='public_competitor' else None
    if reason:
        check(case,'plan.reasonCode',result.get('reasonCode'),reason,'단위 대응과 고객 지불 의사의 근거 조건')
        return
    delivered=number(p['demand'])*number(p['qualityRate'])
    if p['overagePolicy']=='block' and p['unitLimit'] is not None:
        delivered=min(delivered,number(p['unitLimit']))
    billable=max(D(0),delivered-number(p['includedUnits']))
    charge=D(0); lower=D(0); remaining=billable
    if p.get('priceTiers'):
        for tier in p['priceTiers']:
            width=remaining if tier['upTo'] is None else number(tier['upTo'])-lower
            quantity=min(remaining,width);charge+=quantity*number(tier['price']);remaining-=quantity
            if tier['upTo'] is not None:lower=number(tier['upTo'])
            if remaining<=0:break
    else:charge=billable*number(p['price'])
    revenue=number(p['baseFee'])+charge-number(p['discount'])-number(p['refund'])
    total=number(p['cost']['amount'])+(D(0) if p['cost']['supportIncluded'] or p['supportCost'] is None else number(p['supportCost']))
    effective=delivered*(D(1) if p['unit']=='effective_completion' else number(p['outcomeUnitsPerBillingUnit']))
    expected={'deliveredUnits':delivered,'effectiveCompletionUnits':effective,'expectedRevenue':revenue,'scopeMargin':revenue-total,'unitCost':total/delivered if delivered else None,'costPerEffectiveCompletion':total/effective if effective else None}
    for k,x in expected.items():check(case,'plan.result.'+k,result.get(k),x,'품질 반영 제공량·포함량·누진 구간·할인/환불·지원비 중복 제외')
    for section in sections:
        if not section['key'].startswith('revenue-'):continue
        r=section['value']['revision'];expected=sum((number(x['recognized']) for x in r['records'] if x['recognitionPolicy']=='service_period'),D(0))
        observed=next(x['value']['revenue'] for x in sections if x['key']=='observed-'+section['key'].split('-')[-1])
        check(case,section['key']+'.recognizedRevenue',observed.get('revenue'),expected,'고정 거래 행의 지정 인식 기준 금액 합계')


with localcontext() as context:
    context.prec=60
    for file in sorted(root.glob('CS-*.json')):
        document=json.loads(file.read_text(encoding='utf-8'));case=document['item']['key'];family=document['item']['family']
        function={'A':api_cost,'B':operating,'C':full_cost,'D':allocation,'E':contracts,'F':portfolio,'G':followup,'H':measurement,'I':commercial,'J':review}.get(family)
        if function:
            try:
                before = len(checks)
                function(case,document['sections'])
                if len(checks) == before: raise ValueError('사례별 실제 검사0개는 완료로 세지 않습니다.')
                completed.append(case)
            except Exception as error:errors.append({'case':case,'error':str(error)})
    output={'kind':'independent-numeric-checks/2','inputManifest':str(root/'manifest.json'),
        'sourceHash':hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),'casesChecked':completed,
        'remainingFamilies':sorted(set('ABCDEFGHIJ')-{c[3] for c in completed}),'checks':checks,'errors':errors,
        'caseChecks':{case:sum(1 for row in checks if row['case']==case) for case in completed},
        'additionalInputs':str(extra_file),'originalPortfolioInputJournal':str(journal_root/'portfolio.json'),
        'inputHashes':[{'path':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in [*sorted(root.glob('CS-*.json')),extra_file,journal_root/'portfolio.json',Path('src/infrastructure/enterprise/presentation-portfolio-seed.ts'),Path('src/infrastructure/reference-data/public-economic/claude-api-2026-10-16.json'),Path('src/infrastructure/reference-data/public-economic/aws-ec2-tokyo-gpu-2026-10-11.json'),Path('src/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json')] if p is not None],
        'whole60NumericVerified':len(completed)==60 and not errors,'whole84Verified':False,'note':'산술·미확인·비교 제한을 검산합니다. 화면 조작·CSV·성능·전체 회귀와 84개 기준의 완료는 별도입니다.'}
    target=base/('numbers-full-'+str(uuid.uuid4())+'.json')
    target.write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({'output':str(target),'cases':len(completed),'checks':len(checks),'errors':errors},ensure_ascii=True))
    sys.exit(1 if errors else 0)
