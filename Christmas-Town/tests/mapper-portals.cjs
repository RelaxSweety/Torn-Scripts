const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const script=fs.readFileSync('userscripts/render-probe.user.js','utf8')
async function test(browser) {
  const page=await browser.newPage({viewport:{width:390,height:760},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(5000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
    if(r.request().resourceType()==='image'){
      const w=r.request().url().includes('wall.svg')?60:30
      return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="30"/>'})
    }
    return r.fulfill({contentType:'text/html',body:`<meta name="viewport" content="width=device-width">
    <style>img{position:absolute;top:1950px}</style>
    <div id="coords" style="width:330px">363,435</div>
    <div style="width:330px;height:330px;overflow:hidden;position:relative">
      <div id="board" style="position:absolute;left:-10740px;top:-1800px;width:30030px;height:30000px;z-index:200">
        <img style="left:10890px" src="/path.svg">
        <img style="left:11280px" src="/path.svg">
        <img style="left:10710px" src="/wall.svg">
        <img style="left:11520px" src="/path.svg?secret=1">
        <img style="left:10800px;top:1620px" src="/wall.svg">
        <img hidden style="left:10950px" src="/path.svg">
        <img style="left:10501px" src="/path.svg">
        <img style="left:-30px" src="/path.svg">
        <div style="position:absolute;left:11250px;top:1950px;width:30px;height:30px;background:url(/path.svg)"></div>
      </div>
      <img style="left:11490px" src="/path.svg">
    </div>`})
  })
  await page.goto('https://www.torn.com/page.php?sid=christmasTown')
  await page.evaluate(()=>{
    window.PDA_httpGet=async()=>({status:200,responseText:JSON.stringify({sha:'1'.repeat(40),map:{
      grid:{east:'+x',north:'+y'},version:1,tiles:[[1,1,'corridor',null,0,true,[],'verified']]}})})
  })
  // Force rollover on every later sample on a phone-sized screen.
  await page.addScriptTag({content:script.replace('sampleBudget=24000000','sampleBudget=1')})
  await page.click('#open')

  await page.click('#transfers summary')
  await page.click('#outside')
  const action=label=>page.evaluate(label=>{
    const button=document.createElement('button')
    button.textContent=label
    document.body.append(button)
    button.click()
    button.remove()
  },label)
  async function move(x,y) {
    await page.evaluate(([x,y])=>{
      document.querySelector('#coords').textContent=x+','+y
      Object.assign(document.querySelector('#board').style,{left:(5-x)*30+'px',top:(y-495)*30+'px'})
    },[x,y])
    await page.waitForTimeout(400)
  }
  await move(364,435)
  await action('Enter the Labyrinth')
  await move(370,436)
  await action('Exit Labyrinth')
  await action('Cancel')
  await move(375,436)
  await move(376,436)
  await action('Use portal')
  await move(364,435)
  await move(363,435)
  await action('Enter Labyrinth')
  await move(376,436)
  await page.click('#open')
  await page.click('#stop')
  await page.click('#viewBundle')
  const bundle=JSON.parse(await page.locator('textarea').inputValue())
  assert.deepEqual(bundle.map.portals.map(p=>[p.direction,p.at]),[
    ['PortalEntry',[370,436]],['PortalExit',[376,436]],['PortalEntry',[376,436]]])
  assert.equal(new Set(bundle.map.portals.map(p=>p.id)).size,3)
  assert.deepEqual(bundle.map.positions,[[370,436],[375,436],[376,436]])
  assert(bundle.diagnostics.adaptive.droppedSamples>0)
  assert.equal(bundle.diagnostics.samples.length,1)
  assert.equal(await page.textContent('#start'),'Resume recording')
  assert(await page.isEnabled('#start'))
  await page.click('#start')
  await move(377,436)
  await page.click('#open')
  assert(await page.isEnabled('#stop'))
  await page.click('#stop')
  await page.click('#viewBundle')
  const resumed=JSON.parse(await page.locator('textarea').inputValue())
  assert.deepEqual(resumed.map.positions,[...bundle.map.positions,[377,436]])
  assert.equal(resumed.map.portals.length,3)
  assert(resumed.diagnostics.adaptive.droppedSamples>bundle.diagnostics.adaptive.droppedSamples)
  await page.click('#clear')
  assert.equal(await page.textContent('#start'),'Start recording')
  assert(await page.isHidden('#retention'))
  assert.deepEqual(errors,[])
  console.log('Entry landing, exit origin, cancelled prompts, outside isolation and repeat crossings passed')
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try{await test(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
