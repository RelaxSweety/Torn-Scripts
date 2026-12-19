// ==UserScript==
// @name         Christmas Town — Map rendering probe
// @namespace    https://github.com/RelaxSweety/Torn-Scripts
// @version      1.0.1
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
      <b>Christmas Town · Render test</b>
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
  let region, start, viewport
  const size = () => [innerWidth, innerHeight, scrollX, scrollY].join(',')
  const report = () => JSON.stringify({format:'ct-render-probe/1', samples}, null, 2)
  const hide = minimized => {
    panel.hidden = minimized
    $('open').hidden = !minimized
  }
  $('open').onclick = () => hide(false)
  $('hide').onclick = () => hide(true)

  function inspect() {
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
    // Only export known field names, numeric coordinate candidates and aggregate counts.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT)
    let visited = 0
    for (let el = walker.nextNode(); el; el = walker.nextNode()) {
      if (++visited > 15000) { truncated = true; break }
      if (el === host || el.matches('script,style,input,textarea,select,[contenteditable]')) continue
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height || r.right <= x || r.bottom <= y || r.left >= x+width || r.top >= y+height) continue
      if (el.checkVisibility && !el.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue
      const style = getComputedStyle(el)
      if (style.visibility !== 'visible' || style.opacity === '0') continue
      const tag = el.localName
      const overlap = (Math.min(r.right,x+width)-Math.max(r.left,x)) *
        (Math.min(r.bottom,y+height)-Math.max(r.top,y))
      if (overlap < r.width*r.height*.5 && overlap < width*height*.25) continue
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
      if (!el.childElementCount && el.childNodes.length === 1 && el.firstChild.nodeType === Node.TEXT_NODE &&
          el.firstChild.length <= 50) {
        const match = el.firstChild.data.trim().match(/^(?:coordinates?\s*:?\s*)?[(\[]?\s*(?:x\s*[:=]?\s*)?(-?\d{1,5})(?:\s*[,;|]\s*(?:y\s*[:=]?\s*)?|\s+y\s*[:=]?\s*)(-?\d{1,5})\s*[)\]]?$/i)
        if (match) addPair('label',match[1],match[2])
      }
    }
    return {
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
    samples.push(data)
    const types = [...new Set(data.surfaces.map(s=>s.tag))]
    $('status').textContent = [
      'Samples saved · '+samples.length+' of 10',
      'Surfaces · '+(types.join(', ') || 'none detected'),
      'Images · '+data.images+'   CSS backgrounds · '+data.cssImages,
      'Tile fields · '+data.tileFields.length+'   Coordinate sources · '+data.coordinateCandidates.length,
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
