"""UI/UX 구현의 기존 원문과 작업 기준선을 보존합니다."""
from pathlib import Path
import hashlib
import json
import subprocess

ROOT = Path(__file__).resolve().parents[6]
OUT = Path(__file__).resolve().parent
PLAN = ROOT / 'docs/plans/uiux-diagnostic-improvements'
REPORT = Path(r'C:\Users\aquap\Desktop\AI Cost Dashboard\docs\reviews\uiux-design-autopilot-20261013')
assert (ROOT / 'package.json').is_file(), ROOT
ledger = json.loads((PLAN / 'task-ledger.json').read_text(encoding='utf-8'))
review = json.loads((REPORT / 'source-evidence-manifest.json').read_text(encoding='utf-8'))
paths = {item['path'] for item in review['sources']}
for task in ledger['tasks']:
    paths.update(item['path'] for item in task['files'] + task['tests'] if item['kind'] == 'existing')
paths.update(['package.json','pnpm-lock.yaml','tsconfig.json','next-env.d.ts','next.config.ts','vitest.config.mts','AGENTS.md','HANDOFF.md'])
manifest = []
copies = OUT / 'baseline-files'
copies.mkdir(exist_ok=True)
for relative in sorted(paths):
    path = ROOT / relative
    assert path.resolve().is_relative_to(ROOT.resolve()) and not path.is_symlink()
    assert not any(part.startswith('.env') or part == '_DELETE_REVIEW' for part in path.parts)
    if not path.is_file():
        continue
    content = path.read_bytes()
    digest = hashlib.sha256(content).hexdigest()
    saved = copies / (digest + '.bin')
    if not saved.exists():
        with saved.open('xb') as f:
            f.write(content)
    assert saved.read_bytes() == content
    manifest.append({'path':relative,'sha256':digest,'bytes':len(content),'copy':saved.name})
git = ['git','-c','safe.directory='+ROOT.as_posix()]
head = subprocess.check_output(git+['rev-parse','HEAD'],cwd=ROOT,text=True).strip()
branch = subprocess.check_output(git+['branch','--show-current'],cwd=ROOT,text=True).strip()
status = subprocess.check_output(git+['status','--porcelain=v1','--untracked-files=all','--','src','test','scripts','drizzle','docs/plans/uiux-diagnostic-improvements','package.json','pnpm-lock.yaml','tsconfig.json','next-env.d.ts'],cwd=ROOT,text=True,encoding='utf-8')
changed = [item['path'] for item in review['sources'] if hashlib.sha256((ROOT/item['path']).read_bytes()).hexdigest()!=item['sha256']]
result = {'objective':'계획 기반으로 complete하게 구현하자','sourceRoot':str(ROOT),'head':head,'branch':branch,'includesUncommitted':True,'reviewFilesChecked':len(review['sources']),'changesSinceDiagnosis':changed,'files':manifest,'gitStatus':status.splitlines(),'customerIntegrationActivated':False,'productTestsRun':False}
with (OUT/'baseline.json').open('x',encoding='utf-8') as f:
    json.dump(result,f,ensure_ascii=False,indent=2)
print(json.dumps({'head':head,'branch':branch,'baselineFiles':len(manifest),'baselineBytes':sum(x['bytes'] for x in manifest),'changesSinceDiagnosis':changed,'gitEntries':len(result['gitStatus'])},ensure_ascii=True))
