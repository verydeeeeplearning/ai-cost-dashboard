from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import uuid

root = Path(__file__).resolve().parents[2]
base = root / 'output/reference-data-pipeline-20261015'
docs = root / 'docs/operations/reference-data-pipeline-20261015'
backup = base / ('report-before-' + str(uuid.uuid4()))
backup.mkdir()

def read(path):
    return json.loads(path.read_text(encoding='utf-8'))

def write(path, text, expected=None):
    before = path.read_bytes()
    if expected is not None and before != expected:
        raise RuntimeError('공유 파일이 바뀌어 덮어쓰지 않습니다: ' + str(path))
    target = backup / path.relative_to(root)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(before)
    path.write_bytes(text.encode('utf-8'))

def suite_summary(suite_id):
    p = root / 'output/token-supply-chain-final-quality-20261013/native' / ('fixture-suites-' + suite_id)
    d = read(p / 'required-suite-aggregate.json')
    stages = []
    for stage_dir in p.iterdir():
        proof = stage_dir / 'stage-proof.json' if stage_dir.is_dir() else None
        if proof is None or not proof.is_file():
            continue
        s = read(proof)
        results = [r for r in d['results'] if r['stage'] == s['stage']]
        stages.append({
            'stage': s['stage'], 'passed': sum(r['passed'] for r in results),
            'failed': sum(not r['passed'] for r in results),
            'stageExitCode': s['exitCode'], 'serverExitCode': s['serverExitCode'],
            'serverSignalCode': s['serverSignalCode'], 'transportVerified': s['transportVerified'],
            'failure': s['failure'],
        })
    return {
        'suiteId': suite_id, 'requiredCount': d['requiredCount'],
        'observedUniqueCount': d['observedUniqueCount'],
        'passed': sum(r['passed'] for r in d['results']),
        'failed': sum(not r['passed'] for r in d['results']),
        'unexecuted': len(d['remainingIds']), 'allRequiredPassed': d['allRequiredPassed'],
        'stages': stages,
    }

status_path = docs / 'validation-status.json'
status = read(status_path)
status.update(read(base / 'final-report-draft.json'))
status.update(read(base / 'final-report-gates.json'))
status['updatedAt'] = datetime.now(timezone.utc).isoformat()
status['previousValidationCopy'] = (backup / status_path.relative_to(root)).relative_to(root).as_posix()
coverage = read(base / 'quality/9a961a0a-801c-4cb9-8c59-6773ee5db568/diagnostic-summary.json')
status['fullCoverage'].update({
    'status': coverage['status'], 'files': coverage['files'], 'fileSummary': coverage['fileSummary'],
    'tests': coverage['tests'], 'seconds': coverage['seconds'], 'guardStopped': False,
    'coverageSummaryExists': False, 'thresholdsVerified': False,
    'followup': coverage['followup'],
})
status['latestFocus'] = {'runId': status['focusedRegression']['runId'], 'status': 'passed'}
status['productionBuild']['boundary'] = 'pipeline production files unchanged after this build; concurrent unrelated source changes remain separately recorded'
status['requiredE2e']['apiFirstPass']['followup'] = 'API3 passed in selected suite 5c2c96bc-7080-41f8-9bb4-9d091e405f34 after compile preparation'
status['requiredE2e']['selectedStageRerun'] = {
    'status': 'completed-partial-diagnostics', 'whole380PassClaimed': False,
    'runs': [suite_summary(id) for id in [
        '5c2c96bc-7080-41f8-9bb4-9d091e405f34',
        'f8659856-9a14-4d59-b8ea-ff0e4d6b4749',
        'b7493db1-f263-43d0-b692-c683813882ee',
        *read(base / 'final-report-gates.json')['selectedFileSuiteIds'],
    ]],
    'boundary': 'different selected executions and source versions are not merged into one whole-380 pass',
}
status['browserTestContractRecovery'] = {
    'before': 'output/reference-data-pipeline-20261015/e2e-state-before-c02fbe0d-ef73-4157-ad18-b655f065bef6/manifest.json',
    'changes': ['existing removed-membership404 contract and fixture cleanup',
                'open collapsed mobile screen navigation before selecting destination',
                'actual Next transport header and response proof for read-only compile preparation'],
    'productionGuardsChanged': False, 'original380IdsChanged': False, 'testTimeoutsChanged': False,
}
status['ownedInventoryCount'] = len(read(docs / 'owned-files.json'))
status['latestBoundaryTests'] = status['latestUiAndLoader']
write(status_path, json.dumps(status, ensure_ascii=False, indent=2) + '\n')

readme = docs / 'README.md'
prefix = readme.read_text(encoding='utf-8').split('## 품질 검사와 남은 경계')[0]
prefix = prefix.replace(
    '임금·전력·금리 등 현재 사용하는 고정 자료의 검증된 계약과 Enterprise 근거·권리 경로를 재사용합니다.',
    '임금·전력·금리 등 현재 사용하는 고정 자료의 검증된 계약과 Enterprise 근거·권리 경로를 재사용합니다. 새 공표본의 자동 탐색·수집과 조사 출처별 추출 검증은 승인·계약이 필요한 보류 항목으로 남깁니다.',
)
section = (base / 'final-quality-section.md').read_text(encoding='utf-8')
graft = status['graft']
section = section.replace(
    '`45bfe1e2-3316-4726-9473-afec4d5622b1`: Graft 4,120파일·29,774노드·94,745연결 갱신',
    f"`{graft['runId']}`: Graft {graft['files']:,}파일·{graft['nodes']:,}노드·{graft['edges']:,}연결 갱신",
)
selected = status['requiredE2e']['selectedStageRerun']['runs'][-3:]
section += '\n최종 실패 파일 재검증: ' + ' / '.join(
    f"`{s['suiteId']}` {s['passed']}통과·{s['failed']}실패·{s['unexecuted']}미실행"
    for s in selected
) + '입니다. 각 실행의 필수 380개 중 선택 밖 ID는 미실행이며 전체 통과를 뜻하지 않습니다.\n'
write(readme, prefix + section)

plan = root / 'docs/plans/PLAN_reference-data-pipeline.md'
plan_text = plan.read_text(encoding='utf-8')
plan_text = plan_text.replace('작성·갱신일: 2026-10-15.', '작성·갱신일: 2026-10-16.')
plan_text += '\n- 최종 구현 검증: 관련 30파일·200건, 근거 창·CSV·메타 정보·저장/로더 8파일·41건, 생산 빌드·정적 검사·타입·계층·로컬 DB·운영 의존성 검사가 통과했습니다. 전체 커버리지는 8실패 진단으로 보존하며, 수정한 CSV 외 시간 초과 5건은 같은 제한 시간의 비커버리지 재현에서 통과했습니다. 별도 Enterprise 계약 기대 차이 2건, 전체 380개 E2E와 플랫폼 인증 조건·전역 서식은 P05에 남깁니다.\n'
plan_text += '- 마지막 E2E 보완: 불변 원장 GET을 가로채 해시 세 종류를 변경하고 상세·금액 차단과 서버 원본 보존을 확인합니다. 구성원 제거는 기존 계약의 404를 기대하고 시험 후 합성 권한 상태를 복구합니다. 모바일의 접힌 화면 이동 메뉴를 직접 펼쳐 재방문·뒤로가기를 검사합니다. 원래 금액·개정·권리 기준과 380개 ID·시간 제한은 유지했습니다.\n'
write(plan, plan_text)

handoff = root / 'HANDOFF.md'
original = handoff.read_bytes()
text = original.decode('utf-8')
prefix = '2026-10-16 공개 자료 파이프라인:'
matching = [line for line in text.splitlines() if line.startswith(prefix)]
assert len(matching) == 1, '공유 HANDOFF의 이 작업 문단만 수정합니다.'
replacement = prefix + ' 수집 후 검증·기존 발행·고정 묶음·API/계산·권리 제한·공개 동기화·관리 화면의 P01~P04를 구현했습니다. 관련 30파일 200건과 UI/저장/로더 8파일 41건, 최신 빌드 19b76e93·정적 c033603a·타입/대상 린트/계층/로컬 DB·운영 의존성 검사가 통과했습니다. 전체 coverage 9a961a0a는 8실패 진단이며 CSV 회귀 수정, 시간 초과 5건의 동일 제한 재현 통과와 별개로 Enterprise 계약 기대 차이 2건이 남습니다. 필수380 E2E 전체 통과·플랫폼 인증·전역 서식과 운영 전환은 P05 미완료로 유지합니다. 기본 정책95개(조사57군)의 자동 발행/권리 확인은 모두0이며 운영 상태 조회 결과가 아닙니다. 운영 수집·발행·DB 적용·환경 변경·push·배포·고객 연결은 실행하지 않았습니다. 상세 실행 ID와 최종 선택 E2E 결과는 docs/operations/reference-data-pipeline-20261015/README.md 및 validation-status.json을 따릅니다.'
new = text.replace(matching[0], replacement)
assert new.replace(replacement, matching[0]) == text
write(handoff, new, expected=original)

freeze_path = base / 'source-freeze.json'
freeze = read(freeze_path)
freeze_backup = freeze_path.with_name('source-freeze-before-' + str(uuid.uuid4()) + '.json')
freeze_backup.write_bytes(freeze_path.read_bytes())
for path in [status_path, readme, plan]:
    freeze['files'][path.relative_to(root).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
freeze['previousFreeze'] = freeze_backup.name
freeze['utc'] = datetime.now(timezone.utc).isoformat()
freeze_path.write_bytes((json.dumps(freeze, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
print('REPORT_BACKUP', backup.as_posix())
