// Browser audit against the real isolated PostgreSQL candidate.
// Auth and Storage HTTP transport below are LOCAL TEST ADAPTERS (not Supabase
// Auth/Storage servers); Realtime transport is deliberately disconnected.
// All row reads/writes and RPCs use real PostgreSQL RLS with synthetic claims.
import EmbeddedPostgres from 'embedded-postgres'
import puppeteer from 'puppeteer'
import {createServer} from 'node:http'
import {readFile,writeFile,mkdtemp} from 'node:fs/promises'
import {join,resolve,extname} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

const origin='http://127.0.0.1:4188'
const dir=await mkdtemp(join(tmpdir(),'suds-ui-audit-'))
const pg=new EmbeddedPostgres({databaseDir:join(dir,'pg'),port:55433,user:'postgres',password:randomUUID(),persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-k',''],onLog:()=>{},onError:()=>{}})
const results=[], accounts=new Map(),tokens=new Map(),objects=new Map(),signed=new Map()
let admin,browser,server,localNetworkBlocked=false
const reqLog=[]
const dist=resolve(process.cwd(),'dist')
const q=async(sql,params=[],client=admin)=>(await client.query(sql,params)).rows
const one=async(sql,params=[],client=admin)=>(await q(sql,params,client))[0]
function response(res,status,body,headers={}){
 res.writeHead(status,{'content-type':'application/json',...headers})
 res.end(body===undefined?'':JSON.stringify(body))
}
const jsonBody=async req=>{const chunks=[];for await(const ch of req)chunks.push(ch);return JSON.parse(Buffer.concat(chunks).toString()||'{}')}
const bytesBody=async req=>{const chunks=[];for await(const ch of req)chunks.push(ch);return Buffer.concat(chunks)}
function userSession(user){
 const header=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')
 const payload=Buffer.from(JSON.stringify({sub:user.id,role:'authenticated',aud:'authenticated',email:user.email,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')
 const token=header+'.'+payload+'.local-test-signature'
 tokens.set(token,user)
 return {access_token:token,refresh_token:'local-refresh-'+user.id,token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}
}
async function withRole(user,fn){
 const c=pg.getPgClient();await c.connect()
 try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[user?.id||'']);await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:user?'authenticated':'anon',sub:user?.id})]);await c.query(user?'set local role authenticated':'set local role anon');const data=await fn(c);await c.query('commit');return data}
 catch(error){await c.query('rollback');throw error}finally{await c.end()}
}
const tables=['drivers','assignments','notifications','dhalaos','collection_proofs','driver_monthly_stats','automation_logs']
const columns=new Set(['id','driver_id','auth_user_id','status','assigned_at','accepted_at','completed_at','created_at','expires_at','year','month','dhalao_id'])
function getFilter(u,table){
 const vals=[],conds=[]
 const bind=v=>{vals.push(v);return '$'+vals.length}
 for(const [field,value] of u.searchParams){
  if(['select','order','limit','offset'].includes(field))continue
  if(field==='assignments.status'&&table==='notifications'){conds.push("a.status="+bind(value.slice(3)));continue}
  if(!columns.has(field))throw new Error('Unsupported test filter '+field)
  const dot=value.indexOf('.'),op=value.slice(0,dot),v=value.slice(dot+1)
  if(op==='in'){conds.push('t.'+field+' IN ('+v.slice(1,-1).split(',').map(bind).join(',')+')');continue}
  const opMap={eq:'=',neq:'<>',gte:'>=',gt:'>',lte:'<=',lt:'<'}
  if(!opMap[op])throw new Error('Unknown operation')
  conds.push('t.'+field+opMap[op]+bind(v))
 }
 const where=conds.length?' WHERE '+conds.join(' AND '):''
 return {where,vals}
}
function orderLimit(u){const order=u.searchParams.get('order'),limit=u.searchParams.get('limit');let s='';if(order){const parts=order.split(',').map(x=>{const [f,d]=x.split('.');if(!columns.has(f))throw new Error('Unknown order');return 't.'+f+(d==='desc'?' DESC':' ASC')});s+=' ORDER BY '+parts.join(',')}if(limit)s+=' LIMIT '+Math.min(1000,Math.max(0,Number(limit)));return s}
const rpcArgs={respond_to_assignment:['p_assignment_id','p_notification_id','p_accept'],record_driver_location:['p_driver_id','p_latitude','p_longitude'],set_driver_availability:['p_driver_id','p_mode'],mark_assignment_arrived:['p_assignment_id','p_latitude','p_longitude'],complete_collection:['p_assignment_id','p_driver_id','p_dhalao_id','p_proof_id']}
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.ico':'image/x-icon'}
async function http(req,res){
 const u=new URL(req.url,origin),path=u.pathname
 const user=tokens.get(req.headers.authorization?.replace(/^Bearer /,''))
 try{
  if(path.startsWith('/auth/v1/')){
   reqLog.push(path)
   if(path==='/auth/v1/token'){
    const body=await jsonBody(req),account=accounts.get(body.email)
    if(!account||body.password!=='local-test-password')return response(res,400,{error_code:'invalid_credentials',msg:'Invalid login credentials'})
    return response(res,200,userSession(account.user))
   }
   if(path==='/auth/v1/user')return response(res,user?200:401,user||{msg:'Not authenticated'})
   if(path==='/auth/v1/logout')return response(res,204)
   return response(res,404,{msg:'Unsupported local auth endpoint'})
  }
  if(path.startsWith('/rest/v1/')){
   const endpoint=path.slice('/rest/v1/'.length);reqLog.push(endpoint)
   if(endpoint.startsWith('rpc/')){
    const name=endpoint.slice(4),args=rpcArgs[name];if(!args)throw new Error('Unsupported RPC '+name)
    const body=await jsonBody(req)
    const result=await withRole(user,async c=>(await one('select '+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') r',args.map(a=>body[a]??null),c)).r)
    return response(res,200,result)
   }
   if(!tables.includes(endpoint))throw new Error('Unsupported table '+endpoint)
   if(req.method==='POST'){
    const body=await jsonBody(req)
    const allowed={automation_logs:['assignment_id','driver_id','notification_id','status','dhalao_name','fill_level','distance_km'],collection_proofs:['assignment_id','driver_id','dhalao_id','photo_url','latitude','longitude','distance_from_dhalao','verification_status']}
    if(!allowed[endpoint])throw new Error('Unsupported insert')
    const keys=Object.keys(body).filter(k=>allowed[endpoint].includes(k))
    const row=await withRole(user,c=>one('insert into '+endpoint+'('+keys.join(',')+') values('+keys.map((_,i)=>'$'+(i+1)).join(',')+') returning *',keys.map(k=>body[k]),c))
    return response(res,201,req.headers.accept?.includes('vnd.pgrst.object')?row:[row])
   }
   const {where,vals}=getFilter(u,endpoint)
   const joinSQL=endpoint==='notifications'?' JOIN assignments a ON a.id=t.assignment_id':''
   let projection='to_jsonb(t)'
   if(endpoint==='assignments')projection+=" || jsonb_build_object('dhalaos',(select to_jsonb(h) from dhalaos h where h.id=t.dhalao_id),'collection_proofs',coalesce((select jsonb_agg(p) from collection_proofs p where p.assignment_id=t.id),'[]'::jsonb))"
   if(endpoint==='notifications')projection+=" || jsonb_build_object('assignments',to_jsonb(a)||jsonb_build_object('dhalaos',(select to_jsonb(h) from dhalaos h where h.id=a.dhalao_id)))"
   const rows=await withRole(user,c=>q('select '+projection+' r from '+endpoint+' t'+joinSQL+where+orderLimit(u),vals,c))
   const items=rows.map(x=>x.r)
   const headers={'content-range':items.length?'0-'+(items.length-1)+'/'+items.length:'*/0'}
   if(req.method==='HEAD')return response(res,200,undefined,headers)
   if(req.headers.accept?.includes('vnd.pgrst.object'))return items.length===1?response(res,200,items[0],headers):response(res,406,{code:'PGRST116',message:'No single row'})
   return response(res,200,items,headers)
  }
  if(path.startsWith('/storage/v1/object/')){
   const name=decodeURIComponent(path.slice('/storage/v1/object/'.length))
   if(name.startsWith('sign/collection-proofs/')){
    const p=name.slice('sign/collection-proofs/'.length)
    if(req.method==='GET'){
     if(signed.get(u.searchParams.get('token'))!==p||!objects.has(p))return response(res,403,{message:'Invalid local signed URL'})
     res.writeHead(200,{'content-type':'image/jpeg'});res.end(objects.get(p));return
    }
    const row=await withRole(user,c=>one("select id from storage.objects where bucket_id='collection-proofs' and name=$1",[p],c))
    if(!row)return response(res,403,{message:'Unauthorized'})
    const token=randomUUID();signed.set(token,p)
    return response(res,200,{signedURL:'/object/sign/collection-proofs/'+p+'?token='+token})
   }
   if(req.method==='POST'&&name.startsWith('collection-proofs/')){
    const p=name.slice('collection-proofs/'.length);let bytes=await bytesBody(req)
    const start=bytes.indexOf(Buffer.from([0xff,0xd8,0xff])),end=bytes.lastIndexOf(Buffer.from([0xff,0xd9]))
    if(start>=0&&end>start)bytes=bytes.subarray(start,end+2)
    else throw new Error('Local storage adapter expected JPEG bytes')
    await withRole(user,c=>q("insert into storage.objects(bucket_id,name) values('collection-proofs',$1)",[p],c));objects.set(p,bytes)
    return response(res,200,{Key:name,Id:randomUUID()})
   }
  }
  if(path.startsWith('/realtime/'))return response(res,503,{message:'Realtime transport intentionally disconnected in local audit'})
  const candidate=resolve(dist,'.'+path)
  let file=candidate.startsWith(dist+'/')?candidate:join(dist,'index.html')
  let bytes
  try{bytes=await readFile(file)}catch{file=join(dist,'index.html');bytes=await readFile(file)}
  res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream','cache-control':'no-store'});res.end(bytes)
 }catch(error){console.log('API ERROR',path,error.message);response(res,400,{code:error.code||'local_test',message:error.message})}
}
const waitText=async(page,text,timeout=24000)=>page.waitForFunction(t=>document.body.innerText.includes(t),{timeout},text)
const clickText=async(page,text)=>{await page.waitForFunction(t=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim().toLowerCase()===t.toLowerCase()&&!b.disabled),{timeout:12000},text);await page.evaluate(t=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim().toLowerCase()===t.toLowerCase()&&!b.disabled).click(),text)}
const waitDb=async(fn,timeout=20000)=>{const start=Date.now();while(Date.now()-start<timeout){if(await fn())return;await new Promise(r=>setTimeout(r,250))}throw new Error('Database state did not converge')}
const test=async(id,name,fn)=>{try{await fn();results.push({id,name,status:'PASS'});console.log('PASS',id,name)}catch(error){results.push({id,name,status:'FAIL',actual:error.message});console.log('FAIL',id,name,error.message)}}
async function makeAccount(name,driver=true,lat=28.6){
 const id=randomUUID(),email=id+'@example.test'
 const user={id,email,aud:'authenticated',role:'authenticated',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:new Date().toISOString(),email_confirmed_at:new Date().toISOString(),identities:[]}
 accounts.set(email,{user})
 let d=null
 if(driver)d=await one("insert into drivers(name,email,auth_user_id,status,availability_mode,latitude,longitude,is_available) values($1,$2,$3,'available','available',$4,77.2,true) returning *",[name,email,id,lat])
 return{user,driver:d}
}
async function login(page,account,password='local-test-password'){
 await page.goto(origin+'/login')
 await page.type('input[type=email]',account.user.email)
 await page.type('input[aria-label=Password]',password)
 await page.click('button[type=submit]')
}
async function makePage(){
 const context=await browser.createBrowserContext();await context.overridePermissions(origin,['geolocation'])
 const p=await context.newPage()
 await p.setViewport({width:390,height:844});await p.setGeolocation({latitude:28.6,longitude:77.2,accuracy:5})
 await p.setRequestInterception(true)
 p.on('request',r=>{if(localNetworkBlocked&&r.url().startsWith(origin)&&/\/(rest|auth|storage)\/v1\//.test(r.url()))return r.abort('internetdisconnected');if(r.url().startsWith(origin)||r.url().startsWith('data:')||r.url().startsWith('blob:'))r.continue();else r.abort()})
 p.on('pageerror',e=>console.log('PAGE ERROR',e.message))
 return p
}
try{
 await pg.initialise();await pg.start();admin=pg.getPgClient();await admin.connect()
 await q(await readFile(new URL('./baseline.sql',import.meta.url),'utf8'));await q(await readFile(new URL('../../src/database/phase22_workflow_integrity.sql',import.meta.url),'utf8'));await q(await readFile(new URL('../../src/database/phase23_audit_integrity_security.sql',import.meta.url),'utf8'))
 const a=await makeAccount('Alice Audit'),b=await makeAccount('Bob Audit',true,28.61),unapproved=await makeAccount('Unapproved',false)
 const h=await one("insert into dhalaos(dhalao_name,latitude,longitude,fill_level,status) values('Audit Dhalao',28.6,77.2,0,'available') returning *")
 server=createServer((req,res)=>void http(req,res));await new Promise(r=>server.listen(4188,'127.0.0.1',r))
 browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH||puppeteer.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-setuid-sandbox']})
 const p=await makePage()
 await test('UI01','Direct protected route redirects unauthenticated visitor to login',async()=>{await p.goto(origin+'/home');await p.waitForFunction(()=>location.pathname==='/login');assert.ok(await p.$('input[type=email]'))})
 await test('UI02','Required login fields prevent empty submission',async()=>{const before=reqLog.filter(x=>x==='/auth/v1/token').length;await p.click('button[type=submit]');assert.equal(await p.$eval('form',f=>f.checkValidity()),false);assert.equal(reqLog.filter(x=>x==='/auth/v1/token').length,before)})
 await test('UI03','Password visibility toggles and bad credentials are rejected',async()=>{await p.click('button[aria-label="Show password"]');assert.equal(await p.$eval('input[aria-label=Password]',x=>x.type),'text');await p.click('button[aria-label="Hide password"]');await login(p,a,'wrong');await waitText(p,'Invalid email or password',10000)})
 await test('UI04','Valid synthetic driver logs in and refresh restores session',async()=>{await login(p,a);await waitText(p,'Alice',10000);await p.reload();await waitText(p,'Alice',10000)})
 await test('UI05','Unapproved account has access-denied screen',async()=>{const other=await makePage();try{await login(other,unapproved);await waitText(other,'Access Denied',10000)}finally{await other.close()}})
 await test('UI06','Availability buttons persist Offline then Available in PostgreSQL',async()=>{await clickText(p,'🔴Offline');await waitDb(async()=> (await one('select availability_mode from drivers where id=$1',[a.driver.id])).availability_mode==='offline');await clickText(p,'🟢Available');await waitDb(async()=> (await one('select availability_mode from drivers where id=$1',[a.driver.id])).availability_mode==='available')})
 await test('UI07','Threshold creates notification; polling recovers without Realtime',async()=>{await q('update dhalaos set fill_level=80 where id=$1',[h.id]);await waitText(p,'Audit Dhalao',25000);assert.ok(await p.$('button[aria-label="Close assignment popup"]'))})
 await test('UI08','Close popup and reopen via Home pending assignment CTA',async()=>{await p.click('button[aria-label="Close assignment popup"]');await clickText(p,'View Pending Assignment');assert.ok(await p.$('button[aria-label="Close assignment popup"]'))})
 await test('UI09','Accept button persists accepted and navigates to active trip',async()=>{await clickText(p,'Accept');await p.waitForFunction(()=>location.pathname==='/active-trip',{timeout:15000});await waitDb(async()=>!!await one("select id from assignments where driver_id=$1 and status='accepted'",[a.driver.id]))})
 await test('UI10','Far GPS prevents arrival, nearby permits arrival',async()=>{await p.evaluate(()=>{window.open=(url)=>{window.__auditNavigation=url;return null}});await p.setGeolocation({latitude:28.8,longitude:77.2,accuracy:5});await new Promise(r=>setTimeout(r,900));await clickText(p,'Open Navigation');assert.ok((await p.evaluate(()=>window.__auditNavigation)).includes('maps.google.com'));await clickText(p,'ARRIVED AT DHALAO');await waitText(p,'You are not at the assigned Dhalao',8000);await p.setGeolocation({latitude:28.6,longitude:77.2,accuracy:5});await new Promise(r=>setTimeout(r,900));await clickText(p,'ARRIVED AT DHALAO');await waitDb(async()=>!!await one("select id from assignments where driver_id=$1 and status='arrived'",[a.driver.id]));await p.waitForSelector('input[type=file]',{timeout:10000})})
 await test('UI11','Invalid file is rejected; image uploads and proof row persists',async()=>{const bad=join(dir,'bad.txt');await writeFile(bad,'not an image');let el=await p.$('input[type=file]');await el.uploadFile(bad);await waitText(p,'Choose a JPEG, PNG or WebP photo.',8000);const img=join(dir,'proof.png');await writeFile(img,Buffer.from(await p.evaluate(()=>{const c=document.createElement('canvas');c.width=20;c.height=20;c.getContext('2d').fillRect(0,0,20,20);return c.toDataURL('image/png').split(',')[1]}),'base64'));el=await p.$('input[type=file]');await el.uploadFile(img);await waitText(p,'Photo Uploaded Successfully',15000);await p.waitForFunction(()=>{const img=document.querySelector('img[alt=Proof]');return img?.complete&&img.naturalWidth>0},{timeout:10000});await waitDb(async()=>!!await one('select id from collection_proofs where driver_id=$1',[a.driver.id]))})
 await test('UI12','Completion button resets dhalao, marks completed and restores availability',async()=>{await clickText(p,'COLLECTION COMPLETED');await waitDb(async()=> (await one('select fill_level from dhalaos where id=$1',[h.id])).fill_level===0);assert.equal((await one('select availability_mode from drivers where id=$1',[a.driver.id])).availability_mode,'available');assert.ok(await one("select id from assignments where driver_id=$1 and status='completed'",[a.driver.id]))})
 await test('UI13','History displays completed trip and performance count',async()=>{await p.goto(origin+'/history');try{await waitText(p,'Audit Dhalao',15000)}catch(e){throw new Error('History: '+await p.evaluate(()=>document.body.innerText))};await p.goto(origin+'/performance');try{await p.waitForFunction(()=>/tasks completed this month/i.test(document.body.innerText),{timeout:15000});await p.waitForFunction(()=>/1\s*Tasks/i.test(document.body.innerText),{timeout:10000})}catch(e){throw new Error('Performance: '+await p.evaluate(()=>document.body.innerText))}})
 await test('UI15','Network disconnection and reconnect recover a newly assigned notification',async()=>{await p.goto(origin+'/home');await waitText(p,'Alice',15000);assert.equal(await p.$('button[aria-label="Close assignment popup"]'),null);localNetworkBlocked=true;await p.setOfflineMode(true);try{await q('update dhalaos set fill_level=80 where id=$1',[h.id]);await waitDb(async()=>!!await one("select id from assignments where driver_id=$1 and status='pending'",[a.driver.id]));await new Promise(r=>setTimeout(r,1000));assert.equal(await p.evaluate(()=>navigator.onLine),false);assert.equal(await p.$('button[aria-label="Close assignment popup"]'),null)}finally{localNetworkBlocked=false;await p.setOfflineMode(false)}await waitText(p,'Audit Dhalao',25000);assert.ok(await p.$('button[aria-label="Close assignment popup"]'))})
 await test('UI16','Reject in Home popup persists rejected status and assigns next driver',async()=>{await clickText(p,'Reject');await waitDb(async()=>!!await one("select id from assignments where driver_id=$1 and status='rejected'",[a.driver.id]));await waitDb(async()=>!!await one("select id from assignments where driver_id=$1 and status='pending'",[b.driver.id]))})
 await test('UI14','Logout ends synthetic session and protected route denies access',async()=>{await p.goto(origin+'/profile');await waitText(p,'Alice Audit',15000);await clickText(p,'Logout');await p.waitForFunction(()=>location.pathname==='/login',{timeout:10000});await p.goto(origin+'/history');await p.waitForFunction(()=>location.pathname==='/login',{timeout:10000})})
}catch(error){console.log('HARNESS ERROR',error.stack);results.push({id:'HARNESS',name:'Browser test environment',status:'FAIL',actual:error.message})}
finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));if(admin)await admin.end();await pg.stop();await writeFile('/tmp/suds-browser-results.json',JSON.stringify(results,null,2));console.log('BROWSER',results.length,results.filter(x=>x.status==='PASS').length,'PASS',results.filter(x=>x.status==='FAIL').length,'FAIL')}

if(results.length!==16||results.some(r=>r.status!=='PASS'))process.exitCode=1
