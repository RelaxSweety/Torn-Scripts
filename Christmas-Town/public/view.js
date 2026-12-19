import {paths,shortestPath} from './route.js'
import {published} from './source.js'
import {validate} from './schema.js'
const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d')
const note=document.querySelector('output')
const limit=(value,min,max)=>Math.max(min,Math.min(max,value))
let selection,tap,autoFit=true
let state,cx=0,cy=0,scale=16,w,h,ratio,frame
const enabled=id=>$(id).checked

const prefKey='labyrinth.viewer.v1'
const toggles=[...document.querySelectorAll('.menu input[type=checkbox]')]
const fields=[$('from'),$('to')], picks=[$('pickFrom'),$('pickTo')]
const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=100000)
let endpoints=[null,null],route=null,picking=null,saveTimer
function savePrefs(){
  if(!state) return
  const layers=Object.fromEntries(toggles.map(t=>[t.id,t.checked]))
  try {localStorage.setItem(prefKey,JSON.stringify({layers,endpoints,view:autoFit?null:[cx,cy,scale]}))} catch {}
}
function restorePrefs(){
  try {
    const prefs=JSON.parse(localStorage.getItem(prefKey))
    if(!prefs) return
    for(const t of toggles) if(typeof prefs.layers?.[t.id]==='boolean') t.checked=prefs.layers[t.id]
    document.querySelector('aside').hidden=!enabled('legend')
    endpoints=fields.map((f,i)=>validPoint(prefs.endpoints?.[i])?prefs.endpoints[i]:null)
    const v=prefs.view
    if(Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&v[2]>=.001&&v[2]<=512){
      ;[cx,cy,scale]=v
      autoFit=false
    }
  } catch {}
}
function arm(i){
  picking=i
  picks.forEach((button,j)=>button.setAttribute('aria-pressed',String(j===i)))
  if(i!==null) $('directions').textContent='Tap a path for the '+(i?'end':'start')+' or enter X, Y.'
}
function updateRoute(focus=false){
  route=null
  const [a,b]=endpoints
  const message=$('directions')
  const bad=endpoints.find(p=>p&&!state.grid.has(p.join()))
  if(bad) message.textContent=bad.join(', ')+' is not a mapped path.'
  else if(a&&b) {
    route=shortestPath(state.grid,a,b)
    const tentative=route?.some(p=>state.grid.get(p.join())[7]!=='verified')
    message.textContent=route ? (route.length-1)+' steps · '+(tentative?'Includes preliminary paths':'Verified path') :
      'No connected path on the current map.'
  } else message.textContent='Tap a path or enter X, Y for each point.'
  if(focus&&!bad&&(a||b)) {
    const points=route||endpoints.filter(Boolean)
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.max(...ys),d=Math.min(...ys)
    autoFit=false
    cx=(l+r+1)/2;cy=(t+d+1)/2
    scale=Math.min(44,Math.max(1,w-100)/(r-l+1),Math.max(1,h-78)/(t-d+1))
  }
  $('routeToggle').classList.toggle('active',Boolean(a||b))
  redraw()
}
function routeReady(refreshing=false){
  if(!state) return
  if(!refreshing || $('planner').hidden) fields.forEach((field,i)=>field.value=endpoints[i]?.join(', ')||'')
  updateRoute()
  if(picking!==null) arm(picking)
}
function applyPoints(focus=true){
  if(!state) return
  const points=[]
  for(const field of fields) {
    const value=field.value.trim()
    if(!value){points.push(null);continue}
    const pair=value.split(/\s*,\s*|\s+/)
    if(pair.length!==2||!pair.every(v=>/^-?\d{1,6}$/.test(v))||!validPoint(pair.map(Number))||
       !state.grid.has(pair.map(Number).join())) {
      field.focus()
      $('directions').textContent='Use X, Y on a mapped path for '+field.getAttribute('aria-label')+'.'
      return
    }
    points.push(pair.map(Number))
  }
  selectPoints(points,focus)
}
function selectPoints(points,focus){
  endpoints=points
  selection=null
  $('cell').textContent='Tap a tile for details'
  arm(null)
  fields.forEach((field,i)=>field.value=points[i]?.join(', ')||'')
  updateRoute(focus)
  if(points.filter(Boolean).length===1) arm(points[0]?1:0)
  savePrefs()
}
function chooseCell(x,y){
  if(picking===null) return inspect(x,y)
  if(!state.grid.has(x+','+y)) {
    $('directions').textContent=x+', '+y+' is not a mapped path. Try another cell.'
    return
  }
  fields[picking].value=x+', '+y
  applyPoints(false)
}
$('routeToggle').onclick=()=>{
  const panel=$('planner')
  panel.hidden=!panel.hidden
  $('routeToggle').setAttribute('aria-expanded',String(!panel.hidden))
  arm(null)
  resize()
  routeReady()
  if(!panel.hidden && endpoints.includes(null)) arm(endpoints[0]?1:0)
}
picks.forEach((button,i)=>button.onclick=()=>arm(i))
fields.forEach((field,i)=>field.onfocus=()=>arm(i))
$('planner').onsubmit=e=>{e.preventDefault();applyPoints()}
$('clearRoute').onclick=()=>{if(state){selectPoints([null,null],false);arm(0)}}

function drawRoute(X,Y,mark){
  if(route?.length>1){
    ctx.save()
    ctx.lineJoin=ctx.lineCap='round'
    ctx.beginPath()
    for(const [x,y] of route) ctx.lineTo(X(x+.5),Y(y+.5))
    const size=limit(scale*.13,1.2,3)
    ctx.strokeStyle='#063926'
    ctx.lineWidth=(size+1.3)*ratio
    ctx.stroke()
    ctx.strokeStyle='#17ed78'
    ctx.lineWidth=size*ratio
    ctx.stroke()
    ctx.restore()
  }
  endpoints.forEach((p,i)=>{
    if(p&&state.grid.has(p.join())) mark(p,i?'B':'A',i?'#ffdb89':'#50f29f',limit(scale*.42,5,11))
  })
}
restorePrefs()
window.addEventListener('pagehide',savePrefs)

function fit() {
  if(!state) return
  const [left,right,bottom,top]=state.bounds
  cx=(left+right+1)/2
  cy=(bottom+top+1)/2
  autoFit=true
  scale=Math.min(Math.max(1,w-(enabled('axes')?100:24))/(right-left+1),Math.max(1,h-(enabled('axes')?76:28))/(top-bottom+1),256)
  redraw()
}

const portalPoints=map=>map.markers.portals??[map.markers.start]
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
  const portals=portalPoints(map)
  for(const [x,y] of portals) {
    l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);t=Math.max(t,y)
  }
  const passages=map.markers.passages||[]
  const recent=new Map((map.recent||[]).map(([x,y,kind])=>[x+','+y,kind]))
  const added=[...recent.values()].filter(kind=>kind==='new').length
  $('newCount').textContent=added+' new'
  $('verifiedCount').textContent=(recent.size-added)+' verified'
  $('findPassage').disabled=!passages.length
  return {map,images,rows,grid:paths(map.tiles),portals,passages,recent,bounds:[l,r,b,t]}
}

function redraw() {
  if(!frame) frame=requestAnimationFrame(draw)
}

// Original pixel tiles for published classifications without a custom base image.
// Use the rounded shared cell edges so adjoining path tiles have no seams.
function terrain(type,a,b,w,h,x,y) {
  const rect=(color,l=0,t=0,r=12,bottom=12)=>{
    const u=Math.round(w*l/12),v=Math.round(h*t/12)
    ctx.fillStyle=color
    ctx.fillRect(a+u,b+v,Math.round(w*r/12)-u,Math.round(h*bottom/12)-v)
  }
  const detail=scale>=15
  if(type==='corridor' || type==='possibleExit') {
    rect('#dcf0f6')
    if(detail) {
      const u=Math.abs(7*x+13*y)%6
      rect('#f6ffff',1+u,2,4+u,3)
      rect('#b9dbe7',8-u,9,10-u,10)
    }
  } else if(type==='wall') {
    rect('#763a39')
    rect('#c86552',0,0,12,10)
    rect('#eb8c72',0,0,12,2)
    if(detail) {
      rect('#8d413c',0,5,12,6)
      rect('#8d413c',5,0,6,5)
      rect('#a44940',0,6,1,10)
      rect('#db7661',1,6,12,7)
    }
  } else if(type==='obstacle') {
    rect('#38344f')
    rect('#645d84',1,4,11,11)
    rect('#928bad',2,2,10,9)
    rect('#c5c3dd',3,1,9,4)
    rect('#ada7c7',2,4,5,7)
  } else {
    rect('#243744')
    rect('#3a5260',2,8,4,10)
    rect('#3a5260',5,5,7,7)
    rect('#3a5260',8,2,10,4)
  }
}

// Keep labels on the viewport edges. Ticks use the same tile centres as markers.
function drawAxes(X,Y) {
  const left=38*ratio,top=25*ratio
  ctx.fillStyle='#0d202ef5'
  ctx.fillRect(0,0,canvas.width,top)
  ctx.fillRect(0,top,left,canvas.height-top)
  ctx.font='600 '+12*ratio+'px system-ui'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.fillStyle='#78e4c5'
  ctx.fillText('Y / X',left/2,top/2)
  function ticks(center,span,gap,drawTick) {
    const target=Math.max(1,gap/scale)
    const unit=10**Math.floor(Math.log10(target))
    const step=unit*[1,2,5,10].find(n=>n*unit>=target)
    const first=Math.ceil((center-span/scale/2-.5)/step)*step
    const last=center+span/scale/2-.5
    for(let n=first;n<=last;n+=step) drawTick(n)
  }
  ctx.fillStyle='#d6edf6'
  ticks(cx,w,34,n=>{
    const x=X(n+.5)
    if(x<left+19*ratio || x>canvas.width-19*ratio) return
    ctx.fillText(String(n),x,top/2)
    ctx.fillRect(x,top-4*ratio,ratio,4*ratio)
  })
  ticks(cy,h,24,n=>{
    const y=Y(n+.5)
    if(y<top+9*ratio || y>canvas.height-9*ratio) return
    ctx.fillText(String(n),left/2-2*ratio,y)
    ctx.fillRect(left-4*ratio,y,4*ratio,ratio)
  })
}

function draw() {
  frame=0
  if(!state) return
  const {rows,images,map}=state
  const highlight=enabled('recent') && state.recent.size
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
      const [x,,type,id,angle,walk,layers,status]=row[i]
      const a=X(x),b=Y(y+1),dw=X(x+1)-a,dh=Y(y)-b
      if(!dw||!dh) continue
      function sprite(key,rotation) {
        if(key===null || !images.has(map.assets[key])) return
        ctx.save()
        ctx.translate(a+dw/2,b+dh/2)
        ctx.scale(dw,dh)
        ctx.rotate(rotation*Math.PI/180)
        ctx.drawImage(images.get(map.assets[key]),-.5,-.5,1,1)
        ctx.restore()
      }
      if(id===null || !images.has(map.assets[id])) terrain(type,a,b,dw,dh,x,y)
      else sprite(id,angle)
      for(const layer of layers) sprite(...layer)
      if(highlight) {
        const kind=state.recent.get(x+','+y)
        if(!kind) {
          ctx.fillStyle='#08141f99'
          ctx.fillRect(a,b,dw,dh)
        } else {
          const color=kind==='new'?'#4de5ff':'#ffb849'
          ctx.fillStyle=color+(scale<10?'ad':'42')
          ctx.fillRect(a,b,dw,dh)
          if(scale>=10) {
            const line=Math.min(dw/5,2*ratio)
            ctx.lineWidth=line
            ctx.strokeStyle=color
            ctx.strokeRect(a+line/2,b+line/2,dw-line,dh-line)
          }
        }
      }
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
  if(enabled('passages')) for(const [x,y] of state.passages) {
    const u=X(x+.5),v=Y(y+.5),r=limit(scale*.39,4,12)*ratio
    ctx.beginPath()
    ctx.moveTo(u-r,v+r)
    ctx.arc(u,v,r,Math.PI,2*Math.PI)
    ctx.lineTo(u+r,v+r)
    ctx.fillStyle='#15132c'
    ctx.fill()
    ctx.lineWidth=r*.6
    ctx.strokeStyle='#15132c'
    ctx.stroke()
    ctx.lineWidth=r*.36
    ctx.strokeStyle='#edacff'
    ctx.stroke()
  }
  const mark=([x,y],label,color,radius=11)=>{
    const u=X(x+.5),v=Y(y+.5),size=radius*ratio
    ctx.beginPath()
    ctx.arc(u,v,size,0,Math.PI*2)
    ctx.fillStyle=color;ctx.fill()
    ctx.lineWidth=Math.min(2,radius*.21)*ratio;ctx.strokeStyle='#09151f';ctx.stroke()
    ctx.font='800 '+size*1.28+'px system-ui'
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.fillStyle='#09151f';ctx.fillText(label,u,v)
  }
  if(enabled('latest')) mark(map.markers.latest,'P','#9dbdff')
  if(enabled('exits')) for(const p of map.markers.exits) mark(p,'?','#ffd177')
  if(enabled('portals')) for(const point of state.portals) mark(point,'↔','#78e4c5',limit(scale*.43,4.5,11))
  if(selection) {
    const [x,y]=selection
    ctx.strokeStyle='#ffbe3f';ctx.lineWidth=2*ratio
    ctx.strokeRect(X(x),Y(y+1),X(x+1)-X(x),Y(y)-Y(y+1))
  }
  drawRoute(X,Y,mark)
  if(enabled('axes')) drawAxes(X,Y)
}

// Render classifications even when remote artwork or GitHub is unavailable.
const savedKey='labyrinth.confirmed.v1'
function showBackup(map,label) {
  validate(map)
  state=prepare({...map,recent:[]},new Map())
  if(autoFit) fit()
  routeReady()
  $('date').textContent=label+' · '+map.tiles.length.toLocaleString()+' mapped cells'
}
async function backup() {
  try {
    const saved=JSON.parse(localStorage.getItem(savedKey))
    if(saved) {
      showBackup(saved.map,'Saved '+new Date(saved.updated).toLocaleString())
      return
    }
  } catch {} // Storage may be unavailable in a private webview.
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),5000)
  try {
    const response=await fetch('/snapshot.json',{cache:'no-store',signal:controller.signal})
    if(!response.ok) throw Error()
    showBackup(await response.json(),'Backup map')
  } finally { clearTimeout(timer) }
}

async function live(signal) {
  const primary=new AbortController()
  const timer=setTimeout(()=>primary.abort(),5500)
  let response
  try {
    response=await fetch('/map.json',{cache:'no-store',signal:primary.signal})
    if(!response.ok) throw Error()
    const result=await response.json()
    validate(result.map)
    return result
  } catch (error) {
    if(response?.status===429) throw error
    // Independent anonymous quota when the Worker's GitHub check is unavailable.
    if(state) throw error
    const backup=await published(async url=>{
      const r=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal})
      if(!r.ok || Number(r.headers.get('age'))>0 && url.startsWith('https://api.github.com/')) throw Error()
      return r.json()
    })
    return {...backup,offline:true}
  } finally { clearTimeout(timer) }
}

function restoreLiveBackup() {
  try {
    const saved=JSON.parse(localStorage.getItem(savedKey))
    if(!saved?.terrainRevision) return false
    showBackup(saved.map,'Saved')
    return true
  } catch { return false }
}

async function refresh(background=false) {
  if($('refresh').disabled) return
  $('refresh').disabled=true
  if(!background) note.textContent='Checking for updates…'
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),12000)
  try {
    if(background && state?.terrainRevision) {
      const check=await fetch('/revision',{cache:'no-store',signal:controller.signal})
      if(!check.ok) throw Error()
      const meta=await check.json()
      if(meta.sha===state.sha && meta.layerRevision===state.layerRevision && meta.terrainRevision===state.terrainRevision &&
         JSON.stringify(meta.portals)===JSON.stringify(state.portals)) {
        note.textContent=''
        return
      }
    }
    const {sha,base,updated,map,terrainRevision,layerRevision,offline}=await live(controller.signal)
    const files=new Set()
    for(const [,,,id,,,layers] of map.tiles) {
      if(id!==null) files.add(map.assets[id])
      for(const [key] of layers) files.add(map.assets[key])
    }
    if(state?.sha!==sha || state.layerRevision!==layerRevision || state.terrainRevision!==terrainRevision || JSON.stringify(state.portals)!==JSON.stringify(portalPoints(map))) {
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
      state={...prepare(map,images),sha,terrainRevision,layerRevision}
      if(autoFit) fit()
      routeReady(true)
      if(selection) inspect(...selection)
      redraw()
    }
    if(offline) {
      if(!restoreLiveBackup()) $('date').textContent='GitHub backup · '+map.tiles.length.toLocaleString()+' mapped cells'
      note.textContent='Live map unavailable · may be outdated'
      return
    }
    try { localStorage.setItem(savedKey,JSON.stringify({map,updated,terrainRevision})) } catch {}
    $('date').textContent='Updated '+new Date(updated).toLocaleString()
    $('date').textContent+=' · '+map.tiles.length.toLocaleString()+' mapped cells'
    note.textContent=''
  } catch {
    if(!state) {
      try { await backup() } catch {
        $('date').textContent='Map unavailable'
        note.textContent='Map could not load. Check your connection and tap refresh.'
        return
      }
    }
    note.textContent='May be outdated'
  } finally {
    clearTimeout(timer)
    $('refresh').disabled=false
  }
}

function resize() {
  w=canvas.clientWidth;h=canvas.clientHeight
  ratio=Math.min(devicePixelRatio,2)
  canvas.width=Math.round(w*ratio); canvas.height=Math.round(h*ratio)
  if(autoFit) fit()
  redraw()
}
function move(x,y,factor,dx=0,dy=0) {
  autoFit=false
  const next=limit(scale*factor,Math.min(.001,scale),512)
  cx+=(x-w/2)/scale-(x+dx-w/2)/next
  cy-=(y-h/2)/scale-(y+dy-h/2)/next
  clearTimeout(saveTimer)
  saveTimer=setTimeout(savePrefs,200)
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
  tap=pointers.size?null:{x:e.offsetX,y:e.offsetY}
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY})
}
canvas.onpointermove=e=>{
  if(!pointers.has(e.pointerId)) return
  if(tap) {
    if(Math.hypot(e.offsetX-tap.x,e.offsetY-tap.y)<5) return
    tap=null
  }
  const [x,y,d]=gesture()
  pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY})
  const [u,v,s]=gesture()
  move(x,y,s/d,u-x,v-y)
}
function inspect(x,y) {
  const tile=state.rows.get(y)?.find(t=>t[0]===x)
  const names={corridor:'Path',wall:'Wall',obstacle:'Rock',unknown:'Unknown',possibleExit:'Possible exit'}
  const portal=state.portals.some(([a,b])=>a===x&&b===y)
  selection=[x,y]
  const passage=state.passages.some(([a,b])=>a===x&&b===y)
  const name=portal?'Enter/Exit':passage?'Passageway':tile?names[tile[2]]:'Unmapped'
  const change=enabled('recent') && state.recent.get(x+','+y)
  $('cell').textContent=x+', '+y+' · '+name+(change?' · '+change:tile && tile[7]!=='verified'?' · '+tile[7]:'')
  redraw()
}
canvas.onlostpointercapture=canvas.onpointercancel=e=>{tap=null;pointers.delete(e.pointerId)}
canvas.onpointerup=e=>{
  const ruler=enabled('axes') && (e.offsetX<38 || e.offsetY<25)
  if(tap && !ruler && state && pointers.size===1)
    chooseCell(Math.floor(cx+(e.offsetX-w/2)/scale),Math.floor(cy-(e.offsetY-h/2)/scale))
  tap=null
  pointers.delete(e.pointerId)
}
function focusNext(points,layer) {
  if(!points?.length) return
  const previous=points.findIndex(p=>selection&&p[0]===selection[0]&&p[1]===selection[1])
  const [x,y]=points[(previous+1)%points.length]
  autoFit=false
  scale=Math.max(scale,Math.min(36,w/11,h/10))
  cx=x+.5;cy=y+.5
  $(layer).checked=true
  menu.open=false
  savePrefs()
  inspect(x,y)
}
$('goPortal').onclick=()=>focusNext(state?.portals,'portals')
$('findPassage').onclick=()=>focusNext(state?.passages,'passages')
const menu=document.querySelector('details')
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)) menu.open=false})
document.addEventListener('keydown',e=>{if(e.key==='Escape') menu.open=false})
$('plus').onclick=()=>move(w/2,h/2,1.5)
$('minus').onclick=()=>move(w/2,h/2,1/1.5)
$('fit').onclick=()=>{selection=null;$('cell').textContent='Tap a tile for details';fit();savePrefs()}
$('full').onclick=async()=>{
  try {
    if(document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {document.body.classList.toggle('focus')}
}
$('refresh').onclick=()=>refresh()
setInterval(()=>{if(!document.hidden) refresh(true)},30000)
document.onchange=e=>{
  if(!toggles.includes(e.target)) return
  savePrefs()
  if(e.target===$('recent') && selection) inspect(...selection)
  if(e.target===$('axes') && autoFit) fit()
  document.querySelector('aside').hidden=!enabled('legend')
  redraw()
}
new ResizeObserver(resize).observe(canvas)
window.addEventListener('pageshow',e=>{if(e.persisted) refresh()})
resize()
refresh()
