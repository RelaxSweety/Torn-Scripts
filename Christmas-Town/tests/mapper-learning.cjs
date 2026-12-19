const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const backup=require('./export.cjs')
const script=fs.readFileSync('userscripts/render-probe.user.js','utf8')
;(async()=>{
  const {derive}=await import('../src/automatic.js')
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try{
    const p=await b.newPage({viewport:{width:375,height:740},isMobile:true,hasTouch:true})
    p.setDefaultTimeout(6000)
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>r.request().resourceType()==='image'?
      r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"/>'}):
      r.fulfill({contentType:'text/html',body:`<meta name="viewport" content="width=device-width">
      <div id="pos" style="width:330px">363,435</div>
      <div style="width:330px;height:330px;position:relative;overflow:hidden">
      <div id="board" style="position:absolute;left:-10740px;top:-1800px;width:30030px;height:30000px;z-index:200">
      ${Array.from({length:8},(_,i)=>'<img style="position:absolute;left:'+(10890+i*30)+'px;top:1950px" src="/snow.svg?secret=1">').join('')}
      </div></div>`}))
    await p.goto('https://www.torn.com/page.php?sid=christmasTown')
    await p.evaluate(()=>{
      window.rows=[]
      window.PDA_httpPost=async(url,headers,body)=>{
        const {key,message}=JSON.parse(body)
        const hash=await crypto.subtle.digest('SHA-256',Uint8Array.from(atob(key),c=>c.charCodeAt(0)))
        const device=[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('').slice(0,24)
        const {rows}=JSON.parse(message)
        window.rows.push(...rows)
        return {status:200,responseText:JSON.stringify({device,accepted:rows.length,stored:window.rows.length})}
      }
    })
    await p.addScriptTag({content:script})
    assert.deepEqual(await p.locator('button:visible').allTextContents(),['Record','Export JSON'])
    p.once('dialog',d=>d.accept())
    await p.click('#start')
    await p.waitForSelector('#stop')
    assert.deepEqual(await p.locator('button:visible').allTextContents(),['Stop recording'])
    for(let x=364;x<=367;x++){
      await p.waitForTimeout(320)
      await p.evaluate(x=>{
        document.querySelector('#pos').textContent=x+',435'
        document.querySelector('#board').style.left=(5-x)*30+'px'
      },x)
    }
    await p.waitForTimeout(400)
    await p.click('#stop')
    await p.waitForFunction(()=>window.rows.some(r=>r[5]==='Approach'))
    const rows=(await p.evaluate(()=>window.rows)).map(([x,y,fingerprint,width,height,kind])=>({x,y,fingerprint,width,height,kind}))
    const tiles=derive({tiles:[[362,435,'corridor',null,0,true,[],'verified']]},rows)
    assert.equal(tiles.length,8)
    assert.equal(tiles.filter(t=>t[7]==='verified').length,5)
    assert.equal((await backup(p)).map.objects.length,8)
    assert.deepEqual(errors,[])
    console.log('New floor learned from recorded movement, including three unwalked cells')
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
