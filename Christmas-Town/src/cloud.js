import {publication,publishPending} from './automatic.js'

const encode=s=>new TextEncoder().encode(s)
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('')
const bytes=s=>Uint8Array.from(atob(s),v=>v.charCodeAt(0))
const labels=['Stable','Approach','Resisted','Withdrawn','Unclassified','Corridor','Wall','Obstacle','Floor','Water','Decoration','Entrance','Exit','Possible exit']
const coord=n=>Number.isInteger(n)&&Math.abs(n)<=100000
function valid(row) {
  if(!Array.isArray(row)||row.length!==6) return false
  const [x,y,id,w,h,label]=row
  if(label==='PortalEntry'||label==='PortalExit')
    return coord(x)&&coord(y)&&x>=0&&x<=1000&&y>=-499&&y<=500&&w===1&&h===1&&
      typeof id==='string'&&/^portal-[0-9a-f]{32}$/.test(id)
  return coord(x)&&coord(y)&&[w,h].every(n=>Number.isInteger(n)&&n>0&&n<=1000)&&
    (id==='' ? w===1&&h===1&&['Visit','Step'].includes(label) :
     typeof id==='string'&&/^img-[0-9a-f]{16}$/.test(id)&&labels.includes(label))
}

// Do not expose device identifiers, raw timestamps or movement history.
export function visibleLayers({recent,passages},now=Date.now()) {
  const cutoff=now/1000-86400
  const cells=[]
  for(const [x,y,added,verified] of recent) {
    if(added>cutoff) cells.push([x,y,'new'])
    else if(verified>cutoff) cells.push([x,y,'verified'])
  }
  return {recent:cells,passages}
}

export async function liveMap(db) {
  const {sha,updated,terrainRevision,map,layers}=await publication(db)
  const visible=visibleLayers(layers)
  const layerRevision=hex(await crypto.subtle.digest('SHA-256',encode(JSON.stringify(visible))))
  if(visible.recent.length) map.recent=visible.recent
  if(visible.passages.length) map.markers.passages=visible.passages
  const {points}=await db.prepare(`SELECT json_group_array(json_array(x,y)) points FROM
    (SELECT DISTINCT x,y FROM portal_events WHERE visible=1 ORDER BY x,y)`).first()
  const portals=map.markers.portals??[map.markers.start]
  const known=new Set(portals.map(p=>p.join()))
  for(const point of JSON.parse(points)) if(!known.has(point.join())) portals.push(point)
  map.markers.portals=portals
  return {sha,updated,terrainRevision,layerRevision,portals,base:'https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/'+sha+'/Christmas-Town/',map}
}

export async function ingest(request,env,headers,ctx) {
  const reply=(status,result={})=>Response.json(result,{status,headers})
  try {
    if(env.UPLOAD_LIMIT && !(await env.UPLOAD_LIMIT.limit({key:request.headers.get('CF-Connecting-IP')||'local'})).success) return reply(429)
    if(!/^application\/json\b/i.test(request.headers.get('Content-Type')||'')) return reply(415)
    const length=Number(request.headers.get('content-length'))
    if(length>16384) return reply(413)
    let rows,id
    try {
      const reader=request.body.getReader()
      let size=0
      const chunks=[]
      while(true) {
        const {value,done}=await reader.read()
        if(done) break
        size+=value.byteLength
        if(size>16384) {await reader.cancel();return reply(413)}
        chunks.push(value)
      }
      const {key,signature,message}=await new Response(new Blob(chunks)).json()
      const data=JSON.parse(message)
      if(data.scope!=='christmas-town-labyrinth/v1'||!Number.isSafeInteger(data.at)||Math.abs(Date.now()-data.at)>300000) return reply(400)
      rows=data.rows
      if(!Array.isArray(rows)||rows.length>80||!rows.every(valid)) return reply(400)
      const raw=bytes(key)
      const publicKey=await crypto.subtle.importKey('raw',raw,{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
      if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,bytes(signature),encode(message))) return reply(401)
      id=hex(await crypto.subtle.digest('SHA-256',raw)).slice(0,24)
    } catch {return reply(400)}
    const db=env.LABYRINTH
    if(!await db.prepare('SELECT 1 FROM devices WHERE id=? AND active=1').bind(id).first()) return reply(403)
    // Retries and replays are idempotent. No raw request or signature is stored.
    const events=rows.filter(row=>row[5]==='PortalEntry'||row[5]==='PortalExit')
    const terrain=rows.filter(row=>row[5]!=='PortalEntry'&&row[5]!=='PortalExit')
    if(events.length) await db.prepare(`INSERT OR IGNORE INTO portal_events(device,event_id,x,y,direction)
      SELECT ?,json_extract(value,'$[2]'),json_extract(value,'$[0]'),json_extract(value,'$[1]'),
      json_extract(value,'$[5]') FROM json_each(?)`).bind(id,JSON.stringify(events)).run()
    if(terrain.length) await db.prepare(`INSERT OR IGNORE INTO observations(device,x,y,fingerprint,width,height,kind)
      SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),
      json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]') FROM json_each(?)`)
      .bind(id,JSON.stringify(terrain)).run()
    // A read will finish the same work if the background task is interrupted.
    if(ctx && terrain.length) ctx.waitUntil(publishPending(db).catch(()=>console.warn('Terrain refresh deferred')))
    const {stored}=await db.prepare(`SELECT (SELECT count(*) FROM observations WHERE device=?)
      +(SELECT count(*) FROM portal_events WHERE device=?) AS stored`).bind(id,id).first()
    return reply(200,{accepted:rows.length,device:id,stored})
  } catch {return reply(503)}
}
