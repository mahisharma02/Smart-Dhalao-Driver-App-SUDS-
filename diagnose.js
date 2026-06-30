import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://ayucatrmlenxbojnrnde.supabase.co'
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k'

const anon = createClient(SUPABASE_URL, ANON_KEY)

async function run() {
  console.log('\n=== STEP 1: ANON INSERT (exact payload the /apply page sends) ===')
  const payload = {
    full_name: 'Rahul Sharma',
    email: 'rahul.sharma@test.com',
    phone: '9876543210',
    address: 'House 42, Sector 7, Delhi',
    aadhaar_number: '123456789012',
    licence_number: 'DL-0120110012345',
    licence_expiry: '2030-06-01',
    vehicle_type: 'Auto/Mini Truck',
    years_experience: 3,
    emergency_contact_name: '',
    emergency_contact_phone: '',
    photo_url: null,
    aadhaar_url: null,
    licence_url: null,
    police_verification_url: null,
    address_proof_url: null
  }
  console.log('Payload:', JSON.stringify(payload, null, 2))

  const { data, error } = await anon
    .from('driver_applications')
    .insert(payload)
    .select('id')
    .single()

  if (error) {
    console.log('\n❌ INSERT FAILED')
    console.log('code:   ', error.code)
    console.log('message:', error.message)
    console.log('details:', error.details)
    console.log('hint:   ', error.hint)
    console.log('status: ', error.status)
    console.log('statusText:', error.statusText)
    console.log('\nFull error:', JSON.stringify(error, null, 2))
  } else {
    console.log('\n✅ INSERT SUCCEEDED! ID:', data.id)
  }

  console.log('\n=== STEP 2: Test storage bucket upload ===')
  // Try uploading a tiny test file
  const testContent = new Blob(['test'], { type: 'text/plain' })
  // Node doesn't have Blob/File like browser — skip actual upload
  // But check if bucket is accessible
  const { data: buckets, error: bErr } = await anon.storage.listBuckets()
  if (bErr) {
    console.log('❌ Storage listBuckets error:', bErr.message)
  } else {
    const docBucket = (buckets || []).find(b => b.id === 'driver-documents')
    if (docBucket) {
      console.log('✅ driver-documents bucket exists, public:', docBucket.public)
    } else {
      console.log('❌ driver-documents bucket NOT FOUND')
      console.log('Available buckets:', (buckets || []).map(b => b.id))
    }
  }

  console.log('\n=== STEP 3: Check if driver_applications has SELECT for anon ===')
  const { data: rows, error: selErr } = await anon
    .from('driver_applications')
    .select('id')
    .limit(1)
  if (selErr) {
    console.log('SELECT error:', selErr.message)
  } else {
    console.log('SELECT returned', rows?.length, 'rows (no error — anon SELECT is allowed)')
  }
}

run().catch(console.error)
