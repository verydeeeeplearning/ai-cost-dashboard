import {enterpriseTestStorageBytes} from '../../../test/support/enterprise-test-storage-budget.mjs'
import {statfs,appendFile,access,writeFile} from 'node:fs/promises'
const base='C:/Users/aquap/Documents/Codex/2026-10-07/task';
const output=base+'/enterprise-ui-v6v7/output/enterprise-ui-v6v7/tca-lineage';
const roots=[base+'/enterprise-integration/.data/enterprise-test-runs',base+'/enterprise-ui-v6v7/.data/enterprise-test-runs',base+'/final-gates/a33848bb-50f7-4f93-b2e6-5d59c074afba',base+'/enterprise-ui-v6v7/output/enterprise-ui-v6v7/counterfactual-shared-resource/browser-connection',base+'/enterprise-ui-v6v7/docs/operations/enterprise-ai-economics/ui-worker-counterfactual-shared-resource-browser',output,base+'/enterprise-ui-v6v7/docs/operations/enterprise-ai-economics/ui-worker-tca-lineage'];
const cap=4*1024**3,minFree=16*1024**3,reservation=32*1024**2;
let first=true;
for(;;){
 const started=Date.now();const rows=await Promise.all(roots.map(async root=>({root,bytes:await enterpriseTestStorageBytes(root)})));const disk=await statfs(base);
 const totalBytes=rows.reduce((s,x)=>s+x.bytes,0),freeBytes=disk.bavail*disk.bsize;
 const row={utc:new Date().toISOString(),roots:rows,totalBytes,freeBytes,cap,minFree,reservationBytes:first?reservation:0,formalNodeGuardMeasurement:true,deleted:false};
 await appendFile(output+'/report-phase-guard.jsonl',JSON.stringify(row)+'\n');
 if(first)console.log(JSON.stringify(row));
 if(totalBytes+(first?reservation:0)>cap||freeBytes<minFree){await writeFile(output+'/report-phase-guard-stopped.json',JSON.stringify(row));try{await fetch('http://localhost:3192/__ui-fixture/shutdown',{method:'POST',headers:{Authorization:'Bearer synthetic-session'}})}catch{}throw new Error('aggregate cap/free guard failed; own server shutdown requested; nothing deleted')}
 first=false;try{await access(output+'/report-phase-guard-stop');break}catch{}
 await new Promise(r=>setTimeout(r,Math.max(0,5000-(Date.now()-started))));
}
