import { matchingProjects, canTransfer, readLibrary, writeRecord, removeRecord } from './storage.mjs'
const $ = id => document.getElementById(id)
function element(type, text) {
  const node = document.createElement(type)
  node.textContent = text
  return node
}

export function library() {
  const warning = $('libraryError')
  warning.hidden = true
  try {
    const {items, damaged} = readLibrary(localStorage)
    if (damaged) {
      warning.textContent = 'Some saved projects could not be read. Their data has been left untouched.'
      warning.hidden = false
    }
    return items
  } catch {
    warning.textContent = 'Browser storage unavailable. Progress cannot be saved.'
    warning.hidden = false
    return []
  }
}
function details(record) {
  const id = record.page+'@'+record.angle
  const row = record.views[id].freehand ? undefined : record.project.progress[id]
  return 'Page '+record.page+' · '+(row==null?'Manual':'Row '+row)
}
function date(record) {
  return new Date(record.updated).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
}

export function projectList({pick,dialog,active,rename,back}) {
  function redraw() {
    const items = library()
    $('library').hidden = !items.length
    $('start').classList.toggle('has-projects',items.length>0)
    $('projects').replaceChildren()
    for (const item of items) {
      const entry = element('div','')
      const open = element('button','')
      const name = element('strong',item.name)
      open.append(name,element('span',details(item)),element('time',date(item)))
      open.onclick = () => item.id===active() ? back() : pick(item)
      const more = element('button','•••')
      more.setAttribute('aria-label','Manage '+item.name)
      more.onclick = () => manage(item)
      entry.append(open,more)
      $('projects').append(entry)
    }
  }
  function manage(item) {
    dialog('Manage project',`
      <label>Project name<input id="projectName" maxlength="160" required></label>
      <small id="sourceFile"></small>
      <button class="primary">Save name</button>
      <hr><button type="button" id="another">Start another with this PDF</button>
      <button type="button" id="forget">Remove saved project</button>
      <small id="manageNote"></small>`,()=>{
        const name = $('projectName').value.trim()
        if (!name) { $('manageNote').textContent='Enter a project name.'; return false }
        try {
          if (active()===item.id) rename(name)
          else writeRecord(localStorage,{...item,name})
          redraw()
        } catch { $('manageNote').textContent='Unable to rename. Refresh the list and check browser storage.'; return false }
      })
    $('projectName').value = item.name
    $('sourceFile').textContent = item.filename
    $('another').onclick = ()=>{
      $('popup').close()
      pick(item,true)
    }
    if (item.id===active()) {
      $('forget').disabled = true
      $('manageNote').textContent = 'Close this project by opening another PDF before removing it.'
    }
    $('forget').onclick = ()=>{
      if (!confirm('Remove “'+item.name+'” and its progress from this browser? The PDF will stay on your device.')) return
      try {
        removeRecord(localStorage,item)
        $('popup').close()
        redraw()
      } catch { $('manageNote').textContent='Unable to remove. Refresh the list and try again.' }
    }
  }
  return redraw
}

function choose(title,message,options) {
  const dialog = $('choose'), form = $('choices')
  $('choiceTitle').textContent = title
  form.replaceChildren(element('p',message))
  for (const [value,label] of [...options,['','Cancel']]) {
    const button = element('button',label)
    button.value = value
    form.append(button)
  }
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue),{once:true}))
}

export async function selectRecord(hash, filename, pdf, request) {
  const items = library()
  const {exact,editions} = matchingProjects(items,hash,filename)
  let source
  if (request) {
    const selected = items.find(r=>r.id===request.id)
    if (!selected) return null
    if (selected.hash===hash) return request.fresh ? {fresh:true} : {record:selected}
    source = selected
  } else if (exact.length===1) return {record:exact[0]}
  else if (exact.length>1 || editions.length>1) {
    const matches = exact.length ? exact : editions
    const choice = await choose(exact.length?'Choose a project':'Different PDF',
      exact.length?'Which project would you like to resume?':'Only the filename matches. Select a project to review before copying.',
      [...matches.map(r=>[r.id,r.name+' · '+details(r)+' · '+date(r)]),['new','Start new project']])
    if (!choice) return null
    if (choice==='new') return {fresh:true}
    source = matches.find(r=>r.id===choice)
    if (exact.length) return {record:source}
  } else source = editions[0]
  if (!source) return {}
  const compatible = await canTransfer(source,pdf)
  const option = await choose('Different PDF',
    'This PDF differs from “'+source.name+'”. '+(compatible ?
    'Copy its setup and progress only if the charts are in the same positions. Check the grid after opening.' :
    'Page count or size changed. Start fresh and set the chart again.')+' The original project will be kept.',
    [...(compatible ? [['copy','Copy to a new project']] : []),['new','Start fresh']])
  if (!option) return null
  return option==='copy' ? {record:source,copy:true} : {fresh:true}
}
