import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Activity,
  AlertTriangle,
  Ambulance,
  Bell,
  Boxes,
  ChevronRight,
  CirclePlus,
  CloudOff,
  Cross,
  LayoutDashboard,
  LocateFixed,
  Map as MapIcon,
  PackageCheck,
  Radio,
  Route,
  Search,
  Settings,
  ShieldCheck,
  Siren,
  Truck,
  Users,
  Wifi,
  X,
} from 'lucide-react'
import { calculatePriority, createDetourRoute, findNearestAvailableUnit, normalizeCivilians } from './domain/operations.js'
import './App.css'

const CENTER = [12.9716, 77.5946]

const depots0 = [
  { id: 1, name: 'North Hub', code: 'N-04', pos: [13.0524, 77.5839], status: 'Operational', stock: [82, 64, 71, 48] },
  { id: 2, name: 'Central Medical', code: 'C-12', pos: [12.9716, 77.5946], status: 'Operational', stock: [91, 88, 76, 69] },
  { id: 3, name: 'South Relief Base', code: 'S-08', pos: [12.8897, 77.6234], status: 'Low stock', stock: [38, 45, 52, 31] },
]

const convoys0 = [
  { id: 'CV-104', driver: 'M. Rao', pos: [12.998, 77.610], route: [[12.9716,77.5946],[12.988,77.601],[13.010,77.603],[13.032,77.592]], eta: 18, status: 'On route', cargo: 'Medical / Water' },
  { id: 'CV-217', driver: 'A. Nair', pos: [12.935, 77.603], route: [[12.9716,77.5946],[12.952,77.600],[12.925,77.615],[12.902,77.625]], eta: 24, status: 'On route', cargo: 'Food / Trauma' },
  { id: 'CV-332', driver: 'S. Khan', pos: [12.918, 77.558], route: [[12.9716,77.5946],[12.948,77.578],[12.932,77.568],[12.901,77.549]], eta: 31, status: 'Standby', cargo: 'Solar / Water' },
]

const sos0 = [
  { id: 'SOS-9281', location: 'Bellandur Lakeside', pos: [12.9255,77.675], urgency: 'Critical', civilians: 42, score: 210, reported: '2m', type: 'Flood / trapped civilians' },
  { id: 'SOS-9274', location: 'Ejipura Junction', pos: [12.9352,77.6278], urgency: 'High', civilians: 28, score: 168, reported: '5m', type: 'Medical emergency' },
  { id: 'SOS-9268', location: 'Yeshwanthpur Market', pos: [13.022,77.554], urgency: 'High', civilians: 18, score: 126, reported: '8m', type: 'Supply shortage' },
  { id: 'SOS-9259', location: 'Jayanagar 4th Block', pos: [12.925,77.582], urgency: 'Medium', civilians: 12, score: 60, reported: '11m', type: 'Building evacuation' },
]

function markerIcon(type, label) {
  const colors = { depot: '#8aa3ff', convoy: '#53d2a5', sos: '#f56f86', hazard: '#efb35b' }
  return L.divIcon({
    className: 'aegis-marker',
    html: `<div class="marker-core ${type === 'sos' ? 'critical-marker' : ''}" style="--marker:${colors[type]}"><span>${label}</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })
}

function MapController({ refresh, focus }) {
  const map = useMap()
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      map.invalidateSize()
      map.setView(CENTER, 12)
    })
    return () => cancelAnimationFrame(frame)
  }, [refresh, map])
  useEffect(() => {
    if (focus) map.setView(focus.position, focus.zoom)
  }, [focus, map])
  return null
}

function LiveClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return <time dateTime={now.toISOString()}>{now.toLocaleTimeString('en-GB')} <b>UTC +05:30</b></time>
}

let googleMapsPromise

function loadGoogleMaps(apiKey) {
  if (window.google?.maps) return Promise.resolve(window.google.maps)
  if (!googleMapsPromise) {
    googleMapsPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`
      script.async = true
      script.onload = () => {
        if (window.google?.maps) resolve(window.google.maps)
        else {
          googleMapsPromise = undefined
          reject(new Error('Google Maps loaded without its map library'))
        }
      }
      script.onerror = () => {
        googleMapsPromise = undefined
        reject(new Error('Google Maps could not be loaded'))
      }
      document.head.appendChild(script)
    })
  }
  return googleMapsPromise
}

function GoogleMapCanvas({ apiKey, refresh, focus, depots, incidents, convoys, hazards, grid, onSelectIncident, onUnavailable }) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const overlaysRef = useRef([])
  const [mapReady, setMapReady] = useState(false)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    let active = true
    const previousAuthFailure = window.gm_authFailure
    const authFailure = () => {
      if (typeof previousAuthFailure === 'function') previousAuthFailure()
      if (active) {
        setLoadError(true)
        onUnavailable(true)
      }
    }
    window.gm_authFailure = authFailure
    loadGoogleMaps(apiKey)
      .then(maps => {
        if (!active || !containerRef.current) return
        mapRef.current = new maps.Map(containerRef.current, {
          center: CENTER,
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          styles: [
            { elementType: 'geometry', stylers: [{ color: '#171c26' }] },
            { elementType: 'labels.text.fill', stylers: [{ color: '#a2abc0' }] },
            { elementType: 'labels.text.stroke', stylers: [{ color: '#171c26' }] },
            { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#313a4b' }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0d1725' }] },
            { featureType: 'poi', stylers: [{ visibility: 'off' }] },
          ],
        })
        setMapReady(true)
      })
      .catch(error => {
        if (active) {
          console.error('Google Maps failed to initialize.', error)
          setLoadError(true)
          onUnavailable(true)
        }
      })
    return () => {
      active = false
      if (window.gm_authFailure === authFailure) window.gm_authFailure = previousAuthFailure
    }
  }, [apiKey, containerRef, mapRef, onUnavailable])

  useEffect(() => {
    if (!mapRef.current) return
    mapRef.current.setCenter(CENTER)
    mapRef.current.setZoom(12)
  }, [refresh, mapRef])

  useEffect(() => {
    if (!mapRef.current || !focus) return
    mapRef.current.panTo(focus.position)
    mapRef.current.setZoom(focus.zoom)
  }, [focus, mapRef])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !window.google?.maps) return
    overlaysRef.current.forEach(overlay => overlay.setMap(null))
    overlaysRef.current = []
    const addMarker = (position, title, label, onClick) => {
      const marker = new window.google.maps.Marker({
        map,
        position,
        title,
        label: { text: label, color: '#111827', fontWeight: '700' },
      })
      if (onClick) marker.addListener('click', onClick)
      overlaysRef.current.push(marker)
    }

    depots.forEach(depot => addMarker(depot.pos, `${depot.name} · ${depot.status}`, 'D'))
    incidents.forEach(incident => addMarker(
      incident.pos,
      `${incident.id} · ${incident.location} · ${incident.urgency}`,
      '!',
      () => onSelectIncident(incident),
    ))
    convoys.forEach((convoy, index) => {
      addMarker(convoy.pos, `${convoy.id} · ${convoy.status}`, String(index + 1))
      overlaysRef.current.push(new window.google.maps.Polyline({
        map,
        path: convoy.route.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: convoy.status === 'Rerouting' ? '#efb35b' : '#53d2a5',
        strokeOpacity: 0.9,
        strokeWeight: 3,
      }))
    })
    hazards.forEach(hazard => {
      addMarker(hazard.pos, `${hazard.type} · ${hazard.level}`, '!')
      overlaysRef.current.push(new window.google.maps.Circle({
        map,
        center: { lat: hazard.pos[0], lng: hazard.pos[1] },
        radius: 850,
        strokeColor: '#efb35b',
        fillColor: '#efb35b',
        fillOpacity: 0.1,
      }))
    })
    if (grid) {
      [[[12.90,77.54],[12.93,77.58],[12.965,77.61],[13.01,77.64],[13.05,77.68]], [[12.89,77.58],[12.92,77.59],[12.96,77.60],[13.02,77.61],[13.08,77.60]]].forEach(path => {
        overlaysRef.current.push(new window.google.maps.Polyline({
          map,
          path: path.map(([lat, lng]) => ({ lat, lng })),
          strokeColor: '#536180',
          strokeOpacity: 0.55,
          strokeWeight: 2,
        }))
      })
    }
    return () => overlaysRef.current.forEach(overlay => overlay.setMap(null))
  }, [mapReady, depots, incidents, convoys, hazards, grid, onSelectIncident, mapRef, overlaysRef])

  return (
    <div className="google-map-wrap">
      <div className="google-map-canvas" ref={element => { containerRef.current = element }} />
      {loadError && <div className="map-provider-note">Google Maps unavailable · using backup map</div>}
    </div>
  )
}

export default function AegisFixed() {
  const [depots, setDepots] = useState(depots0)
  const [convoys, setConvoys] = useState(convoys0)
  const [sos, setSos] = useState(sos0)
  const [hazards, setHazards] = useState([{ id: 'HZ-41', pos: [12.952,77.616], type: 'Waterlogging', level: 'Monitor' }])
  const [selected, setSelected] = useState(sos0[0])
  const [offline, setOffline] = useState(() => {
    try { return localStorage.getItem('aegis-offline-mode') === 'true' } catch (error) {
      console.error('Unable to read the saved field mode.', error)
      return false
    }
  })
  const [queue, setQueue] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('aegis-offline') || '[]')
      return Array.isArray(saved) ? saved : []
    } catch (error) {
      console.error('Unable to read the saved offline queue.', error)
      return []
    }
  })
  const [grid, setGrid] = useState(true)
  const [rerouted, setRerouted] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [mapRefresh, setMapRefresh] = useState(0)
  const [googleMapUnavailable, setGoogleMapUnavailable] = useState(false)
  const reached = 1248
  const [avoided, setAvoided] = useState(18)
  const [assignments, setAssignments] = useState({})
  const [toasts, setToasts] = useState([])
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [activeNav, setActiveNav] = useState('Operations')
  const [mapFocus, setMapFocus] = useState(null)
  const [connectionOnline, setConnectionOnline] = useState(() => navigator.onLine)
  const [logs, setLogs] = useState([
    'CV-104 corridor optimized',
    'SOS-9281 triage score raised',
    'N-04 inventory sync complete',
    'Fleet telemetry received',
  ])
  const [form, setForm] = useState({ location: '', urgency: 'High', civilians: 10, type: 'Medical emergency', details: '' })
  const toastTimers = useRef(new Set())

  useEffect(() => {
    const escape = event => event.key === 'Escape' && setDrawer(false)
    const updateConnection = () => setConnectionOnline(navigator.onLine)
    window.addEventListener('keydown', escape)
    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
    }
  }, [])

  useEffect(() => () => {
    toastTimers.current.forEach(timer => clearTimeout(timer))
  }, [])

  useEffect(() => {
    if (!drawer) return undefined
    const previousFocus = document.activeElement
    const dialog = document.querySelector('.triage-drawer')
    if (!dialog) return undefined
    const getFocusable = () => [...dialog.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')]
    dialog.querySelector('input:not([disabled])')?.focus()
    const trapFocus = event => {
      if (event.key !== 'Tab') return
      const focusable = getFocusable()
      if (!focusable.length) {
        event.preventDefault()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', trapFocus)
    return () => {
      document.removeEventListener('keydown', trapFocus)
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  }, [drawer])

  useEffect(() => {
    try {
      localStorage.setItem('aegis-offline', JSON.stringify(queue))
    } catch (error) {
      console.error('Unable to save the offline queue.', error)
    }
  }, [queue])

  useEffect(() => {
    try {
      if (offline) localStorage.setItem('aegis-offline-mode', 'true')
      else localStorage.removeItem('aegis-offline-mode')
    } catch (error) {
      console.error('Unable to save the field mode.', error)
    }
  }, [offline])

  const sorted = useMemo(() => [...sos].sort((a, b) => b.score - a.score), [sos])
  const activeConvoys = convoys.filter(convoy => convoy.status !== 'Standby')
  const avgEta = activeConvoys.length
    ? Math.round(activeConvoys.reduce((sum, convoy) => sum + convoy.eta, 0) / activeConvoys.length)
    : null
  const searchResults = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return []
    return [
      ...sos.map(item => ({ kind: 'Incident', label: item.location, detail: `${item.id} · ${item.urgency}`, position: item.pos, action: () => setSelected(item) })),
      ...depots.map(item => ({ kind: 'Supply hub', label: item.name, detail: item.code, position: item.pos })),
      ...convoys.map(item => ({ kind: 'Convoy', label: item.id, detail: `${item.driver} · ${item.status}`, position: item.pos })),
    ].filter(item => `${item.kind} ${item.label} ${item.detail}`.toLowerCase().includes(term)).slice(0, 6)
  }, [query, sos, depots, convoys])

  const toast = (title, detail, tone = 'cyan') => {
    const id = `${Date.now()}-${Math.random()}`
    setToasts(value => [...value, { id, title, detail, tone }])
    const timer = setTimeout(() => {
      setToasts(value => value.filter(item => item.id !== id))
      toastTimers.current.delete(timer)
    }, 4200)
    toastTimers.current.add(timer)
  }

  const log = message => setLogs(value => [`${new Date().toLocaleTimeString('en-GB', { hour12: false })}  ${message}`, ...value].slice(0, 7))

  const queueAction = (type, details) => {
    if (offline) setQueue(value => [...value, { id: `OFF-${Date.now()}-${Math.random()}`, type, details, time: new Date().toISOString() }])
  }

  const restock = id => {
    const depot = depots.find(item => item.id === id)
    setDepots(value => value.map(item => item.id === id
      ? { ...item, status: 'Operational', stock: item.stock.map(stock => Math.min(100, stock + 12)) }
      : item))
    toast('Inventory restored', `${depot.name} supplies increased 12%`, 'emerald')
    log(`${depot.code} restock dispatched`)
    queueAction('Inventory restock', { depot: depot.code })
  }

  const simulateCollapse = () => {
    const unit = convoys.find(item => item.status === 'On route' || item.status === 'Responding') || convoys[0]
    const hazard = { id: `HZ-${Date.now()}`, pos: [12.999,77.604], type: 'Road collapse', level: 'Critical' }
    setHazards(value => [...value, hazard])
    setRerouted(true)
    setConvoys(value => value.map(item => item.id === unit.id
      ? { ...item, status: 'Rerouting', eta: item.eta + 8, route: createDetourRoute(item.route, hazard.pos) }
      : item))
    setAvoided(value => value + 1)
    toast('Hazard detected', `Road collapse on ${unit.id} route`, 'rose')
    log(`${unit.id} live reroute initiated`)
    queueAction('Hazard reroute', { convoy: unit.id })
  }

  const toggleOffline = () => {
    if (!offline) {
      setOffline(true)
      setQueue(value => [...value, { id: `OFF-${Date.now()}`, type: 'Field status', time: new Date().toISOString() }])
      toast('Offline field mode', 'Updates queued on this device', 'amber')
      log('Offline queue activated')
    } else {
      const count = queue.length
      if (!connectionOnline && count) {
        toast('No network connection', `${count} update${count > 1 ? 's remain' : ' remains'} saved on this device`, 'amber')
        log('Queue kept locally; waiting for network')
        return
      }
      setOffline(false)
      toast(
        count ? 'Queue retained locally' : 'Offline mode disabled',
        count
          ? `${count} update${count > 1 ? 's remain' : ' remains'} on this device; remote sync is not configured`
          : 'Network connected; remote sync is not configured',
        count ? 'amber' : 'emerald',
      )
      log(count ? 'Offline mode disabled; local queue retained' : 'Offline field mode disabled')
    }
  }

  const submitTriage = event => {
    event.preventDefault()
    const civilians = normalizeCivilians(form.civilians)
    const score = calculatePriority(form.urgency, civilians)
    const item = {
      id: `SOS-${Date.now().toString(36).toUpperCase()}`,
      location: form.location || 'Field coordinate intake',
      pos: [12.92 + Math.random() * 0.11, 77.55 + Math.random() * 0.12],
      urgency: form.urgency,
      civilians,
      score,
      reported: 'now',
      type: form.type,
      details: form.details.trim(),
    }
    setSos(value => [item, ...value])
    setSelected(item)
    setDrawer(false)
    toast('SOS triage complete', `${item.id} priority score ${score}`, form.urgency === 'Critical' ? 'rose' : 'cyan')
    log(`${item.id} ingested / score ${score}`)
    queueAction('SOS triage', { id: item.id, location: item.location, civilians })
    setForm({ location: '', urgency: 'High', civilians: 10, type: 'Medical emergency', details: '' })
  }

  const dispatchIncident = () => {
    if (!selected || assignments[selected.id]) {
      toast('Dispatch unchanged', assignments[selected?.id] ? 'This incident already has an assigned unit' : 'Select an incident first', 'amber')
      return
    }
    const unit = findNearestAvailableUnit(selected, convoys, assignments)
    if (!unit) {
      toast('No unit available', 'All response units are currently assigned or rerouting', 'amber')
      return
    }
    setAssignments(value => ({ ...value, [selected.id]: unit.id }))
    setConvoys(value => value.map(item => item.id === unit.id ? { ...item, status: 'Responding', eta: Math.max(8, item.eta - 3) } : item))
    toast('Unit dispatched', `${selected.id} assigned to ${unit.id}`, 'emerald')
    log(`${unit.id} assigned to ${selected.id}`)
    queueAction('Incident dispatch', { incident: selected.id, convoy: unit.id })
  }

  const navigate = section => {
    setActiveNav(section)
    setNotificationsOpen(false)
    const targets = {
      Operations: 'operations-heading',
      Incidents: 'incident-panel',
      Fleet: 'fleet-panel',
      Supplies: 'supply-panel',
      Route: 'map-panel',
    }
    if (section === 'Route') {
      const convoy = convoys.find(item => item.status !== 'Standby') || convoys[0]
      if (convoy) setMapFocus({ position: convoy.pos, zoom: 14, token: Date.now() })
    }
    document.getElementById(targets[section])?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const selectSearchResult = result => {
    result.action?.()
    if (result.position) setMapFocus({ position: result.position, zoom: 14, token: Date.now() })
    setQuery(result.label)
    setSearchOpen(false)
  }

  return (
    <div className="aegis-shell">
      <aside className="rail">
        <div className="rail-brand"><ShieldCheck size={22} /></div>
        <nav aria-label="Primary navigation">
          <button className={`rail-button ${activeNav === 'Operations' ? 'active' : ''}`} title="Operations" aria-label="Operations" aria-current={activeNav === 'Operations' ? 'location' : undefined} onClick={() => navigate('Operations')}><LayoutDashboard size={19} /></button>
          <button className={`rail-button ${activeNav === 'Incidents' ? 'active' : ''}`} title="Incidents" aria-label="Incidents" aria-current={activeNav === 'Incidents' ? 'location' : undefined} onClick={() => navigate('Incidents')}><Siren size={19} /></button>
          <button className={`rail-button ${activeNav === 'Fleet' ? 'active' : ''}`} title="Fleet" aria-label="Fleet" aria-current={activeNav === 'Fleet' ? 'location' : undefined} onClick={() => navigate('Fleet')}><Truck size={19} /></button>
          <button className={`rail-button ${activeNav === 'Supplies' ? 'active' : ''}`} title="Supplies" aria-label="Supplies" aria-current={activeNav === 'Supplies' ? 'location' : undefined} onClick={() => navigate('Supplies')}><Boxes size={19} /></button>
          <button className={`rail-button ${activeNav === 'Route' ? 'active' : ''}`} title="Route" aria-label="Route" aria-current={activeNav === 'Route' ? 'location' : undefined} onClick={() => navigate('Route')}><Route size={19} /></button>
        </nav>
        <button className={`rail-button rail-settings ${settingsOpen ? 'active' : ''}`} title="Settings" aria-label="Settings" aria-expanded={settingsOpen} onClick={() => { setSettingsOpen(value => !value); setNotificationsOpen(false); setSearchOpen(false) }}><Settings size={19} /></button>
      </aside>

      <div className="app-frame">
        <header className="topbar">
          <div className="wordmark">
            <span>AEGIS</span><b>ONE</b>
            <small>Emergency operations</small>
          </div>
          <div className="header-status">
            <span className="status-dot" />
            <div><b>System live</b><small>Bengaluru · 4 sectors</small></div>
          </div>
          <div className="top-actions">
            <div className="search-wrap">
              <label className="global-search"><Search size={15} /><input aria-label="Search operations" placeholder="Search incidents, hubs, convoys" value={query} onFocus={() => setSearchOpen(true)} onBlur={() => setTimeout(() => setSearchOpen(false), 120)} onChange={event => { setQuery(event.target.value); setSearchOpen(true) }} onKeyDown={event => { if (event.key === 'Enter' && searchResults[0]) selectSearchResult(searchResults[0]); if (event.key === 'Escape') setSearchOpen(false) }} /></label>
              {searchOpen && query.trim() && <div className="search-results">
                {searchResults.length ? searchResults.map((result, index) => <button key={`${result.kind}-${result.label}-${index}`} onMouseDown={event => event.preventDefault()} onClick={() => selectSearchResult(result)}><span>{result.kind}</span><b>{result.label}</b><small>{result.detail}</small></button>) : <div className="search-empty">No matching operations</div>}
              </div>}
            </div>
            <button className={`icon-button ${offline ? 'offline' : ''}`} onClick={toggleOffline} title={offline ? 'Disable offline field mode' : 'Enable offline field mode'}>{offline ? <CloudOff size={17} /> : <Wifi size={17} />}</button>
            <button className="icon-button" title="Notifications" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen(value => !value); setSearchOpen(false) }}><Bell size={17} /><i /></button>
            {notificationsOpen && <div className="notification-popover"><div><b>Recent activity</b><span>{queue.length ? `${queue.length} queued updates` : 'All systems nominal'}</span></div>{logs.slice(0,4).map((item, index) => <p key={`${item}-${index}`}><i />{item}</p>)}{offline && <small>Offline mode is enabled. Changes are saved on this device.</small>}</div>}
            {settingsOpen && <div className="settings-popover"><b>Workspace settings</b><button onClick={() => setGrid(value => !value)}><span>Map grid overlay</span><strong>{grid ? 'On' : 'Off'}</strong></button><button onClick={toggleOffline}><span>Offline field mode</span><strong>{offline ? 'On' : 'Off'}</strong></button><small>Offline updates stay on this device; remote sync is not configured.</small><small>Map provider: {import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? 'Google Maps' : 'Backup map (API key not set)'}</small></div>}
            <button className="sos-button" onClick={() => setDrawer(true)}><CirclePlus size={16} />New SOS</button>
          </div>
        </header>

        <main className="workspace">
          <section className="operations">
            <div className="section-title" id="operations-heading">
              <div><span>Operations overview</span><h1>Bengaluru command grid</h1></div>
              <div className="title-actions">
                <button onClick={simulateCollapse}><AlertTriangle size={15} /> Simulate hazard</button>
                <button className="primary" onClick={() => setDrawer(true)}><Siren size={15} /> Intake incident</button>
              </div>
            </div>

            <div className="metric-grid">
              <article><div className="metric-icon blue"><Truck size={18} /></div><div><span>Active convoys</span><strong>{String(convoys.filter(item => item.status !== 'Standby').length).padStart(2,'0')}</strong></div><small>Live fleet</small></article>
              <article><div className="metric-icon green"><Users size={18} /></div><div><span>Civilians reached</span><strong>{reached.toLocaleString()}</strong></div><small>+42 today</small></article>
              <article><div className="metric-icon violet"><Route size={18} /></div><div><span>Average safe ETA</span><strong>{avgEta === null ? '—' : `${avgEta} min`}</strong></div><small>Across routes</small></article>
              <article><div className="metric-icon amber"><ShieldCheck size={18} /></div><div><span>Hazards avoided</span><strong>{avoided}</strong></div><small>Last 24 hours</small></article>
            </div>

            <div className="map-card" id="map-panel">
              <div className="map-card-header">
                <div><MapIcon size={16} /><b>Live incident map</b><span>{sos.length} active reports</span></div>
                <div className="map-controls">
                  <button className={grid ? 'active' : ''} aria-pressed={grid} onClick={() => setGrid(value => !value)}>Grid</button>
                  <button aria-label="Recenter map" onClick={() => setMapRefresh(value => value + 1)} title="Recenter map"><LocateFixed size={15} /></button>
                </div>
              </div>
              <div className="map-canvas">
                {import.meta.env.VITE_GOOGLE_MAPS_API_KEY && !googleMapUnavailable
                  ? <GoogleMapCanvas apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY} refresh={mapRefresh} focus={mapFocus} depots={depots} incidents={sorted} convoys={convoys} hazards={hazards} grid={grid} onSelectIncident={setSelected} onUnavailable={setGoogleMapUnavailable} />
                  : <MapContainer center={CENTER} zoom={12} zoomControl={false} className="leaflet-map" minZoom={10}>
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                    <MapController refresh={mapRefresh} focus={mapFocus} />
                    {grid && <Fragment>
                      <Polyline positions={[[12.90,77.54],[12.93,77.58],[12.965,77.61],[13.01,77.64],[13.05,77.68]]} pathOptions={{ color:'#263553', weight:2 }} />
                      <Polyline positions={[[12.89,77.58],[12.92,77.59],[12.96,77.60],[13.02,77.61],[13.08,77.60]]} pathOptions={{ color:'#263553', weight:2 }} />
                    </Fragment>}
                    {depots.map(depot => <Marker key={depot.id} position={depot.pos} icon={markerIcon('depot','D')}><Popup><b>{depot.name}</b><br />{depot.status}</Popup></Marker>)}
                    {sorted.map(item => <Marker key={item.id} position={item.pos} icon={markerIcon('sos','!')} eventHandlers={{ click: () => setSelected(item) }}><Popup><b>{item.id}</b><br />{item.location}<br /><strong>{item.civilians} civilians · {item.urgency}</strong></Popup></Marker>)}
                    {convoys.map((convoy, index) => <Fragment key={convoy.id}>
                      <Polyline positions={convoy.route} pathOptions={{ color: convoy.status === 'Rerouting' ? '#efb35b' : '#53d2a5', weight: 3, dashArray: convoy.status === 'Rerouting' ? '8 8' : undefined }} />
                      <Marker position={convoy.pos} icon={markerIcon('convoy', String(index + 1))}><Popup><b>{convoy.id}</b><br />ETA {convoy.eta} min · {convoy.status}</Popup></Marker>
                    </Fragment>)}
                    {hazards.map(hazard => <Fragment key={hazard.id}>
                      <Circle center={hazard.pos} radius={850} pathOptions={{ color:'#efb35b', fillColor:'#efb35b', fillOpacity:.10 }} />
                      <Marker position={hazard.pos} icon={markerIcon('hazard','!')}><Popup><b>{hazard.type}</b><br />{hazard.level}</Popup></Marker>
                    </Fragment>)}
                  </MapContainer>}
                {(!import.meta.env.VITE_GOOGLE_MAPS_API_KEY || googleMapUnavailable) && <div className="map-provider-note">{googleMapUnavailable ? 'Google Maps unavailable · backup map active' : 'Google Maps key not configured · backup map active'}</div>}
                {grid && <div className="radar-grid-overlay" />}
                <div className="map-location"><LocateFixed size={13} /><span>12.9716° N<br />77.5946° E</span></div>
                <div className="map-legend"><span><i className="green-dot" />Convoys</span><span><i className="rose-dot" />Incidents</span><span><i className="amber-dot" />Hazards</span></div>
                {rerouted && <div className="reroute-banner"><Activity size={15} /><div><b>Reroute in progress</b><span>Alternate corridor selected</span></div></div>}
              </div>
            </div>
          </section>

          <aside className="intel">
            <section className="intel-panel incident-panel" id="incident-panel">
              <div className="panel-header"><div><Siren size={16} /><b>Priority incidents</b></div><span>{sos.length} open</span></div>
              <div className="incident-list">
                {sorted.map((item, index) => (
                  <button className={`incident-row ${selected?.id === item.id ? 'selected' : ''}`} key={item.id} onClick={() => setSelected(item)}>
                    <span className={`priority-number ${item.urgency.toLowerCase()}`}>{String(index + 1).padStart(2,'0')}</span>
                    <div><b>{item.location}</b><small>{item.id} · {item.reported === 'now' ? 'just now' : `${item.reported} ago`} · {item.civilians} people</small></div>
                    <span className={`urgency ${item.urgency.toLowerCase()}`}>{item.urgency}</span>
                  </button>
                ))}
              </div>
            </section>

            {selected && <section className="intel-panel selected-panel">
              <div className="panel-header"><div><Cross size={16} /><b>Incident brief</b></div><span>{selected.id}</span></div>
              <div className="brief-body">
                <div className="brief-heading"><div className={`brief-icon ${selected.urgency.toLowerCase()}`}><Ambulance size={18} /></div><div><b>{selected.location}</b><span>{selected.type}</span></div></div>
                <div className="brief-stats"><div><span>People</span><b>{selected.civilians}</b></div><div><span>Priority</span><b>{selected.score}</b></div><div><span>Age</span><b>{selected.reported}</b></div></div>
                {selected.details && <p className="incident-notes">{selected.details}</p>}
                <button className="dispatch-button" onClick={dispatchIncident} disabled={Boolean(assignments[selected.id])}><Radio size={15} />{assignments[selected.id] ? `Assigned to ${assignments[selected.id]}` : 'Dispatch nearest unit'}<ChevronRight size={15} /></button>
              </div>
            </section>}

            <section className="intel-panel supply-panel" id="supply-panel">
              <div className="panel-header"><div><Boxes size={16} /><b>Supply readiness</b></div><span>3 hubs</span></div>
              <div className="supply-list">
                {depots.map(depot => (
                  <article key={depot.id}>
                    <div className="supply-name"><div className="supply-symbol"><PackageCheck size={14} /></div><div><b>{depot.name}</b><span>{depot.code}</span></div><em className={depot.status === 'Low stock' ? 'low' : ''}>{depot.status}</em></div>
                    <div className="stock-bars">
                      {['Water','Trauma','Food','Solar'].map((label, index) => <div key={label}><div><span>{label}</span><b>{depot.stock[index]}%</b></div><i><em style={{ width: `${depot.stock[index]}%` }} /></i></div>)}
                    </div>
                    <button onClick={() => restock(depot.id)}>Restock supplies</button>
                  </article>
                ))}
              </div>
            </section>

            <section className="intel-panel fleet-panel" id="fleet-panel">
              <div className="panel-header"><div><Truck size={16} /><b>Fleet units</b></div><span>{convoys.length} units</span></div>
              <div className="fleet-list">{convoys.map(convoy => <div key={convoy.id}><span className="fleet-unit-icon"><Truck size={12} /></span><b>{convoy.id}</b><small>{convoy.eta}m · {convoy.status}</small></div>)}</div>
            </section>
          </aside>
        </main>

        <footer className="statusbar">
          <span><i />Link 04 · Bengaluru mesh</span>
          <span>{connectionOnline ? (offline ? 'Field mode enabled' : 'Network connected') : 'No network connection'}{queue.length ? ` · ${queue.length} queued` : ''}</span>
          <LiveClock />
        </footer>
      </div>

      {drawer && <div className="drawer-backdrop" onMouseDown={event => event.target === event.currentTarget && setDrawer(false)}>
        <aside className="triage-drawer" role="dialog" aria-modal="true" aria-labelledby="triage-heading" tabIndex="-1">
          <div className="drawer-header"><div><Siren size={18} /><div><small>AI-assisted intake</small><b id="triage-heading">New SOS triage</b></div></div><button aria-label="Close SOS triage" onClick={() => setDrawer(false)}><X size={18} /></button></div>
          <form onSubmit={submitTriage}>
            <label>Incident location<input required value={form.location} onChange={event => setForm({ ...form, location: event.target.value })} placeholder="Location or landmark" /></label>
            <label>Incident type<select value={form.type} onChange={event => setForm({ ...form, type: event.target.value })}><option>Medical emergency</option><option>Flood / trapped civilians</option><option>Supply shortage</option><option>Building evacuation</option><option>Fire / structural hazard</option></select></label>
            <div className="form-grid"><label>Urgency<select value={form.urgency} onChange={event => setForm({ ...form, urgency: event.target.value })}><option>Critical</option><option>High</option><option>Medium</option><option>Low</option></select></label><label>Civilians affected<input type="number" min="1" max="500" value={form.civilians} onChange={event => setForm({ ...form, civilians: event.target.value })} /></label></div>
            <label>Field notes<textarea value={form.details} onChange={event => setForm({ ...form, details: event.target.value })} placeholder="Symptoms, access constraints, immediate hazards..." /></label>
            <div className="priority-preview"><span>Calculated priority</span><b>{calculatePriority(form.urgency, form.civilians)}</b></div>
            <button className="submit-triage" type="submit"><Ambulance size={16} />Run triage and queue incident</button>
          </form>
        </aside>
      </div>}

      {settingsOpen && <button className="popover-dismiss" aria-label="Close settings" onClick={() => setSettingsOpen(false)} />}

      <div className="toast-stack" role="status" aria-live="polite" aria-atomic="false">{toasts.map(toastItem => <div className={`toast ${toastItem.tone}`} key={toastItem.id}><AlertTriangle size={16} /><div><b>{toastItem.title}</b><span>{toastItem.detail}</span></div></div>)}</div>
    </div>
  )
}
