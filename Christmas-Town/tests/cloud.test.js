import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import worker from '../src/worker.js'

test('signed evidence, duplicate retries, review, publication isolation and revocation',async()=>{
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync('src/schema.sql','utf8'))
  const raw=readFileSync('data/map.json','utf8')
  const sha='a'.repeat(40)
  db.prepare('INSERT INTO publication VALUES (1,?,?,?)').run(sha,'2026-12-19',raw)
  const env={LABYRINTH:{prepare(sql){
    const st=db.prepare(sql)
    return {all:()=>({results:st.all()}),first:()=>st.get(),bind:(...args)=>({first:()=>st.get(...args),run:()=>st.run(...args)})}
  }}}
  const base='https://test/'
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
  const rawKey=await crypto.subtle.exportKey('raw',keys.publicKey)
  const device=Buffer.from(await crypto.subtle.digest('SHA-256',rawKey)).toString('hex').slice(0,24)
  const key=Buffer.from(rawKey).toString('base64')
  const data=[[990,990,'',1,1,'Visit'],[990,990,'img-abcdeffedcba1234',1,1,'Wall']]
  async function signed(rows,at=Date.now()){
    const message=JSON.stringify({scope:'christmas-town-labyrinth/v1',at,rows})
    const signature=Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(message))).toString('base64')
    return {message,signature,key}
  }
  async function send(payload){
    const body=JSON.stringify(payload)
    return (await worker.fetch(new Request(base+'observations',{method:'POST',headers:{'content-type':'application/json','content-length':String(body.length)},body}),env)).status
  }
  const batch=await signed(data)
  assert.equal(await send(batch),403)
  db.prepare('INSERT INTO devices(id) VALUES(?)').run(device)
  assert.equal(await send({...batch,message:batch.message.replace('990','991')}),401)
  assert.equal(await send(await signed(data,0)),400)
  assert.equal(await send(await signed([[1,2,'',1,1,'Player']])),400)
  assert.equal(await send(await signed(Array(81).fill(data[0]))),400)
  assert.equal(await send(batch),200)
  assert.equal(await send(batch),200)
  assert.equal(db.prepare('SELECT count(*) n FROM observations').get().n,2)
  assert.equal(db.prepare('SELECT assessment FROM review').get().assessment,'conflict')
  assert.equal(db.prepare('SELECT evidence FROM fingerprints').get().evidence,1)
  const get=async path=>(await worker.fetch(new Request(base+path),env)).json()
  const {map,...meta}=await get('map.json')
  assert.deepEqual(map,JSON.parse(raw))
  assert.deepEqual(meta,await get('revision'))
  assert.equal(meta.sha,sha)
  const events=['PortalEntry','PortalExit'].map((d,i)=>[400,450,'portal-'+String(i).repeat(32),1,1,d])
  assert.equal(await send(await signed([[1001,...events[0].slice(1)]])),400)
  assert.equal(await send(await signed([[400,450,'',1,1,'PortalEntry']])),400)
  const upload=await signed(events)
  assert.equal(await send(upload),200)
  assert.equal(await send(upload),200)
  assert.equal(db.prepare('SELECT count(*) n FROM portal_events').get().n,2)
  const live=await get('map.json')
  map.markers.portals.push([400,450])
  assert.deepEqual(live.map,map)
  assert.deepEqual(await get('revision'),{...meta,portals:map.markers.portals})
  assert(!JSON.stringify(live).includes('portal-'))
  db.exec('UPDATE portal_events SET visible=0')
  assert.deepEqual(await get('revision'),meta)
  const floor='img-924158ad1ba982ae',wall='img-7ea41fcf7f7c29a7'
  const x=Math.max(...map.tiles.map(t=>t[0]))+1
  const y=map.tiles.find(t=>t[0]===x-1)[1]
  const patch=await signed([[x,y,floor,1,1,'Corridor'],[x,y,'',1,1,'Step'],[x+1,y,wall,2,1,'Wall']])
  assert.equal(await send(patch),200)
  // Recover an upload whose background task never ran, without a viewer.
  const state=()=>db.prepare('SELECT generation,applied,revision FROM automatic_map').get()
  assert.notEqual(state().generation,state().applied)
  await worker.scheduled({},env)
  const recovered=state()
  assert.equal(recovered.generation,recovered.applied)
  assert.notEqual(recovered.revision,meta.terrainRevision)
  await worker.scheduled({},env)
  assert.deepEqual(state(),recovered)
  const expanded=await get('map.json')
  assert.equal(expanded.sha,sha)
  assert.notEqual(expanded.terrainRevision,meta.terrainRevision)
  assert.equal(expanded.map.tiles.length,map.tiles.length+3)
  assert.deepEqual(expanded.map.tiles.slice(-3),[
    [x,y,'corridor',null,0,true,[],'verified'],
    [x+1,y,'wall',null,0,null,[],'preliminary'],[x+2,y,'wall',null,0,null,[],'preliminary']])
  assert.deepEqual(expanded.map.recent,[[x,y,'new'],[x+1,y,'new'],[x+2,y,'new']])
  assert(!JSON.stringify(expanded).includes(floor))
  assert.equal(await send(patch),200)
  assert.deepEqual(await get('map.json'),expanded)
  assert.equal(await send(await signed([[x,y,wall,2,1,'Wall']])),200)
  assert.deepEqual((await get('map.json')).map,JSON.parse(raw))
  db.exec('UPDATE devices SET active=0')
  assert.equal(await send(batch),403)
  db.close()
})
