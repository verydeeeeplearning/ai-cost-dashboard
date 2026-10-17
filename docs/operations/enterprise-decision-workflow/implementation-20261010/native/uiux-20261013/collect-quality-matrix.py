"""완료된 실제 명령을 모읍니다. 시험 수·내용의 최종 판단은 별도 원문 검토가 필요합니다."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
specs = [
    ('pnpm typecheck', 'final-typecheck', None),
    ('pnpm lint', 'final-lint', None),
    ('pnpm format:check', 'final-format-check', None),
    ('pnpm lint:arch', 'final-lint-arch', None),
    ('pnpm db:check', 'final-db-check', None),
    ('pnpm test:coverage', None, 'coverage'),
    ('pnpm test:e2e', None, 'required-e2e'),
    ('pnpm test:e2e:platform', None, 'platform'),
    ('pnpm check:static', None, 'static'),
    ('pnpm build', None, 'build'),
    ('pnpm audit --prod', 'final-audit-prod', None),
]
rows = []
source_names = json.loads((HERE / 'owned-source-files.json').read_text(encoding='utf-8'))
current_sources = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest()
                   for name in source_names}
for command, prefix, stage in specs:
    candidates = []
    if prefix:
        expected_arguments = command.split()[1:]
        for path in HERE.glob('run-*/*-result.json'):
            data = json.loads(path.read_text(encoding='utf-8'))
            # 실행 이름보다 실제 명령 인자를 대사해 p1 재검증도 포함합니다.
            if data.get('command', [])[-len(expected_arguments):] == expected_arguments:
                candidates.append((path.stat().st_mtime, path, data))
    else:
        for path in HERE.glob('quality-' + stage + '-*/result.json'):
            candidates.append((path.stat().st_mtime, path, json.loads(path.read_text(encoding='utf-8'))))
    if not candidates:
        rows.append({'command':command, 'status':'NOT_RUN', 'reason':'완료된 명령 기록이 없습니다.'})
        continue
    _, path, wrapper = max(candidates, key=lambda item: item[0])
    result = wrapper
    source_file = path.parent / ('source-manifest.json' if prefix else 'source-before.json')
    source_match = False
    if source_file.is_file():
        source_data = json.loads(source_file.read_text(encoding='utf-8'))
        recorded_sources = ({row['path']: row['sha256'] for row in source_data['files']}
                            if prefix else source_data)
        source_match = recorded_sources == current_sources
    log = path.with_name(wrapper['name'] + '.log') if prefix else path.parent / 'wrapper.log'
    references = [path.relative_to(ROOT).as_posix()]
    if not prefix and wrapper['adapterOutput']:
        adapter = Path(wrapper['adapterOutput'][0])
        result_path = adapter / ('required-suite-aggregate.json' if stage == 'required-e2e' else stage + '-result.json')
        assert result_path.is_file(), str(result_path)
        result = json.loads(result_path.read_text(encoding='utf-8'))
        references.append(result_path.relative_to(ROOT).as_posix())
        log = path.parent / 'wrapper.log' if stage == 'required-e2e' else adapter / (stage + '.log')
    raw = log.read_text(encoding='utf-8', errors='replace') if log.exists() else ''
    stripped = re.sub(r'\x1b\[[0-9;]*m', '', raw)
    summary = [line.strip() for line in stripped.splitlines() if re.match(r'^\s*(Test Files|Tests|\d+ (passed|failed|skipped))\b', line)]
    if stage == 'required-e2e' and wrapper.get('adapterOutput'):
        summary = [f"required={result['requiredCount']}; observed={result['observedUniqueCount']}; passed={sum(row['passed'] for row in result['results'])}; remaining={len(result['remainingIds'])}; interrupted={result['interrupted']}"]
    passed = wrapper['exitCode'] == 0 and not result.get('guardStopped') and not result.get('postflightError') and wrapper.get('sourceUnchanged', True)
    if stage == 'required-e2e':
        passed = (passed and result.get('allRequiredPassed') is True
                  and wrapper.get('canonicalArtifactsUnchanged') is True
                  and wrapper.get('legacyCapturesUnchanged') is True
                  and wrapper.get('legacyCaptureCount') == 105
                  and wrapper.get('protectedArtifacts') == 156)
    status = 'PASS' if passed else ('NOT_RUN' if not prefix and not wrapper.get('guardReached') else 'FAIL')
    if status == 'PASS' and not source_match:
        status = 'NOT_RUN'
    rows.append({'command':command, 'status':status, 'exitCode':wrapper['exitCode'],
                 'actualCommand':result.get('command', wrapper.get('command')),
                 'resultFiles':references, 'log':log.relative_to(ROOT).as_posix(),
                 'summary':summary, 'sourceUnchanged':wrapper.get('sourceUnchanged'),
                 'guardStopped':result.get('guardStopped'), 'postflightError':result.get('postflightError'),
                 'currentSourceMatch':source_match,
                 'sourceBasis':'current' if source_match else 'historical',
                 'sourceNote':None if source_match else '현재 소스와 다른 시점의 결과입니다. 과거 PASS를 현재 PASS로 쓰지 않으며 과거 FAIL은 이력으로 보존합니다.',
                 'requiresScopeReview':True})
output = {'generatedAt':datetime.now(timezone.utc).isoformat(), 'commands':rows,
          'wholeQualityPassed':all(row['status']=='PASS' for row in rows),
          'customerIntegrationActivated':False, 'pushOrDeploymentPerformed':False,
          'currentSourceHashes':current_sources,
          'note':'명령 exit의 대사입니다. 실제 시험·보존·건너뜀 범위는 원출력과 최종 보고서를 함께 읽습니다.'}
target = HERE / 'quality-matrix.json'
if target.exists():
    data=target.read_bytes()
    backup=HERE/(hashlib.sha256(data).hexdigest()+'.quality-matrix-before')
    if not backup.exists(): backup.write_bytes(data)
target.write_text(json.dumps(output, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
print(json.dumps({row['command']:row['status'] for row in rows}))
