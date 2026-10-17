import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readdir,readFile,writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
const folder=resolve('output/reference-data-pipeline-20261015/browser')
const entries=await readdir(folder)
const ready=await Promise.all(entries.map(async name=>{
  try{return {folder:resolve(folder,name),...JSON.parse(await readFile(resolve(folder,name,'ready.json'),'utf8'))}}catch{return null}
}))
const target=ready.filter(Boolean).find(item=>item.runId===process.env.REFERENCE_PIPELINE_QA_ID)??ready.filter(Boolean).at(-1)
assert(target,'실제 Next 준비 기록이 필요합니다.')
const origin=`http://localhost:${target.port}`,errors=[],captures=[]
const browser=await chromium.launch({headless:true})
try {
  const context=await browser.newContext({locale:'ko-KR'})
  // 첫 개발 번들 컴파일은 동작 검사 전에 분리해 기다립니다.
  await context.request.get(`${origin}/api/reference-data/current`,{timeout:120000})
  await context.request.post(`${origin}/api/reference-data/policies`,{headers:{Origin:origin,Authorization:'Bearer synthetic-session'},data:{},timeout:120000})
  const seed=await context.request.post(`${origin}/api/reference-data/policies`,{headers:{Origin:origin,Authorization:'Bearer synthetic-session'},data:{sourceKey:'manual_upload',researchGroupId:null,kind:'catalog',intervalDays:1,nextReleaseAt:null,extraction:'verified_extractor',autoPublish:false,rights:{store:false,publish:false,redistribute:false,offline:false,requiresCurrentCheck:true,evidence:null,checkedAt:null,validUntil:null},fields:['price'],consumers:['calculator'],holdReason:'RIGHTS_UNCONFIRMED'}})
  assert.equal(seed.status(),200,await seed.text())
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin ? route.continue():route.abort())
  const page=await context.newPage()
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto(`${origin}/settings/data/pipeline`,{waitUntil:'domcontentloaded',timeout:120000})
  await page.getByRole('heading',{name:'공개 자료 파이프라인',exact:true}).first().waitFor({timeout:120000})
  await page.getByRole('table',{name:'등록한 공개 출처와 처리 상태'}).waitFor({timeout:120000})
  const current=await context.request.get(`${origin}/api/reference-data/current`)
  assert.equal(current.status(),200)
  assert.equal(current.headers()['cache-control'],'no-store')
  const envelope=await current.json(),body=envelope.data??envelope
  assert.equal(body.manifest.snapshotId,target.manifest)
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[768,1024],[390,844]]) {
    await page.setViewportSize({width,height})
    await page.screenshot({path:resolve(target.folder,`management-${width}.png`),fullPage:true})
    const dimensions=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}))
    captures.push({width,height,dimensions})
    assert(dimensions.scroll<=dimensions.client+1,'페이지 전체의 수평 넘침을 허용하지 않습니다.')
  }
  await page.getByText('출처 이용 조건 검토',{exact:true}).click()
  await page.locator('select[name=sourceKey]').selectOption('manual_upload')
  await page.locator('input[name=evidence]').fill('fixture:reviewed-synthetic-license')
  await page.locator('input[name=store]').check()
  await page.locator('input[name=publish]').check()
  const save=page.waitForResponse(response=>response.url().endsWith('/api/reference-data/policies') && response.request().method()==='POST')
  await page.getByRole('button',{name:'검토 기록 저장',exact:true}).click()
  assert.equal((await save).status(),200)
  const management=await context.request.get(`${origin}/api/reference-data/management`),managementEnvelope=await management.json(),managementData=managementEnvelope.data??managementEnvelope
  const sourceIndex=managementData.items.filter(row=>row.sourceId!==null).findIndex(row=>row.sourceId===target.sourceId)
  assert(sourceIndex>=0,'검증할 실제 출처 행이 필요합니다.')
  const retryRow=page.getByRole('table',{name:'등록한 공개 출처와 처리 상태'}).locator('tbody tr').nth(sourceIndex)
  await retryRow.getByRole('textbox',{name:/재시도 사유/}).fill('격리 UI에서 원문 재조회 없는 재개를 확인합니다.')
  const retry=page.waitForResponse(response=>response.url().endsWith(`/api/reference-data/runs/${target.ingestionRunId}/retry`))
  await retryRow.getByRole('button',{name:'재시도',exact:true}).click()
  assert.equal((await retry).status(),200)
  await page.getByText('EMPTY_RESPONSE',{exact:true}).waitFor()
  if(target.fxRunId) {
    await page.getByText('초기 환율 검토',{exact:true}).click()
    await page.getByRole('button',{name:'검토 자료 보기',exact:true}).click()
    await page.getByRole('checkbox',{name:'원문·제공자·통화 방향·관측일·이용 조건을 확인했습니다.'}).check()
    await page.getByRole('textbox',{name:'초기 환율 검토 사유',exact:true}).fill('보존한 ECB 공개 응답을 격리 로컬 DB에서 검토했습니다. 운영 승인이 아닙니다.')
    const reviewed=page.waitForResponse(response=>response.url().endsWith(`/api/reference-data/runs/${target.fxRunId}/review-fx`) && response.request().method()==='POST')
    await page.getByRole('button',{name:'초기 환율 검토 반영',exact:true}).click()
    assert.equal((await reviewed).status(),200)
    const updated=await context.request.get(`${origin}/api/reference-data/current`),result=await updated.json(),data=result.data??result
    assert.notEqual(data.manifest.snapshotId,target.manifest)
    assert(data.manifest.assets.some(row=>row.key==='fx:USD:KRW'))
    await page.screenshot({path:resolve(target.folder,'initial-fx-reviewed.png'),fullPage:true})
  }
  const snapshot=await context.request.get(`${origin}/api/reference-data/snapshots/${target.manifest}`)
  assert.equal(snapshot.status(),200)
  assert.equal(errors.length,0,errors.join('\n'))
  await writeFile(resolve(target.folder,'browser-result.json'),JSON.stringify({status:'passed',boundary:'actual-next-route-real-local-memory-pglite-synthetic-auth-and-catalog-no-provider-fetch',runId:target.runId,snapshotId:target.manifest,captures,errors,rightsReviewSaved:true,retryWithoutRefetch:true,initialFxReviewed:Boolean(target.fxRunId),targetedSourceId:target.sourceId,storedEvaluationsChanged:false},null,2))
  console.log(JSON.stringify({status:'passed',evidence:resolve(target.folder,'browser-result.json')}))
} finally {
  await browser.close()
  const stopped=await fetch(`${origin}/__qa/stop`,{method:'POST',headers:{'x-reference-qa-id':target.runId,Origin:origin}})
  assert.equal(stopped.status,200)
}
