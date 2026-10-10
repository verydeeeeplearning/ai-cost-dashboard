from pathlib import Path
from collections import Counter
import csv, hashlib, json, re, subprocess

ROOT = Path(__file__).resolve().parents[2]
OPS = ROOT / 'docs/operations/enterprise-decision-workflow/implementation-20261010'
PLAN = ROOT / 'docs/plans/enterprise-decision-workflow'
GIT = ['git', '-c', f'safe.directory={ROOT.as_posix()}']
PREFIX = OPS.relative_to(ROOT).as_posix() + '/'
def git(*args):
    return subprocess.check_output(GIT + list(args), cwd=ROOT, text=True).strip()
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def add(old, new):
    return ';'.join(dict.fromkeys(filter(None, [*old.split(';'), new])))
def read_csv(name):
    with (PLAN / name).open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        return reader.fieldnames, list(reader)
def write_csv(name, fields, rows):
    with (PLAN / name).open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=fields, lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)
def prepend(path, text):
    lines = path.read_text(encoding='utf-8').splitlines()
    lines[2:2] = [text, '']
    path.write_text('\n'.join(lines) + '\n', encoding='utf-8')

base = git('rev-parse', 'HEAD')
assert base == '170823d9fc5f33c56fd176c33af990ccf08899cd'
assert not git('diff', '--cached', '--name-only')
assert not (OPS / 'analysis-20261011/result.json').exists()
run_names = ['dwi-analysis-final-tests', 'dwi17-native-fixture-final', 'dwi17-native-edge-green',
             'dwi-analysis-edge-typecheck', 'dwi-analysis-final-lint-verified', 'dwi17-native-edge-lint',
             'dwi-analysis-final-format', 'dwi17-native-edge-format-verified', 'dwi-analysis-final-arch',
             'dwi17-native-db-check', 'dwi-analysis-final-tca-artifacts', 'dwi-analysis-final-identity',
             'dwi-analysis-workflow-identity', 'dwi17-browser-reconciliation-build', 'dwi17-browser-reconciliation-live']
runs = []
for name in run_names:
    p = OPS / 'native' / f'{name}-result.json'
    d = json.loads(p.read_text(encoding='utf-8'))
    assert d['exitCode'] == 0 and not d['guardStopped'], name
    runs.append({k: d[k] for k in ['name', 'command', 'exitCode', 'seconds', 'maxObservedBytes']} |
                {'path': p.relative_to(ROOT).as_posix(), 'sha256': sha(p)})
log = (OPS / 'native/dwi-analysis-final-tests.log').read_text(encoding='utf-8')
test_count = int(re.search(r'Tests\s+(\d+) passed', log).group(1))
file_count = int(re.search(r'Test Files\s+(\d+) passed', log).group(1))
assert test_count == 304 and file_count == 38
edge_log = (OPS / 'native/dwi17-native-edge-green.log').read_text(encoding='utf-8')
assert re.search(r'Tests\s+2 passed \| 3 skipped', edge_log)
sources = sorted(set(git('diff', '--name-only', '--', 'src', 'test', 'scripts', 'drizzle', 'package.json', 'eslint.config.mjs', '.prettierignore').splitlines() +
                     git('ls-files', '--others', '--exclude-standard', '--', 'src', 'test', 'scripts', 'drizzle').splitlines()))
preserved = {}
for name in ['docs/plans/enterprise-ai-economics/execution-ledger.csv', 'docs/plans/enterprise-ai-economics/acceptance-task-map.csv',
             'docs/plans/enterprise-decision-workflow/existing-task-map.csv', 'docs/plans/enterprise-decision-workflow/existing-acceptance-map.csv',
             'src/application/enterprise/decision-workflow-engine-artifact.json', 'drizzle/0062_decision_fact_cost_sources.sql', 'drizzle/0063_decision_input_snapshots.sql']:
    before = subprocess.check_output(GIT + ['show', 'HEAD:' + name], cwd=ROOT).replace(b'\r\n', b'\n')
    after = (ROOT / name).read_bytes().replace(b'\r\n', b'\n')
    assert before == after, name
    preserved[name] = hashlib.sha256(after).hexdigest()
old_journal = json.loads(subprocess.check_output(GIT + ['show', 'HEAD:drizzle/meta/_journal.json'], cwd=ROOT))
new_journal = json.loads((ROOT / 'drizzle/meta/_journal.json').read_text())
assert new_journal['entries'][:-1] == old_journal['entries']
assert new_journal['entries'][-1]['tag'].startswith('0064_')
evidence = {
    'DWI-10': ('DWI-10-workspace-freshness.md', 'analysis-20261011/result.json'),
    'DWI-17': ('DWI-17-native.md', 'DWI-17-native/result.json'),
    'DWI-18': ('DWI-18-drivers.md', 'DWI-18-drivers/result.json'),
    'DWI-20': ('DWI-20-sensitivity.md', 'DWI-20/result.json'),
}
notes = {
    'DWI-10': '고정 평가가 사용한 원천의 현재 checkpoint를 읽어 공통 수집 시각과 잔여 수집을 D02에 표시합니다. 새 원천은 새 평가부터 포함하고 과거 금액·hash를 유지합니다. 수집 실패·지연의 종합 상태와 자동 갱신은 남았습니다.',
    'DWI-17': '동일 사건의 잔여 추정·확정 청구·credit을 native 원장과 TCA·자동 안건 평가로 연결했습니다. v1 원장·snapshot·TCA의 보관 엔진 재현과 현재 권한, TypeScript·SQL의 금액 일치를 확인했습니다. G03 금액은 실제 합성 브라우저에서도 확인했습니다. G01·G07 및 상세 대사 범위의 전체 화면 연결은 남았습니다.',
    'DWI-18': '기존 API 계산기로 처리량·모델 구성·재시도·cache를 고정 순서로 재계산하고 잔차·부분합·구간별 근거를 반환합니다. 실제 source artifact를 고정했습니다. 서버 원천 조회·현재 권한·저장·G01/G02 화면은 아직 연결하지 않았습니다.',
    'DWI-20': '기존 운영·현금·자원 계산기를 시나리오 포트에 연결해 직접비 민감도·증설·접점·복수 교차와 용량 초과를 검증했습니다. 지점·분석의 실제 code artifact와 고정 입력 지문을 연결했습니다. 전체 TCA·다른 축·분석 job·현재 권한·G05 화면은 남았습니다.',
}
fields, rows = read_csv('execution-ledger.csv')
for row in rows:
    task = row['task_id']
    if task not in evidence:
        continue
    document, result = evidence[task]
    assert (OPS / document).exists()
    if task != 'DWI-10': assert (OPS / result).exists()
    row['status'] = 'in_progress'
    row['implementation_evidence'] = add(row['implementation_evidence'], PREFIX + document)
    row['verification_evidence'] = add(add(row['verification_evidence'], PREFIX + result), PREFIX + 'analysis-20261011/result.json')
    patterns = {'DWI-10': ['decision-workspace'], 'DWI-17': ['reconcil', 'costs-v1', 'reconciled', '0064_', 'decision-fact-cost-source'],
                'DWI-18': ['cost-drivers', 'cost-graphs', 'analysis-engine-artifact'], 'DWI-20': ['sensitivity', 'analysis-engine-artifact']}[task]
    for name in sources:
        if any(p in name for p in patterns): row['proposed_files'] = add(row['proposed_files'], name)
counts = dict(Counter(row['status'] for row in rows))
assert len(rows) == 48 and counts == {'verified_local': 7, 'implemented_local': 1, 'in_progress': 14, 'planned': 26}
write_csv('execution-ledger.csv', fields, rows)
fields, rows = read_csv('acceptance-map.csv')
for row in rows:
    if row['criterion_id'] in ['DBE-05', 'DBE-08', 'DBE-10', 'DBE-18', 'DBE-19', 'DBE-20', 'DBE-23', 'DBE-24', 'DBE-25', 'DBE-34', 'DBE-39']:
        row['status'] = 'partial'
        row['evidence'] = add(row['evidence'], PREFIX + 'analysis-20261011/result.json')
assert len(rows) == 40
write_csv('acceptance-map.csv', fields, rows)
fields, rows = read_csv('delivery-handoffs.csv')
for row in rows:
    if row['handoff_id'] in ['H02', 'H04', 'H06', 'H07', 'H09', 'H13']:
        row['observed_status'] = 'partial'
        row['evidence'] = add(row['evidence'], PREFIX + 'analysis-20261011/result.json')
write_csv('delivery-handoffs.csv', fields, rows)
summary = '부분 청구 대사를 native 비용·TCA·자동 안건 평가에 연결하고, D02에 고정 평가 원천의 현재 수집 시각을 표시했습니다. G01/G02 비용 변화와 G05 증설·복수 교차의 계산 기반 및 실제 소스 아티팩트를 추가했습니다. 통합38개 파일·304개 시험과 추가 SQL 경계2개, 타입·변경 lint/format·계층·DB·아티팩트 검사가 통과했습니다. 합성 실제 HTTP/PGlite 브라우저에서 대사 후1,232만 원과 저장·재조회를 확인했습니다.'
remaining = 'G01/G02/G05 서버·저장·화면 연결, 정량 품질·공개 추정·다른 대안 자동 계산, 실제 Next·Clerk와 전체 품질·운영 검증은 남았습니다.'
state = 'verified_local 7개, implemented_local 1개, in_progress 14개, planned 26개'
prepend(ROOT / 'docs/HANDOVER.md', f'**2026-10-11 대사·분석 기반 연결:** {summary} {remaining} 상태는 {state}입니다. [통합 증거](operations/enterprise-decision-workflow/implementation-20261010/analysis-20261011/result.json)를 따릅니다. 0064는 격리 DB 시험에만 적용했습니다. 원래55/180·8GiB·사용자 서버와 기존 자료를 보존하며 고객 연결·운영 push는 하지 않았습니다.')
prepend(OPS / 'README.md', f'**2026-10-11 대사·분석 기반 연결:** {summary} {remaining} 상태는 {state}입니다. [통합 증거](analysis-20261011/result.json)를 따르며 아래는 각 구현 시점의 이력입니다.')
main = ROOT / 'docs/plans/PLAN_enterprise-decision-workflow-implementation.md'
lines = main.read_text(encoding='utf-8').splitlines()
for i, line in enumerate(lines):
    if line.startswith('| 최신 실행 상태 |'): lines[i] = f'| 최신 실행 상태 | {state}입니다. {summary} {remaining} |'
lines += ['', f'- 2026-10-11 대사·분석 연결: {summary} {remaining} [통합 증거](../operations/enterprise-decision-workflow/implementation-20261010/analysis-20261011/result.json).']
main.write_text('\n'.join(lines) + '\n', encoding='utf-8')
for task, note in notes.items():
    path = PLAN / ('01-foundation-and-data.md' if task == 'DWI-10' else '02-public-data-and-calculation.md')
    text = path.read_text(encoding='utf-8');start = text.index('## ' + task + ' ');end = text.find('\n## DWI-', start + 1)
    if end < 0: end = len(text)
    block = text[start:end].replace('상태: `planned`', '상태: `in_progress`')
    block += f'\n- 2026-10-11 후속: {note} [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/analysis-20261011/result.json).\n'
    path.write_text(text[:start] + block + text[end:], encoding='utf-8')
identities = {p: json.loads((ROOT / p).read_text())['artifactHash'] for p in ['src/application/tca/engine-artifact.json', 'src/application/tca/legacy-plan-projection-artifact.json', 'src/application/enterprise/decision-analysis-engine-artifact.json']}
report = {'baseCommit': base, 'goalTurn': 'progress', 'parallelModel': 'gpt-6.1-sol', 'tasks': evidence, 'statusCounts': counts,
          'integratedTests': {'files': file_count, 'passed': test_count}, 'additionalSqlEdgeTests': 2, 'distinctTestsPassed': test_count + 2,
          'testNote': '추가 SQL2개만304개에 합산합니다. 국소 재실행과 worker 회귀는 중복 합산하지 않습니다.',
          'finalRuns': runs, 'sourceFiles': [{'path': p, 'sha256': sha(ROOT / p)} for p in sources], 'preservedFiles': preserved,
          'engineIdentities': identities, 'remaining': notes, 'browserProof': 'native/dwi17-browser-reconciliation/browser-proof.json',
          'storage': {'capBytes': 8 * 1024**3, 'minFreeBytes': 16 * 1024**3, 'maxObservedBytes': max(r['maxObservedBytes'] for r in runs), 'deletedExistingEvidence': False},
          'migration': new_journal['entries'][-1]['tag'], 'productionApplied': False, 'fullBuildVerified': False, 'actualNextClerkVerified': False,
          'realPostgresVerified': False, 'customerConnection': 'held', 'allTemporaryServersStopped': True, 'goalComplete': False}
(OPS / 'analysis-20261011').mkdir(exist_ok=True)
(OPS / 'analysis-20261011/result.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
docs = ['docs/HANDOVER.md', main.relative_to(ROOT).as_posix(), PREFIX + 'README.md', PREFIX + 'analysis-20261011/result.json', PREFIX + 'DWI-17-archives.md']
docs += [(PLAN / n).relative_to(ROOT).as_posix() for n in ['execution-ledger.csv', 'acceptance-map.csv', 'delivery-handoffs.csv', '01-foundation-and-data.md', '02-public-data-and-calculation.md']]
for pair in evidence.values(): docs += [PREFIX + p for p in pair]
prefixes = ('dwi17-native-', 'dwi18-drivers-', 'dwi20-sensitivity-', 'dwi-analysis-', 'dwi10-workspace-freshness-', 'dwi17-browser-')
native = [p.relative_to(ROOT).as_posix() for p in (OPS / 'native').iterdir() if p.is_file() and p.name.startswith(prefixes)]
native += [p.relative_to(ROOT).as_posix() for p in (OPS / 'native/dwi17-browser-reconciliation').glob('*.json')]
owned = sorted(set(sources + docs + native + ['output/dwi23-workspace-20261011/build-reconciliation.cjs', Path(__file__).relative_to(ROOT).as_posix()]))
assert all((ROOT / p).is_file() for p in owned)
(ROOT / 'output/enterprise-decision-implementation-20261010/analysis-owned.json').write_text(json.dumps(owned, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'integratedTests': test_count, 'extraSqlTests': 2, 'sources': len(sources), 'ownedFiles': len(owned), 'states': counts}, ensure_ascii=False))
