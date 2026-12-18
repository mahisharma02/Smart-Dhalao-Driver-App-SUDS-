import { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const db=new PGlite()
await db.exec(await readFile(new URL('./fixtures/phase20-schema.sql', import.meta.url),'utf8'))
await db.exec(await readFile(new URL('../src/database/phase22_workflow_integrity.sql', import.meta.url),'utf8'))
const q=async (sql,args=[]) => (await db.query(sql,args)).rows
const one=async(sql,args=[]) => (await q(sql,args))[0]
const ok=(value,...expected)=>assert.equal(value,expected.length ? expected[0] : true)
const user=async id => q("select set_config('request.jwt.claim.sub',$1,false)",[id])
const uid1='00000000-0000-0000-0000-000000000001',uid2='00000000-0000-0000-0000-000000000002',uid3='00000000-0000-0000-0000-000000000003'
const d1=(await one("insert into drivers(name,email,auth_user_id,latitude,longitude) values('Test1','a@example.test',$1,28.6,77.2) returning id",[uid1])).id
const d2=(await one("insert into drivers(name,email,auth_user_id,latitude,longitude) values('Test2','b@example.test',$1,28.61,77.2) returning id",[uid2])).id
const d3=(await one("insert into drivers(name,email,auth_user_id,latitude,longitude,status,availability_mode) values('Test3','c@example.test',$1,28.6,77.2,'offline','offline') returning id",[uid3])).id
const h=(await one("insert into dhalaos(dhalao_name,latitude,longitude,fill_level) values('Synthetic',28.6,77.2,0) returning id")).id
const h2=(await one("insert into dhalaos(dhalao_name,latitude,longitude,fill_level) values('Other',28.6,77.2,0) returning id")).id
const fill=async(n,id=h)=>q("update dhalaos set fill_level=$1 where id=$2",[n,id])
const pending=async(id=h)=>one("select a.id,a.driver_id,n.id as notification_id from assignments a join notifications n on n.assignment_id=a.id where a.status='pending' and a.dhalao_id=$1",[id])
const mode=async d=>(await one('select availability_mode from drivers where id=$1',[d])).availability_mode
const count=async(sql,args=[])=>Number((await one(sql,args)).n)
const respond=async (a,accept)=>(await one('select respond_to_assignment($1,$2,$3) as r',[a.id,a.notification_id,accept])).r.success
await fill(79);ok(await pending(),undefined)
await fill(80);let a=await pending();ok(a.driver_id,d1);ok(await mode(d1),'busy')
await fill(85);await fill(90);await q('select create_assignment_for_dhalao($1)',[h]);await q('select assignnextnearestdriver($1)',[a.id])
ok(await count("select count(*) n from assignments where dhalao_id=$1",[h]),1)
await user(uid2);ok(await respond(a,true),false)
await user(uid1);ok(await respond(a,false));ok(await mode(d1),'available')
let b=await pending();ok(b.driver_id,d2);ok((await one('select status from assignments where id=$1',[a.id])).status,'rejected')
await user(uid2);ok(await respond(b,true));ok(await respond(b,false),false)
ok((await one("select set_driver_availability($1,'offline') as r",[d2])).r.success,false)
await q("update assignments set status='arrived' where id=$1",[b.id])
const p=(await one("insert into collection_proofs(assignment_id,driver_id,dhalao_id,photo_url) values($1,$2,$3,'https://example.test/photo.jpg') returning id",[b.id,d2,h])).id
const complete=async(proof,dhalao=h)=>(await one("select complete_collection($1,$2,$3,$4) as r",[b.id,d2,dhalao,proof])).r.success
ok(await complete(null),false);ok(await complete(p,h2),false)
await user(uid1);ok(await complete(p),false)
await user(uid2);ok(await complete(p));ok(await complete(p));ok(await mode(d2),'available')
ok((await one('select fill_level from dhalaos where id=$1',[h])).fill_level,0)
ok((await one('select status from notifications where id=$1',[b.notification_id])).status,'completed')
ok((await one('select completed_jobs from drivers where id=$1',[d2])).completed_jobs,1)
await fill(80);a=await pending();ok(a.driver_id,d1)
await q("update notifications set expires_at=now()-interval '1 second' where id=$1",[a.notification_id])
await user(uid1);ok(await respond(a,true),false);await q('select check_expired_notifications()')
b=await pending();ok(b.driver_id,d2);ok(await mode(d1),'available');ok((await one('select status from notifications where id=$1',[a.notification_id])).status,'expired')
await user(uid2);ok(await respond(b,false));ok(await pending(),undefined);ok(await mode(d2),'available')
await user(uid1);ok((await one('select record_driver_location($1,28.5,77.1) as r',[d1])).r.success)
ok((await one('select record_driver_location($1,28.51,77.11) as r',[d1])).r.success)
ok(await count('select count(*) n from driver_locations where driver_id=$1',[d1]),1)
ok((await one('select latitude from driver_locations where driver_id=$1',[d1])).latitude,28.51)
ok((await one('select record_driver_location($1,100,77) as r',[d1])).r.success,false)
ok((await one('select record_driver_location($1,28,77) as r',[d2])).r.success,false)
console.log('PASS: workflow assertions, including threshold, duplication, nearest eligible driver, rejection, expiry, proof ownership, completion, GPS, and unauthorized RPC calls.')
await assert.rejects(fill(101), /check constraint/)
await assert.rejects(fill(-1), /check constraint/)
await user(uid1);ok((await one("select set_driver_availability($1,'offline') as r",[d1])).r.success)
await user(uid2);ok((await one("select set_driver_availability($1,'offline') as r",[d2])).r.success)
await fill(0);await fill(80);ok(await pending(),undefined)
ok((await one("select status from dhalaos where id=$1",[h])).status,'waiting_for_driver')
await user(uid1);ok((await one("select set_driver_availability($1,'available') as r",[d1])).r.success)
ok((await pending()).driver_id,d1)
await db.close()
