const puppeteer = require('puppeteer');
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const url = 'https://ayucatrmlenxbojnrnde.supabase.co';
const anonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k';
const supabaseAnon = createClient(url, anonKey);

async function runTest() {
  console.log('1. Creating a new driver via Edge Function to get clean credentials...');
  
  const { data: officerLogin } = await supabaseAnon.auth.signInWithPassword({
    email: 'officer@municipal.gov.in',
    password: 'Password123!'
  });
  const officerJwt = officerLogin.session.access_token;

  const applicationId = crypto.randomUUID();
  const testEmail = `puppeteer_${Date.now()}@test.com`;
  
  await supabaseAnon.from('driver_applications').insert({
    id: applicationId,
    full_name: 'Puppeteer Driver',
    email: testEmail,
    phone: '5559998888',
    address: '123 Browser St',
    aadhaar_number: '123456781234',
    licence_number: 'DL-PUPP-123',
    licence_expiry: '2030-01-01',
    vehicle_type: 'Auto/Mini Truck',
    years_experience: 1
  });

  const officerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${officerJwt}` } }
  });
  const { data: edgeData } = await officerClient.functions.invoke('approve-driver', {
    body: { applicationId, approvedBy: 'Test Officer' }
  });

  const email = edgeData.email;
  const password = edgeData.tempPassword;
  console.log(`Created Driver: ${email} / ${password}`);

  console.log('\n2. Launching Puppeteer to test Driver App Production URL...');
  
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  
  // Capture all console logs
  page.on('console', msg => console.log(`[BROWSER CONSOLE] ${msg.type().toUpperCase()}: ${msg.text()}`));
  
  const DRIVER_APP_URL = 'https://drvr-app-nine.vercel.app';
  console.log(`Navigating to ${DRIVER_APP_URL}/login ...`);
  await page.goto(`${DRIVER_APP_URL}/login`, { waitUntil: 'networkidle0' });

  // Capture unhandled errors
  page.on('pageerror', error => {
    console.log(`[BROWSER ERROR] ${error.message}`);
  });
  
  console.log('Waiting for email input...');
  await page.waitForSelector('input[type="email"]');
  
  console.log('Typing credentials...');
  await page.type('input[type="email"]', email);
  await page.type('input[type="password"]', password);
  
  console.log('Clicking login button...');
  await page.click('button[type="submit"]');
  
  console.log('Waiting 5 seconds for post-login flow to complete...');
  await new Promise(r => setTimeout(r, 5000));
  
  const currentUrl = page.url();
  console.log(`\nFINAL BROWSER URL: ${currentUrl}`);
  
  if (currentUrl.includes('/home')) {
    console.log('✅ SUCCESS: Navigated to Dashboard successfully!');
  } else {
    console.log('❌ FAILURE: Did not navigate to Dashboard!');
  }

  await browser.close();
}

runTest().catch(console.error);
