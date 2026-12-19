// ==UserScript==
// @name         Christmas Town — Map rendering probe
// @namespace    https://github.com/RelaxSweety/Torn-Scripts
// @version      5.4.0
// @updateURL    https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @downloadURL  https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @description  Automatic Mapper v5.4.0 for the Labyrinth. Optional signed D1 uploads, automatic terrain learning and private JSON export.
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @connect      christmas-town-map.tuserver.workers.dev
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
      :host{all:initial;position:fixed;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));z-index:2147483647;
        background:#11232ff5;color:#effaff;border:1px solid #456573;border-radius:14px;padding:6px;
        font:13px/1.35 system-ui;max-width:calc(100vw - 32px);box-shadow:0 3px 12px #0004}
      button{font:600 14px system-ui;min-height:44px;border:0;border-radius:9px;padding:0 13px;touch-action:manipulation}
      #start{background:#83e8ca;color:#092333}#stop{background:#ffb29b;color:#36130b}
      #export{background:#284657;color:white}
      small{display:block;font-size:12px;margin:3px 4px;max-width:240px;overflow-wrap:anywhere}
      #cloudStatus{color:#a2e9dd;user-select:text}
    </style>
    <button id="start">Record</button>
    <button id="stop" hidden>Stop recording</button>
    <button id="export">Export JSON</button>
    <small id="status">Labyrinth · 5.4.0</small>
    <small id="cloudStatus"></small>`
  const $ = id => root.getElementById(id)
  const samples=[]
  let region, board, view, timer, started, retryAt, lastCheck, pending, last
  // Bound diagnostic memory independently of the durable map and D1 outbox.
  const sampleBudget=4000000
  let dropped=0
  function trimSamples() {
    if (bytes<=sampleBudget) return
    let n=0
    while (bytes>sampleBudget && n<samples.length-1) bytes-=samples[n++].length
    if (!n) return
    samples.splice(0,n)
    dropped+=n
    waiting=waiting.filter(item=>item.index>=n)
    for (const item of waiting) item.index-=n
  }
  let recording=false, series=0, added=0, removed=0, bytes=0, dirty=false, signature=''
  const nodes=new WeakMap()
  let sequence=0
  function identity(el) {
    if (!nodes.has(el)) nodes.set(el,++sequence)
    return nodes.get(el)
  }
  const report=()=>'{"format":"ct-render-probe/3","units":"CSS px from viewport top left, right/down positive","network":null,"adaptive":'+JSON.stringify({...metrics,droppedSamples:dropped,coordinateOnly:[...coordinateOnly].map(parseKey),revisited:session?.revisited,recovered:session?.recovered,unresolvedGaps:session?.gaps})+',"samples":[\n'+samples.join(',\n')+'\n]}'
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

  // Geometry and anonymous identifiers only. Never read or copy game pixels.
  function cropFor(el,style) {
    const w=el.naturalWidth,h=el.naturalHeight
    const a=el.clientWidth,b=el.clientHeight
    if (!w || !h || !a || !b) return null
    const fit=style.objectFit
    if (fit==='fill' || fit==='contain' || fit==='scale-down') return [0,0,w,h]
    const scale=fit==='cover'?Math.max(a/w,b/h):1
    const pos=style.objectPosition.split(' ')
    if (pos.length!==2 || !pos.every(v=>/^-?[0-9.]+(%|px)$/.test(v))) return null
    const rect=[w,h].map((size,i)=>{
      const span=[a,b][i]/scale
      const start=pos[i].endsWith('%')?(size-span)*parseFloat(pos[i])/100:-parseFloat(pos[i])/scale
      return [Math.max(0,start),Math.min(size,start+span)-Math.max(0,start)]
    })
    return rect.every(r=>r[1]>0)?[rect[0][0],rect[1][0],rect[0][1],rect[1][1]].map(round):null
  }
  function rememberGraphic(el,item,style) {
    if (!item.onBoard || !item.id || !item.opacity || !el.complete || !el.naturalWidth) return
    const crop=cropFor(el,style)
    const variant=item.id+':'+item.natural.join('x')+':'+(crop?crop.join(','):'unknown')
    item.variant=variant
  }

  // Work from rendered board coordinates, independent of screen and viewport clips.
  // Keep buffered images out of visual motion votes and visible-image diagnostics.
  function boardBuffer(items) {
    const visible=new Set(items.map(i=>i.node)), buffer=[]
    // Whole-tile CSS backgrounds with an established pattern can also be terrain.
    for(const el of board.querySelectorAll('[style*="background"],[data-terrain],[data-tile-type]')) {
      if(el.localName==='img'||el.closest('[hidden],[inert],[role=log],[contenteditable]')) continue
      const css=getComputedStyle(el),r=el.getBoundingClientRect()
      const match=css.backgroundImage.match(/^url\("([^"]+)"\)$/)
      if(!match||!r.width||!r.height||css.visibility!=='visible'||css.opacity==='0'||css.position==='fixed'||
          css.backgroundPosition!=='0% 0%'||css.backgroundSize!=='auto') continue
      const id=assetId({currentSrc:match[1]})
      if(!terrainPatterns[id]) continue
      buffer.push({...describe(el,r,css),node:identity(el),id,onBoard:true,buffered:true,
        order:items.length+buffer.length,natural:[r.width,r.height]})
    }
    for(const el of board.querySelectorAll('img')) {
      if(visible.has(identity(el))||!el.complete||!el.naturalWidth||
         el.closest('[hidden],[inert],[role=dialog],[role=log],[contenteditable],a[href*="profiles.php"]')) continue
      const r=el.getBoundingClientRect()
      if(!r.width||!r.height||el.checkVisibility && !el.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue
      const css=getComputedStyle(el)
      if(css.visibility!=='visible'||css.opacity==='0'||css.position==='fixed') continue
      const item={...describe(el,r,css),id:assetId(el),onBoard:true,node:identity(el),
        natural:[el.naturalWidth,el.naturalHeight],objectFit:css.objectFit,objectPosition:css.objectPosition,
        order:items.length+buffer.length,buffered:true}
      if(!item.id) continue
      rememberGraphic(el,item,css)
      buffer.push(item)
    }
    return buffer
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
        items.push({...describe(el,r,style),node:identity(el),onBoard:board.contains(el),id:assetId(el),natural:[el.naturalWidth,el.naturalHeight],
          parent,order:items.length,hitRank:rank<0?null:rank,
          clipped:overlap<r.width*r.height-0.1,objectFit:style.objectFit,objectPosition:style.objectPosition})
        rememberGraphic(el,items[items.length-1],style)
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
      items, buffer:boardBuffer(items), containers, layers, grid:gridEvidence(items), occurrences:count(items.map(i=>i.id).filter(Boolean)),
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
  function labelPair(el,box) {
    if (!el?.isConnected || el.closest('input,textarea,[role=log],[contenteditable],a[href*="profiles.php"]')) return null
    const r=el.getBoundingClientRect()
    if (!r.width || !r.height || r.height>65 || r.width>box.width+32 || r.bottom>box.top+3 ||
        r.bottom<box.top-65 || r.left>=box.right || r.right<=box.left) return null
    return numericPair(el.innerText)
  }
  function numericPair(text) {
    const m=text?.trim().match(/^(?:x\s*[:=]?\s*)?(-?\d{1,5})\s*[,;|]\s*(?:y\s*[:=]?\s*)?(-?\d{1,5})$/i)
    return m ? [+m[1],+m[2]] : null
  }
  function readout(box) {
    const cached=labelPair(labelNode,box)
    if (cached) return cached
    const pairs=new Map()
    for (let y=box.top-6;y>=Math.max(0,box.top-65);y-=10) {
      for (let x=box.left+8;x<Math.min(innerWidth,box.right);x+=16) {
        if (x<0) continue
        let el=document.elementFromPoint(x,y)
        // The expanded mapper panel can cover the position strip in Torn PDA.
        if(el===host) el=document.elementsFromPoint(x,y).find(node=>node!==host)
        for (let depth=0;el && depth<3;el=el.parentElement,depth++) {
          if (el===host || el.closest('input,textarea,[role=log],[contenteditable],a[href*="profiles.php"]')) break
          const r=el.getBoundingClientRect()
          if (r.height>65 || r.width>box.width+32 || r.bottom>box.top+3) break
          const pair=labelPair(el,box)
          if (pair) pairs.set(keyOf(pair),{pair,el})
        }
      }
    }
    // A scrolled-off coordinate strip can still be read beside the board.
    if(!pairs.size && box.top<65) {
      for(let node=view,level=0;node && level<3;node=node.parentElement,level++) {
        const strip=node.previousElementSibling
        if(!strip||strip===host||strip.getBoundingClientRect().height>90) continue
        for(const el of [strip,...strip.querySelectorAll('span,div,strong,b')]) {
          if(el.textContent.length>60) continue
          const pair=labelPair(el,box)
          if(pair) pairs.set(keyOf(pair),{pair,el})
        }
        if(pairs.size) break
      }
    }
    const match=pairs.size===1 ? [...pairs.values()][0] : null
    watchLabel(match?.el || null)
    return match?.pair || null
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

  // Local observations are deliberately separate from the published terrain schema.
  const portalEvents=new Map()
  let crossingIntent=null,outside=false
  const storageKey='ct.labyrinth.observations.v4'
  const objects=new Map(), positions=new Set()

  let storageWarning='', current=null, synced=false, previous=null, session=null
  const keyOf=pair=>pair.join(',')
  const parseKey=key=>key.split(',').map(Number)
  const objectKey=o=>[o.x,o.y,o.id,o.w,o.h,o.transform].join('|')
  const stepped=new Set(), stalled=new Map()
  const coordinateOnly=new Set(), labelsById=new Map()
  // Reviewed terrain patterns. A match requires the original grid dimensions.
  const terrainPatterns={
    "img-dd619ea436c7c6eb":[1,1,"Obstacle"],
    "img-eea0a9154d0f7b0f":[1,2,"Wall"],
    "img-a3e8521fa9f4399c":[2,1,"Wall"],
    "img-4479d3bab141d7d9":[1,1,"Corridor"],
    "img-b011b2a3af24c328":[1,1,"Corridor"],
    "img-112788dcfdd22082":[1,1,"Corridor"],
    "img-5d4f43d3307082fe":[1,2,"Wall"],
    "img-64b7ddecea641df2":[2,1,"Wall"],
    "img-924158ad1ba982ae":[1,1,"Corridor"],
    "img-1fc539ce1984246f":[1,1,"Corridor"],
    "img-3630ac1146dab226":[2,2,"Wall"],
    "img-7ea41fcf7f7c29a7":[2,1,"Wall"],
    "img-d54900f3cf1569d9":[1,2,"Wall"],
    "img-18cd521ab3bc438c":[2,1,"Wall"],
    "img-b7e5a6fd3bf6fb3f":[1,2,"Wall"],
    "img-726574ba500a47bb":[1,2,"Wall"],
    "img-7380e9f43ed10546":[2,1,"Wall"],
    "img-0fef4301e1ea0579":[1,2,"Wall"],
    "img-f3364ee4064f255a":[2,1,"Wall"],
    "img-799b87f10baf192d":[1,2,"Wall"],
    "img-cb06e9e1938a0a74":[2,1,"Wall"],
    "img-e5d2adbd083d331e":[1,1,"Obstacle"]
  }
  function pattern(o) {
    const rule=terrainPatterns[o.id]
    if(!rule||o.ambiguous||o.relocated||o.w!==rule[0]||o.h!==rule[1]||o.transform!=='none none none') return null
    if(o.variant && o.variant!==o.id+':'+(30*o.w)+'x'+(30*o.h)+':0,0,'+(30*o.w)+','+(30*o.h)) return null
    return rule[2]
  }
  const uncertain=o=>!!(o.ambiguous || o.relocated || (o.changed && !pattern(o)))
  const kinds=['Unclassified','Corridor','Wall','Obstacle','Floor','Water','Decoration','Entrance','Exit','Possible exit','Temporary','Player','Footprint']
  const classification=o=>o.override || labelsById.get(o.id) || pattern(o) || kinds[0]
  const temporary=o=>['Temporary','Player','Footprint'].includes(classification(o))
  const validId=id=>typeof id==='string' && /^img-[0-9a-f]{16}$/.test(id)
  const validCoord=n=>Number.isInteger(n) && Math.abs(n)<=100000
  function cleanObject(o) {
    if (!validCoord(o.x) || !validCoord(o.y) || !validId(o.id) ||
        ![o.w,o.h].every(n=>Number.isInteger(n) && n>=1 && n<=1000) ||
        typeof o.transform!=='string' || o.transform.length>512 ||
        !/^[\w ,.%()+-]+$/.test(o.transform)) throw Error()
    const {x,y,id,w,h,transform}=o
    const result={x,y,id,w,h,transform}
    if (typeof o.variant==='string' && o.variant.startsWith(id+':') && /^img-[0-9a-f]{16}:\d+x\d+:(unknown|[0-9.,]{1,80})$/.test(o.variant)) result.variant=o.variant
    if (Number.isSafeInteger(o.views) && o.views>0) result.views=o.views
    for (const field of ['beforeArrival','coVisible','relocated']) if (o[field]===true) result[field]=true
    if (Array.isArray(o.stackIds) && o.stackIds.length<=32 && o.stackIds.every(validId))
      result.stackIds=o.stackIds
    if (o.changed===true) result.changed=true
    if (o.ambiguous===true) result.ambiguous=true
    if (o.override!==undefined) {
      if (!kinds.includes(o.override)) throw Error()
      result.override=o.override
    }
    if (Array.isArray(o.natural) && o.natural.length===2 && o.natural.every(n=>validCoord(n) && n>0))
      result.natural=o.natural
    if (o.layer && Number.isSafeInteger(o.layer.order) && [o.layer.z,o.layer.parentZ].every(
      v=>typeof v==='string' && /^(auto|-?\d+)$/.test(v)))
      result.layer={order:o.layer.order,z:o.layer.z,parentZ:o.layer.parentZ}
    return result
  }
  function parseObservations(data,stored=false) {
    if (!stored && (data.format!=='ct-labyrinth-observations/4' || data.grid?.east!=='+x' ||
        data.grid?.north!=='+y' || data.grid?.anchor!=='top left')) throw Error()
    if (!Array.isArray(data.positions) || !Array.isArray(data.objects) ||
        (data.temporaryObjects!==undefined && !Array.isArray(data.temporaryObjects))) throw Error()
    const point=pair=>{
      if (stored) pair=parseKey(pair)
      if (!Array.isArray(pair) || pair.length!==2 || !pair.every(validCoord)) throw Error()
      return keyOf(pair)
    }
    const points=data.positions.map(point)
    const pendingPoints=(data.coordinateOnly||[]).map(point)
    const items=data.objects.concat(data.temporaryObjects||[]).map(cleanObject)
    const tags=Object.entries(data.classifications||{})
    if (tags.some(([id,label])=>!validId(id) || !kinds.includes(label))) throw Error()
    const visited=new Set(points)
    const walks=(data.stepped||[]).map(point)
    if (walks.some(k=>!visited.has(k))) throw Error()
    const attempts=(data.stalled||[]).map(([at,n])=>{
      if (!Number.isSafeInteger(n) || n<1) throw Error()
      return [point(at),n]
    })
    const portals=(data.portals||[]).map(({at,direction,id})=>{
      if (!onBoard(at) || typeof id!=='string' || !/^portal-[0-9a-f]{32}$/.test(id) ||
          !['PortalEntry','PortalExit'].includes(direction)) throw Error()
      return {at,direction,id}
    })
    return {points,items,tags,pendingPoints,walks,attempts,portals}
  }
  function mergeObservations({points,items,tags,pendingPoints,walks,attempts,portals=[]}) {
    for (const event of portals) portalEvents.set(event.id,event)
    for (const key of walks) stepped.add(key)
    for (const [key,n] of attempts) stalled.set(key,Math.max(n,stalled.get(key)||0))
    for (const key of points) { positions.add(key); coordinateOnly.delete(key) }
    for (const key of pendingPoints) if (!positions.has(key)) coordinateOnly.add(key)
    for (const o of items) {
      const key=objectKey(o),existing=objects.get(key)
      if (!existing) { objects.set(key,o); continue }
      for (const field of ['beforeArrival','coVisible','relocated','stackIds']) if (o[field] && !existing[field]) existing[field]=o[field]
      if (o.changed) existing.changed=true
      if (o.ambiguous || (existing.variant && o.variant && existing.variant!==o.variant)) existing.ambiguous=true
      if (o.variant && !existing.variant) existing.variant=o.variant
      if (o.views) existing.views=Math.max(existing.views||0,o.views)
    }
    for (const [id,label] of tags) if (!labelsById.has(id)) labelsById.set(id,label)
  }
  function mergeLocal() {
    const raw=localStorage.getItem(storageKey)
    if (!raw) return
    const saved=JSON.parse(raw)
    if (saved.version!==4) throw Error()
    mergeObservations(parseObservations(saved,true))
  }
  function persist() {
    try {
      mergeLocal()
      localStorage.setItem(storageKey,JSON.stringify({version:4,portals:[...portalEvents.values()],stepped:[...stepped],stalled:[...stalled],positions:[...positions],coordinateOnly:[...coordinateOnly],
        objects:[...objects.values()],classifications:Object.fromEntries(labelsById)}))
      storageWarning=''
    } catch { storageWarning='Storage unavailable · export before leaving' }
  }
  try { mergeLocal() } catch { storageWarning='Storage unavailable · memory only' }
  const workerURL='https://christmas-town-map.tuserver.workers.dev/map.json'
  // Device signing key and outbox live in IndexedDB, outside all export formats.
  const cloud={on:false,ready:false,busy:false,seen:new Set(),delay:3000}
  const cloudText=text=>{ $('cloudStatus').textContent=text }
  const encode64=buffer=>btoa(String.fromCharCode(...new Uint8Array(buffer)))
  function storeRequest(name,mode,fn) {
    return new Promise((resolve,reject)=>{
      const tx=cloud.db.transaction(name,mode)
      const result=fn(tx.objectStore(name))
      tx.oncomplete=()=>resolve(result?.result)
      tx.onabort=tx.onerror=()=>reject(Error('Local storage'))
    })
  }
  function planUpload(ms) {
    clearTimeout(cloud.timer)
    if(cloud.on) cloud.timer=setTimeout(()=>{cloud.timer=0;sendCloud()},ms)
  }
  async function initCloud() {
    cloud.db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('ct-labyrinth-v5',1)
      req.onupgradeneeded=()=>{req.result.createObjectStore('outbox');req.result.createObjectStore('settings')}
      req.onsuccess=()=>resolve(req.result)
      req.onerror=reject
    })
    cloud.on=!!await storeRequest('settings','readonly',s=>s.get('enabled'))
    if(cloud.on) await connectCloud()
    if(!cloud.on) cloudText('Local only')
  }
  async function connectCloud() {
    const algorithm={name:'ECDSA',namedCurve:'P-256'}
    const keys=await storeRequest('settings','readonly',s=>s.get('keys'))
    if(!keys) {
      const next=await crypto.subtle.generateKey(algorithm,false,['sign','verify'])
      await storeRequest('settings','readwrite',s=>s.add(next,'keys'))
    }
    cloud.keys=keys||await storeRequest('settings','readonly',s=>s.get('keys'))
    const raw=await crypto.subtle.exportKey('raw',cloud.keys.publicKey)
    cloud.key=encode64(raw)
    cloud.code=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('').slice(0,24)
    cloud.ready=false
    cloudText('Checking device…')
    planUpload(50)
  }
  async function postCloud(rows) {
    const url=new URL('/observations',workerURL).href
    const message=JSON.stringify({scope:'christmas-town-labyrinth/v1',at:Date.now(),rows})
    const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},cloud.keys.privateKey,new TextEncoder().encode(message))
    cloud.stage='network'
    const body=JSON.stringify({key:cloud.key,signature:encode64(signature),message})
    const headers={'Content-Type':'application/json'}
    const gm=typeof GM_xmlhttpRequest==='function'?GM_xmlhttpRequest:
      typeof GM!=='undefined' && typeof GM.xmlHttpRequest==='function'?GM.xmlHttpRequest.bind(GM):null
    let timeout
    try {
      const response=await Promise.race([
        typeof PDA_httpPost==='function'?PDA_httpPost(url,headers,body):
        gm?new Promise((resolve,reject)=>{
          const r=gm({method:'POST',url,headers,data:body,anonymous:true,redirect:'error',timeout:12000,
            onload:resolve,onerror:reject,ontimeout:reject,onabort:reject})
          r?.then?.(resolve,reject)
        }):fetch(url,{method:'POST',body,headers,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'}),
        new Promise((_,reject)=>{timeout=setTimeout(reject,15000)})
      ])
      if(Number(response.status)===403) return false
      const status=Number(response.status)
      if(status!==200) {
        if(Number.isInteger(status)&&status>=100&&status<=599) cloud.stage='HTTP '+status
        throw Error()
      }
      cloud.stage='invalid confirmation'
      const result=JSON.parse(response.responseText??await response.text())
      if(result.accepted!==rows.length||result.device!==cloud.code||!Number.isSafeInteger(result.stored)||
         result.stored<rows.length) throw Error()
      cloud.stored=result.stored
      return true
    } finally {clearTimeout(timeout)}
  }
  async function sendCloud() {
    if(!cloud.on||cloud.busy||!cloud.keys) return
    cloud.busy=true
    cloud.stage='queue storage'
    try {
      if(!await storeRequest('settings','readonly',s=>s.get('enabled'))) {
        cloud.on=false;return
      }
      const count=await storeRequest('outbox','readonly',s=>s.count())
      const keys=cloud.ready?await storeRequest('outbox','readonly',s=>s.getAllKeys(null,80)):[]
      cloud.stage='signing'
      if(!await postCloud(keys.map(k=>JSON.parse(k)))) {
        cloud.ready=false
        cloudText('Awaiting approval · '+count+' queued · '+cloud.code)
        planUpload(60000)
        return
      }
      cloud.ready=true
      cloud.stage='queue storage'
      if(keys.length) await storeRequest('outbox','readwrite',s=>{for(const k of keys) s.delete(k)})
      cloud.delay=3000
      const left=await storeRequest('outbox','readonly',s=>s.count())

      cloudText('D1 · '+cloud.stored+' stored · '+left+' queued')
      if(left) planUpload(keys.length?1500:0)
    } catch {
      cloud.delay=Math.min(120000,cloud.delay*2)
      cloudText('Upload interrupted · '+cloud.stage+' · retrying in '+cloud.delay/1000+'s')
      planUpload(cloud.delay)
    } finally {
      cloud.busy=false
      if(!cloud.on) cloudText('Paused · queued records retained')
    }
  }
  function cloudRows(points,items,events,withdrawn) {
    const rows=new Set()
    for(const o of withdrawn) rows.add(JSON.stringify([o.x,o.y,o.id,o.w,o.h,'Withdrawn']))
    for(const {at,id,direction} of events) rows.add(JSON.stringify([...at,id,1,1,direction]))
    for(const key of points) rows.add(JSON.stringify([...parseKey(key),'',1,1,stepped.has(key)?'Step':'Visit']))
    for(const o of items) {
      if(!o||temporary(o)||uncertain(o)||o.relocated||!validId(o.id)||!(o.views>=2||classification(o)!=='Unclassified')) continue

      let label=classification(o)
      if(label==='Unclassified' && o.transform==='none none none' && !o.override &&
         o.variant===o.id+':'+(30*o.w)+'x'+(30*o.h)+':0,0,'+(30*o.w)+','+(30*o.h) &&
         o.w*o.h<=2 && (!o.coVisible||o.beforeArrival)) {
        label=o.beforeArrival?'Approach':'Stable'
        if((stalled.get(keyOf([o.x,o.y]))||0)>=2) label='Resisted'
      }
      rows.add(JSON.stringify([o.x,o.y,o.id,o.w,o.h,label]))
    }
    return rows
  }
  function enqueueCloud(points,items,events=[],withdrawn=[]) {
    if(!cloud.on||!cloud.keys) return
    const fresh=[...cloudRows(points,items,events,withdrawn)].filter(k=>!cloud.seen.has(k))
    if(!fresh.length) return
    if(cloud.ready) cloudText('Connected · saving observations…')
    for(const k of fresh) cloud.seen.add(k)
    return storeRequest('outbox','readwrite',s=>{for(const k of fresh) s.put(1,k)}).then(()=>{
      if(cloud.ready&&!cloud.timer) planUpload(2500)
      return true
    }).catch(()=>{
      for(const k of fresh) cloud.seen.delete(k)
      cloudText('Queue storage failed · export a local backup')
      return false
    })
  }
  window.addEventListener('online',()=>planUpload(500))

  const initialized=initCloud().catch(()=>{cloud.on=false;cloudText('Local only · storage unavailable')})
  async function prepareDevice(){
    await initialized
    if(!cloud.db||cloud.on) return
    if(cloud.declined) return
    if(!confirm('Enable automatic Labyrinth uploads for this device? Terrain and visits go to D1. Portal locations are public. Cancel to record locally.')) {
      cloud.declined=true
      return
    }
    await storeRequest('settings','readwrite',s=>s.put(true,'enabled'))
    await connectCloud()
    cloud.on=true
    planUpload(50)
  }
  // Calibration observed in the Labyrinth: X starts at the board's left
  // edge, Y increases north from its midpoint. Check the label independently.
  function boardCenter(cols,rows,offset,pitch) {
    return [Math.floor(cols/2)-Math.round(offset[0]/pitch),500-Math.floor(rows/2)+Math.round(offset[1]/pitch)]
  }
  function project(data,terrainOnly=false) {
    const {layout,selection,items}=data
    const {offset,readout,hierarchy}=layout
    const [width,height]=hierarchy[0].display
    const pitch=height/1000
    const cols=Math.round(selection[0]/pitch), rows=Math.round(selection[1]/pitch)
    const aligned=n=>Math.abs(n-Math.round(n))*pitch<=0.5
    const grid=[selection[0]/pitch,selection[1]/pitch,...offset.map(n=>n/pitch)]
    if (!pitch || Math.abs(width-1001*pitch)>0.5 || (!terrainOnly &&
        (cols%2!==1 || rows%2!==1 || !grid.every(aligned)))) return {reason:'Waiting for grid alignment'}
    const center=boardCenter(cols,rows,offset,pitch)
    if (!terrainOnly && (!readout || keyOf(center)!==keyOf(readout))) return {reason:'Waiting for coordinate agreement',center}
    if (data.truncated && !Array.isArray(data.buffer)) return {reason:'Incomplete scan',center}
    const sightings=[],nodeKeys=new Map()
    for (const item of items.concat(data.buffer||[])) {
      if (item.onBoard===false || !item.id || !item.natural[0] || !item.opacity) continue
      const rel=item.xy.map((n,i)=>(n-offset[i])/pitch)
      const span=item.display.map(n=>n/pitch)
      if (![...rel,...span].every(aligned) || span.some(n=>n<0.99)) continue
      const [w,h]=span.map(Math.round)
      const x=Math.round(rel[0]), y=500-Math.round(rel[1])
      if (x<0||x+w>1001||y>500||y-h< -500) continue
      if (item.onBoard!==true && item.xy.some((n,i)=>n<-.5 || n+item.display[i]>selection[i]+.5)) continue
      sightings.push({x,y,id:item.id,w,h,natural:item.natural,variant:item.variant,
        layer:{order:item.order,z:item.z,parentZ:data.containers?.[item.parent]?.z||'auto'},
        transform:[item.transform,item.rotate,item.scale].join(' ')})
      nodeKeys.set(objectKey(sightings[sightings.length-1]),item.node)
    }
    return {center,cols,rows,sightings,nodeKeys}
  }

  // During a scroll animation the camera can be between tiles. The board's
  // own grid remains usable when multiple previously aligned anchors agree.
  // This path never records a visit or derives a position from the camera.
  function bufferedTerrain(data,prior) {
    if(prior?.series!==data.series||!prior.present) return []
    const frame=project(data,true)
    if(frame.reason) return []
    const terrain=frame.sightings.filter(o=>pattern(o))
    const matching=new Set(terrain.filter(o=>prior.present.has(objectKey(o))).map(o=>keyOf([o.x,o.y])))
    return matching.size>=3?terrain:[]
  }

  const newTrail=()=>({seenAway:new Set(),arrived:new Set(),series:null})
  const newMotion=()=>({diagonals:[],jumps:[],turns:[],steps:0})
  function classifyMove(stats,previous,center,at,mode) {
    const delta=center.map((n,i)=>n-previous.center[i])
    const [dx,dy]=delta.map(Math.abs)
    if (!dx && !dy) return previous.direction
    const event={from:previous.center,to:center,elapsedMs:at,mode}
    if (dx+dy===1) stats.steps++
    else if (dx===1 && dy===1) stats.diagonals.push(event)
    else { stats.jumps.push(event); return null }
    if (previous.direction && keyOf(previous.direction)!==keyOf(delta))
      stats.turns.push({at:previous.center,elapsedMs:at,from:previous.direction,to:delta,mode})
    return delta
  }
  function annotateFrame(trail,data,frame) {
    if (trail.series!==data.series) {
      trail.series=data.series
      trail.seenAway.clear()
      trail.arrived.clear()
    }
    const here=keyOf(frame.center)
    const ids=new Map()
    for (const o of frame.sightings) {
      const key=keyOf([o.x,o.y])
      if (!ids.has(key)) ids.set(key,new Set())
      ids.get(key).add(o.id)
    }
    for (const o of frame.sightings) {
      const key=keyOf([o.x,o.y])
      if (ids.get(key).size>1) {
        o.coVisible=true
        if (ids.get(key).size<=32) o.stackIds=[...ids.get(key)].sort()
      }
      if (trail.arrived.has(key)) continue
      if (key!==here) { if(!o.coVisible) trail.seenAway.add(objectKey(o)) }
      else if (trail.seenAway.has(objectKey(o))) o.beforeArrival=true
    }
    trail.arrived.add(here)
  }
  function compareViews(data,frame,prior,index,onChange) {
    const {center,sightings}=frame
    const here=keyOf(center)
    // Compare only consecutive complete views. Disappearance may also mean occlusion.
    const present=new Set(sightings.map(objectKey))
    const moved=new Set()
    const landed=prior?.series!==data.series || prior.here!==here
    if (prior?.series===data.series && sightings.length && !data.items.some(i=>i.onBoard && !i.natural[0])) {
      const left=center[0]-Math.floor(frame.cols/2),top=center[1]+Math.floor(frame.rows/2)
      for (const key of prior.present) {
        const o=index.get(key)
        if (!present.has(key) && o.x>=left && o.x+o.w<=left+frame.cols && o.y<=top && o.y-o.h>=top-frame.rows) {
          const node=prior.nodeKeys.get(key)
          const match=node!=null && sightings.find(next=>next.id===o.id && frame.nodeKeys.get(objectKey(next))===node)
          // The viewport mask can clip perimeter sprites even at exact grid alignment.
          const edge=o.x===left || o.x+o.w===left+frame.cols || o.y===top || o.y-o.h===top-frame.rows
          if (edge && !match) continue
          o.changed=true
          if(!pattern(o) && o.views>=2) enqueueCloud([],[],[],[o])
          if (match) { o.relocated=true; moved.add(objectKey(match)) }
          onChange()
        }
      }
    }
    return {moved,landed,next:{series:data.series,here,present,nodeKeys:frame.nodeKeys}}
  }
  function observe(data,frame=project(data)) {
    synced=!frame.reason
    if (!synced) {
      attempt=null
      resetHoldClock()
      session.held++
      session.holdReason=frame.reason==='Waiting for coordinate agreement' && !data.layout.readout
        ? 'Scroll until the coordinate bar above the maze is visible.' : frame.reason
      data.mapping={state:frame.reason,center:frame.center}
      const added=[]
      for(const o of bufferedTerrain(data,priorView)) {
        const id=objectKey(o)
        if(objects.has(id)) continue
        o.views=1
        objects.set(id,o)
        added.push(o)
      }
      if(added.length) {
        data.mapping.bufferedTerrain=added.length
        session.newObjects+=added.length
        scheduleWrite()
        enqueueCloud([],added)
      }
      return
    }
    const {center,sightings}=frame
    annotateFrame(liveTrail,data,frame)
    let direction
    if (previous && previous.series===data.series) {
      direction=classifyMove(session.motion,previous,center,data.elapsedMs,data.mode)
      const distance=center.reduce((n,v,i)=>n+Math.abs(v-previous.center[i]),0)
      if (distance===1) {
        stepped.add(keyOf(previous.center))
        stepped.add(keyOf(center))
        enqueueCloud([keyOf(previous.center)],[])
        scheduleWrite()
      }
      if (distance>1) session.gaps.push({from:previous.center,to:center,elapsedMs:data.elapsedMs})
    }
    previous={series:data.series,center,at:data.elapsedMs,direction}
    current={center,cols:frame.cols,rows:frame.rows}
    const before=positions.size+objects.size
    const here=keyOf(center)
    if (coordinateOnly.delete(here)) {
      if (revisitKeys.has(here))
        session.revisited.push(center)
      scheduleWrite()
    }
    positions.add(here)
    const {moved,landed,next}=compareViews(data,frame,priorView,objects,()=>{
      scheduleWrite()
    })
    priorView=next
    session.accepted++
    for (const o of sightings) {
      const key=objectKey(o)
      if (moved.has(key)) {
        o.changed=o.relocated=true
        if (objects.has(key)) Object.assign(objects.get(key),{changed:true,relocated:true})
      }
      if (objects.has(key)) {
        const old=objects.get(key)
        for (const field of ['coVisible','beforeArrival','stackIds']) if (o[field] && !old[field]) {
          old[field]=o[field]
          scheduleWrite()
        }
        if (landed || !old.views) { old.views=(old.views||0)+1; scheduleWrite() }
        if (old.variant && o.variant && old.variant!==o.variant) {
          old.ambiguous=true
          if(!pattern(old)) enqueueCloud([],[],[],[old])
          scheduleWrite()
        }
        if (!old.natural || (!old.variant && o.variant)) {
          Object.assign(objects.get(key),o)
          scheduleWrite()
        }
        continue
      }
      o.views=1
      objects.set(key,o)
      session.newObjects++
    }
    if(cloud.on) {
      enqueueCloud([here],sightings.map(o=>objects.get(objectKey(o))))
    }
    session.buffered=data.buffer?.length||0
    data.mapping={state:'aligned',center,observations:sightings.length}
    if (before!==positions.size+objects.size) scheduleWrite()
  }
  function download(filename,content) {
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([content],{type:'application/json'}))
    link.download=filename
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }

  $('export').onclick=()=>{
    flush()
    const map={format:'ct-labyrinth-observations/4',grid:{east:'+x',north:'+y',anchor:'top left'},
      classifications:Object.fromEntries(labelsById),stepped:[...stepped].map(parseKey),
      stalled:[...stalled].map(([k,n])=>[parseKey(k),n]),session,portals:[...portalEvents.values()],
      coordinateOnly:[...coordinateOnly].map(parseKey),positions:[...positions].map(parseKey),
      objects:[...objects.values()].filter(o=>!temporary(o)),temporaryObjects:[...objects.values()].filter(temporary)}
    download('labyrinth-'+Date.now()+'.json','{"format":"ct-labyrinth-bundle/1","version":"5.4.0","map":'+JSON.stringify(map)+',"diagnostics":'+report()+'}')
  }
  function renderStatus(message){
    $('status').textContent=storageWarning||message
    $('start').hidden=recording
    $('stop').hidden=!recording
    $('export').hidden=recording
  }
  // A direction can support a no-motion hint only. Never infer a successful step from input.
  let attempt=null,heldIntent=null
  function trackIntent(id,delta) {
    if (heldIntent && keyOf(heldIntent.delta)!==keyOf(delta))
      metrics.intentChanges.push({at:elapsed(),from:heldIntent.delta,to:delta})
    heldIntent={id,delta,since:elapsed()}
  }
  function resetHoldClock() {
    if (heldIntent) heldIntent.since=elapsed()
  }
  function targetDelta(event) {
    const r=view.getBoundingClientRect()
    const dx=Math.round(((event.clientX-r.left)/r.width-.5)*current.cols)
    const dy=Math.round((.5-(event.clientY-r.top)/r.height)*current.rows)
    if (event.clientX<r.left || event.clientX>=r.right || event.clientY<r.top || event.clientY>=r.bottom) return null
    return (dx===0)!==(dy===0)?[Math.sign(dx),Math.sign(dy)]:null
  }
  function settleAttempt() {
    const a=attempt
    if (!a || !recording || document.hidden || !document.hasFocus() || presses.size) return
    tick(true)
    if (attempt!==a || !synced || !recording || series!==a.series || keyOf(current.center)!==a.origin) return
    attempt=null
    if (positions.has(a.target) || coordinateOnly.has(a.target)) return
    metrics.noMotion.push({at:elapsed(),origin:parseKey(a.origin),target:parseKey(a.target),kind:a.kind})
    stalled.set(a.target,(stalled.get(a.target)||0)+1)
    if(stalled.get(a.target)===2) enqueueCloud([],Array.from(objects.values()).filter(o=>keyOf([o.x,o.y])===a.target))
    scheduleWrite()
  }
  const HOLD=350, TAIL=1250, WINDOW=3000
  const presses=new Map()
  let liveTrail,priorView,revisitKeys,metrics,raf=0,until=0,writeTimer=0,labelNode=null,labelChanged=false
  let labels=[],waiting=[],priorLabel=null,priorOffset=null,gridPoint=null,motion=null
  let lastInput=null,lastGraphic=null,settleTimer=0,passedPoint=null
  const elapsed=()=>Math.round(performance.now()-started)
  const mode=()=>presses.size
    ? ([...presses.values()].some(p=>elapsed()-p.at>=HOLD)?'continuous':'press')
    : performance.now()<until?'settling':'idle'

  function flush() {
    if (!writeTimer) return
    clearTimeout(writeTimer)
    writeTimer=0
    persist()
  }
  function scheduleWrite() {
    if (!writeTimer) writeTimer=setTimeout(flush,750)
  }
  function animate() {
    raf=0
    if (!recording || document.hidden) return
    tick()
    if (recording && (presses.size || performance.now()<until)) requestFrame()
  }
  function requestFrame() {
    if (!raf && recording && !document.hidden) raf=requestAnimationFrame(animate)
  }
  function boost(ms=TAIL) {
    until=Math.max(until,performance.now()+ms)
    requestFrame()
  }
  function beginInput(id,type,event) {
    if (!recording || !view || presses.has(id)) return
    const at=elapsed()
    const entry={type,at,rapid:lastInput!==null && at-lastInput<HOLD}
    attempt=heldIntent=null
    if (!presses.size && !entry.rapid && synced && current && !motion && event.isTrusted &&
        !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      const delta=type==='keyboard'?({ArrowUp:[0,1],KeyW:[0,1],ArrowDown:[0,-1],KeyS:[0,-1],
        ArrowLeft:[-1,0],KeyA:[-1,0],ArrowRight:[1,0],KeyD:[1,0]})[id]:targetDelta(event)
      if (delta) {
        trackIntent(id,delta)
        const r=view.getBoundingClientRect()
        const near=type==='keyboard' || (Math.abs((event.clientX-r.left)/r.width-.5)*current.cols<1.5 &&
          Math.abs((event.clientY-r.top)/r.height-.5)*current.rows<1.5)
        if (near) attempt={id,series,kind:'tap',origin:keyOf(current.center),target:keyOf(current.center.map((n,i)=>n+delta[i]))}
      }
    }
    lastInput=at
    presses.set(id,entry)
    metrics.inputs.push(entry)
    boost()
  }
  function endInput(id,cancelled=false) {
    const entry=presses.get(id)
    if (!entry) return
    presses.delete(id)
    entry.durationMs=elapsed()-entry.at
    entry.kind=entry.durationMs>=HOLD?'hold':'tap'
    entry.cancelled=cancelled
    if (cancelled || attempt?.id!==id || entry.kind!=='tap') attempt=null
    // One independent vote per release, and only after a stationary tail in a known direction.
    if (!cancelled && entry.kind==='hold' && heldIntent?.id===id && synced && current &&
        !motion && elapsed()-heldIntent.since>=TAIL && priorLabel===keyOf(current.center)) {
      attempt={id,series,kind:'hold',origin:keyOf(current.center),
        target:keyOf(current.center.map((n,i)=>n+heldIntent.delta[i]))}
    }
    heldIntent=null
    if (recording) {
      boost()
      clearTimeout(settleTimer)
      if (!presses.size) settleTimer=setTimeout(()=>{
        if (recording && !presses.size) { dirty=true; if (attempt) settleAttempt(); else tick() }
      },TAIL)
    }
  }
  function cancelInputs() {
    attempt=heldIntent=null
    for (const id of presses.keys()) endInput(id,true)
  }
  const passive={capture:true,passive:true}
  const excluded='input,textarea,select,[contenteditable],[role=textbox],[role=log],[role=dialog],a[href],button[type=submit]'
  document.addEventListener('pointerdown',e=>{
    if (!recording || !view?.contains(e.target) || e.button!==0 || e.target.closest(excluded)) return
    beginInput(e.pointerId,['mouse','touch','pen'].includes(e.pointerType)?e.pointerType:'pointer',e)
  },passive)
  document.addEventListener('pointermove',e=>{
    if (heldIntent?.id!==e.pointerId || !current || !view || !presses.has(e.pointerId)) return
    const delta=targetDelta(e)
    if (!delta) { attempt=heldIntent=null; return }
    if (keyOf(delta)!==keyOf(heldIntent.delta)) {
      attempt=null
      trackIntent(e.pointerId,delta)
    }
  },passive)
  document.addEventListener('pointerup',e=>endInput(e.pointerId),passive)
  document.addEventListener('pointercancel',e=>endInput(e.pointerId,true),passive)
  document.addEventListener('keydown',e=>{
    if (!recording || !view || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
        !(e.target===document.body || view.contains(e.target)) || e.target.closest(excluded)) return
    if (/^(Arrow(Left|Right|Up|Down)|Key[WASD])$/.test(e.code)) beginInput(e.code,'keyboard',e)
  },passive)
  document.addEventListener('keyup',e=>endInput(e.code),passive)
  window.addEventListener('blur',cancelInputs)
  window.addEventListener('pagehide',()=>{cancelInputs(); flush()})

  const labelObserver=new MutationObserver(records=>{
    if (!recording || !view || outside || crossingIntent) return
    labelChanged=true
    const latest=labelPair(labelNode,view.getBoundingClientRect())
    // Multiple plain-text replacements may arrive together before the next animation frame.
    if (latest) for (const record of records) {
      const text=record.type==='characterData'?record.oldValue:
        record.addedNodes.length===1 && record.addedNodes[0].nodeType===3?record.addedNodes[0].data:null
      noteLabel(numericPair(text))
    }
    noteLabel(latest)
    boost()
  })
  function watchLabel(el) {
    if (el===labelNode) return
    labelObserver.disconnect()
    labelNode=el
    if (el) labelObserver.observe(el,{childList:true,characterData:true,characterDataOldValue:true,subtree:true})
  }
  function noteLabel(pair) {
    if (!pair || keyOf(pair)===priorLabel) return
    attempt=null
    resetHoldClock()
    priorLabel=keyOf(pair)
    const at=elapsed()
    labels.push({key:priorLabel,at})
    if (!positions.has(priorLabel)) {
      if (coordinateOnly.has(priorLabel)) revisitKeys.add(priorLabel)
      coordinateOnly.add(priorLabel)
      scheduleWrite()
    }
    if (metrics) metrics.coordinateUpdates.push({at,position:pair,afterInputMs:lastInput===null?null:at-lastInput})
  }
  function closeMotion() {
    if (!motion) return
    motion.durationMs=motion.last-motion.at
    metrics.movements.push(motion)
    motion=null
  }
  function resetTracking() {
    attempt=heldIntent=null
    closeMotion()
    labels=[]
    waiting=[]
    passedPoint=gridPoint=priorOffset=priorLabel=lastInput=lastGraphic=null
    labelChanged=false
    watchLabel(null)
  }

  // Each animation frame reads two rectangles. Full scans wait for an
  // observed grid landing, a settled board, or a relevant rendering change.
  function track(offset,pitch) {
    const at=elapsed()
    const changed=priorOffset && keyOf(offset)!==keyOf(priorOffset)
    if (changed) {
      attempt=null
      resetHoldClock()
      boost(450)
      if (!motion) motion={at,last:at,mode:mode(),afterInputMs:lastInput===null?null:at-lastInput}
      motion.last=at
    } else if (motion && at-motion.last>=180) closeMotion()
    priorOffset=offset
    const point=offset.map(n=>Math.round(n/pitch))
    const aligned=offset.every((v,i)=>Math.abs(v-point[i]*pitch)<=.5)
    // Log passage between two fractional frames without inventing a tile
    // observation. Only a real aligned snapshot can be mapped.
    if (!aligned) {
      if (!passedPoint) return false
      const crossed=offset.map((v,i)=>{
        const distance=(v-passedPoint[i]*pitch)/pitch
        return Math.trunc(distance)
      })
      if (!crossed.some(Boolean)) return false
      passedPoint=passedPoint.map((v,i)=>v+crossed[i])
      metrics.passes.push({at,delta:crossed,mode:mode()})
      return true
    }
    passedPoint=point
    const crossed=gridPoint && keyOf(gridPoint)!==keyOf(point)
    if (crossed) {
      const delta=point.map((v,i)=>v-gridPoint[i])
      metrics.crossings.push({at,delta,mode:mode(),cells:Math.abs(delta[0])+Math.abs(delta[1]),
        afterInputMs:lastInput===null?null:at-lastInput})
    }
    gridPoint=point
    return !!crossed
  }

  // Match actual label transitions to observed board frames, in order.
  // Never reuse a consumed label or cross an accepted position/series boundary.
  function reconcile(data) {
    const now=data.elapsedMs
    const fresh=entry=>now-entry.at<=WINDOW
    labels=labels.filter(fresh)
    waiting=waiting.filter(fresh)
    noteLabel(data.layout.readout)
    const frame=project(data)
    const canMatch=!!previous && previous.series===data.series
    if (canMatch) {
      for (const entry of waiting.slice()) {
        if (entry.at<previous.at || entry.key===keyOf(previous.center)) continue
        const label=labels.find(l=>l.key===entry.key && l.at>=previous.at)
        if (!label) continue
        const raw=JSON.parse(samples[entry.index])
        acceptRecovered(raw,entry.center,label)
        const encoded=JSON.stringify(raw)
        bytes+=encoded.length-samples[entry.index].length
        samples[entry.index]=encoded
        labels=labels.slice(labels.indexOf(label)+1)
        waiting=waiting.filter(w=>w.index>entry.index)
      }
    }
    if (!frame.reason) {
      const duplicate=canMatch && keyOf(previous.center)===keyOf(frame.center)
      const since=previous?.at
      observe(data,frame)
      if (duplicate) {
        // Preserve leading labels for the next landing, without reusing the current label.
        labels=labels.filter(l=>l.key!==keyOf(frame.center) && l.at>=since)
        previous.at=since
      } else labels=[]
      waiting=[]
    } else if (canMatch && frame.reason==='Waiting for coordinate agreement' && !data.truncated &&
               keyOf(frame.center)!==keyOf(previous.center)) {
      const key=keyOf(frame.center)
      const label=labels.find(l=>l.key===key && l.at>=previous.at && now-l.at<=WINDOW)
      if (label) {
        acceptRecovered(data,frame.center,label)
        labels=labels.slice(labels.indexOf(label)+1)
        waiting=[]
      } else {
        observe(data,frame)
        waiting.push({key,center:frame.center,index:samples.length,at:now})
      }
    } else observe(data,frame)
  }

  function acceptRecovered(data,center,label) {
    const frame=project({...data,layout:{...data.layout,readout:center}})
    if (frame.reason) return
    if (data.mapping) session.held--
    observe(data,frame)
    data.mapping.state='recovered'
    data.mapping.labelAtMs=label.at
    data.mapping.coordinateDelayMs=label.at-data.elapsedMs
    session.recovered++
  }

  function detach() {
    resetTracking()
    cancelInputs()
    observer.disconnect()
    board=view=last=null
    if (recording) synced=false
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
  document.addEventListener('load',event=>{
    if (recording && event.target.localName==='img' && view?.contains(event.target)) {
      dirty=true
      boost(250)
    }
  },passive)

  // Use the same grid + coordinate agreement as the terrain recorder.
  function portalCenter() {
    if (!board?.isConnected || !view?.contains(board)) return
    const r=view.getBoundingClientRect()
    if (!r.width || !r.height) return
    const frame=project({layout:layout(),selection:[r.width,r.height],items:[]})
    if (!frame.reason && onBoard(frame.center)) return frame.center
  }
  function onBoard(p) {
    return Array.isArray(p)&&p.length===2&&p.every(Number.isInteger)&&
      p[0]>=0&&p[0]<=1000&&p[1]>=-499&&p[1]<=500
  }
  function savePortal(direction,at) {
    const id='portal-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
    const event={id,direction,at}
    portalEvents.set(id,event)
    metrics.portals.push({...event,elapsedMs:elapsed()})
    crossingIntent=null
    outside=direction==='PortalExit'
    resetTracking()
    current=previous=priorView=last=null
    synced=false
    signature=''
    dirty=true
    series++
    persist()
    enqueueCloud([],[],[event])
    renderStatus('Enter/Exit saved at '+keyOf(at)+'. '+(outside?'Waiting for entry.':'Recording inside.'))
  }
  function armPortal(direction) {
    const from=portalCenter() || (!outside && synced && current?.center)
    if (!from && direction==='PortalExit') {
      renderStatus('Wait for an aligned Labyrinth position before leaving.')
      return
    }
    crossingIntent={direction,from,board,until:Date.now()+15000}
    renderStatus('Waiting for portal transfer…')
  }
  document.addEventListener('click',e=>{
    if (!recording || e.target===host || !(e.target instanceof Element)) return
    const el=e.target.closest('button,a,[role=button],[data-portal-action],input[type=submit],input[type=button]')
    if (!el || el.closest('[role=log],[contenteditable],[aria-disabled=true]')) return
    const clean=s=>s?.trim().toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'')||''
    const action=clean(el.dataset.portalAction||el.getAttribute('aria-label')||el.textContent||el.value||el.title)
    if (/^(cancel|no|stay|back|close)$/.test(action)) { crossingIntent=null; return }
    const dialog=el.closest('dialog,[role=dialog],.modal,.ui-dialog')
    const confirm=/^(yes|ok|confirm|enter|exit|leave|use|continue|travel)$/.test(action)
    const prompt=confirm && dialog ? clean(dialog.textContent) : ''
    const text=prompt||action
    if (text.length>300) return
    const named=/\b(enter|leave|exit) (?:the )?(?:christmas town )?labyrinth\b/.exec(text)
    const generic=/^(?:use|enter|exit|go through|travel through) (?:the )?portal$/.test(action) ||
      /\b(?:use|enter|exit|go through|travel through) (?:this |the )?portal\b/.test(prompt)
    if (!named && !generic) return
    armPortal((named?named[1]==='enter':outside)?'PortalEntry':'PortalExit')
  },true)
  function checkPortal() {
    const intent=crossingIntent
    if (intent && Date.now()>intent.until) {
      crossingIntent=null
      renderStatus('Portal transfer unconfirmed.')
    } else if (intent) {
      const next=portalCenter()
      if (!next) return true
      const changed=intent.from && keyOf(next)!==keyOf(intent.from)
      const jump=changed && next.some((n,i)=>Math.abs(n-intent.from[i])>1)
      if (jump || (board!==intent.board && (changed || !intent.from))) {
        savePortal(intent.direction,intent.direction==='PortalEntry'?next:intent.from)
      } else {
        // Walking after a cancelled prompt must not accumulate into a jump.
        if (!changed) return true
        crossingIntent=null
      }
    }
    return outside
  }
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
    if ((outside || crossingIntent) && checkPortal()) return
    const bounds=[r.width,r.height,b.width,b.height,innerWidth,innerHeight].join()
    if (pending!==null && bounds!==pending) {
      resetTracking()
      last=null
      series++
      signature=''
      dirty=true
    }
    pending=bounds
    const offset=[round(b.left-r.left),round(b.top-r.top)]
    const crossing=track(offset,b.height/1000)
    // A replaced header may leave the previous node detached mid-hold.
    if (labelNode && !labelNode.isConnected) {
      watchLabel(null)
      labelChanged=true
    }
    if (labelChanged) noteLabel(labelPair(labelNode,r))
    const fractional=offset.some(n=>Math.abs(n-Math.round(n*1000/b.height)*b.height/1000)>.5)
    const pitch=b.height/1000
    const mismatch=priorLabel && priorLabel!==keyOf(boardCenter(Math.round(r.width/pitch),Math.round(r.height/pitch),offset,pitch))
    if (!force && last && !crossing) {
      if (fractional && motion && now-started-motion.last<180) return
      // Keep watching the label and offset at frame rate. Avoid repeating identical DOM scans.
      if (mismatch && !dirty && !labelChanged && keyOf(offset)===keyOf(last.layout.offset) &&
          now-lastCheck<240) { metrics.skippedScans++; return }
      if (!labelChanged && now-lastCheck<(mismatch?45:dirty?90:synced?600:180)) return
    }
    labelChanged=false
    if (mismatch && now-lastCheck<180) metrics.fastChecks++
    metrics.scans++
    lastCheck=now
    dirty=false
    const geometry=layout()
    noteLabel(geometry.readout)
    const data=inspect()
    data.layout=geometry
    // An image replacement can leave all sprites undecoded on the first
    // animation frame. Check again without losing the observed board step.
    if (data.items.some(i=>!i.natural[0])) dirty=true
    const fingerprint=JSON.stringify(data)
    if (signature===fingerprint && (!force || (!added && !removed))) return
    signature=fingerprint
    data.series=series
    data.elapsedMs=Math.round(now-started)
    data.mutations={added,removed}
    added=removed=0
    if (last) {
      data.comparison=compare(last,data)
      data.movement=movement(last,data)
    }
    const graphic=data.items.map(i=>[i.id,i.xy,i.display,i.natural,i.transform].join()).join('|')
    if (lastGraphic!==null && graphic!==lastGraphic) {
      const cross=metrics.crossings[metrics.crossings.length-1]
      metrics.graphicUpdates.push({at:data.elapsedMs,afterInputMs:lastInput===null?null:data.elapsedMs-lastInput,
        afterCrossingMs:cross?data.elapsedMs-cross.at:null})
    }
    lastGraphic=graphic
    data.mode=mode()
    reconcile(data)
    last=data
    // Store compact strings instead of keeping every DOM snapshot alive.
    const encoded=JSON.stringify(data)
    samples.push(encoded)
    bytes+=encoded.length
    trimSamples()

    renderStatus((synced?current.center.join(','):'Waiting for alignment')+' · '+(dropped+samples.length)+' samples')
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
    if(cloud.ready && cloud.delay===3000) planUpload(200)
    clearTimeout(settleTimer)
    cancelAnimationFrame(raf)
    raf=until=0
    flush()
    detach()

    renderStatus(message)
  }
  $('start').onclick=async()=>{
    $('start').disabled=true
    try { await prepareDevice() } catch { cloudText('Local only · pairing unavailable') }
    $('start').disabled=false
    startRecording()
  }
  function startRecording() {
    if (recording) return
    outside=false
    crossingIntent=null
    current=previous=null
    synced=false
    priorView=null
    revisitKeys=new Set(coordinateOnly)
    liveTrail=newTrail()
    samples.length=bytes=dropped=0
    started=performance.now()
    session={motion:newMotion(),revisited:[],accepted:0,held:0,recovered:0,newObjects:0,gaps:[]}
    metrics={portals:[],intentChanges:[],noMotion:[],skippedScans:0,fastChecks:0,version:'5.4.0',holdMs:HOLD,settlingMs:TAIL,bufferMs:WINDOW,inputs:[],movements:[],
        crossings:[],passes:[],coordinateUpdates:[],graphicUpdates:[],scans:0}
    recording=true
    renderStatus('Waiting for alignment')
    retryAt=0
    timer=setInterval(()=>{if (!raf) tick()},90)
    tick(true)
  }
  $('stop').onclick=()=>{
    mutations(observer.takeRecords())
    tick(true)
    if (recording) finish('Recording stopped.')
  }
  document.addEventListener('visibilitychange',()=>{
    if (!recording) return
    if (document.hidden) { flush(); cancelAnimationFrame(raf); raf=0 }
    tick(true)
  })
})()
