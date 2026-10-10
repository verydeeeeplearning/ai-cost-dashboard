from pathlib import Path
import subprocess, os, json, sys, time, shutil
root=Path.cwd(); run_id=(root.parent/'integration-final-gates-current.txt').read_text().strip(); report=root.parent/'final-gates'/run_id
pnpm=Path(os.environ['APPDATA'])/'npm/node_modules/pnpm/bin/pnpm.cjs'
roots=[root/'.data/enterprise-test-runs',root.parent/'enterprise-ui-v6v7/.data/enterprise-test-runs',report]
cap=4*1024**3; min_free=16*1024**3

def size(p):
 if not p.exists():return 0
 if p.is_symlink():raise RuntimeError('TEST_STORAGE_LINK: '+str(p))
 if p.is_file():return p.stat().st_size
 return sum(size(x) for x in p.iterdir())
def guard(reservation=0):
 paths=[str(p).replace(chr(92),'/') for p in roots]
 js="import {enterpriseTestStorageBytes} from './test/support/enterprise-test-storage-budget.mjs'; const roots="+json.dumps(paths)+"; const items=await Promise.all(roots.map(async root=>({root,bytes:await enterpriseTestStorageBytes(root)})));console.log(JSON.stringify(items));"
 probe=subprocess.run(['node','--input-type=module','-e',js],cwd=root,capture_output=True,text=True,encoding='utf8')
 if probe.returncode:raise RuntimeError(probe.stderr)
 items=json.loads(probe.stdout);total=sum(x['bytes'] for x in items);free=shutil.disk_usage(root).free
 result={'utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'roots':items,'totalBytes':total,'reservationBytes':reservation,'maxTotalBytes':cap,'freeBytes':free,'minFreeBytes':min_free,'cleanup':False,'formalNodeGuardMeasurement':True}
 if total+reservation>cap:raise RuntimeError('TEST_STORAGE_TOTAL: '+json.dumps(result))
 if free<min_free:raise RuntimeError('TEST_STORAGE_FREE: '+json.dumps(result))
 return result

def execute(name,args,reservation=0,extra_env=None):
 before=guard(reservation); env=os.environ.copy()
 for key in ['DATABASE_URL','CLERK_SECRET_KEY','NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY','VERCEL_OIDC_TOKEN']:env.pop(key,None)
 env['NEXT_TELEMETRY_DISABLED']='1';env['ENTERPRISE_TEST_STORAGE_RUN_ID']=run_id
 if extra_env:env.update(extra_env)
 start=time.time(); command=['node',str(pnpm),*args]; record={'name':name,'command':command,'cwd':str(root),'utcStart':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'preflight':before,'reservationArithmeticalOnly':True,'realCustomerAuthOrDB':False}
 (report/(name+'-start.json')).write_text(json.dumps(record,indent=2)+'\n',encoding='utf8'); print('START',name,flush=True)
 max_seen=before['totalBytes']; stopped=False
 with (report/(name+'.log')).open('w',encoding='utf8') as log:
  child=subprocess.Popen(command,cwd=root,env=env,stdout=log,stderr=subprocess.STDOUT)
  record['pid']=child.pid
  while child.poll() is None:
   try:child.wait(timeout=5)
   except subprocess.TimeoutExpired:
    try:max_seen=max(max_seen,guard()['totalBytes'])
    except Exception as error:
     stopped=True;record['guardError']=str(error);subprocess.run(['taskkill','/PID',str(child.pid),'/T','/F'],stdout=log,stderr=subprocess.STDOUT);child.wait(timeout=30)
  code=child.returncode
 record.update(exitCode=code,guardStopped=stopped,seconds=time.time()-start,utcEnd=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),maxObservedBytes=max_seen)
 try:record['postflight']=guard()
 except Exception as e:record['postflightError']=str(e)
 (report/(name+'-result.json')).write_text(json.dumps(record,indent=2)+'\n',encoding='utf8');print('END',name,code,round(record['seconds'],2),flush=True)
 return code

if __name__=='__main__':
 group=sys.argv[1]
 if group=='cheap':
  results=[]
  for name,args in [('type',['typecheck']),('lint',['lint']),('format',['format:check']),('architecture',['lint:arch']),('database',['db:check']),('static',['check:static']),('audit',['audit','--prod'])]:results.append({'name':name,'exitCode':execute(name,args)})
  (report/'cheap-results.json').write_text(json.dumps(results,indent=2)+'\n');sys.exit(0 if all(x['exitCode']==0 for x in results) else 1)
 elif group=='coverage':sys.exit(execute('coverage',['test:coverage','--maxWorkers=2','--reporter=default','--reporter=json','--outputFile='+str(report/'vitest.json'),'--coverage.reportsDirectory='+str(report/'coverage')],512*1024**2))
 elif group=='build':sys.exit(execute('build',['build','--webpack'],1024**3,{'NEXT_DIST_DIR':'.data/enterprise-test-runs/'+run_id+'/build','NODE_ENV':'production'}))
 else:raise RuntimeError('Unknown group')
