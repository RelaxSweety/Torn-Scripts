const fs=require('node:fs')
const assert=require('node:assert/strict')
module.exports=async page=>{
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#export')])
  const text=fs.readFileSync(await file.path(),'utf8')
  assert(!/secret|privateKey|cloud\.key|https:\/\//.test(text))
  return JSON.parse(text)
}
