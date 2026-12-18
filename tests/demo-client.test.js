import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemoClient } from '../src/demo/client.js'
const login=async(c,n)=>assert.equal((await c.auth.signInWithPassword({email:`demo.driver${n}@example.test`,password:'Demo1234!'})).error,null)
const pending=async(c,n)=>(await c.from('notifications').select('*, assignments!inner(*, dhalaos(*))').eq('driver_id','demo-driver-'+(n===1?'a':'b')).eq('status','pending').eq('assignments.status','pending').gt('expires_at',new Date().toISOString()).maybeSingle()).data
test('shared client demo: authentication, isolation, nearest-driver rejection, completion and stats',async()=>{
 const c=createDemoClient()
 assert.ok((await c.auth.signInWithPassword({email:'real@example.com',password:'Demo1234!'})).error)
 await login(c,1)
 assert.equal((await c.from('drivers').select('*')).data.length,1)
 c.simulateFill()
 const n=await pending(c,1);assert.ok(n);assert.equal(n.assignments.dhalaos.fill_level,80)
 assert.match(c.simulateFill(),/already active/)
 await c.from('notifications').update({status:'rejected'}).eq('id',n.id)
 await c.from('assignments').update({status:'rejected'}).eq('id',n.assignment_id)
 assert.equal((await c.rpc('assignNextNearestDriver',{p_assignment_id:n.assignment_id})).error,null)
 assert.equal(await pending(c,2),null)
 await c.auth.signOut();await login(c,2)
 const b=await pending(c,2);assert.ok(b);assert.ok(b.assignments.distance_km>n.assignments.distance_km)
 await c.from('assignments').update({status:'accepted',accepted_at:new Date().toISOString()}).eq('id',b.assignment_id).eq('status','pending').select('id').maybeSingle()
 await c.from('notifications').update({status:'accepted'}).eq('id',b.id)
 await c.from('drivers').update({status:'assigned',availability_mode:'busy'}).eq('id',b.driver_id)
 assert.ok((await c.rpc('set_driver_availability',{p_driver_id:b.driver_id,p_mode:'offline'})).error)
 assert.ok((await c.from('assignments').update({status:'arrived'}).eq('id',b.assignment_id)).error)
 c.travel()
 assert.equal((await c.from('assignments').update({status:'arrived'}).eq('id',b.assignment_id)).error,null)
 const params={p_assignment_id:b.assignment_id,p_driver_id:b.driver_id,p_dhalao_id:'demo-site'}
 assert.ok((await c.rpc('complete_collection',params)).error)
 const path=b.assignment_id+'/proof.jpg'
 assert.equal((await c.storage.from('collection-proofs').upload(path,new Blob(['demo']))).error,null)
 const url=c.storage.from('collection-proofs').getPublicUrl(path).data.publicUrl
 const proof=(await c.from('collection_proofs').insert({assignment_id:b.assignment_id,driver_id:b.driver_id,dhalao_id:'demo-site',photo_url:url,verification_status:'uploaded'}).select().single()).data
 assert.equal((await c.rpc('complete_collection',{...params,p_proof_id:proof.id})).error,null)
 const d=(await c.from('drivers').select('*').single()).data
 assert.equal(d.availability_mode,'available');assert.equal(d.monthly_completed_jobs,1)
 assert.equal((await c.from('dhalaos').select('*').single()).data.fill_level,0)
 assert.equal((await c.from('assignments').select('*').eq('status','completed')).data.length,1)
 assert.equal((await c.from('driver_monthly_stats').select('*').single()).data.completed_jobs,1)
 assert.ok((await c.rpc('complete_collection',{...params,p_proof_id:proof.id})).error)
 await login(c,1);assert.equal((await c.from('assignments').select('*').eq('status','completed')).data.length,0)
})
test('automatic expiry and offline reassignment',async()=>{
 const c=createDemoClient({expiryMs:30});await login(c,1);c.simulateFill();assert.ok(await pending(c,1))
 await new Promise(r=>setTimeout(r,35));await login(c,2);assert.ok(await pending(c,2))
 const d=createDemoClient();await login(d,1);d.simulateFill()
 await d.rpc('handle_driver_offline',{p_driver_id:'demo-driver-a'})
 assert.equal(await pending(d,1),null);await login(d,2);assert.ok(await pending(d,2))
})
