// Uniform cost, cardinal moves only. Portals have no inferred destinations.
export function paths(tiles) {
  return new Map(tiles.filter(t=>t[2]==='corridor' && t[5]!==false &&
    ['verified','preliminary'].includes(t[7])).map(t=>[t[0]+','+t[1],t]))
}

export function shortestPath(grid,start,end) {
  if(!grid.has(start.join()) || !grid.has(end.join())) return null
  const queue=[start],parent=new Map([[start.join(),null]])
  for(const point of queue) {
    const [x,y]=point
    if(x===end[0] && y===end[1]) {
      const result=[]
      for(let p=point;p;p=parent.get(p.join())) result.push(p)
      return result.reverse()
    }
    for(const next of [[x,y+1],[x+1,y],[x,y-1],[x-1,y]]) {
      const key=next.join()
      if(!parent.has(key)&&grid.has(key)) {
        parent.set(key,point)
        queue.push(next)
      }
    }
  }
  return null
}
