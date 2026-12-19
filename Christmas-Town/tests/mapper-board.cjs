const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
// Use fixture resource paths for two known 30px terrain patterns.
function id(path) {
  let hash=14695981039346656037n
  for (const ch of 'https://www.torn.com/'+path)
    hash=BigInt.asUintN(64,(hash ^ BigInt(ch.codePointAt(0)))*1099511628211n)
  return 'img-'+hash.toString(16).padStart(16,'0')
}
const script=fs.readFileSync('userscripts/render-probe.user.js','utf8')
  .replace('img-924158ad1ba982ae',id('path.svg'))
  .replace('img-7ea41fcf7f7c29a7',id('wall.svg'))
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
    <div style="width:330px">363,435</div>
    <div style="width:330px;height:330px;overflow:hidden;position:relative">
      <div style="position:absolute;left:-10740px;top:-1800px;width:30030px;height:30000px;z-index:200">
        <img style="left:10890px" src="/path.svg">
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
  await page.addScriptTag({content:script})
  await page.click('#open')
  // Simulate the PDA panel covering the coordinate strip.
  await page.evaluate(()=>{
    const cover=document.createElement('div')
    cover.style.cssText='position:fixed;inset:0 0 auto;height:32px;background:black'
    const host=document.querySelector('#ct-render-probe')
    host.shadowRoot.append(cover)
    if(document.elementFromPoint(50,16)!==host) throw Error('Strip is not covered')
  })
  await page.click('#start')
  await page.waitForTimeout(450)
  assert.match(await page.locator('#status').textContent(),/Coordinate candidate 363, 435/)
  await page.click('#open')
  await page.click('#stop')
  await page.click('#viewBundle')
  const bundle=JSON.parse(await page.locator('textarea').inputValue())
  const cells=bundle.publication.candidateTiles.map(t=>t.slice(0,3)).sort()
  assert.deepEqual(cells,[[357,435,'wall'],[358,435,'wall'],[360,446,'wall'],[361,446,'wall'],
    [363,435,'corridor'],[375,435,'corridor'],[384,435,'corridor']].sort())
  assert.deepEqual(bundle.map.positions,[[363,435]])
  assert.equal(bundle.map.objects.length,5)
  assert(!JSON.stringify(bundle).includes('secret'))
  await page.click('#clear')
  await page.click('#start')
  await page.waitForTimeout(350)
  await page.evaluate(()=>{
    const board=document.querySelector('img').parentElement
    board.style.left='-10755px'
    const path=board.querySelector('img').cloneNode()
    path.style.left='12000px'
    board.append(path)
  })
  await page.waitForTimeout(550)
  await page.click('#open')
  await page.click('#stop')
  await page.click('#viewBundle')
  const moving=JSON.parse(await page.locator('textarea').inputValue())
  assert(moving.map.objects.some(o=>o.x===400&&o.y===435))
  assert.deepEqual(moving.map.positions,[[363,435]])
  assert.deepEqual(errors,[])
  console.log('Board edges, buffered images and CSS, multi-cell walls, off-grid and unrelated exclusions passed')
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  try{await test(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
