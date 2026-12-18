// Standalone PostgreSQL 17 integration tests. NEVER point at a remote database.
// This test creates and stops a fresh embedded database with synthetic data only.
import { readFile, writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import EmbeddedPostgres from 'embedded-postgres'
const mode = process.argv[2] || 'baseline'
if (!['baseline','candidate','hardened'].includes(mode)) throw new Error('Expected baseline or candidate')
const dir = await mkdtemp(join(tmpdir(),'suds-audit-'))
const pg = new EmbeddedPostgres({databaseDir:join(dir,'pg'),port:55432,user:'postgres',password:randomUUID(),persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-k',''],onLog:()=>{},onError:()=>{}})
const results=[]
let c
const q=(sql,params=[],client=c)=>client.query(sql,params).then(v=>v.rows)
const one=async(sql,params=[],client=c)=>(await q(sql,params,client))[0]
const count=async(sql,params=[],client=c)=>Number((await one(sql,params,client)).n)
const eq=(actual,expected)=>assert.equal(actual,expected)
const role=async(user,roleName='authenticated',client=c)=>{
 await q('reset role',[],client)
 await q("select set_config('request.jwt.claim.sub',$1,true)",[user||''],client)
 await q("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:user,role:roleName})],client)
 await q('set local role '+roleName,[],client)
}
const admin=async(client=c)=>q('reset role',[],client)
const dbdriver=async(label,lat=28.6,lon=77.2,status='available',client=c)=>{
 const uid=randomUUID()
 const d=await one("insert into drivers(name,email,auth_user_id,latitude,longitude,status,availability_mode,is_available) values($1,$2,$3,$4,$5,$6,$6,$7) returning *",[label,uid+'@example.test',uid,lat,lon,status,status==='available'],client)
 return d
}
const dhalao=async(label,lat=28.6,lon=77.2,fill=0,client=c)=>one("insert into dhalaos(dhalao_name,latitude,longitude,fill_level,status) values($1,$2,$3,$4,'available') returning *",[label,lat,lon,fill],client)
const level=(h,n,client=c)=>q('update dhalaos set fill_level=$2 where id=$1',[h.id,n],client)
const pending=(h,client=c)=>one("select a.*,n.id notification_id,n.status notification_status,n.expires_at from assignments a join notifications n on n.assignment_id=a.id where a.dhalao_id=$1 and a.status='pending' and n.status='pending' order by a.assigned_at desc limit 1",[h.id],client)
const assignment=(id,client=c)=>one('select * from assignments where id=$1',[id],client)
const driver=(id,client=c)=>one('select * from drivers where id=$1',[id],client)
const proof=async(a,d,h)=>{
 const path=mode==='hardened'?a.id+'/proof.jpg':'https://example.test/proof.jpg'
 if(mode==='hardened')await q("insert into storage.objects(bucket_id,name) values('collection-proofs',$1)",[path])
 return one("insert into collection_proofs(assignment_id,driver_id,dhalao_id,photo_url,verification_status,latitude,longitude,distance_from_dhalao) values($1,$2,$3,$4,'uploaded',$5,$6,0) returning *",[a.id,d.id,h.id,path,h.latitude,h.longitude])
}
const dispatch=async()=>{const d=await dbdriver('nearest'),h=await dhalao('site');await level(h,80); const a=await pending(h);assert.ok(a);return{d,h,a}}
const respond=async(a,accept)=>{
 if(mode!=='baseline')return (await one('select respond_to_assignment($1,$2,$3) r',[a.id,a.notification_id,accept])).r.success
 // Reproduce the current main frontend's separate SQL requests.
 if(accept){
  const rows=await q("update assignments set status='accepted',accepted_at=now() where id=$1 and driver_id=$2 and status='pending' returning id",[a.id,a.driver_id])
  if(!rows.length)return false
  await q("update notifications set status='accepted',is_read=true where id=$1",[a.notification_id])
  await q("update drivers set status='assigned',availability_mode='busy' where id=$1",[a.driver_id])
 }else{
  await q("update notifications set status='rejected' where id=$1",[a.notification_id])
  await q("update assignments set status='rejected' where id=$1",[a.id])
  await q('select assignnextnearestdriver($1)',[a.id])
 }
 return true
}
const complete=async(a,d,h,p=null)=>(await one('select complete_collection($1,$2,$3,$4) r',[a.id,d.id,h.id,p?.id??null])).r
const record=async(id,lat,lon)=>{
 if(mode!=='baseline')return (await one('select record_driver_location($1,$2,$3) r',[id,lat,lon])).r.success
 await q("insert into driver_locations(driver_id,latitude,longitude,accuracy,updated_at) values($1,$2,$3,5,now()) on conflict(driver_id) do update set latitude=excluded.latitude,longitude=excluded.longitude",[id,lat,lon]);return true
}
async function test(id,name,fn){
 await q('begin')
 try{await fn();results.push({id,name,status:'PASS'});console.log('PASS',id,name)}
 catch(e){results.push({id,name,status:'FAIL',actual:String(e.message).slice(0,500),code:e.code??null});console.log('FAIL',id,name,'—',String(e.message).replace(/\s+/g,' ').slice(0,180))}
 finally{await q('rollback')}
}
try{
 await pg.initialise();await pg.start();c=pg.getPgClient();await c.connect()
 await q(await readFile(new URL('./baseline.sql',import.meta.url),'utf8'))
 if(mode!=='baseline')await q(await readFile(new URL('../../src/database/phase22_workflow_integrity.sql',import.meta.url),'utf8'))
 if(mode==='hardened')await q(await readFile(new URL('../../src/database/phase23_audit_integrity_security.sql',import.meta.url),'utf8'))
 console.log('ENGINE',(await one('select version() v')).v)
 await test('DB01','79% does not create assignment',async()=>{const h=await dhalao('h');await dbdriver('d');await level(h,79);eq(await count('select count(*) n from assignments where dhalao_id=$1',[h.id]),0)})
 await test('DB02','80% creates nearest eligible notification',async()=>{const d=await dbdriver('near'),other=await dbdriver('far',28.9,77.2);const h=await dhalao('h');await level(h,80);const a=await pending(h);eq(a.driver_id,d.id);eq(a.notification_status,'pending');assert.ok(a.expires_at>new Date());eq(Number(a.distance_km),0)})
 await test('DB03','85/90 repeated and repeated explicit dispatch are idempotent',async()=>{const {h,a}=await dispatch();await dbdriver('other',28.61,77.2);await level(h,85);await level(h,90);await q('select create_assignment_for_dhalao($1)',[h.id]);eq(await count("select count(*) n from assignments where dhalao_id=$1 and status='pending'",[h.id]),1);eq((await pending(h)).id,a.id);eq(await count("select count(*) n from notifications where dhalao_id=$1 and status='pending'",[h.id]),1)})
 await test('DB04','Offline nearest skipped; eligible next driver selected',async()=>{await dbdriver('offline',28.6,77.2,'offline');const d=await dbdriver('next',28.61,77.2);const h=await dhalao('h');await level(h,80);eq((await pending(h)).driver_id,d.id)})
 await test('DB05','All offline: no phantom assignment and dhalao waiting',async()=>{await dbdriver('offline',28.6,77.2,'offline');const h=await dhalao('h');await level(h,80);eq(await count('select count(*) n from assignments where dhalao_id=$1',[h.id]),0);eq((await one('select status from dhalaos where id=$1',[h.id])).status,'waiting_for_driver')})
 await test('DB06','Fill 101 rejected',async()=>{const h=await dhalao('h');await assert.rejects(level(h,101),/check constraint/)})
 await test('DB07','Negative fill rejected',async()=>{const h=await dhalao('h');await assert.rejects(level(h,-1),/check constraint/)})
 await test('DB08','Invalid GPS excluded',async()=>{await dbdriver('invalid',0,0);const h=await dhalao('h');await level(h,80);eq(await pending(h),undefined)})
 await test('DB09','Two dhalaos use distinct eligible drivers',async()=>{await dbdriver('d1');await dbdriver('d2',28.62,77.2);const h1=await dhalao('h1'),h2=await dhalao('h2',28.62,77.2);await level(h1,80);await level(h2,80);const a=await pending(h1),b=await pending(h2);assert.ok(a&&b);assert.notEqual(a.driver_id,b.driver_id)})
 await test('DB10','Reject releases driver and selects next',async()=>{const d2=await dbdriver('d2',28.62,77.2);const {d,h,a}=await dispatch();await role(d.auth_user_id);eq(await respond(a,false),true);await admin();eq((await driver(d.id)).availability_mode,'available');eq((await assignment(a.id)).status,'rejected');eq((await pending(h)).driver_id,d2.id)})
 await test('DB11','Last rejected request preserves rejected history',async()=>{const {d,a}=await dispatch();await role(d.auth_user_id);eq(await respond(a,false),true);await admin();eq((await assignment(a.id)).status,'rejected')})
 await test('DB12','Expired request cannot be accepted',async()=>{const {d,a}=await dispatch();await q("update notifications set expires_at=clock_timestamp()-interval '1 second' where id=$1",[a.notification_id]);await role(d.auth_user_id);eq(await respond(a,true),false)})
 await test('DB13','Cron expiry changes both rows, releases and reassigns',async()=>{const d2=await dbdriver('d2',28.62,77.2);const {d,h,a}=await dispatch();await q("update assignments set assigned_at=now()-interval '6 minutes' where id=$1",[a.id]);await q("update notifications set expires_at=now()-interval '1 minute' where id=$1",[a.notification_id]);await q('select check_expired_assignments()');eq((await assignment(a.id)).status,'expired');eq((await one('select status from notifications where id=$1',[a.notification_id])).status,'expired');eq((await driver(d.id)).availability_mode,'available');eq((await pending(h)).driver_id,d2.id)})
 await test('DB14','Busy driver cannot manually go Available',async()=>{const {d}=await dispatch();await role(d.auth_user_id);const result=(await one("select set_driver_availability($1,'available') r",[d.id])).r;eq(result.success,false)})
 await test('DB15','Available → Offline → Available persists',async()=>{const d=await dbdriver('d');await role(d.auth_user_id);eq((await one("select set_driver_availability($1,'offline') r",[d.id])).r.success,true);eq((await driver(d.id)).status,'offline');eq((await one("select set_driver_availability($1,'available') r",[d.id])).r.success,true);eq((await driver(d.id)).status,'available')})
 await test('DB16','Accepted notification and Busy driver persist',async()=>{const {d,a}=await dispatch();await role(d.auth_user_id);eq(await respond(a,true),true);eq((await assignment(a.id)).status,'accepted');eq((await driver(d.id)).availability_mode,'busy');eq((await one('select status from notifications where id=$1',[a.notification_id])).status,'accepted')})
 await test('DB17','Second response cannot change accepted assignment',async()=>{const {d,a}=await dispatch();await role(d.auth_user_id);eq(await respond(a,true),true);eq(await respond(a,false),false)})
 await test('DB18','Collection completion with proof resets fill, status and driver',async()=>{const {d,h,a}=await dispatch();await role(d.auth_user_id);eq(await respond(a,true),true);if(mode==='hardened')eq((await one('select mark_assignment_arrived($1,$2,$3) r',[a.id,h.latitude,h.longitude])).r.success,true);else await q("update assignments set status='arrived' where id=$1",[a.id]);const p=await proof(a,d,h);const r=await complete(a,d,h,p);assert.equal(r.success,true,r.error);await admin();eq((await assignment(a.id)).status,'completed');eq((await one('select fill_level from dhalaos where id=$1',[h.id])).fill_level,0);eq((await driver(d.id)).availability_mode,'available');eq((await one('select status from notifications where id=$1',[a.notification_id])).status,'completed');eq((await one('select verification_status from collection_proofs where id=$1',[p.id])).verification_status,'verified')})
 await test('DB19','Proof missing cannot complete even without notification',async()=>{const d=await dbdriver('d'),h=await dhalao('h');const a=await one("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'arrived') returning *",[d.id,h.id]);await role(d.auth_user_id);eq((await complete(a,d,h)).success,false)})
 await test('DB20','Cannot complete wrong dhalao or unrelated proof',async()=>{const d=await dbdriver('d'),h=await dhalao('h'),other=await dhalao('other');const a=await one("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'arrived') returning *",[d.id,h.id]);const p=await proof(a,d,h);await role(d.auth_user_id);eq((await complete(a,d,other,p)).success,false)})
 await test('DB21','Cannot complete before marking arrival',async()=>{const d=await dbdriver('d'),h=await dhalao('h');const a=await one("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'accepted') returning *",[d.id,h.id]);const p=await proof(a,d,h);await role(d.auth_user_id);eq((await complete(a,d,h,p)).success,false)})
 await test('DB22','Monthly completed tasks and history increment exactly once',async()=>{const d=await dbdriver('d'),h=await dhalao('h');const a=await one("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'arrived') returning *",[d.id,h.id]);const p=await proof(a,d,h);await role(d.auth_user_id);assert.equal((await complete(a,d,h,p)).success,true);await admin();eq((await driver(d.id)).monthly_completed_jobs,1);eq(await count("select count(*) n from assignments where driver_id=$1 and status='completed'",[d.id]),1);eq(await count("select count(*) n from dhalao_history where dhalao_id=$1 and fill_level=0",[h.id]),1)})
 await test('DB23','GPS update writes current coordinates to both tables',async()=>{const d=await dbdriver('d');await role(d.auth_user_id);eq(await record(d.id,28.51,77.11),true);eq(await record(d.id,28.52,77.12),true);eq((await one('select latitude from driver_locations where driver_id=$1',[d.id])).latitude,28.52);eq((await driver(d.id)).latitude,28.52);eq(await count('select count(*) n from driver_locations where driver_id=$1',[d.id]),1)})
 await test('DB24','Missing assignment completion returns controlled error',async()=>{const d=await dbdriver('d'),h=await dhalao('h');await role(d.auth_user_id);eq((await complete({id:randomUUID()},d,h)).success,false)})
 await test('SEC01','Anonymous cannot read drivers',async()=>{await dbdriver('d');await role(null,'anon');eq(await count('select count(*) n from drivers'),0)})
 await test('SEC02','Driver cannot read another driver profile',async()=>{const a=await dbdriver('a'),b=await dbdriver('b');await role(a.auth_user_id);eq(await count('select count(*) n from drivers where id=$1',[b.id]),0)})
 await test('SEC03','Driver cannot read another assignment',async()=>{const a=await dbdriver('a'),b=await dbdriver('b'),h=await dhalao('h');await q("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'completed')",[b.id,h.id]);await role(a.auth_user_id);eq(await count('select count(*) n from assignments where driver_id=$1',[b.id]),0)})
 await test('SEC04','Driver cannot read another proof row',async()=>{const a=await dbdriver('a'),b=await dbdriver('b'),h=await dhalao('h');const x=await one("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'completed') returning *",[b.id,h.id]);await proof(x,b,h);await role(a.auth_user_id);eq(await count('select count(*) n from collection_proofs where driver_id=$1',[b.id]),0)})
 await test('SEC05','Driver cannot read another GPS location',async()=>{const a=await dbdriver('a'),b=await dbdriver('b');await q('insert into driver_locations(driver_id,latitude,longitude) values($1,28.6,77.2)',[b.id]);await role(a.auth_user_id);eq(await count('select count(*) n from driver_locations where driver_id=$1',[b.id]),0)})
 await test('SEC06','Driver cannot forge another assignment',async()=>{const a=await dbdriver('a'),b=await dbdriver('b'),h=await dhalao('h');await role(a.auth_user_id);await assert.rejects(q("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'completed')",[b.id,h.id]),/row-level security|permission denied/)})
 await test('SEC07','Arbitrary authenticated user cannot update dhalao fill',async()=>{const d=await dbdriver('d'),h=await dhalao('h');await role(d.auth_user_id);const rows=await q('update dhalaos set fill_level=15 where id=$1 returning id',[h.id]);eq(rows.length,0)})
 await test('SEC08','Unrelated driver cannot complete another assignment',async()=>{const actor=await dbdriver('actor'),d=await dbdriver('d'),h=await dhalao('h');const a=await one("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'arrived') returning *",[d.id,h.id]);const p=await proof(a,d,h);await role(actor.auth_user_id);eq((await complete(a,d,h,p)).success,false)})
 await test('SEC09','Anonymous cannot invoke legacy completion RPC',async()=>{await role(null,'anon');await assert.rejects(q('select complete_assignment_rpc($1)',[randomUUID()]),/permission denied/)})
 await test('SEC10','Anonymous cannot invoke approval RPC',async()=>{await role(null,'anon');await assert.rejects(q("select approve_driver_application($1,$2,'x','x')",[randomUUID(),randomUUID()]),/permission denied/)})
 await test('SEC11','Unapproved signup does not create driver profile',async()=>{const uid=randomUUID();await q("insert into auth.users(id,email) values($1,$2)",[uid,uid+'@example.test']);eq(await count('select count(*) n from drivers where auth_user_id=$1',[uid]),0)})
 await test('SEC12','Anonymous cannot read driver document objects',async()=>{await q("insert into storage.objects(bucket_id,name) values('driver-documents','synthetic.txt')");await role(null,'anon');eq(await count("select count(*) n from storage.objects where bucket_id='driver-documents'"),0)})
 await test('SEC13','Anonymous cannot read collection proof objects',async()=>{await q("insert into storage.objects(bucket_id,name) values('collection-proofs','synthetic.jpg')");await role(null,'anon');eq(await count("select count(*) n from storage.objects where bucket_id='collection-proofs'"),0)})
 await test('DB25','No proof storage object cannot complete a forged proof',async()=>{const d=await dbdriver('d'),h=await dhalao('h');const a=await one("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'arrived') returning *",[d.id,h.id]);const p=await one("insert into collection_proofs(assignment_id,driver_id,dhalao_id,photo_url) values($1,$2,$3,$4) returning *",[a.id,d.id,h.id,a.id+'/nonexistent.jpg']);await role(d.auth_user_id);eq((await complete(a,d,h,p)).success,false)})
 await test('DB26','Completion retry is idempotent; history and count unchanged',async()=>{const d=await dbdriver('d'),h=await dhalao('h');const a=await one("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'arrived') returning *",[d.id,h.id]);const p=await proof(a,d,h);await role(d.auth_user_id);eq((await complete(a,d,h,p)).success,true);eq((await complete(a,d,h,p)).success,true);await admin();eq((await driver(d.id)).completed_jobs,1);eq(await count('select count(*) n from dhalao_history where dhalao_id=$1',[h.id]),1)})
 await test('DB27','Null sensor level rejected',async()=>{const h=await dhalao('null level');await assert.rejects(level(h,null),/check constraint/)})
 await test('DB28','Driver cannot mark arrival from over 50m away',async()=>{const {a,d}=await dispatch();await role(d.auth_user_id);await respond(a,true);if(mode!=='hardened'){await q("update assignments set status='arrived' where id=$1",[a.id]);eq((await assignment(a.id)).status,'accepted')}else eq((await one("select mark_assignment_arrived($1,28.8,77.2) r",[a.id])).r.success,false)})
 await test('SEC14','Driver cannot tamper own status/count via table update',async()=>{const d=await dbdriver('d');await role(d.auth_user_id);const rows=await q("update drivers set monthly_completed_jobs=999 where id=$1 returning id",[d.id]);eq(rows.length,0)})
 await test('SEC15','Driver cannot write foreign storage path',async()=>{const a=await dbdriver('a'),b=await dbdriver('b'),h=await dhalao('h');const x=await one("insert into assignments(driver_id,dhalao_id,status) values($1,$2,'arrived') returning *",[b.id,h.id]);await role(a.auth_user_id);await assert.rejects(q("insert into storage.objects(bucket_id,name) values('collection-proofs',$1)",[x.id+'/fake.jpg']),/row-level security|permission denied/)})
 await test('SEC16','Trusted sensor can update fill and trigger assignment',async()=>{const d=await dbdriver('d'),h=await dhalao('h');await role(randomUUID());await q("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'authenticated',app_metadata:{role:'sensor'}})]);eq((await q('update dhalaos set fill_level=80 where id=$1 returning id',[h.id])).length,1);await admin();eq((await pending(h)).driver_id,d.id)})
 await test('SEC17','Non-officer cannot self-approve an application',async()=>{const uid=randomUUID(),email=uid+'@example.test';await q("insert into auth.users(id,email) values($1,$2)",[uid,email]);const app=await one("insert into driver_applications(full_name,email,phone,licence_number) values('Synthetic',$1,'9999999999','test-licence') returning id",[email]);await role(uid);const result=(await one("select approve_driver_application($1,$2,'ABC','fake') r",[app.id,uid])).r;eq(result.success,false)})
 await test('SEC18','Trusted officer can approve matching Auth user exactly once',async()=>{const uid=randomUUID(),email=uid+'@example.test';await q("insert into auth.users(id,email) values($1,$2)",[uid,email]);const app=await one("insert into driver_applications(full_name,email,phone,licence_number) values('Synthetic',$1,'9999999999','test-licence') returning id",[email]);await role(randomUUID());await q("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'authenticated',app_metadata:{role:'officer'}})]);const r=(await one("select approve_driver_application($1,$2,'ABC','ignored') r",[app.id,uid])).r;eq(r.success,true);eq((await one("select approve_driver_application($1,$2,'ABC','ignored') r",[app.id,uid])).r.success,false);await admin();eq(await count('select count(*) n from drivers where auth_user_id=$1',[uid]),1)})
 await test('SEC19','Unauthenticated applicant can submit pending registration; cannot read submitted PII',async()=>{const email=randomUUID()+'@example.test';await role(null,'anon');await q("insert into driver_applications(full_name,email,phone,licence_number) values('Synthetic',$1,'9999999999','test-licence')",[email]);eq(await count('select count(*) n from driver_applications where email=$1',[email]),0);await admin();eq(await count("select count(*) n from driver_applications where email=$1 and application_status='pending'",[email]),1)})
 await test('SEC20','User-editable officer metadata does not confer approval permission',async()=>{const uid=randomUUID(),email=uid+'@example.test';await q("insert into auth.users(id,email) values($1,$2)",[uid,email]);const app=await one("insert into driver_applications(full_name,email,phone,licence_number) values('Synthetic',$1,'9999999999','test-licence') returning id",[email]);await role(uid);await q("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'authenticated',user_metadata:{role:'officer'}})]);eq((await one("select approve_driver_application($1,$2,'ABC','fake') r",[app.id,uid])).r.success,false)})
 // Separate concurrent transactions on a fresh isolated DB; no production access.
 const d1=await dbdriver('concurrent1'),d2=await dbdriver('concurrent2',28.61,77.2),h1=await dhalao('concurrent h1'),h2=await dhalao('concurrent h2')
 const c1=pg.getPgClient(),c2=pg.getPgClient();await Promise.all([c1.connect(),c2.connect()])
 try{
  await Promise.all([q('set statement_timeout=5000',[],c1),q('set statement_timeout=5000',[],c2)])
  const steps=await Promise.allSettled([level(h1,80,c1),level(h2,80,c2)])
  const n=await count("select count(*) n from assignments where dhalao_id in ($1,$2) and status='pending'",[h1.id,h2.id])
  const duplicate=await count("select count(*) n from (select driver_id from assignments where dhalao_id in ($1,$2) and status='pending' group by driver_id having count(*)>1) x",[h1.id,h2.id])
  const pass=steps.every(x=>x.status==='fulfilled')&&n===2&&duplicate===0
  results.push({id:'CON01',name:'Simultaneous threshold crossings with two DB connections',status:pass?'PASS':'FAIL',actual:{pending:n,duplicate,statements:steps.map(x=>x.status==='fulfilled'?'fulfilled':x.reason.message)}})
  console.log(pass?'PASS':'FAIL','CON01',JSON.stringify(results.at(-1).actual))
  const race=await pending(h1)
  if(race){
   const racer=await driver(race.driver_id)
   await q("update notifications set expires_at=now()-interval '1 second' where id=$1",[race.notification_id])
   await q("update assignments set assigned_at=now()-interval '6 minutes' where id=$1",[race.id])
   await q('begin',[],c1);await role(racer.auth_user_id,'authenticated',c1)
   const response=mode==='baseline'?q("update assignments set status='accepted',accepted_at=now() where id=$1 and status='pending' returning id",[race.id],c1):q("select respond_to_assignment($1,$2,true) r",[race.id,race.notification_id],c1)
   const timer=async()=>{try{const rows=await response;await q('commit',[],c1);return rows}catch(e){await q('rollback',[],c1);throw e}}
   const r=await Promise.allSettled([timer(),q('select check_expired_assignments()',[],c2)])
   const a=await assignment(race.id)
   const ok=r.every(x=>x.status==='fulfilled')&&a.status==='expired'
   results.push({id:'CON02',name:'Expired acceptance vs cron on separate connections',status:ok?'PASS':'FAIL',actual:{status:a.status,outcomes:r.map(x=>x.status)}});console.log(ok?'PASS':'FAIL','CON02',a.status)
  }
 }finally{await Promise.all([c1.end(),c2.end()])}
}finally{if(c)await c.end();await pg.stop();await writeFile('/tmp/suds-audit-'+mode+'-results.json',JSON.stringify(results,null,2));console.log(mode,results.length,'tests',results.filter(x=>x.status==='PASS').length,'passed',results.filter(x=>x.status==='FAIL').length,'failed')}

if(mode==='hardened'&&(results.length!==50||results.some(r=>r.status!=='PASS')))process.exitCode=1
