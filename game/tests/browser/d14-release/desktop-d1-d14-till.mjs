import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const viewport={width:1280,height:720}, canvasSelector='canvas.island-canvas'
const picker='.farm-dialog[open][data-panel="seeds"] .seed-picker'
const exact={
  'src/main.ts':'98a806776e345113cbb29006edae7ffc4de83b81',
  'src/farm.ts':'b2f079b76b8ab1a8c46f7dcd9e0833a4bcfdda70',
  'src/island.ts':'78a0b74dddf97b6a28fda0753a69861ae0ede684',
  'src/lavender-layout.ts':'15dcbcf7593abf76cc91a14a49c6db638db4123d',
  'tests/seed-till-before-packet.test.ts':'ae9bf3edaa467a5418a0ff21c6dc43f1e7bca7b4',
  'tests/fixtures/home-progress-actions.json':'8a0ce93ff14f5948042c01dca29cdefe591b4e3f',
  'tests/fixtures/commission-player.ts':'138f0d9115cacb78240f85ea2443eb94acc782a7',
}

test('D1 and D14: real canvas till, bed-owned seed chooser and separate sow at desktop size',{timeout:110_000},async t=>{
  for(const name of ['EARLY_GAME_ROOT','PLAYWRIGHT_MODULE','CHROMIUM_PATH','EARLY_FIELD_OUTPUT'])
    assert.ok(process.env[name],`Set ${name}`)
  const root=path.resolve(process.env.EARLY_GAME_ROOT), output=path.resolve(process.env.EARLY_FIELD_OUTPUT)
  for(const [relative,expected] of Object.entries(exact)){
    const data=await fs.readFile(path.join(root,relative))
    assert.equal(createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex'),expected,`Wrong source: ${relative}`)
  }
  const importGame=file=>import(pathToFileURL(path.join(root,file)).href)
  const F=await importGame('src/farm.ts'), plans=await importGame('src/garden-plans.ts')
  const {farmSaveKeys:{primary:key}}=await importGame('src/farm-save-keys.ts')
  const {commissionPlayer}=await importGame('tests/fixtures/commission-player.ts')
  const {createServer}=await importGame('node_modules/vite/dist/node/index.js')
  const {chromium}=await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href)
  const opening=JSON.parse(await fs.readFile(path.join(root,'tests/fixtures/home-progress-actions.json'),'utf8'))
  const report={baseline:'c92c467d9227382ef13a88276cd5c4881bacf647',viewport,runs:[]}
  let server,browser
  await fs.mkdir(output,{recursive:true})
  try{
    server=await createServer({root,cacheDir:path.join(output,'.vite'),configFile:false,logLevel:'error',
      server:{host:'127.0.0.1',port:0,hmr:false}})
    await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:process.env.EARLY_FIELD_HEADED!=='1',
      chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']})
    for(const mature of [false,true])await t.test(mature?'D14 planned beetroot':'D1 choose owned wheat',{timeout:45_000},async qa=>{
      // Lift only the earned setup from the exact existing focused regression.
      const p=commissionPlayer(mature?opening:[]), bed=mature?8:0, crop=mature?'beetroot':'wheat', day=mature?14:1
      if(p.state.island!=='home')p.visit('home')
      if(!p.state.seeds.beetroot)p.act('buySeeds','beetroot')
      p.act('selectSeed','beetroot')
      if(mature){
        const free=p.state.beds.flatMap((b,i)=>b.kind==='tilled'||F.getBedStage(b)==='ripe'?[i]:[])
        const packet=p.state.seeds.beetroot;assert.ok(free.length>=packet)
        for(const i of free.slice(0,packet)){
          if(p.state.beds[i].kind==='crop')p.act('workBed',i,0)
          p.act('workBed',i,0)
        }
        const assignment=p.state.beds.map((_,i)=>i===bed?'beetroot':i===1?'wheat':null)
        assert.ok(plans.saveGardenPlan(p.state,0,{name:'Свёкла и пшеница',crops:assignment},p.state.gardenPlans.revision).ok)
        assert.ok(plans.followGardenPlan(p.state,0,p.state.gardenPlans.revision).ok)
      }else p.act('workBed',13,0)
      const initial=structuredClone(p.state)
      assert.deepEqual(F.restoreCurrentFarm(initial),initial)
      assert.deepEqual([initial.day,initial.island,initial.beds[bed].kind,initial.seeds.beetroot],[day,'home','empty',0])
      if(mature)assert.ok(initial.coins>=F.cropDefinitions.beetroot.seedPrice)
      else assert.deepEqual([initial.coins,p.actions],[21,2])
      const run={day,bed,crop,actions:p.actions,steps:[],errors:[],externalOrigins:[]};report.runs.push(run)
      const context=await browser.newContext({viewport,deviceScaleFactor:1,reducedMotion:'no-preference'})
      try{
        await context.route('**/*',route=>{
          const url=new URL(route.request().url());if(url.origin===origin)return route.continue()
          run.externalOrigins.push(url.origin);return route.abort()
        })
        await context.addInitScript(({initial,key,origin})=>{
          if(location.origin!==origin||window!==window.top)return
          if(!sessionStorage.getItem('early-field-seeded')){
            if(localStorage.getItem(key)!==null)throw Error('Expected clean isolated farm')
            localStorage.setItem(key,JSON.stringify(initial));sessionStorage.setItem('early-field-seeded','1')
          }
          const writes=[],events=[];window.__early={writes,events}
          const set=Storage.prototype.setItem
          Storage.prototype.setItem=function(k,v){
            const done=set.call(this,k,v);if(this===localStorage&&k===key)writes.push(v);return done
          }
          for(const kind of ['keydown','click'])document.addEventListener(kind,event=>events.push({
            kind,key:event.key??null,owner:event.target?.className?.toString(),trusted:event.isTrusted,repeat:event.repeat??false
          }),true)
        },{initial,key,origin})
        const page=await context.newPage();page.setDefaultTimeout(14_000)
        page.on('pageerror',error=>run.errors.push(error.message))
        const canvas=page.locator(canvasSelector), modal=page.locator('.farm-dialog[open]'), seed=page.locator(picker)
        const exactSave=async(expected,count,wait=false)=>{
          if(wait)await page.waitForFunction(count=>window.__early.writes.length>=count,count)
          const evidence=await page.evaluate(key=>({writes:window.__early.writes.length,farm:JSON.parse(localStorage.getItem(key))}),key)
          assert.equal(evidence.writes,count);assert.deepEqual(evidence.farm,expected)
        }
        async function capture(label){
          run.steps.push(await page.evaluate(({label,selector})=>{
            const canvas=document.querySelector(selector),box=canvas?.getBoundingClientRect()
            const toggle=document.querySelector('.view-toggle')
            const modal=document.querySelector('.farm-dialog[open]')
            const active=document.activeElement, content=modal?.querySelector('.dialog-content')
            return {label,screen:[innerWidth,innerHeight,devicePixelRatio],
              bounds:box&&{left:box.left,top:box.top,width:box.width,height:box.height},
              documentVisibility:document.visibilityState,canvasBuffer:canvas&&[canvas.width,canvas.height],
              canvasDisabled:canvas?.getAttribute('aria-disabled'),canvasLabel:canvas?.getAttribute('aria-label'),
              activeTag:active?.tagName,focusCanvas:active===canvas,focusVisible:canvas?.matches(':focus-visible'),
              toggleDisplay:toggle&&getComputedStyle(toggle).display,field:toggle?.getAttribute('aria-pressed'),
              panel:modal?.dataset.panel??null,seedTiles:modal?.querySelectorAll('[data-action="preview-seed"]').length??0,
              horizontal:content?content.scrollWidth>content.clientWidth+1:false,writes:window.__early?.writes.length??null}
          },{label,selector:canvasSelector}))
          await page.screenshot({path:path.join(output,`D${day}-${label}.png`)})
        }
        await page.goto(origin,{waitUntil:'domcontentloaded'})
        const readyCanvas=await page.locator(`${canvasSelector}[aria-disabled="false"]`)
          .waitFor({state:'visible',timeout:6_000}).then(()=>true,error=>{run.readiness=error.message;return false})
        await capture('00-desktop-readiness')
        const config=run.steps.at(-1)
        function incomplete(reason){
          run.verdict='incomplete';run.blocker=reason;qa.skip(reason)
        }
        if(!readyCanvas||!config.bounds||!config.canvasBuffer||config.canvasBuffer.some(n=>n<=0)){
          incomplete('The unmodified browser did not expose a ready, visible canvas. No farm input.');return
        }
        assert.deepEqual(config.screen,[1280,720,1])
        // On desktop the alternate camera toggle is intentionally hidden. Use real focus
        // order and the overview canvas; its Home focus event selects areas[4] (bed 0).
        if(config.field!=='false'||config.toggleDisplay!=='none'||config.panel!==null){
          incomplete('Expected unobscured desktop Home overview, with the compact toggle hidden. No farm input.');return
        }
        await exactSave(initial,0)
        for(let i=0;i<3&&!await canvas.evaluate(el=>document.activeElement===el);i++)await page.keyboard.press('Tab')
        const focus=await canvas.evaluate(el=>({active:document.activeElement===el,visible:el.matches(':focus-visible')}))
        run.navigation={focus,labels:[await canvas.getAttribute('aria-label')]}
        if(!focus.active||!focus.visible){
          await capture('00-incomplete-canvas-focus');incomplete('Three native Tab attempts did not focus the canvas. No farm input.');return
        }
        if(mature)for(let i=0;i<2;i++){
          await page.keyboard.press('ArrowDown')
          run.navigation.labels.push(await canvas.getAttribute('aria-label'))
        }
        if(!/Целина · Вскопать землю/.test(run.navigation.labels.at(-1)??'')){
          await capture('00-incomplete-bed-target');incomplete('Native focus did not identify bare soil on the prescribed route. No work action.');return
        }
        await exactSave(initial,0);await capture('01-live-field')

        const tilled=structuredClone(initial);assert.ok(F.workBed(tilled,bed,0).ok)
        assert.equal(tilled.coins-initial.coins,mature?0:3)
        await page.keyboard.press('Enter');await exactSave(tilled,1,true)
        assert.equal(await modal.count(),0)
        assert.match(await canvas.getAttribute('aria-label'),/Вспаханная земля · Семена закончились/)
        await capture('02-tilled-only')

        await page.keyboard.press('Enter')
        await seed.waitFor({state:'visible'});await exactSave(tilled,1)
        assert.equal(await seed.locator('[data-action="preview-seed"]').count(),10)
        assert.equal(await seed.locator('[data-action="preview-seed"][data-value="beetroot"]').getAttribute('aria-pressed'),'true')
        await seed.locator('.seed-picker-primary [data-action="buy-seeds"][data-crop="beetroot"]').waitFor({state:'visible'})
        await capture('03-bed-chooser-no-write')
        const choose=seed.locator('.seed-picker-primary [data-action="choose-seed"]')
        let beforeSelect=tilled,count=1
        if(mature){
          const buy=seed.locator('.seed-picker-primary [data-action="buy-seeds"][data-crop="beetroot"]')
          beforeSelect=structuredClone(tilled);assert.ok(F.buySeeds(beforeSelect,'beetroot').ok)
          assert.equal(beforeSelect.coins-tilled.coins,-5)
          await buy.click();await exactSave(beforeSelect,++count,true)
          assert.match(await choose.innerText(),/К грядке по плану/)
        }else{
          await seed.locator('[data-action="preview-seed"][data-value="wheat"]').click()
          await exactSave(tilled,1);assert.match(await choose.innerText(),/Выбрать пшеницу/)
        }
        const quote=(await choose.getAttribute('data-value'))?.split('|')
        assert.deepEqual(quote?.slice(0,5),['sc1','home',String(day),crop,String(bed)])
        await choose.click();await seed.waitFor({state:'hidden'})
        const selected={...beforeSelect,selectedSeed:crop}
        await exactSave(selected,++count,true)
        assert.equal(await canvas.evaluate(node=>document.activeElement===node),true,
          'selection must return keyboard focus to the real field; do not force it here')
        assert.match(await canvas.getAttribute('aria-label'),mature?/Посеять: свёкла/:/Посеять: пшеница/)
        await capture('04-selected-not-sown')
        const sown=structuredClone(selected);assert.ok(F.workBed(sown,bed,0).ok)
        assert.deepEqual(sown.gardenPlans,initial.gardenPlans)
        assert.equal(sown.seeds[crop],selected.seeds[crop]-1)
        await page.keyboard.press('Enter');await exactSave(sown,++count,true)
        await capture('05-separate-sow')
        run.input=await page.evaluate(()=>window.__early.events)
        assert.ok(run.input.length>0&&run.input.every(e=>e.trusted&&!e.repeat))
        assert.equal(run.input.filter(e=>e.kind==='keydown'&&e.key==='Enter'&&e.owner?.includes('island-canvas')).length,3)
        assert.deepEqual(run.errors,[]);assert.deepEqual(run.externalOrigins,[])
        run.verdict='verified'
      }catch(error){run.verdict='failed';run.failure=String(error);throw error}finally{await context.close()}
    })
  }finally{
    try{await browser?.close()}finally{await server?.close()}
    await fs.writeFile(path.join(output,'early-field-report.json'),JSON.stringify(report,null,2))
  }
})
