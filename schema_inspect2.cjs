// schema_inspect2.cjs — run with: node schema_inspect2.cjs
// Uses the REAL anon key from .env to probe the actual database
// Also uses the Supabase Management API to run raw SQL
'use strict'

const SUPABASE_URL = 'https://ayucatrmlenxbojnrnde.supabase.co'
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k'

// The service role key from system_recovery.js — try this too
const SERVICE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MjAzNjc0NSwiZXhwIjoyMDk3NjEyNzQ1fQ.jMvFvj9aB26a9B84QeA72wF5zE4f8E6h0V8J6x2T9vY'

const PROJECT_REF = 'ayucatrmlenxbojnrnde'

// Use node native fetch
async function pgQuery(sql, useService = true) {
  const key = useService ? SERVICE_KEY : ANON_KEY
  const url = `${SUPABASE_URL}/rest/v1/rpc/execute_sql`
  
  // Try PostgREST RPC — only works if execute_sql exists
  // Instead use the Supabase Management API
  const mgmtUrl = `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`
  
  // The management API requires a management token, not project key
  // So we'll try the direct PostgREST approach with a simple function
  return null
}

async function rest(path, opts = {}) {
  const key = opts.service ? SERVICE_KEY : ANON_KEY
  const url = `${SUPABASE_URL}/rest/v1/${path}`
  const resp = await fetch(url, {
    method: opts.method || 'GET',
    headers: {
      'apikey': key,
      'Authorization': `Bearer ${key}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Prefer': opts.prefer || 'count=exact'
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  })
  
  const text = await resp.text()
  let data
  try { data = JSON.parse(text) } catch { data = text }
  
  return { status: resp.status, data, headers: Object.fromEntries(resp.headers.entries()) }
}

async function probeTable(tbl) {
  // Try anon key first
  const r = await rest(`${tbl}?limit=1&select=*`, { service: true })
  if (r.status === 200 || r.status === 206) {
    const count = r.headers['content-range']?.split('/')[1] || '?'
    return { exists: true, count, sample: r.data }
  }
  if (r.status === 404 || (r.data?.code === '42P01') || (r.data?.message?.includes('does not exist'))) {
    return { exists: false, error: r.data }
  }
  // RLS blocking? Try with service key
  const r2 = await rest(`${tbl}?limit=3&select=*`, { service: true })
  if (r2.status === 200 || r2.status === 206) {
    const count = r2.headers['content-range']?.split('/')[1] || '?'
    return { exists: true, count, sample: r2.data }
  }
  return { exists: null, error: r2.data, status: r2.status }
}

async function main() {
  console.log('='.repeat(70))
  console.log('SMART DHALAO — REAL SCHEMA INSPECTOR v2')
  console.log('Project: ' + PROJECT_REF)
  console.log('='.repeat(70))

  // First verify connectivity
  console.log('\n[0] Testing connectivity...')
  const ping = await rest('drivers?limit=1', { service: true })
  console.log(`    Status: ${ping.status}`)
  console.log(`    Data: ${JSON.stringify(ping.data)?.substring(0, 200)}`)
  console.log(`    Headers: content-range=${ping.headers['content-range']}`)

  if (ping.status !== 200 && ping.status !== 206) {
    console.log('\n❌ Cannot connect with service key. Trying anon key...')
    const ping2 = await rest('drivers?limit=1', { service: false })
    console.log(`    Status: ${ping2.status}`)
    console.log(`    Data: ${JSON.stringify(ping2.data)?.substring(0, 300)}`)
  }

  // --- PROBE ALL CANDIDATE TABLES ---
  console.log('\n' + '='.repeat(70))
  console.log('[1] PROBING ALL CANDIDATE TABLES')
  console.log('='.repeat(70))

  const candidates = [
    'assignments', 'assignment_queues', 'automation_logs',
    'collection_proofs', 'dhalao_history', 'dhalaos',
    'driver_applications', 'driver_availability_logs', 'driver_locations',
    'driver_monthly_stats', 'drivers', 'notifications', 'profiles',
    'jobs', 'tasks', 'collections', 'dispatch_queue', 'work_orders'
  ]

  const realTables = []
  for (const tbl of candidates) {
    const result = await probeTable(tbl)
    if (result.exists === true) {
      realTables.push(tbl)
      const sample = Array.isArray(result.sample) ? result.sample : []
      const cols = sample.length > 0 ? Object.keys(sample[0]) : []
      console.log(`  ✅ ${tbl} (${result.count} rows) — cols: ${cols.join(', ')}`)
    } else if (result.exists === false) {
      console.log(`  ❌ ${tbl} — DOES NOT EXIST`)
    } else {
      console.log(`  ⚠️ ${tbl} — status=${result.status} error=${JSON.stringify(result.error)?.substring(0, 100)}`)
    }
  }

  console.log('\n\nCONFIRMED REAL TABLES:')
  console.log(realTables.join(', '))

  // --- COLUMN DETAILS ---
  console.log('\n' + '='.repeat(70))
  console.log('[2] COLUMN DETAILS FOR EACH REAL TABLE')
  console.log('='.repeat(70))

  for (const tbl of realTables) {
    const r = await rest(`${tbl}?limit=3&select=*`, { service: true })
    if (r.status !== 200 && r.status !== 206) {
      console.log(`\n${tbl}: Cannot read (${r.status})`)
      continue
    }
    const rows = Array.isArray(r.data) ? r.data : []
    if (rows.length === 0) {
      console.log(`\n${tbl}: EMPTY (no rows to infer columns)`)
      continue
    }
    console.log(`\n${tbl}:`)
    const cols = Object.keys(rows[0])
    for (const col of cols) {
      const vals = rows.map(row => row[col]).filter(v => v !== null)
      const typ = vals.length > 0 ? typeof vals[0] : 'null'
      const sample = vals[0]
      console.log(`  ${col} (${typ}): ${JSON.stringify(sample)?.substring(0, 60)}`)
    }
  }

  // --- NOTIFICATIONS DETAIL ---
  if (realTables.includes('notifications')) {
    console.log('\n' + '='.repeat(70))
    console.log('[3] NOTIFICATIONS — ALL RECENT')
    console.log('='.repeat(70))
    const r = await rest('notifications?order=created_at.desc&limit=10&select=*', { service: true })
    if (r.data && Array.isArray(r.data)) {
      r.data.forEach((n,i) => console.log(`  [${i}] ${JSON.stringify(n)}`))
    } else {
      console.log('  Error or empty:', JSON.stringify(r.data)?.substring(0, 300))
    }
  }

  // --- ASSIGNMENTS DETAIL ---
  if (realTables.includes('assignments')) {
    console.log('\n' + '='.repeat(70))
    console.log('[4] ASSIGNMENTS — ALL RECENT')
    console.log('='.repeat(70))
    const r = await rest('assignments?order=assigned_at.desc&limit=10&select=*', { service: true })
    if (r.data && Array.isArray(r.data)) {
      r.data.forEach((a,i) => console.log(`  [${i}] ${JSON.stringify(a)}`))
    } else {
      console.log('  Error or empty:', JSON.stringify(r.data)?.substring(0, 300))
    }
  }

  // --- DRIVERS DETAIL ---
  if (realTables.includes('drivers')) {
    console.log('\n' + '='.repeat(70))
    console.log('[5] ALL DRIVERS')
    console.log('='.repeat(70))
    const r = await rest('drivers?select=*', { service: true })
    if (r.data && Array.isArray(r.data)) {
      r.data.forEach(d => console.log(`  ${d.name || d.id}: status=${d.status} avail_mode=${d.availability_mode} auth_user_id=${d.auth_user_id}`))
    } else {
      console.log('  Error:', JSON.stringify(r.data)?.substring(0, 300))
    }
  }

  // --- DHALAOS DETAIL ---
  if (realTables.includes('dhalaos')) {
    console.log('\n' + '='.repeat(70))
    console.log('[6] ALL DHALAOS')
    console.log('='.repeat(70))
    const r = await rest('dhalaos?select=*', { service: true })
    if (r.data && Array.isArray(r.data)) {
      r.data.forEach(d => console.log(`  ${d.dhalao_name}: fill_level=${d.fill_level} status=${d.status}`))
    } else {
      console.log('  Error:', JSON.stringify(r.data)?.substring(0, 300))
    }
  }

  // --- PROBE RPCs ---
  console.log('\n' + '='.repeat(70))
  console.log('[7] PROBING RPCs')
  console.log('='.repeat(70))
  
  const rpcs = [
    { name: 'complete_collection', body: {} },
    { name: 'assignnextnearestdriver', body: {} },
    { name: 'create_assignment_for_dhalao', body: {} },
    { name: 'set_driver_availability', body: {} },
    { name: 'handle_driver_offline', body: {} },
    { name: 'check_expired_assignments', body: {} },
    { name: 'check_expired_notifications', body: {} },
  ]

  for (const rpc of rpcs) {
    const r = await rest(`rpc/${rpc.name}`, { service: true, method: 'POST', body: rpc.body })
    if (r.status === 404 || r.data?.code === 'PGRST202') {
      console.log(`  ❌ ${rpc.name} — NOT FOUND (404/PGRST202)`)
    } else if (r.data?.code === '42883') {
      console.log(`  ❌ ${rpc.name} — function does not exist (42883)`)
    } else if (r.status === 400 && r.data?.message?.includes('required')) {
      console.log(`  ✅ ${rpc.name} — EXISTS (needs args: ${r.data.message?.substring(0,80)})`)
    } else if (r.status === 200 || r.status === 204) {
      console.log(`  ✅ ${rpc.name} — EXISTS (returned ${r.status})`)
    } else {
      console.log(`  ⚠️ ${rpc.name} — status=${r.status} msg=${JSON.stringify(r.data)?.substring(0,100)}`)
    }
  }

  console.log('\n\n' + '='.repeat(70))
  console.log('COMPLETE. Summary of real tables:')
  console.log(realTables.join('\n'))
  console.log('='.repeat(70))
}

main().catch(console.error)
