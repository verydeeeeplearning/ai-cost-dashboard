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
for command, prefix, stage in specs:
    candidates = []
    if prefix:
        expected_arguments = command.split()[1:]
        for path in HERE.glob('run-*/*-result.json'):
            data = json.loads(path.read_text(encoding='utf-8'))
            # final-lint-arch도 final-lint로 시작하므로 실제 명령 인자를 함께 대사합니다.
            if (data.get('name', '').startswith(prefix)
                and data.get('command', [])[-len(expected_arguments):] == expected_arguments):
                candidates.append((path.stat().st_mtime, path, data))
    else:
        for path in HERE.glob('quality-' + stage + '-*/result.json'):
            candidates.append((path.stat().st_mtime, path, json.loads(path.read_text(encoding='utf-8'))))
    if not candidates:
        rows.append({'command':command, 'status':'PENDING', 'reason':'현재 변경의 완료된 명령 기록이 없습니다.'})
        continue
    _, path, wrapper = max(candidates, key=lambda item: item[0])
    result = wrapper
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
    rows.append({'command':command, 'status':status, 'exitCode':wrapper['exitCode'],
                 'actualCommand':result.get('command', wrapper.get('command')),
                 'resultFiles':references, 'log':log.relative_to(ROOT).as_posix(),
                 'summary':summary, 'sourceUnchanged':wrapper.get('sourceUnchanged'),
                 'guardStopped':result.get('guardStopped'), 'postflightError':result.get('postflightError'),
                 'requiresScopeReview':True})
output = {'generatedAt':datetime.now(timezone.utc).isoformat(), 'commands':rows,
          'wholeQualityPassed':all(row['status']=='PASS' for row in rows),
          'customerIntegrationActivated':False, 'pushOrDeploymentPerformed':False,
          'note':'명령 exit의 대사입니다. 실제 시험·보존·건너뜀 범위는 원출력과 최종 보고서를 함께 읽습니다.'}
target = HERE / 'quality-matrix.json'
if target.exists():
    data=target.read_bytes()
    backup=HERE/(hashlib.sha256(data).hexdigest()+'.quality-matrix-before')
    if not backup.exists(): backup.write_bytes(data)
target.write_text(json.dumps(output, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
print(json.dumps({row['command']:row['status'] for row in rows}))
