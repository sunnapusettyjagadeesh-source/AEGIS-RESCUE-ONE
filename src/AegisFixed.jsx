import { Fragment, useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, Polyline, Circle, Marker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Activity, AlertTriangle, Box, Cross, Factory, HeartPulse, LocateFixed, Map as MapIcon, PackagePlus, Radio, Route, ShieldCheck, Siren, Truck, Users, Wifi, WifiOff, X } from 'lucide-react'
import './App.css'

const CENTER = [12.9716, 77.5946]
const initialDepots = [
  { id: 1, name: 'North Hub', code: 'N-04', pos: [13.0524, 77.5839], status: 'OPERATIONAL', stock: [82,64,71,48] },
  { id: 2, name: 'Central Medical Depot', code: 'C-12', pos: [12.9716, 77.5946], status: 'OPERATIONAL', stock: [91,88,76,69] },
  { id: 3, name: 'South Relief Base', code: 'S-08', pos: [12.8897, 77.6234], status: 'LOW STOCK', stock: [38,45,52,31] },
]
const initialConvoys = [
  { id:'CV-104', driver:'M. Rao', pos:[12.998,77.610], route:[[12.9716,77.5946],[12.988,77.601],[13.010,77.603],[13.032,77.592]], eta:18, status:'ACTIVE', cargo:'WATER / MEDICAL' },
  { id:'CV-217', driver:'A. Nair', pos:[12.935,77.603], route:[[12.9716,77.5946],[12.952,77.600],[12.925,77.615],[12.902,77.625]], eta:24, status:'ACTIVE', cargo:'FOOD / TRAUMA' },
  { id:'CV-332', driver:'S. Khan', pos:[12.918,77.558], route:[[12.9716,77.5946],[12.948,77.578],[12.932,77.568],[12.901,77.549]], eta:31, status:'STANDBY', cargo:'SOLAR / WATER' },
]
const initialSos = [
  { id:'SOS-9281', location:'Bellandur Lakeside', pos:[12.9255,77.675], urgency:'CRITICAL', civilians:42, score:210, reported:'2 min ago', type:'Flood / trapped civilians' },
  { id:'SOS-9274', location:'Ejipura Junction', pos:[12.9352,77.6278], urgency:'HIGH', civilians:28, score:168, reported:'5 min ago', type:'Medical emergency' },
  { id:'SOS-9268', location:'Yeshwanthpur Market', pos:[13.022,77.554], urgency:'HIGH', civilians:18, score:126, reported:'8 min ago', type:'Supply shortage' },
  { id:'SOS-9259', location:'Jayanagar 4th Block', pos:[12.925,77.582], urgency:'MEDIUM', civilians:12, score:60, reported:'11 min ago', type:'Building evacuation' },
]
const weights = { CRITICAL:5, HIGH:4, MEDIUM:3, LOW:2 }

function markerIcon(type, label) {
  const color = type === 'depot' ? '#06B6D4' : type === 'convoy' ? '#10B981' : '#F43F5E'
  return L.divIcon({ className:'aegis-marker', html:`<div class="marker-core ${type !== 'depot' ? 'pulse-marker' : ''}" style="--marker:${color}"><span>${label}</span></div>`, iconSize:[28,28], iconAnchor:[14,14] })
}

function MapController({ grid }) {
  const map = useMap()
  useEffect(() => {
    const frame = requestAnimationFrame(() => map.invalidateSize())
    return () => cancelAnimationFrame(frame)
  }, [grid, map])
  return null
}

function Kpi({ icon, label, value, color }) {
  return <div className="kpi"><div className={`kpi-icon ${color}`}>{icon}</div><div><small>{label}</small><strong>{value}</strong></div></div>
}

function Head({ icon, title, note }) {
  return <div className="panel-heading"><div>{icon}<span>{title}</span></div><small>{note}</small></div>
}

function Stock({ label, value, unit }) {
  return <div className="stock"><div><span>{label}</span><b>{value}%</b></div><div className="stock-track"><i style={{ width:`${value}%` }}/></div><small>{unit}</small></div>
}

export default function AegisFixed() {
  const [depots, setDepots] = useState(initialDepots)
  const [convoys, setConvoys] = useState(initialConvoys)
  const [sos, setSos] = useState(initialSos)
  const [hazards, setHazards] = useState([{ id:'HZ-41', pos:[12.952,77.616], type:'WATERLOGGING', level:'MONITOR' }])
  const [rerouted, setRerouted] = useState(false)
  const [offline, setOffline] = useState(false)
  const [queue, setQueue] = useState(() => {
    try { return JSON.parse(localStorage.getItem('aegis-offline') || '[]') } catch { return [] }
  })
  const [grid, setGrid] = useState(true)
  const [mapKey, setMapKey] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const [toasts, setToasts] = useState([])
  const [clock, setClock] = useState(new Date())
  const [reached, setReached] = useState(1248)
  const [avoided, setAvoided] = useState(18)
  const [selected, setSelected] = useState(initialSos[0])
  const [dispatched, setDispatched] = useState([])
  const [logs, setLogs] = useState(['12:42:18  ROUTE CV-104 optimized','12:41:53  SOS-9281 triage score raised','12:40:09  N-04 inventory sync complete','12:38:44  Fleet telemetry received'])
  const [form, setForm] = useState({ location:'', urgency:'HIGH', civilians:10, type:'Medical emergency', details:'' })

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000)
    const escape = event => { if (event.key === 'Escape') setDrawer(false) }
    window.addEventListener('keydown', escape)
    return () => { clearInterval(timer); window.removeEventListener('keydown', escape) }
  }, [])

  useEffect(() => localStorage.setItem('aegis-offline', JSON.stringify(queue)), [queue])

  const sorted = useMemo(() => [...sos].sort((a,b) => b.score - a.score), [sos])
  const toast = (title, detail, tone='cyan') => {
    const id = `${Date.now()}-${Math.random()}`
    setToasts(v => [...v, { id, title, detail, tone }])
    setTimeout(() => setToasts(v => v.filter(t => t.id !== id)), 4800)
  }
  const log = message => setLogs(v => [`${clock.toLocaleTimeString('en-GB',{hour12:false})}  ${message}`,...v].slice(0,8))

  const restock = id => {
    const depot = depots.find(d => d.id === id)
    setDepots(v => v.map(d => d.id === id ? { ...d, status:'OPERATIONAL', stock:d.stock.map(v => Math.min(100,v+12)) } : d))
    toast('INVENTORY RESTOCKED', `${depot.name} supplies increased 12%`)
    log(`${depot.code} inventory restock dispatched`)
  }

  const collapseRoad = () => {
    const active = convoys.find(c => c.status === 'ACTIVE') || convoys[0]
    setHazards(v => [...v, { id:`HZ-${Date.now()}`, pos:[12.999,77.604], type:'ROAD COLLAPSE', level:'CRITICAL' }])
    setRerouted(true)
    setConvoys(v => v.map(c => c.id === active.id ? { ...c, status:'REROUTING', eta:c.eta+8 } : c))
    setAvoided(v => v+1)
    toast('HAZARD DETECTED', `Road collapse intercepted on ${active.id}; rerouting`, 'rose')
    log(`HZD: ${active.id} live reroute initiated`)
  }

  const toggleOffline = () => {
    if (!offline) {
      setOffline(true)
      setQueue(v => [...v, { id:`OFF-${Date.now()}`, type:'FIELD STATUS', time:new Date().toISOString() }])
      toast('OFFLINE FIELD MODE', 'Status updates queued locally', 'amber')
      log('FIELD: offline queue activated')
    } else {
      const count = queue.length
      setOffline(false)
      setQueue([])
      localStorage.removeItem('aegis-offline')
      setTimeout(() => toast(count ? 'SYNC COMPLETE' : 'NETWORK RESTORED', count ? `${count} queued update${count>1?'s':''} sent to command` : 'Live synchronization active', 'emerald'), 250)
      log('NET: field queue synced successfully')
    }
  }

  const submitTriage = event => {
    event.preventDefault()
    const civilians = Math.max(1, Number(form.civilians) || 1)
    const score = weights[form.urgency] * civilians * 10
    const item = { id:`SOS-${Math.floor(9000+Math.random()*999)}`, location:form.location || 'Field coordinate intake', pos:[12.92+Math.random()*0.11,77.55+Math.random()*0.12], urgency:form.urgency, civilians, score, reported:'just now', type:form.type }
    setSos(v => [item, ...v])
    setSelected(item)
    setDrawer(false)
    toast('SOS TRIAGE COMPLETE', `${item.id} ranked score ${score}`, item.urgency === 'CRITICAL' ? 'rose' : 'cyan')
    log(`AI: ${item.id} ingested / score ${score}`)
    setForm({ location:'', urgency:'HIGH', civilians:10, type:'Medical emergency', details:'' })
  }

  const dispatchIncident = () => {
    if (!selected) return
    if (dispatched.includes(selected.id)) {
      toast('DISPATCH ALREADY ACTIVE', `${selected.id} is assigned to a convoy`, 'amber')
      return
    }
    const unit = convoys.find(c => c.status === 'ACTIVE') || convoys[0]
    setDispatched(v => [...v, selected.id])
    setConvoys(v => v.map(c => c.id === unit.id ? { ...c, status:'EN ROUTE', eta:Math.max(8,c.eta-3) } : c))
    setReached(v => v + selected.civilians)
    toast('DISPATCH CONFIRMED', `${selected.id} assigned to ${unit.id}`, 'emerald')
    log(`${selected.id} dispatch confirmed / ${unit.id} en route`)
  }

  const avgEta = Math.round(convoys.reduce((sum,c) => sum+c.eta,0) / convoys.length)

  return (
    <div className="aegis-shell">
      <header className="top-header">
        <div className="brand-block"><div className="brand-mark"><ShieldCheck size={21}/></div><div><div className="brand-title">AEGIS-ONE</div><div className="brand-sub">AUTONOMOUS DISPATCH CORE</div></div></div>
        <div className="system-status"><span className="status-radar"/><div><strong>SYSTEM ONLINE</strong><small>DISASTER RESPONSE ACTIVE</small></div></div>
        <div className="header-actions">
          <button className="action-btn" onClick={collapseRoad}><AlertTriangle size={15}/> SIMULATE ROAD COLLAPSE</button>
          <button className={`action-btn offline ${offline?'active':''}`} onClick={toggleOffline}>{offline?<WifiOff size={15}/>:<Wifi size={15}/>} {offline?'FIELD MODE ON':'OFFLINE FIELD MODE'}{queue.length>0&&<b>{queue.length}</b>}</button>
          <button className="action-btn sos" onClick={() => setDrawer(true)}><Siren size={15}/> AI SOS INTAKE</button>
        </div>
      </header>

      <section className="telemetry-row">
        <Kpi icon={<Truck/>} label="ACTIVE CONVOYS" value={String(convoys.filter(c=>c.status!=='STANDBY').length).padStart(2,'0')} color="cyan"/><Kpi icon={<Users/>} label="CIVILIANS REACHED" value={reached.toLocaleString()} color="emerald"/><Kpi icon={<Route/>} label="AVG SAFE ETA" value={`${avgEta} MIN`} color="cyan"/><Kpi icon={<ShieldCheck/>} label="HAZARDS AVOIDED" value={avoided} color="amber"/>
      </section>

      <main className="command-grid">
        <aside className="left-panel">
          <div className="panel-section"><Head icon={<Box/>} title="SUPPLY DEPOTS" note="3 NODES"/><div className="depot-list">{depots.map(d => <article className="depot-card" key={d.id}><div className="depot-title"><div className="depot-icon"><Factory size={16}/></div><div><strong>{d.name}</strong><small>{d.code} · 12.9716N</small></div><span className={d.status==='LOW STOCK'?'low':'ok'}>{d.status}</span></div><div className="stock-grid">{['WATER','TRAUMA','FOOD','SOLAR'].map((name,i)=><Stock key={name} label={name} value={d.stock[i]} unit={['L','KIT','RATIONS','UNITS'][i]}/>)}</div><button className="restock" onClick={()=>restock(d.id)}><PackagePlus size={12}/> RESTOCK</button></article>)}</div></div>
          <div className="panel-section"><Head icon={<Siren/>} title="PRIORITY SOS QUEUE" note={`${sos.length} ACTIVE`}/><div className="sos-list">{sorted.map((s,i)=><button className={`sos-item ${selected?.id===s.id?'selected':''}`} key={s.id} onClick={()=>setSelected(s)}><div className="rank">{String(i+1).padStart(2,'0')}</div><div><div className="sos-main"><i className={`dot ${s.urgency.toLowerCase()}`}/><strong>{s.location}</strong><b>{s.score}</b></div><small>{s.id} · {s.civilians} CIVILIANS · {s.reported}</small><div className="sos-meta"><span>{s.urgency}</span><em>{s.type}</em></div></div></button>)}</div></div>
        </aside>

        <section className="map-panel">
          <div className="map-toolbar"><div className="map-title"><LocateFixed size={15}/><span>BENGALURU OPERATIONS GRID</span><b>LIVE</b></div><div className="map-tools"><button className={grid?'active':''} onClick={()=>setGrid(v=>!v)}><MapIcon size={13}/> VECTOR GRID</button><button title="Recenter map" onClick={()=>setMapKey(v=>v+1)}><LocateFixed size={14}/></button></div></div>
          <div className="map-canvas">
            <MapContainer key={mapKey} center={CENTER} zoom={12} zoomControl={false} className="leaflet-map" minZoom={10}>
              <TileLayer url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" attribution="&copy; OpenStreetMap &copy; CARTO" />
              <MapController grid={grid} />
              {grid && <Fragment><Polyline positions={[[12.90,77.54],[12.93,77.58],[12.965,77.61],[13.01,77.64],[13.05,77.68]]} pathOptions={{color:'#25384a',weight:3}}/><Polyline positions={[[12.89,77.58],[12.92,77.59],[12.96,77.60],[13.02,77.61],[13.08,77.60]]} pathOptions={{color:'#25384a',weight:2}}/><Polyline positions={[[12.92,77.52],[12.95,77.57],[12.99,77.63],[13.03,77.68]]} pathOptions={{color:'#06B6D4',weight:1.5,opacity:.32,dashArray:'4 8'}}/></Fragment>}
              {depots.map(d => <Marker key={d.id} position={d.pos} icon={markerIcon('depot','D')}><Popup><b>{d.name}</b><br/>Inventory operational</Popup></Marker>)}
              {sorted.map(s => <Marker key={s.id} position={s.pos} icon={markerIcon('sos','S')} eventHandlers={{ click:()=>setSelected(s) }}><Popup><b>{s.id}</b><br/>{s.location}<br/><strong>{s.civilians} civilians · {s.urgency}</strong></Popup></Marker>)}
              {convoys.map((c,i) => <Fragment key={c.id}><Polyline positions={c.route} pathOptions={{color:c.status==='REROUTING'?'#F59E0B':'#10B981',weight:4,dashArray:c.status==='REROUTING'?'10 8':undefined}}/><Marker position={c.pos} icon={markerIcon('convoy',String(i+1))}><Popup><b>{c.id}</b><br/>ETA: {c.eta} min · {c.status}</Popup></Marker></Fragment>)}
              {hazards.map(h => <Fragment key={h.id}><Circle center={h.pos} radius={950} pathOptions={{color:'#F43F5E',fillColor:'#F43F5E',fillOpacity:.12}}/><Marker position={h.pos} icon={markerIcon('hazard','!')}><Popup><b>{h.type}</b><br/>Threat level: {h.level}</Popup></Marker></Fragment>)}
            </MapContainer>
            {grid && <div className="radar-grid-overlay"/>}
            <div className="map-coordinates"><span>12.9716° N</span><b>77.5946° E</b></div>
            <div className="map-legend"><span><i className="emerald-dot"/> SAFE ROUTE</span><span><i className="amber-dot"/> REROUTED</span><span><i className="rose-dot"/> HAZARD / SOS</span></div>
            {rerouted && <div className="reroute-alert"><Activity size={14}/><div><b>LIVE REROUTE ACTIVE</b><small>CV-104 · alternate corridor selected</small></div></div>}
          </div>
        </section>

        <aside className="right-panel">
          <div className="panel-section"><Head icon={<Truck/>} title="FLEET TELEMETRY" note={`${convoys.length} UNITS`}/><div className="fleet-list">{convoys.map(c=><article className="fleet-card" key={c.id}><div className="fleet-head"><div className="convoy-avatar"><Truck size={15}/></div><div><strong>{c.id}</strong><small>{c.driver} · ONBOARD</small></div><span className={c.status==='REROUTING'?'rerouting':c.status==='STANDBY'?'standby':'active'}>{c.status}</span></div><div className="fleet-values"><span><small>ETA</small><b>{c.eta} MIN</b></span><span><small>CARGO</small><b>{c.cargo}</b></span></div></article>)}</div></div>
          <div className="panel-section"><Head icon={<Cross/>} title="SELECTED INCIDENT" note={selected?.id}/>{selected&&<div className="incident-card"><div className="incident-status"><i className={`dot ${selected.urgency.toLowerCase()}`}/><b>{selected.urgency}</b></div><h3>{selected.location}</h3><p>{selected.type}</p><div className="incident-stats"><div><small>CIVILIANS</small><b>{selected.civilians}</b></div><div><small>PRIORITY</small><b>{selected.score}</b></div><div><small>AGE</small><b>{selected.reported}</b></div></div><button onClick={dispatchIncident}><Radio size={13}/> DISPATCH NEAREST UNIT</button></div>}</div>
          <div className="panel-section audit-section"><Head icon={<Activity/>} title="AUDIT STREAM" note="LIVE"/><div className="audit-list">{logs.map((l,i)=><div key={`${l}-${i}`}><span>{i?'·':'›'}</span>{l}</div>)}</div></div>
        </aside>
      </main>

      {drawer&&<div className="drawer-backdrop" onMouseDown={e=>e.target===e.currentTarget&&setDrawer(false)}><aside className="triage-drawer"><div className="drawer-header"><div><Siren size={18}/><div><small>AI ASSISTED INTAKE</small><strong>SOS TRIAGE</strong></div></div><button onClick={()=>setDrawer(false)}><X size={18}/></button></div><form onSubmit={submitTriage}><label>Incident location<input required value={form.location} onChange={e=>setForm({...form,location:e.target.value})} placeholder="Location or landmark"/></label><label>Incident type<select value={form.type} onChange={e=>setForm({...form,type:e.target.value})}><option>Medical emergency</option><option>Flood / trapped civilians</option><option>Supply shortage</option><option>Building evacuation</option></select></label><div className="form-grid"><label>Urgency<select value={form.urgency} onChange={e=>setForm({...form,urgency:e.target.value})}><option>CRITICAL</option><option>HIGH</option><option>MEDIUM</option><option>LOW</option></select></label><label>Civilians<input type="number" min="1" max="500" value={form.civilians} onChange={e=>setForm({...form,civilians:e.target.value})}/></label></div><label>Field notes<textarea value={form.details} onChange={e=>setForm({...form,details:e.target.value})}/></label><div className="score-preview"><span>CALCULATED PRIORITY</span><strong>{weights[form.urgency]*Number(form.civilians)*10}</strong></div><button className="submit-triage" type="submit"><HeartPulse size={15}/> RUN TRIAGE & ADD TO QUEUE</button></form></aside></div>}

      <div className="toast-stack">{toasts.map(t=><div className={`toast ${t.tone}`} key={t.id}><AlertTriangle size={16}/><div><strong>{t.title}</strong><small>{t.detail}</small></div></div>)}</div>
      <footer className="bottom-status"><span><i/> LINK 04 · Bengaluru Mesh</span><b>{clock.toLocaleTimeString('en-GB')}</b><span>DATA LATENCY <strong>42 ms</strong></span></footer>
    </div>
  )
}
