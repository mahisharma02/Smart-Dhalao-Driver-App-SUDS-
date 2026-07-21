import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://ayucatrmlenxbojnrnde.supabase.co'
const SERVICE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MjAzNjc0NSwiZXhwIjoyMDk3NjEyNzQ1fQ.jMvFvj9aB26a9B84QeA72wF5zE4f8E6h0V8J6x2T9vY'

const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

async function recoverSystem() {
  console.log('--- STARTING SMART DHALAO SYSTEM RECOVERY ---')

  // 1. Mark stuck assignments as completed
  console.log('\n1. Fixing stuck assignments...')
  const { data: assignments, error: aErr } = await supabase
    .from('assignments')
    .update({ status: 'completed', updated_at: new Date().toISOString() })
    .neq('status', 'completed')
    .neq('status', 'expired')
    .neq('status', 'rejected')
    .select('id, status')
  if (aErr) throw aErr
  console.log(`✅ Marked ${assignments.length} stuck assignments as completed.`)

  // 2. Clear assignment queues
  console.log('\n2. Clearing assignment queues...')
  const { data: queues, error: qErr } = await supabase
    .from('assignment_queues')
    .update({ status: 'expired' })
    .in('status', ['pending', 'notified'])
    .select('id')
  if (qErr) throw qErr
  console.log(`✅ Cleared ${queues.length} active assignment queue entries.`)

  // 3. Clear active notifications
  console.log('\n3. Expiring stuck notifications...')
  const { data: notifs, error: nErr } = await supabase
    .from('notifications')
    .update({ status: 'expired' })
    .eq('status', 'pending')
    .select('id')
  if (nErr) throw nErr
  console.log(`✅ Expired ${notifs.length} active notifications.`)

  // 4. Reset Drivers
  console.log('\n4. Resetting drivers to available...')
  const { data: drivers, error: dErr } = await supabase
    .from('drivers')
    .update({ status: 'available' })
    .neq('status', 'available')
    .select('id, name')
  if (dErr) throw dErr
  console.log(`✅ Reset ${drivers.length} drivers to available.`)

  // 5. Reset Dhalaos
  console.log('\n5. Resetting dhalaos to 0% and available...')
  // We first fetch dhalaos to avoid unnecessary updates if they're already 0, but to be safe we reset all.
  const { data: dhalaos, error: dhErr } = await supabase
    .from('dhalaos')
    .update({ fill_level: 0, status: 'available', last_emptied_at: new Date().toISOString() })
    .or('fill_level.gt.0,status.neq.available')
    .select('id, dhalao_name')
  if (dhErr) throw dhErr
  console.log(`✅ Reset ${dhalaos.length} dhalaos.`)

  console.log('\n--- SYSTEM RECOVERY COMPLETE ---')
  console.log('The database should now be clean and ready for a fresh workflow cycle.')
}

recoverSystem().catch(console.error)
