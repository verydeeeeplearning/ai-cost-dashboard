from pathlib import Path
import json,re,datetime
root=Path.cwd()
for label,run,name in [('coverage','9a961a0a-801c-4cb9-8c59-6773ee5db568','coverage'),('focus','115dcd01-36ad-4b67-b496-9567585917c5','focus-final')]:
 p=root/'output/reference-data-pipeline-20261015/quality'/run; log=p/(name+'.log'); t=log.read_text(encoding='utf-8',errors='replace') if log.exists() else ''; rows=[l for l in t.splitlines() if re.search(r'\|(?:node|dom|db)\|.*test/.*\(\d+ tests?\)',l)]; result=p/(name+'-result.json'); data={'name':label,'completedFiles':len(rows),'lastCompleted':rows[-1].strip() if rows else None,'terminal':result.exists()}
 if result.exists():
  d=json.loads(result.read_bytes()); data.update({k:d.get(k) for k in ['exitCode','guardStopped','postflightError']})
 files=list((root/'.data/enterprise-test-runs'/run).glob('memory-opened*'))
 if files:
  latest=max(files,key=lambda x:x.stat().st_mtime); d=json.loads(latest.read_bytes());data['lastFixture']={k:d[k] for k in ['utc','purpose']}
 print(json.dumps(data,ensure_ascii=True))
