const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const site=process.env.LIVE_SITE
const {execFileSync}=require('node:child_process')
const expected=site && execFileSync('git',['log','-1','--format=%H','--','data/map.json'],{encoding:'utf8'}).trim()
const map=require('../data/map.json')
async function run(browser,mobile){
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},hasTouch:mobile,isMobile:mobile})
  page.setDefaultTimeout(site?15000:4000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  let showLayers=false,additional=false,version=1,count=0,png,direct=0
  if(!site) await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/repos/RelaxSweety/Torn-Scripts/commits'){
      direct++
      assert(!route.request().headers().authorization)
      if(version!==4) return route.fulfill({status:503})
      return route.fulfill({json:[{sha:'a'.repeat(40),commit:{committer:{date:'2026-01-03'}}}]})
    }
    if(path==='/RelaxSweety/Torn-Scripts/'+'a'.repeat(40)+'/Christmas-Town/data/map.json')
      return route.fulfill({json:map})
    if(path==='/snapshot.json') return route.fulfill({json:map})
    if(path==='/map.json'){
      count++
      if(version===5) return route.fulfill({status:429})
      if(version>=3) return route.fulfill({status:503})
      const copy=structuredClone(map)
      if(additional) copy.markers.portals.push([400,450])
      if(showLayers) {
        copy.markers.passages=[[333,409]]
        copy.tiles.push([333,409,'corridor',null,0,null,[],'preliminary'])
        copy.recent=[[333,409,'new'],[343,367,'verified']]
      }
      if(version===2) {
        copy.assets={test:'test.png'}
        for(const tile of copy.tiles) tile[3]='test'
        copy.tiles[0][6]=[['test',90]]
      }
      return route.fulfill({json:{map:copy,layerRevision:showLayers?'layers':'none',base:'https://test/',updated:'2026-01-0'+version,sha:String(version).repeat(40)}})
    }
    if(path.endsWith('.png')) return route.fulfill({contentType:'image/png',body:Buffer.from(png,'base64')})
    return route.fulfill({path:'public'+(path==='/'?'/index.html':path)})
  })
  async function checkLive(action) {
    const start=performance.now()
    const [response]=await Promise.all([
      page.waitForResponse(r=>new URL(r.url()).pathname==='/map.json'),action()
    ])
    assert.equal(response.status(),200)
    assert.match(response.headers()['cache-control'],/no-store/)
    const data=await response.json()
    assert.equal(data.sha,expected)
    assert.deepEqual(data.map.markers.portals.slice(0,map.markers.portals.length),map.markers.portals)
    assert(data.map.tiles.length>=map.tiles.length)
    assert.match(data.terrainRevision,/^[a-f0-9]{64}$/)
    await page.waitForFunction(()=>document.querySelector('#date').textContent.startsWith('Updated') &&
      !document.querySelector('#refresh').disabled && document.querySelector('output').textContent==='' && document.querySelector('#date').textContent.startsWith('Updated'))
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
    console.log(data.sha,Math.round(performance.now()-start),'ms to rendered view')
  }
  if(site) await checkLive(()=>page.goto(site))
  else await page.goto('https://test/')
  await page.waitForFunction(()=>document.querySelector('output').textContent==='' && document.querySelector('#date').textContent.startsWith('Updated'))
  const hash=()=>page.evaluate(()=>document.querySelector('canvas').toDataURL())
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
  const click=async id=>{await page.click('#'+id);await settle()}
  assert(!await page.isChecked('#walk'))
  assert(await page.isChecked('#legend'))
  assert(await page.isChecked('#portals'))
  await settle()
  if(process.env.MAP_PREVIEW) await page.screenshot({path:'.wrangler/'+(mobile?'phone':'desktop')+'.png'})
  assert(await page.evaluate(()=>{
    const canvas=document.querySelector('canvas')
    const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
    const colors=new Set(new Uint32Array(pixels.buffer))
    return colors.has(0xfff6f0dc) && colors.has(0xff5265c8)
  }))
  await page.click('summary')
  for(const id of ['portals','latest','exits','uncertain','walk','coords','axes','legend']){
    const before=await hash()
    await click(id)
    if(id==='legend') assert(!await page.isVisible('aside'))
    else assert.notEqual((await hash())===before,true,id)
    await click(id)
    assert.equal((await hash())===before,true,id)
  }
  await page.click('summary')
  const original=await hash()
  await click('goPortal')
  assert.match(await page.textContent('#cell'),/Enter\/Exit/)
  assert.notEqual(original===await hash(),true)
  if(process.env.MAP_PREVIEW && mobile) await page.screenshot({path:'.wrangler/start.png'})
  await page.click('summary')
  await page.evaluate(()=>{
    const ctx=document.querySelector('canvas').getContext('2d')
    const native=ctx.fillText.bind(ctx)
    window.ticks=[]
    ctx.fillText=(s,x,y)=>{window.ticks.push([s,x,y]);native(s,x,y)}
  })
  await click('axes')
  await page.click('summary')
  const aligned=()=>page.evaluate(([x,y])=>{
    const canvas=document.querySelector('canvas')
    return window.ticks.some(([s,u])=>s===String(x)&&Math.abs(u-canvas.width/2)<=1) &&
      window.ticks.some(([s,,v])=>s===String(y)&&Math.abs(v-canvas.height/2)<=1)
  },map.markers.portals[0])
  assert(await aligned())
  await page.evaluate(()=>window.ticks.length=0)
  await click('plus')
  assert(await aligned())
  await click('minus')
  await page.evaluate(()=>delete document.querySelector('canvas').getContext('2d').fillText)
  if(process.env.MAP_PREVIEW && mobile) await page.screenshot({path:'.wrangler/axes.png'})
  await page.locator('canvas').click()
  await page.click('summary')
  await click('axes')
  await page.click('summary')
  assert.match(await page.textContent('#cell'),/Enter\/Exit/)
  await click('fit')
  assert.equal(original===await hash(),true)
  if(mobile){
    const session=await page.context().newCDPSession(page)
    const touch=async(type,...xs)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:xs.map((x,id)=>({x,y:400,id}))})
    await touch('touchStart',150)
    await touch('touchMove',205)
    await touch('touchEnd')
    await settle()
    const panned=await hash()
    assert(panned!==original)
    await touch('touchStart',140,240)
    await touch('touchMove',70,310)
    await touch('touchEnd')
    await settle()
    assert(await hash()!==panned)
  }else{
    await page.mouse.move(600,400)
    await page.mouse.down()
    await page.mouse.move(660,450)
    await page.mouse.up()
    await settle()
    const panned=await hash()
    assert(panned!==original)
    await page.mouse.wheel(0,-140)
    await settle()
    assert(await hash()!==panned)
  }
  await click('fit')
  assert(original===await hash())
  await click('plus')
  const zoom=await hash()
  assert(zoom!==original)
  if(site) await checkLive(()=>page.click('#refresh'))
  else await click('refresh')
  assert(zoom===await hash())
  await click('minus')
  await click('fit')
  if(site) {
    await checkLive(()=>page.reload())
    assert(original===await hash())
    assert.deepEqual(errors,[])
    console.log(mobile?'Live touch passed':'Live desktop passed')
    await page.close()
    return
  }
  png=await page.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=c.height=2
    const g=c.getContext('2d')
    g.fillStyle='black';g.fillRect(0,0,2,2)
    g.fillStyle='white';g.fillRect(0,0,1,1)
    return c.toDataURL().split(',')[1]
  })
  version=2
  await page.click('summary')
  await click('portals')
  await click('exits')
  await click('refresh')
  await page.waitForFunction(()=>!document.querySelector('output').textContent)
  await settle()
  assert(await page.evaluate(()=>{
    const c=document.querySelector('canvas'),g=c.getContext('2d')
    const data=g.getImageData(0,0,c.width,c.height).data
    return !g.imageSmoothingEnabled && data.includes(255) && data.every(x=>x===0||x===255)
  }))
  const timings=await page.evaluate(async()=>{
    const times=[]
    let last=performance.now()
    for(let i=0;i<60;i++){
      document.querySelector('canvas').dispatchEvent(new WheelEvent('wheel',{deltaY:i%2?10:-10,clientX:200,clientY:300}))
      await new Promise(r=>requestAnimationFrame(r))
      const now=performance.now()
      times.push(now-last)
      last=now
    }
    times.sort((a,b)=>a-b)
    return [times[29],times[56]].map(x=>x.toFixed(1))
  })
  console.log('Frame intervals, median and p95 (ms)',timings)
  const rendered=await hash()
  version=3
  await click('refresh')
  await page.waitForFunction(()=>document.querySelector('output').textContent.includes('outdated'))
  assert(rendered===await hash())
  version=1
  await page.reload()
  await page.waitForFunction(()=>document.querySelector('output').textContent==='' && document.querySelector('#date').textContent.startsWith('Updated'))
  assert.equal(count,5)
  await settle()
  const normal=await hash()
  version=3
  for(const label of ['Saved','Backup map']){
    if(label==='Backup map') await page.evaluate(()=>localStorage.clear())
    await page.reload()
    await page.waitForFunction(()=>document.querySelector('output').textContent.includes('outdated'))
    await settle()
    assert((await page.textContent('#date')).startsWith(label))
    assert(normal===await hash())
  }
  await click('goPortal')
  const zoomed=await hash()
  assert(zoomed!==normal)
  version=1
  await click('refresh')
  await page.waitForFunction(()=>!document.querySelector('output').textContent)
  await settle()
  assert(zoomed===await hash())
  showLayers=true
  await click('refresh')
  await page.waitForFunction(()=>!document.querySelector('#findPassage').disabled)
  await page.click('summary')
  assert.equal(await page.textContent('#newCount'),'1 new')
  assert.equal(await page.textContent('#verifiedCount'),'1 verified')
  await click('findPassage')
  assert.match(await page.textContent('#cell'),/333, 409 · Passageway/)
  await page.click('summary')
  const passage=await hash()
  await click('passages')
  assert(passage!==await hash())
  await click('passages')
  await click('recent')
  assert(passage!==await hash())
  assert.match(await page.textContent('#cell'),/Passageway · new/)
  await click('recent')
  await page.click('summary')
  showLayers=false
  additional=true
  await click('refresh')
  await page.waitForFunction(()=>!document.querySelector('#refresh').disabled)
  await click('fit')
  await click('goPortal')
  if(!(await page.textContent('#cell')).includes('400, 450')) await click('goPortal')
  assert.match(await page.textContent('#cell'),/400, 450 · Enter\/Exit/)
  additional=false
  version=4
  await page.reload()
  await page.waitForFunction(()=>!document.querySelector('#refresh').disabled)
  await settle()
  assert.match(await page.textContent('output'),/outdated/)
  assert(normal!==await hash()) // Saved portal viewport survives reload.
  await click("fit")
  assert(await page.isChecked("#portals"))
  await page.click("summary")
  await click("portals")
  await page.click("summary")
  assert(normal===await hash())
  const checks=direct
  assert(checks>0)
  version=5
  await click('refresh')
  await page.waitForFunction(()=>document.querySelector('output').textContent.includes('outdated'))
  assert.equal(direct,checks)
  assert(await page.evaluate(()=>document.querySelector('output').getBoundingClientRect().top>=document.querySelector('canvas').getBoundingClientRect().bottom))
  assert.deepEqual(errors,[])
  console.log(mobile?'Touch':'Desktop','passed')
  await page.close()
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {for(const mobile of [false,true]) await run(browser,mobile)}
  finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
