import { createClient } from '@supabase/supabase-js'

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const anonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k';
const supabase = createClient(url, anonKey);

async function run() {
  console.log('1. Sign in using the approved driver credentials.');
  // These are from test-approval.js
  const loginResult = await supabase.auth.signInWithPassword({
    email: 'jane_1782819557757@test.com',
    password: process.env.SUDS_TEST_PASSWORD
  });

  console.log('\n2. Print the complete result of signInWithPassword().');
  console.log(JSON.stringify(loginResult, null, 2));

  if (loginResult.error) {
    console.error('Failed to log in:', loginResult.error);
    return;
  }

  const session = loginResult.data.session;
  
  console.log('\n3. Print session.user.id.');
  console.log(session.user.id);
  
  console.log('\n4. Print session.user.email.');
  console.log(session.user.email);
  
  console.log('\n5. Print session.user.user_metadata.');
  console.log(session.user.user_metadata);
  
  console.log('\n6. Print session.user.app_metadata.');
  console.log(session.user.app_metadata);

  console.log('\nQuery the database: SELECT * FROM drivers WHERE auth_user_id = session.user.id;');
  const { data, error } = await supabase.from('drivers').select('*').eq('auth_user_id', session.user.id);
  
  console.log('Error:', error);
  console.log('Data:', data);
}

run();
