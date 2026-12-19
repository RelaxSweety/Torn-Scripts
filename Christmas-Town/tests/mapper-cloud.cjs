// This test requires an isolated local Wrangler instance with the schema installed.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {execFileSync}=require('node:child_process')
const script=fs.readFileSync('userscripts/render-probe.user.js','utf8')
const site='http://127.0.0.1:8794'
async function run(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(9000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  let interrupted=true,received=[]
  await page.exposeFunction('sendLocal',async(body,headers)=>{
    assert.deepEqual(headers,{'Content-Type':'application/json'})
    assert.equal(typeof body,'string')
    const {rows}=JSON.parse(JSON.parse(body).message)
    assert(!/https:|secret|samples|movement|token/.test(body))
    if(rows.length && interrupted) return {status:503}
    const response=await fetch(site+'/observations',{method:'POST',headers,body})
    if(response.ok) received.push(...rows)
    return {status:response.status,responseText:await response.text()}
  })
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:`
    <meta name="viewport" content="width=device-width">
    <div style="width:330px">363,435</div>
    <div style="position:relative;overflow:hidden;width:330px;height:330px">
      <div style="position:absolute;left:-10740px;top:-1800px;width:30030px;height:30000px;z-index:200">
      <img style="position:absolute;left:10800px;top:1950px;width:30px;height:30px" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='30' height='30'/%3E">
      </div>
    </div>`}))
  async function open(){
    await page.goto('https://www.torn.com/page.php?sid=christmasTown')
    await page.evaluate(()=>{
      // Torn PDA userscripts/TornPDA_API.js passes headers before body.
      window.PDA_httpPost=(url,headers,body)=>{
        if(url!=='https://christmas-town-map.tuserver.workers.dev/observations' ||
            headers?.['Content-Type']!=='application/json'||typeof body!=='string') throw Error('PDA POST contract')
        return window.sendLocal(body,headers)
      }
      window.PDA_httpGet=async()=>({status:503})
    })
    await page.addScriptTag({content:script})
    await page.click('#open')
    await page.click('#cloud summary')
  }
  await open()
  await page.click('#cloudToggle')
  await page.getByText(/Awaiting owner approval/).waitFor()
  const code=await page.textContent('#deviceCode')
  assert.match(code,/^[0-9a-f]{24}$/)
  await page.click('#start')
  await page.waitForTimeout(500)
  if(!await page.isVisible('#stop')) await page.click('#open')
  await page.click('#stop')
  await page.click('#cloudSend')
  await page.getByText(/1 queued/).waitFor()
  assert.equal(received.length,0)
  execFileSync(process.env.WRANGLER,['d1','execute','christmas-town-labyrinth','--local','--command',
    "INSERT INTO devices(id) VALUES('"+code+"')"],{stdio:'ignore'})
  await page.click('#cloudSend')
  await page.getByText(/Upload interrupted · HTTP 503/).waitFor()
  interrupted=false
  await open()
  await page.getByText(/D1 confirms 1 record from this device · 0 queued/).waitFor()
  await page.evaluate(()=>{
    window.PDA_httpGet=async()=>({status:200,responseText:JSON.stringify({
      sha:'a'.repeat(40),terrainRevision:'c'.repeat(64),
      map:{version:1,grid:{north:'+y',east:'+x'},tiles:[[363,435,'corridor',null,0,true,[],'verified']]}
    })})
  })
  await page.getByText(/Live D1 map .*1 verified .*cccccccc/).first().waitFor()
  assert.equal(await page.textContent('#deviceCode'),code)
  assert.deepEqual(received,[[363,435,'',1,1,'Visit']])
  await page.evaluate(()=>{
    const key='ct.labyrinth.observations.v4'
    const data=JSON.parse(localStorage.getItem(key))
    data.positions.push(...Array.from({length:83},(_,i)=>(i+1)+',450'))
    data.objects=[1,2].map(views=>({x:views,y:455,w:1,h:1,id:'img-abcdef0123456789',views,transform:'none'}))
    localStorage.setItem(key,JSON.stringify(data))
  })
  await open()
  await page.getByText(/D1 confirms 1 record from this device · 0 queued/).waitFor()
  await page.click('#cloudHistory')
  assert.match(await page.textContent('#cloudDetails'),/85 eligible records/)
  await page.click('#cloudCancel')
  assert.equal(received.length,1)
  await page.click('#cloudHistory')
  await page.click('#cloudConfirm')
  await page.getByText(/D1 confirms 85 records from this device · 0 queued/).waitFor()
  assert.equal(received.length,86) // existing visit deduplicated by D1
  await page.evaluate(()=>document.querySelector('body > div').textContent='')
  await page.click('#start')
  await page.waitForTimeout(350)
  if(!await page.isVisible('#stop')) await page.click('#open')
  await page.click('#stop')
  assert.match(await page.textContent('#summary'),/coordinate bar above the maze/)
  await page.click('#cloudToggle')
  await page.getByText(/Paused/).waitFor()
  assert.deepEqual(errors,[])
  console.log('Mobile recording, device approval, interrupted upload, reload and signed D1 sync passed')
}
;(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {await run(b)} finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
