import { validate } from './chart.mjs'

const prefix = 'knitting-chart-marker.v1.'
export const projectId = () => crypto.randomUUID()
export async function fingerprint(data) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(digest, n => n.toString(16).padStart(2,'0')).join('')
}

// Keep only document coordinates, progress and view preferences. No PDF or canvas data.
export function validRecord(r) {
  if (!r || r.version !== 1 || typeof r.name !== 'string' || !r.name.trim() ||
      !/^[a-f0-9]{64}$/.test(r.hash) || !Number.isFinite(r.updated) ||
      !Number.isInteger(r.page) || r.page < 1 || !Number.isInteger(r.pages) || r.pages<r.page ||
      typeof r.filename!=='string' || !r.id || !r.revision || !r.project || !r.views ||
      !r.prefs || !Array.isArray(r.keys) || r.keys.length !== 2 ||
      !r.keys.every(k=>typeof k==='string' && k) || typeof r.focused !== 'boolean') return false
  const { charts, progress, groups, rotations } = r.project
  if (!charts || !progress || !groups || !rotations || ![0,90,180,270].includes(r.angle) ||
      !r.views[r.page+'@'+r.angle] || ![0,90,180,270].includes(rotations[r.page])) return false
  for (const [id,v] of Object.entries(r.views)) {
    if (!/^[1-9]\d*@(0|90|180|270)$/.test(id) || !v || !v.vertical || !v.manual ||
        !Array.isArray(v.vertical.at) || v.vertical.at.length !== 2 ||
        ![0,1,2].includes(v.vertical.count) || ![v.width,v.height,v.zoom,v.x,v.y,v.manual.pitch,
          v.manual.center,...v.vertical.at,v.mid?.x,v.mid?.y].every(Number.isFinite) ||
        v.width<=0 || v.height<=0 || v.zoom<=0 || v.manual.pitch<=0) return false
  }
  return Object.entries(charts).every(([id,c])=>{
    const v=r.views[id], n=progress[id]
    return v && c && id===c.id && !validate(c,v.width,v.height) &&
      Number.isInteger(n) && n>=c.first && n<c.first+c.count &&
      Array.isArray(groups[id]) && groups[id].every(k=>Object.hasOwn(charts,k))
  })
}

export function readLibrary(storage) {
  const items = []
  let damaged = 0
  for (let i=0; i<storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(prefix)) continue
    try {
      const item = JSON.parse(storage.getItem(key))
      if (key!==prefix+item.id || !validRecord(item)) damaged++
      else items.push(item)
    } catch { damaged++ }
  }
  return {items:items.sort((a,b)=>b.updated-a.updated), damaged}
}

function checkRevision(storage, item) {
  const key = prefix+item.id
  const raw = storage.getItem(key)
  if (raw===null ? item.revision : !item.revision || JSON.parse(raw).revision!==item.revision)
    throw new Error('Project changed in another tab. Reopen the PDF to load the latest save.')
  return key
}

export function writeRecord(storage, item) {
  const key = checkRevision(storage,item)
  const revision = projectId(), updated = Date.now()
  storage.setItem(key,JSON.stringify({...item, revision, updated}))
  Object.assign(item,{revision,updated})
}

export function removeRecord(storage, item) {
  storage.removeItem(checkRevision(storage,item))
}

export function matchingProjects(items, hash, filename) {
  const exact = items.filter(r=>r.hash===hash)
  return {exact, editions: exact.length ? [] : items.filter(r=>r.filename===filename)}
}

// A revised file can retain the physical grid only when its page geometry still matches.
// This is a guard against obvious mismatches, not proof that the printed chart is identical.
export async function canTransfer(record, pdf) {
  if (record.pages!==pdf.numPages) return false
  for (const [id,view] of Object.entries(record.views)) {
    const [number,rotation] = id.split('@').map(Number)
    const page = await pdf.getPage(number)
    const box = page.getViewport({scale:1,rotation})
    if (Math.abs(view.width-box.width)>.01 || Math.abs(view.height-box.height)>.01 ||
        (number===record.page && rotation===record.angle &&
        (page.rotate+record.project.rotations[number])%360!==rotation)) return false
  }
  return true
}
