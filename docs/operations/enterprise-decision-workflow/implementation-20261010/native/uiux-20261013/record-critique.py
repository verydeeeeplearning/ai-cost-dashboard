"""독립 두 평가를 합성하고 Impeccable의 원래 저장 명령으로 기록합니다."""
from pathlib import Path
import json
import os
import subprocess
import uuid

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
PROJECT = ROOT / 'src/presentation'
CLI = Path('C:/Users/aquap/.agents/skills/impeccable/scripts/impeccable.cmd')
target = 'enterprise/portfolio-choice-selector.tsx'
a = (HERE / 'critique-a-final.md').read_text(encoding='utf-8')
# A의 독립 디자인 판단과 원 점수·이슈를 그대로 유지하며 B의 실측 범위를 합성합니다.
body = 'Method: dual-agent (A: /root/uiux_critique_a_final · B: /root/uiux_critique_b_final)\n\n'
body += '# UI/UX 개선 후 디자인 검토\n\n'
body += '28/40점이며 P0·P1은 이번 검토에서 확인되지 않았습니다. 이는 합성 화면의 디자인 평가이며 전체 출시 승인·접근성 인증·고객 사용성 검증이 아닙니다. 평가 A는 detector 결과를 받기 전에 종료했습니다.\n\n'
body += '## 정적 검사와 독립 관찰의 대사\n\n'
body += 'B가 Enterprise 마크업 51개 범위에 detector를 1회 실행한 결과는 exit 0, `[]`입니다. 자동 규칙의 발견·false positive는 없습니다. A와 B는 긴 날짜 라벨과 모바일 안내 길이를 각각 P2로 관찰했습니다. D02 데스크톱 정보 밀도는 A의 추가 관찰입니다. 자동 발견이 없다는 이유로 수동 이슈를 지우지 않았습니다.\n\n'
body += '두 평가 모두 새 CUA 탭을 시도했으나 브라우저가 제공되지 않아 실제 캡처와 소스로 확인했습니다. overlay·script injection은 수행하지 않았고 사용자 화면에 overlay가 있다고 주장하지 않습니다. 별도 기능·확대 시험은 원 실행 기록을 따르며 이 점수에 합산하지 않습니다.\n\n'
body += '주 대상 파일은 S 이름 선택기의 `enterprise/portfolio-choice-selector.tsx`입니다. S 진입 화면과 D02/X01 및 공통 화면의 관찰 범위는 아래에 명시합니다. app·API·DB 파일은 이 저장 명령의 단일 파일 지문 밖이며 별도 owned-source manifest와 시험 원장으로 연결합니다.\n\n'
body += a[a.index('## 대상과 근거'):a.index('## 제한과 후속 질문')]
body += '## 제한과 다음 개선\n\n'
body += '위 세 P2 이슈는 기존 의미·원값·승인된 ACP 체계를 보존하며 후속 개선할 항목입니다. 권고 명령은 날짜 라벨의 `impeccable clarify`, 모바일·데스크톱 정보 순서의 `impeccable layout`입니다. 이번 검토는 기능 시험이나 실제 사용자 조사 결과가 아닙니다.\n\n'
body += 'Questions skipped: 사용자가 계획에 따른 구현과 검증을 이미 승인했습니다. 새로운 방향 선택이나 범위 승인이 필요한 변경은 제안하지 않습니다.\n'
snapshot = HERE / 'critique-combined-final.md'
with snapshot.open('x', encoding='utf-8') as f:
    f.write(body)
temp = HERE / ('critique-body-' + str(uuid.uuid4()) + '.tmp.md')
temp.write_text(body, encoding='utf-8')
env = dict(os.environ)
env['IMPECCABLE_CRITIQUE_META'] = json.dumps({'target': 'UI/UX 개선 S·D02·X01 및 공통 화면', 'total_score': 28, 'max_score': 40, 'na_heuristics': '', 'p0_count': 0, 'p1_count': 0}, ensure_ascii=False)
records = []
try:
    for args in [['critique-storage', 'slug', target], ['critique-storage', 'write', target, str(temp)], ['critique-storage', 'trend', target]]:
        result = subprocess.run([str(CLI), *args], cwd=PROJECT, env=env, capture_output=True, text=True, encoding='utf-8')
        records.append({'args': args, 'exitCode': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr})
        print(result.stdout, end='')
        if result.returncode:
            print(result.stderr)
            break
finally:
    # 이번 실행이 만든 단일 임시 본문이며 원문과 최종 보고서는 별도 보존합니다.
    assert temp.parent == HERE and temp.name.startswith('critique-body-')
    temp.unlink()
    (HERE / 'critique-storage-final.json').write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding='utf-8')
