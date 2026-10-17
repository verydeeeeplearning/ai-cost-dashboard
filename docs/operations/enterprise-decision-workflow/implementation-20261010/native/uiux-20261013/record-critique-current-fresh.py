"""새 A/B의 실제 결과를 합성하고 공식 저장 명령으로 중간 검토를 보관합니다."""
from pathlib import Path
import hashlib
import json
import os
import subprocess

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[5]
PROJECT = ROOT / 'src/presentation'
CLI = Path('C:/Users/aquap/.agents/skills/impeccable/scripts/impeccable.cmd')
sha = lambda data: hashlib.sha256(data).hexdigest()
a_path = OUT / 'design-assessment-a-current-fresh.md'
b_path = OUT / 'design-assessment-b-current-fresh.md'
assert sha(a_path.read_bytes()) == '61624a146164cf6de097cfb29132553a79dda3d323019b15949069e65cf60630'
assert sha(b_path.read_bytes()) == '317d6eb4240087299ea5df75b7a0a0014e464a730f123c838653e008b634fe10'
owned = json.loads((OUT / 'owned-source-files.json').read_text(encoding='utf-8'))
sources = {name: sha((ROOT / name).read_bytes()) for name in owned}
assert len(sources) == 177
assert sources == json.loads((OUT / 'browser-verification-gaps-closure.json').read_text(encoding='utf-8'))['sourceHashes']
a = a_path.read_text(encoding='utf-8')
a_body = a[a.index('## 제품 고유성 판정'):a.index('## 최종 합성에서 사용할 질문')]
synthesis = (
    '## 정적 규칙·자동 검사·독립 시각 관찰의 대사\n\n'
    'A는 detector 입력 전에 고유성 판단을 고정했고 실제 인앱 브라우저에서 S·D02·X01·D01·공개 분석·Main을 읽고 근거와 초점을 확인했습니다. '
    'A가 끝난 뒤 B가 지정 selector219줄 한 파일을 검사한 원문은 exit0·finding0·raw[]입니다. 규칙 이름·위치·false positive는 없습니다. '
    '이 정적 범위는 X01 drawer의 내부 min-content 폭이나 다른 S 판정의 렌더 결과를 보증하지 않습니다. 따라서 finding0으로 A의 두 P1을 지우지 않습니다.\n\n'
    'B 자신의 native IAB 생성은 실패했고 실제 inventory도 비어 있었습니다. B는 새 live 조작·overlay·script injection·console 탐지를 했다고 주장하지 않습니다. '
    '최신 공식 캡처에서 S·현대D01·공개 분석의320/1440 PNG6장을 직접 보았습니다. D01 모바일 필터 글자 줄바꿈과 좁은 공개 분석 plot/tick·표 경계는 이미지 관찰이며 '
    '가로 스크롤·키보드 접근 실패로 확대하지 않습니다. A의 실제 조작과 B의 캡처 fallback을 구분합니다. 같은 모델의 별도 컨텍스트 평가이며 실제 사용자 조사나 전문가 검토가 아닙니다.\n\n'
    '같은 현재 소스의 공식 자동 검사는 캡처30개와 핵심 과업5개 및 접근성·hygiene·console 게이트를 통과했습니다. '
    '해당 자동 범위는 열린 모바일 근거 drawer의 내부 가로 폭과 기술 코드의 업무 이해도를 포괄하지 않습니다. 자동 PASS와 시각 평가26/40을 합산하지 않습니다. '
    '이 문서는 중간 FAIL 기록이며 최종 구현·품질·운영 인수가 아닙니다.\n\n'
)
a_body = a_body.replace('## Nielsen 10개 점수', synthesis + '## Nielsen 10개 점수', 1)
body = 'Method: dual-agent (A: /root/design_assessment_a_current_fresh · B: /root/design_assessment_b_current_fresh)\n\n'
body += '# 현재 UI/UX 중간 디자인 검토\n\n'
body += '현재 독립 점수는 **26/40**이며 P0은0건, P1은2건, 우선 P2는2건입니다. 승인된 ACP 방향과 제품·원값·권리 경계를 보존하는 수리가 더 필요합니다.\n\n'
body += a_body
body += (
    '\n## 다음 수리 범위와 이미 받은 작업 지시\n\n'
    '사용자는 계획의 완전한 로컬 구현·검증과 현재 자료 보존을 이미 지시했습니다. 새 브랜드·고객 연결·운영·push를 포함하지 않습니다. '
    '두 P1은 기존 고정 원문과 판정을 바꾸지 않고 모바일 줄바꿈 및 읽기용 문구·접힌 기술 원문을 수리하는 범위입니다. '
    'D01 이동 링크와 S 긴 양식은 P2 기록을 유지하며 변경 범위와 잔여 사유를 따로 대사합니다. '
    '현재 시점에서는 보고서를 저장하고 두 P1의 원 조건 RED를 고정합니다. 수리 또는 새 점수 통과를 미리 주장하지 않습니다.\n\n'
    '우선 권고는 X01의 `impeccable adapt`, S 판정의 `impeccable clarify`이며 실제 수정 뒤 브라우저와 독립 평가로 확인합니다. '
    '방향·범위 질문의 답은 승인된 계획과 기존 작업 지시에 이미 있습니다. 추가 확인을 반복해 현재 허용된 수리를 멈추지 않습니다.\n'
)
target = OUT / 'critique-combined-current-fresh.md'
with target.open('x', encoding='utf-8') as f:
    f.write(body)
env = dict(os.environ)
env['IMPECCABLE_CRITIQUE_META'] = json.dumps({
    'target': '현재 UI/UX S·D02·X01 및 공통 화면 중간 검토',
    'total_score': 26, 'max_score': 40, 'na_heuristics': '', 'p0_count': 0, 'p1_count': 2,
}, ensure_ascii=False)
records = []
for args in [
    ['critique-storage', 'slug', 'enterprise/portfolio-choice-selector.tsx'],
    ['critique-storage', 'write', 'enterprise/portfolio-choice-selector.tsx', str(target)],
    ['critique-storage', 'trend', 'enterprise/portfolio-choice-selector.tsx', '5'],
]:
    result = subprocess.run([str(CLI), *args], cwd=PROJECT, env=env, capture_output=True, text=True, encoding='utf-8')
    records.append({'args': args, 'exitCode': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr})
    if result.returncode:
        break
record_path = OUT / 'critique-storage-current-fresh.json'
with record_path.open('x', encoding='utf-8') as f:
    json.dump({'assessmentInputs': [{'path': str(p), 'sha256': sha(p.read_bytes())} for p in [a_path, b_path]],
               'body': str(target), 'bodySha256': sha(target.read_bytes()), 'records': records,
               'sourceCount': 177, 'sourceUnchanged': {name: sha((ROOT / name).read_bytes()) for name in owned} == sources,
               'score': 26, 'maxScore': 40, 'p0Count': 0, 'p1Count': 2,
               'wholeQualityPassed': False, 'implementationAccepted': False}, f, ensure_ascii=False, indent=2)
print(json.dumps({'body': str(target), 'record': str(record_path), 'commands': [r['exitCode'] for r in records], 'score': 26, 'p1Count': 2}))
raise SystemExit(next((r['exitCode'] for r in records if r['exitCode']), 0))
