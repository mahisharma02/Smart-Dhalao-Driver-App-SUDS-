import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://ayucatrmlenxbojnrnde.supabase.co'
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseServiceKey) {
  console.error('SUPABASE_SERVICE_ROLE_KEY missing');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey)

async function recreateOfficer() {
  console.log('Checking officer@municipal.gov.in...')
  
  const { data: usersData, error: listError } = await supabase.auth.admin.listUsers()
  if (listError) {
    console.error('Error listing users', listError)
    process.exit(1)
  }
  
  const officer = usersData.users.find(u => u.email === 'officer@municipal.gov.in')
  
  if (officer) {
    console.log('Officer exists! Updating password and metadata to ensure it works...')
    const { error: updateError } = await supabase.auth.admin.updateUserById(officer.id, {
      password: process.env.SUDS_TEST_PASSWORD,
      user_metadata: { role: 'officer', full_name: 'MCD Officer' }
    })
    if (updateError) {
      console.error('Failed to update officer:', updateError)
    } else {
      console.log('Officer successfully updated.')
    }
  } else {
    console.log('Officer not found. Creating...')
    const { error: createError } = await supabase.auth.admin.createUser({
      email: 'officer@municipal.gov.in',
      password: process.env.SUDS_TEST_PASSWORD,
      email_confirm: true,
      user_metadata: { role: 'officer', full_name: 'MCD Officer' }
    })
    if (createError) {
      console.error('Failed to create officer:', createError)
    } else {
      console.log('Officer successfully created.')
    }
  }
}

recreateOfficer()
