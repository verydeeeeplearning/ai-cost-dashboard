"""검토한 증거만 수용 원장에 연결합니다. 조건·검사 기준은 바꾸지 않습니다."""
from pathlib import Path
import hashlib
import json

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
PLAN = ROOT / 'docs/plans/uiux-diagnostic-improvements'
REL = HERE.relative_to(ROOT).as_posix()
if (HERE / 'main-e2e-output-impact.json').exists():
    raise RuntimeError('이 중간 원장 갱신기는 보존 영향·사용자 승인 복구 전의 자료입니다. 최신 final-reconciliation.py와 원근거로 대사합니다.')
draft = json.loads((HERE / 'acceptance-evidence-final-draft.json').read_text(encoding='utf-8'))
semantic = json.loads((HERE / 'acceptance-semantic-final-review.json').read_text(encoding='utf-8'))
path = PLAN / 'acceptance.json'
acceptance = json.loads(path.read_text(encoding='utf-8'))
task_path = PLAN / 'task-ledger.json'
tasks = json.loads(task_path.read_text(encoding='utf-8'))
for original in [path, task_path]:
    data = original.read_bytes()
    backup = HERE / (hashlib.sha256(data).hexdigest() + '.ledger-before')
    if not backup.exists():
        backup.write_bytes(data)

by_id = {row['id']: row for row in acceptance['criteria']}
def verified(key, evidence, note):
    row = by_id[key]
    assert all((ROOT / item).is_file() for item in evidence), evidence
    row['status'] = 'verified_local'
    row['evidence'] = list(dict.fromkeys([*row.get('evidence', []), *evidence]))
    row['verificationNotes'] = note

for item in draft['criteria']:
    if item['proposedStatus'] == 'verified_local':
        verified(item['id'], [REL + '/acceptance-evidence-final-draft.json'], item['verificationScopeAndGap'])
for item in semantic['criteria']:
    if item['status'] == 'verified_local':
        verified(item['id'], [REL + '/acceptance-semantic-final-review.json'], item['reason'])

updates = {
    'UXA-006': (['design-plan-prepared.json'], '이전 진단 실행과 고정한 acceptance는 보존하며 별도의 구현 run으로 검사합니다.'),
    'UXA-021': (['uxp021-evidence-followup.md', 'run-5ddd3f19-e75a-4a17-9af2-9cf392a46d25/green-preview-invalidation-01.log'], '8개 UI 회귀로 이름·후보·시각 변경의 미리보기/열린 확인 무효화, 늦은 응답과 자원 불일치를 검증했습니다. native modal 뒤 마우스 조작을 주장하지 않습니다.'),
    'UXA-028': (['run-51252fad-4f73-4875-9cd4-fde802001aa4/browser-hostile-05.log'], '실제 Next에서 메뉴 이동 취소 뒤 URL·이름·후보 포함 상태·평가/대안 참조·적용 규모와 조작점 초점을 보존했습니다.'),
    'UXA-055': (['run-51252fad-4f73-4875-9cd4-fde802001aa4/browser-hostile-05.log'], '320/390px의 정확한 표 대안으로 44px 이상 터치 대체 경로를 확인했습니다. 표시 fixture이며 DB 저장·권리 시험은 아닙니다.'),
    'UXA-056': (['run-51252fad-4f73-4875-9cd4-fde802001aa4/browser-hostile-05.log'], '동일·근접 좌표에서 이름별 표 선택과 같은 입력 manifest/hash 원값을 확인했습니다.'),
    'UXA-057': (['run-51252fad-4f73-4875-9cd4-fde802001aa4/browser-hostile-05.log'], '그래프 Enter/Space·표 터치, 동일 고정 근거·대화상자 Escape와 조작점 초점 복귀를 확인했습니다.'),
    'UXA-059': (['run-51252fad-4f73-4875-9cd4-fde802001aa4/browser-hostile-05.log'], '큰 소수 원값, 음수 부호, KRW, 0과 미확인을 320/390px에서 보존했습니다. 반응형 행 카드가 폭에 맞으면 불필요한 가로 스크롤을 강제하지 않습니다.'),
    'UXA-060': (['run-39782129-2dfa-4f57-a766-5a11965d6645/browser-native-focus-final.log'], 'chrome.tabs.setZoom/getZoom 200%·DPR 두 배·viewport 반 폭·CSS zoom 불변을 확인했습니다. S/D02/X01의 Light/Dark와 실제 확대 상태에서 표·전체 폭·초점 표시를 확인했습니다.'),
    'UXA-062': (['run-39782129-2dfa-4f57-a766-5a11965d6645/browser-native-focus-final.log', 'run-3009b768-76c4-41ed-bba0-61daaa47a3e4/browser-visual-04.log'], '키보드 입력 뒤 대표 행동의 초점·0보다 큰 outline과 두 테마의 200% 상태, D02 근거 Enter/Escape 복귀를 확인했습니다. 모든 보조기기 동작의 인증은 아닙니다.'),
    'UXA-063': (['run-3009b768-76c4-41ed-bba0-61daaa47a3e4/browser-visual-04.log', 'motion-and-css-final-review.md'], 'D03/D04/공개 분석/Main의 390/1536/2560px 공통 셸과 기존 반응을 확인했습니다. 새로운 모션 패키지는 추가하지 않았습니다.'),
    'UXA-068': (['final-a11y-matrix.json', 'run-3009b768-76c4-41ed-bba0-61daaa47a3e4/browser-visual-04.log', 'run-39782129-2dfa-4f57-a766-5a11965d6645/browser-native-focus-final.log'], 'S/D02/X01의 5개 폭×2테마 30행과 요청·실측 폭을 보존했습니다. axe 위반 0건이며 자동 판정 불가 3개 규칙은 원자료에 남겼습니다. 실제 확대·키보드 근거와 결합하되 접근성 인증은 주장하지 않습니다.'),
    'UXA-067': (['run-a195862a-7b08-4e16-9a76-98c6a3e0d27c/browser-functional-04.log', 'run-7d3136d5-adbe-4fb4-a332-a9046b900a43/browser-recovery-05.log', 'run-51252fad-4f73-4875-9cd4-fde802001aa4/browser-hostile-05.log'], '실제 Next 선택·저장·고정·이동·근거·복구와 SQL 무중복 증거를 연결했습니다. functional04의 미래 seed 3실패는 기록을 보존하고 현재 시각 조합의 recovery05 4PASS로 해당 경로를 재검증했습니다.'),
    'UXA-071': (['task-observation-final.md'], 'AI 평가 담당자가 세 질문을 설명했습니다. 실제 사용자 0명·라이브 정성 관찰 0건이며 자동 여정과 구분합니다.'),
}
for key, (files, note) in updates.items():
    verified(key, [REL + '/' + item for item in files], note)

acceptance['status'] = 'implementation_in_progress'
acceptance['wholeQualityPassed'] = False
path.write_text(json.dumps(acceptance, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
for task in tasks['tasks']:
    rows = [by_id[key] for key in task['acceptanceIds']]
    if all(row['status'] == 'verified_local' for row in rows):
        task['status'] = 'verified_local'
    task['evidence'] = list(dict.fromkeys([*task.get('evidence', []), REL + '/acceptance-evidence-final-draft.json', REL + '/acceptance-semantic-final-review.json']))
tasks['status'] = 'implementation_in_progress'
task_path.write_text(json.dumps(tasks, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
counts = {status: sum(row['status'] == status for row in by_id.values()) for status in sorted({row['status'] for row in by_id.values()})}
print(json.dumps({'criteria': counts, 'tasksVerifiedLocal': sum(t['status'] == 'verified_local' for t in tasks['tasks']), 'wholeQualityPassed': False}, ensure_ascii=False))
