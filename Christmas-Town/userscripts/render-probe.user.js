// ==UserScript==
// @name         Christmas Town — Map rendering probe
// @namespace    https://github.com/RelaxSweety/Torn-Scripts
// @version      3.0.0
// @updateURL    https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @downloadURL  https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @description  Record visible map rendering automatically during manual exploration. Local JSON only.
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==

;(() => {
  'use strict'
  if (window !== top || !/christmas[-_]?town/i.test(location.pathname + location.search + location.hash)) return
  if (document.getElementById('ct-render-probe')) return
  const host = document.createElement('div')
  host.id = 'ct-render-probe'
  document.body.append(host)
  const root = host.attachShadow({mode:'open'})
  root.innerHTML = `
    <style>
      :host{all:initial;position:fixed;right:10px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2147483647;
        color:#eff6fd;font:14px/1.45 system-ui}
      section,button,textarea{background:#142334;color:inherit;border:1px solid #49627a;border-radius:9px;padding:9px}
      section{width:min(320px,85vw);max-height:70vh;overflow:auto}
      button{touch-action:manipulation;font:inherit;cursor:pointer;min-height:42px;margin:2px}
      button:hover,button:focus{border-color:#82efcb}
      button:disabled{opacity:.45;cursor:default}
      b{color:#82efcb} p{white-space:pre-line;margin:7px 0}
      textarea{width:100%;box-sizing:border-box;height:110px}
      [hidden]{display:none!important}
    </style>
    <button id="open">Map probe</button>
    <section hidden>
      <b>Christmas Town · Rendering Probe v3</b>
      <p id="status" role="status">Open the maze, then start recording. The probe detects the map automatically. Stop before leaving this page.</p>
      <button id="start">Start recording</button><button id="stop" disabled>Stop recording</button>
      <button id="save" disabled>Save JSON</button><button id="show" disabled>View JSON</button>
      <textarea hidden readonly aria-label="Local JSON report"></textarea>
      <button id="clear" disabled>Reset</button><button id="hide">Minimize</button>
    </section>`
  const $ = id => root.getElementById(id)
  const panel = root.querySelector('section')
  const area = root.querySelector('textarea')
  const samples=[]
  let region, board, view, timer, started, retryAt, lastCheck, pending, last
  let recording=false, series=0, added=0, removed=0, bytes=0, dirty=false, signature=''
  const nodes=new WeakMap()
  let sequence=0
  function identity(el) {
    if (!nodes.has(el)) nodes.set(el,++sequence)
    return nodes.get(el)
  }
  const report=()=>'{"format":"ct-render-probe/3","units":"CSS px from viewport top left, right/down positive","samples":[\n'+samples.join(',\n')+'\n]}'
  const hide = minimized => {
    panel.hidden = minimized
    $('open').hidden = !minimized
  }
  $('open').onclick = () => hide(false)
  $('hide').onclick = () => hide(true)


  const round = n => Math.round(n*100)/100
  const count = values => {
    const counts = new Map()
    for (const value of values) counts.set(value,(counts.get(value)||0)+1)
    return [...counts].sort((a,b)=>b[1]-a[1])
  }

  // Fingerprint only the resource path. Never export a URL, user label or query.
  function assetId(img) {
    const src = img.currentSrc || img.getAttribute('src')
    if (!src) return null
    let url
    try { url = new URL(src,document.baseURI) } catch { return null }
    if (!['https:','http:'].includes(url.protocol)) return null
    let hash = 14695981039346656037n
    for (const ch of url.origin+url.pathname)
      hash = BigInt.asUintN(64,(hash ^ BigInt(ch.codePointAt(0)))*1099511628211n)
    return 'img-'+hash.toString(16).padStart(16,'0')
  }

  function visibleBox(el,r,bounds=region) {
    let l = Math.max(0,bounds.x,r.left), t = Math.max(0,bounds.y,r.top)
    let right = Math.min(innerWidth,bounds.x+bounds.width,r.right), bottom = Math.min(innerHeight,bounds.y+bounds.height,r.bottom)
    for (let p=el.parentElement;p && p!==document.body;p=p.parentElement) {
      const css = getComputedStyle(p)
      if (css.opacity==='0' || css.contentVisibility==='hidden') return
      if (css.overflowX==='visible' && css.overflowY==='visible') continue
      const box = p.getBoundingClientRect()
      if (css.overflowX!=='visible') { l=Math.max(l,box.left); right=Math.min(right,box.right) }
      if (css.overflowY!=='visible') { t=Math.max(t,box.top); bottom=Math.min(bottom,box.bottom) }
    }
    if (right<=l || bottom<=t) return
    return [l,t,right,bottom]
  }

  function describe(el,r,style) {
    const tag = el.localName
    return {
      tag:['div','span','img','a','li','section','picture','body'].includes(tag)?tag:'other',
      xy:[round(r.left-region.x),round(r.top-region.y)], display:[round(r.width),round(r.height)],
      position:style.position, z:style.zIndex, transform:style.transform,
      rotate:style.rotate, scale:style.scale, translate:style.translate,
      origin:style.transformOrigin, opacity:Number(style.opacity)
    }
  }

  // Test the 30px hypothesis independently of the observed spacing.
  function gridEvidence(items) {
    const axes = [0,1].map(axis=>{
      const values = [...new Set(items.map(item=>item.xy[axis]))].sort((a,b)=>a-b)
      const gaps = values.slice(1).map((value,i)=>round(value-values[i]))
      const phases = items.map(item=>round((item.xy[axis]%30+30)%30))
      const phase = count(phases)[0]?.[0] ?? null
      return {commonGaps:count(gaps).slice(0,5), phase,
        aligned:phases.filter(v=>Math.min(Math.abs(v-phase),30-Math.abs(v-phase))<=0.5).length}
    })
    return {pitchTested:30, x:axes[0],y:axes[1],
      sizeMultiples:items.filter(item=>item.display.every(n=>n>0 && n%30===0)).length}
  }

  function compare(before,after) {
    const group = items => {
      const groups = new Map()
      for (const item of items) {
        if (!item.id || !item.natural[0]) continue
        const key = [item.id,...item.display,item.transform,item.rotate,item.scale].join('|')
        if (!groups.has(key)) groups.set(key,[])
        groups.get(key).push(item)
      }
      return groups
    }
    const a=group(before.items), b=group(after.items)
    const votes = [], changes = []
    for (const key of new Set([...a.keys(),...b.keys()])) {
      const prev=a.get(key)||[], next=b.get(key)||[]
      if (prev.length!==next.length) changes.push({id:(prev[0]||next[0]).id,from:prev.length,to:next.length})
      // Only unique appearances can serve as unambiguous movement anchors.
      if (prev.length!==1 || next.length!==1) continue
      votes.push(next[0].xy.map((v,i)=>round(v-prev[0].xy[i])).join(','))
    }
    const candidates = count(votes).map(([key,n])=>({delta:key.split(',').map(Number),votes:n}))
    const best = candidates[0]
    const delta = best && best.votes>=3 && best.votes>votes.length/2 ? best.delta : null
    const label = sample => sample.coordinateCandidates.find(c=>c.source==='label' && c.count===1)?.examples[0]
    const first=label(before), last=label(after)
    const labelDelta=first && last ? last.map((v,i)=>v-first[i]) : null
    const singleStep30 = delta && Math.abs(delta[0])+Math.abs(delta[1])===30 && delta.includes(0)
    return {anchors:votes.length,candidates:candidates.slice(0,8),delta,singleStep30,labelDelta,changes,
      gridShift:delta && delta.map(n=>round(n/30))}
  }

  function inspect() {
    const items = [], containers = [], parents = new Map()
    function container(el,depth=0) {
      if (!el || el===document.body || depth===4) return null
      if (parents.has(el)) return parents.get(el)
      const parent = container(el.parentElement,depth+1)
      const index = containers.length
      containers.push({...describe(el,el.getBoundingClientRect(),getComputedStyle(el)),parent})
      parents.set(el,index)
      return index
    }
    const {x,y,width,height} = region
    const surfaces = [], layers = []
    const coordinates = new Map()
    const sizes = new Map()
    const fields = new Map()
    const backgrounds = new Set()
    const offsets = new Set()
    let images = 0, cssImages = 0, inspected = 0, truncated = false
    const addPair = (source,a,b) => {
      if (!/^-?\d{1,5}$/.test(a) || !/^-?\d{1,5}$/.test(b)) return
      let group = coordinates.get(source)
      if (!group) coordinates.set(source, group = new Set())
      group.add([+a,+b].join(','))
    }

    const walker = document.createTreeWalker(view, NodeFilter.SHOW_ELEMENT)
    let visited = 0
    for (let el = walker.nextNode(); el; el = walker.nextNode()) {
      if (++visited > 15000) { truncated = true; break }
      if (el === host || el.closest('script,style,input,textarea,select,[contenteditable],[hidden],[inert],[role=dialog],[role=log],a[href*="profiles.php"]')) continue
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height || r.right <= x || r.bottom <= y || r.left >= x+width || r.top >= y+height) continue
      if (el.checkVisibility && !el.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue
      const style = getComputedStyle(el)
      if (style.visibility !== 'visible' || style.opacity === '0') continue
      const tag = el.localName
      const box = visibleBox(el,r)
      if (!box) continue
      const [left,top,right,bottom] = box
      const overlap = (right-left)*(bottom-top)
      if (overlap < r.width*r.height*.5 && overlap < width*height*.25) continue
      if (el.parentElement===view || el.parentElement===board || style.maskImage && style.maskImage!=='none') {
        if (layers.length<50) layers.push({...describe(el,r,style),node:identity(el),
          masked:!!style.maskImage && style.maskImage!=='none',pointerEvents:style.pointerEvents,
          gradient:style.backgroundImage.includes('gradient('),board:el===board})
      }
      if (tag==='img') {
        if (items.length>=500) { truncated=true; break }
        const stack = document.elementsFromPoint((left+right)/2,(top+bottom)/2).filter(n=>n!==host)
        const rank = stack.indexOf(el)
        // Skip opaque covers at the sample point. Transparent sprites can overlap.
        const covers = rank<0 ? stack : stack.slice(0,rank)
        if (covers.some(node=>{
          if (node.contains(el)) return false
          const css=getComputedStyle(node)
          return css.opacity==='1' && css.backgroundColor.startsWith('rgb(')
        })) continue
        const parent = container(el.parentElement)
        items.push({...describe(el,r,style),node:identity(el),id:assetId(el),natural:[el.naturalWidth,el.naturalHeight],
          parent,order:items.length,hitRank:rank<0?null:rank,
          clipped:overlap<r.width*r.height-0.1,objectFit:style.objectFit,objectPosition:style.objectPosition})
      }
      inspected++
      const w = Math.round(r.width), h = Math.round(r.height)
      if (['canvas','svg','iframe','video'].includes(tag) && surfaces.length < 20) {
        const entry = {tag,display:[w,h]}
        if (tag === 'canvas') entry.buffer = [el.width,el.height]
        surfaces.push(entry)
      }
      if (tag === 'img') images++
      if (style.backgroundImage.includes('url(')) {
        cssImages++
        backgrounds.add(style.backgroundImage)
        offsets.add(style.backgroundPosition)
      }
      if (w >= 6 && h >= 6 && w <= 256 && h <= 256) {
        const key = (tag.includes('-')?'custom':tag)+' '+w+'×'+h
        sizes.set(key,(sizes.get(key)||0)+1)
      }
      for (const key of ['data-tile','data-tile-id','data-tile-type','data-terrain','data-sprite','data-walkable']) {
        if (!el.hasAttribute(key)) continue
        if (!fields.has(key)) fields.set(key,{count:0,values:new Set()})
        const field = fields.get(key)
        field.count++
        field.values.add(el.getAttribute(key))
      }
      for (const prefix of ['data-','data-map-','data-world-','data-tile-','data-pos-']) {
        if (el.hasAttribute(prefix+'x')) addPair(prefix+'x/y',el.getAttribute(prefix+'x'),el.getAttribute(prefix+'y'))
      }
      for (const key of ['data-coords','data-coordinates','data-position','data-location']) {
        const pair=el.getAttribute(key)?.match(/^\s*\(?(-?\d{1,5})\s*[,;|:]\s*(-?\d{1,5})\)?\s*$/)
        if (pair) addPair(key,pair[1],pair[2])
      }
      // Read short visible labels, including axes split across sibling spans.
      if (el instanceof HTMLElement && el.childNodes.length<=10 && el.textContent.length<=80 &&
          !el.querySelector('input,textarea,select,[contenteditable]')) {
        const label=el.innerText.trim().replace(/\s+/g,' ')
        const match=label.match(/^(?:(?:coords?|coordinates?|pos(?:ition)?|location)\s*[:=]?\s*)?[(\[]?\s*(?:x\s*[:=]?\s*)?(-?\d{1,5})(?:\s*[,;|/]\s*(?:y\s*[:=]?\s*)?|\s*y\s*[:=]?\s*)(-?\d{1,5})\s*[)\]]?$/i)
        if (match) {
          const range=document.createRange()
          range.selectNodeContents(el)
          const bounds=range.getBoundingClientRect()
          if (bounds.left>=left && bounds.right<=right && bounds.top>=top-1 && bounds.bottom<=bottom+1)
            addPair('label',match[1],match[2])
        }
      }
    }
    return {
      items, containers, layers, grid:gridEvidence(items), occurrences:count(items.map(i=>i.id).filter(Boolean)),
      selection:[width,height], inspected, truncated, surfaces, images, cssImages,
      distinctBackgrounds:backgrounds.size, distinctOffsets:offsets.size,
      repeatedSizes:[...sizes].filter(([,n])=>n>=4).sort((a,b)=>b[1]-a[1]).slice(0,8),
      tileFields:[...fields].map(([name,f])=>({name,count:f.count,distinct:f.values.size})),
      coordinateCandidates:[...coordinates].map(([source,pairs])=>({
        source,count:pairs.size,examples:[...pairs].slice(0,3).map(pair=>pair.split(',').map(Number))
      }))
    }
  }

  // Discover the rendered board through its image ancestors, then find the
  // clipping viewport. Never fall back to recording the entire document.
  function locate() {
    const seen=new Set()
    let best=null
    for (const img of document.images) {
      const r=img.getBoundingClientRect()
      if (!r.width || !r.height || r.bottom<=0 || r.right<=0 || r.left>=innerWidth || r.top>=innerHeight) continue
      if (img.checkVisibility && !img.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue
      // Do not mark the board as visited based on an offscreen buffered sprite.
      if (!visibleBox(img,r,{x:0,y:0,width:innerWidth,height:innerHeight})) continue
      for (let p=img.parentElement;p && p!==document.body && !seen.has(p);p=p.parentElement) {
        seen.add(p)
        const rect=p.getBoundingClientRect()
        if (rect.width<900 || rect.height<900 || Math.abs(rect.width/rect.height-1)>.05) continue
        const exact=Math.abs(rect.width-30030)<1 && Math.abs(rect.height-30000)<1
        if (!exact && (rect.width<3000 || Math.abs(rect.width/1001-rect.height/1000)>.05)) continue
        for (let v=p.parentElement;v && v!==document.body;v=v.parentElement) {
          const box=v.getBoundingClientRect(), css=getComputedStyle(v)
          if (box.width<90 || box.height<90 || box.width>innerWidth*1.5 || box.height>innerHeight*2) continue
          if (css.overflowX==='visible' && css.overflowY==='visible' && css.clipPath==='none') continue
          if (box.bottom<=0 || box.right<=0 || box.left>=innerWidth || box.top>=innerHeight) continue
          if (r.right<=box.left || r.left>=box.right || r.bottom<=box.top || r.top>=box.bottom) continue
          const score=(exact?2:0)+(getComputedStyle(p).zIndex==='200'?1:0)
          if (!best || best.score<score) best={board:p,view:v,score}
          break
        }
      }
    }
    return best
  }

  // Read only a complete numeric pair immediately above the viewport.
  function readout(box) {
    const pairs=new Map()
    for (let y=box.top-6;y>=Math.max(0,box.top-65);y-=10) {
      for (let x=box.left+8;x<Math.min(innerWidth,box.right);x+=16) {
        if (x<0) continue
        let el=document.elementFromPoint(x,y)
        for (let depth=0;el && depth<3;el=el.parentElement,depth++) {
          if (el===host || el.closest('input,textarea,[role=log],[contenteditable],a[href*="profiles.php"]')) break
          const r=el.getBoundingClientRect()
          if (r.height>65 || r.width>box.width+32 || r.bottom>box.top+3) break
          const match=el.innerText?.trim().match(/^(?:x\s*[:=]?\s*)?(-?\d{1,5})\s*[,;|]\s*(?:y\s*[:=]?\s*)?(-?\d{1,5})$/i)
          if (match) pairs.set(match[1]+','+match[2],[+match[1],+match[2]])
        }
      }
    }
    return pairs.size===1 ? [...pairs.values()][0] : null
  }

  function layout() {
    const r=view.getBoundingClientRect(), b=board.getBoundingClientRect()
    region={x:r.left,y:r.top,width:r.width,height:r.height}
    const hierarchy=[]
    for (let p=board;p && p!==document.body;p=p.parentElement) {
      const style=getComputedStyle(p)
      hierarchy.push({...describe(p,p.getBoundingClientRect(),style),
        scroll:[p.scrollLeft,p.scrollTop],overflow:[style.overflowX,style.overflowY],
        clip:style.clipPath!=='none',masked:!!style.maskImage && style.maskImage!=='none'})
      if (p===view) break
    }
    return {offset:[round(b.left-r.left),round(b.top-r.top)],pitch:round(b.height/1000),
      hierarchy,readout:readout(r)}
  }

  // One-to-one multiset matching makes repeated tile arrangements useful.
  function overlapScore(prev,next,dx,dy) {
    const key=(item,x,y)=>[item.id,...item.display,Math.round(item.xy[0]+x),Math.round(item.xy[1]+y)].join()
    const bag=new Map(count(prev.filter(i=>i.id).map(i=>key(i,dx,dy))))
    let matches=0
    for (const item of next) {
      const k=key(item,0,0)
      if (bag.get(k)>0) { matches++; bag.set(k,bag.get(k)-1) }
    }
    return matches
  }

  function movement(a,b) {
    const delta=b.layout.offset.map((n,i)=>round(n-a.layout.offset[i]))
    const pitch=b.layout.pitch
    const cells=delta.map(n=>Math.round(n/pitch))
    const aligned=delta.every((v,i)=>Math.abs(v-cells[i]*pitch)<.5)
    const step=aligned && Math.abs(cells[0])+Math.abs(cells[1])===1
    const direction=step ? (cells[0]===-1?'east':cells[0]===1?'west':cells[1]===1?'north':'south') : null
    const scores=[[0,0],[0,1],[0,-1],[1,0],[-1,0]].map(([x,y])=>({
      shift:[x,y],matches:overlapScore(a.items,b.items,x*pitch,y*pitch)
    })).sort((p,q)=>q.matches-p.matches)
    const supported=scores[0].matches>=3 && scores[0].matches>scores[1].matches &&
      scores[0].shift.every((v,i)=>v===cells[i])
    const from=a.layout.readout,to=b.layout.readout
    const prior=new Map(a.items.map(i=>[i.node,i]))
    let retained=0,repositioned=0,reassigned=0
    for (const item of b.items) {
      const old=prior.get(item.node)
      if (!old) continue
      retained++
      if (old.id!==item.id) reassigned++
      if (old.xy.some((v,i)=>Math.abs(v-item.xy[i])>.5)) repositioned++
    }
    return {delta,direction,aligned,scores,supported,
      readoutDelta:from && to ? to.map((v,i)=>v-from[i]) : null,
      visibleNodes:{retained,repositioned,reassigned,entered:b.items.length-retained,left:a.items.length-retained}}
  }

  function renderStatus(message) {
    $('status').textContent=message
    $('open').textContent=recording ? (view?'● Recording · '+samples.length:'Waiting for map') : 'Map probe'
    $('start').disabled=recording || !!samples.length
    $('stop').disabled=!recording
    for (const id of ['save','show','clear']) $(id).disabled=recording || !samples.length
  }

  function detach() {
    observer.disconnect()
    board=view=last=null
    pending=null
    signature=''
    added=removed=0
  }

  function mutations(records) {
    for (const rec of records) {
      added+=rec.addedNodes.length
      removed+=rec.removedNodes.length
    }
    dirty=true
  }
  const observer=new MutationObserver(mutations)

  function capture(force=false) {
    if (!recording) return
    const now=performance.now()
    if (document.hidden || !board?.isConnected || !view?.contains(board) || !view.getClientRects().length) {
      detach()
      if (!document.hidden && (force || now>=retryAt)) {
        retryAt=now+750
        const found=locate()
        if (found) {
          board=found.board
          view=found.view
          observer.observe(view,{childList:true,subtree:true,attributes:true,characterData:true})
          dirty=true
          series++
        }
      }
      if (!view) {
        renderStatus('Waiting for a visible Christmas Town map. '+samples.length+' samples retained.')
        return
      }
    }
    const r=view.getBoundingClientRect(), b=board.getBoundingClientRect()
    if (!b.height || !r.width || !r.height || r.bottom<=0 || r.top>=innerHeight || r.right<=0 || r.left>=innerWidth) {
      detach()
      renderStatus('Map out of view. Recording will resume when visible.')
      return
    }
    const key=[round(b.left-r.left),round(b.top-r.top),r.width,r.height,b.height,innerWidth,innerHeight].join()
    if (key!==pending) dirty=true
    // Sample completed grid steps promptly. Let fractional animation frames settle.
    if (!force && key!==pending && last && last.layout.offset.some((v,i)=>{
      const distance=([b.left-r.left,b.top-r.top][i]-v)/last.layout.pitch
      return Math.abs(distance-Math.round(distance))>.015
    })) {
      pending=key
      dirty=true
      return
    }
    pending=key
    if (!force && !dirty && now-lastCheck<600) return
    lastCheck=now
    dirty=false
    const geometry=layout()
    const data=inspect()
    data.layout=geometry
    const fingerprint=JSON.stringify(data)
    if (signature===fingerprint && (!force || (!added && !removed))) return
    signature=fingerprint
    if (last && (last.selection.join()!==data.selection.join() || last.layout.pitch!==geometry.pitch)) {
      series++
      last=null
    }
    data.series=series
    data.elapsedMs=Math.round(now-started)
    data.mutations={added,removed}
    added=removed=0
    if (last) {
      data.comparison=compare(last,data)
      data.movement=movement(last,data)
    }
    last=data
    // Store compact strings instead of keeping every DOM snapshot alive.
    const encoded=JSON.stringify(data)
    samples.push(encoded)
    bytes+=encoded.length
    const m=data.movement
    renderStatus(['Recording · '+samples.length+' samples · '+data.images+' images',
      geometry.readout?'Coordinate candidate '+geometry.readout.join(', '):'No coordinate label found',
      m?.direction?'Estimated '+m.direction+(m.supported?' · images agree':' · unconfirmed'):'',
      data.truncated?'Scan limit reached.':'','Minimize and explore. Stop before leaving the page.'].filter(Boolean).join('\n'))
    if (bytes>=24000000) finish('Recording limit reached. Save this part before resetting.')
  }

  function tick(force=false) {
    try { capture(force) }
    catch {
      finish('Capture interrupted. Save any samples and restart.')
    }
  }
  function finish(message) {
    recording=false
    clearInterval(timer)
    detach()
    hide(false)
    renderStatus(message+' '+samples.length+' samples.')
  }
  $('start').onclick=()=>{
    if (recording || samples.length) return
    recording=true
    started=performance.now()
    retryAt=0
    timer=setInterval(()=>tick(),90)
    tick(true)
    if (recording && view) hide(true)
  }
  $('stop').onclick=()=>{
    mutations(observer.takeRecords())
    tick(true)
    if (recording) finish('Recording stopped.')
  }
  document.addEventListener('visibilitychange',()=>{ if (recording) tick(true) })
  $('show').onclick = () => {
    area.hidden = false
    area.value = report()
    area.select()
  }
  $('save').onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([report()],{type:'application/json'}))
    link.download = 'ct-render-probe.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
  $('clear').onclick = () => {
    samples.length = 0
    area.value = ''
    area.hidden = true
    bytes=series=0
    renderStatus('Report cleared. Ready to record.')
  }
})()
