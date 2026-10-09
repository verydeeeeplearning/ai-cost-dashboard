from pathlib import Path
import subprocess,os,json,shutil,sys
root=Path.cwd();r=root/'output/enterprise-ui-v6v7/j07-j08-native/71373cfb-4c43-4105-b639-037cc2ce11c4';tag=sys.argv[1]
free=shutil.disk_usage(root).free
if free<16*1024**3:raise RuntimeError('C free below16GiB')
guard=subprocess.run(['node','--input-type=module','-e',"import {assertEnterpriseTestStorageBudget} from './test/support/enterprise-test-storage-budget.mjs'; console.log(JSON.stringify(await assertEnterpriseTestStorageBudget(undefined,512*1024**2)))"],check=True,capture_output=True,text=True)
(r/('preflight-'+tag+'.json')).write_text(json.dumps({'freeBytes':free,'guard':json.loads(guard.stdout),'memory':True,'oldDeleted':False},indent=2))
e=os.environ.copy()
for k in ['NEXT_HTTP','J07','J07_NATIVE','J08_MATERIALS','J08_FULL_FOLLOWUP']:e['ENTERPRISE_UI_'+k]='true'
for k in ['BILLING_SCOPE','TCA','SERVICE','MEASUREMENT','VALUE','REVENUE','CONTRACT','REVIEW_EXPORT','CUSTOMER_REVIEW']:e['ENTERPRISE_'+k+'_WRITES_ENABLED']='true'
e['ENTERPRISE_UI_SERVER_PORT']='3192';e['NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT']='3192';e['ENTERPRISE_TEST_STORAGE_RUN_ID']='71373cfb-4c43-4105-b639-037cc2ce11c4';e['ENTERPRISE_UI_OUTPUT_DIRECTORY']=str(r/tag);e['NEXT_DIST_DIR']='.data/enterprise-test-runs/71373cfb-4c43-4105-b639-037cc2ce11c4/next';e['NEXT_TELEMETRY_DISABLED']='1'
args=['node','--import','tsx','test/support/enterprise-ui-next-http-entry.ts']
with (r/('server-start-'+tag+'.log')).open('w',encoding='utf-8') as log:
 p=subprocess.Popen(args,env=e,stdout=log,stderr=subprocess.STDOUT)
 (r/(tag+'-pid.json')).write_text(json.dumps({'pid':p.pid,'cwd':str(root),'args':args}))
 print('Started own server',p.pid,flush=True);sys.exit(p.wait())
