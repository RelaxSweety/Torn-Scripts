const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const map=require('../data/map.json')
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {
    for(const mobile of [true,false]){
      const p=await browser.newPage({viewport:mobile?{width:360,height:780}:{width:1100,height:800},isMobile:mobile,hasTouch:mobile})
      p.setDefaultTimeout(4000)
      let blocked=false
      await p.route('**/*',r=>{
        const path=new URL(r.request().url()).pathname
        if(path==='/map.json'){
          const copy=structuredClone(map)
          if(blocked) copy.tiles.find(t=>t[0]===343&&t[1]===362)[2]='wall'
          return r.fulfill({json:{sha:(blocked?'b':'a').repeat(40),updated:new Date().toISOString(),map:copy}})
        }
        return r.fulfill({path:'public'+(path==='/'?'/index.html':path)})
      })
      await p.goto('https://test/')
      const ready=()=>p.waitForFunction(()=>document.querySelector('#date').textContent.startsWith('Updated'))
      await ready()
      await p.click('summary');await p.click('#axes');await p.click('summary')
      await p.click('#routeToggle')
      await p.fill('#from','343,367');await p.fill('#to','343,368');await p.click('#showRoute')
      assert.match(await p.textContent('#directions'),/mapped path/)
      await p.fill('#to','343,362');await p.click('#showRoute')
      assert.match(await p.textContent('#directions'),/^5 steps/)
      await p.reload();await ready()
      assert(await p.isChecked('#axes'))
      await p.click('#routeToggle')
      assert.equal(await p.inputValue('#from'),'343, 367')
      assert.match(await p.textContent('#directions'),/^5 steps/)
      await p.click('#clearRoute')
      const box=await p.locator('canvas').boundingBox()
      for(const offset of [-110,110]){
        const args=[box.x+box.width/2,box.y+box.height/2+offset]
        if(mobile) await p.touchscreen.tap(...args)
        else await p.mouse.click(...args)
      }
      assert.match(await p.textContent('#directions'),/^5 steps/)
      blocked=true
      await p.click('#refresh')
      await p.getByText(/is not a mapped path/).waitFor()
      await p.click('#clearRoute')
      assert.equal(await p.inputValue('#to'),'')
      console.log(mobile?'Phone':'Desktop','route selection, blocked cells, refresh and saved preferences passed')
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
