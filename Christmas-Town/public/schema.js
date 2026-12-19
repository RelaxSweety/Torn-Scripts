export function validate(map) {
  const check = ok => { if (!ok) throw Error('Invalid map') }
  const seen = new Map()
  const turns = [0,90,180,270]
  const coord = a => a.length===2 && a.every(Number.isSafeInteger)
  check(map.version===1 && map.tiles.length && Array.isArray(map.conflicts))
  for (const file of Object.values(map.assets))
    check(/^[a-zA-Z0-9_-]+\.png$/.test(file))
  for (const row of map.tiles) {
    const [x,y,type,id,angle,walk,layers,status] = row
    const key = [x,y].join()
    check(row.length===8 && coord([x,y]) && !seen.has(key))
    check(['corridor','wall','obstacle','unknown','possibleExit'].includes(type))
    check([true,false,null].includes(walk) && Array.isArray(layers))
    check(['verified','uncertain','preliminary','conflict'].includes(status))
    check(turns.includes(angle))
    for (const [asset,rotation] of [...(id===null?[]:[[id,angle]]),...layers])
      check(typeof asset==='string' && Object.hasOwn(map.assets,asset) && turns.includes(rotation))
    seen.set(key,status)
  }
  const {start,latest,exits}=map.markers
  for (const p of [start,latest,...exits]) check(coord(p) && seen.has(p.join()))
  if(map.markers.portals!==undefined) {
    const points=map.markers.portals
    check(Array.isArray(points)&&points.length&&points.every(p=>Array.isArray(p)&&coord(p)&&p[0]>=0&&p[0]<=1000&&p[1]>=-499&&p[1]<=500))
    check(new Set(points.map(p=>p.join())).size===points.length)
  }
  const passages=map.markers.passages??[]
  check(Array.isArray(passages)&&passages.every(p=>Array.isArray(p)&&coord(p)&&seen.has(p.join())))
  const recent=map.recent??[]
  check(Array.isArray(recent)&&recent.every(p=>Array.isArray(p)&&p.length===3&&
    coord(p.slice(0,2))&&seen.has(p.slice(0,2).join())&&['new','verified'].includes(p[2])))
  const disputes = new Set()
  for (const {at,observations} of map.conflicts) {
    check(coord(at) && seen.get(at.join())==='conflict' && observations.length>=2 &&
      Array.isArray(observations) && observations.every(v=>typeof v==='string' && v.trim()))
    disputes.add(at.join())
  }
  for (const [key,status] of seen) if(status==='conflict') check(disputes.has(key))
  return map
}
