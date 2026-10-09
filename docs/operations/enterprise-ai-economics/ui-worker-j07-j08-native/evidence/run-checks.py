from pathlib import Path
import json,subprocess,sys
r=Path('output/enterprise-ui-v6v7/j07-j08-native/71373cfb-4c43-4105-b639-037cc2ce11c4');fs=json.loads((r/'source-files.json').read_text(encoding='utf-8'));tests=json.loads((r/'owning-files.json').read_text(encoding='utf-8'))
checks=[('owning',['node','node_modules/vitest/vitest.mjs','run',*tests,'--reporter=json','--outputFile='+str(r/'owning-final.json')]),('typecheck',['node','node_modules/typescript/bin/tsc','--noEmit','--incremental','false']),('lint',['node','node_modules/eslint/bin/eslint.js',*fs]),('architecture',['node','node_modules/dependency-cruiser/bin/dependency-cruiser.mjs','src','--config','.dependency-cruiser.cjs']),('format-check',['node','node_modules/prettier/bin/prettier.cjs','--check',*fs])]
results=[]
for name,args in checks:
 print('START',name,flush=True)
 with (r/(name+'-final.log')).open('w',encoding='utf-8') as out:p=subprocess.run(args,stdout=out,stderr=subprocess.STDOUT)
 results.append({'name':name,'command':args,'exitCode':p.returncode,'status':'PASS' if p.returncode==0 else 'FAIL','evidence':name+'-final.log'})
 (r/'checks-final.json').write_text(json.dumps(results,indent=2),encoding='utf-8');print('RESULT',name,p.returncode,flush=True)
raise SystemExit(1 if any(x['exitCode'] for x in results) else 0)
