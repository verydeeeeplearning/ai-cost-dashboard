"""Validate planning documents, without executing product tests or modifying source."""
import csv
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
MAIN = HERE.parent / 'PLAN_tca-clustermax-implementation.md'
WBS = HERE / 'WORK_PACKAGES.md'
failures = []
checks = []

def check(name, ok, detail):
    checks.append({'check': name, 'passed': bool(ok), 'detail': detail})
    if not ok:
        failures.append(name)

body = WBS.read_text(encoding='utf-8')
sections = re.findall(r'^### (TC\d+-\d+) ([^\n]+)\n(.*?)(?=^### |^## |\Z)', body, re.M | re.S)
tasks = {task_id: (title, content) for task_id, title, content in sections}
check('unique_work_packages', len(tasks) == len(sections) == 52, len(tasks))
check('seven_phases', {x.split('-')[0] for x in tasks} == {f'TC{i}' for i in range(1, 8)}, sorted({x.split('-')[0] for x in tasks}))
deps = {}
existing = set()
proposed = set()
for task_id, (_, content) in tasks.items():
    dep_line = re.search(r'\*\*선행 작업\*\*:([^\n]+)', content)
    deps[task_id] = re.findall(r'TC\d+-\d+', dep_line.group(1)) if dep_line else []
    for label, bag in [('기존 연결 파일', existing), ('신규 제안 파일', proposed)]:
        match = re.search(r'\*\*' + label + r'\*\*:(.*?)(?=\n- \*\*|\Z)', content, re.S)
        if match:
            bag.update(re.findall(r'`([^`]+)`', match.group(1)))
    check(task_id + '_execution_contract', all(x in content for x in ['**RED**', '**GREEN**', '**REFACTOR·완료 증거**', '- [ ]']), 'RED/GREEN/REFACTOR/unchecked')
missing_deps = [(key, dep) for key, values in deps.items() for dep in values if dep not in tasks]
check('dependency_ids', not missing_deps, missing_deps)
visiting, visited = set(), set()
def visit(node):
    if node in visiting:
        raise ValueError(node)
    if node in visited:
        return
    visiting.add(node)
    for dep in deps[node]:
        if dep in tasks:
            visit(dep)
    visiting.remove(node)
    visited.add(node)
try:
    for task_id in tasks:
        visit(task_id)
    cycle = None
except ValueError as error:
    cycle = str(error)
check('acyclic_dependencies', cycle is None, cycle)
missing_paths = sorted(path for path in existing if not (ROOT / path).exists())
check('existing_paths_resolve', not missing_paths, {'count': len(existing), 'missing': missing_paths})
collisions = sorted(path for path in proposed if (ROOT / path).exists() and path not in existing)
# This validator is a pre-implementation check. Reclassify paths when implementation begins.
check('proposed_paths_are_not_implemented', not collisions, collisions)
with (ROOT / 'docs/design/tca-clustermax/acceptance-traceability.csv').open(encoding='utf-8-sig', newline='') as stream:
    source = {row['criterion_id']: row for row in csv.DictReader(stream)}
with (HERE / 'acceptance-implementation.csv').open(encoding='utf-8-sig', newline='') as stream:
    matrix = list(csv.DictReader(stream))
ids = [row['criterion_id'] for row in matrix]
check('unique_acceptance_ids', len(ids) == len(set(ids)), len(ids))
check('original_76_criteria_preserved', len(source) == 76 and all(any(row['criterion_id'] == key and row['acceptance'] == value['acceptance'] for row in matrix) for key, value in source.items()), len(source))
check('ui_14_criteria', len(set(ids) - set(source)) == 14 and all(f'UX{i:02}' in ids for i in range(1, 15)), len(set(ids) - set(source)))
bad_rows = []
for row in matrix:
    owner = row['owner_task']
    supports = [x for x in row['supporting_tasks'].split(';') if x]
    if owner not in tasks or any(x not in tasks for x in supports) or row['phase'] != owner.split('-')[0] or not row['test_case'] or row['proposed_test_file'] not in proposed or row['implementation_status'] != 'not_started':
        bad_rows.append(row['criterion_id'])
check('acceptance_execution_mapping', not bad_rows, bad_rows)
bad_links = []
link_count = 0
for document in [MAIN, WBS]:
    for target in re.findall(r'\]\(([^)]+)\)', document.read_text(encoding='utf-8')):
        if target.startswith(('http:', 'https:', '#', 'mailto:')):
            continue
        path = re.sub(r':\d+$', '', target.split('#')[0].strip('<>'))
        link_count += 1
        if path and not (document.parent / path).resolve().exists():
            bad_links.append({'document': document.name, 'target': target})
check('document_links', not bad_links, {'count': link_count, 'missing': bad_links})
result = {'scope': 'plan-only; no product tests executed', 'phases': 7, 'work_packages': len(tasks), 'criteria': len(matrix), 'checks': checks, 'failed': failures}
(HERE / 'plan-validation.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'checks': len(checks), 'passed': len(checks) - len(failures), 'failed': failures, 'packages': len(tasks), 'criteria': len(matrix)}, ensure_ascii=False))
raise SystemExit(bool(failures))
