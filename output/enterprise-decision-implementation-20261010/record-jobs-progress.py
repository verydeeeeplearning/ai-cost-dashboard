from pathlib import Path
import csv
import hashlib
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]
PLAN = ROOT / 'docs/plans/enterprise-decision-workflow'
OPS = ROOT / 'docs/operations/enterprise-decision-workflow/implementation-20261010'
PREFIX = OPS.relative_to(ROOT).as_posix() + '/'
GIT = ['git', '-c', 'safe.directory=' + ROOT.as_posix()]

def git(*args):
    return subprocess.check_output(GIT + list(args), cwd=ROOT, text=True, encoding='utf-8').strip()

def sha(path):
    return hashlib.sha256(path.read_bytes().replace(b'\r\n', b'\n')).hexdigest()

def read_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def save_json(path, value):
    assert not path.exists(), path
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

def csv_read(name):
    with (PLAN / name).open(encoding='utf-8-sig', newline='') as handle:
        reader = csv.DictReader(handle)
        return reader.fieldnames, list(reader)

def csv_write(name, fields, rows):
    with (PLAN / name).open('w', encoding='utf-8-sig', newline='') as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)

def append_ref(existing, added):
    return ';'.join(dict.fromkeys(filter(None, (existing + ';' + added).split(';'))))

def prepend(path, note):
    lines = path.read_text(encoding='utf-8').splitlines()
    lines[2:2] = [note, '']
    path.write_text('\n'.join(lines) + '\n', encoding='utf-8')

base = git('rev-parse', 'HEAD')
assert base == '88f9f1025f163fe41ec03b39ae31aa7bfa84777f'
assert not git('diff', '--cached', '--name-only')
assert not (OPS / 'jobs-20261011/result.json').exists()

names = ['dwi21-final-backend-tests', 'dwi21-final-ui-tests', 'dwi21-jobs-math-final',
         'dwi21-final-typecheck-verified', 'dwi21-final-lint-verified', 'dwi21-math-test-lint',
         'dwi21-final-format-verified', 'dwi21-math-test-format', 'dwi21-final-arch',
         'dwi21-db-check', 'dwi21-final-engine-checks', 'dwi21-analysis-identity',
         'dwi21-final-static-routes', 'dwi21-browser-analysis-build', 'dwi21-browser-analysis-live',
         'dwi21-browser-analysis-final-build', 'dwi21-browser-analysis-final-live',
         'dwi21-browser-analysis-verified-build', 'dwi21-browser-analysis-verified-live']
runs = []
for name in names:
    path = OPS / 'native' / (name + '-result.json')
    record = read_json(path)
    assert record['exitCode'] == 0 and not record['guardStopped'], name
    runs.append({key: record[key] for key in ['name', 'command', 'exitCode', 'seconds', 'maxObservedBytes']} |
                {'path': path.relative_to(ROOT).as_posix(), 'sha256': sha(path)})

counts = []
for name in names[:3]:
    log = (OPS / 'native' / (name + '.log')).read_text(encoding='utf-8')
    counts.append({'run': name, 'files': int(re.search(r'Test Files\s+(\d+) passed', log).group(1)),
                   'tests': int(re.search(r'Tests\s+(\d+) passed', log).group(1))})
assert counts == [{'run': names[0], 'files': 17, 'tests': 103}, {'run': names[1], 'files': 9, 'tests': 68}, {'run': names[2], 'files': 1, 'tests': 1}]

browser = OPS / 'native/dwi21-browser-analysis'
before, after = read_json(browser / 'before-reload.json'), read_json(browser / 'after-reload.json')
assert before == after
assert after['enterprise_analysis_job_results'] == 1 and after['enterprise_workflow_revisions'] == 3
comparison = read_json(browser / 'after-comparison.json')
assert comparison['enterprise_analysis_job_results'] == 2 and comparison['enterprise_workflow_revisions'] == 6
save_json(OPS / 'jobs-20261011/browser-proof.json', {
    'mode': 'synthetic actual HTTP factories, isolated PGlite, React browser harness',
    'actualNextOrClerk': False, 'tool': 'cua_repl', 'tabsClosed': [4, 5, 6],
    'stoppedPids': [51028, 54760, 69868],
    'firstBuild': {'amount': '12320000', 'currency': 'KRW', 'partial': True,
                   'graphTableDrawerSame': True, 'reloadWrites': 0, 'beforeReload': before,
                   'afterReload': after, 'afterSelectedComparison': comparison},
    'timezoneBuild': {'displayedPeriod': '2026. 09. 01. 09:00 ~ 2026. 10. 01. 09:00 · 종료 시점 제외 · 서울 시간',
                      'desktopClientWidth': 1265, 'desktopScrollWidth': 1265,
                      'mobileViewportWidth': 390, 'mobileClientWidth': 375, 'mobileScrollWidth': 375},
    'finalBuild': {'directory': 'native/dwi21-browser-analysis-verified',
                   'ariaDescribedByLinkedToRenderedAmount': True, 'enterOpensCheckedDrawer': True,
                   'escapeRestoresPointFocus': True, 'resultReceipts': 1},
    'screenshots': 'CUA 도구 출력에서 화면을 직접 확인했습니다. 별도 이미지 파일은 저장하지 않았습니다.',
    'boundaries': ['dataThrough 미확인을 캡처 시각으로 대체하지 않음', 'G02 요인 근거 부족은 미확인',
                   'G05 고정 모델 미연결로 시작 비활성', '실제 운영 고객·계정·DB 연결 없음'],
    'bundles': [{'path': path.relative_to(ROOT).as_posix(), 'sha256': sha(path)}
                for folder in ['dwi21-browser-analysis', 'dwi21-browser-analysis-final', 'dwi21-browser-analysis-verified']
                for path in [(OPS / 'native' / folder / file) for file in ['entry.js', 'entry.css', 'server.mjs']]],
})

sources = read_json(ROOT / 'output/enterprise-decision-implementation-20261010/jobs-source-files.json')
assert len(sources) == 67 and all((ROOT / path).is_file() for path in sources)
preserved = {}
for name in ['docs/plans/enterprise-ai-economics/execution-ledger.csv', 'docs/plans/enterprise-ai-economics/acceptance-task-map.csv',
             'docs/plans/enterprise-decision-workflow/existing-task-map.csv', 'docs/plans/enterprise-decision-workflow/existing-acceptance-map.csv',
             'src/application/tca/engine-artifact.json', 'src/application/tca/legacy-plan-projection-artifact.json',
             'src/application/enterprise/decision-workflow-engine-artifact.json', 'drizzle/0055_enterprise_decision_workflow.sql',
             'drizzle/0064_decision_reconciled_costs.sql']:
    previous = subprocess.check_output(GIT + ['show', 'HEAD:' + name], cwd=ROOT).replace(b'\r\n', b'\n')
    current = (ROOT / name).read_bytes().replace(b'\r\n', b'\n')
    assert previous == current, name
    preserved[name] = sha(ROOT / name)
old_journal = json.loads(subprocess.check_output(GIT + ['show', 'HEAD:drizzle/meta/_journal.json'], cwd=ROOT))
new_journal = read_json(ROOT / 'drizzle/meta/_journal.json')
assert new_journal['entries'][:-1] == old_journal['entries']
assert new_journal['entries'][-1]['tag'] == '0065_decision_analysis_jobs'

evidence = PREFIX + 'jobs-20261011/result.json'
notes = {
    'DWI-18': '고정 workflow·TCA·전체 입력을 G01/G02 저장 결과와 화면에 연결했습니다. 관측 완료 시각이 없으면 null을 유지하고 혼합 자료는 관측 합계로 만들지 않습니다. 모델별 단가·비율·재시도 구조의 실제 원천 연결과 여러 기간 검증은 남았습니다.',
    'DWI-21': '기존 workflow 저장소의 schemaVersion 2로 작업·lease·재시도·취소·불변 결과·감사를 저장합니다. 중복 접수와 오래된 완료·결과 변조를 차단하고 GET은 저장하지 않습니다. 실제 PostgreSQL 다중 client 경쟁, 자율 작업 소비자, G05 활성화와 운영 검증은 남았습니다.',
    'DWI-23': '수동 금액 입력 없이 고정 평가와 비교 평가를 선택해 비용 추이·변화 분석을 저장·복원합니다. 현재 권한 검사 뒤 같은 근거를 열며 한국 시각·키보드 초점·모바일을 검증했습니다. G05 실제 모델 연결, 정량 품질, 공개 추정·다른 대안과 실제 Next·Clerk 전체 검증은 남았습니다.',
}
docs_by_task = {'DWI-18': ['DWI-18-hydration.md', 'DWI-18-hydration/result.json'],
                'DWI-21': ['DWI-21-jobs.md', 'DWI-21-jobs/result.json'],
                'DWI-23': ['DWI-23-analysis-graphs.md', 'DWI-23-analysis/result.json']}
fields, rows = csv_read('execution-ledger.csv')
assert len(rows) == 48
for row in rows:
    if row['task_id'] in notes:
        row['status'] = 'in_progress'
        pair = docs_by_task[row['task_id']]
        row['implementation_evidence'] = append_ref(row['implementation_evidence'], PREFIX + pair[0])
        row['verification_evidence'] = append_ref(row['verification_evidence'], PREFIX + pair[1] + ';' + evidence)
state_counts = {status: sum(row['status'] == status for row in rows) for status in ['verified_local','implemented_local','in_progress','planned']}
assert state_counts == {'verified_local':7,'implemented_local':1,'in_progress':15,'planned':25}
csv_write('execution-ledger.csv', fields, rows)
fields, rows = csv_read('acceptance-map.csv')
assert len(rows) == 40
for row in rows:
    if row['criterion_id'] in ['DBE-18','DBE-19','DBE-38']:
        row['status'] = 'partial'
        row['evidence'] = append_ref(row['evidence'], evidence)
csv_write('acceptance-map.csv', fields, rows)
fields, rows = csv_read('delivery-handoffs.csv')
for row in rows:
    if row['handoff_id'] in ['H02','H11']:
        row['observed_status'] = 'partial'
        row['evidence'] = append_ref(row['evidence'], evidence)
csv_write('delivery-handoffs.csv', fields, rows)

summary = 'G01/G02 고정 원천 조회→작업 저장→계산→결과 복원과 화면을 연결했습니다. 27개 파일·172개 시험, 전체 타입·변경 lint/format·계층·DB·엔진 아티팩트·정적 경로 검사가 통과했습니다.'
remaining = 'G05 실제 모델, 정량 품질·공개 추정·다른 대안 자동 계산, 자율 작업 소비자·실제 PostgreSQL 경쟁, 실제 Next·Clerk·전체 품질·운영 검증은 남았습니다.'
state = 'verified_local 7개, implemented_local 1개, in_progress 15개, planned 25개'
prepend(ROOT / 'docs/HANDOVER.md', f'**2026-10-11 고정 분석 저장·화면 연결:** {summary} 합성 실제 HTTP/PGlite 브라우저에서 1,232만 원의 부분 비용과 비교 평가 선택·새로고침 저장 증가 없음·390px 화면을 확인했습니다. {remaining} 상태는 {state}입니다. [통합 증거](operations/enterprise-decision-workflow/implementation-20261010/jobs-20261011/result.json)를 따릅니다. 병렬 세션은 GPT-6.1 Sol을 사용하며 원래55/180·8GiB·사용자 서버·기존 자료를 보존했습니다. 0065는 격리 DB에만 적용했고 push·배포·고객 연결은 하지 않았습니다.')
prepend(OPS / 'README.md', f'**2026-10-11 고정 분석 통합:** {summary} {remaining} 현재 상태는 {state}이며 [통합 증거](jobs-20261011/result.json)를 따릅니다. 아래 기록은 각 시점의 이력입니다.')
main = ROOT / 'docs/plans/PLAN_enterprise-decision-workflow-implementation.md'
text = main.read_text(encoding='utf-8')
text = re.sub(r'^\| 최신 실행 상태 \|.*$', f'| 최신 실행 상태 | {state}입니다. {summary} {remaining} |', text, flags=re.M)
text += f'\n- 2026-10-11 고정 분석 저장·화면: {summary} {remaining} [통합 증거](../operations/enterprise-decision-workflow/implementation-20261010/jobs-20261011/result.json).\n'
main.write_text(text, encoding='utf-8')
for task, note in notes.items():
    path = PLAN / ('03-screens-and-workflow.md' if task == 'DWI-23' else '02-public-data-and-calculation.md')
    text = path.read_text(encoding='utf-8')
    start = text.index('## ' + task + ' ')
    end = text.find('\n## DWI-', start + 1)
    if end < 0: end = len(text)
    block = text[start:end].replace('상태: `planned`','상태: `in_progress`')
    block += f'\n- 2026-10-11 저장·화면 연결: {note} [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/jobs-20261011/result.json).\n'
    path.write_text(text[:start] + block + text[end:], encoding='utf-8')

save_json(OPS / 'jobs-20261011/result.json', {
    'baseCommit':base,'goalTurn':'progress','parallelModel':'gpt-6.1-sol','scope':'48 DWI + original 55 tasks/180 criteria + final gates',
    'statusCounts':state_counts,'tests':counts,'distinctTestsPassed':172,'distinctTestFiles':27,
    'testCountPolicy':'worker 국소 재실행은 합산하지 않습니다. 세 최종 시험 묶음의 파일은 겹치지 않습니다.',
    'finalRuns':runs,'sourceFiles':[{'path':p,'sha256':sha(ROOT / p)} for p in sources],
    'preservedFiles':preserved,'tasks':docs_by_task,'remaining':notes,'browserProof':'browser-proof.json',
    'engineArtifact':'f411bb7041a360d53e017bc5c2f7becc0036b573dd048d585bc7204e6fd499f4',
    'preservedAnalysisArtifact':'b03f0e7f62405e224888fb751ea330f655775572bc863b31ed85d16296ea085c',
    'migration':'0065_decision_analysis_jobs','tables':179,'appliedOnlyToIsolatedPGlite':True,
    'storage':{'capBytes':8*1024**3,'maxObservedBytes':max(r['maxObservedBytes'] for r in runs),'deletedExistingEvidence':False},
    'productionApplied':False,'fullBuildVerified':False,'actualNextClerkVerified':False,'realPostgresVerified':False,
    'autonomousConsumerVerified':False,'customerConnection':'held','goalComplete':False,
    'notes':['초기 HTTP RED 명령의 잘못된 -- 필터로 전체 시험이 시작되어 해당 프로세스만 중단했습니다. 대상 시험으로 다시 RED를 확인했습니다.',
             '같은 PGlite client에 겹친 트랜잭션을 실제 PostgreSQL 경쟁 검증으로 계산하지 않았습니다.',
             '브라우저 각 빌드와 이전 검증 자료를 덮어쓰거나 삭제하지 않았습니다.'],
})
save_json(OPS / 'jobs-20261011/verification.json', {'resultSha256':sha(OPS / 'jobs-20261011/result.json'),
    'checks':{'currentReadAndProcessingRights':True,'derivedSourceRights':True,'scopeAndModeIsolation':True,
              'sameCommandReplay':True,'staleLeaseCannotPublish':True,'singleResultReceipt':True,'readWritesZero':True,
              'rehashCannotHideWrongMath':True,'allTemporaryServersStopped':True,'noDeployOrCustomerConnection':True},
    'independentReview':'GPT-6.1 Sol worker의 API·resolver 읽기 검토에서 명확한 결함이 없었습니다. UI 검토의 재조회·취소 경쟁·명령 선택 보존·SVG focus·접근성 설명을 수정하고 시험했습니다.',
    'limits':remaining})

docs = ['docs/HANDOVER.md', main.relative_to(ROOT).as_posix(), PREFIX+'README.md']
docs += [(PLAN/name).relative_to(ROOT).as_posix() for name in ['execution-ledger.csv','acceptance-map.csv','delivery-handoffs.csv','02-public-data-and-calculation.md','03-screens-and-workflow.md']]
docs += [PREFIX+p for pair in docs_by_task.values() for p in pair]
docs += [p.relative_to(ROOT).as_posix() for p in (OPS/'jobs-20261011').glob('*.json')]
native = [p.relative_to(ROOT).as_posix() for p in (OPS/'native').iterdir() if p.is_file() and p.name.startswith(('dwi21-','dwi18-hydration-','dwi18-analysis-','dwi23-analysis-'))]
for folder in ['dwi21-browser-analysis','dwi21-browser-analysis-final','dwi21-browser-analysis-verified']:
    native += [p.relative_to(ROOT).as_posix() for p in (OPS/'native'/folder).glob('*.json')]
owned = sorted(set(sources+docs+native+['output/dwi23-workspace-20261011/build-analysis.cjs',Path(__file__).relative_to(ROOT).as_posix()]))
assert all((ROOT / p).is_file() for p in owned)
(ROOT/'output/enterprise-decision-implementation-20261010/jobs-owned.json').write_text(json.dumps(owned,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'sources':len(sources),'ownedFiles':len(owned),'tests':172,'states':state_counts},ensure_ascii=False))
