import subprocess,sys,json
from pathlib import Path
root=Path(__file__).resolve().parents[2]
runner=root/'output/enterprise-decision-implementation-20261010/run.py'
checks=[('tsc-current-typecheck-11','typecheck'),('tsc-lint-arch-03','lint:arch'),('tsc-lint-full-03','lint'),('tsc-final-format-check-05','format:check')]
results=[]
for name,command in checks:
    result=subprocess.run([sys.executable,'-X','utf8',str(runner),name,command],cwd=root)
    results.append({'name':name,'exitCode':result.returncode})
    print(json.dumps(results[-1]),flush=True)
raise SystemExit(0 if all(row['exitCode']==0 for row in results) else 1)
