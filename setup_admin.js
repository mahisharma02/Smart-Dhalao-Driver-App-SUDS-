import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://ayucatrmlenxbojnrnde.supabase.co'
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!serviceRoleKey) {
  console.error("ERROR: SUPABASE_SERVICE_ROLE_KEY environment variable is required.")
  console.error("Usage:")
  console.error("$env:SUPABASE_SERVICE_ROLE_KEY=\"your-service-role-key\"")
  console.error("node setup_admin.js")
  process.exit(1)
}

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
})

async function createOfficer() {
  console.log('Creating officer account using Admin API...')
  
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: 'officer@municipal.gov.in',
    password: process.env.SUDS_TEST_PASSWORD,
    email_confirm: true,
    user_metadata: {
      role: 'officer',
      full_name: 'MCD Officer'
    }
  })
  
  if (error) {
    if (error.message.includes('User already registered') || error.message.includes('already exists')) {
        console.log('\n✅ Success! Officer account already exists.')
        console.log('Email: officer@municipal.gov.in')
        console.log('Password: [configured test password]')
        process.exit(0)
    }
    console.error('\n❌ Error creating user:', error.message)
    process.exit(1)
  }
  
  console.log('\n✅ Success! Officer account successfully created.')
  console.log('Email:', data.user.email)
  console.log('Password: [configured test password]')
}

createOfficer()
