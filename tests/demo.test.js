import test from 'node:test'
import assert from 'node:assert/strict'
import {initialDemo,demoReducer,distanceKm,getDemoDriver} from '../src/utils/demoWorkflow.js'
const run=(...actions)=>actions.reduce(demoReducer,initialDemo())
test('demo threshold uses Haversine and nearest available driver',()=>{
 assert.equal(run({type:'fill',value:79}).assignment,null)
 const s=run({type:'fill',value:80});assert.equal(s.assignment.driverId,'a');assert.ok(distanceKm(s.drivers[0],s.site)<distanceKm(s.drivers[1],s.site))
 assert.equal(demoReducer(s,{type:'fill',value:100}),s)
})
test('demo rejection and expiry reassign to next eligible driver',()=>{
 for(const type of ['reject','expire']){const s=run({type:'fill',value:80},{type});assert.equal(s.assignment.driverId,'b');assert.equal(s.drivers[2].status,'offline')}
})
test('demo offline nearest skipped and busy status locked',()=>{
 const s=run({type:'availability',status:'offline'},{type:'fill',value:80},{type:'select',id:'b'},{type:'accept'})
 assert.equal(s.assignment.driverId,'b');assert.equal(s.drivers[1].status,'busy');assert.equal(demoReducer(s,{type:'availability',status:'offline'}),s)
})
test('demo completion requires arrival and sample proof and restores driver',()=>{
 const s=run({type:'fill',value:80},{type:'accept'})
 assert.equal(demoReducer(s,{type:'complete'}),s)
 const arrived=demoReducer(s,{type:'arrive'});assert.equal(demoReducer(arrived,{type:'complete'}),arrived)
 const done=demoReducer(demoReducer(arrived,{type:'proof',valid:true}),{type:'complete'})
 assert.equal(done.fill,0);assert.equal(done.assignment,null);assert.equal(done.drivers[0].status,'available');assert.equal(done.history.length,1)
 assert.equal(demoReducer(done,{type:'complete'}),done)
})
test('demo cannot respond as a different driver or access other driver progress',()=>{
 const s=run({type:'fill',value:80},{type:'select',id:'b'});assert.equal(demoReducer(s,{type:'accept'}),s);assert.equal(demoReducer(s,{type:'reject'}),s)
})
test('demo reset clears session data',()=>{assert.deepEqual(run({type:'fill',value:80},{type:'reset'}),initialDemo())})

test('two public demo-only credentials select distinct driver personas',()=>{assert.equal(getDemoDriver('demo.driver1@example.test','Demo1234!'),'a');assert.equal(getDemoDriver('demo.driver2@example.test','Demo1234!'),'b');assert.equal(getDemoDriver('demo.driver1@example.test','wrong'),null);assert.equal(getDemoDriver('random@example.test','Demo1234!'),null)})
