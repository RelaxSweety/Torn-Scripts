const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const fs=require('node:fs')
const script=fs.readFileSync('userscripts/render-probe.user.js','utf8')
const map=JSON.parse(fs.readFileSync('data/map.json'))
const sha='1'.repeat(40)
const fixture=process.env.MAPPER_EXPORT?JSON.parse(fs.readFileSync(process.env.MAPPER_EXPORT)):{
  format:'ct-labyrinth-observations/4',grid:{north:'+y',east:'+x',anchor:'top left'},
  positions:[[364,445]],objects:[{x:365,y:446,w:2,h:1,id:'img-abcdef0123456789',transform:'none none none'}]
}
async function run(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',
    headers:{'content-security-policy':"connect-src 'self'"},body:'<meta name="viewport" content="width=device-width"><body>Labyrinth</body>'}))
  await page.goto('https://www.torn.com/page.php?sid=christmasTown')
  await page.addScriptTag({content:script})
  await page.click('#open')
  const refresh=async()=>{
    await page.click('#refresh')
    await page.waitForFunction(()=>!document.getElementById('ct-render-probe').shadowRoot.getElementById('refresh').disabled)
  }
  const local=async()=>{
    await page.click('#viewMap')
    return JSON.parse(await page.locator('textarea').inputValue())
  }
  const upload=data=>page.setInputFiles('#file',{name:'map.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
  await page.getByText('Import observations').click()
  await upload(fixture)
  await page.waitForFunction(()=>!document.getElementById('ct-render-probe').shadowRoot.getElementById('viewMap').disabled)
  const first=await local()
  assert.equal(first.positions.length,fixture.positions.length)
  assert.equal(first.objects.length,fixture.objects.length)
  await upload(first)
  await page.getByText('Added 0 positions and 0 objects.').waitFor()
  await upload({...fixture,positions:[[0,0]],objects:[{x:'wrong'}]})
  await page.getByText('Import rejected.',{exact:false}).waitFor()
  assert.deepEqual((await local()).positions,first.positions)
  await refresh()
  assert.equal((await local()).network.state,'offline')
  await page.evaluate(({sha,map})=>{
    window.PDA_httpGet=async url=>({status:200,responseText:JSON.stringify(url.includes('workers.dev')?{sha,map}:url.includes('api.github.com')?[{sha}]:map)})
  },{sha,map})
  await refresh()
  const pda=await local()
  assert.equal(pda.publishedRevision,sha)
  assert(pda.network.attempts.every(a=>a.transport==='PDA'))
  await page.evaluate(({sha,map})=>{
    delete window.PDA_httpGet
    window.GM_xmlhttpRequest=options=>{
      if(!options.anonymous || options.method!=='GET') throw Error()
      const fallback=options.url.includes('workers.dev')
      options.onload({status:fallback?200:429,responseText:fallback?JSON.stringify({sha,map}):'PRIVATE'})
    }
  },{sha,map})
  await refresh()
  const worker=await local()
  assert.equal(worker.network.source,'Worker')
  assert.equal(worker.network.attempts[0].status,200)
  assert(!JSON.stringify(worker.network).includes('PRIVATE'))
  await page.evaluate(({sha,map})=>{
    delete window.GM_xmlhttpRequest
    window.GM={xmlHttpRequest:async({url})=>url.includes('raw.githubusercontent.com')?
      {status:503}:{status:200,responseText:JSON.stringify(url.includes('workers.dev')?{sha:'invalid',map}:[{sha}])}}
  },{sha,map})
  await refresh()
  const stale=await local()
  assert.equal(stale.network.state,'stale')
  assert.equal(stale.publishedRevision,null)
  assert.equal(stale.network.lastGood.sha,sha)
  assert(stale.network.attempts.some(a=>a.result==='invalid response'))
  const terrainRevision='b'.repeat(64)
  await page.evaluate(({sha,map,terrainRevision})=>{
    window.PDA_httpGet=async()=>({status:200,responseText:JSON.stringify({sha,map,terrainRevision})})
  },{sha,map,terrainRevision})
  await refresh()
  assert.equal((await local()).terrainRevision,terrainRevision)
  assert.match(await page.textContent('#mapStatus'),/Live D1 map .*verified .*bbbbbbbb/)
  await page.evaluate(()=>{ window.PDA_httpGet=async()=>({status:503}) })
  await refresh()
  const cached=await local()
  assert.equal(cached.network.lastGood.terrainRevision,terrainRevision)
  assert.equal(cached.network.state,'stale')
  assert.match(await page.textContent('#mapStatus'),/cached cells/)
  assert.deepEqual(errors,[])
  console.log('CSP, PDA, GM, Worker, stale cache, invalid revision and imports passed',first.positions.length,first.objects.length)
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
