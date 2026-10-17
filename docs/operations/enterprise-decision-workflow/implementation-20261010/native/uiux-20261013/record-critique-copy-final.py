"""마지막 상태 문구 변경을 독립 확인한 뒤 새 critique를 원래 CLI로 저장합니다."""
from pathlib import Path
import json
import os
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
PROJECT = ROOT / 'src/presentation'
CLI = Path('C:/Users/aquap/.agents/skills/impeccable/scripts/impeccable.cmd')
target = 'enterprise/portfolio-choice-selector.tsx'
body = (HERE / 'critique-combined-final.md').read_text(encoding='utf-8')
body += '\n## 마지막 변경과 현재 적용성\n\n'
body += '앞선 본문의 실행 ID와 캡처는 당시 근거입니다. 뒤이어 모바일 바로가기 겹침을 수정했고 상태 문구를 한국어 설명과 접힌 원문으로 바꿨습니다. 현재 판단은 아래 독립 후속 확인을 함께 적용합니다. 앞선 원점수와 P2 3건은 유지하며 새 점수를 임의로 계산하지 않습니다.\n\n'
for name in ['critique-a-post-repair.md', 'critique-b-post-repair.md', 'critique-a-final-copy.md', 'critique-b-final-copy.md']:
    body += f'### {name}\n\n' + (HERE / name).read_text(encoding='utf-8') + '\n'
body += '\n마지막 문구 확인도 A 종료 뒤 B 본문을 읽었습니다. 두 평가 담당자는 같은 모델이며 독립된 전문가나 실제 사용자 검증을 뜻하지 않습니다. DA의 원본 CLI 별도 프로세스가 모델 지원 오류로 종료되어 새 맥락의 native 에이전트로 대체한 사실 검토는 facts-review-execution.md에 별도 기록했습니다.\n'
snapshot = HERE / 'critique-combined-final-copy.md'
with snapshot.open('x', encoding='utf-8') as stream:
    stream.write(body)
env = dict(os.environ)
env['IMPECCABLE_CRITIQUE_META'] = json.dumps({'target': 'UI/UX 개선 S·D02·X01 및 공통 화면', 'total_score': 28, 'max_score': 40, 'na_heuristics': '', 'p0_count': 0, 'p1_count': 0}, ensure_ascii=False)
result = subprocess.run([str(CLI), 'critique-storage', 'write', target, str(snapshot)], cwd=PROJECT, env=env, capture_output=True, text=True, encoding='utf-8')
with (HERE / 'critique-storage-final-copy.json').open('x', encoding='utf-8') as stream:
    json.dump({'exitCode': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr}, stream, ensure_ascii=False, indent=2)
print(result.stdout)
print(result.stderr)
raise SystemExit(result.returncode)
