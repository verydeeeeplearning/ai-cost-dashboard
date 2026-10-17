"""Design Autopilot 사실·문구 검토를 독립 CLI 프로세스로 실행합니다."""
from pathlib import Path
import json
import shutil
import subprocess
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
PROJECT = ROOT / 'src/presentation'
PLUGIN = Path('C:/Users/aquap/.codex/plugins/cache/design-autopilot-local/design-autopilot/0.3.1')
CLI = Path('C:/Users/aquap/AppData/Roaming/npm/node_modules/@openai/codex/bin/codex.js')
output = PROJECT / '.design-autopilot/project/reviews/review-uiux-final.md'
last = output.with_suffix('.last.txt')
assert not output.exists() and not last.exists()
prompt = f'{PLUGIN.as_posix()}/agents/design-reviewer.md 파일을 읽고 그 절차대로 검토한다. 프로젝트 폴더: {PROJECT.as_posix()}. DA 명령: python "{PLUGIN.as_posix()}/runtime/da.py" --project "{PROJECT.as_posix()}" --run 20261013-140423-e6be. 검토 기준 파일: {PLUGIN.as_posix()}/references/review-rubric.md. 결과 파일: .design-autopilot/project/reviews/review-uiux-final.md'
(HERE / 'independent-review-prompt.txt').write_text(prompt, encoding='utf-8')
args = [shutil.which('node'), str(CLI), 'exec', '--cd', str(PROJECT), '--sandbox', 'workspace-write', '--skip-git-repo-check', '--ephemeral', '--model', 'gpt-6.1-sol', '--output-last-message', str(last), '-']
start = time.monotonic()
try:
    with (HERE / 'independent-review-process.log').open('xb') as log:
        result = subprocess.run(args, input=prompt.encode('utf-8'), stdout=log, stderr=subprocess.STDOUT, cwd=ROOT, timeout=900)
    receipt = {'exitCode': result.returncode, 'seconds': time.monotonic() - start, 'outputExists': output.exists(), 'lastExists': last.exists(), 'context': 'fresh-codex-exec-ephemeral', 'model': 'gpt-6.1-sol'}
except subprocess.TimeoutExpired:
    receipt = {'exitCode': None, 'timeoutSeconds': 900, 'seconds': time.monotonic() - start, 'outputExists': output.exists(), 'lastExists': last.exists()}
(HERE / 'independent-review-process-result.json').write_text(json.dumps(receipt, indent=2), encoding='utf-8')
print(json.dumps(receipt))
