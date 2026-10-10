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

def add(value, item):
    return ';'.join(dict.fromkeys(filter(None, [*value.split(';'), item])))

def read_csv(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        return reader.fieldnames, list(reader)

def write_csv(path, fields, rows):
    with path.open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=fields, lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)

base = git('rev-parse', 'HEAD')
assert base == '912a6870a0a040a4aa74a2fc5ff65f443ce53c1b'
assert not git('diff', '--cached', '--name-only')
run_names = ['workspace-final-tests', 'workspace-final-type-confirmed', 'workspace-final-lint-confirmed',
             'workspace-final-format-certified', 'workspace-final-arch-verified',
             'workspace-final-tca-artifacts', 'workspace-final-workflow-artifact']
runs = []
for name in run_names:
    p = OPS / 'native' / f'{name}-result.json'
    d = json.loads(p.read_text(encoding='utf-8'))
    assert d['exitCode'] == 0 and not d['guardStopped'], name
    runs.append({k: d[k] for k in ['name', 'command', 'exitCode', 'seconds', 'maxObservedBytes']} |
                {'path': p.relative_to(ROOT).as_posix(), 'sha256': sha(p)})
log = (OPS / 'native/workspace-final-tests.log').read_text(encoding='utf-8')
tests = int(re.search(r'Tests\s+(\d+) passed', log).group(1))
test_files = int(re.search(r'Test Files\s+(\d+) passed', log).group(1))
sources = sorted(set(git('diff', '--name-only', '--', 'src', 'test', 'drizzle', 'eslint.config.mjs', '.prettierignore').splitlines() +
                     git('ls-files', '--others', '--exclude-standard', '--', 'src', 'test', 'drizzle').splitlines()))
assert all((ROOT / p).is_file() for p in sources)
preserved = {}
for name in ['docs/plans/enterprise-ai-economics/execution-ledger.csv',
             'docs/plans/enterprise-ai-economics/acceptance-task-map.csv',
             'docs/plans/enterprise-decision-workflow/existing-task-map.csv',
             'docs/plans/enterprise-decision-workflow/existing-acceptance-map.csv',
             'src/application/tca/engine-artifact.json',
             'src/application/tca/legacy-plan-projection-artifact.json',
             'src/application/enterprise/decision-workflow-engine-artifact.json']:
    old = subprocess.check_output(GIT + ['show', 'HEAD:' + name], cwd=ROOT).replace(b'\r\n', b'\n')
    new = (ROOT / name).read_bytes().replace(b'\r\n', b'\n')
    assert old == new, name
    preserved[name] = hashlib.sha256(new).hexdigest()
assert not git('diff', '--name-only', '--', 'src/infrastructure/tca/archives')
evidence = {
    'DWI-08': [('DWI-08-snapshot-impacts.md', 'DWI-08-snapshot-impacts/result.json')],
    'DWI-16': [('DWI-16-input-snapshots.md', 'DWI-16-input-snapshots/result.json'),
               ('DWI-16-derived-access.md', 'derived-access/result.json')],
    'DWI-17': [('DWI-17-coverage.md', 'DWI-17-coverage/result.json')],
    'DWI-22': [('DWI-22-workspace.md', 'DWI-22-workspace/result.json')],
    'DWI-23': [('DWI-23-screen.md', 'workspace-20261011/result.json')],
}
for pairs in evidence.values():
    for document, result in pairs:
        assert (OPS / document).is_file(), document
        if not result.startswith('workspace-20261011'):
            assert (OPS / result).is_file(), result
notes = {
    'DWI-08': '전체 고정 입력과 당시 미도착 근거에서도 영향 원장·TCA·안건을 조회합니다. 사용한 입력과 도착을 기다리던 참조를 구분하고 과거 원장·평가를 유지합니다. 공개 자료 변화·신호·선택/승인 후속 연결은 남았습니다.',
    'DWI-16': '비용 원장과 같은 transaction에 전체 원천 입력 snapshot을 저장합니다. 비용에서 제외된 자료의 현재 권한도 파생 TCA·검토 조회에서 확인합니다. 공개 추정·다른 대안 자동 계산·나머지 비용 기준·36개월 설계 oracle은 남았습니다.',
    'DWI-17': '합성 feed의 명시적 청구 수량 범위를 SQL로 저장하고 실제 대사 HTTP에 연결했습니다. 원천100 중 청구60·잔여40과 서비스 배부를 구분합니다. 이 대사 결과의 native 원장·TCA·안건 비용 연결은 남았습니다.',
    'DWI-22': '고정 평가의 workspace·G03/G04·표·근거 상세와 현재 행동 권한을 실제 읽기 전용 HTTP에 연결했습니다. G01·G02·G05, 분석 job·원천 최신성과 정량 품질은 남았습니다.',
    'DWI-23': 'Main 공통 UI로 G03 비용·G04 확인 범위·표·drawer와 새 기준안 평가를 연결했습니다. 합성 실제 HTTP/PGlite 브라우저에서 같은 금액·저장·재조회·모바일·초점을 확인했습니다. 실제 Next 로그인 환경과 전체 G01~G05 여정은 남았습니다.',
}
fields, rows = read_csv(PLAN / 'execution-ledger.csv')
for row in rows:
    task = row['task_id']
    if task not in evidence:
        continue
    row['status'] = 'in_progress'
    for document, result in evidence[task]:
        row['implementation_evidence'] = add(row['implementation_evidence'], PREFIX + document)
        row['verification_evidence'] = add(row['verification_evidence'], PREFIX + result)
    row['verification_evidence'] = add(row['verification_evidence'], PREFIX + 'workspace-20261011/result.json')
    patterns = {'DWI-08': ['fact-impact', 'snapshot-impact'], 'DWI-16': ['input-snapshot', 'decision-input-access', 'snapshot-derived-access'],
                'DWI-17': ['coverage', 'reconciliation', 'synthetic-decision'], 'DWI-22': ['decision-workspace.ts', 'decision-views-api', '/views/'],
                'DWI-23': ['decision-workspace', '/workspace/page.tsx']}[task]
    for name in sources:
        if any(x in name for x in patterns):
            row['proposed_files'] = add(row['proposed_files'], name)
counts = dict(Counter(row['status'] for row in rows))
assert len(rows) == 48 and counts == {'verified_local': 7, 'implemented_local': 1, 'in_progress': 12, 'planned': 28}, counts
write_csv(PLAN / 'execution-ledger.csv', fields, rows)
fields, rows = read_csv(PLAN / 'acceptance-map.csv')
assert len(rows) == 40
for row in rows:
    if row['criterion_id'] in ['DBE-08', 'DBE-10', 'DBE-20', 'DBE-22', 'DBE-34']:
        row['status'] = 'partial'
        row['evidence'] = add(row['evidence'], PREFIX + 'workspace-20261011/result.json')
write_csv(PLAN / 'acceptance-map.csv', fields, rows)
fields, rows = read_csv(PLAN / 'delivery-handoffs.csv')
for row in rows:
    if row['handoff_id'] in ['H02', 'H04', 'H07', 'H13']:
        row['observed_status'] = 'partial'
        row['evidence'] = add(row['evidence'], PREFIX + 'workspace-20261011/result.json')
write_csv(PLAN / 'delivery-handoffs.csv', fields, rows)

summary = f'전체 입력 고정·제외 자료의 파생값 권한·실제 청구 수량 대사·D02 조회와 첫 그래프 화면을 연결했습니다. 통합 {test_files}개 파일·{tests}개 시험과 타입·변경 lint/format·계층·아티팩트 검사를 통과했습니다. G01·G02·G05, 정량 품질·공개 추정·다른 대안 자동 계산과 전체 통합 검증은 남아 있습니다.'
state = 'verified_local 7개, implemented_local 1개, in_progress 12개, planned 28개'
def prepend(path, text):
    lines = path.read_text(encoding='utf-8').splitlines()
    lines[2:2] = [text, '']
    path.write_text('\n'.join(lines) + '\n', encoding='utf-8')
prepend(ROOT / 'docs/HANDOVER.md', f'**2026-10-11 D02 화면·입력 고정 통합:** {summary} 상태는 {state}입니다. [화면 범위](operations/enterprise-decision-workflow/implementation-20261010/DWI-23-screen.md)와 [통합 증거](operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json)를 따릅니다. 브라우저는 실제 HTTP·격리 PGlite를 연결한 React 도구에서 확인했으며 실제 Next·Clerk 검증과 구분합니다. 새 병렬 세션은 GPT-6.1 Sol을 사용합니다. 8GiB 상한·기존 자료·사용자 서버·고객 연결 보류를 유지하며 운영 반영은 하지 않았습니다.')
prepend(OPS / 'README.md', f'**2026-10-11 D02 화면·입력 고정 통합:** {summary} 현재 상태는 {state}입니다. [화면 범위](DWI-23-screen.md), [통합 증거](workspace-20261011/result.json)를 따르며 아래는 각 구현 시점의 이력입니다.')
main = ROOT / 'docs/plans/PLAN_enterprise-decision-workflow-implementation.md'
lines = main.read_text(encoding='utf-8').splitlines()
for i, line in enumerate(lines):
    if line.startswith('| 최신 실행 상태 |'):
        lines[i] = f'| 최신 실행 상태 | {state}입니다. {summary} |'
lines.extend(['', f'- 2026-10-11 D02 연결: {summary} [통합 증거](../operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json). 실제 Next·Clerk·전체 빌드는 미검증이며, 기존55/180과 계획48개의 범위를 유지합니다.'])
main.write_text('\n'.join(lines) + '\n', encoding='utf-8')
for task, note in notes.items():
    filename = '01-foundation-and-data.md' if task == 'DWI-08' else '03-screens-and-workflow.md' if task in ['DWI-22', 'DWI-23'] else '02-public-data-and-calculation.md'
    path = PLAN / filename
    text = path.read_text(encoding='utf-8')
    start = text.index('## ' + task + ' ')
    end = text.find('\n## DWI-', start + 1)
    if end < 0:
        end = len(text)
    block = text[start:end].replace('상태: `planned`', '상태: `in_progress`')
    block += f'\n- 2026-10-11 후속: {note} [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json)를 따르며 상태는 in_progress입니다.\n'
    path.write_text(text[:start] + block + text[end:], encoding='utf-8')
report = {
    'baseCommit': base, 'goalTurn': 'progress', 'parallelModel': 'gpt-6.1-sol', 'tasks': list(evidence),
    'statusCounts': counts, 'testsPassed': tests, 'testFilesPassed': test_files, 'finalRuns': runs,
    'sourceFiles': [{'path': p, 'sha256': sha(ROOT / p)} for p in sources], 'preservedFiles': preserved,
    'taskEvidence': evidence, 'remainingByTask': notes,
    'browser': {'scope': 'React production components + actual HTTP factories + isolated PGlite',
                'proof': 'native/dwi23-browser/browser-proof.json', 'followup': 'native/dwi23-browser-theme/browser-proof.json',
                'actualNextClerkVerified': False},
    'database': {'migration': '0063_decision_input_snapshots.sql', 'dbCheck': 'native/dwi16-snapshots-db-01-result.json', 'productionApplied': False},
    'storage': {'capBytes': 8 * 1024**3, 'minFreeBytes': 16 * 1024**3, 'deletedExistingEvidence': False,
                'maxObservedBytes': max(r['maxObservedBytes'] for r in runs)},
    'fullBuildVerified': False, 'realPostgresVerified': False, 'customerConnection': 'held', 'productionRelease': 'not_requested',
}
(OPS / 'workspace-20261011').mkdir(exist_ok=True)
(OPS / 'workspace-20261011/result.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
docs = ['docs/HANDOVER.md', main.relative_to(ROOT).as_posix()] + [(PLAN / f).relative_to(ROOT).as_posix() for f in
    ['execution-ledger.csv', 'acceptance-map.csv', 'delivery-handoffs.csv', '01-foundation-and-data.md', '02-public-data-and-calculation.md', '03-screens-and-workflow.md']]
docs += [PREFIX + 'README.md', PREFIX + 'workspace-20261011/result.json', PREFIX + 'DWI-23-review.md']
for pairs in evidence.values():
    for pair in pairs:
        docs += [PREFIX + p for p in pair]
prefixes = ('dwi08-snapshot-', 'dwi08-finish-', 'dwi16-snapshots-', 'dwi17-coverage-', 'dwi22-workspace-', 'dwi23-', 'snapshot-rights-', 'workspace-final-')
native = [p.relative_to(ROOT).as_posix() for p in (OPS / 'native').iterdir() if p.is_file() and p.name.startswith(prefixes)]
for folder in ['dwi23-browser', 'dwi23-browser-verified', 'dwi23-browser-theme']:
    native += [p.relative_to(ROOT).as_posix() for p in (OPS / 'native' / folder).glob('*.json')]
harness = [p.relative_to(ROOT).as_posix() for p in (ROOT / 'output/dwi23-workspace-20261011').iterdir() if p.suffix in ['.ts', '.tsx', '.mjs', '.cjs']]
owned = sorted(set(sources + docs + native + harness + [Path(__file__).relative_to(ROOT).as_posix()]))
assert all((ROOT / p).is_file() for p in owned)
(ROOT / 'output/enterprise-decision-implementation-20261010/workspace-owned.json').write_text(json.dumps(owned, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'tests': tests, 'sourceFiles': len(sources), 'ownedFiles': len(owned), 'counts': counts}, ensure_ascii=False))
