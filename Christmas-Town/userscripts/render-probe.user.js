// ==UserScript==
// @name         Christmas Town — Map rendering probe
// @namespace    https://github.com/RelaxSweety/Torn-Scripts
// @version      4.1.0
// @updateURL    https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @downloadURL  https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @description  Automatic Mapper v4.1 for the Labyrinth. Compare local observations with GitHub and export diagnostics.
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
      #summary{color:#d4f1ec} #status{font-size:12px;color:#bfd1e3}
      details{margin:8px 0;font-size:13px} summary,a{color:#82efcb;cursor:pointer}
      pre{font:15px/1.15 monospace;letter-spacing:4px;text-align:center;overflow:auto}
      #open{max-width:85vw;font-size:12px}
      [hidden]{display:none!important}
    </style>
    <button id="open">Mapper</button>
    <section hidden>
      <b>Labyrinth · Automatic Mapper v4.1</b>
      <p id="status" role="status">Only start inside the Labyrinth. Observations stay on this device.</p>
      <button id="start">Start recording</button><button id="stop" disabled>Stop recording</button>
      <button id="hide">Minimize</button>
      <p id="summary"></p>
      <details><summary>Coverage map · North ↑</summary>
        <pre id="coverage"></pre>
        V verified · P published · L prior local · + new local · ! review · · unseen
        <p>Local marks are observed positions or object anchors. Terrain is unverified.</p>
        <a href="https://christmas-town-map.tuserver.workers.dev/" target="_blank" rel="noopener noreferrer">Open published map</a>
      </details>
      <button id="refresh">Check GitHub</button>
      <button id="viewMap">View map JSON</button><button id="exportMap">Export map</button>
      <details><summary>Local storage</summary>
        <p>This browser stores Labyrinth observations on the Torn site. Export before clearing.</p>
        <button id="forget" disabled>Erase local map</button>
      </details>
      <p>Recording diagnostics</p>
      <button id="save" disabled>Save JSON</button><button id="show" disabled>View JSON</button>
      <button id="clear" disabled>Reset recording</button>
      <textarea hidden readonly aria-label="Local JSON report"></textarea>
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
  const report=()=>'{"format":"ct-render-probe/3","units":"CSS px from viewport top left, right/down positive","adaptive":'+JSON.stringify({...metrics,recovered:session?.recovered,unresolvedGaps:session?.gaps})+',"samples":[\n'+samples.join(',\n')+'\n]}'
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
        items.push({...describe(el,r,style),node:identity(el),onBoard:board.contains(el),id:assetId(el),natural:[el.naturalWidth,el.naturalHeight],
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
  function labelPair(el,box) {
    if (!el?.isConnected || el.closest('input,textarea,[role=log],[contenteditable],a[href*="profiles.php"]')) return null
    const r=el.getBoundingClientRect()
    if (!r.width || !r.height || r.height>65 || r.width>box.width+32 || r.bottom>box.top+3 ||
        r.bottom<box.top-65 || r.left>=box.right || r.right<=box.left || r.bottom<=0) return null
    const m=el.innerText?.trim().match(/^(?:x\s*[:=]?\s*)?(-?\d{1,5})\s*[,;|]\s*(?:y\s*[:=]?\s*)?(-?\d{1,5})$/i)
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
        for (let depth=0;el && depth<3;el=el.parentElement,depth++) {
          if (el===host || el.closest('input,textarea,[role=log],[contenteditable],a[href*="profiles.php"]')) break
          const r=el.getBoundingClientRect()
          if (r.height>65 || r.width>box.width+32 || r.bottom>box.top+3) break
          const pair=labelPair(el,box)
          if (pair) pairs.set(keyOf(pair),{pair,el})
        }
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
  const storageKey='ct.labyrinth.observations.v4'
  const repo='RelaxSweety/Torn-Scripts'
  const path='Christmas-Town/data/map.json'
  const objects=new Map(), positions=new Set(), anchors=new Set()
  let published=null, revision=null, sourceStatus='GitHub · unchecked', storageWarning=''
  let current=null, synced=false, baseline=new Set(), previous=null, session=null
  const keyOf=pair=>pair.join(',')
  const parseKey=key=>key.split(',').map(Number)
  const objectKey=o=>[o.x,o.y,o.id,o.w,o.h,o.transform].join('|')
  const known=()=>new Set([...positions,...anchors])

  function mergeLocal() {
    const raw=localStorage.getItem(storageKey)
    if (!raw) return
    const saved=JSON.parse(raw)
    if (saved.version!==4) throw Error('Unknown local map')
    for (const key of saved.positions) if (/^-?\d+,-?\d+$/.test(key)) positions.add(key)
    for (const o of saved.objects) {
      if (!Number.isInteger(o.x) || !Number.isInteger(o.y) || !/^img-[0-9a-f]{16}$/.test(o.id)) continue
      objects.set(objectKey(o),o)
      anchors.add(keyOf([o.x,o.y]))
    }
  }
  function persist() {
    try {
      mergeLocal()
      localStorage.setItem(storageKey,JSON.stringify({version:4,positions:[...positions],objects:[...objects.values()]}))
      storageWarning=''
    } catch { storageWarning='Storage unavailable · export before leaving' }
  }
  try { mergeLocal() } catch { storageWarning='Storage unavailable · memory only' }

  // These public reads never include game cookies, URLs or observations.
  async function refreshPublished() {
    if ($('refresh').disabled) return
    $('refresh').disabled=true
    sourceStatus='Checking GitHub…'
    updatePanel()
    const controller=new AbortController()
    const timeout=setTimeout(()=>controller.abort(),12000)
    async function read(url) {
      const response=await fetch(url,{signal:controller.signal,credentials:'omit',cache:'no-store',
        redirect:'error',referrerPolicy:'no-referrer'})
      if (!response.ok) throw Error('Unavailable')
      return response.json()
    }
    try {
      const [head]=await read('https://api.github.com/repos/'+repo+'/commits?sha=main&path='+
        encodeURIComponent(path)+'&per_page=1&check='+Date.now())
      if (!/^[a-f0-9]{40}$/.test(head.sha)) throw Error('Invalid revision')
      const map=await read('https://raw.githubusercontent.com/'+repo+'/'+head.sha+'/'+path)
      if (map.version!==1 || !Array.isArray(map.tiles) || !map.tiles.length ||
          map.grid?.north!=='+y' || map.grid?.east!=='+x') throw Error('Invalid grid')
      const index=new Map()
      for (const row of map.tiles) {
        const [x,y,type,,,walk,,status]=row
        const key=keyOf([x,y])
        if (index.has(key) || !Number.isSafeInteger(x) || !Number.isSafeInteger(y) ||
            !['verified','uncertain','preliminary','conflict'].includes(status) ||
            !['wall','corridor','obstacle','unknown','possibleExit'].includes(type) ||
            ![true,false,null].includes(walk)) throw Error('Invalid cell')
        index.set(key,{status,type,walk})
      }
      published=index
      revision=head.sha
      sourceStatus='GitHub · '+revision.slice(0,8)
    } catch {
      published=null
      revision=null
      sourceStatus='GitHub unconfirmed · local only'
    } finally {
      clearTimeout(timeout)
      $('refresh').disabled=false
      updatePanel()
    }
  }

  // Calibration observed in the Labyrinth: X starts at the board's left
  // edge, Y increases north from its midpoint. Check the label independently.
  function project(data) {
    const {layout,selection,items}=data
    const {offset,readout,hierarchy}=layout
    const [width,height]=hierarchy[0].display
    const pitch=height/1000
    const cols=Math.round(selection[0]/pitch), rows=Math.round(selection[1]/pitch)
    const aligned=n=>Math.abs(n-Math.round(n))*pitch<=0.5
    const grid=[selection[0]/pitch,selection[1]/pitch,...offset.map(n=>n/pitch)]
    if (!pitch || Math.abs(width-1001*pitch)>0.5 || cols%2!==1 || rows%2!==1 ||
        !grid.every(aligned)) return {reason:'Waiting for grid alignment'}
    const center=[Math.floor(cols/2)-Math.round(offset[0]/pitch),500-Math.floor(rows/2)+Math.round(offset[1]/pitch)]
    if (!readout || keyOf(center)!==keyOf(readout)) return {reason:'Waiting for coordinate agreement',center}
    if (data.truncated) return {reason:'Incomplete scan',center}
    const sightings=[]
    for (const item of items) {
      if (item.onBoard===false || !item.id || item.clipped || !item.natural[0] || !item.opacity) continue
      const rel=item.xy.map((n,i)=>(n-offset[i])/pitch)
      const span=item.display.map(n=>n/pitch)
      if (![...rel,...span].every(aligned) || span.some(n=>n<0.99)) continue
      const [w,h]=span.map(Math.round)
      const x=Math.round(rel[0]), y=500-Math.round(rel[1])
      if (item.xy.some((n,i)=>n<-.5 || n+item.display[i]>selection[i]+.5)) continue
      sightings.push({x,y,id:item.id,w,h,transform:[item.transform,item.rotate,item.scale].join(' ')})
    }
    return {center,cols,rows,sightings}
  }

  function observe(data,frame=project(data)) {
    synced=!frame.reason
    if (!synced) {
      session.held++
      data.mapping={state:frame.reason,center:frame.center}
      return
    }
    const {center,sightings}=frame
    if (previous && previous.series===data.series) {
      const distance=center.reduce((n,v,i)=>n+Math.abs(v-previous.center[i]),0)
      if (distance>1) session.gaps.push({from:previous.center,to:center,elapsedMs:data.elapsedMs})
    }
    // A revisit counts earlier observations in this recording as prior coverage.
    if (!previous || previous.series!==data.series || keyOf(previous.center)!==keyOf(center)) baseline=known()
    previous={series:data.series,center,at:data.elapsedMs}
    current={center,cols:frame.cols,rows:frame.rows}
    const before=positions.size+objects.size
    positions.add(keyOf(center))
    session.accepted++
    for (const o of sightings) {
      const key=objectKey(o)
      if (objects.has(key)) continue
      objects.set(key,o)
      anchors.add(keyOf([o.x,o.y]))
      session.newObjects++
    }
    data.mapping={state:'aligned',center,observations:sightings.length}
    if (before!==positions.size+objects.size) scheduleWrite()
  }

  function coverage() {
    if (!current) return null
    const {center:[x,y],cols,rows}=current
    const stats={cells:cols*rows,published:0,verified:0,priorLocal:0,newLocal:0,unseen:0,review:0}
    const lines=[]
    for (let row=0;row<rows;row++) {
      let line=''
      for (let col=0;col<cols;col++) {
        const key=keyOf([x+col-Math.floor(cols/2),y+Math.floor(rows/2)-row])
        const cell=published?.get(key)
        const prior=baseline.has(key), local=positions.has(key)||anchors.has(key)
        const review=cell && (cell.status==='conflict' || (positions.has(key) && cell.walk===false))
        if (cell) stats.published++
        if (cell?.status==='verified') stats.verified++
        if (review) stats.review++
        if (!cell && prior) stats.priorLocal++
        if (!cell && local && !prior) stats.newLocal++
        if (!cell && !local) stats.unseen++
        line+=review?'!':cell?.status==='verified'?'V':cell?'P':prior?'L':local?'+':'·'
      }
      lines.push(line)
    }
    const mapped=stats.published+stats.priorLocal
    const label=mapped===stats.cells?'Already recorded':mapped?'Partial coverage':'New area'
    if (!published) stats.published=stats.verified=stats.review=null
    return {label,stats,lines}
  }

  function updatePanel() {
    const c=coverage()
    const summary=c?(synced?'':'Last aligned · ')+keyOf(current.center)+' · '+c.label:'Waiting for aligned position'
    const stats=c?.stats
    $('summary').textContent=[
      summary,
      c && current.cols+' × '+current.rows+' · Published '+(published?stats.published:'?')+
        ' · Prior local '+stats.priorLocal+' · New '+stats.newLocal,
      c && 'Unverified '+(published?stats.cells-stats.verified:'?')+' · Review '+(published?stats.review:'?')+
        ' · Unseen '+stats.unseen,
      objects.size+' objects · '+new Set([...objects.values()].map(o=>o.id)).size+' asset IDs',
      session && session.newObjects+' new objects · '+session.recovered+' recovered · '+session.held+' held frames · '+session.gaps.length+' gaps',
      sourceStatus,storageWarning
    ].filter(Boolean).join('\n')
    $('coverage').textContent=c?c.lines.join('\n'):'No synchronized position yet'
    $('forget').disabled=recording || !positions.size
    $('exportMap').disabled=$('viewMap').disabled=!positions.size
    $('open').textContent=recording?(view?'● '+(synced?keyOf(current.center)+' · '+c.label:'Syncing')+
      (published?'':' · Local')+' · '+samples.length:'Waiting for map'):'Mapper'
  }

  function localReport() {
    return JSON.stringify({format:'ct-labyrinth-observations/4',grid:{east:'+x',north:'+y',anchor:'top left'},
      status:'unverified',publishedRevision:revision,latest:current,coverage:coverage()?.stats,
      session,positions:[...positions].map(parseKey),objects:[...objects.values()],
      assetCounts:count([...objects.values()].map(o=>o.id)),
      review:published?[...positions].filter(k=>published.get(k)?.walk===false).map(parseKey):null},null,2)
  }
  function download(filename,content) {
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([content],{type:'application/json'}))
    link.download=filename
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
  function displayReport(text) {
    area.hidden=false
    area.value=text
    area.select()
  }
  $('forget').onclick=()=>{
    if (recording || !confirm('Erase all local Labyrinth observations on this site? Recording diagnostics will remain.')) return
    try {
      localStorage.removeItem(storageKey)
      objects.clear()
      positions.clear()
      anchors.clear()
      baseline.clear()
      current=previous=session=null
      synced=false
      storageWarning=''
      area.value=''
      area.hidden=true
      updatePanel()
    } catch { $('status').textContent='Storage unavailable. Could not erase the local map.' }
  }
  $('refresh').onclick=refreshPublished
  $('viewMap').onclick=()=>displayReport(localReport())
  $('exportMap').onclick=()=>download('labyrinth-observations.json',localReport())
  baseline=known()
  updatePanel()

  function renderStatus(message) {
    $('status').textContent=message
    updatePanel()
    $('start').disabled=recording || !!samples.length
    $('stop').disabled=!recording
    for (const id of ['save','show','clear']) $(id).disabled=recording || !samples.length
  }

  // Input only schedules observations. It never supplies a direction or a cell.
  const HOLD=350, TAIL=1250, WINDOW=3000
  const presses=new Map()
  let metrics,raf=0,until=0,writeTimer=0,labelNode=null,labelChanged=false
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
  function beginInput(id,type) {
    if (!recording || !view || presses.has(id)) return
    const at=elapsed()
    const entry={type,at,rapid:lastInput!==null && at-lastInput<HOLD}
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
    if (recording) {
      boost()
      clearTimeout(settleTimer)
      if (!presses.size) settleTimer=setTimeout(()=>{
        if (recording && !presses.size) { dirty=true; tick() }
      },TAIL)
    }
  }
  function cancelInputs() {
    for (const id of presses.keys()) endInput(id,true)
  }
  const passive={capture:true,passive:true}
  const excluded='input,textarea,select,[contenteditable],[role=textbox],[role=log],[role=dialog],a[href],button[type=submit]'
  document.addEventListener('pointerdown',e=>{
    if (!recording || !view?.contains(e.target) || e.button!==0 || e.target.closest(excluded)) return
    beginInput(e.pointerId,['mouse','touch','pen'].includes(e.pointerType)?e.pointerType:'pointer')
  },passive)
  document.addEventListener('pointerup',e=>endInput(e.pointerId),passive)
  document.addEventListener('pointercancel',e=>endInput(e.pointerId,true),passive)
  document.addEventListener('keydown',e=>{
    if (!recording || !view || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
        !(e.target===document.body || view.contains(e.target)) || e.target.closest(excluded)) return
    if (/^(Arrow(Left|Right|Up|Down)|Key[WASD])$/.test(e.code)) beginInput(e.code,'keyboard')
  },passive)
  document.addEventListener('keyup',e=>endInput(e.code),passive)
  window.addEventListener('blur',cancelInputs)
  window.addEventListener('pagehide',()=>{cancelInputs(); flush()})

  const labelObserver=new MutationObserver(()=>{
    if (!recording || !view) return
    labelChanged=true
    noteLabel(labelPair(labelNode,view.getBoundingClientRect()))
    boost()
  })
  function watchLabel(el) {
    if (el===labelNode) return
    labelObserver.disconnect()
    labelNode=el
    if (el) labelObserver.observe(el,{childList:true,characterData:true,subtree:true})
  }
  function noteLabel(pair) {
    if (!pair || keyOf(pair)===priorLabel) return
    priorLabel=keyOf(pair)
    const at=elapsed()
    labels.push({key:priorLabel,at})
    if (metrics) metrics.coordinateUpdates.push({at,position:pair,afterInputMs:lastInput===null?null:at-lastInput})
  }
  function closeMotion() {
    if (!motion) return
    motion.durationMs=motion.last-motion.at
    metrics.movements.push(motion)
    motion=null
  }
  function resetTracking() {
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
      observe(data,frame)
      labels=[]
      waiting=[]
    } else if (canMatch && frame.reason==='Waiting for coordinate agreement' && !data.truncated &&
               keyOf(frame.center)!==keyOf(previous.center)) {
      const key=keyOf(frame.center)
      const label=labels.find(l=>l.key===key && l.at>=previous.at)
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
    if (!force && last && !crossing) {
      if (fractional && motion && now-started-motion.last<180) return
      if (!labelChanged && now-lastCheck<(dirty?90:synced?600:180)) return
    }
    labelChanged=false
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
    const m=data.movement
    renderStatus(['Recording · '+samples.length+' samples · '+data.images+' images',
      geometry.readout?'Coordinate candidate '+geometry.readout.join(', '):'No coordinate label found',
      m?.direction?'Estimated '+m.direction+(m.supported?' · images agree':' · unconfirmed'):'',
      synced?'':data.mapping.state,'Stop before leaving the page.'].filter(Boolean).join('\n'))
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
    clearTimeout(settleTimer)
    cancelAnimationFrame(raf)
    raf=until=0
    flush()
    detach()
    hide(false)
    renderStatus(message+' '+samples.length+' samples.')
  }
  $('start').onclick=()=>{
    if (recording || samples.length) return
    baseline=known()
    current=previous=null
    synced=false
    session={accepted:0,held:0,recovered:0,newObjects:0,gaps:[]}
    metrics={version:'4.1.0',holdMs:HOLD,settlingMs:TAIL,bufferMs:WINDOW,inputs:[],movements:[],
      crossings:[],passes:[],coordinateUpdates:[],graphicUpdates:[],scans:0}
    area.hidden=true
    recording=true
    refreshPublished()
    started=performance.now()
    retryAt=0
    timer=setInterval(()=>{if (!raf) tick()},90)
    tick(true)
    if (recording && view) hide(true)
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
  $('show').onclick=()=>displayReport(report())
  $('save').onclick=()=>download('ct-render-probe.json',report())
  $('clear').onclick = () => {
    samples.length = 0
    area.value = ''
    area.hidden = true
    bytes=series=0
    baseline=known()
    session=null
    renderStatus('Diagnostics cleared. Local map retained. Ready to record.')
  }
})()
