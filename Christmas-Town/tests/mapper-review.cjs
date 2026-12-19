const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const script=fs.readFileSync('userscripts/render-probe.user.js','utf8')
const object=(n,x,y,w=1,h=1)=>({id:'img-'+String(n).padStart(16,'0'),x,y,w,h,transform:'none none none',
  layer:{order:n,z:'auto',parentZ:'auto'}})
const observations=process.env.MAPPER_EXPORT?JSON.parse(fs.readFileSync(process.env.MAPPER_EXPORT)):{
  format:'ct-labyrinth-observations/4',grid:{east:'+x',north:'+y',anchor:'top left'},
  positions:[[100,100]],objects:[object(1,380,461,3,4),object(2,380,462,3,4),
    object(3,381,461),object(4,381,461),object(5,381,461)]
}
const suffix=[object(91,901,200),object(91,902,200),object(92,903,200),object(93,904,200),object(94,904,200)]
const sha='a'.repeat(40)
async function run(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(5000)
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><body>Labyrinth</body>'}))
  await page.goto('https://www.torn.com/page.php?sid=christmasTown')
  const click=id=>page.click('#'+id)
  const read=async id=>{await click(id);return JSON.parse(await page.locator('textarea').inputValue())}
  const choose=(id,value)=>page.selectOption('#'+id,value)
  const load=async()=>{
    await page.addScriptTag({content:script})
    await click('open')
  }
  const upload=async data=>{
    await page.getByText('Import observations').click()
    await page.setInputFiles('#file',{name:'map.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
    await page.getByText('Added ',{exact:false}).waitFor()
  }
  await load()
  await upload({...observations,objects:observations.objects.concat(suffix),positions:[...observations.positions,[903,200]]})
  await page.click('#catalogue summary')
  await choose('filter','multi')
  await page.waitForSelector('#cards button')
  const large=observations.objects.find(o=>o.x===380 && o.y===461 && o.w===3)
  assert(large)
  await page.click('#cards [data-asset="'+large.id+'"]')
  assert.equal(await page.locator('#footprint button').count(),12)
  await page.click('#footprint [data-at="381,461"]')
  assert.equal(await page.locator('#stack button').count(),5)
  await page.click('#stack button >> nth=1')
  assert.match(await page.textContent('#stackInfo'),/381,461/)
  await choose('asset',large.id)
  await choose('override','Decoration')
  await choose('asset',suffix[0].id)
  await choose('kind','Wall')
  await choose('override','Player')
  await choose('asset',suffix[2].id)
  await choose('override','Obstacle')
  await choose('asset',suffix[3].id)
  await choose('kind','Wall')
  await choose('asset',suffix[4].id)
  await choose('kind','Corridor')
  const backup=await read('viewMap')
  assert.equal(backup.temporaryObjects.length,1)
  assert.equal(backup.temporaryObjects[0].x,901)
  assert(backup.objects.some(o=>o.x===902 && !o.override))
  await page.click('#publication summary')
  const offline=await read('viewReview')
  assert.equal(offline.candidateTiles.length,0)
  assert(offline.review.some(i=>i.at[0]===903 && i.reasons.some(s=>s.includes('Visited'))))
  assert(offline.review.some(i=>i.at[0]===904 && i.reasons.some(s=>s.includes('Conflicting'))))
  assert(!offline.observations.some(o=>o.x===901))
  assert(!offline.observations.some(o=>o.kind==='Unclassified'))
  assert(offline.review.some(i=>i.at[0]===380 && i.reasons.some(s=>s.includes('Multi-cell'))))
  await page.evaluate(sha=>{
    window.PDA_httpGet=async url=>({status:200,responseText:JSON.stringify(url.includes('api.github.com')?[{sha}]:
      {grid:{east:'+x',north:'+y'},version:1,tiles:[[903,200,'corridor',null,0,true,[],'verified']]})})
  },sha)
  await click('refresh')
  await page.waitForFunction(()=>!document.querySelector('#ct-render-probe').shadowRoot.getElementById('refresh').disabled)
  const report=await read('viewReview')
  assert.equal(report.baseRevision,sha)
  assert.deepEqual(report.candidateTiles,[[902,200,'wall',null,0,false,[],'preliminary']])
  assert(report.review.some(i=>i.at[0]===903 && i.reasons.some(s=>s.includes('published terrain'))))
  const [download]=await Promise.all([page.waitForEvent('download'),click('saveReview')])
  assert.deepEqual(JSON.parse(fs.readFileSync(await download.path())),report)
  await page.reload()
  await load()
  assert.equal((await read('viewMap')).temporaryObjects.length,1)
  await page.click('#catalogue summary')
  await choose('asset',suffix[0].id)
  await choose('override','')
  assert.equal((await read('viewMap')).temporaryObjects.length,0)
  await page.evaluate(()=>localStorage.clear())
  await page.reload()
  await load()
  await upload(backup)
  assert.deepEqual((await read('viewMap')).temporaryObjects,backup.temporaryObjects)
  assert.deepEqual(errors,[])
  console.log('Review, classification, footprint, layers, conflicts and export passed with',observations.objects.length,'source objects')
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
