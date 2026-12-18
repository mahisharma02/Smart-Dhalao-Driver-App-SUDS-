import puppeteer from 'puppeteer'
import assert from 'node:assert/strict'
const url='http://127.0.0.1:4192',browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH||puppeteer.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
try{
 const p=await browser.newPage(); const external=[]
 await p.setRequestInterception(true);p.on('request',r=>{if(r.url().startsWith(url)||r.url().startsWith('data:'))r.continue();else{external.push(r.url());r.abort()}})
 await p.goto(url+'/demo');const click=async t=>{await p.waitForFunction(t=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===t&&!b.disabled),{},t);await p.evaluate(t=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===t&&!b.disabled).click(),t)}
 const has=async t=>p.waitForFunction(t=>document.body.innerText.includes(t),{},t)
 await p.type('#demo-email','demo.driver1@example.test');await p.type('#demo-password','wrong');await click('Sign in to demo');await has('Incorrect demo email or password.');await p.$eval('#demo-password',x=>{x.select()});await p.keyboard.type('Demo1234!');await click('Sign in to demo');await click('Simulate 80% fill');await has('Request assigned to Demo driver A')
 await click('Reject');await has('Request assigned to Demo driver B');await click('Sign out of demo');await p.type('#demo-email','demo.driver2@example.test');await p.type('#demo-password','Demo1234!');await click('Sign in to demo');await click('Accept');await has('Driver is Busy');await click('Simulate arrival')
 assert.equal(await p.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Collection completed').disabled),true)
 await click('Attach sample proof');await click('Collection completed');await has('fill reset to 0%')
 await click('Trip history');await has('Completed');assert.ok(await p.evaluate(()=>document.querySelector('p.text-3xl').textContent==='1'))
 assert.deepEqual(external.filter(u=>!u.startsWith('https://fonts.googleapis.com/')&&!u.startsWith('https://fonts.gstatic.com/')),[],'Demo attempted a non-font remote request')
 console.log('PASS: demo browser flow, reassignment, busy, arrival, proof gate, completion, history and no remote data requests')
}catch(e){console.error(e);process.exitCode=1}finally{await browser.close()}
