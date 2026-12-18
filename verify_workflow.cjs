const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const { execSync } = require('child_process');

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const anonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k';
const supabaseAnon = createClient(url, anonKey);

async function runVerification() {
  console.log('--- E2E Backend Workflow Verification ---');
  
  console.log('0. Cleaning up any stuck assignments before test...');
  execSync(`npx supabase db query --linked --file force_clean.sql`);
  
  console.log('1. Logging in as Officer...');
  const { data: officerLogin, error: officerErr } = await supabaseAnon.auth.signInWithPassword({
    email: 'officer@municipal.gov.in',
    password: process.env.SUDS_TEST_PASSWORD
  });
  if (officerErr) throw officerErr;

  const applicationId = crypto.randomUUID();
  const testEmail = `verify_${Date.now()}@test.com`;
  
  console.log(`2. Creating driver application for ${testEmail}...`);
  await supabaseAnon.from('driver_applications').insert({
    id: applicationId,
    full_name: 'Verify Driver',
    email: testEmail,
    phone: '5551112222',
    address: '123 Verify St',
    aadhaar_number: '123456781234',
    licence_number: 'DL-VERF-123',
    licence_expiry: '2030-01-01',
    vehicle_type: 'Auto/Mini Truck',
    years_experience: 1
  });

  const officerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${officerLogin.session.access_token}` } }
  });
  
  console.log('3. Approving driver via Edge Function...');
  const { data: edgeData, error: edgeErr } = await officerClient.functions.invoke('approve-driver', {
    body: { applicationId, approvedBy: 'Test Officer' }
  });
  if (edgeErr) throw edgeErr;

  const { email, tempPassword, driverId } = edgeData;
  console.log(`✅ Driver Created. ID: ${driverId}`);

  console.log('4. Forcing Driver Location to be EXACTLY at Dhalao 2...');
  // Dhalao 2 is at 28.64, 77.23
  execSync(`npx supabase db query --linked "UPDATE drivers SET status = 'offline' WHERE id != '${driverId}';"`);
  execSync(`npx supabase db query --linked "UPDATE drivers SET latitude = 28.64, longitude = 77.23, status = 'available' WHERE id = '${driverId}';"`);

  // 2. Login as the new driver
  console.log('5. Logging in as Driver...');
  const { data: driverLogin, error: driverErr } = await supabaseAnon.auth.signInWithPassword({
    email,
    password: tempPassword
  });
  if (driverErr) throw driverErr;
  
  const driverClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${driverLogin.session.access_token}` } }
  });

  // 3. Trigger Dhalao Assignment
  console.log('6. Simulating Dhalao filling up to 88%...');
  try {
    execSync(`npx supabase db query --linked "UPDATE dhalaos SET fill_level = 88 WHERE dhalao_name = 'Dhalao 2';"`);
    console.log('✅ Dhalao updated.');
  } catch (err) {
    console.error('Failed to update dhalao:', err.message);
    process.exit(1);
  }

  // Wait a second for triggers
  await new Promise(r => setTimeout(r, 2000));

  // 4. Poll for assignment
  console.log('7. Waiting for assignment...');
  let assignment = null;
  for (let i = 0; i < 15; i++) {
    const { data: assignments } = await driverClient.from('assignments').select('*').eq('driver_id', driverId).eq('status', 'pending');
    if (assignments && assignments.length > 0) {
      assignment = assignments[0];
      break;
    }
    await new Promise(r => setTimeout(r, 1000));
  }

  if (!assignment) {
    console.error('❌ Failed: No assignment received within 15 seconds.');
    process.exit(1);
  }
  console.log(`✅ Assignment received: ${assignment.id}`);

  // 5. Accept assignment
  console.log('8. Driver accepting the assignment...');
  const { error: accErr } = await driverClient.from('assignments').update({ status: 'accepted' }).eq('id', assignment.id);
  if (accErr) throw accErr;
  
  // Wait a second for triggers to run
  await new Promise(r => setTimeout(r, 2000));

  const { data: updatedAssignment } = await driverClient.from('assignments').select('*').eq('id', assignment.id).single();
  if (updatedAssignment.status !== 'accepted') {
    console.error(`❌ Failed: Assignment status is ${updatedAssignment.status}, expected 'accepted'`);
    process.exit(1);
  }
  console.log('✅ Assignment accepted successfully.');

  // 6. Complete assignment
  console.log('9. Driver completing the assignment...');
  const { data: dhalaoData } = await officerClient.from('dhalaos').select('id').eq('id', assignment.dhalao_id);
  const { data: completeData, error: completeError } = await driverClient
    .rpc('complete_collection', {
      p_assignment_id: assignment.id,
      p_driver_id: driverId,
      p_dhalao_id: dhalaoData[0].id,
      p_proof_id: null
    });
  
  if (completeError || (completeData && completeData.success === false)) {
    console.error('❌ Failed to complete assignment', completeError || completeData);
    process.exit(1);
  }
  console.log('✅ Assignment completed successfully.');await new Promise(r => setTimeout(r, 2000));

  // 7. Verify Dhalao reset
  console.log('10. Verifying Dhalao reset...');
  const { data: dhalao } = await officerClient.from('dhalaos').select('*').eq('id', assignment.dhalao_id).single();
  
  if (dhalao.fill_level !== 0 || dhalao.status !== 'empty') {
    console.error(`❌ Failed: Dhalao not reset properly. (Level: ${dhalao.fill_level}, Status: ${dhalao.status})`);
    process.exit(1);
  }
  
  console.log('✅ Dhalao reset to 0 and empty.');
  console.log('\n🎉 ALL TESTS PASSED! System Recovery is COMPLETE!');
}

runVerification().catch(console.error);
