import patterns from './terrain.json' with {type:'json'}
import {validate} from '../public/schema.js'

const kinds={Corridor:1,Wall:2,Obstacle:4,Step:8,Visit:16}
const key=(x,y)=>y*1024+x

// Derive from the full set, never the arrival order. Later conflicting evidence
// withdraws an automatic cell without touching the reviewed GitHub document.
export function derive(map,rows) {
  const known=new Map(map.tiles.map(t=>[key(t[0],t[1]),t]))
  const seen=new Map()
  for(const {x,y,fingerprint,width:w,height:h,kind} of rows) {
    if(x<0 || x+w>1001 || y>500 || y-h< -500) continue
    const rule=patterns[fingerprint]
    let bit
    if(!fingerprint && (kind==='Step'||kind==='Visit') && w===1 && h===1) bit=kinds[kind]
    else {
      if(!rule || rule[0]!==w || rule[1]!==h) continue
      bit=kind==='Unclassified'||kind===rule[2]?kinds[rule[2]]:32
    }
    for(let i=0;i<w;i++) for(let j=0;j<h;j++) {
      const id=key(x+i,y-j)
      seen.set(id,(seen.get(id)||0)|bit)
    }
  }
  const additions=new Map(),patch=[],frontier=[]
  for(const [id,bits] of seen) {
    const old=known.get(id)
    const step=Boolean(bits&8)
    if(bits&32) continue
    if(old) {
      if(old[7]==='verified'||old[7]==='conflict'||old[5]===false) continue
      if(step && (bits&7)===1 && ['corridor','unknown'].includes(old[2])) {
        const copy=old.slice()
        copy[2]='corridor'; copy[5]=true; copy[7]='verified'
        patch.push(copy)
      }
      continue
    }
    const shape=bits&7
    const type=shape===1?'corridor':shape===2?'wall':shape===4||shape===6?'obstacle':null
    if(!type || (type!=='corridor' && (bits&24))) continue
    const y=Math.floor(id/1024),x=id-y*1024
    additions.set(id,[x,y,type,null,0,step?true:null,[],step?'verified':'preliminary'])
    if([id-1,id+1,id-1024,id+1024].some(n=>known.has(n))) frontier.push(id)
  }
  // Hold disconnected islands until an observed edge joins them to the map.
  for(const id of frontier) {
    if(!additions.has(id)) continue
    patch.push(additions.get(id))
    additions.delete(id)
    for(const n of [id-1,id+1,id-1024,id+1024]) if(additions.has(n)) frontier.push(n)
  }
  return patch.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
}

export function applyPatch(map,patch) {
  if(!patch.length) return map
  const cells=new Map(map.tiles.map(t=>[key(t[0],t[1]),t]))
  for(const t of patch) cells.set(key(t[0],t[1]),t)
  map.tiles=[...cells.values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  return map
}

const stateSQL=`SELECT p.sha,p.updated,p.document,a.generation,a.applied,a.base_sha,
 a.revision,a.updated AS changed,a.tiles FROM publication p JOIN automatic_map a USING(slot) WHERE slot=1`

// A missed waitUntil must not require a viewer to open the site. Check only
// the two revision counters and baseline on idle scheduled runs.
export async function publishPending(db) {
  const dirty=await db.prepare(`SELECT 1 AS pending FROM publication p
    JOIN automatic_map a USING(slot) WHERE slot=1 AND
    (a.applied<>a.generation OR a.base_sha IS NOT p.sha)`).first()
  if(dirty) await publication(db)
}

export async function publication(db) {
  for(let tries=0;tries<3;tries++) {
    const state=await db.prepare(stateSQL).first()
    const {sha,updated,document,generation}=state
    if(!/^[a-f0-9]{40}$/.test(sha)) throw Error('Missing revision')
    const map=JSON.parse(document)
    if(state.base_sha===sha && state.applied===generation)
      return {sha,updated:state.changed,terrainRevision:state.revision,map:validate(applyPatch(map,JSON.parse(state.tiles)))}
    const {results}=await db.prepare('SELECT x,y,fingerprint,width,height,kind FROM observations').all()
    const patch=derive(map,results)
    validate(applyPatch(map,patch))
    const tiles=JSON.stringify(patch)
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(tiles))
    const terrainRevision=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
    const changed=state.base_sha===sha && state.revision===terrainRevision?state.changed:
      !state.base_sha && !patch.length?updated:new Date().toISOString()
    // A concurrent upload or a new reviewed baseline invalidates this calculation.
    const written=await db.prepare(`UPDATE automatic_map SET applied=?,base_sha=?,revision=?,updated=?,tiles=?
      WHERE slot=1 AND generation=? AND (SELECT sha FROM publication WHERE slot=1)=?
      AND (applied<>generation OR base_sha IS NOT ?) RETURNING applied`)
      .bind(generation,sha,terrainRevision,changed,tiles,generation,sha,sha).first()
    if(written) return {sha,updated:changed,terrainRevision,map}
  }
  throw Error('Map is changing')
}
