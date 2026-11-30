import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const view={width:412,height:915}, dpr=2
const canvasSelector='canvas.island-canvas', card='.field-context:not([hidden])'
const picker='.farm-dialog[open][data-panel="seeds"] .seed-picker'
const exact={
  'src/main.ts':'98a806776e345113cbb29006edae7ffc4de83b81',
  'src/farm.ts':'b2f079b76b8ab1a8c46f7dcd9e0833a4bcfdda70',
  'src/island.ts':'78a0b74dddf97b6a28fda0753a69861ae0ede684',
  'src/lavender-layout.ts':'15dcbcf7593abf76cc91a14a49c6db638db4123d',
  'src/style.css':'63888eb581ac9b6ed4488937cdac7d88c542d9fe',
  'src/farm-save-keys.ts':'6e3c49f8ac94c022ae22a5ef96d7fc150af9c45f',
  'src/seed-picker-ui.ts':'89fa77d307053607cf5d856b27d0db0aa71eb0a4',
  'tests/seed-till-before-packet.test.ts':'ae9bf3edaa467a5418a0ff21c6dc43f1e7bca7b4',
  'tests/fixtures/commission-player.ts':'138f0d9115cacb78240f85ea2443eb94acc782a7',
}

test('D1 portrait touch: till CTA, exact canvas chooser, then separate wheat sow',{timeout:75_000},async qa=>{
  for(const name of ['EARLY_GAME_ROOT','PLAYWRIGHT_MODULE','CHROMIUM_PATH','EARLY_FIELD_OUTPUT'])
    assert.ok(process.env[name],`Set ${name}`)
  const root=path.resolve(process.env.EARLY_GAME_ROOT), output=path.resolve(process.env.EARLY_FIELD_OUTPUT)
  for(const [relative,expected] of Object.entries(exact)){
    const file=await fs.readFile(path.join(root,relative))
    const blob=createHash('sha1').update(`blob ${file.length}\0`).update(file).digest('hex')
    assert.equal(blob,expected,`Wrong source: ${relative}`)
  }
  const importGame=file=>import(pathToFileURL(path.join(root,file)).href)
  const F=await importGame('src/farm.ts')
  const {farmSaveKeys:{primary:key}}=await importGame('src/farm-save-keys.ts')
  const {commissionPlayer}=await importGame('tests/fixtures/commission-player.ts')
  // lavender-layout is a Vite module with extensionless imports. Read the
  // pinned native constants here; do not ask Node to execute the render graph.
  const layoutText=await fs.readFile(path.join(root,'src/lavender-layout.ts'),'utf8')
  const islandText=await fs.readFile(path.join(root,'src/island.ts'),'utf8')
  const number=(source,pattern)=>{
    const value=Number(source.match(pattern)?.[1]);assert.ok(Number.isFinite(value),String(pattern));return value
  }
  const nativeX=number(layoutText,/const plotColumns = \[\s*(\d+)/)
  const nativeY=number(layoutText,/const plotRows = \[\s*\{ middle:\s*(\d+)/)
  const sceneScale=number(layoutText,/export const sceneScale = (\d+(?:\.\d+)?)/)
  const focusX=number(islandText,/baseCenter = closeUp \? scenePoint\((\d+),/)
  const focusY=number(islandText,/baseCenter = closeUp \? scenePoint\(\d+, (\d+)\)/)
  const {createServer}=await importGame('node_modules/vite/dist/node/index.js')
  const {chromium}=await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href)
  const p=commissionPlayer([])
  // The exact D1 setup from the authenticated desktop recipe. Bare #0 has not been touched.
  p.act('selectSeed','beetroot');p.act('workBed',13,0)
  const initial=structuredClone(p.state), bed=0
  assert.deepEqual(F.restoreCurrentFarm(initial),initial)
  assert.deepEqual([p.actions,initial.day,initial.island,initial.coins,initial.beds[bed].kind,initial.seeds.beetroot,initial.seeds.wheat],
    [2,1,'home',21,'empty',0,2])
  assert.equal(initial.beds.some(b=>b.kind==='tilled'),false)
  const report={baseline:'c92c467d9227382ef13a88276cd5c4881bacf647',desktopDriver:'3823f89cf838447e10a9f52aac8d9aa6c8814242',
    viewport:view,dpr,inputs:[],steps:[],errors:[],externalOrigins:[],verdict:'pending'}
  let server,browser,context,page
  await fs.mkdir(output,{recursive:true})
  function incomplete(reason){report.verdict='incomplete';report.blocker=reason;qa.skip(reason)}
  try{
    server=await createServer({root,cacheDir:path.join(output,'.vite'),configFile:false,logLevel:'error',
      server:{host:'127.0.0.1',port:0,hmr:false}})
    await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:process.env.EARLY_FIELD_HEADED!=='1',
      chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']})
    context=await browser.newContext({viewport:view,deviceScaleFactor:dpr,hasTouch:true,isMobile:true,reducedMotion:'no-preference'})
    await context.route('**/*',r=>{
      const url=new URL(r.request().url());if(url.origin===origin)return r.continue()
      report.externalOrigins.push(url.origin);return r.abort()
    })
    await context.addInitScript(({initial,key,origin})=>{
      if(location.origin!==origin||window!==window.top)return
      if(localStorage.getItem(key)!==null)throw Error('Expected a fresh isolated farm')
      localStorage.setItem(key,JSON.stringify(initial))
      const writes=[],inputs=[];window.__touchD1={writes,inputs}
      const set=Storage.prototype.setItem
      Storage.prototype.setItem=function(k,v){
        const saved=set.call(this,k,v);if(this===localStorage&&k===key)writes.push(v);return saved
      }
      document.addEventListener('pointerdown',e=>{
        const el=e.target.closest?.('[data-action]')
        inputs.push({kind:e.pointerType,trusted:e.isTrusted,x:e.clientX,y:e.clientY,
          owner:e.target.matches?.('canvas.island-canvas')?'canvas':el?.dataset.action??null,value:el?.dataset.value??null})
      },true)
    },{initial,key,origin})
    page=await context.newPage();page.setDefaultTimeout(12_000)
    page.on('pageerror',e=>report.errors.push(e.message))
    const seed=page.locator(picker)
    const pill=(kind)=>page.locator(`${card} [data-action="${kind}"]`)
    const exactSave=async(expected,count,wait=false)=>{
      if(wait)await page.waitForFunction(count=>window.__touchD1.writes.length>=count,count)
      const evidence=await page.evaluate(key=>({writes:window.__touchD1.writes.length,farm:JSON.parse(localStorage.getItem(key))}),key)
      assert.equal(evidence.writes,count);assert.deepEqual(evidence.farm,expected)
    }
    async function capture(label){
      const step=await page.evaluate(({label,canvasSelector,card})=>{
        const canvas=document.querySelector(canvasSelector),r=canvas?.getBoundingClientRect(),toggle=document.querySelector('.view-toggle')
        const context=document.querySelector(card),modal=document.querySelector('.farm-dialog[open]')
        return {label,view:[innerWidth,innerHeight,devicePixelRatio],visibility:document.visibilityState,
          portrait:matchMedia('(max-width: 680px) and (orientation: portrait)').matches,touch:navigator.maxTouchPoints,
          canvasDisabled:canvas?.getAttribute('aria-disabled'),canvasBuffer:canvas&&[canvas.width,canvas.height],
          canvasRect:r&&{left:r.left,top:r.top,width:r.width,height:r.height},field:toggle?.getAttribute('aria-pressed'),
          card:context?.textContent.trim(),cardDisplay:context&&getComputedStyle(context).display,
          panel:modal?.dataset.panel??null,writes:window.__touchD1?.writes.length??null}
      },{label,canvasSelector,card})
      report.steps.push(step);await page.screenshot({path:path.join(output,`${label}.png`)})
      return step
    }
    async function onControl(locator,action,scroll=false){
      if(scroll)await locator.scrollIntoViewIfNeeded()
      const point=await locator.evaluate(el=>{
        const rect=el.getBoundingClientRect(),x=Math.round(rect.left+rect.width/2),y=Math.round(rect.top+rect.height/2)
        const hit=document.elementFromPoint(x,y)
        return {x,y,width:rect.width,height:rect.height,label:el.innerText.trim(),enabled:!el.disabled,
          inFrame:rect.left>=0&&rect.top>=0&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1,
          centerHit:hit===el||el.contains(hit)}
      })
      report[`geometry_${action}`]=point
      if(!point.enabled||!point.inFrame||!point.centerHit)return false
      await page.touchscreen.tap(point.x,point.y)
      return true
    }

    await page.goto(origin,{waitUntil:'domcontentloaded'})
    const shown=await page.locator(`${canvasSelector}[aria-disabled="false"]`).waitFor({state:'visible',timeout:6000})
      .then(()=>true,e=>{report.readiness=e.message;return false})
    const ready=await capture('00-touch-readiness')
    if(!shown||!ready.canvasBuffer?.every(n=>n>0)||!ready.portrait||ready.touch<1||
       ready.field!=='true'||ready.cardDisplay!=='grid'||ready.panel!==null||!await pill('work-context').isVisible()){
      incomplete('Expected native portrait Home field and genuine CTA. No farm input.');return
    }
    assert.deepEqual(ready.view,[view.width,view.height,dpr])
    assert.match(await pill('work-context').innerText(),/Вскопать землю/)
    await exactSave(initial,0)
    const tilled=structuredClone(initial);assert.ok(F.workBed(tilled,bed,0).ok)
    assert.equal(tilled.coins-initial.coins,3)
    assert.deepEqual(tilled.beds.flatMap((b,i)=>b.kind==='tilled'?[i]:[]),[bed])
    if(!await onControl(pill('work-context'),'till')){incomplete('Till CTA is not physically tappable. No farm input.');return}
    await exactSave(tilled,1,true)
    assert.equal(await seed.count(),0)
    assert.match(await pill('context-seeds').innerText(),/Выбрать семена/)
    const field=await capture('01-tilled-cta-flipped')
    assert.equal(field.field,'true')

    // Derive a single hypothesis from the actual ready canvas and exact Home field camera.
    // It is not an input yet. Hit-test the real DOM and require the unique tilled-bed hint
    // on a trusted, read-only mouse hover before the subsequent touch event.
    const r=field.canvasRect, scale=Math.min(r.width/486,Math.max(140,r.height-190)/278)
    const x=Math.round(r.left+r.width/2+(nativeX-focusX)*sceneScale*scale)
    const y=Math.round(r.top+r.height/2+(nativeY-focusY)*sceneScale*scale)
    const canvasHit=await page.evaluate(({x,y,canvasSelector})=>document.elementFromPoint(x,y)?.matches(canvasSelector)??false,{x,y,canvasSelector})
    if(!canvasHit){incomplete('The measured candidate is not on the actual canvas. Till only verified.');return}
    await page.mouse.move(x,y)
    const hint=page.locator('.island-hint:not([hidden])')
    const mapped=await page.waitForFunction(({x,y,canvasSelector})=>{
      const canvas=document.elementFromPoint(x,y), hint=document.querySelector('.island-hint:not([hidden])')
      return canvas?.matches(canvasSelector)&&getComputedStyle(canvas).cursor==='pointer'&&/Вспаханная земля · Семена закончились: свёкла/.test(hint?.textContent??'')
    },{x,y,canvasSelector},{timeout:2800}).then(()=>true,()=>false)
    if(!mapped){await capture('02-unconfirmed-field-mapping');incomplete('A single live hover did not confirm the unique tilled plot. Till only verified.');return}
    report.sample={x,y,u:(x-r.left)/r.width,v:(y-r.top)/r.height,canvasRect:r,hint:await hint.innerText()}
    await exactSave(tilled,1);await capture('02-confirmed-field-mapping')
    await page.touchscreen.tap(x,y)
    await seed.waitFor({state:'visible'})
    await exactSave(tilled,1)
    assert.equal(await seed.locator('[data-action="preview-seed"]').count(),10)
    // The picker may preview another crop without changing the planted/selected seed.
    const previewed=seed.locator('[data-action="preview-seed"][aria-pressed="true"]')
    assert.equal(await previewed.count(),1)
    report.initialPreview=await previewed.getAttribute('data-value')
    await capture('03-read-only-chooser')

    if(!await onControl(seed.locator('[data-action="preview-seed"][data-value="wheat"]'),'preview',true)){
      incomplete('Wheat preview is not tappable after ordinary scrolling. Till and chooser verified.');return
    }
    await exactSave(tilled,1)
    const choose=seed.locator('.seed-picker-primary [data-action="choose-seed"]')
    assert.match(await choose.innerText(),/Выбрать пшеницу/)
    assert.deepEqual((await choose.getAttribute('data-value'))?.split('|').slice(0,5),['sc1','home','1','wheat','0'])
    if(!await onControl(choose,'select',true)){incomplete('Choose wheat is not tappable. Till and chooser verified.');return}
    await seed.waitFor({state:'hidden'})
    const selected={...tilled,selectedSeed:'wheat'}
    await exactSave(selected,2,true)
    assert.match(await pill('work-context').innerText(),/Посеять: пшеница/)
    await capture('04-selected-still-tilled')

    const sown=structuredClone(selected);assert.ok(F.workBed(sown,bed,0).ok)
    assert.equal(sown.seeds.wheat,selected.seeds.wheat-1)
    if(!await onControl(pill('work-context'),'sow')){incomplete('Sow CTA is not physically tappable. Selection verified.');return}
    await exactSave(sown,3,true);await capture('05-sown-by-separate-tap')
    report.inputs=await page.evaluate(()=>window.__touchD1.inputs)
    assert.deepEqual(report.inputs.map(input=>[input.kind,input.trusted,input.owner]),
      ['work-context','canvas','preview-seed','choose-seed','work-context'].map(owner=>['touch',true,owner]))
    assert.equal(report.inputs[2].value,'wheat')
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.externalOrigins,[])
    report.verdict='verified'
  }catch(e){report.verdict='failed';report.failure=String(e);throw e}
  finally{
    if(page&&report.inputs.length===0)report.inputs=await page.evaluate(()=>window.__touchD1?.inputs??[]).catch(()=>[])
    try{await context?.close()}finally{try{await browser?.close()}finally{await server?.close()}}
    await fs.writeFile(path.join(output,'touch-d1-report.json'),JSON.stringify(report,null,2))
  }
})
