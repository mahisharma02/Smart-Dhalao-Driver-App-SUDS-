import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://ayucatrmlenxbojnrnde.supabase.co'
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k'

const supabase = createClient(supabaseUrl, supabaseAnonKey)

async function createOfficer() {
  console.log('Creating officer account...')
  const { data, error } = await supabase.auth.signUp({
    email: 'officer@municipal.gov.in',
    password: process.env.SUDS_TEST_PASSWORD,
    options: {
      data: {
        role: 'officer',
        full_name: 'MCD Officer'
      }
    }
  })
  
  if (error) {
    if (error.message.includes('User already registered')) {
        console.log('User already exists! Credentials:')
        console.log('Email: officer.mcd.test@gmail.com')
        console.log('Password: [configured test password]')
        process.exit(0)
    }
    console.error('Error:', error.message)
    process.exit(1)
  }
  
  console.log('Success! Credentials:')
  console.log('Email:', data.user.email)
  console.log('Password: [configured test password]')
}

createOfficer()
