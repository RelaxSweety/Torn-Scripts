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
    <div style="position:absolute;top:200px;left:65px;display:flex;z-index:3" id="tiles">
      ${[1,2,3,4,5,5].map(i=>'<img style="width:30px;height:30px;transform:scaleX(-1)" src="/tiles/private'+i+'.svg?secret=token">').join('')}
    </div>
    <div style="position:absolute;overflow:hidden;top:220px;width:8px;height:8px">
      <img style="position:absolute;left:40px" src="/tiles/clipped.svg">
    </div>
    <div style="position:absolute;top:200px;left:290px;width:30px;height:30px">
      <img width="30" height="30" src="/tiles/covered.svg">
      <div style="position:absolute;inset:0;background:black"></div>
    </div>
    <canvas width="400" height="200"></canvas>
    <div id="coords">X: 340 Y: 365</div>
    <div hidden data-x="999" data-y="999"></div>
    ${Array.from({length:6},(_,i)=>'<span class="tile" data-tile-id="private'+i+'" style="background-position:'+i*32+'px 0"></span>').join('')}
    <div style="position:absolute;top:420px" data-x="777" data-y="777">private</div>
    <script>HTMLCanvasElement.prototype.getContext=()=>{throw Error('context accessed')}</script>`}))
  await page.route('**/tiles/**',route=>route.fulfill({contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60"/></svg>'}))
  await page.goto('https://www.torn.com/index.php')
  await page.addScriptTag({content:script})
  assert.equal(await page.locator('#ct-render-probe').count(),0)
  await page.goto('https://www.torn.com/page.php?sid=christmasTown')
  await page.addScriptTag({content:script})
  const press=id=>mobile?page.tap('#'+id):page.click('#'+id)
  await press('open')
  await press('select')
  if(mobile){
    const cdp=await page.context().newCDPSession(page)
    for(const [type,touchPoints] of [['touchStart',[{x:5,y:5}]],['touchMove',[{x:365,y:280}]],['touchEnd',[]]])
      { await cdp.send('Input.dispatchTouchEvent',{type,touchPoints}); await page.waitForTimeout(180) }
  }else{
    await page.mouse.move(5,5)
    await page.mouse.down()
    await page.mouse.move(365,280)
    await page.mouse.up()
  }
  await press('hide')
  await page.locator('#open').waitFor({state:'visible'})
  await page.evaluate(()=>{
    document.querySelector('#coords').innerHTML='Position: <span>X = 341</span><span>Y = 365</span>'
    document.querySelector('#tiles').style.left='35px'
    for(const img of document.querySelectorAll('#tiles img')) img.src=img.src.split('?')[0]+'?secret=changed'
  })
  await page.waitForFunction(()=>Array.from(document.images).every(img=>img.complete))
  await press('open')
  await press('sample')
  await press('show')
  const json=await page.locator('textarea').inputValue()
  assert(!/private|\b777\b|\b999\b/.test(json))
  const {format,samples}=JSON.parse(json)
  assert.equal(format,'ct-render-probe/2')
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
  assert.deepEqual(samples.map(s=>s.coordinateCandidates[0].examples[0]),[[340,365],[341,365]])
  assert.deepEqual(samples[0].surfaces,[{tag:'canvas',display:[200,100],buffer:[400,200]}])
  assert.equal(samples[0].tileFields[0].distinct,6)
  assert.equal(samples[0].distinctOffsets,6)
  const [download]=await Promise.all([page.waitForEvent('download'),press('save')])
  assert.equal(fs.readFileSync(await download.path(),'utf8'),json)
  const resample=async()=>{
    await press('sample')
    return JSON.parse(await page.locator('textarea').inputValue()).samples.at(-1).comparison
  }
  assert.deepEqual((await resample()).delta,[0,0])
  await page.locator('#tiles').evaluate(el=>el.style.top='229px')
  assert.equal((await resample()).singleStep30,false)
  await page.locator('#tiles').evaluate(el=>el.style.top='199px')
  assert.deepEqual((await resample()).delta,[0,-30])
  await page.locator('#tiles').evaluate(el=>el.querySelectorAll('img').forEach(img=>img.src='/tiles/same.svg'))
  assert.equal((await resample()).delta,null)
  assert.equal((await resample()).delta,null)
  await press('clear')
  assert(await page.isDisabled('#sample'))
  assert.deepEqual(errors,[])
  console.log(mobile?'Touch passed':'Desktop passed')
  await page.close()
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {for(const mobile of [false,true]) await run(browser,mobile)}
  finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
