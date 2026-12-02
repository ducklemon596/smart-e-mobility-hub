/* Smart E-Mobility Hub — static MVP demo.
   One in-memory "operational state" (fixture demo-v3) shared by every screen, so an action in
   one module is visible in another (e.g. a simulated battery event hides V07 from Search).
   Screens and their alternative/exception states follow the report's wireframes WF-A00..WF-D03. */
(function () {
  'use strict';

  /* ================= helpers ================= */
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const hms = (s) => { s = ((s % 86400) + 86400) % 86400; return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
  const hm = (s) => hms(s).slice(0, 5);
  const toSec = (t) => { if (!t) return NaN; const p = t.split(':').map(Number); return p[0] * 3600 + p[1] * 60 + (p[2] || 0); };
  const mmss = (s) => `${pad(Math.floor(Math.max(0, s) / 60))}:${pad(Math.max(0, s) % 60)}`;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const ICON = {
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/></svg>',
    err: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  };

  /* ================= fixture (demo-v3) ================= */
  const HUBS = ['Metro Station', 'Campus A', 'Dormitory B', 'Library'];
  const DIST = {
    'Metro Station': { 'Metro Station': 0.1, 'Campus A': 1.2, 'Dormitory B': 0.8, 'Library': 1.0 },
    'Campus A': { 'Metro Station': 1.2, 'Campus A': 0.1, 'Dormitory B': 0.9, 'Library': 0.4 },
    'Dormitory B': { 'Metro Station': 0.8, 'Campus A': 0.9, 'Dormitory B': 0.1, 'Library': 0.7 },
    'Library': { 'Metro Station': 1.0, 'Campus A': 0.4, 'Dormitory B': 0.7, 'Library': 0.1 },
  };
  const MIN_USABLE = 30;          // configured minimum usable battery (BR-VEH1)
  const HOLD_MIN = 15;            // vehicle reservation hold (operator policy)
  const RETURN_HOLD_MIN = 7;      // destination slot hold during Return
  const CHARGE_RATE = 12;         // simulated charging rate, % per hour (configuration)

  function fixture(version) {
    return {
      fixture: version || 'demo-v3',
      version: 142,
      runId: Math.random().toString(36).slice(2, 7),
      vehicles: {
        V07: { id: 'V07', type: 'e-bike', battery: 82, hub: 'Metro Station', slot: 'M-04', serviceable: true, usage: 'Available', obs: toSec('08:10:00') },
        V12: { id: 'V12', type: 'e-scooter', battery: 64, hub: 'Metro Station', slot: 'M-06', serviceable: true, usage: 'Available', obs: toSec('08:10:00') },
        V05: { id: 'V05', type: 'e-bike', battery: 18, hub: 'Metro Station', slot: 'M-09', serviceable: true, usage: 'Available', obs: toSec('08:05:00') },
        V21: { id: 'V21', type: 'e-bike', battery: 22, hub: 'Campus A', slot: 'C-02', serviceable: true, usage: 'Available', obs: toSec('08:06:00') },
        V03: { id: 'V03', type: 'e-bike', battery: 91, hub: 'Dormitory B', slot: 'D-02', serviceable: true, usage: 'Available', obs: toSec('08:09:00') },
        V11: { id: 'V11', type: 'e-bike', battery: 12, hub: 'Dormitory B', slot: 'D-05', serviceable: true, usage: 'Available', obs: toSec('08:02:00') },
      },
      hubCap: { 'Metro Station': { cap: 12, free: 4 }, 'Campus A': { cap: 10, free: 3 }, 'Dormitory B': { cap: 10, free: 2 }, 'Library': { cap: 8, free: 0 } },
      returnHubs: [
        { hub: 'Campus A', free: 3, dist: 0.2, slot: 'C-07' },
        { hub: 'Library', free: 0, dist: 0.4, slot: null },
        { hub: 'Dormitory B', free: 5, dist: 0.9, slot: 'D-08' },
      ],
      reservation: null, pending: null, trip: null, receipt: null,
      seq: { res: 1042, trip: 551, evt: 2231, audit: 9912, pk: 3107, cr: 2053, inc: 305, ord: 403, sc: 104, res2: 202 },
      events: [], lastEvent: null,

      /* Module B */
      parking: {
        slots: { P01: 'free', P02: 'free', P03: 'free', P04: 'occupied', P05: 'free', P06: 'occupied', P07: 'free', P08: 'free', P09: 'free', P10: 'occupied', P11: 'free', P12: 'unavailable' },
        reservations: [],
      },
      charging: {
        battery: 24, readAt: toSec('08:08:32'),
        requests: [
          { id: 'CR-2049', vehicle: 'EV-021', owner: true, status: 'Rejected', point: 'None', window: 'No compatible point', target: 90, from: '09:00', by: '10:00', reason: 'No compatible in-service point' },
        ],
      },

      /* Module C (snapshot v142 · 09:42) */
      incidents: [
        { id: 'INC-301', target: 'M03', cause: 'CABLE_FAULT', where: 'Metro / charger M03', status: 'ACTIVE', response: 'Pending', occurred: '09:40', affected: 'session CS-201', last: 'Charging (stop unconfirmed)', owner: 'Parking / Charging (Thạch)' },
        { id: 'INC-302', target: 'V12', cause: 'BRAKE_FAULT', where: 'Metro / vehicle V12', status: 'ACTIVE', response: 'Complete', occurred: '09:12', affected: 'vehicle V12', last: 'OUT_OF_SERVICE', owner: 'Journey (Kim)' },
        { id: 'INC-303', target: 'M03', cause: 'INSPECTION', where: 'Metro / charger M03', status: 'ACTIVE', response: 'Complete', occurred: '09:41', affected: 'charger M03', last: 'Blocked', owner: 'Parking / Charging (Thạch)' },
        { id: 'INC-304', target: 'CH-C02', cause: 'COOLING_FAULT', where: 'Campus / charger CH-C02', status: 'ACTIVE', response: 'Complete', occurred: '08:55', affected: 'charger CH-C02', last: 'Out of service', owner: 'Parking / Charging (Thạch)' },
      ],
      incSel: 'INC-301',
      orders: [
        { id: 'R401', vehicle: 'V07', from: 'Metro', to: 'Campus', status: 'CREATED', protect: 'none yet', usage: 'Available', arrival: 'None' },
        { id: 'R402', vehicle: 'V18', from: 'Dormitory', to: 'Campus', status: 'STARTED', protect: 'Campus C07', usage: 'REDISTRIBUTING', arrival: 'not confirmed' },
      ],
      ordSel: 'R402',

      /* Module D */
      scenarios: [
        { id: 'SC-D101', hub: 'Metro', template: 'Demand surge', intensity: '1.5', duration: '120', seed: '48213', snapshot: 'v142', status: 'Saved', result: 'RES-D201' },
        { id: 'SC-D103', hub: 'Campus', template: 'Charging-demand surge', intensity: '1.3', duration: '90', seed: '71904', snapshot: 'v142', status: 'Saved', result: null },
      ],
      scSel: 'SC-D101',
      results: {},
    };
  }

  /* ================= app state ================= */
  const DEMO_DAY = '2026-11-03';
  const STORAGE_KEY = 'emobility-demo-v4';
  const S = fixture();
  let savedState = '';
  function saveState() {
    const data = JSON.stringify(S);
    if (data === savedState) return;
    savedState = data;
    try { sessionStorage.setItem(STORAGE_KEY, data); } catch { /* browser may disable storage */ }
  }
  function restoreState() {
    try {
      const data = sessionStorage.getItem(STORAGE_KEY);
      if (!data) return false;
      Object.assign(S, JSON.parse(data));
      savedState = data;
      return true;
    } catch { return false; }
  }
  const UI = {
    role: 'student', route: 'search', banner: null, modal: null,
    clockBase: toSec('08:14:32'), t0: Date.now(), offset: 0,
    search: { origin: 'Metro Station', dest: 'Campus A', dep: '08:15', type: 'Any', min: '30', at: null, errors: {} },
    pick: { input: 'V07', check: null },
    ret: { battery: '46', problem: false, text: '', errors: {} },
    evt: { type: 'battery', target: 'V07', battery: '18', at: '08:40:12', cause: 'BRAKE_FAULT', reason: 'Rider report', incident: '', evidence: 'Workshop check passed', hub: 'Metro Station', slot: 'M-04' },
    evtResult: null,
    park: { vehicle: 'EV-021', hub: 'Central Campus Hub', date: '2026-11-03', start: '09:00', dur: '180', sel: 'P03' },
    chg: { vehicle: 'EV-021', hub: 'Central Campus Hub', target: '70', from: '13:00', by: '17:30', ack: false, editing: null, errors: {}, refreshing: false },
    netFilter: 'All hubs',
    incFilter: 'ACTIVE',
    ordFilter: 'All orders',
    sc: { hub: 'Metro', template: 'Demand surge', intensity: '1.5', duration: '120', seed: '', errors: {} },
    run: { scenario: 'SC-D101', running: false, step: 0, steps: 24, timer: null },
  };
  const now = () => UI.clockBase + Math.floor((Date.now() - (S.epoch || UI.t0)) / 1000) + (S.clockOffset || 0) + UI.offset;



  /* ================= routes ================= */
  const ROUTES = {
    search: { role: 'student', path: 'student/search', nav: 'search', wf: 'WF-A01 (UC-A01)', title: 'Find a vehicle and hub' },
    reservation: { role: 'student', path: 'student/reservation', nav: 'reservation', wf: 'WF-A02 (UC-A02-R/C)', title: 'My reservation' },
    trip: { role: 'student', path: 'student/trip', nav: 'trip', wf: 'WF-A03 (UC-A03)', title: 'Pick up and active trip' },
    return: { role: 'student', path: 'student/return', nav: 'trip', wf: 'WF-A04 (UC-A04)', title: 'Return vehicle' },
    parking: { role: 'student', path: 'student/parking', nav: 'parking', wf: 'UI-B01 (UC-B01)', title: 'Parking Reservation' },
    charging: { role: 'student', path: 'student/charging', nav: 'charging', wf: 'UI-B02 (UC-B02)', title: 'Charging Request' },
    parkops: { role: 'operator', path: 'operator/parking', nav: 'parkops', wf: 'UC-B01-M/L/F', title: 'Parking bookings' },
    network: { role: 'operator', path: 'operator/network', nav: 'network', wf: 'WF-C01 (UC-C01)', title: 'Network Operations Dashboard' },
    schedule: { role: 'operator', path: 'operator/charging/schedule', nav: 'schedule', wf: 'UI-B03 (UC-B03)', title: 'Charging Schedule & Queue' },
    incidents: { role: 'operator', path: 'operator/incidents', nav: 'incidents', wf: 'WF-C02 (UC-C02)', title: 'Incident Management' },
    redistribution: { role: 'operator', path: 'operator/redistribution', nav: 'redistribution', wf: 'WF-C03 (UC-C03)', title: 'Vehicle Redistribution' },
    whatif: { role: 'operator', path: 'operator/what-if/scenarios', nav: 'whatif', wf: 'WF-D01 (UC-D01)', title: 'Scenario Setup' },
    run: { role: 'operator', path: 'operator/what-if/run', nav: 'whatif', wf: 'WF-D02 (UC-D02)', title: 'Run and Comparison' },
    recs: { role: 'operator', path: 'operator/what-if/results', nav: 'whatif', wf: 'WF-D03 (UC-D03)', title: 'Recommendations' },
    demodata: { role: 'operator', path: 'operator/demo-data', nav: 'demodata', wf: 'WF-A05 (UC-A05)', title: 'Simulation Data Tool' },
  };
  const MENU = {
    student: [['search', 'Search & Reserve'], ['reservation', 'My Reservation'], ['trip', 'Active Trip / Return'], ['parking', 'Parking'], ['charging', 'Charging']],
    operator: [['network', 'Network Dashboard'], ['schedule', 'Charging Schedule'], ['parkops', 'Parking bookings'], ['incidents', 'Incidents'], ['redistribution', 'Redistribution'], ['whatif', 'What-if Simulation'], ['demodata', 'Simulation Data Tool']],
  };
  const HOME = { student: 'search', operator: 'network' };

  function go(route, opts = {}) {
    const r = ROUTES[route];
    const suffix = opts.suffix ? '/' + opts.suffix : '';
    UI.banner = opts.banner || null;
    closeModal();
    UI.route = route; UI.suffix = opts.suffix || '';
    if (location.hash !== '#/' + r.path + suffix) location.hash = '#/' + r.path + suffix;
    UI.route = route; UI.suffix = opts.suffix || '';
    render();
    $('#content').focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }
  function fromHash() {
    const h = location.hash.replace(/^#\//, '');
    let best = null;
    for (const [k, r] of Object.entries(ROUTES)) if (h === r.path || h.startsWith(r.path + '/')) { if (!best || r.path.length > ROUTES[best].path.length) best = k; }
    if (!best) return { route: HOME[UI.role], suffix: '' };
    return { route: best, suffix: h.slice(ROUTES[best].path.length + 1) };
  }

  /* ================= UI primitives ================= */
  const banner = (tone, title, text) => ({ tone, title, text });
  function setBanner(tone, title, text) { UI.banner = banner(tone, title, text); render(); }
  function bannerHTML(b) {
    if (!b) return '';
    return `<div class="banner ${b.tone}" role="${b.tone === 'err' ? 'alert' : 'status'}">${ICON[b.tone === 'info' ? 'info' : b.tone] || ICON.info}
      <div><b>${esc(b.title)}</b>${b.text ? `<p>${esc(b.text)}</p>` : ''}</div>
      <button class="x" data-act="dismiss" aria-label="Dismiss message">${ICON.x}</button></div>`;
  }
  function toast(html) {
    const el = document.createElement('div');
    el.className = 'toast'; el.innerHTML = html;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }
  function openModal(m) { UI.modal = m; renderModal(); }
  function closeModal() { UI.modal = null; renderModal(); }
  function renderModal() {
    const root = $('#modal-root');
    if (!UI.modal) { root.innerHTML = ''; return; }
    const m = UI.modal;
    root.innerHTML = `<div class="overlay" data-act="overlay"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-title">
      <h2 id="m-title">${esc(m.title)}</h2>${m.body}
      <div class="btn-row end">${m.actions}</div></div></div>`;
    const first = root.querySelector('[data-autofocus]') || root.querySelector('input,select,textarea,button');
    first && first.focus();
  }
  const field = (label, inner, err, cls = '') => `<label class="field ${err ? 'invalid' : ''} ${cls}"><span>${label}</span>${inner}</label>${err ? `<p class="field-err">${esc(err)}</p>` : ''}`;
  const opts = (list, v) => list.map((o) => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`; }).join('');
  const battery = (b) => `<span class="battery ${b < MIN_USABLE ? 'low' : ''}"><span class="bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, b))}%"></i></span>${b} %</span>`;
  const head = (title, sub, extra = '') => `<div class="screen-head"><div><h2>${esc(title)}</h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</div>${extra}</div>`;

  /* ================= domain rules ================= */
  function vehicleStatus(v) {
    if (!v.serviceable || activeIncidents(v.id).length) return 'Out of service';
    const charge = S.charging.requests.find((r) => r.vehicle === v.id && ['Accepted', 'Charging'].includes(r.status));
    if (v.usage === 'Available' && charge) return charge.status === 'Charging' ? 'Charging' : 'Scheduled for charging';
    if (v.usage === 'Available' && now() - v.obs > 3600) return 'Battery reading stale';
    if (v.usage !== 'Available') return v.usage;
    if (v.battery < MIN_USABLE) return 'Needs charging';
    return 'Available';
  }
  const isAvailable = (v) => vehicleStatus(v) === 'Available' && !!v.hub;
  const hubVehicles = (h) => Object.values(S.vehicles).filter((v) => v.hub === h && v.usage !== 'InUse').length;

  /* ================= SCREENS ================= */
  const SCREENS = {};

  /* ---------- WF-A01 Search ---------- */
  SCREENS.search = () => {
    const f = UI.search, e = f.errors;
    const results = f.at != null ? runSearch() : [];
    const stale = f.at != null && now() - f.at > 180;
    const hubCards = HUBS.map((h) => {
      const c = S.hubCap[h], n = hubVehicles(h), free = freeHubSlots(h).length, full = free === 0;
      return `<div class="hub-card ${full ? 'full' : ''}"><h4>${h}</h4><p>${full ? `Full, 0 / ${c.cap} free` : `${free} / ${c.cap} slots free`}</p><p>${n} vehicle${n === 1 ? '' : 's'}</p></div>`;
    }).join('');
    let table;
    if (f.at == null) table = `<div class="empty">Enter journey criteria and press Search.</div>`;
    else if (!results.length) {
      const alt = Object.values(S.vehicles).filter((v) => isAvailable(v)).sort((a, b) => DIST[f.origin][a.hub] - DIST[f.origin][b.hub]);
      table = `<div class="banner" role="status">${ICON.info}<div><b>No exact match (A1)</b><p>No ${f.type === 'Any' ? 'vehicle' : esc(f.type)} with at least ${esc(f.min)} % near ${esc(f.origin)}. Suggestions: ${alt.length ? alt.slice(0, 2).map((v) => `${v.id} at ${v.hub} (${DIST[f.origin][v.hub]} km, ${v.battery} %)`).join('. ') : 'none'}, a lower minimum, or another vehicle type.</p></div><span></span></div>`;
    } else {
      table = `<div class="table-wrap"><table><thead><tr><th>Vehicle</th><th>Type</th><th>Battery</th><th>Pickup hub</th><th>Distance</th><th>Free slots</th><th>Battery updated</th><th><span class="sr-only">Action</span></th></tr></thead><tbody>
        ${results.map((v, i) => `<tr><td class="mono">${v.id}</td><td>${v.type}</td><td>${battery(v.battery)}</td><td>${v.hub}</td><td>${DIST[f.origin][v.hub]} km</td><td>${freeHubSlots(v.hub).length} / ${S.hubCap[v.hub].cap}</td><td>${hms(v.obs)}</td>
          <td><button class="btn sm ${i === 0 ? 'primary' : ''}" data-act="reserve" data-id="${v.id}">Reserve</button></td></tr>`).join('')}
      </tbody></table></div>`;
    }
    return `${head('Find a vehicle and hub')}${bannerHTML(UI.banner)}
      <form data-submit="search" novalidate>
        <div class="frow" style="--cols:5">
          <div>${field('Origin', `<select data-model="search.origin">${opts(HUBS, f.origin)}</select>`)}</div>
          <div>${field('Destination', `<select data-model="search.dest">${opts([['', 'Select a hub'], ...HUBS], f.dest)}</select>`, e.dest)}</div>
          <div>${field('Departure, today', `<input type="time" step="60" data-model="search.dep" value="${esc(f.dep)}">`, e.dep)}</div>
          <div>${field('Type', `<select data-model="search.type">${opts(['Any', 'e-bike', 'e-scooter'], f.type)}</select>`)}</div>
          <div>${field('Min battery %', `<input type="number" min="0" max="100" inputmode="numeric" data-model="search.min" value="${esc(f.min)}">`, e.min)}</div>
        </div>
        <div class="meta-row"><button class="btn primary" type="submit">Search</button>
          <span class="muted">${f.at != null ? `Updated ${hms(f.at)}` : ''}</span>
          ${stale ? `<span class="pill warn">Result may be stale (A3)</span> <button type="button" class="linkbtn" data-act="search-refresh">Refresh</button>` : ''}
        </div>
      </form>
      ${f.at != null && f.dest ? `<p class="note">Destination ${esc(f.dest)} · ${S.hubCap[f.dest] ? freeHubSlots(f.dest).length : 'Unknown'} free slots now</p>` : ''}
      ${table}
      <div class="card" style="margin-top:16px"><div class="card-head"><h3>Hubs</h3></div><div class="hub-cards">${hubCards}</div></div>`;
  };
  function runSearch() {
    const f = UI.search, min = Number(f.min);
    return Object.values(S.vehicles)
      .filter((v) => isAvailable(v) && v.battery >= min && (f.type === 'Any' || v.type === f.type))
      .sort((a, b) => DIST[f.origin][a.hub] - DIST[f.origin][b.hub] || b.battery - a.battery || a.id.localeCompare(b.id));
  }
  function validateSearch() {
    const f = UI.search, e = {};
    if (!f.dest) e.dest = 'Destination is required.';
    if (!f.dep || !Number.isFinite(toSec(f.dep))) e.dep = 'Departure is required.';
    else if (toSec(f.dep) + 59 < now()) e.dep = 'Departure cannot be in the past.';
    const m = Number(f.min);
    if (f.min === '' || !Number.isFinite(m) || m < 0 || m > 100) e.min = 'Enter 0–100.';
    f.errors = e;
    return !Object.keys(e).length;
  }

  /* ---------- WF-A02 Reservation ---------- */
  SCREENS.reservation = () => {
    const r = S.reservation, p = S.pending ? S.vehicles[S.pending] : null;
    const left = p ? `<div class="card"><div class="card-head"><h3>Confirm reservation</h3></div>
        <dl class="kv"><dt>Vehicle</dt><dd><span class="mono">${p.id}</span>, ${p.type}, ${p.battery} %</dd><dt>Pickup hub</dt><dd>${p.hub}, slot <span class="mono">${p.slot}</span></dd><dt>Hold time</dt><dd>${HOLD_MIN} min (operator policy)</dd></dl>
        <div class="btn-row"><button class="btn" data-act="pending-cancel">Cancel</button><button class="btn primary grow" data-act="reserve-confirm">Confirm reservation</button></div></div>`
      : `<div class="card"><div class="card-head"><h3>Confirm reservation</h3></div><div class="empty">No vehicle selected.<br><button class="btn" data-act="nav" data-to="search">Search &amp; Reserve</button></div></div>`;
    const right = r ? `<div class="card"><div class="card-head"><h3>Active reservation</h3><span class="badge ok">ACTIVE</span></div>
        <dl class="kv"><dt>Reservation</dt><dd class="mono">${r.id}</dd><dt>Vehicle</dt><dd><span class="mono">${r.vehicle}</span>, ${S.vehicles[r.vehicle].hub}, <span class="mono">${S.vehicles[r.vehicle].slot}</span></dd><dt>Expires</dt><dd>${hm(r.expires)} (operational clock)</dd></dl>
        <p class="big" data-countdown="${r.expires}">${mmss(r.expires - now())} remaining</p>
        <div class="btn-row"><button class="btn danger" data-act="res-cancel">Cancel</button><button class="btn primary grow" data-act="nav" data-to="trip">Go to pick-up</button></div></div>`
      : `<div class="card"><div class="card-head"><h3>Active reservation</h3><span class="badge mute">NONE</span></div><div class="empty">You have no active reservation.</div></div>`;
    return `${head('My reservation')}${bannerHTML(UI.banner)}<div class="grid g2">${left}${right}</div>`;
  };
  function confirmReservation() {
    const id = S.pending, v = S.vehicles[id];
    if (S.reservation && S.reservation.vehicle === id) { S.pending = null; return setBanner('info', 'Repeated request (A3)', 'The same request was already processed, so the existing reservation is shown. No second hold.'); }
    if (S.reservation) return setBanner('warn', 'One reservation at a time (BR-A02-2)', `You already hold ${S.reservation.id}. Cancel it before reserving another vehicle.`);
    if (!v || !isAvailable(v)) { S.pending = null; return setBanner('err', 'Vehicle no longer available (E2)', `${id} is now ${v ? vehicleStatus(v).toLowerCase() : 'unknown'}. No reservation was created. Choose another vehicle.`); }
    const id2 = 'R-' + S.seq.res++;
    S.reservation = { id: id2, vehicle: id, expires: now() + HOLD_MIN * 60, at: now() };
    changed();
    v.usage = 'Reserved'; S.pending = null;
    toast(`<b>${id2}</b> confirmed, ${id} held for ${HOLD_MIN} min`);
    setBanner('ok', `Reservation ${id2} confirmed`, `${id} is Reserved for you at ${v.hub}, slot ${v.slot}.`);
  }
  function releaseReservation(kind) {
    const r = S.reservation; if (!r) return;
    const v = S.vehicles[r.vehicle]; if (v.usage === 'Reserved') v.usage = 'Available';
    S.reservation = null;
    changed();
    UI.pick.check = null;
    return { r, v };
  }

  /* ---------- WF-A03 Pick-up ---------- */
  SCREENS.trip = () => {
    const r = S.reservation, t = S.trip, c = UI.pick.check;
    let left;
    if (r) {
      const v = S.vehicles[r.vehicle];
      left = `<div class="card"><div class="card-head"><h3>Pick up <span class="mono">${r.id}</span></h3></div>
        <dl class="kv"><dt>Reserved</dt><dd><span class="mono">${v.id}</span>, ${v.type}, slot <span class="mono">${v.slot}</span></dd><dt>Expires</dt><dd>${hm(r.expires)}, <span data-countdown="${r.expires}">${mmss(r.expires - now())}</span> left</dd></dl>
        <form data-submit="pick-check" class="inline-field" style="margin-top:12px" novalidate>
          ${field('Vehicle ID on the vehicle', `<input data-model="pick.input" value="${esc(UI.pick.input)}" autocomplete="off" spellcheck="false">`)}
          <button class="btn" type="submit">Check</button></form>
        ${c ? `<div class="result-box ${c.tone}">${c.html}</div>` : ''}
        <div class="btn-row"><button class="btn" data-act="pick-cancel">Cancel</button><button class="btn primary grow" data-act="pick-confirm" ${c && c.tone === 'ok' ? '' : 'disabled'}>Confirm departure</button></div></div>`;
    } else {
      left = `<div class="card"><div class="card-head"><h3>Pick up</h3></div><div class="empty">${t ? 'Pick-up done, your trip is active.' : 'No reservation to pick up.'}${t ? '' : `<br><button class="btn" data-act="nav" data-to="search">Search &amp; Reserve</button>`}</div></div>`;
    }
    const right = t ? `<div class="card"><div class="card-head"><h3>Active trip</h3><span class="badge">IN USE</span></div>
        <dl class="kv"><dt>Trip</dt><dd class="mono">${t.id}</dd><dt>Vehicle</dt><dd><span class="mono">${t.vehicle}</span>, ${S.vehicles[t.vehicle].type}</dd><dt>Started</dt><dd>${hm(t.start)} at ${t.from}</dd><dt>Battery</dt><dd>${t.battery} % at start</dd></dl>
        <div class="btn-row"><button class="btn primary block" data-act="nav" data-to="return">Return vehicle</button></div></div>`
      : `<div class="card"><div class="card-head"><h3>Active trip</h3><span class="badge mute">NONE</span></div><div class="empty">No active trip.</div></div>`;
    return `${head('Pick up and active trip')}${bannerHTML(UI.banner)}<div class="grid g2">${left}${right}</div>
      `;
  };
  function pickCheck() {
    const r = S.reservation; const id = UI.pick.input.trim().toUpperCase(); const v = S.vehicles[id];
    if (!id) UI.pick.check = { tone: 'err', html: 'Enter the ID printed on the vehicle.' };
    else if (id !== r.vehicle) UI.pick.check = { tone: 'warn', html: `<b>Wrong vehicle (A1)</b><br>You entered ${esc(id)}. Your reserved vehicle is ${r.vehicle} at slot ${S.vehicles[r.vehicle].slot}. Nothing changed.` };
    else if (!v.serviceable) UI.pick.check = { tone: 'err', html: `<b>Vehicle unavailable (E3)</b><br>${id} has a reported fault. It stays blocked. Find another vehicle.` };
    else UI.pick.check = { tone: 'ok', html: `Matches your reservation<br>Serviceable, at ${v.hub}` };
    render();
  }
  function pickConfirm() {
    const r = S.reservation;
    if (!r) return setBanner('err', 'Not your reservation (E1)', 'No active reservation for your account matches this vehicle. Nothing changed.');
    if (now() > r.expires) { expireReservation(); return; }
    const v = S.vehicles[r.vehicle];
    if (!UI.pick.check || UI.pick.check.tone !== 'ok' || UI.pick.input.trim().toUpperCase() !== r.vehicle) return setBanner('warn', 'Check the vehicle ID');
    if (!v.serviceable || activeIncidents(v.id).length || v.usage !== 'Reserved' || !v.slot || v.battery < MIN_USABLE || now() - v.obs > 3600) return setBanner('err', 'Vehicle unavailable (E3)', `${v.id} has a reported fault. It stays blocked. Find another vehicle.`);
    S.trip = { id: 'T-' + S.seq.trip++, vehicle: v.id, start: now(), from: v.hub, battery: v.battery, resId: r.id };
    v.usage = 'InUse'; v.hub = null; v.slot = null;
    S.reservation = null; changed(); UI.pick.check = null; S.receipt = null;
    UI.ret = { battery: String(Math.max(0, S.trip.battery - 36)), problem: false, text: '', errors: {} };
    holdReturn('Campus A');
    toast(`Trip <b>${S.trip.id}</b> started, ${S.trip.resId} consumed`);
    setBanner('ok', `Trip ${S.trip.id} started`, `${S.trip.vehicle} is InUse. ${S.trip.resId} was consumed and the origin slot released in the same transaction.`);
  }
  function expireReservation() {
    const r = S.reservation; if (!r) return;
    const { v } = releaseReservation();
    UI.banner = banner('warn', 'Reservation expired (A2)', `${r.id} expired at ${hm(r.expires)} and ${v.id} was released under the availability rules. Search again.`);
    render();
  }

  /* ---------- WF-A04 Return ---------- */
  SCREENS.return = () => {
    const t = S.trip, rc = S.receipt, f = UI.ret;
    if (!t && !rc) return `${head('Return vehicle')}${bannerHTML(UI.banner)}<div class="card"><div class="empty">No active trip to return.<br><button class="btn" data-act="nav" data-to="search">Search &amp; Reserve</button></div></div>`;
    const tripId = t ? t.id : rc.trip;
    updateReturnHubs();
    const hold = S.returnHold;
    const sel = S.returnHubs.find((h) => h.hub === hold?.hub);
    const rows = S.returnHubs.map((h) => {
      const chosen = h.hub === hold?.hub, full = h.free === 0 && !chosen;
      return `<tr class="${full ? 'dim' : 'selectable'} ${chosen ? 'selected' : ''}" ${full ? '' : `data-act="ret-hub" data-hub="${h.hub}"`}>
        <td style="width:44px;text-align:center"><input class="radio" type="radio" name="rhub" aria-label="${h.hub}" ${chosen ? 'checked' : ''} ${full || !t ? 'disabled' : ''}></td>
        <td>${chosen ? `<b>${h.hub}</b>` : h.hub}</td><td>${full ? 'Full' : h.free + ' free'}</td><td>${h.dist} km</td><td>${full ? 'Unavailable' : chosen ? 'Selected' : ''}</td></tr>`;
    }).join('');
    const holdTxt = t && sel ? `<p class="note">Slot ${hold.slot} is held for you until ${hm(hold.until)}.</p>` : '';
    const receipt = rc ? `<div class="card"><div class="card-head"><h3>Receipt</h3><span class="badge ok">COMPLETED</span></div>
        <dl class="kv"><dt>Trip</dt><dd class="mono">${rc.trip}</dd><dt>From</dt><dd>${rc.from}, ${hm(rc.start)}</dd><dt>To</dt><dd>${rc.to}, slot <span class="mono">${rc.slot}</span>, ${hm(rc.end)}</dd><dt>Battery</dt><dd>${rc.battery} %</dd><dt>Vehicle</dt><dd>${esc(rc.state)}</dd></dl>
        ${rc.reason ? `<p class="note">${esc(rc.reason)}</p>` : ''}
        <div class="btn-row"><button class="btn block" data-act="nav" data-to="search">Back to search</button></div></div>`
      : `<div class="card sunken"><div class="card-head"><h3>Receipt</h3><span class="badge mute">PENDING</span></div><div class="empty">The receipt appears after the return is confirmed.</div></div>`;
    return `${head('Return vehicle, trip ' + tripId)}${bannerHTML(UI.banner)}
      <div class="card"><div class="card-head"><h3>1&nbsp; Choose destination hub</h3></div>
        <div class="table-wrap"><table><thead><tr><th></th><th>Hub</th><th>Free slots</th><th>Distance</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${holdTxt}</div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><div class="card-head"><h3>2&nbsp; Confirm return</h3></div>
          <form data-submit="return" novalidate class="fields">
            <div>${field('Final battery (%)', `<input type="number" min="0" max="100" inputmode="numeric" data-model="ret.battery" value="${esc(f.battery)}" ${t ? '' : 'disabled'}>`, f.errors.battery)}</div>
            <label class="check"><input type="checkbox" data-model="ret.problem" ${f.problem ? 'checked' : ''} ${t ? '' : 'disabled'}> Report a problem with this vehicle</label>
            ${field('Problem (optional)', `<input data-model="ret.text" placeholder="e.g. brake noise" value="${esc(f.text)}" ${t && f.problem ? '' : 'disabled'}>`, '', t && f.problem ? '' : 'readonly')}
            <div class="btn-row" style="margin-top:6px"><button type="button" class="btn" data-act="ret-change" ${t ? '' : 'disabled'}>Change hub</button><button class="btn primary grow" type="submit" ${t ? '' : 'disabled'}>Confirm return</button></div>
          </form></div>
        ${receipt}</div>`;
  };
  function confirmReturn() {
    const t = S.trip, f = UI.ret;
    if (!t) { return setBanner('info', 'Repeated return (A4)', 'Already completed, so the existing receipt is shown. Nothing is checked in twice.'); }
    const hold = S.returnHold;
    if (!hold || now() >= hold.until) {
      releaseReturnHold();
      return setBanner('warn', 'Hold expired or missing', 'Choose a destination. Your trip stays open.');
    }
    if (!safeHubSlot(hold.hub, hold.slot)) {
      releaseReturnHold();
      return setBanner('warn', 'Slot no longer usable', 'Choose another destination. Your trip stays open.');
    }
    const sel = hold;
    const b = Number(f.battery);
    if (f.battery === '' || !Number.isInteger(b) || b < 0 || b > 100) { f.errors = { battery: 'Enter a whole number from 0 to 100.' }; return setBanner('err', 'Invalid battery (E2)', `Enter a value from 0 to 100. Your trip and hold ${sel.slot} are kept until ${hm(hold.until)}.`); }
    f.errors = {};
    const v = S.vehicles[t.vehicle];
    v.hub = sel.hub; v.slot = sel.slot; v.battery = b; v.obs = now();
    let state = 'Available', reason = '';
    if (f.problem) { v.serviceable = false; v.usage = 'Available'; recordIncident(v.id, 'RIDER_REPORT', f.text || 'Problem reported on return', true); state = 'Unavailable, service issue reported'; reason = `Problem reported${f.text ? ': “' + f.text + '”' : ''}. An incident is opened for the operator. ${v.id} stays unavailable.`; }
    else { v.usage = 'Available'; if (b < MIN_USABLE) { state = 'Needs charging'; reason = `Charging required, A2: ${v.id} stays on slot ${sel.slot} for charging and is not shown as available until charging ends.`; } }
    S.returnHold = null;
    S.receipt = { trip: t.id, from: t.from, start: t.start, to: sel.hub, slot: sel.slot, end: now(), battery: b, state, reason };
    S.trip = null;
    evaluateCharging();
    changed();
    toast(`Trip <b>${t.id}</b> closed at ${sel.hub}`);
    setBanner('ok', 'Return completed', `${t.id} is closed. ${v.id} occupies slot ${sel.slot} at ${sel.hub}.`);
  }

  /* ---------- WF-A05 Simulation Data Tool ---------- */
  const EVT_TYPES = [['battery', 'Battery reading'], ['failure', 'Failure'], ['recovery', 'Recovery'], ['presence', 'Presence'], ['departure', 'Departure']];
  SCREENS.demodata = () => {
    const f = UI.evt, v = S.vehicles[f.target];
    const openInc = activeIncidents(f.target);
    const selectedIncident = openInc.find((i) => i.id === f.incident) || openInc[0];
    let specific = '';
    if (f.type === 'battery') specific = `<div class="frow">${field('Battery (%)', `<input type="number" data-model="evt.battery" data-live value="${esc(f.battery)}">`)}${field('Observed at', `<input type="time" step="1" data-model="evt.at" data-live value="${esc(f.at)}">`)}</div>`;
    if (f.type === 'failure') specific = `<div class="frow">${field('Cause', `<select data-model="evt.cause" data-live>${opts(['BRAKE_FAULT', 'BATTERY_FAULT', 'LOCK_FAULT', 'CABLE_FAULT', 'UNSAFE_SLOT'].map((c) => [c, human(c)]), f.cause)}</select>`)}${field('Reason', `<input data-model="evt.reason" data-live value="${esc(f.reason)}">`)}</div>`;
    if (f.type === 'recovery') specific = `<div class="frow">${field('Incident', `<select data-model="evt.incident" data-live>${openInc.length ? opts(openInc.map((i) => [i.id, `${i.id} ${human(i.cause)}`]), selectedIncident?.id) : '<option value="">No open incident</option>'}</select>`)}${field('Evidence', `<input data-model="evt.evidence" data-live value="${esc(f.evidence)}">`)}</div>`;
    if (f.type === 'presence') specific = `<div class="frow">${field('Observed at', `<input type="time" step="1" data-model="evt.at" data-live value="${esc(f.at)}">`)}</div>`;
    if (f.type === 'departure') specific = `<div class="frow">${field('Observed at', `<input type="time" step="1" data-model="evt.at" data-live value="${esc(f.at)}">`)}</div>`;
    if (['presence', 'departure'].includes(f.type)) {
      specific += field('Reference (request, booking, or order ID)', `<input data-model="evt.reference" value="${esc(f.reference)}">`);
      specific += field('Observed slot or charger', `<input data-model="evt.slot" value="${esc(f.slot)}">`);
      specific += `<label class="check"><input type="checkbox" data-model="evt.connected" ${f.connected ? 'checked' : ''}> Cable connected (clear for departure)</label>`;
    }
    const r = UI.evtResult;
    const rTone = r ? (r.status === 'ACCEPTED' ? 's-green' : r.status === 'REJECTED' ? 's-red' : 's-grey') : 's-grey';
    const result = r ? `<div class="card-head"><h3>Last event</h3><span class="chip ${rTone}">${human(r.status)}</span></div>
        <p class="rec-why" style="margin-top:0">${esc(r.note)}</p><dl class="kv">${r.rows.map(([k, val]) => `<dt>${k}</dt><dd>${esc(val)}</dd>`).join('')}</dl>`
      : `<div class="card-head"><h3>Last event</h3></div><div class="empty">None</div>`;
    const st = v ? vehicleStatus(v) : activeIncidents(f.target).length ? 'Out of service' : 'In service';
    const stTone = st === 'Available' ? 's-green' : st === 'Out of service' ? 's-red' : 's-amber';
    return `${head('Simulation data', `Demo data ${S.fixture}, state v${S.version}`)}${bannerHTML(UI.banner)}
      <div class="grid chg-main">
        <div class="card"><div class="card-head"><h3>Simulated event</h3></div>
          <form data-submit="event" class="fields" novalidate>
            <div class="seg" role="radiogroup" aria-label="Event type">${EVT_TYPES.map(([k, l]) => `<button type="button" role="radio" aria-checked="${f.type === k}" data-act="evt-type" data-v="${k}">${l}</button>`).join('')}</div>
            ${field('Target', `<select data-model="evt.target" data-rerender>${opts([...Object.keys(S.vehicles), 'EV-021', ...chargerTargets()], f.target)}</select>`)}
            ${specific}
            ${field('Event ID (optional, use the same ID to replay)', `<input data-model="evt.eventId" value="${esc(f.eventId)}">`)}
            <div class="est info" id="evt-preview">${previewHTML()}</div>
            <div class="btn-row" style="margin-top:2px"><button type="button" class="btn" data-act="evt-cancel">Clear</button><button class="btn primary grow" type="submit">Send event</button></div>
          </form></div>
        <div class="stack">
          <div class="card"><div class="card-head"><div><h3>${esc(f.target)}</h3><p class="sub">${v ? v.hub || 'In transit' : ''}</p></div><span class="chip ${stTone}">${st}</span></div>
            ${v ? `<div class="batt-legend"><span>Battery <b>${v.battery}%</b></span><span>Read at <b>${hms(v.obs)}</b></span></div>` : ''}</div>
          <div class="card">${result}</div>
        </div></div>
      <div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Demo data</h3><p class="sub">Run ${esc(S.runId)}</p></div></div>
        <div class="demo-row">${field('Fixture', `<select id="fixture">${opts(['demo-v3', 'demo-v2'], S.fixture)}</select>`)}
          <button class="btn" data-act="seed">Seed</button><button class="btn danger" data-act="reset">Reset</button></div></div>`;
  };
  const previewHTML = () => `${ICON.info}<div>${eventPreview().replace('<b>Preview</b>', '<b>Preview</b><span>')}</span></div>`;
  function eventPreview() {
    const f = UI.evt;
    return '<b>Preview</b>' + esc(human(f.type) + ' observation for ' + f.target) + '. The observation is checked against current demo state.';
  }
  function changed() {
    S.version += 1;
    S.observedAt = now();
  }
  const activeIncidents = (target) => S.incidents.filter((i) => i.target === target && i.status === 'ACTIVE');

  function chargerTargets() {
    return [...new Set(['CP-04', 'CP-07', 'M03', 'CH-C02',
      ...S.charging.requests.filter(liveCharge).map((r) => r.point),
      ...S.orders.filter((o) => o.status === 'STARTED').map((o) => pointFor(fullHub(o.to), o.destSlot)),
    ])];
  }

  function recordIncident(target, cause, reason, handled = false) {
    const prior = activeIncidents(target).find((i) => i.cause === cause);
    if (prior) return prior;
    const vehicle = S.vehicles[target];
    const i = { id: 'INC-' + S.seq.inc++, target, cause, reason, where: vehicle?.hub || target,
      status: 'ACTIVE', response: handled ? 'Complete' : 'Pending', occurred: hm(now()),
      affected: target, last: 'Blocked', owner: vehicle || target === 'EV-021' ? 'Journey' : 'Parking / Charging' };
    S.incidents.unshift(i);
    if (vehicle) vehicle.serviceable = false;
    for (const r of S.charging.requests.filter((r) => r.point === target || r.vehicle === target)) {
      if (r.status === 'Charging') finishCharge(r, 'Interrupted', 'Incident ' + i.id);
      else if (r.status === 'Accepted') {
        r.status = 'Queued';
        r.point = 'None';
        r.window = 'Pending';
        r.connected = false;
        r.reason = 'Allocation invalidated by ' + i.id;
      }
    }
    changed();
    evaluateCharging();
    return i;
  }

  function resolveIncident(i, evidence) {
    if (!i || i.status !== 'ACTIVE' || i.response !== 'Complete' || !evidence.trim()) return false;
    i.status = 'RESOLVED';
    i.evidence = evidence;
    i.resolvedAt = now();
    if (!activeIncidents(i.target).length && S.vehicles[i.target]) S.vehicles[i.target].serviceable = true;
    changed();
    evaluateCharging();
    return true;
  }

  function submitEvent() {
    const f = UI.evt, v = S.vehicles[f.target];
    const incident = f.type === 'recovery' && (S.incidents.find((i) => i.id === f.incident && i.target === f.target)
      || activeIncidents(f.target)[0]);
    const details = {
      battery: [f.battery, f.at], failure: [f.cause, f.reason], recovery: [incident?.id, f.evidence],
      presence: [f.at, f.slot, f.reference, f.connected], departure: [f.at, f.slot, f.reference, f.connected],
    };
    const payload = JSON.stringify([f.type, f.target, details[f.type]]);
    const replay = S.events.find((e) => f.eventId?.trim() ? e.id === f.eventId.trim() : e.payload === payload);
    const show = (status, note, event) => {
      UI.evtResult = { status, note, rows: [['Version', 'v' + (event?.version || S.version)], ...(event ? [['Event', event.id], ['Audit', event.audit]] : [])] };
      setBanner(status === 'REJECTED' ? 'err' : 'info', human(status), note);
    };
    const reject = (note) => show('REJECTED', note);
    const id = f.eventId?.trim();
    if (id && !/^[a-z0-9_-]{1,40}$/i.test(id)) return reject('Event ID must use letters, digits, dashes or underscores.');
    if (replay) return replay.payload === payload ? show('DUPLICATE', replay.note, replay) : reject('The event ID is already associated with different evidence.');
    const at = toSec(f.at);
    let note;
    if (f.type === 'battery') {
      const b = Number(f.battery), seen = v ? v.obs : S.charging.readAt;
      if ((!v && f.target !== 'EV-021') || f.battery === '' || !Number.isFinite(b) || b < 0 || b > 100 || !Number.isFinite(at)) return reject('Enter a valid vehicle, observation time and battery (0–100%).');
      if (at <= seen) return reject('This observation is older than the current reading.');
      if (at > now() + 60) return reject('The observation cannot be in the future.');
      if (v) Object.assign(v, { battery: b, obs: at });
      else { S.charging.battery = b; S.charging.readAt = at; }
      note = 'Battery updated.';
    } else if (f.type === 'failure') {
      if (!f.reason.trim()) return reject('Enter the observed cause and reason.');
      if (f.cause === 'BRAKE_FAULT' && !v && f.target !== 'EV-021') return reject('A brake fault needs a vehicle target.');
      note = recordIncident(f.target, f.cause, f.reason).id + ' recorded.';
    } else if (f.type === 'recovery') {
      const i = incident;
      if (!resolveIncident(i, f.evidence)) return reject('Recovery needs matching incident, confirmed handling and restoration evidence.');
      note = i.id + ' resolved.';
    } else if (['presence', 'departure'].includes(f.type)) {
      if (!Number.isFinite(at) || !f.reference?.trim() || !f.slot.trim()) return reject('Enter the observation time, slot and related request, booking or order.');
      const r = S.charging.requests.find((x) => x.id === f.reference.trim() && x.vehicle === f.target);
      const booking = S.parking.reservations.find((x) => x.id === f.reference.trim() && x.vehicle === f.target && x.status === 'Checked in');
      const o = S.orders.find((x) => x.id === f.reference.trim() && x.vehicle === f.target && x.status === 'CREATED');
      const slot = f.slot.trim().toUpperCase();
      if (at > now() + 60) return reject('The observation cannot be in the future. Use the operational clock.');
      if (r && at < (r.observedAt ?? -1)) return reject('The observation is stale.');
      if (f.type === 'presence' && r && r.status === 'Accepted' && [r.point, r.slot].includes(slot) && f.connected) {
        if (activeIncidents(r.point).length || activeIncidents(r.vehicle).length || at < r.start || at >= Math.min(r.end, r.start + 900) || !physicalSlotAvailable(r.hub, r.slot, r.start, r.end, r.vehicle, r.id)) return reject('The slot, connection, safety or scheduled arrival check failed.');
        r.connected = true;
        r.observedAt = at;
        note = 'Connection confirmed for ' + r.id + '.';
      } else if (f.type === 'departure' && !f.connected && r && !r.shared && r.occupied && [r.point, r.slot].includes(slot) && r.status !== 'Charging') {
        r.occupied = false;
        r.observedAt = at;
        if (r.booking) {
          const linked = S.parking.reservations.find((x) => x.id === r.booking && x.status === 'Checked in');
          if (linked) completeParking(linked, at, 'Simulated departure');
        }
        note = 'Verified departure released the linked occupancy.';
      } else if (f.type === 'departure' && !f.connected && booking && booking.slot === slot && at >= booking.arrivedAt && !chargingAt(booking)) {
        completeParking(booking, at, 'Simulated departure');
        note = 'Verified departure released ' + booking.id + '.';
      } else if (f.type === 'departure' && !f.connected && o && v?.slot === slot && at >= (o.createdAt || 0) && startOrder(o)) {
        note = 'Departure verified and ' + o.id + ' started.';
      } else {
        return reject('The observation does not match an eligible connection, occupancy or departure.');
      }
    } else return reject('Unsupported event type.');
    changed();
    let eventId = id;
    if (!eventId) {
      do { eventId = 'E-' + S.seq.evt++; } while (S.events.some((e) => e.id === eventId));
    }
    if (incident) f.incident = incident.id;
    const event = { id: eventId, audit: 'AU-' + S.seq.audit++, version: S.version, payload, note, source: 'Operator demo', at: now() };
    S.events.unshift(event);
    evaluateCharging();
    show('ACCEPTED', note, event);
  }

  /* ---------- UI-B01 Parking ---------- */
  const fmtDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmtDur = (min) => { const h = Math.floor(min / 60), m = min % 60; return h && m ? `${h}h${m}min` : h ? `${h}h` : `${m}min`; };
  const PRIVATE_HUBS = ['Central Campus Hub', 'Metro Interchange Hub'];
  const pointFor = (hub, slot) => PRIVATE_HUBS.includes(hub)
    ? (hub === PRIVATE_HUBS[0] ? 'CP-' : 'MP-') + slot.slice(1)
    : 'CH-' + slot;
  const overlaps = (a, b, x, y) => a < y && x < b;
  const liveCharge = (r) => ['Accepted', 'Charging'].includes(r.status);
  const chargingAt = (b) => S.charging.requests.some((r) => r.hub === b.hub && r.slot === b.slot && r.status === 'Charging');
  function physicalSlotAvailable(hub, slot, a, b, vehicle, exceptId) {
    if (!slot) return false;
    if (PRIVATE_HUBS.includes(hub)) {
      if (S.parking.slots[slot] !== 'free' || !safeHubSlot(hub, slot) || S.parking.blocks?.includes(hub + '/' + slot)) return false;
      if (OTHER_BOOKINGS.some(([sid, start, end]) => hub === PRIVATE_HUBS[0] && sid === slot && overlaps(a, b, toSec(start), toSec(end)))) return false;
    } else if (!S.hubCap[hub] || S.vehicles[vehicle]?.slot !== slot) return false;
    const occupation = S.parking.reservations.some((r) => r.id !== exceptId && r.hub === hub && r.slot === slot
      && r.dateKey === DEMO_DAY && r.vehicle !== vehicle
      && (r.status === 'Checked in' || (r.status === 'Confirmed' && overlaps(a, b, toSec(r.start), toSec(r.end)))));
    return !occupation && !S.charging.requests.some((r) => r.id !== exceptId && r.hub === hub && r.slot === slot
      && (r.occupied && r.vehicle !== vehicle || liveCharge(r) && overlaps(a, b, r.start, r.end)));
  }
  function completeParking(r, at, source) {
    Object.assign(r, { status: 'Completed', departedAt: at, departureSource: source, overstay: at > toSec(r.end) });
    for (const q of S.charging.requests) {
      if (q.vehicle === r.vehicle && q.hub === r.hub && q.slot === r.slot && q.status !== 'Charging') q.occupied = false;
    }
    changed();
  }

  function parkInterval(f = UI.park) { const s = toSec(f.start); return [s, s + Number(f.dur) * 60]; }
  // Availability for the chosen interval: fixed blocks, time-dependent bookings by others, and my own bookings.
  const OTHER_BOOKINGS = [['P02', '07:00', '10:00'], ['P07', '12:00', '15:30'], ['P11', '13:00', '18:00'], ['P05', '17:00', '21:00']];
  function slotState(id, f = UI.park) {
    const base = S.parking.slots[id];
    if (base === 'unavailable' || !safeHubSlot(f.hub, id) || S.parking.blocks?.includes(f.hub + '/' + id)) return 'unavailable';
    const [a, b] = parkInterval(f);
    const mine = S.parking.reservations.find((r) => r.slot === id && r.dateKey === f.date && r.hub === f.hub && ['Confirmed', 'Checked in'].includes(r.status) && (r.status === 'Checked in' || overlaps(a, b, toSec(r.start), toSec(r.end))));
    if (mine) return 'mine';
    if (f.date === DEMO_DAY && !physicalSlotAvailable(f.hub, id, a, b, null)) return 'occupied';
    if (base === 'occupied') return 'occupied';
    if (f.hub === PRIVATE_HUBS[0] && f.date === DEMO_DAY && OTHER_BOOKINGS.some(([sid, s, e]) => sid === id && toSec(s) < b && toSec(e) > a)) return 'occupied';
    return 'free';
  }
  SCREENS.parking = () => {
    const f = UI.park;
    const ids = Object.keys(S.parking.slots);
    if (f.sel && slotState(f.sel) !== 'free') f.sel = null;
    const free = ids.filter((id) => slotState(id) === 'free').length;
    const [a, b] = parkInterval();
    const starts = []; for (let m = 6 * 60; m <= 22 * 60; m += 30) starts.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
    const durs = []; for (let m = 30; m <= 480; m += 30) if (a / 60 + m <= 24 * 60) durs.push([String(m), fmtDur(m)]);
    const label = { free: 'Free', occupied: 'Taken', unavailable: 'Out of service', mine: 'Your booking' };
    const map = ids.map((id) => {
      const st = slotState(id), on = f.sel === id;
      return `<button class="pslot ${st} ${on ? 'on' : ''}" data-act="slot" data-id="${id}" aria-pressed="${on}" ${st !== 'free' ? 'disabled' : ''} aria-label="${id}, ${label[st]}">
        <span class="pslot-id">${id}</span><span class="pslot-st">${on ? 'Selected' : label[st]}</span>${st === 'unavailable' ? '' : `<span class="pslot-cp">${pointFor(f.hub, id)}</span>`}</button>`;
    }).join('');
    const summary = f.sel ? `<div class="sum-slot"><span>Slot</span><b>${f.sel}</b></div>
        <dl class="kv sum-kv"><dt>Hub</dt><dd>${esc(f.hub)}</dd><dt>Date</dt><dd>${fmtDate(f.date)}</dd><dt>Time</dt><dd>${hm(a)} to ${hm(b)} <span class="muted">(${fmtDur(Number(f.dur))})</span></dd><dt>Charger</dt><dd>${pointFor(f.hub, f.sel)} included</dd><dt>Vehicle</dt><dd>${esc(f.vehicle)}</dd></dl>
        <button class="btn primary block" data-act="park-reserve">Reserve ${f.sel}</button>
        <button class="btn block ghost" data-act="slot-clear" style="margin-top:8px">Choose another slot</button>`
      : `<div class="sum-empty">${ICON.info}<p><b>No slot selected</b>Choose an available slot on the map.</p></div>`;
    const mine = S.parking.reservations;
    const tone = { Confirmed: 's-blue', 'Checked in': 's-green', Completed: 's-grey', Canceled: 's-grey', Expired: 's-grey' };
    const list = mine.length ? `<div class="card" style="margin-top:16px"><div class="card-head"><h3>My bookings</h3></div><div class="blist">
      ${mine.map((r) => `<div class="bitem"><div class="bitem-slot">${r.slot}</div>
        <div class="bitem-main"><b>${esc(r.hub)}</b><span>${r.date}, ${r.start} to ${r.end}</span><span class="muted">Charger ${pointFor(r.hub, r.slot)}, booking <span class="mono">${r.id}</span></span></div>
        <span class="chip ${tone[r.status]}">${r.status}</span>
        <div class="bitem-act">${r.status === 'Confirmed' ? `<button class="btn sm primary" data-act="park-in" data-id="${r.id}">Check in</button><button class="btn sm" data-act="park-report" data-id="${r.id}">Report blocked slot</button><button class="btn sm danger" data-act="park-cancel" data-id="${r.id}">Cancel</button>` : r.status === 'Checked in' ? `<button class="btn sm primary" data-act="park-out" data-id="${r.id}">Check out</button>` : ''}</div></div>`).join('')}
      </div></div>` : '';
    const departures = S.charging.requests.filter((r) => r.vehicle === f.vehicle && r.occupied && !r.booking && r.status !== 'Charging');
    return `${head('Parking', 'Book a slot for your private EV. Every slot comes with its own charger.')}${bannerHTML(UI.banner)}
      <div class="card"><div class="card-head"><h3>When and where</h3></div>
        <div class="frow park-when">
          ${field('Vehicle', `<select data-model="park.vehicle">${opts([['EV-021', 'EV-021 e-motorcycle']], f.vehicle)}</select>`)}
          ${field('Hub', `<select data-model="park.hub">${opts(['Central Campus Hub', 'Metro Interchange Hub'], f.hub)}</select>`)}
          ${field('Date', `<input type="date" data-model="park.date" data-rerender value="${esc(f.date)}">`)}
          ${field('Arrive at', `<select data-model="park.start">${opts(starts, f.start)}</select>`)}
          ${field('Stay for', `<select data-model="park.dur">${opts(durs, f.dur)}</select>`)}
        </div></div>
      <div class="grid park-main" style="margin-top:16px">
        <div class="card"><div class="card-head"><div><h3>Choose a slot</h3><p class="sub">${hm(a)} to ${hm(b)}, ${fmtDate(f.date)}</p></div><span class="chip s-green">${free} free</span></div>
          <div class="pslots" role="group" aria-label="Parking slots">${map}</div>
          <div class="plegend"><span><i class="free"></i>Free</span><span><i class="on"></i>Selected</span><span><i class="occupied"></i>Taken</span><span><i class="mine"></i>Your booking</span><span><i class="unavailable"></i>Out of service</span></div></div>
        <div class="card sum-card"><div class="card-head"><h3>Your booking</h3></div>${summary}</div>
      </div>${list}
      ${departures.length ? `<div class="card" style="margin-top:16px"><div class="card-head"><h3>Charging occupancy</h3></div>${departures.map((r) => `<div class="btn-row"><span>${r.id}, ${r.slot}</span><button class="btn sm" data-act="charge-depart" data-id="${r.id}">Confirm departure</button></div>`).join('')}</div>` : ''}`;
  };

  SCREENS.parkops = () => {
    const rows = S.parking.reservations;
    return `${head('Parking bookings')}${bannerHTML(UI.banner)}
      <div class="card"><div class="card-head"><h3>Reservations and occupancy</h3></div>
      ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>Booking</th><th>Vehicle / slot</th><th>Window</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td class="mono">${r.id}</td><td>${r.vehicle} · ${r.slot}<br><span class="muted">${r.hub}</span></td>
      <td>${r.dateKey}<br>${r.start}–${r.end}</td><td>${r.status}${r.issue ? '<br>' + esc(r.issue) : ''}${r.overstay ? '<br>Overstay' : ''}</td>
      <td>${r.status === 'Confirmed' ? `<button class="btn sm" data-act="park-relocate" data-id="${r.id}">Relocate</button>` : ''}
      ${r.status === 'Checked in' ? `<button class="btn sm" data-act="park-recover" data-id="${r.id}">Record departure</button>` : ''}
      </td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No parking bookings yet.</p>'}</div>`;
  };

  /* ---------- UI-B02 Charging request ---------- */
  function chargeCalc(f = UI.chg) {
    const b = S.charging.battery, t = Number(f.target);
    const needMin = t > b ? Math.ceil(((t - b) / CHARGE_RATE) * 60) : 0;
    const winMin = (toSec(f.by) - toSec(f.from)) / 60;
    const suggest = Math.ceil((toSec(f.from) / 60 + needMin) / 30) * 30;
    return { b, t, needMin, winMin, fits: winMin > 0 && needMin <= winMin, suggest: `${pad(Math.floor(suggest / 60) % 24)}:${pad(suggest % 60)}`, suggestOk: suggest <= 23 * 60 + 30 };
  }
  function estimateHTML() {
    const f = UI.chg, c = chargeCalc();
    if (!(c.t > c.b)) return `<div class="est err">${ICON.err}<div><b>Target must be above ${c.b}%</b></div></div>`;
    if (!(c.winMin > 0)) return `<div class="est err">${ICON.err}<div><b>Ready-by must be after plug-in time</b></div></div>`;
    const line = `${c.b}% to ${c.t}% takes about ${fmtDur(c.needMin)}. Your window is ${fmtDur(c.winMin)}.`;
    if (c.fits) return `<div class="est ok">${ICON.ok}<div><b>Fits your window</b><span>${line}</span></div></div>`;
    return `<div class="est warn">${ICON.warn}<div><b>May not reach ${c.t}% by ${f.by}</b><span>${line}</span>
      <div class="est-act">${c.suggestOk ? `<button type="button" class="btn sm" data-act="chg-suggest" data-by="${c.suggest}">Change ready-by to ${c.suggest}</button>` : ''}
      <label class="check"><input type="checkbox" data-model="chg.ack" ${f.ack ? 'checked' : ''}> Request anyway</label></div></div></div>`;
  }
  SCREENS.charging = () => {
    const f = UI.chg, c = S.charging;
    const age = Math.floor((now() - c.readAt) / 60), stale = age >= 10;
    const times = []; for (let m = 6 * 60; m <= 23 * 60 + 30; m += 30) times.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
    const rows = c.requests.filter((r) => r.vehicle === f.vehicle).map((r) => `<tr><td class="mono">${r.id}</td><td><span class="pill ${r.status === 'Accepted' || r.status === 'Completed' ? 'ok' : ['Rejected', 'Interrupted', 'No-show'].includes(r.status) ? 'err' : 'mute'}">${r.status}</span></td>
      <td>${r.point !== 'None' ? `${r.point}, ${r.window}` : esc(r.reason || r.window)}</td>
      <td><div class="btn-row" style="margin:0"><button class="btn sm" data-act="chg-view" data-id="${r.id}">Details</button>${r.status === 'Queued' ? `<button class="btn sm" data-act="chg-modify" data-id="${r.id}">Edit</button>` : ''}${['Queued', 'Accepted'].includes(r.status) ? `<button class="btn sm" data-act="chg-cancel" data-id="${r.id}">Cancel</button>` : ''}</div></td></tr>`).join('');
    return `${head('Charging')}${bannerHTML(UI.banner)}
      <div class="stack">
        <div class="card" style="max-width:640px"><div class="card-head"><h3>${f.editing ? 'Edit ' + f.editing : 'Request charging'}</h3></div>
          <form data-submit="charge" class="fields charging-form" novalidate>
            <div class="frow">${field('Vehicle', `<select data-model="chg.vehicle" ${f.editing ? 'disabled' : ''}>${opts([['EV-021', 'EV-021 e-motorcycle']], f.vehicle)}</select>`, '', f.editing ? 'readonly' : '')}${field('Hub', `<select data-model="chg.hub" ${f.editing ? 'disabled' : ''}>${opts(['Central Campus Hub', 'Metro Interchange Hub'], f.hub)}</select>`, '', f.editing ? 'readonly' : '')}</div>
            <div class="inline-field">${field(`Battery now, ${f.refreshing ? 'updating' : age < 1 ? 'just now' : `${age} min ago`}`, `<input value="${c.battery}%" readonly tabindex="-1">`, stale ? 'Reading is too old. Refresh it.' : '', 'readonly')}
              <button type="button" class="btn" data-act="chg-refresh" ${f.refreshing ? 'disabled' : ''}>${f.refreshing ? '<span class="spinner"></span>' : 'Refresh'}</button></div>
            ${field('Target battery (%)', `<input type="number" min="5" max="100" step="5" data-model="chg.target" data-rerender-on-change value="${esc(f.target)}">`)}
            <div class="frow">${field('Plug in from', `<select data-model="chg.from">${opts(times, f.from)}</select>`)}${field('Ready by', `<select data-model="chg.by">${opts(times, f.by)}</select>`)}</div>
            ${estimateHTML()}
            <div class="btn-row" style="margin-top:2px">${f.editing ? '<button type="button" class="btn" data-act="chg-edit-cancel">Discard</button>' : ''}<button class="btn primary grow" type="submit">${f.editing ? 'Save changes' : 'Request charging'}</button></div>
          </form></div>
        <div class="card"><div class="card-head"><h3>My requests</h3></div>
          <div class="table-wrap"><table><thead><tr><th>Request</th><th>Status</th><th>Schedule</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div></div>
      </div>`;
  };
  function submitCharge() {
    const f = UI.chg, c = S.charging, calc = chargeCalc();
    if (now() - c.readAt >= 600) return setBanner('warn', 'Battery reading is too old (E5)', 'Refresh it and try again.');
    if (!(calc.t > calc.b) || calc.t > 100 || !(calc.winMin > 0)) return setBanner('err', 'Check the request (E1)', !(calc.t > calc.b) ? `Target must be above ${calc.b}%.` : 'Ready-by must be after plug-in time.');
    if (!calc.fits && !f.ack) return setBanner('warn', 'May not finish in time (A3)', `Change ready-by to ${calc.suggest} or tick Request anyway.`);
    if (toSec(f.by) <= now()) return setBanner('err', 'Deadline has passed', 'Choose a future ready-by time.');
    if (activeIncidents(f.vehicle).length) return setBanner('err', 'Charging safety unavailable', 'Resolve the vehicle incident before requesting charging.');
    if (!PRIVATE_HUBS.includes(f.hub)) return setBanner('err', 'Choose a configured charging hub');
    if (!Object.keys(S.parking.slots).some((slot) => S.parking.slots[slot] !== 'unavailable' && safeHubSlot(f.hub, slot) && !activeIncidents(pointFor(f.hub, slot)).length)) {
      return setBanner('err', 'No compatible charger is in service at this hub');
    }
    const r = f.editing && c.requests.find((x) => x.id === f.editing && x.vehicle === f.vehicle && x.status === 'Queued');
    if (f.editing && !r) return setBanner('err', 'Only queued requests can be edited');
    if (c.requests.some((x) => x !== r && x.vehicle === f.vehicle && ['Queued', 'Accepted', 'Charging'].includes(x.status))) return setBanner('warn', 'Vehicle already has an active request');
    const request = r || { id: 'CR-' + S.seq.cr++, vehicle: f.vehicle, hub: f.hub };
    Object.assign(request, { status: 'Queued', point: 'None', window: 'Pending', target: calc.t,
      from: f.from, by: f.by, reason: '', ack: f.ack, admittedAt: now(), priorityAt: now() });
    if (!r) c.requests.unshift(request);
    evaluateCharging();
    changed();
    f.editing = null; f.ack = false;
    setBanner(request.status === 'Accepted' ? 'ok' : 'info', request.id + ' · ' + request.status,
      request.status === 'Accepted' ? request.point + ', ' + request.window : request.reason);
  }

  function readBattery(r) {
    return S.vehicles[r.vehicle]?.battery ?? S.charging.battery;
  }

  function finishCharge(r, status, reason) {
    Object.assign(r, { status, reason, endedAt: now(), connected: false });
    if (['Completed', 'Stopped', 'Interrupted'].includes(status) && r.battery != null) {
      const v = S.vehicles[r.vehicle];
      if (v) { v.battery = r.battery; v.obs = now(); }
      else { S.charging.battery = r.battery; S.charging.readAt = now(); }
    }
    changed();
  }

  function evaluateCharging() {
    const time = now();
    const requests = S.charging.requests;
    for (const r of requests.filter(liveCharge)) {
      if (r.status === 'Accepted') {
        if (readBattery(r) >= r.target) finishCharge(r, 'Target already met', 'No session needed.');
        else if (r.connected && time >= r.start && time < r.end && time < r.start + 900) {
          if (!physicalSlotAvailable(r.hub, r.slot, time, r.end, r.vehicle, r.id) || activeIncidents(r.point).length || activeIncidents(r.vehicle).length) {
            Object.assign(r, { status: 'Queued', connected: false, point: 'None', window: 'Pending', reason: 'Slot or charger became unavailable' });
            changed();
          } else {
            const booking = S.parking.reservations.find((b) => b.hub === r.hub && b.slot === r.slot && b.vehicle === r.vehicle && ['Checked in', 'Confirmed'].includes(b.status) && b.dateKey === DEMO_DAY);
            if (booking?.status === 'Confirmed') Object.assign(booking, { status: 'Checked in', arrivedAt: time });
            Object.assign(r, { status: 'Charging', startedAt: time, batteryAtStart: readBattery(r), battery: readBattery(r), occupied: true, booking: booking?.id });
            changed();
          }
        } else if (time >= Math.min(r.start + 900, r.end)) finishCharge(r, 'No-show', 'No verified connection before the grace window ended.');
      } else {
        r.battery = Math.min(r.target, Math.round(r.batteryAtStart + (Math.min(time, r.end) - r.startedAt) * CHARGE_RATE / 3600));
        if (r.battery >= r.target) finishCharge(r, 'Completed', 'Target reached. Occupancy remains until departure.');
        else if (time >= r.end) finishCharge(r, 'Stopped', 'Time limit. Occupancy remains until departure.');
      }
    }
    for (const v of Object.values(S.vehicles)) {
      if (!v.hub || v.usage !== 'Available' || !v.serviceable || activeIncidents(v.id).length || v.battery >= MIN_USABLE || time - v.obs > 3600) continue;
      if (requests.some((r) => r.vehicle === v.id && (['Queued', 'Accepted', 'Charging'].includes(r.status)
        || (r.status === 'No-show' && r.endedAt >= v.obs)))) continue;
      requests.push({ id: 'CR-' + S.seq.cr++, vehicle: v.id, hub: v.hub, target: 60, from: hm(time),
        by: '23:59', status: 'Queued', point: 'None', window: 'Pending', ack: false, shared: true, admittedAt: time, priorityAt: time });
      changed();
    }
    const queue = requests.filter((r) => r.status === 'Queued').sort((a, b) =>
      Number(a.ack) - Number(b.ack) || toSec(a.by) - toSec(b.by) || readBattery(a) - readBattery(b)
      || a.priorityAt - b.priorityAt || a.id.localeCompare(b.id));
    for (const r of queue) {
      if (readBattery(r) >= r.target) { finishCharge(r, 'Target already met', 'No session needed.'); continue; }
      if (time >= toSec(r.by) && !r.ack) { finishCharge(r, 'Expired', 'Required-by time passed.'); continue; }
      const vehicle = S.vehicles[r.vehicle];
      if (activeIncidents(r.vehicle).length || (vehicle && (vehicle.usage !== 'Available' || !vehicle.serviceable))) { r.reason = 'Vehicle unavailable'; continue; }
      const slots = vehicle ? [vehicle.slot] : Object.keys(S.parking.slots);
      const length = Math.ceil((r.target - readBattery(r)) * 3600 / CHARGE_RATE);
      const earliest = Math.ceil(Math.max(time, toSec(r.from)) / 60) * 60;
      const limit = r.ack ? 86400 : toSec(r.by);
      let allocation;
      for (let start = earliest; start + length <= limit && !allocation; start += 60) {
        const end = start + length;
        const slot = slots.find((id) => id && !activeIncidents(pointFor(r.hub, id)).length &&
          physicalSlotAvailable(r.hub, id, start, end, r.vehicle, r.id) &&
          !S.parking.reservations.some((b) => b.vehicle === r.vehicle && b.dateKey === DEMO_DAY && ['Confirmed', 'Checked in'].includes(b.status) &&
            (b.status === 'Checked in' || overlaps(start, end, toSec(b.start), toSec(b.end))) && (b.slot !== id || b.hub !== r.hub)));
        if (slot) allocation = { start, end, slot };
      }
      if (allocation) {
        const { start, end, slot } = allocation;
        Object.assign(r, allocation, { status: 'Accepted', point: pointFor(r.hub, slot), connected: false,
          window: hm(start) + '–' + (end === 86400 ? '24:00' : hm(end)), reason: r.ack && end > toSec(r.by) ? 'Scheduled after the requested deadline.' : '' });
        changed();
      } else r.reason = 'No continuous compatible slot and charger interval.';
    }
  }

  /* ================= Operator helpers ================= */
  const human = (s) => String(s).toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
  const stat = (label, value, tone = '', sub = '') => `<div class="stat ${tone}"><span>${label}</span><b>${value}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
  const tabs = (act, items, cur) => `<div class="tabs" role="tablist">${items.map(([v, l, n]) => `<button type="button" role="tab" aria-selected="${v === cur}" data-act="${act}" data-v="${v}">${l}${n != null ? `<span>${n}</span>` : ''}</button>`).join('')}</div>`;
  const INC_TONE = { ACTIVE: 's-red', RESOLVED: 's-green' };
  const RESP = { Pending: ['s-grey', 'Pending'], Complete: ['s-grey', 'Handled'] };
  const ORD = { CREATED: ['s-blue', 'Created'], STARTED: ['s-amber', 'In transit'], COMPLETED: ['s-green', 'Completed'], CANCELLED: ['s-grey', 'Cancelled'] };

  /* ---------- UI-B03 Charging schedule (Operator) ---------- */
  SCREENS.schedule = () => {
    const requests = S.charging.requests;
    const count = (status) => requests.filter((r) => r.status === status).length;
    const chargerIncidents = S.incidents.filter((i) => i.status === 'ACTIVE' && !i.target.startsWith('V') && !i.target.startsWith('EV'));
    return `${head('Charging schedule', '', '<button class="btn" data-act="inc-record" data-target="CP-04">Record charger incident</button>')}${bannerHTML(UI.banner)}
      <div class="stats">${stat('Queued', count('Queued'))}${stat('Scheduled', count('Accepted'))}${stat('Charging', count('Charging'))}${stat('Affected chargers', new Set(chargerIncidents.map((i) => i.target)).size)}</div>
      <div class="grid chg-main">
        <div class="card"><div class="card-head"><h3>Requests and sessions</h3></div>
          <div class="rlist">${requests.map((r) => `<div class="ritem"><div class="ritem-top"><button class="linkbtn mono" data-act="chg-view" data-id="${r.id}">${r.id}</button><span class="chip s-grey">${r.status}</span></div>
          <p class="ritem-line">${r.vehicle} · ${r.point === 'None' ? esc(r.reason || 'Unallocated') : r.point + ' · ' + r.window}${r.status === 'Charging' ? ' · ' + r.battery + '%' : ''}</p>
          ${r.status === 'Accepted' ? `<button class="btn sm" data-act="sim-charge-event" data-id="${r.id}" data-type="presence">Record connection</button>` : ''}
          ${r.occupied && r.status !== 'Charging' && !r.shared ? `<button class="btn sm" data-act="sim-charge-event" data-id="${r.id}" data-type="departure">Record departure</button>` : ''}
          </div>`).join('') || '<div class="empty">No requests.</div>'}</div></div>
        <div class="card"><div class="card-head"><h3>Charger incidents</h3></div>
          ${chargerIncidents.map((i) => `<button class="vrow link" data-act="inc-open" data-id="${i.id}"><span class="mono">${i.id}</span><span>${i.target} · ${human(i.cause)}</span><span>${i.response}</span></button>`).join('') || '<div class="empty">No active charger incidents.</div>'}
        </div>
      </div>`;
  };

  const HUB_LABELS = { 'Metro Station': 'Metro', 'Campus A': 'Campus', 'Dormitory B': 'Dormitory', Library: 'Library' };
  const fullHub = (label) => Object.keys(HUB_LABELS).find((key) => HUB_LABELS[key] === label) || label;

  const safeHubSlot = (hub, slot) => !activeIncidents(pointFor(hub, slot)).some((i) => i.cause === 'UNSAFE_SLOT');
  function releaseReturnHold() {
    if (!S.returnHold) return;
    S.returnHold = null;
    changed();
  }
  function holdReturn(hub) {
    if (S.returnHold?.hub === hub && now() < S.returnHold.until) return true;
    const slot = freeHubSlot(hub);
    if (!slot) return false;
    releaseReturnHold();
    S.returnHold = { hub, slot, until: now() + RETURN_HOLD_MIN * 60 };
    changed();
    return true;
  }
  function hubSlots(hub) {
    return Array.from({ length: S.hubCap[hub]?.cap || 0 }, (_, i) => hub[0] + '-' + pad(i + 1));
  }
  function occupiedHubSlots(hub) {
    return new Set([...(S.backgroundSlots?.[hub] || []),
      ...Object.values(S.vehicles).filter((v) => v.hub === hub).map((v) => v.slot)]);
  }
  function heldHubSlots(hub) {
    const held = new Set(S.orders.filter((o) => o.status === 'STARTED' && fullHub(o.to) === hub).map((o) => o.destSlot));
    if (S.returnHold?.hub === hub) held.add(S.returnHold.slot);
    return held;
  }
  function freeHubSlots(hub) {
    const occupied = occupiedHubSlots(hub), held = heldHubSlots(hub);
    return hubSlots(hub).filter((slot) => !occupied.has(slot) && !held.has(slot) && safeHubSlot(hub, slot));
  }
  const freeHubSlot = (hub) => freeHubSlots(hub)[0] || null;
  function updateReturnHubs() {
    for (const h of S.returnHubs) {
      const slots = freeHubSlots(h.hub);
      h.free = slots.length;
    }
  }
  function startOrder(o) {
    const v = S.vehicles[o?.vehicle], dest = fullHub(o?.to);
    if (!o || o.status !== 'CREATED' || !v || v.hub !== fullHub(o.from) || !isAvailable(v)) return false;
    const slot = freeHubSlot(dest);
    if (!slot) return false;
    Object.assign(o, { status: 'STARTED', destSlot: slot, protect: o.to + ' ' + slot, usage: 'REDISTRIBUTING', arrival: 'not confirmed' });
    Object.assign(v, { usage: 'REDISTRIBUTING', hub: null, slot: null });
    changed();
    return true;
  }
  function networkRows() {
    const rows = Object.entries(S.hubCap).map(([hub, cap]) => {
      const occupied = occupiedHubSlots(hub), held = heldHubSlots(hub);
      for (const slot of occupied) held.delete(slot);
      const serviceable = hubSlots(hub).filter((slot) => safeHubSlot(hub, slot)).length;
      const free = freeHubSlots(hub).length;
      const queue = S.charging.requests.filter((r) => r.status === 'Queued' && r.hub === hub).length;
      return { hub: HUB_LABELS[hub], c: cap.cap, s: serviceable, occ: String(occupied.size),
        held: String(held.size), free: String(free), queue: String(queue), tone: serviceable === 0 ? 'warn' : free === 0 ? 'err' : free / serviceable <= 0.2 ? 'warn' : 'ok' };
    });
    for (const hub of PRIVATE_HUBS) {
      const slots = Object.keys(S.parking.slots);
      const blocked = slots.filter((id) => S.parking.slots[id] === 'unavailable' || !safeHubSlot(hub, id) || S.parking.blocks.includes(hub + '/' + id));
      const occupied = new Set(slots.filter((id) => S.parking.slots[id] === 'occupied'));
      for (const r of S.parking.reservations.filter((r) => r.hub === hub && r.status === 'Checked in')) occupied.add(r.slot);
      for (const r of S.charging.requests.filter((r) => r.hub === hub && r.occupied)) occupied.add(r.slot);
      const held = new Set(S.parking.reservations.filter((r) => r.hub === hub && r.dateKey === DEMO_DAY && r.status === 'Confirmed' && toSec(r.start) <= now() && toSec(r.end) > now()).map((r) => r.slot));
      for (const r of S.charging.requests.filter((r) => r.hub === hub && r.status === 'Accepted' && r.start <= now() && r.end > now())) held.add(r.slot);
      for (const id of occupied) held.delete(id);
      const free = slots.filter((id) => !occupied.has(id) && !held.has(id) && !blocked.includes(id)).length;
      rows.push({ hub, c: slots.length, s: slots.length - blocked.length, occ: String(occupied.size), held: String(held.size),
        free: String(free), queue: String(S.charging.requests.filter((r) => r.hub === hub && r.status === 'Queued').length), tone: free ? 'ok' : 'err' });
    }
    rows.push({ hub: 'Service area', c: 6, tone: 'mute' });
    return rows;
  }

  /* ---------- WF-C01 Network dashboard ---------- */
  SCREENS.network = () => {
    const network = networkRows();
    const rows = network.filter((r) => UI.netFilter === 'All hubs' || r.hub === UI.netFilter);
    const pending = S.incidents.filter((i) => i.status === 'ACTIVE' && i.response === 'Pending');
    const hubCard = (r) => {
      if (r.tone === 'mute') return `<div class="hubc"><div class="hubc-top"><h3>${r.hub}</h3><span class="chip s-grey">No data</span></div><div class="capbar off" aria-hidden="true"></div><p class="hubc-meta">${r.c} slots, occupancy unknown</p></div>`;
      const occ = parseInt(r.occ, 10) || 0, held = Number(r.held) || 0, free = Number(r.free) || 0, usable = Number(r.s) || 0;
      const chip = usable === 0 ? ['s-grey', '0 usable'] : ['s-grey', `${free} free`];
      const bar = usable ? `<div class="capbar" aria-hidden="true"><i class="occ" style="flex:${occ}"></i><i class="held" style="flex:${held}"></i><i class="free" style="flex:${free}"></i></div>`
        : `<div class="capbar off" aria-hidden="true"></div>`;
      return `<div class="hubc"><div class="hubc-top"><h3>${r.hub}</h3><span class="chip ${chip[0]}">${chip[1]}</span></div>${bar}
        <div class="caplegend"><span><i class="occ"></i>${occ} parked${r.occ.includes('unsafe') ? ' (unsafe bay)' : ''}</span><span><i class="held"></i>${held} held</span><span><i class="free"></i>${free} free</span></div>
        <p class="hubc-meta">${usable} of ${r.c} slots usable${Number(r.queue) ? `, ${r.queue} waiting to charge` : ''}</p></div>`;
    };
    return `${head('Network', `State v${S.version} · updated ${hms(S.observedAt)}`, `<div class="head-tools"><label class="sel-sm"><span class="sr-only">Hub</span><select data-model="netFilter" data-rerender>${opts(['All hubs', ...network.map((r) => r.hub)], UI.netFilter)}</select></label><button class="btn" data-act="net-refresh" >${ICON.refresh} Refresh</button></div>`)}${bannerHTML(UI.banner)}
      <div class="stats">${stat('Hubs reporting', (network.length - 1) + ' / ' + network.length)}${stat('Capacity alerts', network.filter((r) => ['warn', 'err'].includes(r.tone)).length)}${stat('Pending responses', pending.length)}${stat('Charging queue', S.charging.requests.filter((r) => r.status === 'Queued').length)}</div>
      <div class="hubgrid">${rows.map(hubCard).join('')}</div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="card-head"><h3>Vehicles</h3></div><div class="vlist">
          ${Object.values(S.vehicles).map((v) => `<div class="vrow"><span class="mono">${v.id}</span><span>${v.hub || 'In transit'} · ${v.battery}%</span><span class="chip s-grey">${vehicleStatus(v)}</span></div>`).join('')}</div></div>
        <div class="card"><div class="card-head"><h3>Alerts</h3><span class="muted small">${pending.length}</span></div><div class="vlist">
          ${pending.map((i) => `<button class="vrow link" data-act="inc-open" data-id="${i.id}"><span class="mono">${i.id}</span><span>${human(i.cause)} on ${i.target}</span><span class="chip s-grey">Pending</span></button>`).join('')}
          ${pending.length ? "" : '<div class="empty">No pending responses.</div>'}</div></div>
      </div>`;
  };

  /* ---------- WF-C02 Incidents ---------- */
  SCREENS.incidents = () => {
    const by = (st) => S.incidents.filter((i) => st === 'All' || i.status === st);
    const list = by(UI.incFilter);
    const sel = S.incidents.find((i) => i.id === S.incSel) || list[0];
    const others = sel ? S.incidents.filter((i) => i.target === sel.target && i.id !== sel.id && i.status === 'ACTIVE') : [];
    const canResolve = sel && sel.status === 'ACTIVE' && sel.response === 'Complete';
    const items = list.map((i) => `<button class="litem ${sel && sel.id === i.id ? 'on' : ''}" data-act="inc-sel" data-id="${i.id}">
        <span class="litem-top"><span class="mono">${i.id}</span><span class="muted small">${i.occurred}</span></span>
        <b>${human(i.cause)}</b><span class="litem-sub">${esc(i.where)}</span>
        <span class="litem-chips"><span class="chip ${INC_TONE[i.status]}">${human(i.status)}</span>${i.status === 'ACTIVE' ? `<span class="chip ${RESP[i.response][0]}">${RESP[i.response][1]}</span>` : ''}</span></button>`).join('');
    let detail = '<div class="card sum-card"><div class="empty">Select an incident.</div></div>';
    if (sel) {
      const resp = sel.status !== 'ACTIVE' ? '' : sel.response === 'Pending'
        ? `<div class="est warn">${ICON.warn}<div><b>Response pending from ${esc(sel.owner.split(' (')[0])}</b><div class="est-act"><button class="btn sm" data-act="inc-retry" >Confirm response</button></div></div></div>`
        : `<div class="est ok">${ICON.ok}<div><b>Response handled</b></div></div>`;
      detail = `<div class="card sum-card"><div class="card-head"><div><h3>${human(sel.cause)}</h3><p class="sub mono">${sel.id}</p></div><span class="chip ${INC_TONE[sel.status]}">${human(sel.status)}</span></div>
        <dl class="kv sum-kv"><dt>Where</dt><dd>${esc(sel.where)}</dd><dt>Occurred</dt><dd>${sel.occurred}</dd><dt>Affects</dt><dd>${esc(sel.affected)}</dd><dt>Last state</dt><dd>${esc(sel.last)}</dd><dt>Owner</dt><dd>${esc(sel.owner)}</dd>${others.length ? `<dt>Also open</dt><dd>${others.map((o) => `<button class="linkbtn mono" data-act="inc-sel" data-id="${o.id}">${o.id}</button>`).join(', ')}</dd>` : ''}</dl>
        ${resp}
        ${sel.status === 'ACTIVE' ? `<button class="btn ${canResolve ? 'primary' : ''} block" style="margin-top:14px" data-act="inc-resolve" ${canResolve ? '' : 'disabled'}>Resolve</button>` : ''}</div>`;
    }
    return `${head('Incidents', '', '<button class="btn primary" data-act="inc-record">Record incident</button>')}${bannerHTML(UI.banner)}
      ${tabs('inc-filter', [['ACTIVE', 'Active', by('ACTIVE').length], ['RESOLVED', 'Resolved', by('RESOLVED').length], ['All', 'All', S.incidents.length]], UI.incFilter)}
      <div class="grid park-main"><div class="llist">${items || '<div class="card"><div class="empty">No incidents</div></div>'}</div>${detail}</div>`;
  };

  /* ---------- WF-C03 Redistribution ---------- */
  SCREENS.redistribution = () => {
    const by = (st) => S.orders.filter((o) => st === 'All' || o.status === st);
    const cur = UI.ordFilter === 'All orders' ? 'All' : UI.ordFilter;
    const list = by(cur);
    const o = S.orders.find((x) => x.id === S.ordSel);
    const items = list.map((x) => `<button class="litem ${x.id === S.ordSel ? 'on' : ''}" data-act="ord-sel" data-id="${x.id}">
        <span class="litem-top"><span class="mono">${x.id}</span><span class="chip ${ORD[x.status][0]}">${ORD[x.status][1]}</span></span>
        <b class="route">${x.from}${ICON.arrow}${x.to}</b><span class="litem-sub">Vehicle <span class="mono">${x.vehicle}</span>${x.protect !== 'none yet' ? `, slot ${x.protect.split(' ')[1]} held` : ''}</span></button>`).join('');

    let detail = '<div class="card sum-card"><div class="empty">Select an order.</div></div>';
    if (o) {
      const step = { CREATED: 1, STARTED: 2, COMPLETED: 3, CANCELLED: 0 }[o.status];
      const stepper = o.status === 'CANCELLED' ? '' : `<ol class="stepper">${['Created', 'In transit', 'Arrived'].map((l, i) => `<li class="${i + 1 < step ? 'done' : i + 1 === step ? 'cur' : ''}"><span>${i + 1 < step ? CHECK : i + 1}</span>${l}</li>`).join('')}</ol>`;
      const act = o.status === 'CREATED' ? `<button class="btn primary block" data-act="ord-start">Start</button><button class="btn block ghost danger" style="margin-top:8px" data-act="ord-cancel">Cancel order</button>`
        : o.status === 'STARTED' ? '<button class="btn primary block" data-act="ord-complete">Confirm arrival</button><button class="btn block" style="margin-top:8px" data-act="ord-replace">Replace held slot</button>' : '';
      detail = `<div class="card sum-card"><div class="card-head"><div><h3 class="route">${o.from}${ICON.arrow}${o.to}</h3><p class="sub mono">${o.id}</p></div><span class="chip ${ORD[o.status][0]}">${ORD[o.status][1]}</span></div>
        ${stepper}
        <dl class="kv sum-kv"><dt>Vehicle</dt><dd class="mono">${o.vehicle}</dd><dt>Usage</dt><dd>${human(o.usage)}</dd><dt>Held slot</dt><dd>${o.protect === 'none yet' ? 'Not yet' : o.protect}</dd><dt>Arrival</dt><dd>${o.arrival === 'None' ? 'Not yet' : o.arrival}</dd><dt>Location</dt><dd>${o.status === 'STARTED' ? 'In transit' : o.status === 'COMPLETED' ? o.to : o.from}</dd></dl>${act}</div>`;
    }
    return `${head('Redistribution', '', '<button class="btn primary" data-act="ord-create">New order</button>')}${bannerHTML(UI.banner)}
      ${tabs('ord-filter', [['All', 'All', S.orders.length], ['CREATED', 'Created', by('CREATED').length], ['STARTED', 'In transit', by('STARTED').length], ['COMPLETED', 'Completed', by('COMPLETED').length], ['CANCELLED', 'Cancelled', by('CANCELLED').length]], cur)}
      <div class="grid park-main"><div class="stack"><div class="llist">${items || '<div class="card"><div class="empty">No orders</div></div>'}</div>
        <div class="card"><div class="card-head"><h3>Vehicles</h3></div><div class="vlist">${Object.values(S.vehicles).map((v) => `<div class="vrow"><span class="mono">${v.id}</span><span>${v.hub || 'In transit'}</span><span class="chip ${isAvailable(v) ? 's-green' : 's-grey'}">${vehicleStatus(v)}</span></div>`).join('')}</div></div></div>
        ${detail}</div>`;
  };

  /* ---------- WF-D01 Scenario setup ---------- */
  const TEMPLATES = ['Demand surge', 'Hub full', 'Charging-demand surge', 'Charger failure', 'Vehicle concentration'];
  SCREENS.whatif = () => {
    const f = UI.sc, e = f.errors, s = S.scenarios.find((x) => x.id === S.scSel);
    const items = S.scenarios.map((x) => `<button class="litem ${x.id === S.scSel ? 'on' : ''}" data-act="sc-sel" data-id="${x.id}">
        <span class="litem-top"><span class="mono">${x.id}</span><span class="chip s-grey">${x.result ? x.result : 'Not run'}</span></span>
        <b>${x.template}</b><span class="litem-sub">${x.hub}, ${x.intensity} intensity, ${x.duration} min</span></button>`).join('');
    return `${head('What-if simulation')}${bannerHTML(UI.banner)}
      <div class="grid park-main">
        <div class="stack">
          <div class="card"><div class="card-head"><h3>Scenarios</h3><button class="btn sm" data-act="sc-new">New scenario</button></div><div class="llist">${items}</div></div>
          <div class="card"><div class="card-head"><h3>New scenario</h3></div>
            <form data-submit="scenario" class="fields" novalidate id="sc-form">
              <div class="frow">${field('Hub', `<select data-model="sc.hub">${opts(networkRows().filter((h) => h.tone !== 'mute').map((h) => h.hub), f.hub)}</select>`)}${field('Template', `<select data-model="sc.template">${opts(TEMPLATES, f.template)}</select>`)}</div>
              <div class="frow" style="--cols:3"><div>${field('Intensity (1 to 3)', `<input type="number" step="0.1" data-model="sc.intensity" value="${esc(f.intensity)}">`, e.intensity)}</div><div>${field('Duration (min)', `<input type="number" step="10" data-model="sc.duration" value="${esc(f.duration)}">`, e.duration)}</div><div>${field('Seed', `<input inputmode="numeric" data-model="sc.seed" placeholder="Auto" value="${esc(f.seed)}">`, e.seed)}</div></div>
              <div class="btn-row" style="margin-top:2px"><button type="button" class="btn" data-act="sc-cancel">Clear</button><button class="btn primary grow" type="submit">Save scenario</button></div>
            </form></div>
        </div>
        <div class="stack">
          ${s ? `<div class="card sum-card"><div class="card-head"><div><h3>${s.template}</h3><p class="sub mono">${s.id}</p></div><span class="chip s-grey">${s.result ? s.result : 'Not run'}</span></div>
            <dl class="kv sum-kv"><dt>Hub</dt><dd>${s.hub}</dd><dt>Intensity</dt><dd>${s.intensity} intensity</dd><dt>Duration</dt><dd>${s.duration} simulated min</dd><dt>Snapshot</dt><dd>${s.snapshot}, ${hms(s.source.at)}</dd><dt>Seed</dt><dd class="mono">${s.seed}</dd></dl>
            <button class="btn primary block" data-act="sc-run">${s.result ? 'Open result' : 'Run'}</button></div>` : '<div class="card"><div class="empty">Select a scenario.</div></div>'}
          <div class="card"><div class="card-head"><div><h3>Snapshot context</h3><p class="sub">${s?.snapshot || 'Current state'}</p></div></div><div class="vlist">
            ${(s?.source.hubs || networkRows()).map((h) => `<div class="vrow"><span>${h.hub}</span><span>${h.tone === 'mute' ? 'Unknown' : h.occ + ' parked, ' + h.held + ' held'}</span><span class="chip s-grey">${h.tone === 'mute' ? 'No data' : h.s + ' / ' + h.c + ' usable'}</span></div>`).join('')}</div>
            <p class="note">Fixed seed, five-minute arrival batches, 15-minute trips and 20-minute charging jobs. One charger per slot; active charging keeps its bay until departure.</p></div>
        </div></div>`;
  };

  /* ---------- WF-D02 Run & comparison ---------- */
  function rng(seed) { let a = Number(seed) >>> 0 || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function captureSnapshot() {
    return {
      version: S.version,
      at: now(),
      hubs: networkRows().map((h) => ({
        ...h,
        chargersDown: new Set(S.incidents.filter((i) => i.status === 'ACTIVE' &&
          (h.hub === PRIVATE_HUBS[0] && i.target.startsWith('CP-') ||
           h.hub === PRIVATE_HUBS[1] && i.target.startsWith('MP-') ||
           h.hub === 'Metro' && /^CH-M-|^M0/.test(i.target) ||
           h.hub === 'Campus' && i.target.startsWith('CH-C'))).map((i) => i.target)).size,
      })),
      vehicleCount: Object.fromEntries(Object.entries(HUB_LABELS).map(([hub, label]) =>
        [label, Object.values(S.vehicles).filter((v) => v.hub === hub && isAvailable(v)).length])),
      requests: S.charging.requests.filter((r) => ['Queued', 'Charging', 'Accepted'].includes(r.status)).map((r) => ({
        ...r, hub: HUB_LABELS[r.hub] || r.hub,
        wait: Math.max(0, Math.floor((now() - r.admittedAt) / 60)),
      })),
    };
  }
  function initializeScenarios() {
    const source = captureSnapshot();
    for (const sc of S.scenarios) {
      sc.source = clone(source);
      sc.snapshot = 'v' + source.version;
    }
    const sc = S.scenarios[0];
    S.results[sc.result] = makeResult(sc, sc.result);
  }

  function simulate(sc, modified, recommendation) {
    const r = rng(sc.seed), additions = rng(Number(sc.seed) + 1);
    const source = sc.source, selected = sc.hub;
    const duration = Number(sc.duration), intensity = Number(sc.intensity);
    const hubs = Object.fromEntries(source.hubs.filter((h) => h.tone !== 'mute').map((h) => [h.hub, {
      free: Number(h.free), vehicles: source.vehicleCount[h.hub] || 0, queue: [],
      chargers: Math.max(0, Number(h.s) - (h.chargersDown || 0)), charging: [], parking: [],
    }]));
    const labels = Object.keys(hubs);
    const focus = hubs[selected];
    const neighborLabel = labels.find((h) => h !== selected && hubs[h].vehicles > 0 && hubs[h].free > 0);
    const neighbor = hubs[neighborLabel];
    if (modified && sc.template === 'Hub full') focus.free = 0;
    if (modified && sc.template === 'Charger failure') focus.chargers = Math.max(0, focus.chargers - Math.ceil(intensity));
    if (modified && sc.template === 'Vehicle concentration' && neighbor) {
      const moved = Math.min(focus.free, neighbor.vehicles, Math.ceil(intensity));
      focus.vehicles += moved; focus.free -= moved;
      neighbor.vehicles -= moved; neighbor.free += moved;
    }
    if (recommendation === 'rebalance' && neighbor && focus.free) {
      focus.vehicles++; focus.free--; neighbor.vehicles--; neighbor.free++;
    }
    for (const demand of source.requests) {
      const hub = hubs[demand.hub];
      if (!hub) continue;
      if (demand.status === 'Charging') hub.charging.push({ until: Math.max(1, Math.ceil((demand.end - source.at) / 60)) });
      else hub.queue.push({ since: -demand.wait, available: Math.max(0, Math.ceil(((demand.start || toSec(demand.from)) - source.at) / 60)) });
    }
    const trips = [], count = [0, 0], served = [0, 0], shortage = [0, 0], queue = [], allocated = [];
    let wait = 0, starts = 0;
    for (let min = 0; min <= duration; min++) {
      for (const hub of Object.values(hubs)) {
        const departing = hub.charging.filter((job) => job.until === min).length;
        hub.charging = hub.charging.filter((job) => job.until > min);
        hub.free += departing + hub.parking.filter((until) => until === min).length;
        hub.parking = hub.parking.filter((until) => until > min);
      }
      for (const trip of trips.filter((x) => x.due <= min)) {
        const hub = hubs[trip.hub];
        if (hub.free > 0) { hub.free--; hub.vehicles++; trips.splice(trips.indexOf(trip), 1); }
        else if (!trip.counted) { shortage[trip.added]++; trip.counted = true; }
      }
      function requestTrip(label, added, destination) {
        count[added]++;
        const hub = hubs[label];
        if (!hub.vehicles) return;
        hub.vehicles--; hub.free++;
        served[added]++;
        trips.push({ hub: destination, due: min + 15, added });
      }
      if (min < duration && min % 5 === 0) {
        const serving = labels.filter((h) => Object.hasOwn(source.vehicleCount, h));
        for (const label of labels) {
          const vehicleArrival = r() < 0.50;
          const parkingArrival = r() < 0.20;
          const chargingArrival = r() < 0.35;
          const destination = serving[Math.floor(r() * serving.length)];
          if (vehicleArrival && serving.includes(label)) requestTrip(recommendation === 'redirect' && label === selected && neighbor ? neighborLabel : label, 0, destination);
          const hub = hubs[label];
          if (parkingArrival) {
            if (hub.free > 0) { hub.free--; hub.parking.push(min + 20); }
            else shortage[0]++;
          }
          if (chargingArrival) hub.queue.push({ since: min, available: min });
        }
        if (modified && sc.template === 'Demand surge' && Object.hasOwn(source.vehicleCount, selected)) {
          for (let n = 0; n < Math.ceil(intensity); n++) if (additions() < (intensity - 1) / Math.ceil(intensity)) requestTrip(recommendation === 'redirect' && neighbor ? neighborLabel : selected, 1, selected);
        }
        if (modified && sc.template === 'Charging-demand surge' && additions() < (intensity - 1) / 2) focus.queue.push({ since: min, available: min });
      }
      for (const [label, hub] of Object.entries(hubs)) {
        while (hub.charging.length < hub.chargers && hub.free > 0 && min < duration) {
          const index = hub.queue.findIndex((x) => x.available <= min);
          if (index < 0) break;
          const [job] = hub.queue.splice(index, 1);
          starts++; wait += min - job.since; hub.free--;
          hub.charging.push({ until: min + (recommendation === 'schedule' && label === selected ? 15 : 20) });
        }
      }
      if (min % 5 === 0 || min === duration) {
        queue.push(Object.values(hubs).reduce((sum, hub) => sum + hub.queue.filter((q) => q.available <= min).length, 0));
        allocated.push(served[0] + served[1]);
      }
    }
    return { count, served, shortage, queue, allocated, wait: starts ? Math.round(wait / starts) : null };
  }
  function makeResult(sc, id, recommendation) {
    const b = simulate(sc, false), m = simulate(sc, true, recommendation);
    return { id, scenario: sc.id, recommendation, duration: Number(sc.duration), metrics: {
      baseV: [b.count[0], b.served[0]], modV: [m.count[0], m.served[0]], addV: [m.count[1], m.served[1]],
      parkB: b.shortage[0], parkM: m.shortage, qB: [b.queue.at(-1), Math.max(...b.queue)], qM: [m.queue.at(-1), Math.max(...m.queue)],
      wB: [b.wait], wM: [m.wait],
    }, series: { queue: [b.queue, m.queue], alloc: [b.allocated, m.allocated] } };
  }
  function chart(pair, label, duration) {
    const W = 520, H = 170, P = { l: 30, r: 16, t: 10, b: 22 };
    const max = Math.max(1, ...pair[0], ...pair[1]) * 1.15, n = pair[0].length;
    const x = (i) => P.l + (i / (n - 1)) * (W - P.l - P.r), y = (v) => P.t + (1 - v / max) * (H - P.t - P.b);
    const path = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const ticks = [0, 0.5, 1].map((f) => Math.round(max * f));
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}: baseline dashed, modified solid">
      ${ticks.map((t) => `<line class="grid-line" x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${P.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
      ${[0, 0.25, 0.5, 0.75, 1].map((f) => `<text class="axis" x="${x(f * (n - 1))}" y="${H - 6}" text-anchor="middle">${Math.round(f * duration)}m</text>`).join('')}
      <path class="base" d="${path(pair[0])}"/><path class="mod" d="${path(pair[1])}"/></svg>
      <div class="chart-legend"><span><i class="b"></i>Baseline</span><span><i></i>Modified</span></div>`;
  }
  // worse = higher for "bad" metrics; tone tells the operator at a glance whether the scenario hurts
  const metric = (name, base, mod, unit, higherIsBad, note = '', lab = ['Baseline', 'Modified']) => {
    if (base == null || mod == null) return `<div class="metric"><span class="metric-name">${name}</span><span>${lab[0]}: ${base ?? 'N/A'} · ${lab[1]}: ${mod ?? 'N/A'}</span>${note ? `<span class="metric-note">${note}</span>` : ''}</div>`;
    const d = mod - base, bad = higherIsBad ? d > 0 : d < 0;
    const dTxt = d === 0 ? 'No change' : `${d > 0 ? '+' : ''}${d}${unit === '%' ? ' pts' : unit ? ' ' + unit : ''}`;
    return `<div class="metric"><span class="metric-name">${name}</span><div class="metric-vals"><span><em>${lab[0]}</em><b>${base}${unit === '%' ? '%' : ''}</b></span>${ICON.arrow}<span><em>${lab[1]}</em><b>${mod}${unit === '%' ? '%' : ''}</b></span></div>
      <span class="chip ${d === 0 ? 's-grey' : bad ? 's-red' : 's-green'}">${dTxt}</span>${note ? `<span class="metric-note">${note}</span>` : ''}</div>`;
  };
  SCREENS.run = () => {
    const sc = S.scenarios.find((x) => x.id === UI.run.scenario);
    if (!sc) return `${head('Run and comparison')}<div class="card empty">Select a saved scenario before running.</div>`;
    const res = sc.result ? S.results[sc.result] : null, R = { ...UI.run, running: UI.run.running && UI.run.for === sc.id };
    const m = res && res.metrics;
    const chip = R.running ? ['s-grey', 'Running'] : res ? ['s-grey', 'Finished'] : ['s-grey', 'Not run'];
    const rate = ([total, allocated]) => total ? Math.round(100 * allocated / total) : null;
    const pctB = m && rate(m.baseV), pctM = m && rate(m.modV);
    const metrics = m ? `<div class="metrics">
        ${metric('Vehicle allocation rate', pctB, pctM, '%', false, `Original demand: ${m.baseV[1]}/${m.baseV[0]} baseline, ${m.modV[1]}/${m.modV[0]} modified · Added demand: ${m.addV[1]}/${m.addV[0]} allocated`)}
        ${metric('Parking shortages', m.parkB, m.parkM[0] + m.parkM[1], '', true, `${m.parkM[0]} original, ${m.parkM[1]} added`)}
        ${metric('Charging queue at end', m.qB[0], m.qM[0], '', true, `Peak ${m.qB[1]} vs ${m.qM[1]}`)}
        ${metric('Average charging wait', m.wB[0], m.wM[0], 'min', true)}</div>`
      : `<div class="card"><div class="empty">${R.running ? 'Simulating' : 'No result yet.'}</div></div>`;
    return `${head(sc.template + ' at ' + sc.hub, '', `<button class="btn ghost" data-act="nav" data-to="whatif">All scenarios</button>`)}${bannerHTML(UI.banner)}
      <div class="card runbar"><div class="runbar-meta"><span class="chip ${chip[0]}">${chip[1]}</span><span><em>Scenario</em><b class="mono">${sc.id}</b></span><span><em>Snapshot</em><b>${sc.snapshot}</b></span><span><em>Seed</em><b class="mono">${sc.seed}</b></span><span><em>Duration</em><b>${sc.duration} min</b></span></div>
        <div class="runbar-act">${R.running ? '<button class="btn danger" data-act="run-cancel">Stop</button>' : `<button class="btn ${res ? '' : 'primary'}" data-act="run-start" ${UI.run.running ? 'disabled' : ''}>${res ? 'Run again' : 'Run'}</button>`}${res && !R.running ? '<button class="btn primary" data-act="nav" data-to="recs" data-suffix="${res.id}">Recommendations</button>' : ''}</div>
        ${R.running ? `<div class="progress" style="grid-column:1/-1"><i style="width:${(R.step / R.steps) * 100}%"></i></div>` : ''}</div>
      <h3 class="sec-title">Baseline vs Modified</h3>${metrics}
      ${res ? `<div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="card-head"><h3>Charging queue over time</h3></div>${chart(res.series.queue, 'Charging queue over time', res.duration)}</div>
        <div class="card"><div class="card-head"><h3>Requests served over time</h3></div>${chart(res.series.alloc, 'Allocated requests over time', res.duration)}</div></div>` : ''}`;
  };
  function runSim() {
    const R = UI.run, sc = S.scenarios.find((x) => x.id === R.scenario);
    if (R.running || !sc?.source) return setBanner('warn', 'Select a saved scenario with a snapshot');
    R.running = true; R.for = sc.id; R.step = 0; UI.banner = null; render();
    R.timer = setInterval(() => {
      R.step++;
      if (R.step >= R.steps) {
        clearInterval(R.timer); R.running = false;
        const id = 'RES-D' + S.seq.res2++;
        try {
          S.results[id] = makeResult(sc, id);
          sc.result = id;
          UI.banner = banner('ok', `Result ${id} saved`);
        } catch {
          UI.banner = banner('err', 'Simulation failed', 'No result was saved.');
        }
        saveState();
      }
      if (UI.route === 'run') render();
    }, 110);
  }

  /* ---------- WF-D03 Recommendations ---------- */
  function recommendations(sc, res) {
    const focus = sc.source.hubs.find((h) => h.hub === sc.hub);
    const neighbor = sc.source.hubs.find((h) => h.hub !== sc.hub && Number(h.free) > 0 && sc.source.vehicleCount[h.hub] > 0);
    const m = res.metrics, candidates = [];
    if (neighbor && Number(focus.free) > 0 && sc.template !== 'Hub full' && m.modV[1] < m.modV[0]) candidates.push(['rebalance', 'Move a vehicle to ' + sc.hub, 'An eligible vehicle and a free destination slot are visible in the snapshot.']);
    if (Number(focus.s) > 0 && (m.qM[0] || m.wM[0] > 0)) candidates.push(['schedule', 'Test shorter charging windows', 'Evaluate a five-minute shorter charging workload where charger capacity exists.']);
    if (neighbor && m.modV[1] < m.modV[0]) candidates.push(['redirect', 'Direct demand to ' + neighbor.hub, 'The alternative hub has vehicles and serviceable capacity in the snapshot.']);
    return candidates;
  }
  SCREENS.recs = () => {
    const res = S.results[UI.suffix];
    const sc = res && S.scenarios.find((x) => x.id === res.scenario);
    if (!sc) return `${head('Recommendations')}<div class="card empty">Open a completed result to view recommendations.</div>`;
    const items = recommendations(sc, res);
    return `${head('Recommendations', res.id + ' · ' + sc.template, '<button class="btn" data-act="rec-back">Back to result</button>')}
      ${bannerHTML(UI.banner)}
      ${S.version !== sc.source.version || now() - sc.source.at > 900 ? '<p class="note">This snapshot may be out of date. Verify current capacity before taking action.</p>' : ''}
      <div class="stack">${items.map(([key, title, why]) => {
        const rerun = Object.values(S.results).find((x) => x.original === res.id && x.recommendation === key);
        const m = res.metrics, after = rerun?.metrics;
        const rate = (x) => x[0] ? Math.round(x[1] / x[0] * 100) : null;
        const labels = ['Before', 'After'];
        return `<div class="card rec"><div class="card-head"><div><h3>${esc(title)}</h3><p class="sub">${rerun ? rerun.id : 'Qualitative · effect not confirmed'}</p></div></div>
          <p class="rec-why">${esc(why)}</p>
          ${after ? `<div class="metrics compact">
            ${metric('Vehicle allocation rate', rate(m.modV), rate(after.modV), '%', false, '', labels)}
            ${metric('Parking shortages', m.parkM[0] + m.parkM[1], after.parkM[0] + after.parkM[1], '', true, '', labels)}
            ${metric('Queue at end', m.qM[0], after.qM[0], '', true, '', labels)}
            ${metric('Mean charging wait', m.wM[0], after.wM[0], 'min', true, '', labels)}</div>`
            : `<button class="btn" data-act="rec-rerun" data-id="${key}">Rerun</button>`}
          ${key === 'rebalance' ? '<button class="btn" data-act="rec-plan">Open redistribution</button>' : ''}</div>`;
      }).join('') || '<div class="card empty">No feasible recommendation for this result.</div>'}</div>`;
  };

  /* ---------- Access denied ---------- */
  function deniedHTML(route) {
    return `<div class="denied">${ICON.lock}<h2>Access denied</h2><p class="muted">/${esc(ROUTES[route].path)} needs the ${ROUTES[route].role === 'operator' ? 'Operator' : 'Student'} role. Switch portals to continue with that demo role.</p>
      <div class="btn-row" style="justify-content:center"><button class="btn primary" data-act="nav" data-to="${HOME[UI.role]}">Back to my workspace</button></div></div>`;
  }

  /* ================= "Other states of this screen" ================= */
  // tone: err | warn | info | ok ; each card can be previewed (some actually drive the state)
  const STATES = {
    shell: [
      ['info', 'Separate portals', 'Students and operators use separate apps. The current demo role controls which portal routes can open.'],
      ['err', 'Access denied', 'A Student route is blocked in the Operator portal and vice versa.', 'denied'],
      ['warn', 'Service unavailable', 'A backing service timed out. Retry is offered. Old data is never shown as current without a freshness note.'],
      ['ok', 'Demo data', 'All hubs, vehicles and values are illustrative, loaded from an approved fixture version.'],
    ],
    search: [
      ['err', 'Invalid query (E1)', 'Destination is required. Departure cannot be in the past. The search runs only after the fields are corrected.', 'search-invalid'],
      ['info', 'No exact match (A1)', 'No e-bike with at least 30 % at Metro Station. Suggestions: Dormitory B (0.8 km), a 20 % minimum, or an e-scooter.', 'search-nomatch'],
      ['warn', 'Result may be stale (A3)', 'Updated 3 minutes ago. Refresh to reload. Availability is checked again when you press Reserve.', 'search-stale'],
      ['err', 'Service unavailable (E2)', 'Vehicle data could not be loaded. Retry is offered. Old results are never shown as current.'],
    ],
    reservation: [
      ['err', 'Reserved by another student (E1)', 'Another student reserved V07 a moment ago. Nothing was reserved for you. Back to search.'],
      ['err', 'Vehicle no longer available (E2)', 'V07 is now charging. No reservation was created. Choose another vehicle.'],
      ['warn', 'One reservation at a time (BR-A02-2)', 'You already hold R-1042. Cancel it before reserving another vehicle.'],
      ['warn', 'Reservation expired (A2)', 'R-1042 expired at 08:30 and V07 was released under the availability rules. Search again.', 'res-expire'],
      ['info', 'Repeated request (A3)', 'The same request was already processed, so the existing reservation is shown. No second hold.'],
      ['ok', 'Cancelled (A1)', 'R-1042 is cancelled. V07 is available again only if no other constraint applies.'],
    ],
    trip: [
      ['warn', 'Wrong vehicle (A1)', 'You entered V09. Your reserved vehicle is V07 at slot M-04. Nothing changed.', 'pick-wrong'],
      ['err', 'Not your reservation (E1)', 'No active reservation for your account matches this vehicle. Nothing changed.'],
      ['err', 'Reservation expired (E2)', 'R-1042 expired at 08:30 and V07 was released. Search for another vehicle.', 'res-expire'],
      ['err', 'Vehicle unavailable (E3)', 'V07 has a reported fault. It stays blocked. Find another vehicle.'],
      ['err', 'Pick-up failed (E4)', 'The pick-up could not be saved. Nothing changed. You can try again.'],
      ['info', 'Repeated confirmation (A2)', 'Already confirmed, so trip T-551 is shown. No second trip is created.'],
    ],
    return: [
      ['warn', 'Hub full (A1)', 'Library has no free slot. Choose Campus A or Dormitory B. Your trip stays open.'],
      ['err', 'Invalid battery (E2)', 'Enter a value from 0 to 100. Your trip and hold C-07 are kept until 09:05.'],
      ['warn', 'Hold expired (E3)', 'Hold C-07 expired before confirmation. The trip is still open. Choose a hub again.', 'hold-expire'],
      ['err', 'Return failed (E4)', 'The return could not be saved. The trip is still active and the vehicle is not shown at Campus A.'],
      ['info', 'Charging required (A2)', 'V07 stays on slot C-07 for charging and is not shown as available until charging ends.'],
      ['info', 'Repeated return (A4)', 'Already completed, so the existing receipt is shown. Nothing is checked in twice.'],
    ],
    demodata: [
      ['err', 'Not allowed (E1)', 'Only an Operator in demo mode can use this tool. The rejected attempt is recorded. Nothing is applied.'],
      ['err', 'Invalid payload or transition (E2)', 'Battery must be between 0 and 100. State / Event rejected the event. Nothing changed.', 'evt-invalid'],
      ['warn', 'Stale observation (E3)', '08:30 is older than the current reading (08:35). The event is rejected and the current state is shown.', 'evt-stale'],
      ['info', 'Duplicate event (A4)', 'Event E-2231 was already processed. The original result is shown. It is not applied twice.'],
      ['warn', 'Reset confirmation (A2)', '“Reset demo data? All demo state is replaced by fixture demo-v3.” Cancel sends nothing. Reset runs it.', 'reset'],
      ['err', 'Reset failed (E4)', 'The fixture could not be loaded. Demo state is unchanged and success is never shown.'],
    ],
    parking: [
      ['info', 'View availability only (A0)', 'Eligible slots are reported without recording a reservation or hold. Missing resource data is shown as unavailable, not as zero occupancy.'],
      ['err', 'Invalid interval (E1)', 'Endpoints off the 30-minute grid, under 30 minutes or over 8 hours (also across linked reservations) are declined. Another interval is requested.'],
      ['err', 'Slot unavailable or taken (E2)', 'No slot fits the whole interval (resource exhaustion), or another request wins before confirmation: the allocation is rejected, never double-booked.'],
      ['info', 'Late check-in, early check-out (A1, A2)', 'Check-in before the end time keeps the original end. Early check-out completes the reservation and releases the remaining interval.'],
      ['warn', 'Cancelled or expired (A3, A4)', 'Cancelling before check-in marks it Canceled. Without check-in it is held until its end, then Expired. The remaining interval is released.'],
      ['warn', 'Overstay and relocation (A5, A6)', 'An overstaying vehicle blocks the next check-in. An alternative slot is offered, the Operator assists with consent and the reserved duration is compensated.'],
      ['err', 'Slot out of service or blocked (A7, E4)', 'The owner is informed and offered a compatible alternative within the original end time. Check-in on a blocked or unsafe slot is not recorded.'],
      ['err', 'Rejected status operation (E3, E5)', 'Check-in by a non-owner, outside the window or on a closed reservation is rejected. Repeated or racing operations apply only one valid transition.'],
    ],
    charging: [
      ['info', 'Queued (A1)', 'A valid request without a feasible schedule is recorded and shown as Queued with a reason. It stays eligible for later scheduling.'],
      ['warn', 'Stale reading and refresh (A2, E5)', 'Refresh obtains a new reading from the registered source, not manual entry. A failed refresh can be retried. No submission with stale data.', 'chg-stale'],
      ['warn', 'Infeasible required-by time (A3)', 'The Student revises the deadline (revalidated) or explicitly acknowledges the late-completion risk, which is recorded with the request.'],
      ['info', 'View request (A4)', "The Student's own request shows its latest status, available-from, allocated schedule if any, and status reason. Read-only."],
      ['info', 'Modify (Queued only) (A5)', 'Target, available-from or required-by of a Queued request can change. Hub and vehicle stay. Fresh battery data is used and the change revalidated.', 'chg-modify'],
      ['info', 'Cancel before Charging (A6)', 'A Queued or Accepted request is Canceled before the session starts. Its queue entry or Scheduled session and linked holds are released.'],
      ['err', 'Invalid input (E1)', 'Target not above the current level or outside 0–100%, missing or invalid available-from, or a deadline not in the future is rejected with a reason.', 'chg-invalid'],
      ['err', 'Rejected or denied (E2–E4, E6)', 'Not the owner or already active. Safety Unsafe or Unknown. No compatible in-service point. Or a conflicting state change: denied with a reason.'],
    ],
    schedule: [
      ['info', 'Student session view (UC-B03-V) (A4)', 'The Student sees the allocated point and linked slot, Scheduled / Charging / Completed / Stopped / Interrupted / No-show status, battery and timestamps.'],
      ['info', 'Monitor and update availability (A5)', 'The Operator role is verified. Recovery of a point needs an incident or verified recovery reference. Empty results are shown as empty.', 'cp04'],
      ['warn', 'No feasible interval (A1, E5)', 'The demand stays Queued with its priority and is re-evaluated. An unacknowledged Student request expires at its required-by time.'],
      ['info', 'Stopped or completed early (A6, A7)', 'Reaching the allocated end first gives Stopped (Time Limit). Early completion releases the interval only after the vehicle has left the slot.'],
      ['warn', 'No-show (E2)', 'Not connected 15 minutes after the scheduled start: No-show, the request is cancelled and the allocation revoked.'],
      ['err', 'Charger failure (E3)', 'An active session is stopped and Interrupted (not resumed elsewhere). A future allocation on the point is invalidated and re-evaluated. Occupancy kept.'],
      ['err', 'Never allocated (E1, E4)', 'No incompatible, unsafe or Out-of-Service point and no conflicting interval is allocated. Concurrent updates are revalidated.'],
    ],
    network: [
      ['err', 'Access denied (A1)', 'A requester without the Operator role is rejected by the business layer. Protected operational data are not shown.', 'denied-net'],
      ['info', 'State changed during the read (A2)', 'The view is built from one consistent state version. A changing read is retried. The version and observation time identify the snapshot.', 'net-refresh'],
      ['warn', 'Data unavailable or stale (A3)', 'Missing values show Unknown with the reason, never zero. A failed service is shown as unavailable. Stale data show their age and a warning.'],
      ['ok', 'Nothing queued, no incidents (A4)', 'Empty queue and incident lists are shown as explicit empty states. No alert is generated.'],
      ['info', 'Capacity counting (BR-CAP1–4)', 'C = physical slots, S = serviceable slots. Free capacity uses serviceable occupied/held subsets and counts each slot once. An unsafe retained claim is not usable space.'],
      ['info', 'Alert threshold', 'Capacity alerts use the configured threshold. No fixed threshold or normal status is invented. Loading shows progress.'],
    ],
    incidents: [
      ['err', 'Invalid event or command (A1)', 'Missing fields, an unknown target, a mismatched cause or stale state is rejected with a reason. Nothing changes.', 'inc-record'],
      ['info', 'Repeated request (A2)', 'A command already processed returns its recorded outcome. No second incident or transition.'],
      ['warn', 'Other active cause remains (A4)', 'After safety handling is confirmed, recovery closes only the selected cause. Another cause still blocks restoration of the resource.'],
      ['warn', 'Handling unconfirmed (A5)', "The resource stays blocked and the response Pending with its reason. The Operator retries this owner's response with Retry response. No new incident."],
      ['info', 'Forms', 'Record and Resolve are independent actions. Their form variants are on WF-C02-Forms. Role, stale/conflicting data and duplicates are checked in the business layer.'],
      ['info', 'Resource already out of service (A3)', 'A new valid incident is recorded while every existing cause of unavailability is preserved.'],
    ],
    redistribution: [
      ['err', 'Ineligible vehicle (A1)', 'Create or Start is rejected with the current reasons (e.g. ACTIVE_TRIP, OUT_OF_SERVICE). Nothing moves.', 'ord-create'],
      ['warn', 'No destination capacity (A2)', 'Create or Start is rejected. The vehicle and its usage state are unchanged. Create previews capacity and holds no slot.'],
      ['warn', 'State changed after creation (A3)', 'Start revalidation fails. The order stays CREATED. Start needs a validated departure event and destination protection.'],
      ['err', 'Cancel after Start (A5)', 'Rejected: the transit and destination hold are preserved. The destination cannot change after departure.'],
      ['warn', 'Completion not possible', 'Without arrival and a usable protected slot the order stays STARTED with an alert. No partial change.'],
      ['info', 'Repeated Complete or Cancel (A6)', 'The recorded terminal result is returned. Location, capacity and status do not change again.'],
    ],
    whatif: [
      ['info', 'Operator cancels (A1)', 'Cancel leaves the form. Nothing is stored and the use case ends.', 'sc-cancel'],
      ['info', 'Seed supplied (A2)', 'A seed entered by the Operator is used unchanged. A blank seed is generated by the system and recorded with the scenario.'],
      ['info', 'Recorded scenario (BR-D01-1, BR-D01-4)', 'The snapshot cannot be modified after it is taken. Snapshot version, parameters, seed and assumptions are recorded with every scenario.'],
      ['warn', 'Rejected and failed requests (E1–E5)', 'Access denied, invalid input, template not applicable, snapshot failure and prepare/save failure are shown on WF-D01-Forms.', 'sc-invalid'],
    ],
    run: [
      ['info', 'Same inputs, reproducible (BR-D02-1, BR-D02-5)', 'Baseline and Modified share the same snapshot and seed. The same snapshot, configuration and seed give the same result.'],
      ['info', 'Computed metrics (BR-D02-2, BR-D02-6)', 'Metrics come from the simulated evolution, never hard-coded. Original and added demand are reported separately over identical windows.'],
      ['ok', 'Operational data unchanged (BR-D02-7)', 'Running a simulation changes no operational vehicle, reservation, charging schedule or audit log entry.'],
      ['warn', 'Other run states (A1, A2, E1–E3)', 'Running, cancelled, failed, zero-sample and rejected runs are shown on WF-D02-Forms.'],
    ],
    recs: [
      ['warn', 'Old snapshot (A1)', 'A snapshot older than the configured age shows the warning banner. The Operator can continue.'],
      ['info', 'No rerun (A2, BR-D03-1)', 'Without a rerun a recommendation is labelled “qualitative, effect not confirmed” and no improvement figure is shown.'],
      ['info', 'Never an automatic command (BR-D03-2, BR-D03-3)', 'Operational action needs a separate authorized workflow with fresh validation, e.g. UC-C03 for redistribution.', 'rec-plan'],
      ['warn', 'Other recommendation states (E1–E4)', 'Access denied, missing result, no feasible option and rerun states are shown on WF-D03-Forms.'],
    ],
  };
  STATES.denied = STATES.shell;

  function renderStates() {
    const key = UI.denied ? 'shell' : UI.route;
    const list = [...(STATES[key] || [])];
    const r = ROUTES[UI.route];
    $('#drawer-sub').textContent = `${UI.denied ? 'WF-A00, Application shell' : r.wf}, alternative (A), exception (E) and business-rule (BR) states from the specification.`;
    $('#states-count').textContent = list.length;
    $('#states').innerHTML = list.map(([tone, title, text, act], i) => `<article class="state"><div class="state-top"><h3>${esc(title)}</h3></div><p>${esc(text)}</p>
        <button class="btn sm" data-act="state" data-i="${i}" data-key="${key}">${act ? 'Run it' : 'Show message'}</button></article>`).join('');
  }
  function triggerState(key, i) {
    const [tone, title, text, act] = STATES[key][i];
    if (act && STATE_ACTIONS[act]) { STATE_ACTIONS[act](); } else { setBanner(tone, title, text); }
    if (matchMedia('(max-width: 920px)').matches) ACT['drawer-close']();
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const STATE_ACTIONS = {
    denied: () => { location.hash = UI.role === 'student' ? '#/operator/network' : '#/student/search'; },
    'denied-net': () => { location.hash = UI.role === 'student' ? '#/operator/network' : '#/student/search'; },
    'search-invalid': () => { UI.search.dest = ''; UI.search.dep = hm(now() - 600); validateSearch(); setBanner('err', 'Invalid query (E1)', 'Correct the highlighted fields. The search runs only after the fields are corrected.'); },
    'search-nomatch': () => { Object.assign(UI.search, { origin: 'Metro Station', type: 'e-bike', min: '95', errors: {} }); UI.search.dest = UI.search.dest || 'Campus A'; UI.search.at = now(); UI.banner = null; render(); },
    'search-stale': () => { UI.search.at = now() - 185; UI.banner = null; render(); },
    'res-expire': () => {
      if (!S.reservation) { setBanner('info', 'No active reservation', 'Reserve a vehicle first. Then this fast-forwards the operational clock past its expiry.'); return; }
      UI.offset += S.reservation.expires - now() + 1; expireReservation();
    },
    'pick-wrong': () => { if (!S.reservation) return setBanner('info', 'No reservation to pick up', 'Reserve a vehicle first, then enter a different vehicle ID.'); UI.pick.input = 'V09'; pickCheck(); },
    'hold-expire': () => { if (!S.trip) return setBanner('info', 'No active trip', 'Pick up a vehicle first. Then this lets the destination hold expire.'); releaseReturnHold(); setBanner('warn', 'Hold expired (E3)', 'Hold C-07 expired before confirmation. The trip is still open. Choose a hub again.'); },
    'evt-invalid': () => { Object.assign(UI.evt, { type: 'battery', battery: '140' }); submitEvent(); },
    'evt-stale': () => { const v = S.vehicles[UI.evt.target]; Object.assign(UI.evt, { type: 'battery', battery: '50', at: hms(v.obs - 300) }); submitEvent(); },
    reset: () => ACT.reset(),
    'chg-stale': () => { UI.offset += 600; setBanner('warn', 'Stale reading (A2, E5)', 'The clock moved forward 10 minutes. The battery reading is now stale, press Refresh before submitting.'); },
    'chg-modify': () => { const q = S.charging.requests.find((r) => r.status === 'Queued'); if (q) ACT['chg-modify']({ dataset: { id: q.id } }); else setBanner('info', 'No Queued request', 'Only Queued requests can be modified.'); },
    'chg-invalid': () => { UI.chg.target = '20'; submitCharge(); },
    cp04: () => ACT.cp04(),
    'net-refresh': () => ACT['net-refresh'](),
    'inc-record': () => ACT['inc-record'](),
    'ord-create': () => ACT['ord-create']({ dataset: {} }, 'V13'),
    'sc-cancel': () => ACT['sc-cancel'](),
    'sc-invalid': () => { Object.assign(UI.sc, { intensity: '7', duration: '10' }); submitScenario(); },
    'rec-plan': () => ACT['rec-plan'](),
  };

  /* ================= actions ================= */
  function submitScenario() {
    const f = UI.sc, e = {}, k = Number(f.intensity), d = Number(f.duration);
    if (!(k >= 1 && k <= 3)) e.intensity = 'Intensity must be between 1.0 and 3.0.';
    if (!Number.isInteger(d) || !(d >= 30 && d <= 240)) e.duration = 'Duration must be 30–240 simulated minutes.';
    if (f.seed && !/^\d{1,9}$/.test(f.seed)) e.seed = 'Seed must be a whole number.';
    const hub = networkRows().find((h) => h.hub === f.hub && h.tone !== 'mute');
    if (!hub || !TEMPLATES.includes(f.template) || (['Demand surge', 'Vehicle concentration'].includes(f.template) && !Object.values(HUB_LABELS).includes(f.hub))) {
      return setBanner('err', 'Template is not applicable to this hub');
    }
    f.errors = e;
    if (Object.keys(e).length) return setBanner('err', 'Invalid input (E2)', 'Values outside the configured range are rejected. Nothing is stored.');
    const id = 'SC-D' + S.seq.sc++;
    const seed = f.seed || String(10000 + Math.floor(Math.random() * 89999));
    const source = captureSnapshot();
    S.scenarios.push({ id, hub: f.hub, template: f.template, intensity: String(k), duration: String(d), seed, snapshot: 'v' + source.version, source, status: 'Saved', result: null });
    S.scSel = id;
    toast(`<b>${id}</b> saved, seed ${seed}${f.seed ? ' (supplied)' : ' (generated)'}`);
    UI.sc.seed = '';
    setBanner('ok', `Scenario ${id} saved`, `Snapshot v${source.version}, parameters and seed ${seed} are recorded with the scenario.`);
  }

  const NAV_ICON = (() => {
    const i = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    return {
      parkops: i('<path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3"/><rect x="4" y="4" width="16" height="16" rx="3"/>'),
      search: i('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
      reservation: i('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>'),
      trip: i('<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17 10 9h5l3 8M10 9 9 6H7"/>'),
      parking: i('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3"/>'),
      charging: i('<path d="M13 3 6 13h5l-1 8 7-10h-5z"/>'),
      network: i('<rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="15" width="7" height="5" rx="1.5"/><rect x="14" y="15" width="7" height="5" rx="1.5"/>'),
      schedule: i('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'),
      incidents: i('<path d="M12 4 3 19h18z"/><path d="M12 10v4M12 17h.01"/>'),
      redistribution: i('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'),
      whatif: i('<path d="M4 19V5M4 19h16"/><path d="m7 14 4-4 3 3 5-6"/>'),
      demodata: i('<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>'),
    };
  })();

  const bookingFor = (el) => S.parking.reservations.find((r) => r.id === el.dataset.id);
  function showDeparture(el, operator) {
    const r = bookingFor(el);
    if (r?.status !== 'Checked in') return;
    openModal({ title: 'Confirm departure from ' + r.slot, body: `<label class="check"><input type="checkbox" id="park-left"> Vehicle has left and any cable is disconnected</label>
      ${operator ? field('Departure source and reason', '<input id="park-exit-reason" required>') : ''}`,
      actions: `<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="park-depart-yes" data-id="${r.id}" data-operator="${operator ? 'yes' : ''}">Record departure</button>` });
  }

  const ACT = {
    'demo-clock': () => {
      openModal({ title: 'Advance demo clock', body: field('Move to time today', `<input type="time" id="clock-target" value="${hm(now() + 900)}">`),
        actions: '<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="clock-advance">Advance</button>' });
    },
    'clock-advance': () => {
      const time = toSec($('#clock-target').value);
      if (!Number.isFinite(time) || time <= now()) return;
      S.clockOffset += time - now();
      closeModal(); tickState(); render();
    },
    'inc-filter': (el) => { UI.incFilter = el.dataset.v; const f = S.incidents.filter((i) => el.dataset.v === 'All' || i.status === el.dataset.v); if (f.length && !f.some((i) => i.id === S.incSel)) S.incSel = f[0].id; UI.banner = null; render(); },
    'ord-filter': (el) => { UI.ordFilter = el.dataset.v; UI.banner = null; render(); },
    'evt-type': (el) => { UI.evt.type = el.dataset.v; UI.evt.eventId = ''; UI.evt.at = hms(now()); render(); },
    'rec-back': () => { const res = S.results[UI.suffix]; if (res) { UI.run.scenario = res.scenario; go('run', { suffix: res.scenario }); } },
    home: () => go(HOME[UI.role]),
    'drawer-open': () => { const d = $('#drawer'); d.hidden = false; document.body.classList.add('drawer-on'); $('.states-fab').setAttribute('aria-expanded', 'true'); d.querySelector('button').focus(); },
    'drawer-close': () => { $('#drawer').hidden = true; document.body.classList.remove('drawer-on'); $('.states-fab').setAttribute('aria-expanded', 'false'); },
    dismiss: () => { UI.banner = null; render(); },
    overlay: (el, ev) => { if (ev.target === el) closeModal(); },
    'modal-close': () => closeModal(),
    nav: (el) => go(el.dataset.to, { suffix: el.dataset.suffix }),
    state: (el) => triggerState(el.dataset.key, Number(el.dataset.i)),

    /* A01 / A02 */
    'search-refresh': () => { UI.search.at = now(); UI.banner = null; render(); },
    reserve: (el) => {
      const id = el.dataset.id, v = S.vehicles[id];
      if (!isAvailable(v)) { UI.search.at = now(); return setBanner('err', 'Vehicle no longer available (E2)', `${id} is now ${vehicleStatus(v).toLowerCase()}. The list was refreshed.`); }
      S.pending = id; go('reservation', S.reservation ? { banner: banner('warn', 'One reservation at a time (BR-A02-2)', `You already hold ${S.reservation.id}. Cancel it before reserving another vehicle.`) } : {});
    },
    'pending-cancel': () => { S.pending = null; UI.banner = null; render(); },
    'reserve-confirm': () => confirmReservation(),
    'res-cancel': () => {
      const r = S.reservation;
      openModal({ title: `Cancel reservation ${r.id}?`, body: `<p>${r.vehicle} is released only if it is still serviceable and is not held for charging or an incident. This cannot be undone.</p>`,
        actions: `<button class="btn" data-act="modal-close" data-autofocus>Keep</button><button class="btn danger" data-act="res-cancel-yes">Cancel reservation</button>` });
    },
    'res-cancel-yes': () => {
      closeModal(); const out = releaseReservation(); if (!out) return;
      toast(`<b>${out.r.id}</b> cancelled`);
      setBanner('ok', 'Cancelled (A1)', `${out.r.id} is cancelled. ${out.v.id} is ${vehicleStatus(out.v) === 'Available' ? 'available again' : 'not available: ' + vehicleStatus(out.v).toLowerCase()}.`);
    },
    /* A03 */
    'pick-cancel': () => { UI.pick.check = null; UI.pick.input = ''; setBanner('info', 'Pick-up not confirmed (A3)', 'You left before confirming departure. Your reservation is unchanged.'); },
    'pick-confirm': () => pickConfirm(),
    /* A04 */
    'ret-hub': (el) => {
      if (!S.trip) return;
      if (!holdReturn(el.dataset.hub)) return setBanner('warn', 'This hub has no usable slot');
      UI.banner = null; render();
    },
    'ret-change': () => { releaseReturnHold(); setBanner('info', 'Destination released (A5)', 'The previous hold was released. Choose another destination hub.'); },
    /* A05 */
    'evt-cancel': () => { Object.assign(UI.evt, { battery: '18', at: hms(now()), eventId: '', reference: '', connected: false }); setBanner('info', 'Preview cancelled (A3)', 'Nothing was sent. The demo state is unchanged.'); },
    seed: () => {
      const fx = $('#fixture').value;
      if (fx === S.fixture && S.version === S.initialVersion && !S.events.length) return setBanner('info', 'Repeated command (A4)', `Fixture ${fx} is already loaded. Nothing changed.`);
      loadFixture(fx); setBanner('ok', `Seeded, ${fx}`, 'The demo environment now matches the selected approved fixture version.');
    },
    reset: () => openModal({ title: 'Reset demo data?', body: `<p>All demo state is replaced by fixture <b>${esc($('#fixture') ? $('#fixture').value : S.fixture)}</b>. Requests from the previous run cannot act on the new dataset.</p>`,
      actions: `<button class="btn" data-act="modal-close" data-autofocus>Cancel</button><button class="btn danger" data-act="reset-yes">Reset</button>` }),
    'reset-yes': () => { const fx = $('#fixture') ? $('#fixture').value : S.fixture; closeModal(); loadFixture(fx); setBanner('ok', 'Demo data reset', `All demo state was replaced by ${fx} (new run ${S.runId}).`); },
    /* B01 */
    slot: (el) => { UI.park.sel = el.dataset.id; UI.banner = null; render(); },
    'slot-clear': () => { UI.park.sel = null; render(); },
    'park-reserve': () => {
      const f = UI.park, [a, b] = parkInterval();
      if (!f.date || f.date < DEMO_DAY || !Number.isFinite(a) || a % 1800 || b % 1800 || b - a < 1800 || b - a > 28800 || b > 86400 || (f.date === DEMO_DAY && a < now())) return setBanner('err', 'Invalid parking interval', 'Choose a future interval from 30 minutes to 8 hours on the half-hour grid.');
      if (!f.sel || slotState(f.sel) !== 'free') { f.sel = null; return setBanner('err', 'Slot unavailable', 'Pick another slot.'); }
      const bookings = S.parking.reservations.filter((r) => r.vehicle === f.vehicle && r.dateKey === f.date && ['Confirmed', 'Checked in'].includes(r.status));
      if (bookings.some((r) => overlaps(a, b, toSec(r.start), toSec(r.end)))) return setBanner('err', 'Vehicle already booked during this interval');
      let from = a, end = b;
      for (const r of bookings.sort((x, y) => toSec(y.end) - toSec(x.end))) if (toSec(r.end) === from) from = toSec(r.start);
      for (const r of bookings.sort((x, y) => toSec(x.start) - toSec(y.start))) if (toSec(r.start) === end) end = toSec(r.end);
      if (end - from > 28800) return setBanner('err', 'Consecutive reservations exceed 8 hours');
      const id = 'PK-' + S.seq.pk++;
      S.parking.reservations.unshift({ id, vehicle: f.vehicle, slot: f.sel, hub: f.hub, dateKey: f.date, date: fmtDate(f.date), start: hm(a), end: b === 86400 ? '24:00' : hm(b), status: 'Confirmed' });
      f.sel = null;
      changed(); evaluateCharging();
      setBanner('ok', `Booking ${id} confirmed`);
    },
    'park-in': (el) => {
      const r = bookingFor(el);
      if (r?.status !== 'Confirmed' || r.dateKey !== DEMO_DAY || now() < toSec(r.start) || now() >= toSec(r.end)) return setBanner('err', 'Check-in is outside the active booking window');
      if (S.parking.reservations.some((b) => b.id !== r.id && b.hub === r.hub && b.slot === r.slot && b.status === 'Checked in')
        || !physicalSlotAvailable(r.hub, r.slot, now(), toSec(r.end), r.vehicle, r.id)) return setBanner('warn', 'Slot is blocked', 'Report the blocked slot to request Operator assistance.');
      Object.assign(r, { status: 'Checked in', arrivedAt: now() });
      changed(); evaluateCharging(); setBanner('ok', 'Checked in to ' + r.slot);
    },
    'park-report': (el) => {
      const r = bookingFor(el);
      if (r?.status !== 'Confirmed') return;
      openModal({ title: 'Report blocked slot', body: '<label class="field"><span>What is blocking the slot?</span><input id="park-reason"></label><label class="check"><input type="checkbox" id="park-consent"> I agree to move to an available slot at the same hub</label>',
        actions: `<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="park-report-yes" data-id="${r.id}">Send report</button>` });
    },
    'park-report-yes': (el) => {
      const r = bookingFor(el), issue = $('#park-reason').value.trim();
      if (r?.status !== 'Confirmed' || !issue) return setBanner('warn', 'Describe the blockage before sending the report');
      r.issue = issue;
      r.consent = $('#park-consent').checked ? 'CONSENT-' + r.id : null;
      const overstay = S.parking.reservations.some((b) => b.id !== r.id && b.hub === r.hub && b.slot === r.slot && b.status === 'Checked in' && b.overstay);
      const key = r.hub + '/' + r.slot;
      if (!overstay && !S.parking.blocks.includes(key)) S.parking.blocks.push(key);
      const rCharge = S.charging.requests.find((q) => q.hub === r.hub && q.slot === r.slot && liveCharge(q));
      if (rCharge && !overstay) recordIncident(rCharge.point, 'UNSAFE_SLOT', issue);
      changed(); evaluateCharging(); closeModal(); setBanner('ok', 'Blockage reported to Operations', r.consent ? 'Relocation consent recorded.' : 'Your booking remains in place.');
    },
    'park-relocate': (el) => {
      const r = bookingFor(el);
      if (r?.status !== 'Confirmed' || !r.issue || !r.consent) return setBanner('warn', 'Relocation needs a blockage report and Student consent');
      const start = Math.max(now(), toSec(r.start)), end = toSec(r.end);
      const blockedByOverstay = S.parking.reservations.some((b) => b.id !== r.id && b.hub === r.hub && b.slot === r.slot && b.status === 'Checked in' && b.overstay);
      const desiredEnd = blockedByOverstay ? Math.min(86400, end + Math.max(0, start - toSec(r.start))) : end;
      const choices = Object.keys(S.parking.slots).filter((slot) => slot !== r.slot && physicalSlotAvailable(r.hub, slot, start, end, r.vehicle));
      if (r.dateKey !== DEMO_DAY || start >= end || !choices.length) return setBanner('warn', 'No alternative slot is available in the remaining window');
      openModal({ title: 'Relocate ' + r.id, body: `<p>Consent: ${r.consent}. ${desiredEnd > end ? 'Time lost to overstay is restored when the replacement has room.' : 'The original end time is kept.'}</p>${field('New slot', `<select id="park-move-slot">${opts(choices, choices[0])}</select>`)}`,
        actions: `<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="park-move-yes" data-id="${r.id}">Confirm move</button>` });
    },
    'park-move-yes': (el) => {
      const r = bookingFor(el), slot = $('#park-move-slot').value;
      closeModal();
      if (r?.status !== 'Confirmed' || !r.consent || now() >= toSec(r.end) || !physicalSlotAvailable(r.hub, slot, Math.max(now(), toSec(r.start)), toSec(r.end), r.vehicle)) return setBanner('err', 'Replacement is no longer available');
      const old = r.slot, originalEnd = toSec(r.end);
      const overstay = S.parking.reservations.some((b) => b.id !== r.id && b.hub === r.hub && b.slot === old && b.status === 'Checked in' && b.overstay);
      const moveAt = Math.max(now(), toSec(r.start));
      const desiredEnd = overstay ? Math.min(86400, originalEnd + Math.max(0, moveAt - toSec(r.start))) : originalEnd;
      const vehicleConflict = S.parking.reservations.some((b) => b.id !== r.id && b.vehicle === r.vehicle && b.dateKey === r.dateKey &&
        ['Confirmed', 'Checked in'].includes(b.status) && overlaps(originalEnd, desiredEnd, toSec(b.start), toSec(b.end)));
      const compensated = desiredEnd > originalEnd && !vehicleConflict && physicalSlotAvailable(r.hub, slot, moveAt, desiredEnd, r.vehicle);
      if (compensated) {
        r.start = hm(moveAt);
        r.end = desiredEnd === 86400 ? '24:00' : hm(desiredEnd);
      }
      r.slot = slot;
      r.issue = 'Moved from ' + old + ' by Operations' + (compensated ? '. Lost time restored.' : desiredEnd > originalEnd ? '. Original end kept because extra time was unavailable.' : '');
      r.relocation = { from: old, to: slot, consent: r.consent, at: now(), actor: 'Operator' };
      r.consent = null;
      for (const q of S.charging.requests.filter((x) => x.hub === r.hub && x.slot === old && x.vehicle === r.vehicle && x.status === 'Accepted')) {
        Object.assign(q, { status: 'Queued', point: 'None', window: 'Pending', connected: false });
      }
      changed(); evaluateCharging(); setBanner('ok', r.id + ' moved to ' + slot);
    },
    'park-out': (el) => showDeparture(el, false),
    'park-recover': (el) => showDeparture(el, true),
    'park-depart-yes': (el) => {
      const r = bookingFor(el), verified = $('#park-left').checked, evidence = $('#park-exit-reason')?.value.trim();
      if (!verified || (el.dataset.operator && !evidence)) return setBanner('warn', 'Confirm departure and provide the required evidence');
      closeModal();
      if (r?.status !== 'Checked in' || chargingAt(r)) return setBanner('err', 'Departure cannot be recorded while charging or without occupancy');
      completeParking(r, now(), evidence ? 'Operator: ' + evidence : 'Student check-out');
      evaluateCharging(); setBanner('ok', 'Checked out of ' + r.slot);
    },
    'charge-depart': (el) => {
      const r = S.charging.requests.find((q) => q.id === el.dataset.id && q.occupied && !q.booking && q.status !== 'Charging');
      if (!r) return;
      if (!el.dataset.confirmed) return openModal({ title: 'Confirm departure', body: '<p>Confirm the cable is disconnected and the vehicle has left the slot.</p>',
        actions: `<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="charge-depart" data-id="${r.id}" data-confirmed="yes">Confirm departure</button>` });
      closeModal(); r.occupied = false;
      changed(); evaluateCharging(); setBanner('ok', 'Occupancy released');
    },
    'park-cancel': (el) => {
      const r = bookingFor(el);
      if (r?.status !== 'Confirmed') return;
      openModal({ title: `Cancel booking ${r.slot}?`, body: `<p>${r.date}, ${r.start} to ${r.end} at ${esc(r.hub)}.</p>`,
        actions: `<button class="btn" data-act="modal-close">Keep booking</button><button class="btn danger" data-act="park-cancel-yes" data-id="${r.id}">Cancel booking</button>` });
    },
    'park-cancel-yes': (el) => {
      closeModal();
      const r = bookingFor(el);
      if (r?.status !== 'Confirmed') return;
      r.status = 'Canceled'; changed(); evaluateCharging(); setBanner('ok', 'Booking ' + r.id + ' canceled');
    },
    /* B02 */
    'chg-refresh': async () => {
      const runId = S.runId;
      UI.chg.refreshing = true; render(); await sleep(350);
      UI.chg.refreshing = false;
      if (runId !== S.runId) return;
      const observation = { battery: S.charging.requests.find((r) => r.vehicle === 'EV-021' && r.status === 'Charging')?.battery ?? S.charging.battery, at: now() };
      S.charging.battery = observation.battery;
      S.charging.readAt = observation.at;
      changed();
      UI.banner = null; render();
    },
    'chg-suggest': (el) => { UI.chg.by = el.dataset.by; UI.chg.ack = false; render(); },
    'chg-modify': (el) => {
      const r = S.charging.requests.find((x) => x.id === el.dataset.id);
      if (r?.status !== 'Queued' || r.vehicle !== UI.chg.vehicle) return;
      Object.assign(UI.chg, { hub: r.hub, editing: r.id, target: String(r.target), from: r.from, by: r.by, ack: false });
      UI.banner = null; render(); window.scrollTo({ top: 0 });
    },
    'chg-edit-cancel': () => { Object.assign(UI.chg, { editing: null, target: '70', from: '13:00', by: '17:30', ack: false }); UI.banner = null; render(); },
    'chg-cancel': (el) => {
      const r = S.charging.requests.find((x) => x.id === el.dataset.id);
      openModal({ title: `Cancel ${r.id}?`, body: `<p>Target ${r.target}%, ready by ${r.by}.</p>`,
        actions: `<button class="btn" data-act="modal-close" data-autofocus>Keep request</button><button class="btn danger" data-act="chg-cancel-yes" data-id="${r.id}">Cancel request</button>` });
    },
    'chg-cancel-yes': (el) => {
      closeModal();
      const r = S.charging.requests.find((x) => x.id === el.dataset.id);
      if (!r || r.vehicle !== UI.chg.vehicle || !['Queued', 'Accepted'].includes(r.status)) return setBanner('err', 'A started or closed session cannot be canceled');
      finishCharge(r, 'Canceled', 'Canceled by Student.');
      evaluateCharging();
      if (UI.chg.editing === r.id) ACT['chg-edit-cancel']();
      setBanner('ok', `${r.id} canceled`);
    },
    /* B03 */
    'sim-charge-event': (el) => {
      const r = S.charging.requests.find((x) => x.id === el.dataset.id);
      if (!r) return;
      Object.assign(UI.evt, { type: el.dataset.type, eventId: '', target: r.vehicle, slot: r.slot, reference: r.id, at: hms(now()), connected: el.dataset.type === 'presence' });
      go('demodata');
    },
    cp04: () => {
      const incident = activeIncidents('CP-04')[0];
      if (incident) ACT['inc-open']({ dataset: { id: incident.id } });
      else setBanner('info', 'No active CP-04 incident');
    },
    'net-refresh': () => { UI.banner = banner('info', 'Network refreshed', 'State v' + S.version + ', updated ' + hms(S.observedAt) + '.'); render(); },
    'chg-view': (el) => {
      const r = S.charging.requests.find((x) => x.id === el.dataset.id);
      if (!r || (UI.role === 'student' && r.vehicle !== UI.chg.vehicle)) return;
      const keyValues = [['Status', r.status], ['Vehicle', r.vehicle], ['Hub', r.hub], ['Charger / slot', r.point + ' / ' + (r.slot || '—')],
        ['Available from / ready by', r.from + ' / ' + r.by], ['Allocation', r.window], ['Battery / target', (r.battery ?? readBattery(r)) + '% / ' + r.target + '%'],
        ['Started / ended', (r.startedAt == null ? '—' : hms(r.startedAt)) + ' / ' + (r.endedAt == null ? '—' : hms(r.endedAt))], ['Reason', r.reason || '—']];
      openModal({ title: r.id, body: '<dl class="kv">' + keyValues.map(([k, v]) => '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>',
        actions: '<button class="btn primary" data-act="modal-close">Close</button>' });
    },
    /* C02 */
    'inc-open': (el) => { S.incSel = el.dataset.id; UI.incFilter = 'All'; go('incidents'); },
    'inc-sel': (el) => { S.incSel = el.dataset.id; UI.banner = null; render(); },
    'inc-retry': () => {
      const i = S.incidents.find((x) => x.id === S.incSel);
      if (!i || i.status !== 'ACTIVE' || i.response !== 'Pending') return;
      openModal({ title: 'Confirm incident handling', body: '<label class="check"><input type="checkbox" id="incident-safe"> Owning workflow confirmed safe handling</label>',
        actions: `<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="inc-retry-yes" data-id="${i.id}">Record response</button>` });
    },
    'inc-retry-yes': (el) => {
      const i = S.incidents.find((x) => x.id === el.dataset.id);
      const verified = $('#incident-safe').checked;
      closeModal();
      if (!i || i.status !== 'ACTIVE' || i.response !== 'Pending') return;
      if (!verified) return setBanner('warn', 'Response remains pending', 'Safe handling has not been confirmed.');
      i.response = 'Complete'; i.last = 'Safe handling confirmed';
      changed();
      setBanner('ok', `${i.id} response complete`, `${i.owner} confirmed safety handling. ${i.id} can now be resolved with recovery evidence.`);
    },
    'inc-resolve': () => {
      const i = S.incidents.find((x) => x.id === S.incSel);
      openModal({ title: `Resolve ${i.id}?`, body: `<p>Close only this cause after safety checks. Other active causes on ${esc(i.target)} still block restoration.</p><label class="field"><span>Restoration evidence</span><input id="inc-ev" placeholder="e.g. Cable replaced, insulation test passed"></label><p class="field-err" id="inc-ev-err" hidden>Evidence is required.</p>`,
        actions: '<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="inc-resolve-yes">Resolve</button>' });
    },
    'inc-resolve-yes': () => {
      const evidence = $('#inc-ev').value;
      if (!evidence.trim()) { $('#inc-ev-err').hidden = false; return; }
      const i = S.incidents.find((x) => x.id === S.incSel);
      closeModal();
      if (!resolveIncident(i, evidence)) return setBanner('err', 'Incident cannot be resolved until handling is confirmed');
      const others = activeIncidents(i.target);
      setBanner(others.length ? 'warn' : 'ok', i.id + ' resolved', others.length ? 'Other active causes still block ' + i.target + '.' : 'The selected cause was closed.');
    },
    'inc-record': (el) => openModal({ title: 'Record incident', body: `<div class="fields">
        <label class="field"><span>Target</span><select id="ri-t">${opts([...new Set(['CP-04', 'CP-07', 'M03', 'CH-C02', ...Object.keys(S.vehicles), 'EV-021', ...chargerTargets(), 'X99 (unknown)'])], el?.dataset?.target || 'CP-04')}</select></label>
        <label class="field"><span>Cause</span><select id="ri-c">${opts(['CABLE_FAULT', 'COOLING_FAULT', 'BRAKE_FAULT', 'INSPECTION', 'UNSAFE_SLOT'], 'CABLE_FAULT')}</select></label>
        <label class="field"><span>Reason</span><input id="ri-r" placeholder="What was observed"></label><p class="field-err" id="ri-err" hidden></p></div>`,
      actions: '<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="inc-record-yes">Record</button>' }),
    'inc-record-yes': () => {
      const t = $('#ri-t').value, c = $('#ri-c').value, r = $('#ri-r').value.trim(), err = $('#ri-err');
      const fail = (m) => { err.hidden = false; err.textContent = m; };
      if (!Object.hasOwn(S.vehicles, t) && t !== 'EV-021' && !chargerTargets().includes(t)) return fail('Invalid event or command, A1: unknown target. Nothing changes.');
      if (!r) return fail('Invalid event or command, A1: a reason is required. Nothing changes.');
      if (c === 'BRAKE_FAULT' && !t.startsWith('V') && t !== 'EV-021') return fail('Invalid event or command, A1: cause does not match a charger target.');
      const dup = S.incidents.find((x) => x.target === t && x.cause === c && x.status === 'ACTIVE');
      closeModal();
      if (dup) { S.incSel = dup.id; return setBanner('info', 'Repeated request (A2)', `${dup.id} already records ${c} on ${t}. Its recorded outcome is shown. No second incident.`); }
      const incident = recordIncident(t, c, r);
      S.incSel = incident.id;
      setBanner('ok', incident.id + ' recorded', t + ' is blocked. Response remains pending.');
    },
    /* C03 */
    'ord-sel': (el) => { S.ordSel = el.dataset.id; UI.banner = null; render(); },
    'ord-create': (el, pre) => openModal({ title: 'Create redistribution order', body: `<div class="fields">
        <label class="field"><span>Vehicle</span><select id="oc-v">${opts(Object.values(S.vehicles).map((v) => [v.id, v.id + ', ' + (v.hub || 'In transit') + ', ' + vehicleStatus(v)]), (typeof pre === 'string' && pre) || (el.dataset && el.dataset.v) || 'V07')}</select></label>
        <label class="field"><span>Destination hub</span><select id="oc-d">${opts(Object.values(HUB_LABELS), (el.dataset && el.dataset.to) || 'Campus')}</select></label><p class="field-err" id="oc-err" hidden></p></div>`,
      actions: '<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="ord-create-yes">Create order</button>' }),
    'ord-create-yes': () => {
      const v = $('#oc-v').value, d = $('#oc-d').value, err = $('#oc-err');
      const fail = (m) => { err.hidden = false; err.textContent = m; };
      const vehicle = S.vehicles[v];
      if (!vehicle || !isAvailable(vehicle)) return fail('Ineligible vehicle: ' + (vehicle ? vehicleStatus(vehicle) : 'unknown'));
      const from = HUB_LABELS[vehicle.hub];
      if (d === from) return fail('Destination must differ from the source hub.');
      if (!freeHubSlot(fullHub(d))) return fail('Destination has no serviceable capacity.');
      if (S.orders.some((o) => o.vehicle === v && ['CREATED', 'STARTED'].includes(o.status))) return fail('There is already an open order for this vehicle.');
      closeModal();
      const id = 'R' + S.seq.ord++;
      S.orders.push({ id, vehicle: v, from, to: d, status: 'CREATED', protect: 'none yet', usage: 'Available', arrival: 'None', createdAt: now() });
      S.ordSel = id;
      changed(); setBanner('ok', 'Order ' + id + ' created', 'Confirm departure to start the order.');
    },
    'ord-start': () => {
      const o = S.orders.find((x) => x.id === S.ordSel);
      openModal({ title: `Start ${o.id}?`, body: `<p>Start revalidates eligibility, records the validated departure of ${o.vehicle} from ${o.from} and protects a destination slot at ${o.to}.</p><label class="check"><input type="checkbox" id="ord-departure"> Departure from the recorded source slot is verified</label>`, actions: `<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="ord-start-yes">Start</button>` });
    },
    'ord-start-yes': () => {
      const verified = $('#ord-departure').checked;
      const o = S.orders.find((x) => x.id === S.ordSel);
      closeModal();
      if (!verified || !startOrder(o)) return setBanner('warn', 'Order cannot start', 'Verify departure and confirm the source vehicle and destination slot are still eligible.');
      setBanner('ok', o.id + ' started', o.protect + ' is held until arrival.');
    },
    'ord-cancel': () => {
      const o = S.orders.find((x) => x.id === S.ordSel);
      if (o?.status !== 'CREATED') return setBanner('warn', 'Only an unstarted order can be canceled');
      o.status = 'CANCELLED'; changed();
      setBanner('ok', `${o.id} cancelled`, 'Unstarted order cancelled. No slot was held and the vehicle stays at its source hub.');
    },
    'ord-complete': () => {
      const o = S.orders.find((x) => x.id === S.ordSel);
      openModal({ title: `Complete ${o.id}?`, body: `<p>Completion needs a confirmed arrival of ${o.vehicle} on the protected slot.</p><label class="check"><input type="checkbox" id="oc-arr"> Arrival of ${o.vehicle} at ${esc(o.protect)} is confirmed</label><p class="field-err" id="oc-arr-err" hidden>Completion not possible without arrival, the order stays STARTED.</p>`,
        actions: '<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="ord-complete-yes">Complete</button>' });
    },
    'ord-complete-yes': () => {
      if (!$('#oc-arr').checked) { $('#oc-arr-err').hidden = false; return; }
      closeModal(); const o = S.orders.find((x) => x.id === S.ordSel);
      if (o?.status !== 'STARTED') return setBanner('warn', 'Order is not in transit');
      const v = S.vehicles[o.vehicle], hub = fullHub(o.to);
      if (!v || v.usage !== 'REDISTRIBUTING') return setBanner('err', 'Vehicle is not in transit');
      if (occupiedHubSlots(hub).has(o.destSlot) || activeIncidents(pointFor(hub, o.destSlot)).some((i) => i.cause === 'UNSAFE_SLOT')) {
        return setBanner('warn', 'Protected slot unavailable', 'Choose a replacement before confirming arrival.');
      }
      Object.assign(v, { hub, slot: o.destSlot, usage: 'Available' });
      Object.assign(o, { status: 'COMPLETED', usage: vehicleStatus(v), arrival: 'confirmed ' + hm(now()) });
      changed(); evaluateCharging();
      setBanner('ok', `${o.id} completed`, `${o.vehicle} occupies ${o.protect}. The protection converted to occupancy without a duplicate allocation.`);
    },
    'ord-replace': () => {
      const o = S.orders.find((x) => x.id === S.ordSel);
      if (o?.status !== 'STARTED') return;
      const hub = fullHub(o.to);
      const slot = freeHubSlot(hub);
      if (!slot) return setBanner('warn', 'No replacement at the destination hub');
      o.destSlot = slot;
      o.protect = o.to + ' ' + slot;
      changed(); setBanner('ok', 'Destination protection moved to ' + slot);
    },
    /* D01 */
    'sc-sel': (el) => { S.scSel = el.dataset.id; UI.banner = null; render(); },
    'sc-new': () => { const i = $('#sc-form select'); i && i.focus(); },
    'sc-cancel': () => { Object.assign(UI.sc, { hub: 'Metro', template: 'Demand surge', intensity: '1.5', duration: '120', seed: '', errors: {} }); setBanner('info', 'Operator cancels (A1)', 'The form was cleared. Nothing is stored.'); },
    'sc-run': () => { UI.run.scenario = S.scSel; go('run', { suffix: S.scSel }); },
    /* D02 */
    'run-start': () => runSim(),
    'run-cancel': () => { clearInterval(UI.run.timer); UI.run.running = false; setBanner('warn', 'Run cancelled (A1)', 'No partial result is stored and nothing is reported as complete.'); },
    /* D03 */
    'rec-rerun': (el) => {
      const res = S.results[UI.suffix], key = el.dataset.id;
      const sc = res && S.scenarios.find((x) => x.id === res.scenario);
      if (!sc || !recommendations(sc, res).some(([id]) => id === key)) return;
      const prior = Object.values(S.results).find((x) => x.original === res.id && x.recommendation === key);
      if (prior) return setBanner('info', prior.id + ' already evaluated');
      const id = 'RES-D' + S.seq.res2++;
      S.results[id] = { ...makeResult(sc, id, key), original: res.id };
      setBanner('ok', id + ' saved', 'Rerun used the original snapshot, seed and demand.');
    },
    'rec-plan': () => go('redistribution'),
  };

  function loadFixture(fx) {
    const keep = fixture(fx);
    UI.offset = 0;
    Object.keys(S).forEach((k) => delete S[k]); Object.assign(S, keep);
    prepareFixture();
    UI.evtResult = null; UI.pick.check = null; UI.search.at = now();
    UI.evt.at = hms(now());
    UI.chg.editing = null;
    UI.chg.ack = false;
    clearInterval(UI.run.timer); UI.run.running = false;
    toast(`Fixture <b>${fx}</b> loaded, run ${S.runId}`);
  }

  /* ================= submit handlers ================= */
  const SUBMIT = {
    search: () => { if (!validateSearch()) { UI.banner = banner('err', 'Invalid query (E1)', 'Correct the highlighted fields. The search runs only after the fields are corrected.'); return render(); } UI.search.at = now(); UI.banner = null; render(); },
    'pick-check': () => pickCheck(),
    return: () => confirmReturn(),
    event: () => submitEvent(),
    charge: () => submitCharge(),
    scenario: () => submitScenario(),
  };

  /* ================= model binding ================= */
  function setModel(path, value) {
    const parts = path.split('.');
    let o = UI; for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    o[parts[parts.length - 1]] = value;
  }
  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.dataset.model) {
      setModel(el.dataset.model, el.type === 'checkbox' ? el.checked : el.value);
      if (el.dataset.live !== undefined) { const p = $('#evt-preview'); if (p) p.innerHTML = previewHTML(); }
    }
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (!el.dataset.model) return;
    setModel(el.dataset.model, el.type === 'checkbox' ? el.checked : el.value);
    if (el.type === 'checkbox' || el.tagName === 'SELECT' || el.dataset.dirty || el.dataset.rerender !== undefined || el.dataset.rerenderOnChange !== undefined) render();
  });
  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('form[data-submit]'); if (!f) return;
    ev.preventDefault(); if (UI.denied) return; SUBMIT[f.dataset.submit]();
  });
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]'); if (!el || el.disabled) return;
    const fn = ACT[el.dataset.act]; if (!fn || (UI.denied && !['nav', 'home', 'state', 'drawer-open', 'drawer-close', 'demo-clock', 'clock-advance', 'modal-close'].includes(el.dataset.act))) return;
    if (el.tagName === 'A') ev.preventDefault();
    fn(el, ev);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && UI.modal) closeModal();
    else if (ev.key === 'Escape' && !$('#drawer').hidden) ACT['drawer-close']();
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('tr.selectable[data-act]')) { ev.preventDefault(); ev.target.click(); }
  });
  window.addEventListener('hashchange', () => {
    const r = fromHash();
    if (r.route === UI.route && r.suffix === (UI.suffix || '')) return; // already rendered by go()
    UI.route = r.route; UI.suffix = r.suffix; UI.banner = null;
    if (r.route === 'run' && r.suffix) UI.run.scenario = r.suffix;
    render();
  });

  /* ================= render ================= */
  function render() {
    const r = ROUTES[UI.route];
    document.body.dataset.role = UI.role;
    UI.denied = r.role !== UI.role;
    $('#avatar').textContent = UI.role === 'student' ? 'TK' : 'OP';
    const items = MENU[UI.role];
    $('#nav').innerHTML = `<p class="nav-group">${UI.role === 'student' ? 'Student' : 'Operations'}</p><ul>${items.map(([k, label]) => `<li><a href="#/${ROUTES[k].path}" data-act="nav" data-to="${k}" ${!UI.denied && r.nav === k ? 'aria-current="page"' : ''}>${NAV_ICON[k] || ''}<span>${label}</span></a></li>`).join('')}</ul>`;
    saveState();
    $('#content').innerHTML = UI.denied ? deniedHTML(UI.route) : SCREENS[UI.route]();
    document.title = `${UI.denied ? 'Access denied' : r.title} - E-Mobility Hub`;
    const cur = $('#nav [aria-current]'), nav = $('#nav');
    if (cur && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = cur.offsetLeft - nav.clientWidth / 2 + cur.offsetWidth / 2;
    renderStates();
  }

  /* clock + countdowns + live charging session */
  setInterval(() => {
    const t = now();
    $('#clock').textContent = hms(t);
    document.querySelectorAll('[data-countdown]').forEach((el) => {
      const left = Number(el.dataset.countdown) - t;
      el.textContent = el.classList.contains('big') ? `${mmss(left)} remaining` : mmss(left);
    });
    if (tickState() && !UI.modal) render();
    if (UI.route === 'search' && UI.search.at != null && t - UI.search.at === 181) render();
  }, 1000);

  function tickState() {
    const version = S.version;
    if (S.returnHold && now() >= S.returnHold.until) releaseReturnHold();
    if (S.reservation && now() >= S.reservation.expires) expireReservation();
    for (const r of S.parking.reservations) {
      if (r.dateKey !== DEMO_DAY) continue;
      if (r.status === 'Confirmed' && now() >= toSec(r.end)) { r.status = 'Expired'; changed(); }
      if (r.status === 'Checked in' && now() >= toSec(r.end) && !r.overstay) { r.overstay = true; changed(); }
    }
    evaluateCharging();
    saveState();
    return version !== S.version || (UI.route === 'schedule' && S.charging.requests.some((r) => r.status === 'Charging'));
  }

  function prepareFixture() {
    S.epoch = Date.now();
    S.clockOffset = 0;
    S.observedAt = now();
    S.parking.blocks = [];
    S.charging.requests = S.charging.requests.filter((r) => r.status === 'Rejected').map((r) => ({ ...r, hub: PRIVATE_HUBS[0] }));
    S.incidents.push({ id: 'INC-288', target: 'CP-04', cause: 'CABLE_FAULT', where: PRIVATE_HUBS[0], status: 'ACTIVE',
      response: 'Complete', occurred: '08:05', affected: 'CP-04', last: 'Safe handling confirmed', owner: 'Parking / Charging' });
    S.vehicles.V18 = { id: 'V18', type: 'e-bike', battery: 70, hub: null, slot: null, serviceable: true, usage: 'REDISTRIBUTING', obs: now() };
    if (S.fixture === 'demo-v2') { S.vehicles.V07.battery = 68; S.parking.slots.P12 = 'free'; }
    S.orders[1].destSlot = 'C-07';
    S.orders[1].protect = 'Campus C-07';
    S.backgroundSlots = {};
    for (const [hub, cap] of Object.entries(S.hubCap)) {
      const used = occupiedHubSlots(hub), held = heldHubSlots(hub);
      S.backgroundSlots[hub] = hubSlots(hub).filter((slot) => !used.has(slot) && !held.has(slot))
        .slice(0, Math.max(0, cap.cap - cap.free - used.size - held.size));
    }
    S.vehicles.V12.serviceable = false;
    evaluateCharging();
    S.initialVersion = S.version;
    initializeScenarios();
  }

  /* boot */
  if (!restoreState()) prepareFixture();
  UI.evt.at = hms(now());
  UI.search.at = now();
  if (toSec(UI.search.dep) < now()) UI.search.dep = hm(now() + 60);
  UI.role = window.APP_ROLE === 'operator' ? 'operator' : 'student';
  const start = fromHash();
  UI.route = start.route; UI.suffix = start.suffix;
  if (start.route === 'run' && start.suffix) UI.run.scenario = start.suffix;
  tickState();
  if (!location.hash) { location.hash = '#/' + ROUTES[UI.route].path; }
  render();
})();
