import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {resolve,dirname} from 'node:path'
import {randomUUID} from 'node:crypto'
import {chromium} from '@playwright/test'
const runId=randomUUID(), root=resolve('output/playwright',runId,'demo/native-zoom')
await mkdir(root,{recursive:true})
const profile=await mkdtemp(resolve(root,'followup-'))
const server=createServer((req,res)=>{res.setHeader('content-type','text/html');res.end('<!doctype html><h1>Synthetic zoom probe</h1>')})
await new Promise((done,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',done)})
let context
try {
  context=await chromium.launchPersistentContext(profile,{headless:true,viewport:null,deviceScaleFactor:undefined,
    executablePath:chromium.executablePath(),args:['--window-size=1440,900']})
  const page=context.pages()[0]??await context.newPage()
  await page.goto('chrome://settings/appearance')
  await page.locator('select#zoomLevel').selectOption({label:'200%'})
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  const dpr=await page.evaluate(()=>devicePixelRatio)
  assert.equal(dpr,2)
  const result={runId,profile,profileCharacters:profile.length,deepCacheSampleCharacters:(profile+'\\GPUPersistentCache\\DawnGraphiteCache\\'+'A'.repeat(32)).length,
    actualChromeZoomPercent:200,devicePixelRatio:dpr,chromiumVersion:context.browser().version(),sourceIsSynthetic:true}
  await writeFile(resolve('output/reference-data-pipeline-p05-20261017','chrome-profile-probe-'+runId+'.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'})
  console.log(JSON.stringify(result))
} finally {
  if(context) await context.close()
  await new Promise((done,fail)=>server.close(error=>error?fail(error):done()))
}
