import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://ayucatrmlenxbojnrnde.supabase.co'
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k'

const supabase = createClient(supabaseUrl, supabaseAnonKey)

async function testOfficerLogin() {
  console.log('Testing officer@municipal.gov.in / Admin@123 ...')
  
  const { data, error } = await supabase.auth.signInWithPassword({
    email: 'officer@municipal.gov.in',
    password: 'Admin@123'
  })
  
  if (error) {
    console.error('Login Failed:', error.message)
    console.log('Trying with Password123! ...')
    const { data: d2, error: e2 } = await supabase.auth.signInWithPassword({
      email: 'officer@municipal.gov.in',
      password: 'Password123!'
    })
    if (e2) {
      console.error('Login Failed again:', e2.message)
    } else {
      console.log('Login Succeeded with Password123!')
      console.log(d2.user.email)
    }
  } else {
    console.log('Login Succeeded with Admin@123!')
    console.log(data.user.email)
  }
}

testOfficerLogin()
