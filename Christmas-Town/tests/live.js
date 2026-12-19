import worker from '../src/worker.js'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'

const site=process.env.LIVE_SITE
const expected=execFileSync('git',['log','-1','--format=%H','--','data/map.json'],{encoding:'utf8'}).trim()
async function get(path) {
  const start=performance.now()
  const request=new Request(new URL(path,site || 'https://local'),{cache:'no-store'})
  const response=site?await fetch(request,{redirect:'error'}):await worker.fetch(request,{})
  assert.equal(response.status,200)
  assert.match(response.headers.get('cache-control')||'',/no-store/)
  const result=await response.json()
  console.log(site?'Public':'Local',path,result.sha,Math.round(performance.now()-start),'ms')
  assert.equal(result.sha,expected)
  assert.equal(result.base,'https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/'+expected+'/Christmas-Town/')
  return result
}
const {map,...revision}=await get('/map.json')
const base=JSON.parse(readFileSync('data/map.json'))
assert.deepEqual(map.markers.portals.slice(0,base.markers.portals.length),base.markers.portals)
if(revision.portals) base.markers.portals=revision.portals
if(site) {
  assert.match(revision.terrainRevision,/^[a-f0-9]{64}$/)
  const live=new Map(map.tiles.map(t=>[t.slice(0,2).join(),t]))
  for(const t of base.tiles) {
    const current=live.get(t.slice(0,2).join())
    assert(current)
    if(t[7]==='verified'||t[7]==='conflict') assert.deepEqual(current,t)
  }
} else assert.deepEqual(map,base)
assert.deepEqual(await get('/revision'),revision)
