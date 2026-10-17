import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile, cp, lstat } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { referenceDataHash } from '../../src/infrastructure/persistence/published-data-manifest-schema'
import { readLocalReferenceManifest } from '../../src/infrastructure/reference-data/local-reference-manifest'

const root=process.cwd(),runId=randomUUID(),folder=resolve(root,'output/reference-data-pipeline-20261015/cli',runId)
const cwd=resolve(root,'.data/enterprise-test-runs',runId,'reference-sync-cli'),cache=join(cwd,'.data/reference-data')
assert(cwd.startsWith(resolve(root,'.data/enterprise-test-runs')+'/') || cwd.startsWith(resolve(root,'.data/enterprise-test-runs')+'\\'))
await mkdir(folder,{recursive:true});await mkdir(cwd,{recursive:true})
await writeFile(join(cwd,'package.json'),await readFile(join(root,'package.json')),{flag:'wx'})
await mkdir(join(cwd,'scripts'))
await writeFile(join(cwd,'scripts/data-sync.mts'),await readFile(join(root,'scripts/data-sync.mts')),{flag:'wx'})
await writeFile(join(cwd,'tsconfig.json'),await readFile(join(root,'tsconfig.json')),{flag:'wx'})
await cp(join(root,'src'),join(cwd,'src'),{recursive:true,filter:async path=>{if((await lstat(path)).isSymbolicLink())throw new Error('CLI_FIXTURE_LINK_FORBIDDEN');return true}})
const now=new Date().toISOString()
const rights={store:true,publish:true,redistribute:true,offline:true,requiresCurrentCheck:false,evidence:'fixture:cli-license',checkedAt:now,validUntil:null}
const content={unit:'percent',value:'3',observationDate:'2024-11-28'}
const times={announcedAt:'2024-11-28',observationStart:'2024-11-28',observationEnd:'2024-11-28',effectiveFrom:null,effectiveUntil:null,collectedAt:now,verifiedAt:now,publishedAt:now}
const asset={key:'economic:rate',kind:'economic' as const,sourceKey:'fixture:cli-rate',revisionId:'cli-rate/1',content,contentHash:referenceDataHash(content),runId:null,evidenceHashes:[],validationPolicy:'fixture-cli/1',rights,times}
const firstBody={schemaVersion:1 as const,snapshotId:randomUUID(),generation:1,previousSnapshotId:null,createdAt:now,policyVersion:'reference-pipeline/1',assets:[asset,{...asset,key:'economic:other',sourceKey:'fixture:cli-other',revisionId:'cli-other/1'}]}
const first={...firstBody,contentHash:referenceDataHash(firstBody)}
const nextBody={...firstBody,snapshotId:randomUUID(),generation:2,previousSnapshotId:first.snapshotId,assets:[asset,{...firstBody.assets[1]!,revisionId:'cli-other/2'}]}
const next={...nextBody,contentHash:referenceDataHash(nextBody)}
const replacementBody={...nextBody,snapshotId:randomUUID(),generation:3,previousSnapshotId:next.snapshotId,assets:[nextBody.assets[1]!]}
const replacement={...replacementBody,contentHash:referenceDataHash(replacementBody)}
let mode:'initial'|'offline'|'partial'|'restored'|'withdrawn'|'replacement'='initial'
const requests:unknown[]=[],steps:unknown[]=[]
const server=createServer((req,res)=>{
 requests.push({method:req.method,path:req.url,mode})
 if(req.url!=='/api/reference-data/current' && !req.url?.startsWith('/api/reference-data/snapshots/')){res.writeHead(404);res.end();return}
 if(mode==='offline'){res.writeHead(503);res.end();return}
 if(mode==='withdrawn'){res.writeHead(403);res.end();return}
 const manifest=mode==='initial'?first:mode==='replacement'?replacement:next
 const currentRights=Object.fromEntries(manifest.assets.map(row=>[row.key,{...row.rights,redistribute:mode!=='partial'||row.key!=='economic:rate'}]))
 res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({data:{manifest,generation:manifest.generation,rightsCheckedAt:new Date().toISOString(),currentRights}}))
})
await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
const address=server.address();assert(address&&typeof address!=='string')
const url=`http://127.0.0.1:${address.port}`
const pnpm=resolve(process.env.APPDATA!,'npm/node_modules/pnpm/bin/pnpm.cjs')
async function cli(daily=false){
 const args=[pnpm,'data:sync','--url',url,...(daily?['--daily']:[])]
 const child=spawn(process.execPath,args,{cwd,env:{...process.env,REFERENCE_DATA_SYNC_URL:'',DATABASE_URL:'',DATABASE_URL_UNPOOLED:'',CLERK_SECRET_KEY:'',NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'',VERCEL_OIDC_TOKEN:''},windowsHide:true,stdio:['ignore','pipe','pipe']})
 let stdout='',stderr='';child.stdout.on('data',chunk=>stdout+=String(chunk));child.stderr.on('data',chunk=>stderr+=String(chunk))
 const code=await new Promise<number|null>((done,reject)=>{child.once('error',reject);child.once('close',done)})
 const event=stdout.split(/\r?\n/).filter(line=>line.startsWith('{')).map(line=>JSON.parse(line)).find(row=>row.event==='reference_data_sync')
 steps.push({mode,daily,code,event,stdout,stderr});assert(event,stdout+stderr);return{code,event}
}
let failure:unknown
try{
 assert.equal((await cli()).event.status,'synced')
 const pointer=await readFile(join(cache,'current.json'),'utf8')
 assert.equal((await readLocalReferenceManifest(undefined,cache))?.manifest.assets.length,2)
 mode='offline';assert.equal((await cli()).code,1)
 assert.equal(await readFile(join(cache,'current.json'),'utf8'),pointer)
 assert.equal((await readLocalReferenceManifest(undefined,cache))?.offline,true)
 mode='partial';assert.equal((await cli()).event.status,'synced')
 assert.deepEqual((await readLocalReferenceManifest(undefined,cache))?.manifest.assets.map(row=>row.key),['economic:other'])
 await assert.rejects(readLocalReferenceManifest(first.snapshotId,cache),{code:'FORBIDDEN'})
 mode='offline';assert.equal((await cli()).code,1)
 await assert.rejects(readLocalReferenceManifest(first.snapshotId,cache),{code:'FORBIDDEN'})
 mode='restored';assert.equal((await cli()).event.status,'synced')
 assert.equal((await readLocalReferenceManifest(first.snapshotId,cache))?.manifest.assets.length,2)
 mode='withdrawn';assert.equal((await cli()).code,1)
 mode='replacement';assert.equal((await cli()).event.status,'synced')
 assert.deepEqual((await readLocalReferenceManifest(undefined,cache))?.manifest.assets.map(row=>row.key),['economic:other'])
 await assert.rejects(readLocalReferenceManifest(first.snapshotId,cache),{code:'FORBIDDEN'})
 const count=requests.length
 assert.equal((await cli(true)).event.status,'already_checked')
 assert.equal(requests.length,count)
}catch(error){failure=error}finally{
 await new Promise<void>(done=>server.close(()=>done()))
 const report={runId,status:failure?'failed':'passed',boundary:'actual-pnpm-cli-loopback-fixture-isolated-cache-no-customer-or-provider-fetch',cwd,cache,firstSnapshotId:first.snapshotId,currentSnapshotId:replacement.snapshotId,steps,requests,serverClosed:true,error:failure instanceof Error?failure.message:null}
 await writeFile(join(folder,'result.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
 console.log(JSON.stringify({runId,status:report.status,evidence:join(folder,'result.json')}))
}
if(failure)throw failure
