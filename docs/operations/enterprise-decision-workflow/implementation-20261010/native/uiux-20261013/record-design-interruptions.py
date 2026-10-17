"""디자인 검사 중단과 실제 설정 복원 및 새 서버 경계를 보존합니다."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import uuid

ROOT = Path(__file__).resolve().parents[6]
OUT = Path(__file__).resolve().parent
sha = lambda data: hashlib.sha256(data).hexdigest()
old = OUT / 'run-83391279-e1dc-4843-b917-741e6a6c2bb3'
fresh = OUT / 'run-808c4f16-6fef-48ab-b72d-79ca1c2e3a6a'
result = json.loads((old / 'serve-uiux-result.json').read_text(encoding='utf-8'))
assert result['exitCode'] == 134 and not result['guardStopped'] and not result.get('postflightError')
assert 'Reached heap limit Allocation failed - JavaScript heap out of memory' in (old / 'serve-uiux.log').read_text(encoding='utf-8')
preservation = json.loads((old / 'preserved/preservation.json').read_text(encoding='utf-8'))
assert len(preservation) == 2
for i, item in enumerate(preservation):
    assert item['beforeHash'] == item['restoredHash']
    restored_baseline = fresh / 'preserved' / ('before-' + str(i) + '-' + Path(item['path']).name)
    assert sha(restored_baseline.read_bytes()) == item['beforeHash']
audits = []
for rid, name in [
    ('798a6f65-8e79-4f7c-90a1-8bcb0d2e142a', 'design-audit-current'),
    ('54f382f9-6a0a-407a-81ed-761cdfc5c58c', 'design-audit-fresh-server'),
]:
    log = OUT / ('run-' + rid) / (name + '.log')
    data = json.loads(log.read_text(encoding='utf-8'))
    assert len(data['screenshots']) == 0 and all(g['status'] == 'ERROR' for g in data['gates'])
    audits.append({'runId': rid, 'log': log.relative_to(ROOT).as_posix(), 'sha256': sha(log.read_bytes()),
                   'revision': data['revision'], 'gates': data['gates'], 'captureCount': 0,
                   'cliExit0IsNotGatePass': True})
owned = json.loads((OUT / 'owned-source-files.json').read_text(encoding='utf-8'))
current = {p: sha((ROOT / p).read_bytes()) for p in owned}
for directory in [old, fresh]:
    manifest = json.loads((directory / 'source-manifest.json').read_text(encoding='utf-8'))
    assert {p['path']: p['sha256'] for p in manifest['files']} == current
target = OUT / 'design-audit-interruptions-20261014.json'
with target.open('x', encoding='utf-8') as f:
    json.dump({
        'utc': datetime.now(timezone.utc).isoformat(), 'serverExitCode': 134,
        'guardStopped': False, 'maxObservedStorageBytes': result['maxObservedBytes'],
        'storageCapBytes': 80_000_000_000, 'cause': '실제6144MiB V8 heap 한도 초과입니다.',
        'oldServerFinalFileExists': (OUT / 'server-83391279-e1dc-4843-b917-741e6a6c2bb3/server-final.json').exists(),
        'normalDatabaseCloseVerified': False, 'configurationRestoration': preservation,
        'nextServerBaselineExactlyMatchesRestoredConfiguration': True, 'auditAttempts': audits,
        'source177Unchanged': True, 'freshServerRunId': '808c4f16-6fef-48ab-b72d-79ca1c2e3a6a',
        'freshServerPid': 321312, 'freshServerStillActive': True,
        'wholeQualityPassed': False, 'implementationAccepted': False,
    }, f, ensure_ascii=False, indent=2)
backup = OUT / ('design-interruption-handoff-before-' + str(uuid.uuid4()))
backup.mkdir(exist_ok=False)
files = []
for i, path in enumerate([ROOT / 'HANDOFF.md', OUT / 'PROGRESS.md', OUT / 'FINAL-REPORT.md']):
    original = path.read_bytes()
    (backup / f'{i:02d}.before').write_bytes(original)
    text = original.decode('utf-8')
    link = target.relative_to(ROOT).as_posix() if i == 0 else target.name
    paragraph = (
        '**2026-10-14 현재 독립 검토:** 브라우저 원 조건의 후속 의미 대사로7개 기준을 추가 확인해 현재 수용69/78·작업21/26입니다. '
        'UXA-067의 원 then은 전체 결과 기록이며, 같은 한 번의 전체 exit0 조건을 새로 추가하지 않았습니다. '
        '첫24PASS/1FAIL·capture 단일1PASS와 별도 품질11개 PASS 요구를 유지합니다. '
        '서버83391279/PID329700은 새D01 컴파일 중6144MiB heap OOM·exit134로 끝났고 정상 DBclose 증거는 없습니다. '
        f'설정2개 복원과 새 서버 시작 기준선의 동일성을 [실제 중단 근거]({link})에서 확인했습니다. '
        '첫 DA audit798a6f65는 연결 거부, 새 서버의54f382f9는 첫 화면20초 탐색 시간 초과로 게이트 ERROR·캡처0개입니다. '
        'CLI exit0을 디자인 PASS로 읽지 않습니다. 현재 새 서버 handle14504/run808c4f16/PID321312에서 독립A가 실제 화면을 검토하고 B는A 완료 신호를 기다립니다. '
        '기존 점수·종료된DA·최초FAIL·중단 기록을 보존하며 전체 품질 false를 유지합니다. 아래 서버15435·audit53205가 실행 중인 설명은 이전 시점입니다.\n\n'
    )
    cut = text.index('\n') + 1
    changed = text[:cut] + '\n' + paragraph + text[cut:]
    if i == 2:
        changed = changed.replace('| 이번 UI/UX 78개 | 현재62개 verified_local,16개 보강 검증·최종 대사 중입니다. 작업은16/26개 verified_local입니다. |',
                                  '| 이번 UI/UX 78개 | 현재69개 verified_local,9개 후속 검증·최종 대사 중입니다. 작업은21/26개 verified_local입니다. |')
    path.write_bytes(changed.encode('utf-8'))
    files.append({'path': path.relative_to(ROOT).as_posix(), 'beforeSha256': sha(original),
                  'beforeFile': (backup / f'{i:02d}.before').relative_to(ROOT).as_posix(), 'afterSha256': sha(path.read_bytes())})
with (backup / 'receipt.json').open('x', encoding='utf-8') as f:
    json.dump({'files': files, 'source177Unchanged': True, 'wholeQualityPassed': False}, f, ensure_ascii=False, indent=2)
print(json.dumps({'proof': str(target), 'source177Unchanged': True, 'normalOldDatabaseCloseVerified': False, 'wholeQualityPassed': False}))
