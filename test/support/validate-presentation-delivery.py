"""검증 결과의 완전성과 제품 수용 기준의 통과 여부를 구분합니다."""
from pathlib import Path
from datetime import datetime,timezone
import json,hashlib,uuid,sys,csv,re
root=Path.cwd();base=root/'docs/operations/customer-presentation-scenarios/verification-20261016'
final='--final' in sys.argv
assessment=base/('acceptance-review.json' if final else 'acceptance-review-draft.json')
x=json.loads(assessment.read_text(encoding='utf-8'));cases=json.loads((base/'case-verification.json').read_text(encoding='utf-8'))
numeric=json.loads((base/'numbers-full-735bd8b7-19b4-4228-87d5-768c7f7fb732.json').read_text(encoding='utf-8'))
exports=json.loads((base/'csv-verification-e2573a94-6bb5-424e-821f-735b921eba0c.json').read_text(encoding='utf-8'))
errors=[];criteria={r['acceptance_id']:r for r in x['criteria']}
if set(criteria)!={f'CDA-{n:03d}' for n in range(1,85)}:errors.append('84개 기준 ID 누락·중복')
if {r['task_id'] for r in x['criteria']}!={f'CDP-{n:02d}' for n in range(1,29)}:errors.append('28개 작업 ID 누락')
if {r['case_id'] for r in cases['rows']}!={f'CS-{f}{n:02d}' for f in 'ABCDEFGHIJ' for n in range(1,7)}:errors.append('60개 사례 ID 누락·중복')
for r in x['criteria']:
 for key in ['status','code_version','environment','note']:
  if not r.get(key):errors.append(r['acceptance_id']+':'+key+' 누락')
 for path in r['evidence']:
  if not (root/path).is_file():errors.append(r['acceptance_id']+':근거 없음:'+path)
for r in cases['rows']:
 for key in ['ui_evidence','native_evidence','csv_evidence','browser_download']:
  if not (root/r[key]).is_file():errors.append(r['case_id']+':'+key+' 파일 없음')
 if r['arithmetic_checks']<1 or r['csv_value_checks']<1:errors.append(r['case_id']+':검사0개')
if numeric['errors'] or min(numeric['caseChecks'].values())<1:errors.append('독립 수치 검사 실패')
if exports['errors'] or not all(r['browserMatches'] for r in exports['files']):errors.append('CSV·브라우저 대사 실패')
profile=root/'src/infrastructure/persistence/synthetic-company-settings-schema.ts'
if hashlib.sha256(profile.read_bytes()).hexdigest()!='4b688d02e4e09b7d8eeeed0425cb6278048d1fd9938daeb78a08aed8ae06cdaa':errors.append('보호 profile 변경')
if criteria['CDA-065']['status']=='verified_local':errors.append('CSV GET 감사 쓰기를 전체 무쓰기 통과로 표시')
if criteria['CDA-074']['status']=='verified_local':errors.append('확인한 성능 목표 미달을 통과로 표시')
coverage=base/'gates-911327d4-0494-48aa-ad14-be0fec18c7f0/result-1.json'
if final:
 if not coverage.is_file():errors.append('전체 coverage 종료 결과 없음')
 if not x.get('final'):errors.append('최종 원장 표시 없음')
 if criteria['CDA-076']['status']=='verified_local':errors.append('공통 E2E·서식·플랫폼 미결을 전체 품질 통과로 표시')
 if not (base/'verification-report.md').is_file() or not (base/'execution-guide.md').is_file():errors.append('보고서·실행 안내 없음')
 plan=root/'docs/plans/customer-presentation-scenarios'
 accepted=list(csv.DictReader((plan/'acceptance.csv').open(encoding='utf-8-sig',newline='')))
 if len(accepted)!=84 or any(r['status']!=criteria[r['acceptance_id']]['status'] for r in accepted):errors.append('계획 CSV와 최종84원장 상태 불일치')
 ledger=json.loads((plan/'task-ledger.json').read_text(encoding='utf-8'))
 for task in ledger['tasks']:
  for a in task['acceptance']:
   if a['status']!=criteria[a['id']]['status']:errors.append(a['id']+':작업 원장 상태 불일치')
 catalog=list(csv.DictReader((plan/'case-catalog.csv').open(encoding='utf-8-sig',newline='')))
 if len(catalog)!=60:errors.append('사례 계획 원장 60개 누락')
 for name in ['verification-report.md','execution-guide.md','journeys.md','acceptance-review.md','remaining-issues.md']:
  text=(base/name).read_text(encoding='utf-8')
  for target in re.findall(r'\]\(([^)]+)\)',text):
   target=target.strip('<>').split('#')[0]
   if not target or re.match(r'^[a-zA-Z]+://',target):continue
   if not (base/target).exists():errors.append(name+':링크 없음:'+target)
result={'format':'presentation-delivery-validation/1','createdAt':datetime.now(timezone.utc).isoformat(),'final':final,'assessment':str(assessment),'criteria':len(criteria),'tasks':28,'cases':len(cases['rows']),'reportComplete':not errors,'allCriteriaPassed':all(r['status']=='verified_local' for r in criteria.values()),'errors':errors,'scope':'산출물 연결·누락·허위 완료 방지를 검사합니다. 새로운 제품 동작의 실행 검증을 대체하지 않습니다.'}
out=base/('delivery-validation-'+str(uuid.uuid4())+'.json');out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps(dict(output=str(out),reportComplete=result['reportComplete'],allCriteriaPassed=result['allCriteriaPassed'],errors=errors),ensure_ascii=False));sys.exit(1 if errors else 0)
