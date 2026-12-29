import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, rowBand, rowAt, newProject, setChart, stepGroup, validate,
  newPageView, moveManual, manualBand } from '../chart.mjs'

const chart = { id: 'body', left: 12, right: 245, top: 20.2, bottom: 281.35, count: 36,
  first: 1, down: false, repeat: { from: 1, to: 36 } }
const near = (a,b) => assert.ok(Math.abs(a - b) < 1e-9)

test('fractional borders match through zoom, direction and thickness changes', () => {
  for (const down of [true,false]) {
    const c = { ...chart, down }
    for (const z of [1.5,3,1,2.342]) {
      for (let row = 1; row <= 36; row++) {
        const a = rowBand(c,row)
        const b = rowBand(c,row,.7)
        near(a.center*z,b.center*z)
        near(a.height*.7,b.height)
        assert.equal(rowAt(c,b.center),row)
        if (row < 36) near(a.center*z+(down?1:-1)*a.pitch*z,rowBand(c,row+1).center*z)
      }
      near(rowBand(c, down?1:36).top*z,c.top*z)
      const last = rowBand(c, down?36:1)
      near((last.top+last.height)*z,c.bottom*z)
    }
  }
})

test('36 wraps in both directions with no drift', () => {
  let row = 36
  assert.equal(advance(chart,row,1),1)
  assert.equal(advance(chart,1,-1),36)
  for (let i=0;i<36000;i++) row = advance(chart,row,1)
  assert.equal(row,36)
  assert.equal(advance(chart,row,-36001),35)
})

test('printed numbering, partial repeats, free jumps and non-repeating edges', () => {
  const c={ ...chart, first:10, repeat:{from:15,to:22} }
  assert.equal(advance(c,14,1),15)
  assert.equal(advance(c,22,1),15)
  assert.equal(advance(c,15,-1),22)
  assert.equal(advance(c,24,-1),23)
  assert.equal(advance(c,10,-1),10)
  assert.equal(advance({...c,repeat:null},45,1),45)
  assert.equal(validate(c,250,300),'')
  for(const props of [{count:1.5},{first:-1},{top:282},{left:NaN},{repeat:{from:9,to:12}}])
    assert.ok(validate({...c,...props},250,300))
})

test('recalibration preserves progress, independent linked repeats and individual correction', () => {
  const p=newProject()
  for(const count of [28,8]) setChart(p,{...chart,id:String(count),count,repeat:{from:1,to:count}})
  p.groups.sleeve=['28','8']
  p.progress['28']=20
  p.progress['8']=8
  stepGroup(p,'sleeve',1)
  assert.deepEqual(p.progress,{'28':21,'8':1})
  stepGroup(p,'sleeve',-1)
  setChart(p,{...p.charts['28'],bottom:250})
  assert.equal(p.progress['28'],20)
  p.progress['8']=5
  stepGroup(p,'sleeve',1)
  assert.deepEqual(p.progress,{'28':21,'8':6})
})

test('manual band moves by its pitch, not its visible thickness, and stays on-page', () => {
  const v=newPageView(500,700)
  moveManual(v,0,18.5)
  near(manualBand(v).top,0)
  moveManual(v,v.manual.center+manualBand(v,.5).pitch)
  near(manualBand(v).top,18.5)
  moveManual(v,1000)
  near(manualBand(v).top,681.5)
})
