import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const anonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k';

const supabaseAnon = createClient(url, anonKey);

async function testWorkflow() {
  console.log('0. Login as Officer');
  const { data: officerLogin } = await supabaseAnon.auth.signInWithPassword({
    email: 'officer@municipal.gov.in',
    password: process.env.SUDS_TEST_PASSWORD
  });
  const officerJwt = officerLogin.session.access_token;

  console.log('1. Submit Application');
  const applicationId = crypto.randomUUID();
  await supabaseAnon.from('driver_applications').insert({
    id: applicationId,
    full_name: 'Test Driver',
    email: `testdriver_${Date.now()}@test.com`,
    phone: '5551112222',
    address: '123 Test St',
    aadhaar_number: '123456781234',
    licence_number: 'DL-TEST-123',
    licence_expiry: '2030-01-01',
    vehicle_type: 'Auto/Mini Truck',
    years_experience: 1
  });

  console.log('2. Invoke approve-driver edge function');
  const officerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${officerJwt}` } }
  });
  const { data } = await officerClient.functions.invoke('approve-driver', {
    body: { applicationId, approvedBy: 'Test Officer' }
  });

  console.log('--- USER REQUESTED VERIFICATION ---');
  console.log('1. Sign in using the approved driver credentials.');
  const loginResult = await supabaseAnon.auth.signInWithPassword({
    email: data.email,
    password: data.tempPassword
  });

  console.log('\n2. Print the complete result of signInWithPassword().');
  console.log(JSON.stringify(loginResult, null, 2));

  const session = loginResult.data.session;
  console.log('\n3. Print session.user.id:', session.user.id);
  console.log('4. Print session.user.email:', session.user.email);
  console.log('5. Print session.user.user_metadata:', session.user.user_metadata);
  console.log('6. Print session.user.app_metadata:', session.user.app_metadata);

  console.log('\n7. Query the database: SELECT * FROM drivers WHERE auth_user_id = session.user.id;');
  
  // Create a clean client just like the Driver app does
  const driverClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${session.access_token}` } }
  });
  
  const { data: driverRow, error } = await driverClient
    .from('drivers')
    .select('*')
    .eq('auth_user_id', session.user.id);
    
  console.log('Error:', error);
  console.log('Data:', driverRow);
  
  if (!driverRow || driverRow.length === 0) {
    console.error('\nâ Œ CRITICAL: Row not found. Let us try selecting by email.');
    const { data: emailRow } = await driverClient.from('drivers').select('*').eq('email', session.user.email);
    console.log('By email:', emailRow);
  }
}

testWorkflow();
