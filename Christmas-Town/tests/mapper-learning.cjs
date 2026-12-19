const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const script=fs.readFileSync('userscripts/render-probe.user.js','utf8')
const id=n=>'img-'+String(n).padStart(16,'0')
const object=(n,x,y,more={})=>({id:id(n),x,y,w:1,h:1,transform:'none none none',...more})
async function run(browser){
  const page=await browser.newPage({viewport:{width:390,height:840},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(6000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>r.request().resourceType()==='image'?
    r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"/>'}):
    r.fulfill({contentType:'text/html',body:`
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <div id="label" style="width:330px">363,435</div>
    <div id="view" style="position:relative;overflow:hidden;width:330px;height:330px">
      <div id="board" style="position:absolute;left:-10740px;top:-1800px;width:30030px;height:30000px;z-index:200">
        <img style="position:absolute;top:1950px;left:10800px" src="/test.svg?secret">
      </div>
    </div>`}))
  const click=id=>page.click('#'+id)
  async function load(){
    await page.goto('https://www.torn.com/page.php?sid=christmasTown')
    await page.evaluate(()=>window.PDA_httpGet=async url=>({status:200,responseText:JSON.stringify(
      url.includes('api.github.com')?[{sha:'a'.repeat(40)}]:
        {grid:{east:'+x',north:'+y'},version:1,tiles:[[1,1,'corridor',null,0,true,[],'verified']]})}))
    await page.addScriptTag({content:script})
    await click('open')
    await page.getByText('Import observations').click()
  }
  async function upload(data){
    await page.locator('#importStatus').evaluate(e=>e.textContent='')
    await page.setInputFiles('#file',{name:'sample.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
    await page.getByText('Added ',{exact:false}).waitFor()
  }
  async function read(){
    await click('viewBundle')
    return JSON.parse(await page.locator('textarea').inputValue())
  }
  const hints=d=>d.catalogue.assets.map(a=>a.inference).sort((a,b)=>a.id.localeCompare(b.id))
  await load()
  if(process.env.MAPPER_EXPORT){
    await upload(JSON.parse(fs.readFileSync(process.env.MAPPER_EXPORT)))
    if(process.env.MAPPER_DIAGNOSTICS) await upload(JSON.parse(fs.readFileSync(process.env.MAPPER_DIAGNOSTICS)))
    if (process.env.MAPPER_REVIEW) {
      const sha=require('node:child_process').execFileSync('git',['log','-1','--format=%H','--','data/map.json'],{encoding:'utf8'}).trim()
      const map=JSON.parse(fs.readFileSync('data/map.json'))
      await page.evaluate(({sha,map})=>{
        window.PDA_httpGet=async url=>({status:200,responseText:JSON.stringify(url.includes('api.github.com')?[{sha}]:map)})
      },{sha,map})
      await click('refresh')
      await page.waitForFunction(()=>!document.querySelector('#ct-render-probe').shadowRoot.getElementById('refresh').disabled)
      await page.click('#publication summary')
      const [download]=await Promise.all([page.waitForEvent('download'),click('evidenceFile')])
      const evidence=JSON.parse(fs.readFileSync(await download.path()))
      assert.equal(evidence.baseRevision,sha)
      assert.deepEqual(evidence,(await read()).evidence)
      fs.writeFileSync(process.env.MAPPER_REVIEW,JSON.stringify({...evidence,referenceSource:'local Git checkout'},null,2),
        {mode:0o600,flag:'wx'})
    }
    const historical=await read()
    const {motion,walkability,layeredAnchors}=historical.evidence
    console.log('Review',walkability.length,layeredAnchors.length,historical.readiness.reviewCoordinates,
      motion?.steps,motion?.diagonals.length,motion?.jumps.length,motion?.turns.length)
    assert(walkability.length<=historical.map.positions.length)
    assert.equal(historical.readiness.walked,historical.map.stepped.length)
    console.log('Historical import',historical.map.positions.length,historical.map.objects.length,
      historical.readiness.walked,hints(historical).filter(h=>h.suggestion || h.anchors>100))
    assert.deepEqual(errors,[])
    return
  }
  const fixture={format:'ct-labyrinth-observations/4',grid:{east:'+x',north:'+y',anchor:'top left'},
    positions:[[10,10],[11,10],[12,10]],objects:[10,11,12,13].map(x=>object(1,x,10)).concat([
      object(2,20,20,{changed:true}),object(2,21,20,{changed:true}),object(3,364,435),object(3,365,435),
      object(4,30,30,{w:2})]),stalled:[[[365,435],2]]}
  await upload(fixture)
  await click('refresh')
  const first=await read()
  assert.equal(first.diagnostics,null)
  assert.equal(hints(first)[0].suggestion,'Floor')
  assert.equal(hints(first)[1].suggestion,'Temporary')
  assert.equal(hints(first)[3].suggestion,null)
  assert.equal(first.readiness.inferred,2)
  assert.deepEqual(first.publication.candidateTiles,[])
  await upload(first)
  assert.deepEqual(hints(await read()),hints(first))
  await click('start')
  assert(await page.isDisabled('#bundle'))
  for(let i=0;i<2;i++){
    await page.locator('#view').tap({position:{x:195,y:165}})
    await page.waitForTimeout(1450)
  }
  // A held direction contributes one vote after a stationary tail, even after a turn.
  const box=await page.locator('#view').boundingBox()
  await page.mouse.move(box.x+225,box.y+165)
  await page.mouse.down()
  await page.waitForTimeout(410)
  await page.mouse.move(box.x+165,box.y+105)
  await page.waitForTimeout(1400)
  await page.mouse.up()
  await page.waitForTimeout(1450)
  await click('open')
  await click('stop')
  const stalled=await read()
  assert.equal(stalled.diagnostics.adaptive.intentChanges.length,1)
  assert.equal(stalled.diagnostics.adaptive.noMotion.filter(e=>e.kind==='hold').length,1)
  assert.equal(stalled.readiness.possibleBarriers.length,2)
  assert.equal(hints(stalled).find(h=>h.id===id(3)).suggestion,'Possible barrier')
  assert.deepEqual(stalled.publication.candidateTiles,[])
  await click('clear')
  await click('start')
  await page.evaluate(()=>{
    document.getElementById('label').textContent='364,435'
    document.getElementById('board').style.left='-10770px'
  })
  await page.waitForTimeout(300)
  await click('open')
  await click('stop')
  const bundle=await read()
  assert.equal(bundle.readiness.walked,2)
  assert.deepEqual(bundle.readiness.possibleBarriers,[[365,435]])
  assert.equal(hints(bundle).find(h=>h.id===id(3)).suggestion,null)
  assert(bundle.diagnostics.samples.length>=2)
  assert(!JSON.stringify(bundle).includes('secret'))
  const [file]=await Promise.all([page.waitForEvent('download'),click('bundle')])
  assert.deepEqual(JSON.parse(fs.readFileSync(await file.path())),bundle)
  await page.click('#catalogue summary')
  await page.selectOption('#asset',id(1))
  await click('confirmHint')
  await load()
  assert.equal((await read()).map.classifications[id(1)],'Floor')
  await page.evaluate(()=>localStorage.clear())
  await load()
  await upload(bundle.diagnostics)
  assert.equal((await read()).readiness.walked,2)
  // Simulate the board mask dropping the left perimeter image after a step.
  const edge=structuredClone(bundle.diagnostics)
  for (const sample of edge.samples) {
    const img=sample.items[0]
    sample.items.push({...img,id:id(99),node:999,xy:[210,150]})
    if (sample.mapping.center[0]===364) sample.items.shift()
    else img.xy=[30,150]
  }
  await upload(edge)
  assert(!(await read()).map.objects.some(o=>o.x===359 && o.changed))
  await page.evaluate(()=>localStorage.clear())
  await load()
  await upload(bundle.diagnostics)
  await upload(bundle)
  assert.deepEqual(hints(await read()),hints(bundle))
  const diagonal=structuredClone(bundle.diagnostics)
  for (const sample of diagonal.samples) if (sample.mapping.center?.[0]===364) {
    sample.mapping.center=[364,436]
    sample.layout.readout=[364,436]
    sample.layout.offset[1]+=30
  }
  await page.evaluate(()=>localStorage.clear())
  await load()
  await upload(diagonal)
  const diag=await read()
  assert.equal(diag.evidence.motion.diagonals.length,1)
  assert.equal(diag.evidence.motion.steps,0)
  assert.equal(diag.readiness.walked,0)
  assert.deepEqual(diag.map.positions,[[363,435],[364,436]])
  const repeat={...fixture,objects:[10,11,12,13,14].map(x=>object(1,x,10,{changed:x===14,views:4})),
    stalled:[]}
  repeat.objects.push(object(5,33,33,{coVisible:true,stackIds:[id(5),id(6)]}),object(6,33,33,{coVisible:true,stackIds:[id(5),id(6)]}))
  await upload(repeat)
  const weighted=await read()
  assert.equal(hints(weighted).find(h=>h.id===id(1)).suggestion,'Floor')
  assert(weighted.evidence.layeredAnchors.some(([x,y])=>x===33 && y===33))
  assert.deepEqual(weighted.publication.candidateTiles,[])
  assert.deepEqual(errors,[])
  console.log('Learning, no-motion hints, walkability, approvals, diagnostic replay and combined export passed')
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
