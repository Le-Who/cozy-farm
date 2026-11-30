import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createServer } from '../../node_modules/vite/dist/node/index.js'
import { farmSaveKeys } from '../../src/farm-save-keys.ts'
import { oneJarD16 } from '../fixtures/one-jar-d16.mjs'

const key=farmSaveKeys.primary, viewport={width:1280,height:720}, output=process.env.ONE_JAR_OUTPUT
const route='[data-action="neighbor-shelf-food"][data-value="bea:1"][data-food="signature:s1"]'
const ready='[data-action="arrange-neighbor"][data-value="bea:1"]'
const shelf='.bay-shop [data-slot="2"][aria-pressed="true"]', one='.bay-shop [data-return-one]'
const all='.bay-shop [data-return]', back='.bay-shop [data-close]'
const report={viewport,layout:[],exact:{},sale:{},errors:[],externalOrigins:[]}
let server,browser,origin,initial,saleStart

before(async()=>{
  for(const name of ['PLAYWRIGHT_MODULE','CHROMIUM_PATH'])assert.ok(process.env[name],`Set ${name}.`)
  if(output)await fs.mkdir(output,{recursive:true})
  ;({initial,saleStart}=await oneJarD16())
  const {chromium}=await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href)
  server=await createServer({root:fileURLToPath(new URL('../../',import.meta.url)),configFile:false,logLevel:'error',
    server:{host:'127.0.0.1',port:0,hmr:false}})
  await server.listen();origin=`http://127.0.0.1:${server.httpServer.address().port}`
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:process.env.ONE_JAR_HEADED!=='1',chromiumSandbox:true,
    ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']})
})
after(async()=>{
  try{await browser?.close()}finally{await server?.close()}
  if(output)await fs.writeFile(path.join(output,'one-jar-report.json'),JSON.stringify(report,null,2))
})

async function onFarm(label,seed,play){
  const context=await browser.newContext({viewport,deviceScaleFactor:1})
  const pageErrors=[],external=[]
  try{
    await context.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(url.origin===origin)return r.continue()
      external.push(url.origin);return r.abort()
    })
    await context.addInitScript(({seed,key,origin})=>{
      if(location.origin!==origin||window!==window.top)return
      // Seed only once: a reload must demonstrate actual persistence.
      if(!sessionStorage.getItem('one-jar-fixture-seeded')){
        if(localStorage.getItem(key)!==null)throw Error('Expected an empty isolated browser context')
        localStorage.setItem(key,JSON.stringify(seed))
        sessionStorage.setItem('one-jar-fixture-seeded','1')
      }
      const writes=[],clicks=[]
      window.__oneJar={writes,clicks}
      const set=Storage.prototype.setItem
      Storage.prototype.setItem=function(k,v){
        const result=set.call(this,k,v)
        if(this===localStorage&&k===key)writes.push(v)
        return result
      }
      document.addEventListener('click',e=>clicks.push(e.isTrusted),true)
    },{seed,key,origin})
    const page=await context.newPage()
    page.setDefaultTimeout(15_000)
    page.on('pageerror',e=>pageErrors.push(e.message))
    await page.goto(origin,{waitUntil:'domcontentloaded'})
    await play(page)
    assert.ok(await page.evaluate(()=>window.__oneJar.clicks.length>0&&window.__oneJar.clicks.every(Boolean)))
    assert.deepEqual(pageErrors,[]);assert.deepEqual(external,[])
  }catch(error){
    report.errors.push({label,error:error instanceof Error?error.message:String(error),pageErrors})
    throw error
  }finally{
    report.externalOrigins.push(...external)
    await context.close()
  }
}
async function meet(page){
  await page.locator('.hud-actions [data-panel="guide"]').click()
  await page.locator('.dialog-content [data-action="open-panel"][data-value="village"]').click()
  await page.locator('.dialog-content [data-action="open-neighbor"][data-value="bea"]').click()
}
async function inspectShop(page){
  await meet(page);await page.locator(route).click()
  await page.locator(shelf).waitFor({state:'visible'})
  await page.locator(one).waitFor({state:'visible'})
}
const snapshot=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
const writes=page=>page.evaluate(()=>window.__oneJar.writes.length)
async function visual(page,label){
  const geometry=await page.evaluate(()=>{
    const container=document.querySelector('.dialog-content')
    const rect=selector=>{
      const el=document.querySelector(selector);if(!el)return null
      const {x,y,width,height}=el.getBoundingClientRect()
      const inWindow=x>=0&&y>=0&&x+width<=innerWidth+1&&y+height<=innerHeight+1
      const hit=document.elementFromPoint(x+width/2,y+height/2)
      return {text:el.textContent.trim(),label:el.getAttribute('aria-label'),x,y,width,height,inWindow,centerHit:hit===el||el.contains(hit)}
    }
    return {screen:[innerWidth,innerHeight,devicePixelRatio],horizontal:container.scrollWidth>container.clientWidth+1,
      one:rect('[data-return-one]'),all:rect('.bay-shop [data-return]'),shelf:rect('.bay-shop [data-slot="2"]'),
      focus:document.activeElement?.getAttribute('data-slot')}
  })
  report.layout.push({label,...geometry})
  if(output)await page.screenshot({path:path.join(output,`${label}.png`)})
  return geometry
}

test('D16 desktop layout: both return choices are visible and distinct on the exact shelf',{timeout:30_000},async()=>{
  await onFarm('layout',initial,async page=>{
    await inspectShop(page)
    const view=await visual(page,'01-bea-shop-before')
    assert.deepEqual(view.screen,[1280,720,1]);assert.equal(view.horizontal,false);assert.equal(view.focus,'2')
    assert.equal(view.one?.text,'Вернуть 1 в припасы')
    assert.ok(view.one?.inWindow&&view.one?.centerHit&&view.one?.height>=38)
    assert.ok(view.all?.inWindow&&view.all?.centerHit)
    await page.locator(one).click();await page.locator(one).waitFor({state:'detached'})
    await visual(page,'02-second-jar-still-listed')
    await page.locator(back).click();await page.locator(ready).waitFor({state:'visible'})
    await visual(page,'03-same-meeting-ready')
  })
})

test('D16 closed shop: one explicit return produces one exact save and persists through reload',{timeout:30_000},async()=>{
  await onFarm('exact',initial,async page=>{
    await inspectShop(page)
    assert.deepEqual(await snapshot(page),initial);assert.equal(await writes(page),0)
    await page.locator(one).click()
    const expected=structuredClone(initial)
    expected.bayShop.slots[2].quantity=1;expected.culinary.stock.s1=1
    await page.waitForFunction(()=>window.__oneJar.writes.length>=1)
    assert.deepEqual(await snapshot(page),expected);assert.equal(await writes(page),1)
    await page.locator(back).click();await page.locator(ready).waitFor({state:'visible'})
    assert.equal((await page.locator(ready).innerText()).trim(),'Накрыть стол к чаю')
    assert.deepEqual(await snapshot(page),expected);assert.equal(await writes(page),1)
    assert.ok(await page.evaluate(()=>window.__oneJar.clicks.length>0&&window.__oneJar.clicks.every(Boolean)))
    await page.reload({waitUntil:'domcontentloaded'});await meet(page)
    await page.locator(ready).waitFor({state:'visible'})
    assert.deepEqual(await snapshot(page),expected);assert.equal(await writes(page),0)
    report.exact={entryWrites:0,returnWrites:1,backWrites:0,reloadWrites:0,bag:1,remaining:1,price:16,coins:68,meetingCompleted:0}
  })
})

test('D16 open shop: a natural buyer leaving one jar removes the partial action, not full withdrawal',{timeout:45_000},async()=>{
  await onFarm('sale',saleStart,async page=>{
    await inspectShop(page)
    assert.deepEqual(await snapshot(page),saleStart);assert.equal(await writes(page),0)
    await page.locator('.bay-shop [data-open]').click()
    const sale=await page.waitForFunction(({sold})=>{
      const entry=window.__oneJar.writes.map(raw=>JSON.parse(raw)).find(f=>f.bayShop.sold===sold+1)
      return entry?.bayShop.slots[2]?.quantity===1&&entry
    },{sold:saleStart.bayShop.sold},{timeout:25_000,polling:50})
    const first=await sale.jsonValue()
    assert.equal(first.bayShop.visitor?.outcome?.kind,'bought')
    assert.equal(first.bayShop.visitor.outcome.productId,'signature:s1')
    assert.equal(first.bayShop.revenue,saleStart.bayShop.revenue+1)
    assert.equal(first.coins,69);assert.equal(first.culinary.stock.s1,0)
    assert.deepEqual(first.bayShop.slots[2],{...saleStart.bayShop.slots[2],quantity:1})
    assert.deepEqual(first.bayShop.slots[0],saleStart.bayShop.slots[0])
    await page.locator(one).waitFor({state:'detached'});await page.locator(all).waitFor({state:'visible'})
    const view=await visual(page,'04-real-buyer-partial-action-gone')
    assert.match(view.shelf?.label??'',/остаток 1,/)
    report.sale={firstProduct:'signature:s1',soldDelta:1,coinDelta:1,bag:0,remainingAtFirstSale:1,partialActionGone:true}
  })
})
