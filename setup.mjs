import { clamp, validate } from './chart.mjs'
import { icon } from './icons.mjs'

const $ = id => document.getElementById(id)
const number = id => $(id).valueAsNumber
const bounds = (a,b) => ({
  left:Math.min(a.x,b.x), right:Math.max(a.x,b.x),
  top:Math.min(a.y,b.y), bottom:Math.max(a.y,b.y)
})

export function setupEditor(ui) {
  let draft, rect, anchor, snapshot, panning
  const box = $('box'), point = $('point')
  function read() {
    const count = number('rows')
    return { ...draft, ...rect, count, repeat: $('loop').checked ?
      draft.partial || {from:draft.first, to:draft.first + count - 1} : null }
  }
  function issue() {
    if (!rect) return anchor ? 'Tap the opposite corner.' : 'Drag across the grid or tap two opposite corners.'
    const v = ui.view()
    return validate(read(), v.width, v.height)
  }
  function update() {
    const v = ui.view(), z = v.zoom, c = read()
    const error = issue()
    $('instruction').textContent = error || 'Check the first, middle and last rows.'
    $('preview').disabled = !rect || !!error
    $('apply').disabled = !!error
    $('pan').setAttribute('aria-pressed',String(panning))
    $('stage').classList.toggle('drawing',!panning)
    for (const id of ['less','more','edge']) $(id).disabled = !rect || panning
    $('redraw').disabled = !rect && !anchor
    point.hidden = !anchor
    if (anchor) point.style.transform = 'translate('+anchor.x*z+'px,'+anchor.y*z+'px)'
    box.hidden = !rect
    if (!rect) return
    const w = (c.right-c.left)*z, h = (c.bottom-c.top)*z
    Object.assign(box.style,{left:c.left*z+'px',top:c.top*z+'px',width:w+'px',height:h+'px'})
    const canvas = $('grid')
    const scale = Math.min(devicePixelRatio || 1, 3072/Math.max(w,h,1))
    canvas.width = Math.max(1,Math.ceil(w*scale))
    canvas.height = Math.max(1,Math.ceil(h*scale))
    if (error) return
    const ctx = canvas.getContext('2d')
    const pitch = canvas.height/c.count
    ctx.fillStyle = 'rgba(255,210,50,.42)'
    for (const i of [0,Math.floor(c.count/2),c.count-1]) ctx.fillRect(0,i*pitch,canvas.width,pitch)
    // Leave gaps so that the grid printed in the PDF remains visible for comparison.
    ctx.strokeStyle = 'rgba(20,70,145,.85)'
    ctx.lineWidth = scale
    ctx.setLineDash([7*scale,6*scale])
    ctx.beginPath()
    for (let i=1;i<c.count;i++) {
      ctx.moveTo(0,i*pitch)
      ctx.lineTo(canvas.width,i*pitch)
    }
    ctx.stroke()
  }
  function redraw() {
    anchor = rect = null
    panning = false
    update()
  }
  function begin(chart,id,page,angle) {
    const { first=1, down=false, repeat=null, count } = chart || {}
    draft = { id, page, angle, first, down, partial: repeat &&
      (repeat.from!==first || repeat.to!==first+count-1) ? repeat : null }
    rect = chart ? {left:chart.left,right:chart.right,top:chart.top,bottom:chart.bottom} : null
    anchor = null
    snapshot = null
    panning = false
    $('rows').value = count ?? ''
    $('loop').checked = !!repeat
    $('editor').hidden = false
    $('viewer').classList.add('editing')
    update()
  }
  function finish() {
    draft = snapshot = anchor = rect = null
    $('editor').hidden = box.hidden = point.hidden = true
    $('viewer').classList.remove('editing')
    $('stage').classList.remove('drawing')
    ui.done()
  }
  $('cancelEdit').onclick = finish
  $('apply').onclick = () => {
    if (issue()) return
    const { partial, ...chart } = read()
    ui.save(chart)
    finish()
  }
  $('rows').oninput = update
  $('loop').onchange = () => { draft.partial = null; update() }
  $('redraw').onclick = redraw
  $('preview').onclick = () => ui.preview(read())
  $('pan').onclick = () => { panning = !panning; update() }
  $('edge').onchange = () => {
    const horizontal = ['left','right'].includes($('edge').value)
    $('less').innerHTML = icon(horizontal?'left':'up')
    $('more').innerHTML = icon(horizontal?'right':'down')
  }
  function adjust(edge, value) {
    const v = ui.view(), r = rect
    const [low,high] = {left:[0,r.right-.01],right:[r.left+.01,v.width],
      top:[0,r.bottom-.01],bottom:[r.top+.01,v.height]}[edge]
    r[edge] = clamp(value,low,high)
  }
  function nudge(sign) {
    const edge = $('edge').value
    adjust(edge,rect[edge]+sign*.5/ui.view().zoom)
    update()
  }
  $('less').onclick = () => nudge(-1)
  $('more').onclick = () => nudge(1)
  $('options').onclick = () => {
    const { first, down, repeat, count } = read()
    const partial = !!draft.partial && !!repeat
    ui.dialog('Row settings',`
      <label>First row number <input id="first" type="number" min="0" max="99999" required value="${first}"></label>
      <label>Reading direction<select id="direction"><option>Bottom to top</option><option>Top to bottom</option></select></label>
      <label>Repeat<select id="range"><option>Off</option><option>All rows</option><option>Selected rows</option></select></label>
      <div id="limits" class="field"><label>From <input type="number" id="from" min="0"></label>
      <label>To <input type="number" id="to" min="0"></label></div>
      <output id="rangeError"></output>
      <button class="primary">Done</button>`,()=>{
        const start = number('first')
        const range = $('range').selectedIndex
        const from = number('from'), to = number('to')
        if (range===2 && (!Number.isInteger(count) || !Number.isInteger(from) || !Number.isInteger(to) ||
            from<start || from>to || to>=start+count)) {
          $('rangeError').textContent = 'Set the row count and choose a range inside the chart.'
          return false
        }
        draft.first = start
        draft.down = !!$('direction').selectedIndex
        draft.partial = range===2 ? {from,to} : null
        $('loop').checked = range!==0
        update()
      })
    $('direction').selectedIndex = Number(down)
    $('range').selectedIndex = partial ? 2 : repeat ? 1 : 0
    $('from').value = repeat?.from ?? first
    $('to').value = partial ? repeat.to : first + (count || 1) - 1
    $('range').onchange = () => { $('limits').hidden = $('range').selectedIndex!==2 }
    $('range').onchange()
  }
  return {
    get active(){ return !!draft }, begin, update, finish,
    gesture(target) {
      snapshot = { rect:rect && {...rect}, anchor }
      if (panning) return ['pan']
      if (target.dataset.corner) return ['corner',target.dataset.corner]
      return [rect?'pan':'draw']
    },
    abort() {
      if (snapshot && draft) { rect=snapshot.rect; anchor=snapshot.anchor; update() }
      snapshot = null
    },
    drag(mode,corner,start,p) {
      if (mode==='corner') {
        adjust(corner[0]==='l'?'left':'right',p.x)
        adjust(corner[1]==='t'?'top':'bottom',p.y)
      } else {
        rect = bounds(snapshot.anchor || start,p)
        anchor = null
      }
      update()
    },
    end(mode,p,dragged) {
      if (mode==='draw' && !dragged) {
        if (anchor) { rect=bounds(anchor,p); anchor=null }
        else anchor=p
      }
      if (rect && (rect.right-rect.left<.02 || rect.bottom-rect.top<.02)) rect=null
      snapshot = null
      update()
    }
  }
}
