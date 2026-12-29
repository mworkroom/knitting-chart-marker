// All lengths use PDF.js viewport units at scale 1, after page rotation.
export const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
const mod = (x, n) => ((x % n) + n) % n

export function newProject() {
  return { charts: {}, progress: {}, groups: {}, references: [], rotations: {} }
}

export function validate(chart, width, height) {
  const { left, right, top, bottom, count, first, repeat } = chart
  if (![left, right, top, bottom].every(Number.isFinite) ||
      left < 0 || right > width || top < 0 || bottom > height ||
      right <= left || bottom <= top) return 'Select two opposite corners inside the page.'
  if (!Number.isInteger(count) || count < 1 || count > 5000) return 'Enter 1 to 5,000 rows.'
  if (!Number.isInteger(first) || first < 0 || first > 99999) return 'Enter a whole starting number from 0 to 99,999.'
  if (repeat && (![repeat.from, repeat.to].every(Number.isInteger) ||
      repeat.from < first || repeat.from > repeat.to || repeat.to >= first + count))
    return 'Check the repeat range within rows ' + first + '–' + (first + count - 1) + '.'
  return ''
}

export function rowBand(chart, row, thickness = 1) {
  const { left, right, top, bottom, count, first, down } = chart
  const pitch = (bottom - top) / count
  const index = down ? row - first : count - 1 - (row - first)
  const center = top + (index + 0.5) * pitch
  return { left, width: right - left, top: center - pitch * thickness / 2,
    height: pitch * thickness, center, pitch }
}

export function rowAt(chart, y) {
  const { top, bottom, first, count, down } = chart
  const index = clamp(Math.floor((y - top) * count / (bottom - top)), 0, count - 1)
  return first + (down ? index : count - 1 - index)
}

// An explicit jump may land outside a repeat. Enter it when the boundary is reached.
export function advance(chart, row, delta) {
  const { first, count, repeat } = chart
  if (repeat) {
    const { from, to } = repeat
    if ((row >= from && row <= to) || (row < from && row + delta >= from) ||
        (row > to && row + delta <= to)) return from + mod(row - from + delta, to - from + 1)
  }
  return clamp(row + delta, first, first + count - 1)
}

export function setChart(project, chart) {
  const { id, first, count } = chart
  project.charts[id] = chart
  project.progress[id] = clamp(project.progress[id] ?? first, first, first + count - 1)
  project.groups[id] ??= [id]
}

export function stepGroup(project, group, delta) {
  // The list of linked IDs is independent of the visible page and chart selection.
  for (const id of project.groups[group]) {
    project.progress[id] = advance(project.charts[id], project.progress[id], delta)
  }
}

export function newPageView(width, height) {
  const pitch = Math.min(12, height)
  return {
    width, height, zoom: 1, x: 0, y: 0, fit: 'page', freehand: false,
    manual: { pitch, center: height / 2 },
    vertical: { count: 0, at: [width * .35, width * .65] }
  }
}

export function manualBand(view, thickness = 1) {
  const { center, pitch } = view.manual
  return { left: 0, width: view.width, top: center - pitch * thickness / 2,
    height: pitch * thickness, center, pitch }
}

export function moveManual(view, center, pitch = view.manual.pitch) {
  pitch = clamp(pitch, .1, view.height)
  view.manual = { center: clamp(center, pitch / 2, view.height - pitch / 2), pitch }
}
