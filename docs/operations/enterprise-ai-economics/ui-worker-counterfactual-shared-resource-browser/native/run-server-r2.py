from pathlib import Path
import subprocess,os,json,shutil,sys,datetime
root=Path.cwd();out=root/'output/enterprise-ui-v6v7/counterfactual-shared-resource/browser-connection/server-r2';out.mkdir(parents=True,exist_ok=True)
if shutil.disk_usage(root).free<16*1024**3:raise RuntimeError('free<16GiB')
guard=subprocess.run(['node','--input-type=module','-e',"import {assertEnterpriseTestStorageBudget} from './test/support/enterprise-test-storage-budget.mjs'; console.log(JSON.stringify(await assertEnterpriseTestStorageBudget(undefined,256*1024**2)))"],capture_output=True,text=True,check=True)
(out/'preflight.json').write_text(json.dumps({'checkedAtUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'freeBytes':shutil.disk_usage(root).free,'guard':json.loads(guard.stdout),'memory':True,'cacheReused':True,'additionalEvidenceBytes':64*1024**2,'deleted':False},indent=2))
e=os.environ.copy()
for k in list(e):
 if k=='DATABASE_URL' or 'CLERK' in k or 'VERCEL' in k:e.pop(k,None)
for k in ['NEXT_HTTP','J07','COUNTER_SHARED']:e['ENTERPRISE_UI_'+k]='true'
for k in ['BILLING_SCOPE','TCA','SERVICE','MEASUREMENT','VALUE','REVENUE','RESOURCE','CONTRACT','PORTFOLIO','REVIEW_EXPORT','CUSTOMER_REVIEW']:e['ENTERPRISE_'+k+'_WRITES_ENABLED']='true'
e['ENTERPRISE_UI_SERVER_PORT']='3192';e['NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT']='3192';e['ENTERPRISE_TEST_STORAGE_RUN_ID']='71373cfb-4c43-4105-b639-037cc2ce11c4';e['ENTERPRISE_UI_OUTPUT_DIRECTORY']=str(out);e['NEXT_DIST_DIR']='.data/enterprise-test-runs/71373cfb-4c43-4105-b639-037cc2ce11c4/next';e['NEXT_TELEMETRY_DISABLED']='1'
args=['node','--import','tsx','test/support/enterprise-ui-next-http-entry.ts']
with (out/'server.log').open('wb') as log:
 p=subprocess.Popen(args,env=e,stdout=log,stderr=subprocess.STDOUT)
 (out/'process.json').write_text(json.dumps({'pid':p.pid,'cwd':str(root),'args':args,'owned':True}))
 print('Own isolated memory server started',p.pid,flush=True);sys.exit(p.wait())
