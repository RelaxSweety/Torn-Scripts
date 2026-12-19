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
    <canvas width="400" height="200"></canvas>
    <div id="coords">X: 340 Y: 365</div>
    <div hidden data-x="999" data-y="999"></div>
    ${Array.from({length:6},(_,i)=>'<span class="tile" data-tile-id="private'+i+'" style="background-position:'+i*32+'px 0"></span>').join('')}
    <div style="position:absolute;top:420px" data-x="777" data-y="777">private</div>
    <script>HTMLCanvasElement.prototype.getContext=()=>{throw Error('context accessed')}</script>`}))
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
  await page.locator('#coords').evaluate(el=>el.textContent='(341,365)')
  await press('open')
  await press('sample')
  await press('show')
  const json=await page.locator('textarea').inputValue()
  assert(!/private|777|999/.test(json))
  const {samples}=JSON.parse(json)
  assert.deepEqual(samples.map(s=>s.coordinateCandidates[0].examples[0]),[[340,365],[341,365]])
  assert.deepEqual(samples[0].surfaces,[{tag:'canvas',display:[200,100],buffer:[400,200]}])
  assert.equal(samples[0].tileFields[0].distinct,6)
  assert.equal(samples[0].distinctOffsets,6)
  const [download]=await Promise.all([page.waitForEvent('download'),press('save')])
  assert.equal(fs.readFileSync(await download.path(),'utf8'),json)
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
