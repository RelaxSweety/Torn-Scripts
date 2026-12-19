// ==UserScript==
// @name         Christmas Town — Map rendering probe
// @namespace    https://github.com/RelaxSweety/Torn-Scripts
// @version      5.3.2
// @updateURL    https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @downloadURL  https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js
// @description  Automatic Mapper v5.3.2 for the Labyrinth. Optional signed D1 uploads, coverage and private diagnostic exports.
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @connect      api.github.com
// @connect      raw.githubusercontent.com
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
      #recordControls{position:sticky;top:-9px;background:#142334;z-index:2;padding:4px 0}
      #recordControls button{font-size:13px;padding:7px}
      #retention{color:#ffcf65;font-size:12px}
      #open{max-width:85vw;font-size:12px}
      select,input[type=file]{max-width:100%;min-height:40px;color:inherit;background:#142334;border:1px solid #49627a;border-radius:6px;font:inherit}
      #overview{display:block;width:100%;height:240px;background:#091522;border-radius:8px;margin:8px 0;cursor:crosshair}
      #highlights{pointer-events:none}
      #highlights strong{background:#ffcf65;color:#091522;padding:1px 4px;font:bold 12px system-ui}
      #catalogue label{display:grid;gap:4px;margin:8px 0}
      #footprint{display:grid;overflow:auto;max-height:220px}
      #footprint button{white-space:pre;font:12px/1.2 monospace;padding:2px}
      #stack button{width:100%;text-align:left}
      #catalogue [aria-pressed=true]{color:#82efcb;border-color:#82efcb;background:#183b43}
      #suggestions{max-height:200px;overflow:auto} #suggestions button{width:98%;text-align:left}
      #gallery,#cards{max-height:158px;overflow:auto}
      #cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px}
      #cards button{padding:5px 1px;font-size:11px;overflow-wrap:anywhere}
      #cards svg{display:block;margin:2px auto;width:46px;height:36px}
      #cards svg.tile{width:42px;height:42px;shape-rendering:crispEdges}
      #art{width:100%;background:#091522;image-rendering:pixelated}
      #cards small{margin:2px}
      #cards [data-group=temporary]{border-style:dashed}
      #catalogue small,#publication small{display:block;color:#bfd1e3;margin:6px 0}
      #placementInfo,#stackInfo{overflow-wrap:anywhere}
      hr{border:0;border-top:1px solid #49627a}
      [hidden]{display:none!important}
    </style>
    <div id="highlights"></div><button id="open">Mapper</button>
    <section hidden>
      <b>Labyrinth · Automatic Mapper v5.3.2</b>
      <p id="status" role="status">Start inside the Labyrinth or use Enter/Exit below to record from outside. Diagnostics stay local. Check Cloud sync for upload status.</p>
      <div id="recordControls"><button id="start">Start recording</button><button id="stop" disabled>Stop recording</button>
      <button id="hide">Minimize</button></div><p id="retention" hidden></p>
      <details id="transfers"><summary>Enter/Exit portals</summary>
        <p>Record from outside before entering. Named portal actions are detected automatically. For an unlabelled portal, arm the transfer immediately before using it. If still waiting after arrival, mark entry on the landing tile.</p>
        <button id="outside">Record from outside</button><button id="armTransfer" disabled>Arm exit</button>
        <button id="entryHere" disabled>Mark entry here</button><p id="portalCount"></p>
      </details>
      <details id="cloud"><summary>Cloud sync · automatic map updates</summary>
        <p>Recognized terrain and Enter/Exit points update the public map automatically. Raw recordings and crossing history stay private.</p>
        <p>Enable to queue aligned visits, loaded board tiles (including off-screen), fingerprints and labels for automatic checks and owner review. Diagnostics, images and game credentials stay local.</p>
        <button id="cloudToggle" disabled>Enable uploads</button><button id="cloudSend" disabled>Sync now</button>
        <p id="mapStatus" role="status">Public map not checked yet</p>
        <p id="cloudStatus" role="status">Off · local recording only</p>
        <button id="cloudHistory" disabled>Include existing local map</button>
        <div id="cloudPreview" hidden>
          <p id="cloudDetails"></p>
          <button id="cloudConfirm">Upload selected history</button><button id="cloudCancel">Cancel</button>
        </div>
        <div>Public pairing code</div><b id="deviceCode" style="user-select:all"></b>
        <button id="copyCode" disabled>Copy code</button>
        <p>Send this public code to the map owner for approval. This site's scripts can access its browser storage. Use a trusted device.</p>
      </details>
      <p id="summary"></p>
      <button id="bundle" disabled>Export everything</button><button id="viewBundle" disabled>View combined JSON</button>
      <small>Private backup with movement history. Stop recording first.</small>
      <details id="learning"><summary>Automatic classification</summary>
        <p id="learningStats"></p>
        <small>Scores rank evidence, not probabilities. Suggestions never publish automatically. Select a fingerprint to inspect it.</small>
        <div id="suggestions"></div>
      </details>
      <details><summary>Coverage map · North ↑</summary>
        <pre id="coverage"></pre>
        V verified · P published · L prior local · + new local · ! review · · unseen
        <p>Local marks are observed positions or object anchors. Terrain is unverified.</p>
        <a href="https://christmas-town-map.tuserver.workers.dev/" target="_blank" rel="noopener noreferrer">Open published map</a>
      </details>
      <details id="atlas"><summary>Exploration overview · North ↑</summary>
        <select id="extent" aria-label="Map area"><option value="local">Local observations</option><option value="all">Include published map</option><option value="near">Last viewport</option></select>
        <svg id="overview" aria-label="Exploration coverage" role="img"></svg>
        <small id="legend"><span style="color:#65e4ca">✓ Visited</span> · <span style="color:#9caaba">− Published</span> · <span style="color:#83b9ff">○ Object</span> · <span style="color:#d8afff">◇ Verified</span> · <span style="color:#fdc979">+ Explore</span> · <span style="color:#ff8088">! Review</span></small>
        <p id="progress"></p><p id="cell">Tap the overview to inspect a coordinate.</p>
        <button id="fromCell" hidden>Inspect this stack</button>
      </details>
      <details id="preview"><summary>Local graphics preview · North ↑</summary>
        <canvas id="art" width="960" height="780"></canvas><p id="artStatus"></p>
        <label><input id="autoArt" type="checkbox" checked> Show inferred floors in translucent grass</label>
        <label><input id="walkArt" type="checkbox"> Show walkability evidence</label>
        <small>Teal outlines mark cardinal step endpoints. Blue outlines mark other aligned visits.</small>
        <label><input id="artReview" type="checkbox"> Outline unclassified and disputed anchors</label>
        <small>Original symbols at observed anchors. Amber outlines indicate review. Unexplored areas stay dark. Temporary and moving graphics are hidden.</small>
      </details>
      <details id="catalogue"><summary>Asset catalogue</summary>
        <p id="inventory"></p>
        <button id="assetsJSON">View asset metadata</button>
        <button id="saveAssets">Export asset catalogue</button>
        <small>Choose a default label to apply the corresponding original tile to every matching ID. Placement overrides win.</small>
        <small id="assetStatus"></small>
        <button id="scan">Show visible graphics</button>
        <div id="gallery"></div>
        <small id="galleryHint">Scan while stationary to inspect the current viewport.</small>
        <label>Browse by footprint
          <select id="filter"><option value="all">All graphics</option><option value="unknown">Unclassified</option><option value="permanent">Permanent</option><option value="temporary">Temporary</option><option value="multi">Multi-cell</option></select>
        </label>
        <div id="cards"></div>
        <label>Graphic <select id="asset" aria-label="Observed asset"></select></label>
        <p id="assetInfo"></p>
        <p id="inference"></p><button id="confirmHint" disabled>Confirm suggestion</button>
        <button id="locate">Highlight on game map</button>
        <label>Default for this ID <select id="kind" aria-label="Classify selected asset"></select></label>
        <hr>
        <label>Placement <select id="placement"></select></label>
        <button id="single">Highlight placement</button>
        <label>This placement only <select id="override"></select></label>
        <p id="placementInfo"></p>
        <div id="footprint" aria-label="Screen footprint, north up"></div>
        <small>Select a cell for overlapping layers. Outlines show image bounds only.</small>
        <p id="stackInfo"></p>
        <div id="stack"></div>
        <small>Layer hints follow recorded CSS and DOM order. Different captures may not be comparable.</small>
      </details>
      <details id="publication"><summary>Publication review</summary>
        <p id="ready"></p>
        <button id="evidenceFile">Export movement and graphics review</button>
        <small>Private evidence only. Diagonal transitions do not establish the route between endpoints.</small>
        <select id="issue" aria-label="Coordinates needing review"></select>
        <button id="inspectIssue">Inspect layers</button>
        <p id="reasons"></p>
        <small>Only classified permanent observations are included. Terrain suggestions require a current reference and manual review. No upload.</small>
        <button id="viewReview">View review JSON</button>
        <button id="saveReview">Export for review</button>
        <button id="readyFile" disabled>Export proposed tiles</button>
        <button id="pendingFile">Export unresolved observations</button>
      </details>
      <details id="connection"><summary>Connection diagnostics</summary><p id="network"></p></details>
      <button id="refresh">Check map</button>
      <details><summary>Import observations</summary>
        <p>Merge a map, combined export or mapped v4 or v5 diagnostic recording. Existing labels take priority. Stop recording first.</p>
        <input id="file" type="file" accept=".json,application/json" aria-label="Import observations">
        <p id="importStatus" role="status"></p>
      </details>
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
  // Bound diagnostic memory independently of the durable map and D1 outbox.
  const sampleBudget=24000000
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
    $('retention').hidden=false
    $('retention').textContent='Recent diagnostics only · '+dropped+' older samples removed. Local map and upload queue retained.'
  }
  let recording=false, series=0, added=0, removed=0, bytes=0, dirty=false, signature=''
  const nodes=new WeakMap()
  let sequence=0
  function identity(el) {
    if (!nodes.has(el)) nodes.set(el,++sequence)
    return nodes.get(el)
  }
  const report=()=>'{"format":"ct-render-probe/3","units":"CSS px from viewport top left, right/down positive","network":'+JSON.stringify(sync)+',"adaptive":'+JSON.stringify({...metrics,droppedSamples:dropped,coordinateOnly:[...coordinateOnly].map(parseKey),revisited:session?.revisited,recovered:session?.recovered,unresolvedGaps:session?.gaps})+',"samples":[\n'+samples.join(',\n')+'\n]}'
  const hide = minimized => {
    panel.hidden = minimized
    $('open').hidden = !minimized
    if (!minimized) { clearHighlight(); updatePanel() }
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

  // Geometry and anonymous identifiers only. Never read or copy game pixels.
  const graphics=new Map(), backgroundsSeen=new Map()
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
    if (graphics.has(variant) || graphics.size>=512) return
    graphics.set(variant,{id:item.id,variant,natural:item.natural,crop,display:item.display,
      fit:item.objectFit,position:item.objectPosition})
  }
  function rememberBackground(style,r) {
    const match=style.backgroundImage.match(/^url\("([^"]+)"\)$/)
    if (!match || backgroundsSeen.size>=512) return
    const id=assetId({currentSrc:match[1]})
    if (!id) return
    const size=style.backgroundSize,position=style.backgroundPosition
    const pair=value=>/^-?[0-9.]+px -?[0-9.]+px$/.test(value)?value.split(' ').map(parseFloat):null
    const offset=pair(position),sheet=pair(size)
    const display=[round(r.width),round(r.height)]
    const crop=offset && offset.every(v=>v<=0)?[-offset[0],-offset[1],...display]:null
    const entry={id,size,position,sheetCssPx:sheet,cropCssPx:crop,display,repeat:style.backgroundRepeat}
    backgroundsSeen.set(JSON.stringify(entry),entry)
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
        if (board.contains(el)) rememberBackground(style,r)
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
  const repo='RelaxSweety/Torn-Scripts'
  const path='Christmas-Town/data/map.json'
  const objects=new Map(), positions=new Set(), anchors=new Set()
  let published=null, revision=null, sourceStatus='D1 · unchecked', storageWarning=''
  let current=null, synced=false, baseline=new Set(), previous=null, session=null
  const keyOf=pair=>pair.join(',')
  const parseKey=key=>key.split(',').map(Number)
  const objectKey=o=>[o.x,o.y,o.id,o.w,o.h,o.transform].join('|')
  const known=()=>new Set([...positions,...anchors])

  const stepped=new Set(), stalled=new Map()
  let library=new Map()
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
  const evidence=o=>o.ambiguous?'Multiple sprite variants':o.changed?'Possibly temporary or moving':
    o.views>=2?'Repeated at fixed anchor':'Insufficient repeat evidence'
  const kinds=['Unclassified','Corridor','Wall','Obstacle','Floor','Water','Decoration','Entrance','Exit','Possible exit','Temporary','Player','Footprint']
  let cachedReview=null
  const classification=o=>o.override || labelsById.get(o.id) || pattern(o) || kinds[0]
  const temporary=o=>['Temporary','Player','Footprint'].includes(classification(o))
  const validId=id=>typeof id==='string' && /^img-[0-9a-f]{16}$/.test(id)
  const validCoord=n=>Number.isInteger(n) && Math.abs(n)<=100000
  function addCoverage(o) {
    if(temporary(o)) return
    const expand=pattern(o)===classification(o)
    for(let i=0;i<(expand?o.w:1);i++) for(let j=0;j<(expand?o.h:1);j++)
      anchors.add(keyOf([o.x+i,o.y-j]))
  }
  function rebuildAnchors() {
    cachedReview=null
    delete $('asset').dataset.signature
    anchors.clear()
    for (const o of objects.values()) addCoverage(o)
  }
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
    rebuildAnchors()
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
  $('file').onchange=async()=>{
    const file=$('file').files[0]
    $('file').value=''
    if (!file || recording) return
    try {
      if (file.size>64*1024*1024) throw Error()
      const data=JSON.parse(await file.text())
      const parsed=data.format==='ct-render-probe/3'?replay(data):
        parseObservations(data.format==='ct-labyrinth-bundle/1'?data.map:data)
      // Enrich a bundle only with independently rechecked observations already in its map.
      let replayed=null
      if (data.format==='ct-labyrinth-bundle/1' && data.diagnostics?.samples?.some(
          sample=>['aligned','recovered'].includes(sample.mapping?.state))) {
        replayed=replay(data.diagnostics)
        const index=new Map(parsed.items.map(o=>[objectKey(o),o]))
        for (const o of replayed.items) {
          const existing=index.get(objectKey(o))
          if (!existing) continue
          for (const field of ['beforeArrival','coVisible','relocated','stackIds']) if (o[field] && !existing[field]) existing[field]=o[field]
        }
        const knownPoints=new Set(parsed.points)
        for (const key of replayed.walks) if (knownPoints.has(key)) parsed.walks.push(key)
      }
      if (recording) return
      const a=positions.size,b=objects.size
      mergeObservations(parsed)
      importedMotion=replayed?.motion || parsed.motion || null
      baseline=known()
      persist()
      $('importStatus').textContent='Added '+(positions.size-a)+' positions and '+(objects.size-b)+' objects. '+storageWarning
      updatePanel()
    } catch { $('importStatus').textContent='Import rejected. Choose a map, combined export or mapped diagnostic up to 64 MB.' }
  }

  const cacheKey=storageKey+'.published'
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
  function cloudControls(){
    $('cloudToggle').textContent=cloud.on?'Pause uploads':'Enable uploads'
    $('cloudSend').disabled=$('cloudHistory').disabled=!cloud.on
    $('cloudPreview').hidden=true
    $('deviceCode').textContent=cloud.code||''
    $('copyCode').disabled=!cloud.code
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
    cloudControls()
    $('cloudToggle').disabled=false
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
        cloud.on=false;cloudControls();return
      }
      const count=await storeRequest('outbox','readonly',s=>s.count())
      const keys=cloud.ready?await storeRequest('outbox','readonly',s=>s.getAllKeys(null,80)):[]
      cloud.stage='signing'
      if(!await postCloud(keys.map(k=>JSON.parse(k)))) {
        cloud.ready=false
        cloudText('Awaiting owner approval · '+count+' queued. Share only the public code below.')
        planUpload(60000)
        return
      }
      cloud.ready=true
      cloud.stage='queue storage'
      if(keys.length) await storeRequest('outbox','readwrite',s=>{for(const k of keys) s.delete(k)})
      cloud.delay=3000
      const left=await storeRequest('outbox','readonly',s=>s.count())
      cloudText('Connected · D1 confirms '+cloud.stored+(cloud.stored===1?' record':' records')+' from this device · '+left+' queued'+
        (!left&&!cloud.stored?'\nTo send older records, choose Include existing local map.':''))
      if(left) planUpload(keys.length?1500:0)
      else if(keys.length) queueMapCheck()
    } catch {
      cloud.delay=Math.min(120000,cloud.delay*2)
      cloudText('Upload interrupted · '+cloud.stage+' · retrying in '+cloud.delay/1000+'s')
      planUpload(cloud.delay)
    } finally {
      cloud.busy=false
      if(!cloud.on) cloudText('Paused · queued records retained')
    }
  }
  function cloudRows(points,items,events=[]) {
    const rows=new Set()
    for(const {at,id,direction} of events) rows.add(JSON.stringify([...at,id,1,1,direction]))
    for(const key of points) rows.add(JSON.stringify([...parseKey(key),'',1,1,stepped.has(key)?'Step':'Visit']))
    for(const o of items) {
      if(!o||temporary(o)||uncertain(o)||o.relocated||!validId(o.id)||!(o.views>=2||classification(o)!=='Unclassified')) continue
      rows.add(JSON.stringify([o.x,o.y,o.id,o.w,o.h,classification(o)]))
    }
    return rows
  }
  function enqueueCloud(points,items,events=[]) {
    if(!cloud.on||!cloud.keys) return
    const fresh=[...cloudRows(points,items,events)].filter(k=>!cloud.seen.has(k))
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
  $('cloudToggle').onclick=async()=>{
    $('cloudToggle').disabled=true
    try {
      const on=!cloud.on
      await storeRequest('settings','readwrite',s=>s.put(on,'enabled'))
      cloud.on=on
      if(on) await connectCloud()
      else {clearTimeout(cloud.timer);cloud.timer=0;cloudText('Paused · queued records retained')}
    } catch { cloud.on=false;cloudText('Device storage unavailable · use local export') }
    cloudControls()
    $('cloudToggle').disabled=false
  }
  $('copyCode').onclick=async()=>{
    if(!cloud.code) return
    try {
      await navigator.clipboard.writeText(cloud.code)
      $('copyCode').textContent='Copied'
      setTimeout(()=>{$('copyCode').textContent='Copy code'},2000)
    } catch {prompt('Copy public pairing code',cloud.code)}
  }
  $('cloudSend').onclick=()=>planUpload(0)
  $('cloudHistory').onclick=()=>{
    if(!cloud.on) return
    const total=cloudRows(positions,objects.values(),portalEvents.values()).size
    $('cloudDetails').textContent=total?
      total+' eligible records ('+positions.size+' visits, '+portalEvents.size+' public portal marks and '+(total-positions.size-portalEvents.size)+' object records). Duplicates count once. Diagnostics stay local.':
      'No eligible records. Record with the coordinate bar visible. Unclassified objects need repeat sightings.'
    $('cloudConfirm').hidden=!total
    $('cloudPreview').hidden=false
  }
  $('cloudCancel').onclick=()=>{$('cloudPreview').hidden=true}
  $('cloudConfirm').onclick=async()=>{
    if(!cloud.on||$('cloudPreview').hidden) return
    $('cloudPreview').hidden=true
    if(await enqueueCloud(positions,objects.values(),portalEvents.values())!==false) planUpload(500)
  }
  window.addEventListener('online',()=>planUpload(500))
  initCloud().catch(()=>cloudText('Device storage unavailable · local recording only'))

  const shaOK=value=>typeof value==='string' && /^[0-9a-f]{40}$/.test(value)
  let sync={state:'unchecked',attempts:[],lastGood:null}

  function indexMap(map) {
    if (map?.version!==1 || !Array.isArray(map.tiles) || !map.tiles.length ||
        map.grid?.north!=='+y' || map.grid?.east!=='+x') throw Error()
    const index=new Map()
    for (const row of map.tiles) {
      const [x,y,type,,,walk,,status]=row
      const key=keyOf([x,y])
      if (!Array.isArray(row) || row.length!==8 || index.has(key) ||
          !Number.isSafeInteger(x) || !Number.isSafeInteger(y) ||
          !['verified','uncertain','preliminary','conflict'].includes(status) ||
          !['wall','corridor','obstacle','unknown','possibleExit'].includes(type) ||
          ![true,false,null].includes(walk)) throw Error()
      index.set(key,{status,type,walk})
    }
    return index
  }

  function unavailable() {
    revision=null
    sync.state=published?'stale':'offline'
    sourceStatus=published?'STALE · '+sync.lastGood.sha.slice(0,8)+' · '+new Date(sync.lastGood.at).toLocaleString():
      'Reference unconfirmed · local only'
  }
  try {
    const saved=JSON.parse(localStorage.getItem(cacheKey))
    if (shaOK(saved?.sha) && Number.isFinite(saved.at)) {
      published=indexMap(saved.map)
      sync.lastGood={sha:saved.sha,at:saved.at,terrainRevision:typeof saved.terrainRevision==='string' &&
        /^[a-f0-9]{64}$/.test(saved.terrainRevision)?saved.terrainRevision:undefined}
      unavailable()
    }
  } catch { /* Ignore an invalid or inaccessible cache. */ }

  // Only fixed public endpoints and validated commit IDs enter these requests.
  function transports() {
    const list=[]
    if (typeof PDA_httpGet==='function') list.push(['PDA',url=>PDA_httpGet(url,{})])
    const gm=typeof GM_xmlhttpRequest==='function'?GM_xmlhttpRequest:
      typeof GM!=='undefined' && typeof GM.xmlHttpRequest==='function'?GM.xmlHttpRequest.bind(GM):null
    if (gm) list.push(['GM',(url,signal)=>new Promise((resolve,reject)=>{
      const request=gm({url,method:'GET',anonymous:true,redirect:'error',timeout:6000,
        onload:resolve,onerror:reject,ontimeout:reject,onabort:reject})
      request?.then?.(resolve,reject)
      signal.addEventListener('abort',()=>request?.abort?.(),{once:true})
    })])
    list.push(['browser',async(url,signal)=>{
      const response=await fetch(url,{signal,credentials:'omit',cache:'no-store',
        redirect:'error',referrerPolicy:'no-referrer'})
      return {status:response.status,responseText:await response.text()}
    }])
    return list
  }

  async function readPublic(stage,url,validate) {
    for (const [transport,get] of transports()) {
      const start=performance.now(), controller=new AbortController()
      const attempt={stage,transport,result:'network or permission'}
      let timer
      try {
        const deadline=new Promise((_,reject)=>{
          timer=setTimeout(()=>{attempt.result='timeout'; reject(); controller.abort()},6500)
        })
        const response=await Promise.race([get(url,controller.signal),deadline])
        const status=Number(response?.status)
        if (!Number.isInteger(status) || status<100 || status>599) continue
        attempt.status=status
        if (status!==200) {
          attempt.result='HTTP '+status
          if (status===429 || status>=500) break
          continue
        }
        attempt.result='invalid response'
        const result=validate(JSON.parse(response.responseText))
        attempt.result='ok'
        return result
      } catch { /* Never log response bodies, headers, URLs or exception text. */ }
      finally {
        clearTimeout(timer)
        attempt.ms=Math.round(performance.now()-start)
        sync.attempts.push(attempt)
      }
    }
    throw Error('No validated response')
  }

  function showNetwork() {
    $('network').textContent=sync.attempts.map(a=>a.stage+' · '+a.transport+' · '+a.result+' · '+a.ms+' ms').join('\n') ||
      'No requests this session'
    if (sync.cacheFailed) $('network').textContent+='\nCache write failed · memory only'
  }
  // Combine uploads into a single map check. Allow the Worker time to write
  // its terrain revision and leave room for manual checks under the read quota.
  let mapCheckTimer=0,lastMapCheck=0
  function queueMapCheck() {
    if(mapCheckTimer) return
    mapCheckTimer=setTimeout(()=>{
      mapCheckTimer=0
      if(!cloud.on) return
      if($('refresh').disabled) return queueMapCheck()
      refreshPublished()
    },Math.max(2000,lastMapCheck+20000-Date.now()))
  }
  async function refreshPublished() {
    if ($('refresh').disabled) return
    clearTimeout(mapCheckTimer)
    mapCheckTimer=0
    lastMapCheck=Date.now()
    $('refresh').disabled=true
    $('mapStatus').textContent='Checking public map…'
    sync={state:'checking',attempts:[],lastGood:sync.lastGood}
    revision=null
    sourceStatus=published?'Checking D1 · cached coverage':'Checking D1…'
    showNetwork()
    updatePanel()
    let expected
    try {
      let result, source='Worker'
      try {
        result=await readPublic('worker',workerURL+'?check='+Date.now(),data=>{
          if (!shaOK(data.sha)) throw Error()
          const terrainRevision=data.terrainRevision
          if(terrainRevision!==undefined && (typeof terrainRevision!=='string' || !/^[a-f0-9]{64}$/.test(terrainRevision))) throw Error()
          return {sha:data.sha,terrainRevision,map:data.map,index:indexMap(data.map)}
        })
      } catch {
        // A static backup cannot replace a known live D1 map.
        if(sync.lastGood?.terrainRevision) throw Error()
        source='GitHub backup'
        expected=await readPublic('revision','https://api.github.com/repos/'+repo+'/commits?sha=main&path='+
          encodeURIComponent(path)+'&per_page=1&check='+Date.now(),rows=>{
          if (!shaOK(rows?.[0]?.sha)) throw Error()
          return rows[0].sha
        })
        result=await readPublic('map','https://raw.githubusercontent.com/'+repo+'/'+expected+'/'+path,
          map=>({sha:expected,map,index:indexMap(map)}))
      }
      published=result.index
      revision=result.sha
      sync.state='current'
      sync.source=source
      const verified=Array.from(published.values()).filter(cell=>cell.status==='verified').length
      sync.lastGood={sha:revision,terrainRevision:result.terrainRevision,at:Date.now(),cells:published.size,verified}
      const label=result.terrainRevision?'Live D1 map':source
      sourceStatus=label+' · '+published.size+' cells · '+verified+' verified · '+(result.terrainRevision||revision).slice(0,8)
      $('mapStatus').textContent=sourceStatus+(source==='GitHub backup'?' · live updates unavailable':'')
      try { localStorage.setItem(cacheKey,JSON.stringify({...sync.lastGood,map:result.map})) }
      catch { sync.cacheFailed=true }
    } catch {
      unavailable()
      $('mapStatus').textContent='Live map unconfirmed'+(published?' · '+published.size+' cached cells':'')
      sourceStatus+=' · '+sync.attempts.map(a=>a.result).find(r=>r!=='ok')
    } finally {
      $('refresh').disabled=false
      showNetwork()
      updatePanel()
    }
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

  let importedMotion=null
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
      if (key!==here) trail.seenAway.add(objectKey(o))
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
          if (match) { o.relocated=true; moved.add(objectKey(match)) }
          onChange()
        }
      }
    }
    return {moved,landed,next:{series:data.series,here,present,nodeKeys:frame.nodeKeys}}
  }

  // Re-project historical observations using the same alignment checks as live capture.
  // A recovered sample also needs a matching recorded numeric label within the buffer.
  function replay(data) {
    if (!Array.isArray(data.samples) || (data.adaptive?.version && !['4','5'].includes(data.adaptive.version.split('.')[0]))) throw Error()
    const points=new Set(),walks=new Set(),byKey=new Map(),pending=new Set()
    const labels=new Set()
    for (const {position,at} of data.adaptive?.coordinateUpdates||[]) {
      if (!Array.isArray(position) || position.length!==2 || !position.every(validCoord)) throw Error()
      pending.add(keyOf(position))
      labels.add(at+'|'+keyOf(position))
    }
    const trail=newTrail(),motion=newMotion()
    let lastFrame,prior,direction
    for (const sample of data.samples) {
      const state=sample.mapping?.state
      if (!['aligned','recovered'].includes(state)) {
        if(sample.mapping?.bufferedTerrain) for(const o of bufferedTerrain(sample,prior)) {
          const id=objectKey(o)
          if(!byKey.has(id)) byKey.set(id,{...cleanObject(o),views:1})
        }
        continue
      }
      if (!Number.isSafeInteger(sample.series) || !Number.isFinite(sample.elapsedMs)) throw Error()
      const {center,labelAtMs}=sample.mapping
      if (!Array.isArray(center) || center.length!==2 || !center.every(validCoord)) throw Error()
      const key=keyOf(center)
      if (state==='recovered' && (!labels.has(labelAtMs+'|'+key) ||
          !(Math.abs(sample.elapsedMs-labelAtMs)<=WINDOW))) continue
      const frame=project(state==='aligned'?sample:{...sample,layout:{...sample.layout,readout:center}})
      if (frame.reason || keyOf(frame.center)!==key) continue
      points.add(key)
      annotateFrame(trail,sample,frame)
      if (lastFrame && sample.series===lastFrame.series && sample.elapsedMs>=lastFrame.elapsedMs)
        direction=classifyMove(motion,{center:lastFrame.mapping.center,direction},center,sample.elapsedMs,sample.mode)
      else direction=null
      if (lastFrame && sample.series===lastFrame.series && sample.elapsedMs>=lastFrame.elapsedMs &&
          adjacent(center,lastFrame.mapping.center)) {
        walks.add(key)
        walks.add(keyOf(lastFrame.mapping.center))
      }
      const {moved,landed,next}=compareViews(sample,frame,prior,byKey,()=>{})
      prior=next
      for (const o of frame.sightings) {
        const id=objectKey(o),old=byKey.get(id)
        if (!old) byKey.set(id,{...cleanObject(o),views:1})
        else {
          if (o.beforeArrival) old.beforeArrival=true
          if (o.coVisible) old.coVisible=true
          if (o.stackIds && !old.stackIds) old.stackIds=o.stackIds
          if (old.variant!==o.variant) old.ambiguous=true
          if (landed) old.views++
        }
        if (moved.has(id)) Object.assign(byKey.get(id),{changed:true,relocated:true})
      }
      lastFrame=sample
    }
    if (!points.size) throw Error()
    return {motion,points,walks,items:byKey.values(),pendingPoints:pending,tags:[],attempts:[]}
  }
  const adjacent=(a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])===1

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
        addCoverage(o)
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
    // A revisit counts earlier observations in this recording as prior coverage.
    if (!previous || previous.series!==data.series || keyOf(previous.center)!==keyOf(center)) baseline=known()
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
      cachedReview=null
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
          cachedReview=null
          scheduleWrite()
        }
        if (landed || !old.views) { old.views=(old.views||0)+1; scheduleWrite() }
        if (old.variant && o.variant && old.variant!==o.variant) {
          old.ambiguous=true
          cachedReview=null
          scheduleWrite()
        }
        if (!old.natural || (!old.variant && o.variant)) {
          Object.assign(objects.get(key),o)
          cachedReview=null
          delete $('asset').dataset.signature
          scheduleWrite()
        }
        continue
      }
      o.views=1
      objects.set(key,o)
      addCoverage(o)
      session.newObjects++
    }
    if(cloud.on) {
      cloud.liveIds??=new Set()
      for(const o of sightings) cloud.liveIds.add(objectKey(o))
      enqueueCloud([here],sightings.map(o=>objects.get(objectKey(o))))
    }
    session.buffered=data.buffer?.length||0
    data.mapping={state:'aligned',center,observations:sightings.length}
    if (before!==positions.size+objects.size) scheduleWrite()
  }

  const terrainKinds=new Map([['Wall','wall'],['Obstacle','obstacle'],['Corridor','corridor'],['Possible exit','possibleExit']])
  const intersects=(o,x,y)=>x>=o.x && x<o.x+o.w && y<=o.y && y>o.y-o.h
  const objectsAt=(x,y)=>[...objects.values()].filter(o=>intersects(o,x,y))
  const blocked=kind=>kind==='wall' || kind==='obstacle'

  // Index anchors only. A sprite bounding box can contain transparent and
  // traversable cells, so never expand a classification across a footprint.
  function reviewData() {
    if (cachedReview && cachedReview.size===objects.size && cachedReview.visits===positions.size &&
        cachedReview.index===published && cachedReview.rev===revision) return cachedReview
    const permanent=[], issues=new Map(), groups=new Map(), candidates=[], projected=new Set()
    const shared=new Map(),variants=new Map(),layers=[]
    for (const o of objects.values()) if (o.variant) {
      if (!variants.has(o.id)) variants.set(o.id,new Set())
      variants.get(o.id).add(o.variant)
    }
    let unknown=0,transient=0
    function flag(key,reason) {
      if (!issues.has(key)) issues.set(key,new Set())
      issues.get(key).add(reason)
    }
    for (const key of positions) {
      const cell=published?.get(key)
      if (cell?.walk===false) flag(key,'Visited position marked blocked on map')
      if (cell?.status==='conflict') flag(key,'Published conflict')
    }
    for (const o of objects.values()) {
      const kind=classification(o)
      if (temporary(o)) { transient++; continue }
      const key=keyOf([o.x,o.y])
      if (!o.override && variants.get(o.id)?.size>1)
        flag(key,'Multiple crops for this ID · confirm placement individually')
      if (uncertain(o)) flag(key,evidence(o)+' · inspect before publishing')
      if (!shared.has(key)) shared.set(key,[])
      shared.get(key).push(o)
      if (kind===kinds[0]) { unknown++; continue }
      permanent.push({...o,kind})
      if (published?.get(key)?.status==='conflict') flag(key,'Published conflict')
      if (pattern(o)===kind && (o.w!==1 || o.h!==1)) {
        for(let dx=0;dx<o.w;dx++) for(let dy=0;dy<o.h;dy++) {
          const cell=keyOf([o.x+dx,o.y-dy])
          projected.add(cell)
          if(positions.has(cell)||coordinateOnly.has(cell)||published?.get(cell)?.walk===true)
            flag(cell,'Check terrain against recorded movement')
          if(!groups.has(cell)) groups.set(cell,new Set())
          groups.get(cell).add(terrainKinds.get(kind))
        }
        continue
      }
      if (o.w!==1 || o.h!==1) {
        flag(key,'Multi-cell graphic needs footprint review')
        continue
      }
      const terrain=terrainKinds.get(kind)
      if (!terrain) continue
      if (!groups.has(key)) groups.set(key,new Set())
      groups.get(key).add(terrain)
      if (terrain==='corridor' && possibleBarrier(key)) flag(key,'Repeated attempts without movement · verify corridor')
      if (blocked(terrain) && coordinateOnly.has(key)) flag(key,'Coordinate readout needs confirmation before blocking')
      if (blocked(terrain) && positions.has(key)) flag(key,'Visited position labelled blocked locally')
      const cell=published?.get(key)
      if (cell && cell.type!=='unknown' && cell.type!==terrain) flag(key,'Local and published terrain disagree')
      if (cell && ((cell.walk===true && blocked(terrain)) || (cell.walk===false && terrain==='corridor')))
        flag(key,'Local terrain contradicts published walkability')
    }
    for (const [key,stack] of shared) if (stack.length>1) {
      const ids=stack.map(o=>o.id)
      const together=new Set(ids).size===stack.length && stack.every(o=>!uncertain(o) &&
        o.stackIds && ids.every(id=>o.stackIds.includes(id)))
      const unresolved=stack.some(o=>classification(o)===kinds[0])
      if (together) layers.push(parseKey(key))
      if (!together || (unresolved && groups.has(key))) flag(key,'Multiple graphics at one anchor · inspect layers')
    }
    for (const [key,types] of groups) {
      if (types.size>1) flag(key,'Conflicting local terrain labels')
      if (!revision || !published || issues.has(key) || published.has(key)) continue
      const terrain=[...types][0]
      const inferred=projected.has(key)||(shared.get(key)||[]).some(o=>pattern(o)===classification(o))
      candidates.push([...parseKey(key),terrain,null,0,inferred?(positions.has(key)?true:null):terrain==='corridor'?true:blocked(terrain)?false:null,[],
        terrain==='possibleExit'?'uncertain':'preliminary'])
    }
    cachedReview={size:objects.size,visits:positions.size,index:published,rev:revision,
      permanent,unknown,transient,issues,candidates,layers}
    return cachedReview
  }

  // Derive the library from deduplicated local evidence, including older backups.
  // Suggestions never enter labelsById or the terrain proposal path without review.
  function reliability(o) {
    if (o.ambiguous || o.relocated) return 0
    const key=keyOf([o.x,o.y])
    return Math.max(0,Math.min(95,20+Math.min(30,(o.views||0)*5)+(o.beforeArrival?20:0)+
      (positions.has(key)?10:0)+(stepped.has(key)?15:0)-(o.changed?35:0)))
  }
  function inferLibrary() {
    const groups=new Map(),occupied=new Map()
    let footprintBudget=500000
    for (const o of objects.values()) {
      if (!groups.has(o.id)) groups.set(o.id,[])
      groups.get(o.id).push(o)
      if (temporary(o)) continue
      // Count overlaps only within a bounded footprint. Oversize imports cannot vote.
      footprintBudget-=o.w*o.h
      if (footprintBudget<0) continue
      for (let x=o.x;x<o.x+o.w;x++) for (let y=o.y;y>o.y-o.h;y--) {
        const key=keyOf([x,y])
        occupied.set(key,(occupied.get(key)||0)+1)
      }
    }
    library=new Map()
    for (const [id,placements] of groups) {
      const variants=new Set(),anchors=new Set(),votes=new Set(),walks=new Set(),barriers=new Set()
      let changes=0,stable=0,conflict=false,blockedReference=false,prior=0,layered=0,relocated=0
      const visits=new Set(),traversed=new Set()
      for (const o of placements) {
        const key=keyOf([o.x,o.y])
        if (o.variant) variants.add(o.variant)
        if (o.ambiguous || o.w!==1 || o.h!==1 || o.override) conflict=true
        if (published?.get(key)?.walk===false || published?.get(key)?.status==='conflict') blockedReference=true
        if (anchors.has(key)) continue
        anchors.add(key)
        if (o.coVisible) layered++
        if (o.relocated) relocated++
        if (!uncertain(o) && !temporary(o) && positions.has(key)) {
          visits.add(key)
          if (stepped.has(key)) traversed.add(key)
          if (o.beforeArrival) prior++
        }
        if (o.changed) changes++
        else if (o.views>=2) stable++
        if (occupied.get(key)!==1 || uncertain(o) || temporary(o)) continue
        if (positions.has(key)) votes.add(key)
        if (stepped.has(key)) walks.add(key)
        if (possibleBarrier(key)) barriers.add(key)
      }
      let suggestion=null,score=0
      if (!conflict && variants.size<=1) {
        const noise=changes/anchors.size
        if (changes>=2 && changes*2>=anchors.size && !stable && !prior) {
          suggestion='Temporary'
          score=Math.min(85,45+changes*8)
        } else if (footprintBudget>=0 && !blockedReference && noise<=0.25 && !relocated &&
                   !barriers.size && (votes.size>=3 || (votes.size>=2 && prior>=4 && traversed.size>=4))) {
          suggestion='Floor'
          score=Math.round(Math.min(95,35+Math.min(30,votes.size*5)+Math.min(15,traversed.size*3)+
            Math.min(10,prior*2)+Math.min(10,stable))-noise*60)
        } else if (!votes.size && layered>=3 && prior>=3 && stable>=3 && noise<=0.3 && !relocated) {
          suggestion='Environmental layer'
          score=Math.round(Math.min(85,35+Math.min(30,prior*4)+Math.min(20,stable))-noise*50)
        } else if (footprintBudget>=0 && !changes && !votes.size && barriers.size>=2 &&
                   ![...anchors].some(k=>positions.has(k)||coordinateOnly.has(k))) {
          suggestion='Possible barrier'
          score=Math.min(65,30+barriers.size*5)
        }
      }
      library.set(id,{id,confirmed:labelsById.get(id)||null,suggestion,score,anchors:anchors.size,
        visited:visits.size,stepAnchors:traversed.size,beforeArrival:prior,layered,relocated,
        soloVisits:votes.size,walked:walks.size,changes,stable,barrierAnchors:barriers.size,
        mixed:conflict || variants.size>1})
    }
  }
  function possibleBarrier(key) {
    return (stalled.get(key)||0)>=2 && !positions.has(key) && !coordinateOnly.has(key) &&
      published?.get(key)?.walk!==true
  }
  function evidenceReview() {
    const {issues,layers}=reviewData()
    const walkability=[],barriers=[],environment=[]
    for (const key of positions) {
      const cell=published?.get(key)
      if (revision && cell?.walk===true && cell.status!=='conflict') continue
      const reasons=[...(issues.get(key)||[])]
      const conflict=cell?.walk===false || cell?.status==='conflict' ||
        reasons.some(r=>r.includes('blocked locally') || r.includes('Conflicting local'))
      walkability.push({at:parseKey(key),basis:stepped.has(key)?'cardinal step':'aligned visit',
        status:conflict?'resolve conflict':!revision?'check reference':stepped.has(key)?'review walkability':'review visit',
        graphicReview:reasons})
    }
    for (const [key,n] of stalled) if (possibleBarrier(key)) barriers.push({at:parseKey(key),attempts:n})
    for (const hint of library.values()) {
      if (!hint.suggestion || hint.confirmed) continue
      if (hint.suggestion==='Possible barrier') barriers.push({fingerprint:hint})
      else if (hint.suggestion!=='Temporary') environment.push(hint)
    }
    return {format:'ct-labyrinth-evidence/1',status:'private review only',baseRevision:revision,
      motion:session?.motion||importedMotion,walkability,barriers,environment,layeredAnchors:layers}
  }
  $('evidenceFile').onclick=()=>download('labyrinth-evidence.json',JSON.stringify(evidenceReview(),null,2))
  function readiness() {
    const {issues,candidates,permanent,unknown,transient}=reviewData()
    return {reference:sync.state,baseRevision:revision,proposed:candidates.length,
      permanent:permanent.length,unclassified:unknown,temporary:transient,reviewCoordinates:issues.size,
      pending:coordinateOnly.size,walked:stepped.size,alignedVisits:positions.size,
      coVisibleStacks:reviewData().layers.length,
      possibleBarriers:[...stalled.keys()].filter(possibleBarrier).map(parseKey),
      inferred:[...library.values()].filter(h=>h.suggestion && !h.confirmed).length}
  }
  function learningPanel() {
    const r=readiness()
    $('learningStats').textContent=r.inferred+' inferred IDs · '+r.walked+' walked cells · '+
      r.possibleBarriers.length+' possible barriers · '+r.proposed+' proposed tiles · '+r.reviewCoordinates+' to review'
    $('suggestions').replaceChildren()
    for (const hint of [...library.values()].sort((a,b)=>b.score-a.score)) {
      const button=document.createElement('button')
      button.textContent=hint.id.slice(-8)+' · '+(hint.confirmed || (hint.suggestion?
        hint.suggestion+' · '+hint.score+'/100':'Insufficient evidence'))
      button.onclick=()=>chooseObject([...objects.values()].find(o=>o.id===hint.id))
      $('suggestions').append(button)
    }
  }
  $('learning').ontoggle=()=>{ if ($('learning').open) learningPanel() }
  function showHint() {
    const hint=library.get($('asset').value)
    $('inference').textContent=hint?[(hint.suggestion?hint.suggestion+' · '+hint.score+'/100':
      hint.mixed?'Mixed evidence or multi-cell footprint':'Insufficient evidence'),
      hint.soloVisits+' solo visits · '+hint.stepAnchors+' step anchors · '+hint.beforeArrival+' seen before arrival · '+hint.changes+' changed · '+
      hint.barrierAnchors+' possible barriers',
      ...(hint.changes && hint.suggestion==='Floor'?['Changed placements need individual review.']:[])].join('\n'):''
    $('confirmHint').disabled=recording || !hint || !['Floor','Temporary'].includes(hint.suggestion) || !!hint.confirmed || (hint.suggestion==='Floor' && hint.changes>0)
  }
  $('confirmHint').onclick=()=>{
    const hint=library.get($('asset').value)
    if (!hint || $('confirmHint').disabled) return
    labelsById.set(hint.id,hint.suggestion)
    saveLabels()
  }

  function publicationReport() {
    const {permanent,unknown,transient,issues,candidates}=reviewData()
    return JSON.stringify({
      format:'ct-labyrinth-publication/1',status:'manual review required',
      baseRevision:revision,referenceState:sync.state,grid:{north:'+y',east:'+x',anchor:'top left'},
      excluded:{unclassified:unknown,temporary:transient},
      observations:permanent,candidateTiles:candidates,
      review:[...issues].map(([key,reasons])=>({at:parseKey(key),reasons:[...reasons],
        reference:published?.get(key)||null}))
    },null,2)
  }

  function showIssue() {
    const key=$('issue').value
    $('reasons').textContent=[...(reviewData().issues.get(key)||[])].join('\n')
    $('inspectIssue').disabled=!key || !objectsAt(...parseKey(key)).length
  }
  function refreshReview() {
    if (!$('publication').open) return
    const {permanent,unknown,transient,issues,candidates}=reviewData()
    $('readyFile').disabled=!revision || !candidates.length
    $('ready').textContent=[permanent.length+' permanent · '+transient+' temporary · '+unknown+' unclassified',
      issues.size+' coordinates to review · '+candidates.length+' proposed additions',
      reviewData().layers.length+' co-visible stacks · '+positions.size+' aligned visits',
      stepped.size+' walked · '+coordinateOnly.size+' pending · '+readiness().possibleBarriers.length+' possible barriers',
      revision?'Base '+revision.slice(0,8):'Check map to enable terrain suggestions.'].join('\n')
    const selected=$('issue').value
    $('issue').replaceChildren()
    for (const [key,reasons] of issues) $('issue').add(new Option(key+' · '+[...reasons][0],key))
    if (issues.has(selected)) $('issue').value=selected
    $('issue').disabled=!issues.size
    showIssue()
  }
  $('publication').ontoggle=refreshReview
  $('issue').onchange=showIssue
  $('inspectIssue').onclick=()=>{
    const point=parseKey($('issue').value)
    chooseObject(objectsAt(...point).find(o=>!temporary(o))||objectsAt(...point)[0],point)
  }
  $('viewReview').onclick=()=>displayReport(publicationReport())
  $('saveReview').onclick=()=>download('labyrinth-publication-review.json',publicationReport())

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
        const review=cell?.status==='conflict' || reviewData().issues.has(key)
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
    if (!published) stats.published=stats.verified=null
    return {label,stats,lines}
  }

  // Draw a coverage diagram only. Empty space carries no terrain inference.
  let atlasBounds=null
  const svgNS='http://www.w3.org/2000/svg'
  function drawOverview() {
    if (!$('atlas').open) return
    const svg=$('overview'), extent=$('extent').value
    const local=known(), keys=new Set(local)
    if (extent==='all' && published) for (const k of published.keys()) keys.add(k)
    let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity
    for (const k of keys) {
      const [x,y]=parseKey(k)
      left=Math.min(x,left);right=Math.max(x,right);bottom=Math.min(y,bottom);top=Math.max(y,top)
    }
    if (extent==='near' && current) {
      left=current.center[0]-Math.floor(current.cols/2)
      top=current.center[1]+Math.floor(current.rows/2)
      right=left+current.cols-1
      bottom=top-current.rows+1
      if (published) for (const k of published.keys()) keys.add(k)
    }
    svg.replaceChildren()
    atlasBounds=null
    if (!Number.isFinite(left)) {
      $('progress').textContent='Record or import observations to begin.'
      return
    }
    const explore=new Set()
    for (const key of positions) {
      const [x,y]=parseKey(key)
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const k=keyOf([x+dx,y+dy])
        if (!local.has(k) && !published?.has(k)) explore.add(k)
      }
    }
    const paths=Array(6).fill('')
    const marks=['m-.17 0h.34','m-.27 0a.27 .27 0 1 0 .54 0a.27 .27 0 1 0 -.54 0',
      'm0 -.42l.42 .42-.42 .42-.42-.42z','m-.32 0h.64m-.32-.32v.64',
      'm-.31 0l.2 .22.42-.5','m0-.34v.4m0 .22v.04']
    const inside=(x,y)=>x>=left-1 && x<=right+1 && y>=bottom-1 && y<=top+1
    for (const key of new Set([...keys,...explore])) {
      const [x,y]=parseKey(key)
      if (!inside(x,y)) continue
      const cell=published?.get(key)
      const review=cell?.status==='conflict' || reviewData().issues.has(key)
      const i=review?5:positions.has(key)?4:explore.has(key)?3:cell?.status==='verified'?2:anchors.has(key)?1:0
      paths[i]+='M'+x+' '+(-y)+marks[i]
    }
    atlasBounds=[left-1.5,-top-1.5,right-left+3,top-bottom+3]
    svg.setAttribute('viewBox',atlasBounds.join(' '))
    paths.forEach((d,i)=>{
      if (!d) return
      const path=document.createElementNS(svgNS,'path')
      path.setAttribute('d',d)
      path.setAttribute('stroke',['#9caaba','#83b9ff','#d8afff','#fdc979','#65e4ca','#ff8088'][i])
      path.setAttribute('stroke-width','.17')
      path.setAttribute('stroke-linecap','round')
      path.setAttribute('fill','none')
      svg.append(path)
    })
    const verified=published?[...local].filter(k=>published.get(k)?.status==='verified').length:'?'
    $('progress').textContent=positions.size+' visited · '+anchors.size+' object anchors · '+local.size+
      ' unique local cells · '+verified+' verified locally covered cells\n'+explore.size+
      ' adjacent cells to investigate. Traversability unknown.'
  }
  $('atlas').ontoggle=$('extent').onchange=drawOverview
  $('overview').onclick=e=>{
    const matrix=$('overview').getScreenCTM()
    if (!atlasBounds || !matrix) return
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
    const key=keyOf([Math.round(point.x),Math.round(-point.y)])
    const cell=published?.get(key)
    const items=objectsAt(...parseKey(key)).filter(o=>!temporary(o))
    $('fromCell').hidden=!items.length
    $('fromCell').onclick=()=>chooseObject(items[0],parseKey(key))
    $('cell').textContent=[key,positions.has(key)?'Visited':'',cell?cell.type+' · '+cell.status:'',
      ...items.map(o=>classification(o)+' '+o.id.slice(-6)+' '+o.w+'×'+o.h)
    ].filter(Boolean).join(' · ')+(cell || items.length || positions.has(key)?'':' · No record')
  }

  // Associate existing, visible DOM elements with local placements. Never
  // request image data or use an offscreen object for identification.
  let outlineTimer
  function clearHighlight() {
    clearTimeout(outlineTimer)
    $('highlights').replaceChildren()
  }
  function visiblePlacements() {
    const found=locate()
    if (!found) return []
    const box=found.view.getBoundingClientRect(), boardBox=found.board.getBoundingClientRect()
    const pitch=boardBox.height/1000
    const matches=[]
    if (!pitch) return matches
    for (const img of found.board.querySelectorAll('img')) {
      const r=img.getBoundingClientRect()
      if (!img.naturalWidth || !r.width || !r.height || r.left<box.left || r.right>box.right ||
          r.top<box.top || r.bottom>box.bottom || img.closest('[hidden],[inert],a[href*="profiles.php"]') ||
          img.checkVisibility && !img.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue
      const clip=visibleBox(img,r,box)
      if (!clip || clip[2]-clip[0]<r.width-.1 || clip[3]-clip[1]<r.height-.1) continue
      const stack=document.elementsFromPoint(r.left+r.width/2,r.top+r.height/2)
      const rank=stack.indexOf(img)
      if ((rank<0?stack:stack.slice(0,rank)).some(el=>{
        if (el===host || el.contains(img)) return false
        const css=getComputedStyle(el)
        return css.opacity==='1' && css.backgroundColor.startsWith('rgb(')
      })) continue
      const numbers=[r.left-boardBox.left,r.top-boardBox.top,r.width,r.height]
      if (numbers.some(n=>Math.abs(n-Math.round(n/pitch)*pitch)>.5)) continue
      const [x,row,w,h]=numbers.map(n=>Math.round(n/pitch))
      const style=getComputedStyle(img)
      const key=objectKey({x,y:500-row,id:assetId(img),w,h,
        transform:[style.transform,style.rotate,style.scale].join(' ')})
      const o=objects.get(key)
      if (o) matches.push({o,r})
    }
    return matches
  }

  function mark(r,text='') {
    const node=document.createElement('div')
    node.style.cssText='position:fixed;outline:2px solid #ffcf65;left:'+r.left+'px;top:'+r.top+
      'px;width:'+r.width+'px;height:'+r.height+'px;pointer-events:none'
    if (text) {
      const badge=document.createElement('strong')
      badge.textContent=text
      node.append(badge)
    }
    $('highlights').append(node)
  }
  function highlight(single) {
    clearHighlight()
    for (const {o,r} of visiblePlacements()) {
      if (single?objectKey(o)===$('placement').value:o.id===$('asset').value) mark(r)
    }
    if (!$('highlights').childElementCount) {
      $('assetInfo').textContent='No fully visible match. Try again when the asset is in view.'
      return
    }
    hide(true)
    outlineTimer=setTimeout(clearHighlight,4500)
  }
  $('locate').onclick=()=>highlight(false)
  $('single').onclick=()=>highlight(true)
  $('scan').onclick=()=>{
    clearHighlight()
    const seen=new Set(), badges=new Map()
    $('gallery').replaceChildren()
    for (const {o,r} of visiblePlacements()) {
      if (seen.has(o.id)) continue
      seen.add(o.id)
      const number=String(seen.size)
      const location=keyOf([o.x,o.y])
      if (!badges.has(location)) badges.set(location,{r,numbers:[]})
      badges.get(location).numbers.push(number)
      const button=document.createElement('button')
      button.textContent=number+' · '+o.id.slice(-6)+' · '+o.w+'×'+o.h
      button.onclick=()=>chooseObject(o)
      $('gallery').append(button)
    }
    for (const {r,numbers} of badges.values()) mark(r,numbers.join('/'))
    $('galleryHint').textContent=seen.size?
      'Reopen Mapper and select a number from this scan. Each number marks one example.':
      'No recorded matches visible. Record a settled view first.'
    if (seen.size) {
      hide(true)
      outlineTimer=setTimeout(clearHighlight,8000)
    }
  }
  window.addEventListener('scroll',clearHighlight,true)
  window.addEventListener('resize',clearHighlight)
  $('override').add(new Option('Use ID default',''))
  for (const kind of kinds) {
    $('kind').add(new Option(kind,kind))
    $('override').add(new Option(kind,kind))
  }

  function chooseObject(o,point) {
    if (!o || !objects.has(objectKey(o))) return
    $('catalogue').open=true
    catalogue()
    $('asset').value=o.id
    describeAsset(objectKey(o))
    if (point) showStack(...point)
    $('placement').scrollIntoView({block:'nearest'})
  }

  function showStack(x,y) {
    const key=keyOf([x,y])
    const layers=objectsAt(x,y)
    layers.sort(layerOrder)
    $('stackInfo').textContent=[key,layers.length+' overlapping bounds · estimated back to front',
      ...(reviewData().issues.get(key)||[])].join('\n')
    $('stack').replaceChildren()
    for (const o of layers) {
      const button=document.createElement('button')
      const l=o.layer
      button.textContent=o.id.slice(-6)+' · '+classification(o)+' · '+o.x+','+o.y+
        (l?' · z '+l.parentZ+'/'+l.z+' · DOM '+l.order:' · order unknown')
      button.setAttribute('aria-pressed',String(objectKey(o)===$('placement').value))
      button.onclick=()=>chooseObject(o,[x,y])
      $('stack').append(button)
    }
    for (const btn of $('footprint').children) btn.setAttribute('aria-pressed',String(btn.dataset.at===key))
  }

  function describePlacement() {
    const o=objects.get($('placement').value)
    $('override').disabled=$('single').disabled=!o
    $('footprint').replaceChildren()
    $('stack').replaceChildren()
    $('stackInfo').textContent=$('placementInfo').textContent=''
    if (!o) return
    $('override').value=o.override||''
    $('placementInfo').textContent=[classification(o)+' · '+(temporary(o)?'temporary':classification(o)===kinds[0]?'needs classification':'permanent'),
      'NW '+o.x+','+o.y+' → SE '+(o.x+o.w-1)+','+(o.y-o.h+1)+' · '+o.w+'×'+o.h,
      o.natural?'Original '+o.natural.join('×')+' px':'Original dimensions unknown',
      evidence(o)+' · '+(o.views||0)+' recorded views · reliability '+reliability(o)+'/100',
      'Transform · '+o.transform].join('\n')
    // Limit button count for unusually large imported footprints.
    const w=Math.min(16,o.w),h=Math.min(16,o.h)
    if (w!==o.w || h!==o.h) $('placementInfo').textContent+='\nShowing the north-west '+w+'×'+h+' cells.'
    $('footprint').style.gridTemplateColumns='repeat('+w+', 46px)'
    for (let j=0;j<h;j++) for (let i=0;i<w;i++) {
      const x=o.x+i,y=o.y-j
      const button=document.createElement('button')
      button.dataset.at=keyOf([x,y])
      button.textContent=x+'\n'+y
      button.onclick=()=>showStack(x,y)
      $('footprint').append(button)
    }
    showStack(o.x,o.y)
  }
  function describeAsset(preferred) {
    const id=$('asset').value
    showHint()
    const matches=[...objects.values()].filter(o=>o.id===id)
    $('kind').disabled=$('locate').disabled=$('placement').disabled=!matches.length
    $('kind').value=labelsById.get(id)||pattern(matches[0]||{})||kinds[0]
    $('assetInfo').textContent=matches.length?id+' · '+matches.length+' placements · '+
      matches.filter(o=>o.override).length+' overrides':'No local graphics yet.'
    $('placement').replaceChildren()
    for (const o of matches) $('placement').add(new Option(o.x+','+o.y+' · '+o.w+'×'+o.h+' · '+classification(o)+
      (o.override?' *':''),objectKey(o)))
    if (preferred && objects.get(preferred)?.id===id) $('placement').value=preferred
    describePlacement()
  }
  // Each original 12×12 design is a list of integer rectangles, back to front.
  // Share the same recipes between the SVG picker and the north-up canvas.
  function makeTile(kind) {
    const rects=[]
    const put=(color,x=0,y=0,w=1,h=1)=>rects.push([color,x,y,w,h])
    const snow='#f4ffff',shade='#9cc7dc',ink='#15293c',gold='#ffd565'
    switch (kind) {
      case 'Corridor':
        put('#d1eaf2',0,0,12,12)
        put(snow,0,0,5,1); put(snow,1,1,2); put(snow,7,7,4); put(snow,9,6)
        put(shade,2,9,2); put(shade,3,8); put(shade,8,3,2)
        break
      case 'Floor':
        put('#41745a',0,0,12,12)
        for (const [x,y] of [[1,4],[8,3],[5,10]]) {
          put('#265448',x,y,3); put('#99c872',x+1,y-2,1,2); put('#79ac67',x+2,y-1)
        }
        break
      case 'Wall':
        put(ink,0,0,12,12)
        for (let y=0;y<12;y+=4) for (let x=y===4?-3:0;x<12;x+=6) {
          const left=Math.max(x,0),width=Math.min(12,x+5)-left
          put('#884456',left,y,width,3); put('#cf7469',left,y,width)
          put('#a9545c',left,y+1,width)
        }
        put(snow,0,0,12); put(shade,0,1,4); put(snow,9,1,2)
        break
      case 'Water':
        put('#1b547d',0,0,12,12)
        for (const [x,y] of [[0,2],[6,6],[2,10]]) {
          put('#308fc1',x,y,6,2); put('#86e4ee',x+1,y,3); put('#bfeefb',x+4,y-1,2)
        }
        break
      case 'Obstacle':
        put(ink,1,4,10,7); put(ink,3,2,6,2)
        put('#53637c',2,4,8,6); put('#8492a6',3,3,5,5)
        put('#adbcd0',3,4,2,3); put('#39455d',7,8,3,2)
        put(snow,3,1,6,2); put(snow,2,3,8); put(shade,6,4,3)
        break
      case 'Decoration':
        put('#704237',5,9,2,3)
        for (let i=0;i<3;i++) {
          const x=4-i,y=2+i*3
          put('#12483f',x-1,y+1,14-2*x,2); put('#338769',x,y,12-2*x,2)
          put(snow,x,y,12-2*x); put('#ed5360',i===1?7:4,y+1)
        }
        put(gold,5,0,2,2); put(gold,4,1,4); put(gold,8,9)
        break
      case 'Entrance':
      case 'Exit':
      case 'Possible exit': {
        const trim=kind==='Entrance'?'#6de0bb':kind==='Exit'?gold:'#e69eff'
        put(ink,1,3,10,9); put(ink,3,1,6,2)
        put(trim,2,3,8,8); put(trim,3,2,6); put(ink,4,4,4,7)
        put(snow,3,1,6); put(trim,1,11,10)
        if (kind==='Possible exit') {
          put(trim,5,5,2); put(trim,6,6); put(trim,5,7); put(trim,5,9)
        } else {
          const y=kind==='Exit'?5:9,dir=kind==='Exit'?1:-1
          put(snow,5,5,2,5); put(snow,4,y+dir,4)
        }
        break
      }
    }
    return rects
  }
  const tiles=new Map(kinds.map(kind=>[kind,makeTile(kind)]).filter(([,rects])=>rects.length))
  const tileName=o=>tiles.has(classification(o))?classification(o):null
  function tileIcon(kind) {
    const icon=document.createElementNS(svgNS,'svg')
    icon.setAttribute('class','tile')
    icon.setAttribute('viewBox','0 0 12 12')
    for (const [fill,x,y,width,height] of tiles.get(kind)) {
      const rect=document.createElementNS(svgNS,'rect')
      for (const [key,value] of Object.entries({fill,x,y,width,height})) rect.setAttribute(key,value)
      icon.append(rect)
    }
    return icon
  }
  function drawCards() {
    const groups=new Map()
    for (const o of objects.values()) {
      const group=temporary(o)?'temporary':classification(o)===kinds[0]?'unknown':'permanent'
      const filter=$('filter').value
      if (filter!=='all' && filter!==group && !(filter==='multi' && o.w*o.h>1)) continue
      const key=[o.variant||o.id,o.w,o.h,classification(o)].join()
      if (!groups.has(key)) groups.set(key,{o,group,n:0})
      groups.get(key).n++
    }
    $('cards').replaceChildren()
    for (const {o,group,n} of groups.values()) {
      const card=document.createElement('button')
      card.dataset.group=group
      card.dataset.asset=o.id
      card.textContent=o.id.slice(-6)+' · '+n
      const icon=document.createElementNS(svgNS,'svg')
      icon.setAttribute('viewBox',[-.1,-.1,o.w+.2,o.h+.2].join(' '))
      const path=document.createElementNS(svgNS,'path')
      let d='M0 0H'+o.w+'V'+o.h+'H0Z'
      for (let x=1;x<Math.min(16,o.w);x++) d+='M'+x+' 0V'+o.h
      for (let y=1;y<Math.min(16,o.h);y++) d+='M0 '+y+'H'+o.w
      path.setAttribute('d',d)
      path.setAttribute('fill','none')
      path.setAttribute('stroke',group==='temporary'?'#bfc9d1':group==='unknown'?'#fdc979':'#65e4ca')
      path.setAttribute('vector-effect','non-scaling-stroke')
      icon.append(path)
      const info=document.createElement('small')
      info.textContent=o.w+'×'+o.h+' · '+classification(o)
      card.append(tileName(o)?tileIcon(tileName(o)):icon,info)
      card.onclick=()=>chooseObject(o)
      $('cards').append(card)
    }
    if (!groups.size) $('cards').textContent='No matching graphics.'
  }
  $('filter').onchange=drawCards
  function catalogue() {
    if (!$('catalogue').open) return
    const id=$('asset').value, preferred=$('placement').value
    const entries=count([...objects.values()].map(o=>o.id))
    const signature=JSON.stringify([entries,[...labelsById]])
    if ($('asset').dataset.signature===signature) return
    $('asset').dataset.signature=signature
    drawCards()
    const {permanent,unknown,transient}=reviewData()
    $('inventory').textContent=permanent.length+' permanent · '+transient+' temporary · '+unknown+' unclassified'
    $('asset').replaceChildren()
    for (const [key,n] of entries) $('asset').add(new Option(key.slice(-8)+' · '+n+' · '+(labelsById.get(key)||kinds[0]),key))
    if (entries.some(([key])=>key===id)) $('asset').value=id
    describeAsset(preferred)
  }
  $('catalogue').ontoggle=catalogue
  $('asset').onchange=()=>describeAsset()
  $('placement').onchange=describePlacement
  function saveLabels() {
    if(cloud.on) enqueueCloud([],Array.from(objects.values()).filter(o=>o.id===$('asset').value && cloud.liveIds?.has(objectKey(o))))
    rebuildAnchors()
    baseline=known()
    persist()
    updatePanel()
  }
  $('kind').onchange=()=>{
    const id=$('asset').value
    if (!validId(id)) return
    labelsById.set(id,$('kind').value)
    saveLabels()
  }
  $('override').onchange=()=>{
    const o=objects.get($('placement').value)
    if (!o) return
    if ($('override').value) o.override=$('override').value
    else delete o.override
    saveLabels()
  }


  function updatePanel() {
    $('outside').disabled=recording
    $('armTransfer').disabled=!recording
    $('armTransfer').textContent=outside?'Arm entry':'Arm exit'
    $('entryHere').disabled=!recording || !outside
    $('portalCount').textContent=portalEvents.size+' recorded crossings'
    $('file').disabled=recording
    $('bundle').disabled=$('viewBundle').disabled=recording || (!samples.length && !objects.size && !positions.size && !coordinateOnly.size)
    if (!panel.hidden) {
      inferLibrary()
      if ($('learning').open) learningPanel()
      showHint()
    }
    $('assetStatus').textContent=graphics.size+' image variants · '+backgroundsSeen.size+' CSS backgrounds · metadata only'
    if (!panel.hidden && $('preview').open && !recording) renderArt()
    if (!panel.hidden) { drawOverview(); catalogue(); refreshReview() }
    const c=coverage()
    const summary=c?(synced?'':'Last aligned · ')+keyOf(current.center)+' · '+c.label:'Waiting for aligned position'
    const stats=c?.stats
    $('summary').textContent=[
      summary,
      !synced && session?.holdReason,
      c && current.cols+' × '+current.rows+' · Published '+(published?stats.published:'?')+
        ' · Prior local '+stats.priorLocal+' · New '+stats.newLocal,
      c && 'Unverified '+(published?stats.cells-stats.verified:'?')+' · Review '+(published?stats.review:stats.review+' local')+
        ' · Unseen '+stats.unseen,
      objects.size+' objects · '+new Set([...objects.values()].map(o=>o.id)).size+' asset IDs',
      session && session.buffered!=null && session.buffered+' additional board images outside the visible scan',
      session && session.newObjects+' new objects · '+session.recovered+' recovered · '+session.held+' held frames · '+session.motion.diagonals.length+' diagonal transitions · '+session.motion.jumps.length+' larger jumps',
      coordinateOnly.size+' coordinate-only · awaiting aligned revisit',sourceStatus,storageWarning
    ].filter(Boolean).join('\n')
    $('coverage').textContent=c?c.lines.join('\n'):'No synchronized position yet'
    $('forget').disabled=recording || (!portalEvents.size && !positions.size && !objects.size && !coordinateOnly.size && !graphics.size)
    $('exportMap').disabled=$('viewMap').disabled=!portalEvents.size && !positions.size && !objects.size && !coordinateOnly.size
    $('open').textContent=recording && (outside||crossingIntent)?(crossingIntent?'● Portal pending':'● Outside · waiting for entry'):recording?(view?'● '+(synced?keyOf(current.center)+' · '+c.label:'Syncing')+
      (sync.state==='current'?'':published?' · STALE':' · Local')+' · '+(samples.length+dropped):'Waiting for map'):(samples.length?'Mapper · Stopped':'Mapper · Not recording')
  }

  function localReport() {
    const active=[...objects.values()].filter(o=>!temporary(o))
    return JSON.stringify({format:'ct-labyrinth-observations/4',network:sync,
      classifications:Object.fromEntries(labelsById),temporaryObjects:[...objects.values()].filter(o=>temporary(o)),grid:{east:'+x',north:'+y',anchor:'top left'},
      status:'unverified',publishedRevision:revision,terrainRevision:revision?sync.lastGood?.terrainRevision:null,latest:current,coverage:coverage()?.stats,
      stepped:[...stepped].map(parseKey),stalled:[...stalled].map(([k,n])=>[parseKey(k),n]),
      session,portals:[...portalEvents.values()],coordinateOnly:[...coordinateOnly].map(parseKey),positions:[...positions].map(parseKey),objects:active,
      assetCounts:count(active.map(o=>o.id)),
      conflicts:[...reviewData().issues].map(([key,reasons])=>({at:parseKey(key),reasons:[...reasons]})),
      review:published?[...positions].filter(k=>published.get(k)?.walk===false).map(parseKey):null},null,2)
  }
  function assetReport() {
    const groups=new Map()
    for (const o of objects.values()) {
      if (!groups.has(o.id)) groups.set(o.id,[])
      groups.get(o.id).push({...o,kind:classification(o),genericTile:tileName(o),reliability:reliability(o),evidence:evidence(o)})
    }
    return JSON.stringify({format:'ct-labyrinth-assets/1',status:'local identification only',
      assets:[...groups].map(([id,placements])=>({id,inference:library.get(id),default:labelsById.get(id)||kinds[0],
        placements:placements.sort(layerOrder)})),
      images:[...graphics.values()],
      backgrounds:[...backgroundsSeen.values()]},null,2)
  }
  $('assetsJSON').onclick=()=>displayReport(assetReport())
  $('saveAssets').onclick=()=>download('labyrinth-assets.json',assetReport())
  $('readyFile').onclick=()=>{
    const {candidates}=reviewData()
    if (!revision || !candidates.length) return
    download('labyrinth-proposals.json',JSON.stringify({format:'ct-labyrinth-proposals/1',
      status:'manual review required',baseRevision:revision,candidateTiles:candidates},null,2))
  }
  function unresolvedReport() {
    const {issues}=reviewData()
    const observations=[...objects.values()].filter(o=>!temporary(o) &&
      (classification(o)===kinds[0] || issues.has(keyOf([o.x,o.y])) || !revision))
    return JSON.stringify({format:'ct-labyrinth-unresolved/1',
      baseRevision:revision,possibleBarriers:readiness().possibleBarriers,coordinateOnly:[...coordinateOnly].map(parseKey),gaps:session?.gaps||[],
      review:[...issues].map(([key,reasons])=>({at:parseKey(key),reasons:[...reasons]})),
      observations:observations.map(o=>({...o,kind:classification(o),evidence:evidence(o)}))},null,2)
  }
  $('pendingFile').onclick=()=>download('labyrinth-unresolved.json',unresolvedReport())
  function combinedReport() {
    inferLibrary()
    // Append compact diagnostic samples directly to avoid inflating them into a second object graph.
    const fields={format:'ct-labyrinth-bundle/1',version:'5.3.2',readiness:readiness(),evidence:evidenceReview()}
    return JSON.stringify(fields).slice(0,-1)+',"map":'+localReport()+',"catalogue":'+assetReport()+
      ',"publication":'+publicationReport()+',"unresolved":'+unresolvedReport()+
      ',"diagnostics":'+(samples.length?report():'null')+'}'
  }
  $('bundle').onclick=()=>download('labyrinth-complete.json',combinedReport())
  $('viewBundle').onclick=()=>displayReport(combinedReport())

  function layerOrder(a,b) {
    const z=n=>Number(n)||0
    return z(a.layer?.parentZ)-z(b.layer?.parentZ) ||
      z(a.layer?.z)-z(b.layer?.z) || z(a.layer?.order)-z(b.layer?.order)
  }
  function renderArt() {
    const canvas=$('art')
    let ctx
    try { ctx=canvas.getContext('2d') } catch {}
    if (!ctx) { $('artStatus').textContent='Canvas preview unavailable.'; return }
    ctx.clearRect(0,0,canvas.width,canvas.height)
    const list=[...objects.values()].filter(o=>!temporary(o) && !uncertain(o)).sort(layerOrder)
    let west=Infinity,east=-Infinity,north=-Infinity,south=Infinity
    for (const o of list) {
      west=Math.min(west,o.x);east=Math.max(east,o.x+o.w)
      north=Math.max(north,o.y);south=Math.min(south,o.y-o.h)
    }
    const visits=$('walkArt').checked?[...positions].map(parseKey):[]
    for (const [x,y] of visits) {
      west=Math.min(west,x);east=Math.max(east,x+1)
      north=Math.max(north,y);south=Math.min(south,y-1)
    }
    const span=Math.min(96,canvas.width/(east-west),canvas.height/(north-south))
    const pitch=span>=12?12*Math.floor(span/12):span
    const issues=reviewData().issues
    const outline=[]
    let drawn=0
    for (const o of list) {
      const left=canvas.width/2+(o.x-(west+east)/2)*pitch
      const top=canvas.height/2+((north+south)/2-o.y)*pitch
      const inferred=$('autoArt').checked && !pattern(o) && !o.override && !labelsById.has(o.id) &&
        library.get(o.id)?.suggestion==='Floor' && !issues.has(keyOf([o.x,o.y]))
      const kind=inferred?'Floor':tileName(o)
      if (!tileName(o) || issues.has(keyOf([o.x,o.y]))) outline.push([left,top])
      // Repeat only calibrated terrain, never an arbitrary sprite footprint.
      if (!kind) continue
      ctx.globalAlpha=inferred ? .55 : 1
      const expand=pattern(o)===kind
      for(let dx=0;dx<(expand?o.w:1);dx++) for(let dy=0;dy<(expand?o.h:1);dy++)
      for (const [fill,x,y,w,h] of tiles.get(kind)) {
        const px=Math.round(left+(dx+x/12)*pitch),py=Math.round(top+(dy+y/12)*pitch)
        ctx.fillStyle=fill
        ctx.fillRect(px,py,Math.round(left+(dx+(x+w)/12)*pitch)-px,Math.round(top+(dy+(y+h)/12)*pitch)-py)
      }
      drawn++
    }
    ctx.globalAlpha=1
    if ($('artReview').checked) {
      ctx.strokeStyle='#ffb449'
      ctx.lineWidth=Math.min(3,pitch/6)
      for (const [x,y] of outline) ctx.strokeRect(x+pitch/12,y+pitch/12,pitch*5/6,pitch*5/6)
    }
    for (const [x,y] of visits) {
      ctx.lineWidth=Math.min(4,pitch/7)
      ctx.strokeStyle=stepped.has(keyOf([x,y]))?'#44f5c4':'#70b7ff'
      ctx.strokeRect(canvas.width/2+(x-(west+east)/2+.15)*pitch,
        canvas.height/2+((north+south)/2-y+.15)*pitch,pitch*.7,pitch*.7)
    }
    $('artStatus').textContent=drawn+' of '+list.length+' eligible placements drawn. '+
      (recording?'Stop to refresh. ': '')+(drawn?'':'Assign labels in Asset catalogue to see original tiles.')
  }
  $('walkArt').onchange=$('autoArt').onchange=$('artReview').onchange=renderArt
  $('preview').ontoggle=()=>{ if ($('preview').open) renderArt() }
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
      cloud.seen.clear()
      cloud.liveIds?.clear()
      if(cloud.db) storeRequest('outbox','readwrite',s=>s.clear()).catch(()=>cloudText('Could not erase queued records'))
      importedMotion=null
      stepped.clear()
      stalled.clear()
      labelsById.clear()
      coordinateOnly.clear()
      graphics.clear()
      backgroundsSeen.clear()
      $('cards').replaceChildren()
      $('artStatus').textContent=''
      $('art').width=960
      cachedReview=null
      $('gallery').replaceChildren()
      $('galleryHint').textContent='Scan while stationary to inspect the current viewport.'
      $('fromCell').hidden=true
      $('cell').textContent='Tap the overview to inspect a coordinate.'
      delete $('asset').dataset.signature
      objects.clear()
      clearHighlight()
      positions.clear()
      portalEvents.clear()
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
  showNetwork()
  updatePanel()

  function renderStatus(message) {
    $('status').textContent=message
    updatePanel()
    $('start').disabled=recording
    $('start').textContent=!recording && samples.length?'Resume recording':'Start recording'
    $('stop').disabled=!recording
    for (const id of ['save','show','clear']) $(id).disabled=recording || !samples.length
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
    cachedReview=null
    metrics.noMotion.push({at:elapsed(),origin:parseKey(a.origin),target:parseKey(a.target),kind:a.kind})
    stalled.set(a.target,(stalled.get(a.target)||0)+1)
    scheduleWrite()
    updatePanel()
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
      cachedReview=null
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
      clearHighlight()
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
      renderStatus('Portal transfer unconfirmed. Check Enter/Exit controls.')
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
  $('armTransfer').onclick=()=>{
    if (!recording) return
    armPortal(outside?'PortalEntry':'PortalExit')
    hide(true)
  }
  $('entryHere').onclick=()=>{
    if (!recording || !outside) return
    const at=portalCenter()
    if (!at) return renderStatus('Wait for an aligned Labyrinth coordinate.')
    savePortal('PortalEntry',at)
    tick(true)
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
    const m=data.movement
    renderStatus(['Recording · '+(samples.length+dropped)+' samples · '+data.images+' images',
      geometry.readout?'Coordinate candidate '+geometry.readout.join(', '):'No coordinate label found',
      m?.direction?'Estimated '+m.direction+(m.supported?' · images agree':' · unconfirmed'):'',
      synced?'':data.mapping.state,'Stop before leaving the page.'].filter(Boolean).join('\n'))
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
    clearInterval(cloud.check)
    clearTimeout(settleTimer)
    cancelAnimationFrame(raf)
    raf=until=0
    flush()
    detach()
    hide(false)
    renderStatus(message+' '+samples.length+' samples retained.')
  }
  $('start').onclick=()=>startRecording(false)
  $('outside').onclick=()=>startRecording(true)
  function startRecording(fromOutside) {
    if (recording) return
    outside=fromOutside
    crossingIntent=null
    baseline=known()
    current=previous=null
    synced=false
    priorView=null
    revisitKeys=new Set(coordinateOnly)
    liveTrail=newTrail()
    if (!samples.length) {
      started=performance.now()
      session={motion:newMotion(),revisited:[],accepted:0,held:0,recovered:0,newObjects:0,gaps:[]}
      metrics={portals:[],intentChanges:[],noMotion:[],skippedScans:0,fastChecks:0,version:'5.3.2',holdMs:HOLD,settlingMs:TAIL,bufferMs:WINDOW,inputs:[],movements:[],
        crossings:[],passes:[],coordinateUpdates:[],graphicUpdates:[],scans:0}
    }
    area.value=''
    area.hidden=true
    recording=true
    if (outside) renderStatus('Outside · waiting for Labyrinth entry.')
    refreshPublished()
    cloud.check=setInterval(refreshPublished,60000)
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
    dropped=bytes=series=0
    $('retention').hidden=true
    baseline=known()
    session=null
    renderStatus('Diagnostics cleared. Local map retained. Ready to record.')
  }
})()
