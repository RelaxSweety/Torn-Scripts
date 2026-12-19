const backup=require('./export.cjs')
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
  }
  await open()
  page.once('dialog',d=>d.accept())
  await page.click('#start')
  await page.getByText(/Awaiting approval/).waitFor()
  const code=(await page.textContent('#cloudStatus')).match(/[a-f0-9]{24}/)[0]
  await page.waitForTimeout(400)
  await page.click('#stop')
  assert.equal(received.length,0)
  execFileSync(process.env.WRANGLER,['d1','execute','christmas-town-labyrinth','--local','--command',
    "INSERT INTO devices(id) VALUES('"+code+"')"],{stdio:'ignore'})
  await open()
  await page.getByText(/Upload interrupted · HTTP 503/).waitFor()
  interrupted=false
  await open()
  await page.getByText(/D1 · 1 stored · 0 queued/).waitFor()
  assert.deepEqual(received,[[363,435,'',1,1,'Visit']])
  const bundle=await backup(page)
  assert.deepEqual(bundle.map.positions,[[363,435]])
  assert(!JSON.stringify(bundle).includes(code))
  assert.deepEqual(errors,[])
  console.log('Mobile recording, device approval, interrupted upload, reload and signed D1 sync passed')
}
;(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try {await run(b)} finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
