import { getDemoDriver, distanceKm } from '../utils/demoWorkflow.js'

const now = () => new Date().toISOString()
const ok = data => ({ data, error: null })
const fail = message => ({ data: null, error: { message, status: 400 } })
const live = ['pending', 'accepted', 'arrived']
const clone = value => structuredClone(value)

// A local, synthetic implementation of the small Supabase API surface used by
// the driver screens. No requests, production credentials or real records.
export function createDemoClient({ expiryMs = 120000 } = {}) {
  let seq = 0, session = null
  const id = () => 'demo-' + (++seq)
  const listeners = new Set(), channels = new Set(), gps = new Set(), files = new Map()
  const site = { id: 'demo-site', dhalao_name: 'Demo Dhalao – Green Park', address: 'Green Park, New Delhi (sample location)', latitude: 28.558, longitude: 77.203, fill_level: 65 }
  const drivers = ['a','b'].map((key,i) => ({
    id: 'demo-driver-' + key, auth_user_id: 'demo-user-' + key,
    name: i === 0 ? 'Aarav Kumar' : 'Ravi Sharma',
    email: 'demo.driver' + (i+1) + '@example.test',
    status: 'available', availability_mode: 'available',
    latitude: site.latitude + (i+1)*0.004, longitude: site.longitude,
    monthly_completed_jobs: 0,
  }))
  const tables = { drivers, dhalaos:[site], assignments:[], notifications:[], collection_proofs:[], driver_monthly_stats:[], driver_locations:[], automation_logs:[] }
  let excluded = new Set()
  const current = () => drivers.find(d => d.auth_user_id === session?.user.id)
  const emit = (table, row, eventType) => {
    const payload = { new: clone(row), eventType }
    queueMicrotask(() => {
      for (const c of channels) for (const [filter, cb] of c.handlers) {
        const [field, value] = (filter.filter || '').split('=eq.')
        if (filter.table === table && (filter.event === '*' || filter.event === eventType) &&
          (!field || String(payload.new[field]) === value)) cb(payload)
      }
    })
  }
  const patch = (table, row, values) => { Object.assign(row, values); emit(table,row,'UPDATE') }
  const insert = (table, values) => {
    const row = { id:id(), created_at:now(), ...values }
    tables[table].push(row); emit(table,row,'INSERT'); return row
  }
  const expire = a => {
    if (a.status !== 'pending') return
    patch('assignments',a,{status:'expired'})
    const n = tables.notifications.find(n=>n.assignment_id===a.id)
    if (n) patch('notifications',n,{status:'expired'})
    excluded.add(a.driver_id); dispatch()
  }
  function dispatch() {
    if (site.fill_level < 80 || tables.assignments.some(a=>live.includes(a.status))) return
    const distance = d => distanceKm({lat:d.latitude,lon:d.longitude},{lat:site.latitude,lon:site.longitude})
    const d = drivers.filter(d=>d.availability_mode==='available' && !excluded.has(d.id)).sort((a,b)=>distance(a)-distance(b))[0]
    if (!d) return
    const a = insert('assignments',{driver_id:d.id,dhalao_id:site.id,status:'pending',assigned_at:now(),distance_km:distance(d)})
    const n = insert('notifications',{driver_id:d.id,assignment_id:a.id,status:'pending',is_read:false,expires_at:new Date(Date.now()+expiryMs).toISOString()})
    a.notification_id=n.id
    const timer = setTimeout(()=>expire(a),expiryMs)
    timer.unref?.()
    return a
  }
  function enrich(table,row) {
    if (table==='assignments') return {...row,dhalaos:site,collection_proofs:tables.collection_proofs.filter(p=>p.assignment_id===row.id)}
    if (table==='notifications') return {...row,assignments:enrich('assignments',tables.assignments.find(a=>a.id===row.assignment_id))}
    return row
  }
  const visible = (table,row) => table==='dhalaos' || (table==='drivers' ? row.id===current()?.id : row.driver_id===current()?.id)
  function query(table) {
    let op='select', values, filters=[], orders=[], count, cardinality, returning=false
    const read = row => enrich(table,row)
    const field = (row,k) => k.split('.').reduce((v,key)=>v?.[key],read(row))
    const q = {
      select(){returning=true;return q},
      update(v){op='update';values=v;return q},
      insert(v){op='insert';values=v;return q},
      upsert(v){op='upsert';values=v;return q},
      eq(k,v){filters.push(r=>field(r,k)===v);return q},
      neq(k,v){filters.push(r=>field(r,k)!==v);return q},
      gt(k,v){filters.push(r=>field(r,k)>v);return q},
      gte(k,v){filters.push(r=>field(r,k)>=v);return q},
      in(k,v){filters.push(r=>v.includes(field(r,k)));return q},
      order(k,o={}){orders.push([k,o.ascending!==false]);return q},
      limit(v){count=v;return q},
      single(){cardinality='single';return q},
      maybeSingle(){cardinality='maybe';return q},
      then(resolve,reject){return Promise.resolve().then(()=>{
        if (!session || !tables[table]) return fail('Demo session or table unavailable')
        let rows=tables[table].filter(r=>visible(table,r)&&filters.every(f=>f(r)))
        if(op==='insert'||op==='upsert'){
          if(!['collection_proofs','automation_logs','driver_locations'].includes(table)||values.driver_id!==current().id)return fail('Demo access denied')
          if(table==='collection_proofs' && (!tables.assignments.some(a=>a.id===values.assignment_id&&a.driver_id===current().id&&a.status==='arrived')||!values.photo_url||!Array.from(files.values()).includes(values.photo_url)))return fail('Arrive and attach proof first')
          const old=op==='upsert'&&rows.find(r=>r.driver_id===values.driver_id)
          if(old){patch(table,old,values);rows=[old]}else rows=[insert(table,values)]
        } else if(op==='update'){
          if(!['assignments','notifications','drivers'].includes(table))return fail('Demo update not supported')
          for(const r of rows){
            if(table==='assignments' && ((values.status==='accepted' && (r.status!=='pending'||current().availability_mode!=='available'))||(values.status==='arrived'&&(r.status!=='accepted'||distanceKm({lat:current().latitude,lon:current().longitude},{lat:site.latitude,lon:site.longitude})>0.05))))return fail('Invalid demo assignment transition')
            patch(table,r,values)
          }
        }
        if(op!=='select'&&!returning)return ok(null)
        rows=rows.map(read)
        if(orders.length)rows.sort((a,b)=>{for(const [k,asc] of orders){if(a[k]!==b[k])return (a[k]>b[k]?1:-1)*(asc?1:-1)}return 0})
        if(count!=null)rows=rows.slice(0,count)
        if(cardinality==='single'&&rows.length!==1)return {data:null,error:{code:'PGRST116',message:'Expected one row'}}
        return ok(clone(cardinality?rows[0]??null:rows))
      }).then(resolve,reject)}
    }
    return q
  }
  const changeSession = (next,event) => {session=next;for(const cb of listeners)cb(event,session)}
  const client = {
    auth:{
      onAuthStateChange(cb){listeners.add(cb);return {data:{subscription:{unsubscribe:()=>listeners.delete(cb)}}}},
      async getSession(){return ok({session})},
      async signInWithPassword({email,password}){
        const key=getDemoDriver(email,password)
        if(!key)return fail('Invalid demo credentials')
        const d=drivers.find(d=>d.id==='demo-driver-'+key)
        changeSession({user:{id:d.auth_user_id,email:d.email}},'SIGNED_IN');return ok({session})
      },
      async signOut(){changeSession(null,'SIGNED_OUT');return ok(null)}
    },
    from:query,
    channel(){const c={handlers:[],on(_event,filter,cb){c.handlers.push([filter,cb]);return c},subscribe(cb){channels.add(c);queueMicrotask(()=>{if(channels.has(c))cb?.('SUBSCRIBED')});return c}};return c},
    removeChannel(c){channels.delete(c);return Promise.resolve('ok')},
    storage:{from(){return{
      async upload(path,file){if(!current()||!tables.assignments.some(a=>a.driver_id===current().id&&a.status==='arrived'&&path.startsWith(a.id+'/')))return fail('Demo upload access denied');files.set(path,URL.createObjectURL(file));return ok({path})},
      getPublicUrl(path){return {data:{publicUrl:files.get(path)}}}
    }}},
    async rpc(name,p){
      const d=current()
      if(!d)return fail('Demo login required')
      if(p.p_driver_id&&p.p_driver_id!==d.id)return fail('Demo access denied')
      if(name==='set_driver_availability'||name==='handle_driver_offline'){
        const mode=name==='handle_driver_offline'?'offline':p.p_mode
        if(d.availability_mode==='busy'||!['available','offline'].includes(mode))return fail('Availability locked')
        patch('drivers',d,{status:mode,availability_mode:mode})
        if(mode==='offline'){
          for(const a of tables.assignments.filter(a=>a.driver_id===d.id&&a.status==='pending')){
            patch('assignments',a,{status:'cancelled'});const n=tables.notifications.find(n=>n.assignment_id===a.id);if(n)patch('notifications',n,{status:'cancelled'});excluded.add(d.id)
          }
        }
        dispatch();return ok({success:true})
      }
      const a=tables.assignments.find(a=>a.id===p.p_assignment_id&&a.driver_id===d.id)
      if(!a)return fail('Assignment not found')
      if(name==='assignNextNearestDriver'){
        if(!['rejected','expired','cancelled'].includes(a.status))return fail('Assignment is still active')
        excluded.add(a.driver_id);dispatch();return ok({success:true})
      }
      if(name==='complete_collection'){
        const proof=tables.collection_proofs.find(pf=>pf.id===p.p_proof_id&&pf.assignment_id===a.id&&pf.driver_id===d.id)
        if(a.status!=='arrived'||p.p_dhalao_id!==site.id||!proof)return fail('Arrival and proof required')
        patch('assignments',a,{status:'completed',completed_at:now()})
        patch('dhalaos',site,{fill_level:0,last_emptied:now()})
        patch('collection_proofs',proof,{verification_status:'verified'})
        patch('drivers',d,{status:'available',availability_mode:'available',monthly_completed_jobs:d.monthly_completed_jobs+1})
        const date=new Date(), year=date.getFullYear(), month=date.getMonth()+1
        const stats=tables.driver_monthly_stats.find(s=>s.driver_id===d.id&&s.year===year&&s.month===month)
        if(stats)patch('driver_monthly_stats',stats,{completed_jobs:d.monthly_completed_jobs})
        else insert('driver_monthly_stats',{driver_id:d.id,year,month,completed_jobs:d.monthly_completed_jobs, badge:"Demo", acceptance_rate:100, rejected_jobs:0, expired_jobs:0, base_salary:0, monthly_bonus:0, total_salary:0})
        excluded=new Set();return ok({success:true})
      }
      return fail('Unsupported demo operation')
    },
    simulateFill(){
      if(tables.assignments.some(a=>live.includes(a.status)))return 'A demo request is already active. Finish it or switch drivers.'
      excluded=new Set();patch('dhalaos',site,{fill_level:80})
      const assignment=dispatch()
      return assignment ? 'Request sent to '+drivers.find(d=>d.id===assignment.driver_id).name+'.' : 'No available demo driver.'
    },
    expireCurrent(){const a=tables.assignments.find(a=>a.driver_id===current()?.id&&a.status==='pending');if(a)expire(a)},
    position(){const d=current();return d?{latitude:d.latitude,longitude:d.longitude,accuracy:5}:null},
    subscribePosition(cb){gps.add(cb);cb(client.position());return ()=>gps.delete(cb)},
    travel(){const d=current();if(!d||!tables.assignments.some(a=>a.driver_id===d.id&&a.status==='accepted'))return;patch('drivers',d,{latitude:site.latitude,longitude:site.longitude});for(const cb of gps)cb(client.position())}
  }
  return client
}
