"""실제 종료 기록을 대사하며 실행별 결과를 수용 완료로 자동 환산하지 않습니다."""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import uuid

HERE = Path(__file__).resolve().parent
rows = []
for path in sorted(HERE.glob('run-*/*-result.json')):
    result = json.loads(path.read_text(encoding='utf-8'))
    name = result['name']
    log_path = path.with_name(name + '.log')
    lines = re.sub(r'\x1b\[[0-9;]*m', '', log_path.read_text(encoding='utf-8', errors='replace')).splitlines() if log_path.exists() else []
    summary = [line.strip() for line in lines if re.match(r'^\s*(Test Files|Tests|\d+ (passed|failed|skipped))\b', line)]
    manifest = path.parent / 'source-manifest.json'
    rows.append({
        'runId': path.parent.name.removeprefix('run-'), 'name': name,
        'command': result.get('command'), 'utcStart': result.get('utcStart'),
        'utcEnd': result.get('utcEnd'), 'exitCode': result.get('exitCode'),
        'guardStopped': result.get('guardStopped'), 'postflightError': result.get('postflightError'),
        'summary': summary, 'result': path.relative_to(HERE).as_posix(),
        'log': log_path.relative_to(HERE).as_posix(),
        'sourceManifest': manifest.relative_to(HERE).as_posix() if manifest.exists() else None,
    })
target = HERE / 'verification-index.json'
if target.exists():
    with (HERE / ('verification-index-before-' + str(uuid.uuid4()) + '.json')).open('xb') as file:
        file.write(target.read_bytes())
target.write_text(json.dumps({
    'generatedAt': datetime.now(timezone.utc).isoformat(),
    'scope': 'completed-uiux-run-receipts-only',
    'acceptanceAutomaticallyPromoted': False,
    'runs': rows,
}, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({'completedReceipts': len(rows), 'acceptanceAutomaticallyPromoted': False}))
