// ==UserScript==
// @name         Christmas Town — Map rendering probe
// @namespace    https://github.com/RelaxSweety/Torn-Scripts
// @version      2.0.0
// @updateURL    https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @downloadURL  https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @description  Compare visible map rendering before and after manual movement. Local JSON only.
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
      #pick{position:fixed;inset:0;background:#08162955;touch-action:none;cursor:crosshair;user-select:none}
      #pick span{position:absolute;top:8px;left:8px;background:#142334;padding:8px;pointer-events:none}
      #box{position:fixed;outline:2px solid #82efcb;pointer-events:none}
      [hidden]{display:none!important}
    </style>
    <button id="open">Map probe</button>
    <section hidden>
      <b>Christmas Town · Rendering Probe v2</b>
      <p id="status" role="status">Drag a rectangle around the visible maze. Include its coordinate readout if possible.</p>
      <button id="select">Select area</button><button id="sample" disabled>Sample again</button>
      <button id="save" disabled>Save JSON</button><button id="show" disabled>View JSON</button>
      <textarea hidden readonly aria-label="Local JSON report"></textarea>
      <button id="clear">Reset</button><button id="hide">Minimize</button>
    </section>
    <div hidden id="pick"><span>Drag across the map · Tap to cancel</span><div id="box"></div></div>`
  const $ = id => root.getElementById(id)
  const panel = root.querySelector('section')
  const area = root.querySelector('textarea')
  const pick = $('pick')
  const samples = []
  let region, start, viewport, series=0
  const size = () => [innerWidth, innerHeight, scrollX, scrollY].join(',')
  const report = () => JSON.stringify({format:'ct-render-probe/2', units:'CSS px, selection origin, right/down positive', samples}, null, 2)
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

  function visibleBox(el,r) {
    let l = Math.max(region.x,r.left), t = Math.max(region.y,r.top)
    let right = Math.min(region.x+region.width,r.right), bottom = Math.min(region.y+region.height,r.bottom)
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
    const surfaces = []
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

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT)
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
      if (tag==='img') {
        if (items.length>=500) { truncated=true; break }
        const stack = document.elementsFromPoint((left+right)/2,(top+bottom)/2)
        const rank = stack.indexOf(el)
        // Skip opaque covers at the sample point. Transparent sprites can overlap.
        const covers = rank<0 ? stack : stack.slice(0,rank)
        if (covers.some(node=>{
          if (node.contains(el)) return false
          const css=getComputedStyle(node)
          return css.opacity==='1' && css.backgroundColor.startsWith('rgb(')
        })) continue
        const parent = container(el.parentElement)
        items.push({...describe(el,r,style),id:assetId(el),natural:[el.naturalWidth,el.naturalHeight],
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
      items, containers, grid:gridEvidence(items), occurrences:count(items.map(i=>i.id).filter(Boolean)),
      selection:[width,height], inspected, truncated, surfaces, images, cssImages,
      distinctBackgrounds:backgrounds.size, distinctOffsets:offsets.size,
      repeatedSizes:[...sizes].filter(([,n])=>n>=4).sort((a,b)=>b[1]-a[1]).slice(0,8),
      tileFields:[...fields].map(([name,f])=>({name,count:f.count,distinct:f.values.size})),
      coordinateCandidates:[...coordinates].map(([source,pairs])=>({
        source,count:pairs.size,examples:[...pairs].slice(0,3).map(pair=>pair.split(',').map(Number))
      }))
    }
  }

  function sample() {
    if (size() !== viewport) {
      $('status').textContent = 'View moved or resized. Select the map area again.'
      return
    }
    host.style.display = 'none'
    let data
    try { data = inspect() }
    finally { host.style.display = '' }
    if (samples.length === 10) samples.shift()
    data.series = series
    const previous = samples[samples.length-1]
    if (previous?.series===series) data.comparison = compare(previous,data)
    samples.push(data)
    if (samples.length===10) delete samples[0].comparison
    const diff = data.comparison
    const types = [...new Set(data.surfaces.map(s=>s.tag))]
    $('status').textContent = [
      'Samples saved · '+samples.length+' of 10',
      'Surfaces · '+(types.join(', ') || 'none detected'),
      'Images · '+data.images+'   CSS backgrounds · '+data.cssImages,
      'Tile fields · '+data.tileFields.length+'   Coordinate sources · '+data.coordinateCandidates.length,
      '30 px alignment · X '+data.grid.x.aligned+' · Y '+data.grid.y.aligned,
      diff ? (diff.delta ? 'Image shift · '+diff.delta.join(', ')+' px · '+(diff.singleStep30?'30 px step':'other or stationary') : 'Shift unclear · '+diff.anchors+' unique matches') : 'Baseline recorded',
      diff?.labelDelta ? 'Label change · '+diff.labelDelta.join(', ') : '',
      data.truncated ? 'Scan limit reached.' : '',
      'Minimize, move manually, then sample again. Keep the page still.'
    ].filter(Boolean).join('\n')
    for (const id of ['save','show','sample']) $(id).disabled = false
    if (!area.hidden) area.value = report()
  }
  $('sample').onclick = sample
  $('select').onclick = () => {
    panel.hidden = true
    pick.hidden = false
    $('box').hidden = true
  }
  const rect = e => ({
    x:Math.min(start.x,e.clientX), y:Math.min(start.y,e.clientY),
    width:Math.abs(e.clientX-start.x), height:Math.abs(e.clientY-start.y)
  })
  pick.onpointerdown = e => {
    if (start) return
    start = {x:e.clientX,y:e.clientY,id:e.pointerId}
    pick.setPointerCapture(e.pointerId)
  }
  pick.onpointermove = e => {
    if (start?.id !== e.pointerId) return
    const {x,y,width,height} = rect(e)
    $('box').hidden = false
    $('box').style.cssText = 'left:'+x+'px;top:'+y+'px;width:'+width+'px;height:'+height+'px'
  }
  pick.onpointerup = pick.onpointercancel = pick.onlostpointercapture = e => {
    if (start?.id !== e.pointerId) return
    const next = rect(e)
    start = null
    pick.hidden = true
    panel.hidden = false
    if (e.type !== 'pointerup' || next.width < 32 || next.height < 32) return
    series++
    region = next
    viewport = size()
    sample()
  }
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
    for (const id of ['save','show','sample']) $(id).disabled = true
    $('status').textContent = 'Samples cleared. Select a map area.'
  }
})()
