from pathlib import Path
import subprocess,os,json,shutil,sys,time
root=Path.cwd();r=root/'output/enterprise-ui-v6v7/j07-j08-native/71373cfb-4c43-4105-b639-037cc2ce11c4';free=shutil.disk_usage(root).free
if free<16*1024**3:raise RuntimeError('C free below16GiB')
def guard(reservation=0):
 p=subprocess.run(['node','--input-type=module','-e',"import {assertEnterpriseTestStorageBudget} from './test/support/enterprise-test-storage-budget.mjs'; console.log(JSON.stringify(await assertEnterpriseTestStorageBudget(undefined,"+str(reservation)+")))"],capture_output=True,text=True)
 if p.returncode:raise RuntimeError(p.stderr)
 return json.loads(p.stdout)
pre=guard(2*1024**3);(r/'build-preflight.json').write_text(json.dumps({'freeBytes':free,'guard':pre,'cleanup':False},indent=2))
e=os.environ.copy()
for key in ['DATABASE_URL','CLERK_SECRET_KEY','NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY']:e.pop(key,None)
e['NEXT_DIST_DIR']='.data/enterprise-test-runs/71373cfb-4c43-4105-b639-037cc2ce11c4/build-native';e['NEXT_TELEMETRY_DISABLED']='1';e['NODE_ENV']='production'
args=['node','node_modules/next/dist/bin/next','build','--webpack'];maxSeen=pre['logicalBytes'];stopped=False
with (r/'build-final.log').open('w',encoding='utf-8') as log:
 p=subprocess.Popen(args,env=e,stdout=log,stderr=subprocess.STDOUT);print('Started owning build',p.pid,flush=True)
 while p.poll() is None:
  try:p.wait(timeout=5)
  except subprocess.TimeoutExpired:
   try:maxSeen=max(maxSeen,guard()['logicalBytes'])
   except RuntimeError as ex:
    stopped=True;p.terminate();(r/'build-guard-stop.txt').write_text(str(ex));p.wait(timeout=30)
 code=p.returncode
post=guard();maxSeen=max(maxSeen,post['logicalBytes'])
(r/'build-result.json').write_text(json.dumps({'status':'PASS' if code==0 and not stopped else 'FAIL','exitCode':code,'guardStopped':stopped,'command':args,'preflight':pre,'postflight':post,'maxObservedBytes':maxSeen,'realAuthOrDatabaseConnection':False,'ownProcessOnly':True},indent=2));print('BUILD_RESULT',code,'bytes',maxSeen,flush=True);sys.exit(code)
