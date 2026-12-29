const library = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/'
export async function openPdf(data) {
  const pdf = await import(library + 'pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc = library + 'pdf.worker.min.mjs'
  return pdf.getDocument({ data, isEvalSupported: false }).promise
}

// Zoom gestures only change CSS geometry. Render a sharper copy after the gesture.
// Keep a single pending render and cap backing pixels on memory-constrained tablets.
export function renderer(onError) {
  let pending, timer, active, lastScale, current
  function cancel() {
    clearTimeout(timer)
    active?.cancel()
    active = null
    if (pending) pending.width = pending.height = 0
    pending = null
  }
  async function draw(page, rotation, scale) {
    cancel()
    const target = pending = document.createElement('canvas')
    const viewport = page.getViewport({ scale, rotation })
    target.width = Math.ceil(viewport.width)
    target.height = Math.ceil(viewport.height)
    try {
      const canvasContext = target.getContext('2d', { alpha:false })
      if (!canvasContext) throw new Error('Canvas unavailable')
      // Cancel the rounding of canvas dimensions when CSS fits them back to the PDF.
      const transform = [target.width / viewport.width, 0, 0, target.height / viewport.height, 0, 0]
      active = page.render({ canvasContext, viewport, transform })
      await active.promise
      if (target !== pending) return
      const old = document.getElementById('pdfCanvas')
      target.id = old.id
      old.replaceWith(target)
      old.width = old.height = 0
      lastScale = scale
      current = page
    } catch (error) {
      if (pending === target) onError(error)
    } finally {
      if (pending === target) pending = active = null
    }
  }
  return {
    clear() { cancel(); current = null; document.getElementById('pdfCanvas').width = 0 },
    schedule(page, rotation, view, immediate = false) {
      const { width, height, zoom } = view
      const scale = Math.min(zoom * (window.devicePixelRatio || 1),
        4096 / Math.max(width,height), Math.sqrt(9000000 / (width * height)))
      clearTimeout(timer)
      if (immediate) return draw(page,rotation,scale)
      timer = setTimeout(() => {
        if (page !== current || Math.abs(lastScale - scale) > .001 || pending) draw(page,rotation,scale)
      }, 170)
    }
  }
}
