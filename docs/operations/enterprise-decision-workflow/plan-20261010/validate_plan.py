"""문서 구조·연결·의존성 검사입니다. 제품 구현이나 제품 시험을 실행하지 않습니다."""
from pathlib import Path
import csv
import hashlib
import json
import re
import subprocess
from decimal import Decimal
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[4]
PLAN = ROOT / 'docs/plans/enterprise-decision-workflow'
OUT = Path(__file__).parent
errors = []
checks = {}

def require(condition, message):
    if not condition:
        errors.append(message)

def read_csv(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

def parts(value):
    return set(filter(None, value.split(';')))

tasks = read_csv(PLAN/'execution-ledger.csv')
ids = [t['task_id'] for t in tasks]
by_id = {t['task_id']: t for t in tasks}
require(len(ids) == len(set(ids)) == 48, '작업은 중복 없이48개여야 합니다.')
require(set(ids) == {f'DWI-{n:02}' for n in range(1,49)}, 'DWI ID 누락')
require(all(t['status']=='planned' for t in tasks), '계획 작성 시 완료 상태로 승격한 작업')
require(all(not t['implementation_evidence'] and not t['verification_evidence'] for t in tasks), '미실행 제품 증거가 있습니다.')
graph={t['task_id']: parts(t['entry_dependencies']) for t in tasks}
for t in tasks:
    require(graph[t['task_id']] <= set(ids), f"알 수 없는 의존: {t['task_id']}")
    require(parts(t['completion_dependencies']) == graph[t['task_id']], f"완료 의존 불일치: {t['task_id']}")
    require(bool(t['owner'] and t['completion_rule']), f"책임/완료 조건 없음: {t['task_id']}")
visiting, visited, order = set(), set(), []
def visit(i):
    if i in visited:
        return
    if i in visiting:
        errors.append(f'의존 순환: {i}')
        return
    visiting.add(i)
    for dep in sorted(graph.get(i,set())):
        visit(dep)
    visiting.remove(i)
    visited.add(i)
    order.append(i)
for i in ids:
    visit(i)
def ancestors(i, found=None):
    found=set() if found is None else found
    for dep in graph.get(i,set()):
        if dep not in found:
            found.add(dep); ancestors(dep,found)
    return found
require(ancestors('DWI-48') == set(ids)-{'DWI-48'}, '최종 gate에 도달하지 않는 작업')
checks['tasks']={'count':len(tasks),'stages':len({t['stage'] for t in tasks}),'acyclic':not any('순환' in e for e in errors),'topologicalOrder':order}

requirements=set().union(*(parts(t['requirements']) for t in tasks))
screens=set().union(*(parts(t['screens']) for t in tasks))
graphs=set().union(*(parts(t['graphs']) for t in tasks))
require(requirements == {f'R{n:02}' for n in range(1,17)}, '요구 R01~16 누락/오류')
require(screens == {'D01','D02','D03','D04','X01','X02'}, '화면 연결 누락/오류')
require(graphs == {f'G{n:02}' for n in range(1,11)}, '그래프 연결 누락/오류')
checks['coverageOfDesign']={'requirements':sorted(requirements),'screens':sorted(screens),'graphs':sorted(graphs)}

existing_files=set().union(*(parts(t['existing_files']) for t in tasks))
for p in existing_files:
    require((ROOT/p).is_file(), f'기존 코드/자료 경로 없음: {p}')
proposed=set().union(*(parts(t['proposed_files']) for t in tasks))
collisions=sorted(p for p in proposed if (ROOT/p).exists())
require(not collisions, f'기존 파일을 신규 제안으로 오인: {collisions}')
for t in tasks:
    card=PLAN/t['work_card']
    require(card.is_file(),f"카드 없음: {card}")
    if card.is_file():
        body=card.read_text(encoding='utf-8')
        require(f"## {t['task_id']} {t['title']}" in body, f"카드/원장 제목 불일치: {t['task_id']}")
        require(t['completion_rule'] in body, f"완료 규칙 불일치: {t['task_id']}")
checks['files']={'existingUnique':len(existing_files),'proposedUnique':len(proposed),'proposedExistingCollisions':collisions}

ac = read_csv(PLAN/'acceptance-map.csv')
acids=[a['criterion_id'] for a in ac]
require(len(acids)==len(set(acids))==40,'DBE40 중복/누락')
require(set(acids)=={f'DBE-{n:02}' for n in range(1,41)},'DBE ID 오류')
design={}
source=ROOT/'docs/design/enterprise-decision-backend/06-demo-verification-and-delivery.md'
for line in source.read_text(encoding='utf-8').splitlines():
    if re.match(r'^\| DBE-\d\d \|',line):
        cells=[c.strip() for c in line.strip('|').split('|')]
        design[cells[0]]=cells[1:]
for a in ac:
    require(a['primary_task'] in by_id,f"DBE 주 책임 없음: {a['criterion_id']}")
    owners=[t['task_id'] for t in tasks if a['criterion_id'] in parts(t['primary_criteria'])]
    require(owners==[a['primary_task']],f"DBE 주 책임 중복/불일치: {a['criterion_id']}")
    require([a['requirement_screen'],a['test_input'],a['expected_result']]==design.get(a['criterion_id']), f"설계 원문 변경: {a['criterion_id']}")
    require(any(p.endswith(('.test.ts','.test.tsx','.spec.ts')) for p in parts(a['planned_test_files'])),f"DBE의 실행 시험 제안 없음: {a['criterion_id']}")
    require(a['status']=='planned' and not a['evidence'],f"DBE 미실행 상태 오류: {a['criterion_id']}")
checks['newAcceptance']={'count':len(ac),'uniquePrimaryOwner':True,'designTextPreserved':True,'testFileProposedForEach':True}

oldroot=ROOT/'docs/plans/enterprise-ai-economics'
oldtasks=read_csv(oldroot/'execution-ledger.csv')
oldac=read_csv(oldroot/'acceptance-task-map.csv')
oldids={t['task_id'] for t in oldtasks}
require(set().union(*(parts(t['existing_tasks']) for t in tasks)) == oldids,'기존55 매핑 누락/잘못된 ID')
oldmap=read_csv(PLAN/'existing-task-map.csv')
require(len(oldmap)==55 and {t['existing_task'] for t in oldmap}==oldids,'기존55 연결표 오류')
for m in oldmap:
    expected={t['task_id'] for t in tasks if m['existing_task'] in parts(t['existing_tasks'])}
    require(parts(m['followup_tasks'])==expected and bool(expected),f"기존 작업 연결 불일치: {m['existing_task']}")
oldacmap=read_csv(PLAN/'existing-acceptance-map.csv')
oldacbyid={a['criterion_id']:a for a in oldac}
require(len(oldacmap)==180 and {a['criterion_id'] for a in oldacmap}==set(oldacbyid),'기존180 연결표 오류')
for a in oldacmap:
    old=oldacbyid[a['criterion_id']]
    expected={t['task_id'] for t in tasks if old['primary_execution_task'] in parts(t['existing_tasks'])}
    require(a['existing_primary_task']==old['primary_execution_task'] and parts(a['followup_candidates'])==expected and bool(expected),f"기존 기준 후보 불일치: {a['criterion_id']}")
oldhash=[]
for path in [oldroot/'execution-ledger.csv',oldroot/'acceptance-task-map.csv']:
    relative=path.relative_to(ROOT).as_posix()
    current=path.read_bytes()
    original=subprocess.run(['git','-c',f'safe.directory={ROOT.as_posix()}','show',f'HEAD:{relative}'],cwd=ROOT,capture_output=True,check=True).stdout
    require(current.replace(b'\r\n',b'\n')==original.replace(b'\r\n',b'\n'),f'기존 원장 변경: {relative}')
    oldhash.append({'path':relative,'sha256':hashlib.sha256(current).hexdigest(),'sameAsHeadIgnoringLineEndings':True})
checks['existingScope']={'tasks':len(oldtasks),'criteria':len(oldac),'unchangedLedgers':oldhash}

docs=[ROOT/'docs/plans/PLAN_enterprise-decision-workflow-implementation.md',*sorted(PLAN.glob('*.md')),OUT/'README.md']
links=0; jsonblocks=0; diagrams=0
for p in docs:
    require(p.exists(),f'문서 없음: {p}')
    if not p.exists(): continue
    s=p.read_text(encoding='utf-8')
    require(s.count('```')%2==0,f'코드 펜스 불일치: {p.name}')
    require('\ufffd' not in s,f'UTF-8 복구 문자: {p.name}')
    for link in re.findall(r'\]\(([^)]+)\)',s):
        if re.match(r'^(https?://|#|mailto:)',link):continue
        target=link.strip('<>').split('#',1)[0]
        if target:
            links+=1;require((p.parent/target).resolve().exists(),f'로컬 링크 없음: {p.name} → {target}')
    for block in re.findall(r'```json\s*\n(.*?)\n```',s,re.S):
        jsonblocks+=1
        try:json.loads(block)
        except json.JSONDecodeError as e:errors.append(f'JSON 오류: {p.name}: {e}')
    diagrams+=len(re.findall(r'```mermaid\s*\n',s))
checks['documents']={'markdownFiles':len(docs),'localLinks':links,'jsonBlocksParsed':jsonblocks,'mermaidSources':diagrams,'mermaidRendered':False,'lines':sum(len(p.read_text(encoding='utf-8').splitlines()) for p in docs if p.exists())}

def total(initial,fixed,variable,q):return Decimal(initial)+36*(Decimal(fixed)+Decimal(variable)*Decimal(q))
require([total(0,1000000,100,100000),total(3000000,1400000,70,100000),total(110000000,4400000,20,100000)]==[396000000,305400000,340400000],'OR01 오류')
require(total(110000000,4400000,20,150000)==376400000,'OR04 직전 오류')
require(total(150000000,5400000,20,150001)==452400720,'OR04 직후 오류')
require(total(3000000,1400000,70,150001)==431402520,'OR04 비교 오류')
require(9000000+2000000+400000+300000-700000==11000000,'OR05 오류')
checks['arithmetic']={'baseCosts':True,'capacityStep':True,'waterfall':True,'scope':'독립 문서 산술; 제품 엔진 시험 아님'}

result={'checkedAt':datetime.now(timezone.utc).isoformat(),'kind':'implementation-plan-document-validation','productTestsRun':False,'checks':checks,'errors':errors,'passed':not errors}
(OUT/'validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'passed':not errors,'tasks':len(tasks),'newCriteria':len(ac),'existingCriteria':len(oldac),'localLinks':links,'errors':errors},ensure_ascii=False))
raise SystemExit(1 if errors else 0)
