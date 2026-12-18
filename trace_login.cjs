const puppeteer = require('puppeteer');

(async () => {
  console.log('--- STARTING EXECUTION TRACE ---');
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  
  page.on('console', msg => {
    console.log(`[BROWSER] ${msg.type().toUpperCase()}: ${msg.text()}`);
  });

  page.on('pageerror', err => {
    console.log(`[PAGE ERROR] ${err.message}`);
  });

  page.on('response', async res => {
    if (res.url().includes('supabase.co/rest/v1')) {
      console.log(`[API] ${res.request().method()} ${res.url()} -> ${res.status()}`);
    }
  });

  console.log('Navigating to http://localhost:5173/login ...');
  await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle0' });
  
  console.log('Logging in with test credentials...');
  await page.type('input[type="email"]', 'jane_1782819557757@test.com');
  await page.type('input[type="password"]', process.env.SUDS_TEST_PASSWORD);
  
  await page.click('button[type="submit"]');
  
  console.log('Waiting 5 seconds...');
  await new Promise(r => setTimeout(r, 5000));
  
  const currentUrl = page.url();
  console.log(`[FINAL URL] ${currentUrl}`);
  
  await browser.close();
  console.log('--- END TRACE ---');
})();
