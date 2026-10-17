"""Record user authorization in the live implementation ledger."""
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
BASE = ROOT / 'docs/plans/uiux-diagnostic-improvements'
REL = HERE.relative_to(ROOT).as_posix()

def preserve(path):
    data = path.read_bytes()
    backup = HERE / (hashlib.sha256(data).hexdigest() + '.resume-before')
    if not backup.exists():
        backup.write_bytes(data)

def amend(path, changes):
    preserve(path)
    text = path.read_text(encoding='utf-8')
    for old, new in changes:
        if old not in text:
            raise ValueError(f'Missing exact original text: {path.name}')
        text = text.replace(old, new, 1)
    path.write_text(text, encoding='utf-8')

for name, key in [('task-ledger.json', 'tasks'), ('acceptance.json', 'criteria')]:
    path = BASE / name
    preserve(path)
    value = json.loads(path.read_text(encoding='utf-8'))
    value.update(status='implementation_in_progress', implementationAuthorized=True, storageCapBytes=48 * 1024**3,
                 authorization={'objective': '계획 기반으로 complete하게 구현하자', 'storageAnswer': '48GiB로 확대해 계속 진행 (추천)', 'evidence': REL + '/storage-cap-48gib-approval.json'})
    if key == 'tasks':
        for task in value[key]:
            if task['id'] == 'UXP-01':
                task.update(status='verified_local', evidence=[REL + '/baseline.json'])
            elif task['id'] in ['UXP-02', 'UXP-03', 'UXP-04', 'UXP-05', 'UXP-09', 'UXP-13', 'UXP-16']:
                task['status'] = 'in_progress'
    else:
        for criterion in value[key]:
            if criterion['id'] in ['UXA-001', 'UXA-002', 'UXA-003']:
                criterion.update(status='verified_local', evidence=[REL + '/baseline.json', 'docs/plans/uiux-diagnostic-improvements/02-screen-and-interaction-spec.md', 'docs/plans/token-supply-chain-optimization/09-live-verification-ledger.md'])
            if criterion['id'] == 'UXA-004':
                criterion['given'] = criterion['given'].replace('40GiB', '사용자 승인 48GiB')
                criterion['then'] = '실패 시 서버·Vitest·build를 시작하지 않으며 자료 삭제·승인 없는 상한 변경·guard 우회가 없습니다.'
                criterion['status'] = 'in_progress'
                criterion['evidence'] = [REL + '/storage-cap-48gib-approval.json']
            if criterion['id'] == 'UXA-006':
                criterion.update(status='verified_local', evidence=[REL + '/design-plan-prepared.json', 'docs/plans/uiux-diagnostic-improvements/05-verification-and-acceptance.md'], notes='DA run 20261013-140423-e6be: lock-plan 성공 7a6610567172, 제품 UI 편집 전 범위 고정')
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

amend(ROOT / 'docs/plans/PLAN_uiux-diagnostic-improvements.md', [
    ('상태는 **계획 작성 완료·구현 미착수**입니다. 사용자의 요청은 “진단 보고서 기반으로 개선 계획 수립해줘 아주 상세하게”입니다. 이번 문서는 구현 재개·배포 승인이 아닙니다.', '상태는 **사용자 승인에 따른 로컬 구현·검증 진행 중**입니다. 상세 계획 작성 뒤 “계획 기반으로 complete하게 구현하자” 요청으로 구현을 재개했습니다. 운영 반영·push 승인은 포함하지 않습니다.'),
    ('모두 planned입니다.', '현재 상태와 실행 증거는 원장에서 확인합니다.'),
    ('모두 planned입니다.', '검증한 기준만 verified_local로 표시합니다.'),
    ('현재 40GiB 저장 상한과 최소 여유 16GiB를 유지합니다. 기존 예약 전검사 실패가 해결되지 않으면 브라우저·빌드·coverage를 새로 실행할 수 없습니다. 자료 삭제·상한 확대·예약 축소·새 경로로 검사를 우회하는 일은 이 계획에 포함하지 않습니다.', '사용자의 명시 승인으로 저장 상한을 40GiB에서 **48GiB**로 확대했습니다. 최소 여유 16GiB·DB 최대 8개/각 512MiB와 기존 자료 보존은 유지합니다. 모든 자료 root를 포함한 guard를 통과한 실행만 시작하며 예약 축소·새 경로로의 검사 우회는 하지 않습니다.')])
amend(BASE / '06-execution-and-handoff.md', [('이 문서의 분담은 후속 구현을 위한 제안입니다. 현재 제품 구현 에이전트를 실행하지 않았습니다.', '사용자 승인으로 로컬 구현을 재개했습니다. 통합 담당이 검증을 직렬로 실행하고 GPT-6.1 Sol 작업자들이 아래 파일 소유권으로 분담합니다.'), ('계획만 요청한 이번 작업은 여기까지 준비하고 구현으로 자동 전환하지 않습니다.', '이번에는 후속 구현 요청에 따라 로컬 구현·검증을 수행합니다. 실제 고객 연결·push·운영 반영의 별도 승인 경계는 유지합니다.')])
path = ROOT / 'HANDOFF.md'
preserve(path)
text = path.read_text(encoding='utf-8')
intro = '**2026-10-13 UI/UX 개선 구현 재개:** 사용자가 “계획 기반으로 complete하게 구현하자”를 지시했고 검증 자료 한도 48GiB 확대를 승인했습니다. [UI/UX 계획](docs/plans/PLAN_uiux-diagnostic-improvements.md)의 26개 작업·78개 기준을 로컬 구현·검증 중입니다. [실행 기록](' + REL + '/PROGRESS.md)을 먼저 읽습니다. 기존 자료·미커밋 변경을 보존하며 최소 여유 16GiB·DB 최대 8개/각 512MiB, 실제 고객·push·운영 보류를 유지합니다. 아래 구현 동결·40GiB 기록은 이전 시점입니다. 관련 없는 성능 반복 최적화 중단은 계속 유지합니다.\n\n'
path.write_text(text.replace('# Enterprise 작업 인수인계\n\n', '# Enterprise 작업 인수인계\n\n' + intro, 1), encoding='utf-8')
print('Updated authorization and live UIX ledger')
