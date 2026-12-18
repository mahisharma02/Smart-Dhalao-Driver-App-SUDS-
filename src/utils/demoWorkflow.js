// Completely isolated, synthetic in-memory demonstration. Never import Supabase.
// Public sample credentials identify a simulated persona only; never authenticate against Supabase.
export function getDemoDriver(email,password) {
  const accounts = {"demo.driver1@example.test":"a", "demo.driver2@example.test":"b"}
  const key = String(email).trim().toLowerCase()
  return password === "Demo1234!" && Object.hasOwn(accounts,key) ? accounts[key] : null
}
export function distanceKm(a, b) {
  const rad = n => n * Math.PI / 180
  const lat = rad(b.lat - a.lat), lon = rad(b.lon - a.lon)
  const h = Math.sin(lat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(lon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)))
}
export const initialDemo = () => ({
  fill: 65, site: {lat: 28.612, lon: 77.210},
  drivers: [{id:'a',name:'Demo driver A',lat:28.611,lon:77.210,status:'available'},
    {id:'b',name:'Demo driver B',lat:28.618,lon:77.212,status:'available'},
    {id:'c',name:'Demo driver C',lat:28.627,lon:77.220,status:'offline'}],
  selected:'a', assignment:null, excluded:[], history:[], message:'Raise the simulated fill level to 80% to create a request.'
})
function dispatch(s) {
  if(s.fill < 80 || s.assignment) return s
  const eligible = s.drivers.filter(d=>d.status==='available'&&!s.excluded.includes(d.id))
    .sort((a,b)=>distanceKm(a,s.site)-distanceKm(b,s.site))
  if(!eligible.length) return {...s,message:'No eligible driver. The dhalao is waiting.'}
  const d=eligible[0]
  return {...s,assignment:{driverId:d.id,status:'pending',distance:distanceKm(d,s.site),proof:false},message:`Request assigned to ${d.name}.`}
}
export function demoReducer(s,a) {
  const trip=s.assignment, own=trip?.driverId===s.selected, current=s.drivers.find(d=>d.id===s.selected)
  switch(a.type) {
    case 'reset': return initialDemo()
    case 'select': return s.drivers.some(d=>d.id===a.id)?{...s,selected:a.id}:s
    case 'fill': {
      if(trip || !Number.isFinite(a.value))return s
      return dispatch({...s,fill:Math.max(0,Math.min(100,a.value)),excluded:[],message:'Sensor reading updated.'})
    }
    case 'availability':
      if(current.status==='busy'||!['available','offline'].includes(a.status))return s
      if(own&&trip.status==='pending'&&a.status==='offline')return dispatch({...s,drivers:s.drivers.map(d=>d.id===s.selected?{...d,status:'offline'}:d),assignment:null,excluded:[...s.excluded,s.selected]})
      return dispatch({...s,drivers:s.drivers.map(d=>d.id===s.selected?{...d,status:a.status}:d)})
    case 'accept':
      if(!own||trip.status!=='pending'||current.status!=='available')return s
      return {...s,assignment:{...trip,status:'accepted'},drivers:s.drivers.map(d=>d.id===s.selected?{...d,status:'busy'}:d),message:'Request accepted. Driver is Busy.'}
    case 'reject':
    case 'expire':
      if(!own||trip.status!=='pending')return s
      return dispatch({...s,assignment:null,excluded:[...s.excluded,s.selected],message:'Request closed; searching for next driver.'})
    case 'arrive':
      if(!own||trip.status!=='accepted')return s
      return {...s,assignment:{...trip,status:'arrived'},message:'Simulated GPS arrival confirmed.'}
    case 'proof':
      if(!own||trip.status!=='arrived'||!a.valid)return s
      return {...s,assignment:{...trip,proof:true},message:'Sample proof attached locally. No file was uploaded.'}
    case 'complete':
      if(!own||trip.status!=='arrived'||!trip.proof)return s
      return {...s,fill:0,assignment:null,excluded:[],drivers:s.drivers.map(d=>d.id===s.selected?{...d,status:'available'}:d),
        history:[{id:s.history.length+1,driverId:s.selected,distance:trip.distance,status:'completed'},...s.history],message:'Collection completed: fill reset to 0% and driver Available.'}
    default:return s
  }
}
