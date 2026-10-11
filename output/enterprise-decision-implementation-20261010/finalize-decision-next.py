from pathlib import Path
from datetime import datetime, timezone, timedelta
from collections import Counter
import csv, hashlib, json, os, re, subprocess, sys

root = Path.cwd()
ops = Path('docs/operations/enterprise-decision-workflow/implementation-20261010')
native = ops/'native'
report = ops/'approval-review-execution-20261011'
git = ['git', '-c', f'safe.directory={root.as_posix()}', '-c', 'core.safecrlf=false']
base = '8b41bbd5eaacee00bda5770ef4420a04fde39868'
assert subprocess.check_output(git+['rev-parse','HEAD']).decode().strip() == base
commands = ['dwi-next-tests-final-01','dwi-next-type-final-03','dwi-next-lint-final-01','dwi-next-format-final-01','dwi-next-arch-final-01','dwi-next-static-final-01','dwi-next-db-final-02']
command_rows = {}
sha = lambda b: hashlib.sha256(b).hexdigest()
for name in commands:
    p = native/(name+'-result.json')
    result = json.loads(p.read_text(encoding='utf8'))
    assert result['exitCode'] == 0 and not result['guardStopped'], name
    command_rows[p.as_posix()] = {'sha256':sha(p.read_bytes()), 'normalizedLfSha256':sha(p.read_bytes().replace(b'\r\n',b'\n')), 'exitCode':0}
tests = json.loads((native/'dwi-next-tests-final-01-tests.json').read_text(encoding='utf8'))
assert tests['numFailedTests'] == 0 and tests['numFailedTestSuites'] == 0 and tests['numPendingTests'] == 0 and tests['numTotalTests'] > 50
count = tests['numTotalTests']
file_count = len(tests['testResults'])
sources = json.loads(Path('output/enterprise-decision-implementation-20261010/decision-next-sources.json').read_text(encoding='utf8'))
assert all((root/p).is_file() for p in sources)
browser = {'environment':'product React + isolated PGlite + HTTP factories; synthetic actor; not Next/Clerk', 'builtOnly':['decision-review-browser'], 'runs':{}, 'observedViewport':{'desktop':{'width':1358,'height':1132,'documentWidth':1344}, 'mobile':{'width':368,'height':796,'documentWidth':354}}, 'screenshots':{}}
for version in ('v2','v3'):
    folder=native/('decision-review-browser-'+version)
    data=json.loads((folder/'server-final.json').read_text(encoding='utf8'))
    assert data['before'] == data['after']
    statuses=[r['status'] for r in data['requests'] if 'status' in r]
    assert 200 in statuses
    if version == 'v2': assert 404 in statuses
    browser['runs'][version]={'final':(folder/'server-final.json').as_posix(),'statuses':statuses,'before':data['before'],'after':data['after'],'stopped':True}
    for p in folder.glob('*.jpg'): browser['screenshots'][p.as_posix()]=sha(p.read_bytes())
browser['verified']=['fixed payment graph and event table','cash6100000 vs periodcost3050000 kept separate','hypothetical obligations not added to cash','v2 revoked membership clears graph and values','v3 light/dark and mobile layout','no console warnings/errors observed in v3']
browser['notVerified']=['Next/Clerk routing','D02 to D03 full browser journey','positive authorization/budget browser mutations','all screens and accessibility matrix']
(report/'browser-result.json').write_text(json.dumps(browser,ensure_ascii=False,indent=2)+'\n',encoding='utf8')

ledger=Path('docs/plans/enterprise-decision-workflow/execution-ledger.csv')
with ledger.open(encoding='utf-8-sig',newline='') as f: reader=csv.DictReader(f); fields=reader.fieldnames; rows=list(reader)
assert len(rows)==48
for row in rows:
    if row['task_id'] in ('DWI-30','DWI-31','DWI-32'):
        row['status']='in_progress'
        for key, value in [('implementation_evidence',(report/'README.md').as_posix()),('verification_evidence',(report/'result.json').as_posix())]:
            if value not in row[key]: row[key]=';'.join(v for v in (row[key],value) if v)
with ledger.open('w',encoding='utf8',newline='') as f: writer=csv.DictWriter(f,fieldnames=fields,lineterminator='\n');writer.writeheader();writer.writerows(rows)
statuses=dict(Counter(r['status'] for r in rows))
assert statuses=={'verified_local':7,'implemented_local':2,'in_progress':25,'planned':14}
acceptance=ledger.with_name('acceptance-map.csv')
with acceptance.open(encoding='utf-8-sig',newline='') as f: reader=csv.DictReader(f); fields=reader.fieldnames; rows=list(reader)
for row in rows:
    if row['criterion_id'] in ('DBE-31','DBE-35'):
        row['status']='partial'
        row['evidence']=(report/'result.json').as_posix()+('; sequential SQL/HTTP only; real PostgreSQL concurrent allocation pending' if row['criterion_id']=='DBE-31' else '; single-service execution SQL/HTTP; feed and D04 UI pending')
with acceptance.open('w',encoding='utf8',newline='') as f: writer=csv.DictWriter(f,fieldnames=fields,lineterminator='\n');writer.writeheader();writer.writerows(rows)
notes={
 'DWI-30':'공급 입력→TCA→업무 평가→조합→양수 승인→실제 프로젝트 예산 연결을 SQL/HTTP로 검증하고 0원 신규 예약을 거절했습니다. 승인·예산 명령 UI와 실제 PostgreSQL 경쟁·전체 브라우저 여정은 남아 있습니다.',
 'DWI-31':'고정 D03 조회·페이지와 G06 지급 사건 그래프/표를 연결했습니다. D02와 근거 링크는 평가 ID·지문을 유지하며 현재 권리 실패 때 자료를 지웁니다. 대안별 계약 포함 범위를 수정했고 지급·기간 원가·미지급 의무를 구분했습니다. 초기·자본 지급 분류와 승인 명령 UI는 남아 있습니다.',
 'DWI-32':'기존 workflow 저장과 불변 실행 관측을 연결했습니다. 계획·적용 증거·상태 전이를 분리하며 정정·실패·관측 종료·롤백·현재 권리·감사 rollback을 검증했습니다. 0073은 격리 DB에만 적용했습니다. 단일 업무 외 대상, 자동 feed와 D04 화면은 남아 있습니다.'
}
for file, ids in [('03-screens-and-workflow.md',['DWI-30','DWI-31']),('04-followup-and-delivery.md',['DWI-32'])]:
    p=ledger.parent/file; value=p.read_text(encoding='utf8')
    for task in ids:
        pattern=rf'(## {task} .*?)(?=\n## DWI-|\Z)'
        def update(m):
            block=m.group(1).replace('상태: `planned`','상태: `in_progress`',1)
            return block.rstrip()+'\n\n- 2026-10-11 승인·현금 검토·실행 증거: '+notes[task]+' [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/approval-review-execution-20261011/README.md)을 따르며 전체 완료 체크는 보류합니다.\n'
        value,n=re.subn(pattern,update,value,flags=re.S); assert n==1
    p.write_text(value,encoding='utf8')
latest_files=['HANDOFF.md','docs/HANDOVER.md','docs/HANDOFF_decision-workflow.md','docs/README.md','docs/plans/PLAN_enterprise-decision-workflow-implementation.md','docs/plans/enterprise-decision-workflow/07-development-sequence-and-handoff.md',(ops/'README.md').as_posix()]
for filename in latest_files:
    p=Path(filename);value=p.read_text(encoding='utf8');link=os.path.relpath(report/'README.md',p.parent).replace('\\','/')
    paragraph=f'**2026-10-11 투자 승인·현금 검토·실행 증거:** GPT-6.1 Sol 병렬 작업으로 DWI-30의 양수 승인·예산 SQL/HTTP 경로, DWI-31의 고정 D03 화면과 G06 지급 일정, DWI-32의 실행 계획·불변 적용 증거 API를 연결했습니다. 관련 회귀 {file_count}개 파일·{count}건과 타입·lint·format·계층·정적·DB 스키마 검사를 통과했습니다. [최신 통합 기록]({link})을 먼저 읽습니다. 48 DWI는 verified_local 7개/implemented_local 2개/in_progress 25개/planned 14개이며 기존 55/180 범위를 유지합니다. 승인 명령 UI·초기/자본 지급 분류·자동 실행 feed·D04와 전체 검증은 남았습니다. 8GiB·고객 연결 보류를 유지했고 push·운영 반영은 하지 않았습니다.\n\n'
    first,rest=value.split('\n',1);value=first+'\n\n'+paragraph+rest.lstrip('\n')
    if filename.endswith('PLAN_enterprise-decision-workflow-implementation.md'):
        value=re.sub(r'\| 최신 실행 상태 \|.*?\|', '| 최신 실행 상태 | verified_local 7개, implemented_local 2개, in_progress 25개, planned 14개입니다. 이번 승인·현금·실행 증거 연결의 범위와 미완료 항목은 상단 최신 통합 기록을 따릅니다. |',value,count=1)
    p.write_text(value,encoding='utf8')
readme=report/'README.md';value=readme.read_text(encoding='utf8').replace('최종 명령·회귀시험 수·소스 해시는',f'최종 관련 회귀시험 **{file_count}개 파일·{count}건**이 통과했습니다. 최종 명령·소스 해시는');readme.write_text(value,encoding='utf8')
measurement=json.loads(subprocess.check_output([sys.executable,'-X','utf8','output/enterprise-decision-implementation-20261010/run.py','measure']).decode('utf8'))
result={'baseCommit':base,'recordedAtKst':datetime.now(timezone(timedelta(hours=9))).isoformat(),'status':'in_progress','parallelModel':'gpt-6.1-sol','scope':['DWI-30','DWI-31','DWI-32'],'sourceFiles':{p:{'sha256':sha(Path(p).read_bytes()),'normalizedLfSha256':sha(Path(p).read_bytes().replace(b'\r\n',b'\n'))} for p in sources},'commandRecords':command_rows,'regression':{'files':file_count,'passed':count,'failed':tests['numFailedTests'],'skipped':tests['numPendingTests'],'report':(native/'dwi-next-tests-final-01-tests.json').as_posix()},'browser':(report/'browser-result.json').as_posix(),'ledgerStatus':statuses,'storage':measurement,'migration':'0073_decision_execution_observations; isolated SQL only; new0073 snapshot; no old migration changed','engineSourceChanges':False,'deployment':False,'realCustomerIntegration':False,'remaining':['DWI30/31 approval/budget options and mutation UI','initial and capital payment classification','DWI32 multi/nonservice targets and automatic feed','DWI33-35 actual comparison and financial benefits/D04','remaining automatic collection and full11 screens','actual PostgreSQL concurrency','Next/Clerk and full coverage/build/operating gates'],'redGreen':{'DWI30':'zero reservation HTTP201 before vs422 after','DWI31':'case-level contracts caused keep6100000 vs expected3000000; per-alternative fixed','DWI32':'domain code preceded first test; no test-first claim; SQL counterexamples pass; missing audit fixture and migration snapshot repaired'}}
(report/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
(report/'source-files.txt').write_text('\n'.join(sources)+'\n',encoding='utf8')
owned=set(sources)
owned.update([ledger.as_posix(),acceptance.as_posix(),(ledger.parent/'03-screens-and-workflow.md').as_posix(),(ledger.parent/'04-followup-and-delivery.md').as_posix(),*latest_files])
owned.update(p.as_posix() for p in report.iterdir() if p.is_file())
owned.update((ops/name).as_posix() for name in ['DWI-30-approval-next.md','DWI-31-cash-review-next.md','DWI-32-execution-next.md'])
for pattern in ['dwi30-next-*','dwi31-cash-review-*','dwi31-ui-*','dwi31-browser-*','dwi32-next-*','dwi-next-*']:
    owned.update(p.as_posix() for p in native.glob(pattern) if p.is_file())
for folder in ['decision-review-browser','decision-review-browser-v2','decision-review-browser-v3']:
    owned.update(p.as_posix() for p in (Path('output')/folder).iterdir() if p.is_file())
    owned.update(p.as_posix() for p in (native/folder).iterdir() if p.is_file() and p.suffix in ('.jpg','.json','.html'))
owned.update(['output/enterprise-decision-implementation-20261010/check-decision-next.py','output/enterprise-decision-implementation-20261010/finalize-decision-next.py'])
owned=sorted(owned); assert all(Path(p).is_file() for p in owned)
Path('output/enterprise-decision-implementation-20261010/decision-next-owned.json').write_text(json.dumps(owned,ensure_ascii=False,indent=2),encoding='utf8')
Path('output/enterprise-decision-implementation-20261010/decision-next-stage.nul').write_bytes(b'\0'.join(p.encode('utf8') for p in owned)+b'\0')
print(json.dumps({'sourceFiles':len(sources),'ownedFiles':len(owned),'regressionFiles':file_count,'passed':count,'statuses':statuses,'totalBytes':measurement['totalBytes']},ensure_ascii=False))
