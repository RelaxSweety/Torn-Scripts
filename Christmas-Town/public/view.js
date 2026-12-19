import {validate} from './schema.js'
const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d')
const note=document.querySelector('output')
const limit=(value,min,max)=>Math.max(min,Math.min(max,value))
let state,cx=0,cy=0,scale=16,w,h,ratio,frame
const enabled=id=>$(id).checked

function fit() {
  if(!state) return
  const [left,right,bottom,top]=state.bounds
  cx=(left+right+1)/2
  cy=(bottom+top+1)/2
  scale=Math.min(w/(right-left+2),h/(top-bottom+2),256)
  redraw()
}

function prepare(map,images) {
  const rows=new Map()
  let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
  for(const tile of map.tiles) {
    const [x,y]=tile
    l=Math.min(l,x); r=Math.max(r,x); b=Math.min(b,y); t=Math.max(t,y)
    if(!rows.has(y)) rows.set(y,[])
    rows.get(y).push(tile)
  }
  for(const row of rows.values()) row.sort((a,b)=>a[0]-b[0])
  return {map,images,rows,bounds:[l,r,b,t]}
}

function redraw() {
  if(!frame) frame=requestAnimationFrame(draw)
}

function draw() {
  frame=0
  if(!state) return
  const {rows,images,map}=state
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.imageSmoothingEnabled=false
  const X=x=>Math.round((w/2+(x-cx)*scale)*ratio)
  const Y=y=>Math.round((h/2+(cy-y)*scale)*ratio)
  const left=Math.floor(cx-w/scale/2),right=cx+w/scale/2
  const text=(label,x,y,size)=>{
    ctx.font='bold '+size*ratio+'px system-ui'
    ctx.textAlign='center'; ctx.textBaseline='middle'
    ctx.strokeStyle='#07111b';ctx.lineWidth=3*ratio
    ctx.strokeText(label,x,y);ctx.fillStyle='#fff';ctx.fillText(label,x,y)
  }
  for(const [y,row] of rows) {
    if(y>cy+h/scale/2 || y+1<cy-h/scale/2) continue
    let lo=0,hi=row.length
    while(lo<hi) {
      const mid=(lo+hi)>>1
      if(row[mid][0]<left) lo=mid+1
      else hi=mid
    }
    for(let i=lo;i<row.length && row[i][0]<=right;i++) {
      const [x,,,id,angle,walk,layers,status]=row[i]
      const a=X(x),b=Y(y+1),dw=X(x+1)-a,dh=Y(y)-b
      if(!dw||!dh) continue
      function sprite(key,rotation) {
        if(key===null) return
        ctx.save()
        ctx.translate(a+dw/2,b+dh/2)
        ctx.scale(dw,dh)
        ctx.rotate(rotation*Math.PI/180)
        ctx.drawImage(images.get(map.assets[key]),-.5,-.5,1,1)
        ctx.restore()
      }
      sprite(id,angle)
      for(const layer of layers) sprite(...layer)
      if(enabled('uncertain') && status!=='verified') {
        ctx.strokeStyle=status==='conflict'?'#ff5161':'#ffbf5599'
        ctx.lineWidth=ratio
        ctx.strokeRect(a,b,dw,dh)
      }
      if(enabled('walk') && walk!==null) {
        ctx.lineWidth=Math.max(1,dw*.09)
        ctx.strokeStyle=walk?'#73efc7':'#ff7887'
        ctx.beginPath()
        if(walk) {ctx.moveTo(a,b+dh/2);ctx.lineTo(a+dw,b+dh/2)}
        else {
          ctx.moveTo(a+dw*.25,b+dh*.25);ctx.lineTo(a+dw*.75,b+dh*.75)
          ctx.moveTo(a+dw*.75,b+dh*.25);ctx.lineTo(a+dw*.25,b+dh*.75)
        }
        ctx.stroke()
      }
      const step=scale>=56?1:Math.ceil(56/scale)
      if(enabled('coords') && x%step===0 && y%step===0)
        text(x+','+y,a+dw/2,b+dh/2,11)
    }
  }
  const mark=([x,y],label)=>text(label,X(x+.5),Y(y+.5),17)
  if(enabled('start')) mark(map.markers.start,'S')
  if(enabled('latest')) mark(map.markers.latest,'P')
  if(enabled('exits')) for(const p of map.markers.exits) mark(p,'?')
}

async function refresh() {
  $('refresh').disabled=true
  note.textContent='Checking for updates…'
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),12000)
  try {
    const response=await fetch('/map.json',{cache:'no-store',signal:controller.signal})
    if(!response.ok) throw Error()
    const {sha,base,updated,map}=await response.json()
    validate(map)
    const files=new Set()
    const complete=map.tiles.some(t=>t[3]!==null)
    let missing=0
    for(const [,,,id,,,layers] of map.tiles) {
      if(id===null) missing++
      else files.add(map.assets[id])
      for(const [key] of layers) files.add(map.assets[key])
    }
    if(state?.sha!==sha) {
      const images=new Map()
      await Promise.all(Array.from(files,async file=>{
        const img=new Image()
        img.crossOrigin='anonymous'
        img.src=base+'assets/tiles/'+file
        await Promise.race([img.decode(),new Promise((_,reject)=>{
          if(controller.signal.aborted) reject()
          else controller.signal.addEventListener('abort',reject,{once:true})
        })])
        if(img.naturalWidth!==img.naturalHeight) throw Error()
        images.set(file,img)
      }))
      const initial=!state
      state={...prepare(map,images),sha}
      if(initial) {
        if(!complete) document.querySelector('details').open=true
        fit()
      }
      redraw()
    }
    $('date').textContent='Updated '+new Date(updated).toLocaleString()
    note.textContent=missing?'Artwork pending for '+missing+' tiles. Use Layers to inspect the preliminary map.':''
  } catch {
    note.textContent=state?'Refresh failed. Displayed map may be outdated.':'Map unavailable. Try refreshing.'
  } finally {
    clearTimeout(timer)
    $('refresh').disabled=false
  }
}

function resize() {
  w=canvas.clientWidth;h=canvas.clientHeight
  ratio=Math.min(devicePixelRatio,2)
  canvas.width=Math.round(w*ratio); canvas.height=Math.round(h*ratio)
  redraw()
}
function move(x,y,factor,dx=0,dy=0) {
  const next=limit(scale*factor,Math.min(.001,scale),512)
  cx+=(x-w/2)/scale-(x+dx-w/2)/next
  cy-=(y-h/2)/scale-(y+dy-h/2)/next
  scale=next
  redraw()
}
canvas.onwheel=e=>{
  e.preventDefault()
  move(e.offsetX,e.offsetY,Math.exp(-limit(e.deltaY,-150,150)*.002))
}
const pointers=new Map()
function gesture() {
  const [a,b=a]=pointers.values()
  return [(a.x+b.x)/2,(a.y+b.y)/2,Math.hypot(a.x-b.x,a.y-b.y)||1]
}
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY})
}
canvas.onpointermove=e=>{
  if(!pointers.has(e.pointerId)) return
  const [x,y,d]=gesture()
  pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY})
  const [u,v,s]=gesture()
  move(x,y,s/d,u-x,v-y)
}
canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>pointers.delete(e.pointerId)
$('plus').onclick=()=>move(w/2,h/2,1.5)
$('minus').onclick=()=>move(w/2,h/2,1/1.5)
$('fit').onclick=fit
$('full').onclick=async()=>{
  try {
    if(document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {document.body.classList.toggle('focus')}
}
$('refresh').onclick=refresh
document.onchange=()=>{
  document.querySelector('aside').hidden=!enabled('legend')
  redraw()
}
new ResizeObserver(resize).observe(canvas)
window.addEventListener('pageshow',e=>{if(e.persisted) refresh()})
resize()
refresh()
