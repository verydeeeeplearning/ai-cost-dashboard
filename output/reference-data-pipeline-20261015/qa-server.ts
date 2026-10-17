import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createProjectHttpFixture } from '../../test/support/project-http'
import { USER_ID, ORG_ID } from '../../test/support/platform-db'
import { installUiNextHttpRuntime,readUiNextHttpRuntime } from '../../test/support/enterprise-ui-next-http-runtime'
import { createServerContainer } from '../../src/infrastructure/config/server-container'
import { enterpriseCapabilities } from '../../src/application/enterprise/capabilities'
import { DbPipelineStateStore } from '../../src/infrastructure/db/repositories/pipeline-state-store'
import { DbPublishedManifestStore } from '../../src/infrastructure/db/repositories/published-manifest-store'
import { DbPublicManifestAssets } from '../../src/infrastructure/db/repositories/public-manifest-assets'
import { PublishDataManifest } from '../../src/application/reference-data/publish-data-manifest'
import { defaultSourcePipelinePolicy } from '../../src/infrastructure/reference-data/source-pipeline-registry'
import { RegisteredSourceConnectors } from '../../src/infrastructure/ingestion/registered-source-connectors'
import { ExecuteSourceRun } from '../../src/application/platform/use-cases/ingestion/execute-source-run'
import { CreateIngestionRun } from '../../src/application/platform/use-cases/ingestion/ingestion-runs'

async function main() {
  const runId=process.env.REFERENCE_PIPELINE_QA_ID!, port=3217, origin=`http://localhost:${port}`
  const out=resolve('output/reference-data-pipeline-20261015/browser',runId)
  await mkdir(out,{recursive:true})
  const originals = await Promise.all(['tsconfig.json','next-env.d.ts'].map(async path=>({path,bytes:await readFile(path)})))
  for(const file of originals) await writeFile(resolve(out,`${file.path}.before`),file.bytes,{flag:'wx'})
  const fixture=await createProjectHttpFixture(), now=new Date(),sourceId=randomUUID(),ingestionRunId=randomUUID()
  await fixture.database.client.query("insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",[USER_ID])
  await fixture.database.client.query('update users set profile_synced_at=now() where id=$1',[USER_ID])
  await fixture.database.client.query("insert into catalog_sources(id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours) values($1,'price','public','manual_upload','price-file/1',true,24)",[sourceId])
  await fixture.database.client.query("insert into ingestion_runs(id,source_id,scope_key,trigger,dedup_key,parser_version,status,finished_at,request_id,created_by) values($1,$2,'public','manual',$3,'price-file/1','completed',$4,'qa-fixture',$5)",[ingestionRunId,sourceId,ingestionRunId,now,USER_ID])
  const states=new DbPipelineStateStore(fixture.database.db),token=randomUUID()
  await states.claim(ingestionRunId,token,now,new Date(now.getTime()+270000))
  await states.save({...((await states.find(ingestionRunId))!),stage:'validation',status:'held',reason:'RIGHTS_UNCONFIRMED'},token)
  const base=defaultSourcePipelinePolicy('catalog:seed')!
  await states.savePolicy({...base,holdReason:null,rights:{store:true,publish:true,redistribute:true,offline:true,requiresCurrentCheck:false,evidence:'fixture:catalog-license',checkedAt:now.toISOString(),validUntil:null}},USER_ID,now)
  const manifest=await new PublishDataManifest({store:new DbPublishedManifestStore(fixture.database.db),reader:new DbPublicManifestAssets(fixture.database.db),ids:{next:randomUUID},hasher:fixture.deps.hasher,clock:{now:()=>new Date().toISOString()}}).execute()
  const actor={kind:'user' as const,userId:USER_ID,verifiedEmail:null,memberships:[{organizationId:ORG_ID,roles:['admin' as const]}],platformRoles:['price_publisher' as const]}
  const fxSourceId=randomUUID()
  await fixture.database.client.query("insert into catalog_sources(id,kind,scope_key,connector_type,parser_version,enabled,auto_publish,freshness_hours) values($1,'fx','public','frankfurter-ecb-rates','frankfurter-ecb/1',true,true,24)",[fxSourceId])
  const fxPolicy=defaultSourcePipelinePolicy('frankfurter-ecb-rates')!
  await states.savePolicy({...fxPolicy,autoPublish:true,holdReason:null,rights:{store:true,publish:true,redistribute:true,offline:true,requiresCurrentCheck:false,evidence:'fixture:reviewed-public-ecb-license',checkedAt:now.toISOString(),validUntil:null}},USER_ID,now)
  const fxBytes=await readFile('output/reference-data-pipeline-20261015/live/8f850375-265f-4b0c-b6f8-80bd11e0ef6c/6078a13f-bb6a-4ff5-a6de-a4c46c7987d3.json','utf8')
  const connectors=new RegisteredSourceConnectors({fetch:async()=>new Response(fxBytes,{headers:{'Content-Type':'application/json'}})})
  const deps={...fixture.deps,connectors,clock:{now:()=>new Date().toISOString()}},executor=new ExecuteSourceRun(deps),context={actor,now,requestId:runId}
  const fxRun=await new CreateIngestionRun({...deps,executor}).execute(context,{sourceId:fxSourceId,slot:runId,trigger:'manual'})
  assert.equal((await executor.execute(context,fxRun.runId)).status,'completed')
  const fxToken=randomUUID()
  await states.claim(fxRun.runId,fxToken,now,new Date(now.getTime()+270000))
  await states.save({...((await states.find(fxRun.runId))!),status:'held',reason:'INITIAL_FX_REVIEW_REQUIRED'},fxToken)
  const container=createServerContainer({DATABASE_URL:'postgresql://fixture@localhost:3217/local?sslmode=disable',NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'pk_test_fixture',CLERK_SECRET_KEY:'sk_test_fixture'}, {database:fixture.database.db,log:()=>{}})
  installUiNextHttpRuntime({container,database:fixture.database.db,capabilities:enterpriseCapabilities({}),actor,containerReads:0,databaseReads:0})
  const {default:next}=await import('next'),app=next({dev:true,dir:process.cwd(),hostname:'localhost',port,webpack:true})
  await app.prepare()
  const handler=app.getRequestHandler(),requests: unknown[]=[]
  let closed=false
  const stop=async()=>{
    if(closed)return
    closed=true
    await new Promise<void>(done=>server.close(()=>done()))
    await app.close();await fixture.database.close()
    for(const file of originals) await writeFile(file.path,file.bytes)
    await writeFile(resolve(out,'server-final.json'),JSON.stringify({runId,pid:process.pid,requests,databaseCloseCount:1,configRestored:true,realCustomer:false,syntheticAuth:true,manifest:manifest.snapshotId},null,2))
    process.exit(0)
  }
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url??'/',origin)
    if(req.headers.host!==`localhost:${port}`){res.writeHead(403);return res.end()}
    if(url.pathname==='/__qa/stop' && req.headers['x-reference-qa-id']===runId){res.writeHead(200);res.end('stopped');void stop();return}
    const start=Date.now()
    try{await handler(req,res)}catch{res.writeHead(500);res.end('QA_FAILURE')}
    if(!url.pathname.startsWith('/_next/')) requests.push({method:req.method,path:url.pathname,status:res.statusCode,ms:Date.now()-start})
  })
  await new Promise<void>((done,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',done)})
  await writeFile(resolve(out,'ready.json'),JSON.stringify({runId,pid:process.pid,port,manifest:manifest.snapshotId,sourceId,ingestionRunId,fxRunId:fxRun.runId,syntheticAuth:true,realCustomer:false},null,2))
  console.log(JSON.stringify({event:'reference_qa_ready',runId,origin,out}))
}
void main().catch(error=>{console.error(error instanceof Error?error.message:'QA_FAILURE');process.exitCode=1})
