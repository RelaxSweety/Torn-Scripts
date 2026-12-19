import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {validate} from '../public/schema.js'
import worker from '../src/worker.js'
const data=JSON.parse(readFileSync('data/map.json'))
test('canonical data, legacy coordinates and classifications agree',()=>{
  validate(data)
  const legacy=JSON.parse(execFileSync('python',['src/map.py','import','maze.svg']))
  const simplified=m=>m.tiles.map(t=>t.slice(0,3)).sort()
  assert.deepEqual(simplified(legacy),simplified(data))
  assert.deepEqual(legacy.markers,data.markers)
})
test('reject duplicates, undeclared graphics, unrecorded disputes',()=>{
  const m=structuredClone(data)
  m.tiles.push(m.tiles[0])
  assert.throws(()=>validate(m))
  m.tiles.pop()
  m.tiles[0][3]='missing'
  assert.throws(()=>validate(m))
  m.tiles[0][3]=null
  m.tiles[0][7]='conflict'
  assert.throws(()=>validate(m))
  m.conflicts.push({at:m.tiles[0].slice(0,2),observations:['wall','corridor']})
  validate(m)
})
test('coalesce reads, recheck head, pin files, handle expansion and outage',async t=>{
  let sha='a'.repeat(40),map=data,down=false
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push(url)
    assert.equal(opts.cache,'no-store')
    if(down) return new Response(null,{status:429})
    if(url.includes('api.github.com')) return Response.json([{sha,commit:{committer:{date:'2026-01-01'}}}])
    assert.ok(url.endsWith('/'+sha+'/Christmas-Town/data/map.json'))
    assert.equal(opts.headers.Authorization,undefined)
    return Response.json(map)
  })
  const get=(path='map.json',env={GITHUB_READ_TOKEN:'test'})=>worker.fetch(new Request('https://test/'+path),env)
  const [a,b]=await Promise.all([get(),get('revision')])
  assert.equal(calls.length,2)
  for(const r of [a,b]){
    assert.equal(r.headers.get('cache-control'),'no-store, no-cache, must-revalidate, max-age=0')
    for(const name of ['cdn-cache-control','cloudflare-cdn-cache-control']) assert.equal(r.headers.get(name),'no-store')
    assert.equal((await r.json()).sha,sha)
  }
  await get()
  assert.equal(calls.length,3)
  sha='b'.repeat(40)
  map=structuredClone(data)
  for(const x of [-10000,10000]) for(const y of [-10000,10000]) map.tiles.push([x,y,...data.tiles[0].slice(2)])
  const next=await (await get()).json()
  assert.equal(next.sha,sha)
  assert.equal(next.map.tiles.length,data.tiles.length+4)
  assert.equal((await get('revision',{REFRESH_LIMIT:{limit:()=>({success:false})}})).status,429)
  down=true
  assert.equal((await get()).status,503)
  assert.equal((await get()).status,503)
  assert.equal(calls.length,6)
})
test('tile files are PNGs on one square grid',()=>{
  let dimension
  for(const file of Object.values(data.assets)){
    const png=readFileSync('assets/tiles/'+file)
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
    dimension??=png.readUInt32BE(16)
    assert(dimension>0)
    assert.equal(png.readUInt32BE(16),dimension)
    assert.equal(png.readUInt32BE(20),dimension)
  }
})

test('bundled map works independently of the live refresh limit',async()=>{
  const response=await worker.fetch(new Request('https://test/snapshot.json'),{REFRESH_LIMIT:{limit:()=>({success:false})}})
  assert.equal(response.status,200)
  assert.match(response.headers.get('cache-control'),/no-store/)
  assert.deepEqual(await response.json(),data)
})
