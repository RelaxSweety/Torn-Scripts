const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const script=fs.readFileSync('userscripts/render-probe.user.js','utf8')
async function run(browser){
  const page=await browser.newPage({viewport:{width:390,height:850},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(5000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>r.request().resourceType()==='image'?
    r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><rect width="60" height="30" fill="red"/></svg>'}):
    r.fulfill({contentType:'text/html',body:`
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>img{position:absolute;top:1950px;width:30px;height:30px;object-fit:none;object-position:100% 0%}</style>
    <div id="label" style="width:330px">363,435</div>
    <div style="position:relative;overflow:hidden;width:330px;height:330px">
      <div id="board" style="position:absolute;left:-10740px;top:-1800px;width:30030px;height:30000px;z-index:200">
        <img style="left:10800px" src="/tiles/sheet.svg?secret=token#hidden">
        <img id="moving" style="left:10830px" src="/tiles/other.svg">
        <img style="left:10980px" src="https://example.org/secret.svg">
        <div style="position:absolute;left:10860px;top:1980px;width:30px;height:30px;background:url(/tiles/background.svg?secret) -30px 0px / 60px 30px no-repeat"></div>
      </div>
    </div>`}))
  const click=id=>page.click('#'+id)
  const read=async id=>{await click(id);return JSON.parse(await page.locator('textarea').inputValue())}
  async function save(id){
    const [file]=await Promise.all([page.waitForEvent('download'),click(id)])
    return JSON.parse(fs.readFileSync(await file.path()))
  }
  async function load(){
    await page.evaluate(()=>window.PDA_httpGet=async url=>({status:200,responseText:JSON.stringify(
      url.includes('api.github.com')?[{sha:'a'.repeat(40)}]:
        {grid:{east:'+x',north:'+y'},version:1,tiles:[[1,1,'corridor',null,0,true,[],'verified']]})}))
    await page.addScriptTag({content:script})
    await click('open')
  }
  await page.goto('https://www.torn.com/page.php?sid=christmasTown')
  await load()
  assert.equal(await page.locator('#visual,#saveImages').count(),0)
  assert.doesNotMatch(script,/drawImage|getImageData|toDataURL|createImageBitmap|toBlob|captureStream/)
  await click('start')
  await page.evaluate(()=>{
    const el=document.getElementById('label')
    el.textContent='364,435'
    el.textContent='365,435'
  })
  await page.waitForTimeout(250)
  await page.evaluate(()=>{
    document.getElementById('board').style.left='-10800px'
    document.getElementById('moving').style.left='10920px'
  })
  await page.waitForTimeout(300)
  await click('open')
  await click('stop')
  const {adaptive}=await read('show')
  assert.equal(adaptive.version,'5.0.0')
  assert(adaptive.fastChecks>0)
  assert.deepEqual(adaptive.coordinateUpdates.map(c=>c.position[0]),[363,364,365])
  const map=await read('viewMap')
  assert.deepEqual(map.coordinateOnly,[[364,435]])
  assert.equal(map.objects.filter(o=>o.changed).length,2)
  assert.equal(map.objects.find(o=>o.x===360).views,2)
  assert(!JSON.stringify(map).includes('data:image'))
  await page.click('#catalogue summary')
  const meta=await read('assetsJSON')
  assert(!/secret|token|hidden|https:|data:image/.test(JSON.stringify(meta)))
  assert.deepEqual(meta.backgrounds[0].cropCssPx,[30,0,30,30])
  assert.doesNotMatch(JSON.stringify(meta),/filename|sheet.svg|other.svg|preview|data:image/i)
  assert.deepEqual(await save('saveAssets'),meta)
  const sheet=meta.images.find(i=>i.id===map.objects.find(o=>o.x===360).id)
  assert.deepEqual(sheet.crop,[30,0,30,30])
  await page.click('#preview summary')
  await page.getByText('0 of 2 eligible',{exact:false}).waitFor()
  const colors=()=>page.locator('#art').evaluate(el=>{
    const data=el.getContext('2d').getImageData(0,0,960,780).data
    return [...new Set(new Uint32Array(data.buffer))].filter(Boolean)
  })
  assert.equal((await colors()).length,0)
  await page.check('#artReview')
  assert((await colors()).length>0)
  await page.uncheck('#artReview')
  await page.selectOption('#asset',sheet.id)
  const designs=new Set()
  for (const kind of ['Floor','Water','Decoration','Entrance','Exit','Possible exit','Obstacle','Corridor','Wall']) {
    await page.selectOption('#kind',kind)
    await page.getByText('1 of 2 eligible',{exact:false}).waitFor()
    const palette=await colors()
    assert(palette.length>=3,kind)
    designs.add(JSON.stringify(palette))
    assert.equal(await page.locator('#cards svg.tile').count(),1)
  }
  assert.equal(designs.size,9)
  await page.selectOption('#override','Footprint')
  assert.equal((await colors()).length,0)
  await page.selectOption('#override','')
  const labelled=await read('assetsJSON')
  assert.equal(labelled.assets.find(a=>a.id===sheet.id).placements[0].genericTile,'Wall')
  await page.click('#publication summary')
  assert.deepEqual((await save('readyFile')).candidateTiles,[[360,435,'wall',null,0,false,[],'preliminary']])
  const unresolved=await save('pendingFile')
  assert.deepEqual(unresolved.coordinateOnly,[[364,435]])
  assert(!unresolved.observations.some(o=>o.x===360))
  await page.reload()
  await load()
  assert((await read('viewMap')).coordinateOnly.length)
  await page.click('#preview summary')
  await page.getByText('1 of 2 eligible',{exact:false}).waitFor()
  assert((await colors()).length>=3)
  await page.evaluate(()=>{
    const next=document.querySelector('#board img').cloneNode()
    next.style.left='10890px'
    document.getElementById('board').append(next)
    document.getElementById('label').textContent='364,435'
    document.getElementById('board').style.left='-10770px'
  })
  await click('start')
  await click('open')
  await click('stop')
  const recovered=await read('viewMap')
  assert.deepEqual(recovered.coordinateOnly,[])
  assert.deepEqual(recovered.session.revisited,[[364,435]])
  assert.equal(recovered.classifications[sheet.id],'Wall')
  await page.click('#catalogue summary')
  const inherited=(await read('assetsJSON')).assets.find(a=>a.id===sheet.id)
  assert.equal(inherited.placements.length,2)
  assert(inherited.placements.every(o=>o.genericTile==='Wall'))
  assert.deepEqual(errors,[])
  console.log('Anonymous metadata, nine original tile designs, label inheritance, repeat evidence, proposals, pending labels and revisit passed')
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try { await run(browser) } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
