import { clamp, newProject, setChart, stepGroup, rowBand, newPageView, manualBand, moveManual } from './chart.mjs'
import { icon } from './icons.mjs'
import { renderer, openPdf } from './pdf.mjs'
import { pointerInput, remoteInput, wakeControl } from './input.mjs'
import { setupEditor } from './setup.mjs'
import { fingerprint, projectId, writeRecord } from './storage.mjs'
import { projectList, selectRecord, library } from './projects.mjs'

const $ = id => document.getElementById(id)
const viewer = $('viewer'), stage = $('stage'), paper = $('paper')
const popup = $('popup'), form = $('form')
for (const i of document.querySelectorAll('[data-icon]')) i.outerHTML = icon(i.dataset.icon)

let pdf, page, num, angle, id, view, project, views
let busy = false, locked = false, focused = false, noticeTimer
const defaults = { color:'Yellow', opacity:45, thickness:100, tracking:false, badge:false }
let prefs = {...defaults}
const colors = { Yellow:'#ffdf55', Blue:'#60a5fa', Pink:'#f472b6', Green:'#4ade80', Gray:'#9ca3af' }
const chart = () => project?.charts[id]
const aligned = () => chart() && !view.freehand
const row = () => project.progress[id]
const center = () => ({x:stage.clientWidth/2, y:stage.clientHeight/2})
const band = () => aligned() ? rowBand(chart(),row(),prefs.thickness/100) : manualBand(view,prefs.thickness/100)
const ready = () => !!page && !busy && !viewer.hidden && !popup.open
const remote = remoteInput($('capture'), $('debug'), ()=>ready() && !editor.active, step)
const draw = renderer(error => {
  console.error(error)
  notify('Could not render this page. Try another page or a smaller PDF.')
})
function notify(message) {
  clearTimeout(noticeTimer)
  $('notice').textContent = message
  $('notice').hidden = false
  noticeTimer = setTimeout(()=>{ $('notice').hidden=true },3000)
}
function dialog(title,html,submit) {
  popup.className = ''
  $('dialogTitle').textContent = title
  form.innerHTML = html
  form.onsubmit = e => {
    e.preventDefault()
    if (submit && submit()!==false) popup.close()
  }
  if (!popup.open) popup.showModal()
}
$('close').onclick = () => popup.close()
popup.onclose = () => { remote.listen(null); remote.focus() }
popup.onclick = e => {
  if (e.target!==popup) return
  const b = popup.getBoundingClientRect()
  if (e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) popup.close()
}
const editor = setupEditor({
  view:()=>view, dialog,
  preview(c) {
    fit('chart',c)
    view.fit = null
    paint()
    draw.schedule(page,angle,view)
  },
  save(c) {
    if (!chart()) {
      view.vertical.at = [.35,.65].map(f=>c.left+f*(c.right-c.left))
    }
    setChart(project,c)
    view.freehand = false
    view.fit = 'chart'
  },
  done() {
    refresh()
    resize()
    remote.focus()
  }
})

function refresh() {
  const editing = editor.active
  $('prevPage').disabled = locked || editing || num<=1
  $('nextPage').disabled = locked || editing || num>=pdf.numPages
  for (const key of ['pageInfo','setup','view','change']) $(key).disabled = locked || editing
  for (const key of ['zoomIn','zoomOut','zoomInfo','fit','current']) $(key).disabled = locked
  $('setup').querySelector('span').textContent = chart() ? 'Adjust Chart' : 'Set Chart'
  $('pageInfo').textContent = num+' / '+pdf.numPages
  $('rowMarker').hidden = editing
  $('lock').innerHTML = icon(locked?'lock':'unlock')
  $('lock').setAttribute('aria-pressed',String(locked))
  $('lock').title = locked?'Unlock chart':'Lock chart'
  $('lock').setAttribute('aria-label',$('lock').title)
  viewer.classList.toggle('locked',locked)
  viewer.classList.toggle('focused',focused)
  $('badge').hidden = !focused || !prefs.badge
}

function updateMarkers() {
  const z = view.zoom, b = band(), c = aligned() && chart()
  Object.assign($('rowMarker').style,{ left:b.left*z+'px', top:b.top*z+'px',
    width:b.width*z+'px', height:b.height*z+'px',
    backgroundColor:colors[prefs.color], opacity:prefs.opacity/100 })
  document.querySelectorAll('[data-marker]').forEach((m,i)=>{
    m.hidden = editor.active || i>=view.vertical.count
    m.style.left = view.vertical.at[i]*z+'px'
  })
  const label = c ? row()+' / '+(c.first+c.count-1) : 'Manual'
  $('current').innerHTML = c ? '<span>ROW</span> '+label : label
  $('badge').textContent = c ? 'ROW '+label : label
  $('current').title = c ? 'Go to row':'Adjust manual highlighter'
}

function place() {
  const { width, height, zoom:z } = view
  const {x,y} = center()
  // Half a viewport of vertical padding lets the first and last rows reach the center.
  view.x = width*z<=x*2 ? x-width*z/2 : clamp(view.x,x*2-width*z,0)
  view.y = clamp(view.y,y-height*z,y)
  view.mid = {x,y}
  paper.style.transform = 'translate('+view.x+'px,'+view.y+'px)'
}
function paint() {
  paper.style.width = view.width*view.zoom+'px'
  paper.style.height = view.height*view.zoom+'px'
  $('zoomInfo').textContent = Math.round(view.zoom*100)+'%'
  place()
  updateMarkers()
  if (editor.active) editor.update()
}
function mapped(p) {
  return {x:clamp((p.x-view.x)/view.zoom,0,view.width),y:clamp((p.y-view.y)/view.zoom,0,view.height)}
}
function setZoom(factor,from=center(),to=from) {
  if (locked || !ready()) return
  const old = view.zoom
  view.zoom = clamp(old*factor,.05,12)
  view.x = to.x-(from.x-view.x)*view.zoom/old
  view.y = to.y-(from.y-view.y)*view.zoom/old
  view.fit = null
  paint()
  draw.schedule(page,angle,view)
}
function fit(mode, selection = chart()) {
  const c = mode==='chart' && selection
  const w = c ? c.right-c.left : view.width
  const h = c ? c.bottom-c.top : view.height
  const {x,y} = center()
  view.fit = mode
  view.zoom = clamp(Math.min((2*x-24)/w,mode==='width'?Infinity:(2*y-24)/h),.01,12)
  view.x = x-((c?c.left:0)+w/2)*view.zoom
  view.y = mode==='width' ? 0 : y-((c?c.top:0)+h/2)*view.zoom
}
function locate(always = true) {
  const b = band(), {x,y}=center(), z = view.zoom
  const line = view.y+b.center*z
  const margin = Math.min(y*.6,Math.max(30,b.pitch*z*1.5))
  if (always || prefs.tracking || line<margin || line>2*y-margin)
    view.y = y-b.center*z
  if (always || (b.left+b.width)*z+view.x<0 || b.left*z+view.x>2*x)
    view.x = x-(b.left+b.width/2)*z
  place()
}
let previousSize
function resize() {
  if (viewer.hidden || !page || !view || !stage.clientWidth || !stage.clientHeight) return
  const mid = center()
  const changed = previousSize && (mid.x!==previousSize.x || mid.y!==previousSize.y)
  if (view.fit) fit(view.fit)
  else if (previousSize) {
    view.x += mid.x-previousSize.x
    view.y += mid.y-previousSize.y
  }
  previousSize = mid
  paint()
  if (!editor.active && (view.fit || changed)) locate(false)
  draw.schedule(page,angle,view)
  scheduleSave()
}
new ResizeObserver(resize).observe(stage)
function chooseFit(mode) {
  popup.close()
  fit(mode)
  paint()
  if (!editor.active && mode==='width') locate(false)
  draw.schedule(page,angle,view)
}

async function loadPage(number,rotation=project.rotations[number] || 0,setupAfter=false) {
  if (busy) return
  busy = true
  viewer.inert = true
  resetPointers()
  try {
    const next = await pdf.getPage(number)
    const actual = (next.rotate + rotation)%360
    const { width,height } = next.getViewport({scale:1,rotation:actual})
    if (editor.active) editor.finish()
    draw.clear()
    if (page && page!==next) page.cleanup()
    page = next
    num = number
    project.rotations[num] = rotation
    angle = actual
    // One working chart per orientation until multi-chart selection (2A).
    id = num+'@'+angle
    view = views[id] ??= newPageView(width,height)
    refresh()
    previousSize = center()
    const sameSize = view.mid && view.mid.x===previousSize.x && view.mid.y===previousSize.y
    if (view.fit) fit(view.fit)
    else if (view.mid) {
      view.x += previousSize.x-view.mid.x
      view.y += previousSize.y-view.mid.y
    }
    paint()
    if (chart() && (view.fit || !sameSize)) locate(false)
    await draw.schedule(page,angle,view,true)
    if (setupAfter) startEdit()
  } catch (e) {
    console.error(e)
    notify('Could not open this page.')
  } finally {
    busy = viewer.inert = false
    save()
    remote.focus()
  }
}
let current, requested, timer, lastSnapshot
const showProjects = projectList({
  pick, dialog, back, active:()=>current?.id,
  rename(name) {
    const update = {...current,name}
    writeRecord(localStorage,update)
    current = update
    $('title').title = $('title').textContent = name
  }
})
function save() {
  clearTimeout(timer)
  if (busy || !current || !page || viewer.hidden || editor.active) return
  const state = {page:num, angle, project, views, prefs, keys:remote.keys, focused}
  const json = JSON.stringify(state)
  if (json===lastSnapshot) return
  Object.assign(current,state)
  try {
    writeRecord(localStorage,current)
    lastSnapshot = json
    $('saveError').hidden = true
  } catch (error) {
    lastSnapshot = null
    $('saveError').textContent = error.message?.includes('another tab') ?
      'Not saved. This project changed in another tab. Reopen the PDF for its latest save.' :
      'Not saved. Check available browser storage before closing.'
    $('saveError').hidden = false
  }
}
function scheduleSave() {
  clearTimeout(timer)
  timer = setTimeout(save,180)
}
// Save intentional actions immediately. Coalesce continuous gestures until release.
for (const event of ['click','change','submit','pointerup','pointercancel'])
  document.addEventListener(event,save)
for (const event of ['input','wheel']) document.addEventListener(event,scheduleSave)
window.addEventListener('pagehide',save)
document.addEventListener('visibilitychange',()=>{ if (document.hidden) save() })
function back() {
  if (busy || !page) return
  $('start').hidden = true
  viewer.hidden = false
  resize()
  remote.focus()
}
$('change').onclick = () => {
  if (busy) return
  save()
  viewer.hidden = true
  $('resume').hidden = false
  $('start').hidden = false
  showProjects()
  $('start').scrollTop = 0
}
$('resume').onclick = back
function pick(item,fresh=false) {
  if (busy) return
  requested = item ? {id:item.id,fresh} : null
  $('pdfInput').click()
}
$('open').onclick = ()=>pick()
$('pdfInput').onchange = e => {
  const file = e.target.files[0]
  e.target.value=''
  loadFile(file,requested)
  requested = null
}
async function loadFile(file,request) {
  if (!file || busy || locked || editor.active || popup.open) return
  save()
  if (current && !$('saveError').hidden && !confirm('Changes are not saved. Open a PDF and leave this project?')) return
  busy = true
  $('start').inert = viewer.inert = true
  $('open').textContent = 'Opening…'
  let next
  try {
    const data = new Uint8Array(await file.arrayBuffer())
    const hash = await fingerprint(data)
    next = await openPdf(data)
    const choice = await selectRecord(hash,file.name,next,request)
    if (!choice) return
    const {record,copy,fresh} = choice
    const target = record?.page ?? 1
    await next.getPage(target)
    const base = file.name.replace(/\.pdf$/i,'').trim().slice(0,140) || 'Untitled'
    let name = copy ? (record.name.slice(0,145)+' (copy)') : base
    if (copy || fresh) {
      const names = new Set(library().map(r=>r.name))
      const label = name
      for (let n=2;names.has(name);n++) name=label+' '+n
    }
    const item = record && !copy ? record : {version:1,id:projectId(),hash,name,pages:next.numPages}
    item.filename = file.name
    draw.clear()
    pdf?.destroy()
    pdf = next
    next = page = null
    current = item
    lastSnapshot = null
    project = record?.project ?? newProject()
    views = record?.views ?? {}
    prefs = {...defaults,...record?.prefs}
    remote.keys.splice(0,2,...(record?.keys ?? remote.defaults))
    focused = !copy && !!record?.focused
    $('saveError').hidden = true
    $('start').hidden = true
    viewer.hidden = false
    $('title').title = $('title').textContent = current.name
    busy = false
    await loadPage(target)
    if (record && page) notify(copy?'Copied to a new project. Check the grid.':
      'Restored · Page '+target+(aligned()?' · Row '+row():'')+(focused?' · Tap for controls':''))
  } catch (e) {
    console.error(e)
    notify('Could not load PDF. Check the file and your internet connection.')
  } finally {
    next?.destroy()
    busy = $('start').inert = viewer.inert = false
    $('open').innerHTML = icon('folder')+'Open PDF'
  }
}
showProjects()
window.addEventListener('pageshow',()=>{ if (!current) showProjects() })
window.addEventListener('storage',()=>{ if (!busy && viewer.hidden && !popup.open) showProjects() })
document.addEventListener('dragover', e => {
  e.preventDefault()
  if (!locked && !popup.open && !editor.active) document.body.classList.add('dragging')
})
document.addEventListener('dragleave',e=>{ if (!e.relatedTarget) document.body.classList.remove('dragging') })
document.addEventListener('drop',e=>{
  e.preventDefault()
  document.body.classList.remove('dragging')
  if (!popup.open) loadFile(e.dataTransfer.files[0])
})

function step(sign) {
  if (!ready() || editor.active) return
  if (aligned()) stepGroup(project,id,chart().down?sign:-sign)
  else moveManual(view,view.manual.center+sign*view.manual.pitch)
  updateMarkers()
  locate(false)
  save()
}
function jump(title,value,min,max,apply) {
  dialog(title,`<label>${title} (${min}–${max}) <input id="jump" type="number" min="${min}" max="${max}" value="${value}" inputmode="numeric" required></label>
    <button class="primary">Go</button>`,()=>apply($('jump').valueAsNumber))
  $('jump').focus()
  $('jump').select()
}
$('current').onclick = () => {
  const c = chart()
  if (!aligned()) { manualControls(); return }
  jump('Go to row',row(),c.first,c.first+c.count-1,n=>{
    project.progress[id] = n
    updateMarkers()
    locate()
  })
}
$('pageInfo').onclick = () => jump('Go to page',num,1,pdf.numPages,n=>loadPage(n))
$('prevPage').onclick = () => loadPage(num-1)
$('nextPage').onclick = () => loadPage(num+1)
$('zoomIn').onclick = () => setZoom(1.2)
$('zoomOut').onclick = () => setZoom(1/1.2)
$('zoomInfo').onclick = () => setZoom(1/view.zoom)
$('upSmall').onclick = () => step(-1)
$('downSmall').onclick = () => step(1)
$('locate').onclick = () => locate()
$('lock').onclick = () => {
  locked = !locked
  refresh()
  notify(locked ? 'Chart locked. Row controls still work.' : 'Chart unlocked.')
}
wakeControl($('awake'),notify)
function toggleFocus() {
  focused = !focused
  refresh()
  if (focused) notify('Tap the chart to show controls.')
}
$('focus').onclick = toggleFocus
window.addEventListener('keydown',e=>{
  if (!ready() || e.key!=='Escape') return
  if (focused) toggleFocus()
  else if (editor.active) editor.finish()
})

function startEdit() {
  editor.begin(chart(),id,num,angle)
  refresh()
  resize()
}
$('setup').onclick = startEdit
function rotate() {
  const editing = editor.active
  if (editing && !$('box').hidden && !confirm('Rotate the page? Unapplied changes will be cleared.')) return
  popup.close()
  loadPage(num,(project.rotations[num]+270)%360,editing)
}
$('rotate').onclick = rotate
$('fit').onclick = () => {
  dialog('Fit',`<button type="button" id="fitPage">Fit Page</button>
    <button type="button" id="fitWidth">Fit Width</button>
    <button type="button" id="fitChart" ${!chart() || editor.active ? 'disabled':''}>Fit Chart</button>
    <hr><button type="button" id="turn">${icon('rotate')} Rotate left 90°</button>`)
  $('fitPage').onclick = () => chooseFit('page')
  $('fitWidth').onclick = () => chooseFit('width')
  $('fitChart').onclick = () => chooseFit('chart')
  $('turn').onclick = rotate
}

function manualControls() {
  dialog('Manual highlighter',`
    <p>Drag the band on the page to position it. Set Chart aligns it to a grid.</p>
    <label>Row height at 100% <input id="pitch" type="number" step="any" min="0.1" max="${view.height}" value="${view.manual.pitch}" required></label>
    <div class="field">Position<div class="group">
    <button type="button" id="nudgeUp" aria-label="Nudge up">${icon('up')}</button>
    <button type="button" id="nudgeDown" aria-label="Nudge down">${icon('down')}</button></div></div>
    <button class="primary">Done</button>`,()=>true)
  popup.classList.add('manual')
  popup.classList.toggle('above',view.y+band().center*view.zoom > center().y)
  const adjust = n => {
    if (!$('pitch').checkValidity()) return
    moveManual(view,view.manual.center+n/view.zoom,$('pitch').valueAsNumber)
    updateMarkers()
  }
  $('pitch').oninput = () => adjust(0)
  $('nudgeUp').onclick = () => adjust(-1)
  $('nudgeDown').onclick = () => adjust(1)
}

function configureKeys() {
  dialog('Remote keys',`
    <p>Choose a button, then press a remote key.</p>
    <div class="field">Move down<button type="button" id="key0"></button></div>
    <div class="field">Move up<button type="button" id="key1"></button></div>
    <output id="keyMessage"></output>
    <div class="actions"><button type="button" id="defaults">Reset</button><button class="primary" id="saveKeys">Save keys</button></div>`,()=>{
      remote.keys.splice(0,2,...keys)
    })
  let keys = [...remote.keys]
  function display() {
    remote.listen(null)
    for (const i of [0,1]) $('key'+i).textContent = keys[i]===' '? 'Space' : keys[i]
    $('saveKeys').disabled = keys[0]===keys[1]
    $('keyMessage').textContent = $('saveKeys').disabled ? 'Choose two different keys.' : ''
  }
  for (const i of [0,1]) $('key'+i).onclick = () => {
    display()
    $('key'+i).textContent = 'Press a key…'
    remote.listen(k=>{ keys[i]=k; display() })
  }
  $('defaults').onclick = () => { keys=[...remote.defaults]; display() }
  display()
}

$('view').onclick = () => {
  dialog('View',`
    ${chart() ? '<label>Row guide<select id="guide"><option>Chart grid</option><option>Manual</option></select></label>' : ''}
    <label>Movement<select id="tracking"><option>Move highlight</option><option>Move chart</option></select></label>
    <label>Show row in Focus mode <input type="checkbox" id="showBadge"></label>
    <label>Vertical markers<select id="verticalCount"><option>None</option><option>1</option><option>2</option></select></label>
    <hr>
    <strong>Highlighter</strong>
    <div id="colors"></div>
    <label><span>Opacity <span id="opacityLabel"></span></span><input type="range" id="opacity" min="10" max="90"></label>
    <label><span>Thickness <span id="thicknessLabel"></span></span><input type="range" id="thickness" min="20" max="100"></label>
    <hr><div class="actions"><button type="button" id="keys">Remote keys</button><button class="primary">Done</button></div>
    <small>Settings and progress save locally. Open the folder to see My Projects.</small>`,()=>true)
  if (chart()) {
    $('guide').selectedIndex = Number(view.freehand)
    $('guide').onchange = () => {
      if (aligned()) moveManual(view,band().center,band().pitch)
      view.freehand = !!$('guide').selectedIndex
      updateMarkers()
      locate(false)
    }
  }
  $('tracking').selectedIndex = Number(prefs.tracking)
  $('tracking').onchange = () => { prefs.tracking = !!$('tracking').selectedIndex; locate() }
  $('showBadge').checked = prefs.badge
  $('showBadge').onchange = () => { prefs.badge = $('showBadge').checked }
  $('verticalCount').selectedIndex = view.vertical.count
  $('verticalCount').onchange = () => {
    view.vertical.count = $('verticalCount').selectedIndex
    const left = Math.max(0,-view.x/view.zoom)
    const right = Math.min(view.width,(stage.clientWidth-view.x)/view.zoom)
    view.vertical.at = view.vertical.at.map((a,i)=>a<left || a>right ? left+(right-left)*(i+1)/3 : a)
    updateMarkers()
  }
  for (const [key,color] of Object.entries(colors)) {
    const b = document.createElement('button')
    b.type='button'
    b.style.background=color
    b.setAttribute('aria-label',key)
    b.setAttribute('aria-pressed',String(key===prefs.color))
    b.onclick=()=>{
      prefs.color = key
      for (const item of $('colors').children) item.setAttribute('aria-pressed',String(b===item))
      updateMarkers()
    }
    $('colors').append(b)
  }
  for (const key of ['opacity','thickness']) {
    $(key).value = prefs[key]
    $(key).oninput = () => {
      prefs[key] = $(key).valueAsNumber
      $(key+'Label').textContent = prefs[key]+'%'
      updateMarkers()
    }
    $(key).oninput()
  }
  $('keys').onclick = configureKeys
}

function pan(dx,dy) {
  if (locked) return
  view.fit = null
  view.x += dx
  view.y += dy
  place()
}
const resetPointers = pointerInput(stage,{
  ready, zoom:setZoom, pan,
  begin(target,p) {
    if (locked) return ['locked']
    if (editor.active) return editor.gesture(target)
    if (target.dataset.marker) return ['marker',Number(target.dataset.marker)]
    const pos = mapped(p)
    if (!aligned() && Math.abs(pos.y-view.manual.center)*view.zoom<=Math.max(14,view.manual.pitch*view.zoom/2))
      return ['manual',view.manual.center-pos.y]
    return ['pan']
  },
  abortDrag() { if (editor.active) editor.abort() },
  drag(mode,arg,start,last,p) {
    if (mode==='pan') return pan(p.x-last.x,p.y-last.y)
    if (mode==='locked') return
    if (editor.active) return editor.drag(mode,arg,mapped(start),mapped(p))
    if (mode==='marker') view.vertical.at[arg] = mapped(p).x
    if (mode==='manual') moveManual(view,mapped(p).y+arg)
    updateMarkers()
  },
  end(mode,arg,p,dragged) {
    if (editor.active) return editor.end(mode,mapped(p),dragged)
    if (!dragged && focused) toggleFocus()
  }
})
