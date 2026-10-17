"""실제 브라우저 종료 기록을 보존하고 현재 인수인계에 연결합니다."""
from pathlib import Path
from datetime import datetime, timezone
import base64
import hashlib
import json
import uuid

ROOT = Path(__file__).resolve().parents[6]
OUT = Path(__file__).resolve().parent
sha = lambda data: hashlib.sha256(data).hexdigest()
names = json.loads((OUT / 'owned-source-files.json').read_text(encoding='utf-8'))
sources = {name: sha((ROOT / name).read_bytes()) for name in names}
assert len(sources) == 177
records, tests, relevant = [], [], []
selected_attachments = {
    'stored-reference-proof', 'd02-projection-detail-proof', 'actual-distinct-fixed-targets',
    'viewport-and-motion-proof', 'common-shell-proof', 'disabled-reason-input-proof',
    'native-zoom-proof', 'capture-provenance',
}
for rid, command, expected_exit in [
    ('e38b117b-bddd-4b18-ae16-8a1758dca417', 'browser-verification-gaps', 1),
    ('9ff1fd7f-60bb-4cce-abaf-1938c506f724', 'browser-finish-capture-recheck', 0),
]:
    report = ROOT / 'output/playwright' / rid / 'uiux/results.json'
    run = OUT / ('run-' + rid)
    manifest = json.loads((run / 'source-manifest.json').read_text(encoding='utf-8'))
    assert {f['path']: f['sha256'] for f in manifest['files']} == sources
    outcome = json.loads((run / (command + '-result.json')).read_text(encoding='utf-8'))
    assert outcome['exitCode'] == expected_exit and not outcome['guardStopped']
    assert not outcome.get('postflightError')
    raw = json.loads(report.read_text(encoding='utf-8'))
    records.append({
        'runId': rid, 'exitCode': expected_exit, 'stats': raw['stats'],
        'guardStopped': False, 'sourceCount': 177, 'currentSourceMatchesStart': True,
        'inputs': [{'path': p.relative_to(ROOT).as_posix(), 'sha256': sha(p.read_bytes())} for p in
                   [report, run / (command + '-result.json'), run / (command + '.log'), run / 'source-manifest.json']],
    })
    def walk(suite):
        for spec in suite.get('specs', []):
            for test in spec['tests']:
                assert len(test['results']) == 1
                result = test['results'][0]
                tests.append({'runId': rid, 'title': spec['title'], 'status': result['status'],
                              'file': spec.get('file'), 'line': spec.get('line')})
                for attachment in result.get('attachments', []):
                    if attachment.get('name') in selected_attachments:
                        content = (base64.b64decode(attachment['body']) if attachment.get('body') else
                                   Path(attachment['path']).read_bytes())
                        relevant.append({'runId': rid, 'test': spec['title'], 'name': attachment['name'],
                                         'sha256': sha(content), 'value': json.loads(content)})
        for child in suite.get('suites', []):
            walk(child)
    for suite in raw['suites']:
        walk(suite)
assert records[0]['stats']['expected'] == 24 and records[0]['stats']['unexpected'] == 1
assert records[1]['stats']['expected'] == 1 and records[1]['stats']['unexpected'] == 0
assert all(r['stats']['skipped'] == 0 and r['stats']['flaky'] == 0 for r in records)
initial = [t for t in tests if t['runId'] == records[0]['runId']]
passes = {t['title'] for t in tests if t['status'] == 'passed'}
assert len(initial) == 25 and len(passes) == 25
assert len([a for a in relevant if a['name'] == 'capture-provenance'][0]['value']['captures']) == 6

quality = []
for rid in [
    'f9263243-3b54-4001-b0a2-e16deac829af', 'a20a2898-fee2-4581-b030-d53f7419ace9',
    '6671bf15-066e-4b68-87ca-44d68a49b9e5', '87c7506e-1e46-4f81-bb58-c24908bad100',
]:
    candidates = list((OUT / ('run-' + rid)).glob('*-result.json'))
    assert len(candidates) == 1
    outcome = json.loads(candidates[0].read_text(encoding='utf-8'))
    assert outcome['exitCode'] == 0 and not outcome['guardStopped'] and not outcome.get('postflightError')
    quality.append({'name': outcome['name'], 'path': candidates[0].relative_to(ROOT).as_posix(),
                    'exitCode': 0, 'sha256': sha(candidates[0].read_bytes())})
proof = {
    'utc': datetime.now(timezone.utc).isoformat(), 'runs': records, 'tests': tests,
    'currentSourceCount': 177, 'sourceHashes': sources, 'sourceUnchangedAcrossBothRuns': True,
    'initialSuitePassed': False, 'initialFailurePreserved': True,
    'failedTestRecheckPassedWithoutSourceOrOracleChange': True,
    'configuredTestsWithCompletedPass': 25, 'configuredTestCount': 25,
    'relevantRawAttachments': relevant, 'currentStaticQuality': quality,
    'serverRunId': '83391279-e1dc-4843-b917-741e6a6c2bb3', 'serverPid': 329700,
    'serverStillActive': True, 'serverClosureVerified': False,
    'newDesignAuditStillPending': True, 'wholeQualityPassed': False,
    'implementationAccepted': False, 'authoritativeBrowserCriteriaPromoted': False,
    'limitations': [
        '최초 전체 실행은24PASS/1FAIL이며 해당 exit1을 변경하지 않았습니다.',
        '동일한30초 기대와 소스의 단일 재확인은 첫 컴파일이 끝난 뒤의 실행입니다.',
        '합성 인증·격리 DB·표시 stub·transport 오류·터치 에뮬레이션을 실제 고객이나 사람의 관찰로 확대하지 않습니다.',
        'coverage FAIL·원380개·platform·새DA·최종 원장 대사는 별도입니다.',
    ],
}
target = OUT / 'browser-verification-gaps-closure.json'
with target.open('x', encoding='utf-8') as f:
    json.dump(proof, f, ensure_ascii=False, indent=2)

docs = [ROOT / 'HANDOFF.md', OUT / 'PROGRESS.md', OUT / 'FINAL-REPORT.md']
backup = OUT / ('browser-handoff-before-' + str(uuid.uuid4()))
backup.mkdir(exist_ok=False)
doc_records = []
for i, path in enumerate(docs):
    raw = path.read_bytes()
    saved = backup / f'{i:02d}.before'
    saved.write_bytes(raw)
    text = raw.decode('utf-8')
    relative_link = target.relative_to(ROOT).as_posix() if path == docs[0] else target.name
    paragraph = (
        '**2026-10-14 최신 브라우저·원장 대사:** 전체 UIX 실행 `e38b117b`는24통과·1실패로 끝났고, '
        '실패한 전체 페이지 캡처를 동일 소스·동일30초 기준의 `9ff1fd7f`에서 다시 확인해1통과했습니다. '
        '소유 소스177개는 두 실행 시작 명세와 같습니다. 최초 실패는 보존하며 개발 서버 첫 화면20.4초·API29.7초 컴파일 로그와 연결합니다. '
        '이름 선택·네 저장 참조·서로 다른 두 고정 이름과 지문·두 대안 근거·메뉴·오류 복구·두 테마·화면 크기·실제 Chrome200%·키보드/터치 사유를 확인했습니다. '
        f'[실제 종료 근거]({relative_link})를 따릅니다. 최신 타입·lint·계층·전체 서식 검사도 종료 PASS입니다. '
        '혼합 SQL 페이지와 workflow 회귀의 독립 후속 검토로 UXA-010/064만 다시 검증 완료로 표시하여 현재 수용62/78·작업16/26입니다. '
        '다른 브라우저 기준의 의미 대사와 원380개·platform·새 DA·최종 인수는 남아 전체 품질 false를 유지합니다. '
        '현재 소유 서버 handle15435/run83391279/PID329700과 새 DA audit handle53205/run798a6f65를 확인합니다. '
        '아래60/78·14/26·98323 실행 중 문구는 이전 시점의 기록입니다.\n\n'
    )
    split = text.index('\n') + 1
    changed = text[:split] + '\n' + paragraph + text[split:]
    if path == docs[2]:
        changed = changed.replace('| 이번 UI/UX 78개 | 현재60개 verified_local,18개 보강 검증·최종 대사 중입니다. 작업은14/26개 verified_local입니다. |',
                                  '| 이번 UI/UX 78개 | 현재62개 verified_local,16개 보강 검증·최종 대사 중입니다. 작업은16/26개 verified_local입니다. |')
    path.write_bytes(changed.encode('utf-8'))
    doc_records.append({'path': path.relative_to(ROOT).as_posix(), 'before': saved.relative_to(ROOT).as_posix(),
                        'beforeSha256': sha(raw), 'afterSha256': sha(path.read_bytes())})
assert {name: sha((ROOT / name).read_bytes()) for name in names} == sources
with (backup / 'receipt.json').open('x', encoding='utf-8') as f:
    json.dump({'files': doc_records, 'source177Unchanged': True, 'wholeQualityPassed': False}, f, ensure_ascii=False, indent=2)
print(json.dumps({'proof': str(target), 'configuredTestsWithCompletedPass': 25,
                  'initialExit1Preserved': True, 'source177Unchanged': True, 'wholeQualityPassed': False}))
