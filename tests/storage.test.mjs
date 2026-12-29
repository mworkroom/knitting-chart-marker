import test from 'node:test'
import assert from 'node:assert/strict'
import { newProject, newPageView, setChart } from '../chart.mjs'
import { fingerprint, projectId, readLibrary, writeRecord, removeRecord,
  matchingProjects, canTransfer } from '../storage.mjs'

class Memory {
  data = new Map()
  key(i) { return [...this.data.keys()][i] }
  get length() { return this.data.size }
  setItem(k,v) { this.data.set(k,v) }
  getItem(k) { return this.data.get(k) ?? null }
  removeItem(k) { this.data.delete(k) }
}
function sample() {
  const project=newProject()
  project.rotations[9]=270
  const id='9@270'
  setChart(project,{id,left:12,right:789,top:115,bottom:376,count:36,first:1,repeat:{from:12,to:24}})
  project.progress[id]=17
  const view = newPageView(840,590)
  view.mid={x:500,y:352}
  view.vertical={count:2,at:[27.2,79.5]}
  view.zoom=2.875
  return { id:projectId(), version:1, filename:'chart.pdf', hash:'a'.repeat(64), name:'Body',
    page:9, pages:12, angle:270, project, views:{[id]:view}, keys:['ArrowLeft','PageDown'],
    focused:true, prefs:{color:'Blue',opacity:40} }
}
test('renames match by bytes, multiple projects can share a file, new editions stay separate', async()=>{
  const a=sample()
  a.hash=await fingerprint(Uint8Array.of(4,5,6))
  const b={...a,id:projectId(),name:'Sleeve'}
  const same=matchingProjects([a,b],await fingerprint(Uint8Array.of(4,5,6)),'renamed.pdf')
  assert.deepEqual(same.exact,[a,b])
  const changed=matchingProjects([a],await fingerprint(Uint8Array.of(4,5,7)),a.filename)
  assert.deepEqual(changed,{exact:[],editions:[a]})
})
test('full state round trip, malformed entry isolated, other apps left alone',()=>{
  const m=new Memory(), a=sample()
  m.setItem('another-app','unrelated')
  writeRecord(m,a)
  m.setItem(m.key(1)+'broken','{')
  assert.deepEqual(readLibrary(m),{items:[a],damaged:1})
  removeRecord(m,a)
  assert.equal(m.length,2)
  assert.equal(m.getItem('another-app'),'unrelated')
})
test('stale changes and stale removal do not replace a newer row or recreate a deleted project',()=>{
  const m=new Memory(),a=sample()
  writeRecord(m,a)
  const stale=readLibrary(m).items[0]
  a.project.progress['9@270']=18
  writeRecord(m,a)
  assert.throws(()=>writeRecord(m,stale),/another tab/)
  assert.throws(()=>removeRecord(m,stale),/another tab/)
  assert.equal(readLibrary(m).items[0].project.progress['9@270'],18)
  removeRecord(m,a)
  assert.throws(()=>writeRecord(m,stale),/another tab/)
})
test('failed save leaves previous snapshot and revision intact for a retry',()=>{
  const m=new Memory(),a=sample()
  writeRecord(m,a)
  const {revision}=a
  a.project.progress['9@270']=18
  m.setItem=()=>{throw new Error('Quota')}
  assert.throws(()=>writeRecord(m,a),/Quota/)
  assert.equal(a.revision,revision)
  assert.equal(readLibrary(m).items[0].project.progress['9@270'],17)
  delete m.setItem
  writeRecord(m,a)
  assert.deepEqual(readLibrary(m).items[0],a)
})
test('edition transfer requires compatible page count, size and orientation',async()=>{
  const a=sample()
  const pdf=(width=840,rotate=0)=>({numPages:12,getPage:async()=>({rotate,getViewport:()=>({width,height:590})})})
  assert.ok(await canTransfer(a,pdf()))
  assert.equal(await canTransfer(a,{numPages:11}),false)
  assert.equal(await canTransfer(a,pdf(600)),false)
  assert.equal(await canTransfer(a,pdf(840,90)),false)
})
