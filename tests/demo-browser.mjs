import puppeteer from 'puppeteer'
import assert from 'node:assert/strict'
const url='http://127.0.0.1:4192'
const browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH||puppeteer.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
try{
 const p=await browser.newPage(), external=[], errors=[]
 await p.setViewport({width:390,height:844})
 p.on('pageerror',e=>errors.push(e.message))
 await p.setRequestInterception(true)
 p.on('request',r=>{if(r.url().startsWith(url)||/^(data:|blob:)/.test(r.url()))r.continue();else{external.push(r.url());r.abort()}})
 const click=async t=>{await p.waitForFunction(t=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===t&&!b.disabled),{timeout:12000},t);await p.evaluate(t=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===t&&!b.disabled).click(),t)}
 const has=async t=>p.waitForFunction(t=>document.body.innerText.toLowerCase().includes(t.toLowerCase()),{timeout:12000},t)
 const route=async path=>{await p.click('a[href="/demo/'+path+'"]');await p.waitForFunction(path=>location.pathname==='/demo/'+path,{},path)}
 await p.goto(url+'/demo')
 await click('Demo Driver 1');await click('Sign In');await has('Aarav')
 await click('Simulate 80% fill');await has('Demo Dhalao');await click('Reject')
 await route('profile');await click('Logout')
 await click('Demo Driver 2');await click('Sign In');await has('Ravi')
 await has('Demo Dhalao');await click('Accept');await has('Simulate navigation')
 await click('Simulate navigation');await click('ARRIVED AT DHALAO');await click('Use sample proof photo');await click('COLLECTION COMPLETED');await has('0%')
 await p.waitForFunction(()=>location.pathname==='/demo/home',{timeout:12000})
 await route('history');await has('Demo Dhalao');await has('Completed')
 await route('performance');await has('Tasks Completed This Month');await has('Total Completed');await has('1 Tasks')
 assert.equal(errors.length,0,errors.join('\n'))
 assert.deepEqual(external.filter(u=>!/^https:\/\/(fonts\.(googleapis|gstatic)\.com|[abc]\.tile\.openstreetmap\.org)\//.test(u)),[])
 console.log('PASS: shared login, notification, rejection/reassignment, acceptance, navigation, proof, completion, history and performance screens; no live backend requests')
}catch(e){console.error(e);process.exitCode=1}finally{await browser.close()}
