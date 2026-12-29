// Keep all gestures inside the PDF stage. A pinch never commits a corner or toggles Focus.
export function pointerInput(stage, actions) {
  const touches = new Map()
  let start, previous, mode, argument, dragged, paired
  function local(e) {
    const r = stage.getBoundingClientRect()
    return { x:e.clientX - r.left, y:e.clientY - r.top }
  }
  function pair() {
    const [a,b] = touches.values()
    return { x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance: Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)) }
  }
  function reset() {
    touches.clear()
    paired = false
    mode = null
  }
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !actions.ready()) return
    stage.setPointerCapture(e.pointerId)
    touches.set(e.pointerId,local(e))
    if (touches.size > 1) {
      if (touches.size === 2) {
        actions.abortDrag()
        previous = pair()
        paired = true
      }
      return
    }
    start = previous = local(e)
    dragged = false
    ;[mode,argument] = actions.begin(e.target,start)
  })
  function move(e) {
    if (!touches.has(e.pointerId)) return
    const p = local(e)
    touches.set(e.pointerId,p)
    if (paired) {
      if (touches.size === 2) {
        const now = pair()
        actions.zoom(now.distance / previous.distance, previous, now)
        previous = now
      }
      return
    }
    if (!dragged && Math.hypot(p.x-start.x,p.y-start.y)<4) return
    dragged = true
    actions.drag(mode,argument,start,previous,p)
    previous = p
  }
  stage.addEventListener('pointermove',move)
  stage.addEventListener('pointerup',e => {
    if (!touches.has(e.pointerId)) return
    move(e)
    touches.delete(e.pointerId)
    if (!paired) actions.end(mode,argument,local(e),dragged)
    if (touches.size===0) reset()
  })
  function cancel(e) {
    if (!touches.has(e.pointerId)) return
    if (!paired) actions.abortDrag()
    reset()
  }
  stage.addEventListener('pointercancel',cancel)
  stage.addEventListener('lostpointercapture',cancel)
  stage.addEventListener('wheel',e=>{
    e.preventDefault()
    if (!actions.ready()) return
    if (e.ctrlKey || e.metaKey) actions.zoom(Math.exp(-e.deltaY*.01),local(e),local(e))
    else actions.pan(e.shiftKey ? -e.deltaY : -e.deltaX,e.shiftKey ? 0 : -e.deltaY)
  },{passive:false})
  return reset
}

export function remoteInput(capture, debug, ready, step) {
  const defaults = ['ArrowLeft','ArrowRight']
  const keys = [...defaults]
  let listening = null
  const debugOn = location.hash==='#debug-keys' || new URLSearchParams(location.search).get('debugKeys')==='1'
  function focus() {
    if (ready() && document.activeElement !== capture) capture.focus({preventScroll:true})
  }
  window.addEventListener('pageshow',focus)
  window.addEventListener('focus',()=>setTimeout(focus,0))
  document.addEventListener('pointerup',()=>setTimeout(focus,0))
  document.addEventListener('click',()=>setTimeout(focus,0))
  window.addEventListener('keydown',e=>{
    const k = e.key === 'Left' ? 'ArrowLeft' : e.key === 'Right' ? 'ArrowRight' :
      e.key && e.key !== 'Unidentified' ? e.key : e.code || ({37:'ArrowLeft',39:'ArrowRight'})[e.keyCode]
    if (debugOn) {
      debug.hidden = false
      debug.textContent = 'key='+e.key+' code='+e.code+' keyCode='+e.keyCode
    }
    if (e.ctrlKey || e.metaKey || e.altKey || !k || ['Tab','Escape','Shift','Control','Meta','Alt','CapsLock'].includes(k)) return
    if (listening) {
      e.preventDefault()
      if (!e.repeat) listening(k)
      return
    }
    if (!ready() || !keys.includes(k)) return
    if (e.target !== capture && e.target.closest?.('input,textarea,select,[contenteditable=true]')) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) step(k===keys[0] ? 1 : -1)
  },true)
  return { focus, keys, defaults, listen(fn) { listening = fn } }
}

export function wakeControl(button, notify) {
  let wanted = false, sentinel = null, waiting = false
  function state() {
    button.setAttribute('aria-pressed',String(!!sentinel))
    button.title = sentinel ? 'Allow screen sleep' : 'Keep screen awake'
    button.setAttribute('aria-label',button.title)
  }
  async function request() {
    if (!wanted || document.hidden || waiting || sentinel) return
    waiting = true
    try {
      const lock = await navigator.wakeLock.request('screen')
      if (!wanted || document.hidden) return await lock.release()
      sentinel = lock
      lock.addEventListener('release',()=>{
        if (lock !== sentinel) return
        sentinel = null
        state()
        if (!document.hidden && wanted) {
          wanted = false
          notify('Screen wake lock released.')
        }
      })
      state()
      notify('Screen will stay awake.')
    } catch {
      wanted = false
      notify('Unable to keep the screen awake. Check device settings.')
    } finally { waiting = false }
  }
  button.onclick = () => {
    if (!navigator.wakeLock) return notify('Screen wake lock is unavailable in this browser.')
    wanted = !wanted
    if (wanted) request()
    else {
      sentinel?.release().catch(()=>{})
      sentinel = null
      state()
      notify('Screen can sleep.')
    }
  }
  document.addEventListener('visibilitychange',request)
}
