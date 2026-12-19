const backup=require('./export.cjs')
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
  await page.route('https://christmas-town-map.tuserver.workers.dev/**',route=>route.fulfill({status:503}))
  await page.goto('https://www.torn.com/index.php')
  await page.addScriptTag({content:script})
  assert.equal(await page.locator('#ct-render-probe').count(),0)
  await page.goto('https://www.torn.com/page.php?sid=christmasTown')
  await page.addScriptTag({content:script})
  const press=id=>mobile?page.tap('#'+id):page.click('#'+id)
  assert.equal(await page.evaluate(()=>localStorage.getItem('ct.labyrinth.observations.v4')),null)
  await adaptiveTest(page,mobile,press)
  assert.deepEqual(errors,[])
  console.log(mobile?'Touch passed':'Desktop passed')
  await page.close()
}

async function adaptiveTest(page,mobile,press) {
  await page.reload()
  await page.addScriptTag({content:script})
  await page.evaluate(()=>{
    const chat=document.createElement('input')
    chat.id='chat'
    document.querySelector('#view').append(chat)
  })
  await press('start')
  await page.locator('#chat').focus()
  await page.keyboard.type('wasd')
  await page.keyboard.press('ArrowRight')
  await page.locator('#chat').evaluate(el=>el.blur())
  const touch=mobile && await page.context().newCDPSession(page)
  const down=async()=>{
    if (mobile) return touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:90,y:120}]})
    await page.mouse.move(90,120)
    await page.mouse.down()
  }
  const up=()=>mobile ? touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}) : page.mouse.up()
  const shift=(x,label=x)=>page.evaluate(([x,label])=>{
    const board=document.querySelector('#board')
    board.style.left=(-10740-30*x)+'px'
    document.querySelector('#tiles').style.left=(10800+30*x-30*(x%2))+'px'
    document.querySelector('#readout').textContent=(363+label)+',435'
  },[x,label])
  const pause=ms=>page.waitForTimeout(ms)
  // A blocked hold must not create movement, even if the header flickers.
  await down()
  await pause(425)
  await up()
  await pause(120)
  for(const delay of [400,95]){
    for(let n=1;n<=10;n++) {
      await down()
      await up()
      await shift(delay===400?n:10-n)
      await pause(delay)
    }
  }
  await down()
  await pause(400)
  for(let n=1;n<=10;n++) {
    await shift(n)
    await pause(100)
  }
  await up()
  // One label lags behind the board by a cell. Resolve it retrospectively.
  await shift(11,10)
  await pause(170)
  await shift(12,11)
  await pause(170)
  await shift(12,12)
  await pause(170)
  // Header advances ahead of the animation during a keyboard hold.
  await page.keyboard.down('ArrowRight')
  await shift(12,13)
  await pause(110)
  await shift(13,14)
  await pause(180)
  await shift(14)
  await pause(180)
  await page.keyboard.up('ArrowRight')
  // No invented intermediate positions, including jumps during settling.
  await shift(17)
  await pause(300)
  await press('stop')
  const {map,diagnostics:{adaptive:a,samples}}=await backup(page)
  assert.equal(a.inputs.length,23)
  assert.equal(a.inputs[0].type,mobile?'touch':'mouse')
  assert.equal(a.inputs[0].kind,'hold')
  assert.equal(a.inputs.at(-1).type,'keyboard')
  assert(a.inputs.some(i=>i.kind==='tap' && i.rapid))
  assert.equal(a.crossings.length,35)
  assert(a.crossings.some(c=>c.mode==='continuous'))
  assert(a.crossings.some(c=>c.mode==='settling'))
  assert(a.movements.length && a.graphicUpdates.length && a.coordinateUpdates.length)
  assert(a.recovered>=2)
  assert(samples.some(s=>s.mapping.coordinateDelayMs>0))
  assert(samples.some(s=>s.mapping.coordinateDelayMs<0))
  assert.equal(a.unresolvedGaps.length,1)
  assert.deepEqual(map.positions.map(p=>p[0]),[...Array.from({length:15},(_,i)=>363+i),380])
  assert.equal(map.session.gaps.length,1)
  assert.equal(map.session.accepted+map.session.held,samples.length)
  console.log(mobile?'Touch':'Mouse','adaptive checks passed',a.crossings.length,'changes',a.recovered,'recovered')
}

;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {for(const mobile of [false,true]) await run(browser,mobile)}
  finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
