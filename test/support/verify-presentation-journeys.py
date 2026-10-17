"""조작 여정의 저장 입력과 정상 응답을 독립 산술·관계식으로 대조합니다."""
from pathlib import Path
from decimal import Decimal as D, localcontext, ROUND_FLOOR
import json, hashlib, uuid, sys

base=Path('docs/operations/customer-presentation-scenarios/verification-20261016').resolve()
sources,checks,errors=[],[],[]
def load(name):
    p=base/name
    sources.append(dict(path=str(p),sha256=hashlib.sha256(p.read_bytes()).hexdigest()))
    return json.loads(p.read_text(encoding='utf-8'))
def check(journey,name,actual,expected,basis):
    if isinstance(expected,D):
        ok=actual is not None and abs(D(str(actual))-expected)<=D('0.000000000001');expected=str(expected)
    else:ok=actual==expected
    r=dict(journey=journey,path=name,actual=str(actual) if isinstance(actual,D) else actual,expected=expected,basis=basis,passed=ok)
    checks.append(r)
    if not ok:errors.append(r)
def money(v):return D(v['value']['amount'] if 'value' in v else v['amount'])
def commercial(journey,p,r):
    delivered=D(p['demand'])*D(p['qualityRate'])
    if p['overagePolicy']=='block' and p['unitLimit'] is not None:delivered=min(delivered,D(p['unitLimit']))
    billable=max(D(0),delivered-D(p['includedUnits']));charge=D(0);lower=D(0);left=billable
    for tier in p.get('priceTiers',[]):
        width=left if tier['upTo'] is None else D(tier['upTo'])-lower
        amount=min(left,width);charge+=amount*D(tier['price']);left-=amount
        if tier['upTo'] is not None:lower=D(tier['upTo'])
        if left<=0:break
    if not p.get('priceTiers'):charge=billable*D(p['price'])
    revenue=D(p['baseFee'])+charge-D(p['discount'])-D(p['refund'])
    cost=D(p['cost']['amount'])+(D(0) if p['cost']['supportIncluded'] else D(p['supportCost']))
    effective=delivered*(D(1) if p['unit']=='effective_completion' else D(p['outcomeUnitsPerBillingUnit']))
    for key,value in {'expectedRevenue':revenue,'scopeMargin':revenue-cost,'deliveredUnits':delivered,'effectiveCompletionUnits':effective,'unitCost':cost/delivered,'costPerEffectiveCompletion':cost/effective}.items():check(journey,key,r[key],value,'저장한 요금 구간·포함량·할인·환불·지원비·제공량의 독립 계산')
    check(journey,'observedRevenue',r['observedRevenue'],None,'예상 수익을 관측 매출로 승격하지 않음')
def decision(journey,view,request,fixed):
    for candidate in request['candidates']:
        saved=next(a for a in view['alternatives'] if a['name']==candidate['name'])
        result=next(a for a in fixed['document']['result']['alternativeResults'] if a['alternativeRevisionId']==saved['id'])
        amount=sum((money(line['cost']) for c in candidate['components'] for line in c['costLines'] if line['inclusion']=='included' and line.get('includedInEconomicEventKey',line.get('includedInEconomicEventId')) is None),D(0))
        minutes=sum((D(c['humanMinutes']) for c in candidate['components']),D(0))
        check(journey,candidate['key']+'.cost',money(result['totalCost']),amount,'저장 요청의 독립 직접비 행 합계')
        check(journey,candidate['key']+'.minutes',result['humanMinutes'],minutes,'같은 고정 후보의 공수 입력 합계')
        check(journey,candidate['key']+'.scope',result['totalCostScope'],'direct_only','직접비를 전체 TCA로 승격하지 않음')

with localcontext() as context:
 context.prec=60
 try:
  a=load('CJ01-A03-saved-replay.json');p=json.loads(a['responseText'])['inputs']
  for field in ['baselineInputTokens','comparisonInputTokens']:
   expected=D(p['requests'])*(D(p[field])*D(3)+D(p['outputTokens'])*D(15))/D(1000000)
   actual=D(a['table'].splitlines()[1 if field=='baselineInputTokens' else 2].split('\t')[1].split()[0])
   check('CJ-01',field,actual,expected,'고정 Sonnet 단가 3/15 USD와 요청·입력·출력 토큰')
  check('CJ-01','replay.noWrites',a['noWrites'],True,'동일 키의 재전송은 중복 업무 저장이 아님')
  b=load('CJ02-operating-stage.json')
  for row in b['rows']:
   p=row['request']['fields']['assisted'];r=row['result']['summary']['time'];n=D(p['demand']['value']);q=D(p['acceptedFraction'])
   alternative=n*D(p['reviewMinutesPerItem'])+n*q*D(p['acceptedAdjustmentMinutesPerItem'])+n*(1-q)*D(p['fallbackMinutesPerItem'])+D(p['operationsMinutes'])
   calls=n*(1+D(p['retryPolicy']['retryFraction'])*D(p['retryPolicy']['maxAdditionalAttempts']))
   for field,expected in {'netMinutes':n*D(p['baselineMinutesPerItem'])-alternative,'calls':calls,'inputTokens':calls*D(p['inputTokensPerCall']),'outputTokens':calls*D(p['outputTokensPerCall'])}.items():check('CJ-02',p['acceptedFraction']+'.'+field,r[field],expected,'채택·미채택의 독립 분/재시도 호출/토큰 계산')
  c=load('CJ03-C06-completed.json')
  check('CJ-03','completedCost',money(c['result']['document']['result']['total']),D(300000)+D(200000)+D(c['security'])+D(c['training']),'API30만원+인력20만원+입력한 보안·교육')
  for row in load('CJ04-allocation-stage.json')['evidence']:
   p=row['request']['fields'];r=row['result'];total=money(r['total']);minor=D(p['policy']['minorUnit']);weights={a['serviceRevisionId']:D(a['weight']) for a in p['recipients']}
   divisor=sum(weights.values()) if p['policy']['kind']=='weighted' else D(1)
   exact={key:total*v/divisor/minor for key,v in weights.items()};units={key:int(v.to_integral_value(rounding=ROUND_FLOOR)) for key,v in exact.items()}
   target=int(sum(exact.values()).quantize(D(1)));order=sorted(weights,key=lambda key:(-(exact[key]-units[key]),key))
   for key in order[:target-sum(units.values())]:units[key]+=1
   for a in r['allocations']:check('CJ-04',row['key']+'.allocation.'+a['id'],money(a['amount']),D(units[a['id']])*minor,'최소 단위 절사와 최대 나머지·ID 순서의 독립 반올림')
   check('CJ-04',row['key']+'.unallocated',money(r['unallocated']),total-D(target)*minor,'원천−배부 합계')
  e=load('CJ05-late-native-response.json')
  for key in ['unchangedAfterOldResponse','noWrites']:check('CJ-05',key,e[key],True,'늦은 실제 응답 뒤 현재 결과·업무 행 불변')
  check('CJ-05','currentAsOf',e['current']['inputManifest']['asOf'],'2026-11-01T00:00:00+09:00','현재 입력은11월이며10월의 늦은 결과로 교체되지 않음')
  f=load('CJ06-F04-recovered.json')['preview']['result']
  check('CJ-06','cash',money(f['costs']['cash']),D(4000000)+D(5000000)+D(2000000),'검색400만원+개발500만원+고정 공유 기반200만원을 한번만 합산')
  check('CJ-06','labor',f['humanMinutesByRole']['operator'],D(4200)+D(3600)+D(1200),'세 후보의 도입 공수')
  check('CJ-06','dependencies',f['missingDependencyChoiceIds'],[],'필수 공유 기반을 실제 포함한 새 조합')
  check('CJ-06','status',f['status'],'unknown','품질 미확인은 비용·의존 복구만으로 해소되지 않음')
  g=load('CJ07-G03-corrected.json')['comparison']
  check('CJ-07','actualCost',g['result']['cost']['actual'],D(1050000),'실제 정정 입력105만원')
  check('CJ-07','delta',g['result']['cost']['delta'],D(1050000)-D(1000000),'동일 기간·KRW 원가105만원−계획100만원')
  check('CJ-07','parent',g['parentComparisonId'] is not None,True,'새 정정 비교는 과거 비교에 연결')
  h=load('CJ08-H02-confirmed.json')['confirmed']['revision']['records'][0]
  check('CJ-08','jointBounds',max(D(0),D(h['qualityPassedCount'])+D(h['sloPassedCount'])-D(h['populationCount']))<=D(h['jointPassedCount'])<=min(D(h['qualityPassedCount']),D(h['sloPassedCount'])),True,'직접 공동 통과960은1000모집단의 교집합 범위')
  h=load('H03-current-input-15ee7b4c-dfd1-4628-8d3b-9044b01973f6.json')['body'];records=h['revision']['records']
  accepted={r['outcomeId'] for r in records if r['status']=='accepted' and r['qualityPassed'] is True and r['sloPassed'] is True}
  check('CJ-08','attemptRows',len(records),1250,'원시 시도 행은1250개를 보존')
  check('CJ-08','uniqueOutcome',h['outcome']['value'],D(len(accepted)),'같은 결과의 두 accepted 시도를 고유 ID로 한번만 집계')
  check('CJ-08','uniqueExpected',len(accepted),950,'시도1250개와 고유 완료950개를 구분')
  for name in ['CJ09-product-I01.json','CJ09-I02-tiers.json','CJ09-I05-converted.json']:
   i=load(name);fields=i['saved']['revision']['fields'] if 'revision' in i['saved'] else i['saved']['request']['fields']['fields'];commercial('CJ-09',fields,i['preview']['result'])
  i=load('CJ09-I06-confirmed.json')
  check('CJ-09','recognizedRevenue',i['comparison']['revenue']['revenue'],D(280000)-D(20000)-D(20000),'고정 거래 총액−할인−환불')
  j=load('CJ10-input-revision.json');decision('CJ-10',j['saved'],j['request']['body'],load('CJ10-frozen.json')['fixed'])
  b=load('CJ11-J03-reserved.json')['value']['summary']
  check('CJ-11','remaining',money(b['remaining']),D('85000')-D('72836.064'),'승인 입력 한도85,000−요청한 예약72,836.064 USD')
  check('CJ-11','paid',money(b['cashPaid']),D(0),'예약·연결은 실제 지급이 아님')
  check('CJ-11','reconcile',money(b['limitUsed'])+money(b['remaining']),money(b['limit']),'같은 통화의 사용+잔여=한도')
  j=load('CJ12-J06-lawful-evaluation.json');view=j['calls'][0]['value'];req={'candidates':[dict(key=str(n),name=a['name'],components=a['components']) for n,a in enumerate(view['alternatives'])]}
  decision('CJ-12',view,req,j['calls'][-1]['value'])
  check('CJ-12','reviewOnly',load('CJ12-J05-followup-reviewed.json')['body']['item']['reviewedMeans'],'review_only','새 검토 완료를 투자 승인으로 승격하지 않음')
 except Exception as error:
  errors.append(dict(kind='checker_error',message=repr(error)))
output=base/('journey-numbers-'+str(uuid.uuid4())+'.json')
result=dict(format='independent-journey-arithmetic/1',sources=sources,checks=checks,errors=errors,journeys=sorted({r['journey'] for r in checks}),note='새 입력의 산술·상태 관계를 확인합니다. API·저장·재방문·권한·실행 환경은 각 여정의 원시 증거와 함께 판정합니다.')
output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(output=str(output),checks=len(checks),journeys=result['journeys'],errors=errors),ensure_ascii=True));sys.exit(1 if errors else 0)
