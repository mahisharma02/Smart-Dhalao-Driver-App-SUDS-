import React, {useReducer,useState} from 'react'
import {Link} from 'react-router-dom'
import {initialDemo,demoReducer,distanceKm,getDemoDriver} from '../utils/demoWorkflow'
import {Truck, MapPin, Bell, CheckCircle2, RotateCcw, Camera, ArrowLeft} from 'lucide-react'

export function DemoPage(){
  const [entered,setEntered]=useState(false)
  const [email,setEmail]=useState("")
  const [password,setPassword]=useState("")
  const [loginError,setLoginError]=useState("")
  function login(e){
    e.preventDefault()
    const id=getDemoDriver(email,password)
    if(!id){setLoginError("Incorrect demo email or password.");return}
    send({type:"select",id});setEntered(true);setTab("home");setPassword("");setLoginError("")
  }
  const [s,send]=useReducer(demoReducer,undefined,initialDemo)
  const [tab,setTab]=useState('home')
  const d=s.drivers.find(d=>d.id===s.selected)
  const trip=s.assignment, own=trip?.driverId===d.id
  const history=s.history.filter(x=>x.driverId===d.id)
  const card='rounded-2xl border border-border bg-white p-4 shadow-sm'
  const btn='btn-primary w-full'
  const secondary='btn-secondary w-full'
  return <main className="min-h-screen bg-surface p-4 space-y-4">
    <header className="flex items-center justify-between gap-2">
      <Link to="/login" className="text-primary flex items-center gap-1 text-sm font-semibold"><ArrowLeft size={16}/> Driver login</Link>
      <span className="text-xs font-bold bg-accent text-primary rounded-full px-3 py-1">DEMO MODE</span>
    </header>
    <div className="rounded-2xl bg-primary text-white p-5">
      <Truck size={32}/><h1 className="text-2xl font-bold mt-3">Smart Dhalao</h1>
      <p className="text-sm mt-1 text-green-100">Interactive waste collection demonstration</p>
    </div>
    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">Simulated drivers, sensor readings, GPS and proof. No real account, location permission, production database or file upload is used.</div>
    {!entered?<section className={card+' space-y-4'}>
      <h2 className="text-lg font-bold">Explore as a demo driver</h2>
      <p className="text-sm text-text-muted">Use either public sample account to explore the workflow. This is not real authentication and your changes remain in this browser session.</p>
      <form onSubmit={login} className="space-y-3">
        <label className="block font-semibold text-sm" htmlFor="demo-email">Demo email</label>
        <input id="demo-email" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="demo.driver1@example.test" autoComplete="off" required className="w-full border border-border rounded-xl p-3"/>
        <label className="block font-semibold text-sm" htmlFor="demo-password">Demo password</label>
        <input id="demo-password" type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="off" required className="w-full border border-border rounded-xl p-3"/>
        {loginError&&<p role="alert" className="text-sm text-red-700">{loginError}</p>}
        <button type="submit" className={btn}>Sign in to demo</button>
      </form>
      <div className="rounded-xl bg-accent p-3 text-sm space-y-1">
        <p>Driver 1: demo.driver1@example.test</p><p>Driver 2: demo.driver2@example.test</p><p>Sample password (both): Demo1234!</p>
      </div>
      <button className={secondary} onClick={()=>{send({type:'select',id:'a'});setEntered(true);setLoginError('')}}>Enter demo driver session</button>
    </section>:<>
      <div className={card+' space-y-3'}>
        <label className="block text-sm font-semibold" htmlFor="demo-driver">Demo driver</label>
        <select id="demo-driver" className="border border-border rounded-xl p-3 w-full" value={s.selected} onChange={e=>send({type:'select',id:e.target.value})}>{s.drivers.filter(x=>x.id!=='c').map(x=><option key={x.id} value={x.id}>{x.name} — {x.status}</option>)}</select>
        <div className="flex items-center justify-between"><h2 className="font-bold">{d.name}</h2><span className="capitalize text-sm font-semibold">{d.status}</span></div>
        <div className="grid grid-cols-2 gap-2"><button className={secondary} disabled={d.status==='busy'} onClick={()=>send({type:'availability',status:'offline'})}>Offline</button><button className={btn} disabled={d.status==='busy'} onClick={()=>send({type:'availability',status:'available'})}>Available</button></div>
      </div>
      <div className="grid grid-cols-2 gap-2"><button className={tab==='home'?btn:secondary} onClick={()=>setTab('home')}>Home</button><button className={tab==='history'?btn:secondary} onClick={()=>setTab('history')}>Trip history</button></div>
      {tab==='home'?<>
        <section className={card+' space-y-3'}>
          <div className="flex justify-between items-center"><h2 className="font-bold flex gap-2 items-center"><MapPin size={18}/> Demo Dhalao</h2><strong className="text-xl">{s.fill}%</strong></div>
          <div className="h-3 rounded-full bg-gray-100 overflow-hidden"><div className={'h-full rounded-full '+(s.fill>=80?'bg-amber-500':'bg-primary')} style={{width:s.fill+'%'}}/></div>
          <label htmlFor="demo-fill" className="text-sm font-semibold">Simulated sensor level</label>
          <input id="demo-fill" type="range" min="0" max="100" value={s.fill} disabled={!!trip} onChange={e=>send({type:'fill',value:Number(e.target.value)})} className="w-full accent-primary"/>
          <button className={secondary} disabled={!!trip} onClick={()=>send({type:'fill',value:80})}>Simulate 80% fill</button>
          <p className="text-xs text-text-muted">Nearest available driver is selected using Haversine distance.</p>
          <ul className="space-y-1 text-sm">{s.drivers.map(x=><li key={x.id} className="flex justify-between"><span>{x.name} ({x.status})</span><span>{distanceKm(x,s.site).toFixed(2)} km</span></li>)}</ul>
        </section>
        <section className={card+' space-y-3'} aria-live="polite">
          <h2 className="font-bold flex gap-2 items-center"><Bell size={18}/> Assignments</h2>
          <p className="text-sm text-text-muted">{s.message}</p>
          {trip&&!own&&<p className="text-sm">Request is with {s.drivers.find(x=>x.id===trip.driverId)?.name}. Switch demo driver to explore it.</p>}
          {own&&<><p className="font-semibold capitalize">{trip.status} · {trip.distance.toFixed(2)} km</p>
          {trip.status==='pending'&&<><div className="grid grid-cols-2 gap-2"><button className={btn} onClick={()=>send({type:'accept'})}>Accept</button><button className={secondary} onClick={()=>send({type:'reject'})}>Reject</button></div><button className={secondary} onClick={()=>send({type:'expire'})}>Simulate expiry</button></>}
          {trip.status==='accepted'&&<button className={btn} onClick={()=>send({type:'arrive'})}>Simulate arrival</button>}
          {trip.status==='arrived'&&<><button className={secondary} onClick={()=>send({type:'proof',valid:true})}><Camera size={18}/> Attach sample proof</button>{trip.proof&&<div className="flex items-center gap-2 text-sm text-primary"><CheckCircle2 size={18}/> Sample proof attached</div>}<button className={btn} disabled={!trip.proof} onClick={()=>send({type:'complete'})}>Collection completed</button></>}
          </>}
          {!trip&&<p className="text-sm">No active assignment.</p>}
        </section>
      </>:<section className={card+' space-y-3'}><h2 className="font-bold">Trip history</h2><p className="text-sm text-text-muted">Tasks completed this demo session</p><p className="text-3xl font-bold text-primary">{history.length}</p>{history.length===0?<p className="text-sm">No completed trips.</p>:history.map(x=><div key={x.id} className="border-t border-border pt-3 flex justify-between text-sm"><span>Demo Dhalao · {x.distance.toFixed(2)} km</span><span className="text-primary font-semibold">Completed</span></div>)}</section>}
      <button className={secondary} onClick={()=>{send({type:'reset'});send({type:'select',id:s.selected});setTab('home')}}><RotateCcw size={16}/> Reset demo</button>
      <button className={secondary} onClick={()=>{setEntered(false);setPassword('');setEmail('');setLoginError('')}}>Sign out of demo</button>
    </>}
  </main>
}
