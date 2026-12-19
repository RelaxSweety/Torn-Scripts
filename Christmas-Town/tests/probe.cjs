const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const script=fs.readFileSync('userscripts/render-probe.user.js','utf8')
async function run(browser,mobile){
  const page=await browser.newPage({viewport:{width:390,height:760},isMobile:mobile,hasTouch:mobile})
  page.setDefaultTimeout(4000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:`
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:20px}canvas{display:block;width:200px;height:100px}
    .tile{display:inline-block;width:32px;height:32px;background-image:url(data:image/png;base64,private)}</style>
    <div id="readout">363,435</div>
    <div id="view" style="position:relative;overflow:hidden;width:330px;height:330px">
    <div id="board" style="position:absolute;left:-10740px;top:-1800px;width:30030px;height:30000px;z-index:200">
    <div style="position:absolute;top:1950px;left:10800px;display:flex;z-index:3" id="tiles">
      ${[1,2,3,4,5,5].map(i=>'<img style="width:30px;height:30px;transform:scaleX(-1)" src="/tiles/private'+i+'.svg?secret=token">').join('')}
    </div>
    </div>
    <div style="position:absolute;overflow:hidden;top:220px;width:8px;height:8px">
      <img style="position:absolute;left:40px" src="/tiles/clipped.svg">
    </div>
    <div style="position:absolute;top:150px;left:290px;width:30px;height:30px">
      <img width="30" height="30" src="/tiles/covered.svg">
      <div style="position:absolute;inset:0;background:black"></div>
    </div>
    <canvas width="400" height="200"></canvas>
    <div id="coords">X: 340 Y: 365</div>
    <div hidden data-x="999" data-y="999"></div>
    ${Array.from({length:6},(_,i)=>'<span class="tile" data-tile-id="private'+i+'" style="background-position:'+i*32+'px 0"></span>').join('')}
    <div style="position:absolute;top:420px" data-x="777" data-y="777">private</div>
    </div><script>HTMLCanvasElement.prototype.getContext=()=>{throw Error('context accessed')}</script>`}))
  await page.route('**/tiles/**',route=>route.fulfill({contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60"/></svg>'}))
  let offline=false
  const sha='a'.repeat(40)
  const requests=[]
  await page.route('https://api.github.com/**',route=>{
    requests.push(route.request().url())
    return route.fulfill(offline?{status:503}:{json:[{sha}]})
  })
  await page.route('https://raw.githubusercontent.com/**',route=>{
    requests.push(route.request().url())
    return route.fulfill({json:{version:1,grid:{north:'+y',east:'+x'},tiles:[
      [363,435,'corridor',null,0,true,[],'verified'],
      [364,435,'wall',null,0,false,[],'preliminary']
    ]}})
  })
  await page.goto('https://www.torn.com/index.php')
  await page.addScriptTag({content:script})
  assert.equal(await page.locator('#ct-render-probe').count(),0)
  await page.goto('https://www.torn.com/page.php?sid=christmasTown')
  await page.addScriptTag({content:script})
  const press=id=>mobile?page.tap('#'+id):page.click('#'+id)
  await press('open')
  assert.equal(await page.locator('#select,#sample').count(),0)
  await press('start')
  assert(await page.isDisabled('#save'))
  assert(await page.isDisabled('#show'))
  const waitForCount=n=>page.waitForFunction(n=>document.querySelector('#ct-render-probe')
    .shadowRoot.querySelector('#open').textContent.endsWith('· '+n),n)
  await waitForCount(1)
  await page.waitForTimeout(700)
  await waitForCount(1)
  const move=async(dx,dy)=>page.evaluate(([dx,dy])=>{
    const el=document.querySelector('#board')
    el.style.left=(parseInt(el.style.left)+dx)+'px'
    el.style.top=(parseInt(el.style.top)+dy)+'px'
  },[dx,dy])
  await page.evaluate(()=>{
    document.querySelector('#coords').innerHTML='Position: <span>X = 341</span><span>Y = 365</span>'
    document.querySelector('#readout').textContent='364,435'
    for(const img of document.querySelectorAll('#tiles img')) img.src=img.src.split('?')[0]+'?secret=changed'
    document.querySelector('#board').style.left='-10770px'
  })
  await waitForCount(2)
  for(let i=0;i<10;i++){
    await move(0,i%2?-30:30)
    await waitForCount(i+3)
  }
  await page.evaluate(()=>{
    const img=document.querySelector('#tiles img')
    img.replaceWith(img.cloneNode())
  })
  await waitForCount(13)
  await press('open')
  await press('stop')
  await move(-30,0)
  await page.waitForTimeout(300)
  await press('show')
  const json=await page.locator('textarea').inputValue()
  assert(!/private/.test(json))
  const {format,samples}=JSON.parse(json)
  assert.equal(format,'ct-render-probe/3')
  assert(!/secret|token|https:/.test(json))
  const [base,moved]=samples
  assert.equal(base.items.length,6)
  assert.equal(base.occurrences[0][1],2)
  assert.equal(base.grid.x.aligned,6)
  assert.deepEqual(base.grid.x.commonGaps[0],[30,5])
  const item=base.items[0]
  assert.deepEqual(item.natural,[60,60])
  assert.deepEqual(item.display,[30,30])
  assert.equal(base.containers[item.parent].z,'3')
  assert.match(item.transform,/matrix\(-1/)
  assert.equal(moved.comparison.singleStep30,true)
  assert.equal(moved.comparison.anchors,4)
  assert.deepEqual(moved.comparison.labelDelta,[1,0])
  assert.deepEqual(moved.comparison.delta,[-30,0])
  assert.deepEqual(samples.slice(0,2).map(s=>s.coordinateCandidates[0].examples[0]),[[340,365],[341,365]])
  assert.deepEqual(samples[0].surfaces,[{tag:'canvas',display:[200,100],buffer:[400,200]}])
  assert.equal(samples[0].tileFields[0].distinct,6)
  assert.equal(samples[0].distinctOffsets,6)
  const [download]=await Promise.all([page.waitForEvent('download'),press('save')])
  assert.equal(fs.readFileSync(await download.path(),'utf8'),json)
  assert.equal(samples.length,13)
  assert.deepEqual(base.layout.readout,[363,435])
  assert.deepEqual(moved.movement.readoutDelta,[1,0])
  assert.equal(moved.movement.direction,'east')
  assert(moved.movement.supported)
  assert.equal(moved.movement.visibleNodes.repositioned,6)
  assert.equal(samples[2].movement.direction,'north')
  assert.equal(samples[3].movement.direction,'south')
  assert.equal(samples[12].movement.visibleNodes.entered,1)
  assert.equal(samples[12].movement.visibleNodes.left,1)
  assert.equal(samples[12].mutations.removed,1)
  assert.equal(base.layout.hierarchy.at(-1).overflow[0],'hidden')
  assert(base.layers.some(layer=>layer.board))
  const getMap=async()=>{
    await press('viewMap')
    return JSON.parse(await page.locator('textarea').inputValue())
  }
  assert.equal(requests.length,2)
  assert(requests[1].endsWith('/'+sha+'/Christmas-Town/data/map.json'))
  const map=await getMap()
  assert.equal(map.publishedRevision,sha)
  assert.equal(map.format,'ct-labyrinth-observations/4')
  assert.equal(map.session.held,5)
  assert.deepEqual(map.positions,[[363,435],[364,435]])
  assert.equal(map.objects.length,6)
  assert.equal(map.assetCounts.length,5)
  assert.deepEqual([map.objects[0].x,map.objects[0].y],[360,435])
  assert.deepEqual(map.review,[[364,435]])
  assert.equal(map.coverage.published,2)
  assert.equal(map.coverage.verified,1)
  assert.equal(map.coverage.cells,121)
  const [file]=await Promise.all([page.waitForEvent('download'),press('exportMap')])
  assert.deepEqual(JSON.parse(fs.readFileSync(await file.path(),'utf8')),map)
  offline=true
  await press('refresh')
  await page.waitForFunction(()=>!document.querySelector('#ct-render-probe').shadowRoot.querySelector('#refresh').disabled)
  assert.equal((await getMap()).publishedRevision,null)
  assert.match(await page.textContent('#summary'),/unconfirmed/)
  await press('clear')
  assert.equal((await getMap()).objects.length,6)
  assert(await page.isDisabled('#save'))
  await page.locator('#board').evaluate(el=>el.hidden=true)
  await press('start')
  assert.match(await page.textContent('#status'),/Waiting/)
  await page.locator('#board').evaluate(el=>el.hidden=false)
  await waitForCount(1)
  await press('stop')
  await press('show')
  assert.equal(JSON.parse(await page.locator('textarea').inputValue()).samples.length,1)
  await page.reload()
  await page.addScriptTag({content:script})
  await press('open')
  assert.equal((await getMap()).objects.length,6)
  await press('start')
  await waitForCount(1)
  await page.evaluate(()=>{
    document.querySelector('#readout').textContent='366,435'
    document.querySelector('#board').style.left='-10830px'
  })
  await waitForCount(2)
  await press('open')
  await press('stop')
  const after=await getMap()
  assert.equal(after.session.gaps.length,1)
  assert.deepEqual(after.positions,[[363,435],[364,435],[366,435]])
  assert.equal(after.session.newObjects,0)
  assert(after.coverage.priorLocal>0)
  await page.locator('summary').filter({hasText:'Local storage'}).click()
  page.once('dialog',dialog=>dialog.accept())
  await press('forget')
  assert(await page.isDisabled('#exportMap'))
  assert.equal(await page.evaluate(()=>localStorage.getItem('ct.labyrinth.observations.v4')),null)
  assert.deepEqual(errors,[])
  console.log(mobile?'Touch passed':'Desktop passed')
  await page.close()
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {for(const mobile of [false,true]) await run(browser,mobile)}
  finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
