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
      simIncidents: [],

      /* Module B */
      parking: {
        slots: { P01: 'free', P02: 'free', P03: 'free', P04: 'occupied', P05: 'free', P06: 'occupied', P07: 'free', P08: 'free', P09: 'free', P10: 'occupied', P11: 'free', P12: 'unavailable' },
        reservations: [],
      },
      charging: {
        battery: 24, readAt: toSec('08:08:32'),
        requests: [
          { id: 'CR-2042', vehicle: 'EV-021', owner: true, status: 'Accepted', point: 'CP-07', window: '15:00–16:30', target: 80, from: '13:00', by: '17:30', reason: '' },
          { id: 'CR-2045', vehicle: 'EV-021', owner: true, status: 'Queued', point: 'None', window: 'Pending', target: 70, from: '14:00', by: '18:00', reason: 'No continuous compatible interval yet' },
          { id: 'CR-2049', vehicle: 'EV-021', owner: true, status: 'Rejected', point: 'None', window: 'No compatible point', target: 90, from: '09:00', by: '10:00', reason: 'No compatible in-service point' },
        ],
        opQueue: [
          { id: 'CR-2042', vehicle: 'EV-021', status: 'Accepted', point: 'CP-07', window: '15:00–16:30' },
          { id: 'CR-2045', vehicle: 'EV-019', status: 'Queued', point: 'None', window: 'Awaiting slot' },
          { id: 'CR-2047', vehicle: 'EV-043', status: 'Accepted', point: 'CP-02', window: '16:30–18:00' },
          { id: 'CR-2051', vehicle: 'EV-030', status: 'Queued', point: 'None', window: 'Re-evaluating' },
        ],
        live: { battery: 56, vehicle: 'EV-021', target: 80, point: 'CP-07', state: 'Charging' },
        cp04: 'Out of Service',
      },

      /* Module C (snapshot v142 · 09:42) */
      network: [
        { hub: 'Metro', c: 12, s: 10, occ: '8', held: '2', free: '0', queue: '3', status: 'CAPACITY REACHED', tone: 'err' },
        { hub: 'Campus', c: 10, s: 10, occ: '5', held: '1', free: '4', queue: '1', status: '4 slots allocatable', tone: 'ok' },
        { hub: 'Dormitory', c: 8, s: 0, occ: '2 (unsafe)', held: '0', free: '0', queue: '0', status: 'UNAVAILABLE. Ratio N/A', tone: 'warn' },
        { hub: 'Service area', c: 6, s: 'Unknown', occ: 'Unknown', held: 'Unknown', free: 'Unknown', queue: 'Unknown', status: 'DATA UNAVAILABLE', tone: 'mute' },
      ],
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
      eligibility: [
        { v: 'V09', where: 'Metro', why: 'eligible at this snapshot', ok: true },
        { v: 'V12', where: 'Metro', why: 'OUT_OF_SERVICE', ok: false },
        { v: 'V13', where: 'Active trip', why: 'ACTIVE_TRIP', ok: false },
      ],

      /* Module D */
      scenarios: [
        { id: 'SC-D101', hub: 'Metro', template: 'Demand surge', intensity: '1.5', duration: '120', seed: '48213', snapshot: 'v142', status: 'Saved', result: 'RES-D201' },
        { id: 'SC-D103', hub: 'Campus', template: 'Charging-demand surge', intensity: '1.3', duration: '90', seed: '71904', snapshot: 'v142', status: 'Saved', result: null },
      ],
      scSel: 'SC-D101',
      results: {},
      recs: {
        'REC-D301': { state: 'Feasible', rerun: null },
        'REC-D302': { state: 'Confirmed by rerun', rerun: 'RES-D201-R1' },
        'REC-D303': { state: 'Feasible', rerun: null },
      },
    };
  }

  /* ================= app state ================= */
  const S = fixture();
  const UI = {
    role: 'student', route: 'search', banner: null, modal: null,
    clockBase: toSec('08:14:32'), t0: Date.now(), offset: 0,
    search: { origin: 'Metro Station', dest: 'Campus A', dep: '08:15', type: 'Any', min: '30', at: null, errors: {} },
    pick: { input: 'V07', check: null },
    ret: { hub: 'Campus A', holdUntil: null, battery: '46', problem: false, text: '', errors: {} },
    evt: { type: 'battery', target: 'V07', battery: '18', at: '08:40:12', cause: 'BRAKE_FAULT', reason: 'Rider report', incident: '', evidence: 'Workshop check passed', hub: 'Metro Station', slot: 'M-04' },
    evtResult: null,
    park: { vehicle: 'EV-021', hub: 'Central Campus Hub', date: '2026-11-03', start: '09:00', dur: '180', sel: 'P03' },
    chg: { vehicle: 'EV-021', hub: 'Central Campus Hub', target: '80', from: '13:00', by: '17:30', ack: false, editing: null, errors: {}, refreshing: false },
    netFilter: 'All hubs', netLoading: false,
    incFilter: 'ACTIVE', respFilter: 'All responses', incBusy: false,
    ordFilter: 'All orders',
    sc: { hub: 'Metro', template: 'Demand surge', intensity: '1.5', duration: '120', seed: '', errors: {} },
    run: { scenario: 'SC-D101', running: false, step: 0, steps: 24, timer: null },
    recBusy: null,
  };
  const now = () => UI.clockBase + Math.floor((Date.now() - UI.t0) / 1000) + UI.offset;

  // SC-D101 already has a finished result (as in WF-D02)
  S.results['RES-D201'] = makeResult(S.scenarios[0], 'RES-D201');

  /* ================= routes ================= */
  const ROUTES = {
    search: { role: 'student', path: 'student/search', nav: 'search', wf: 'WF-A01 (UC-A01)', title: 'Find a vehicle and hub' },
    reservation: { role: 'student', path: 'student/reservation', nav: 'reservation', wf: 'WF-A02 (UC-A02-R/C)', title: 'My reservation' },
    trip: { role: 'student', path: 'student/trip', nav: 'trip', wf: 'WF-A03 (UC-A03)', title: 'Pick up and active trip' },
    return: { role: 'student', path: 'student/return', nav: 'trip', wf: 'WF-A04 (UC-A04)', title: 'Return vehicle' },
    parking: { role: 'student', path: 'student/parking', nav: 'parking', wf: 'UI-B01 (UC-B01)', title: 'Parking Reservation' },
    charging: { role: 'student', path: 'student/charging', nav: 'charging', wf: 'UI-B02 (UC-B02)', title: 'Charging Request' },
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
    operator: [['network', 'Network Dashboard'], ['schedule', 'Charging Schedule'], ['incidents', 'Incidents'], ['redistribution', 'Redistribution'], ['whatif', 'What-if Simulation'], ['demodata', 'Simulation Data Tool']],
  };
  const HOME = { student: 'search', operator: 'network' };

  function go(route, opts = {}) {
    const r = ROUTES[route];
    const suffix = opts.suffix ? '/' + opts.suffix : '';
    UI.banner = opts.banner || null;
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
    if (!v.serviceable) return 'Out of service';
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
      const c = S.hubCap[h], n = hubVehicles(h), full = c.free === 0;
      return `<div class="hub-card ${full ? 'full' : ''}"><h4>${h}</h4><p>${full ? `Full, 0 / ${c.cap} free` : `${c.free} / ${c.cap} slots free`}</p><p>${n} vehicle${n === 1 ? '' : 's'}</p></div>`;
    }).join('');
    let table;
    if (f.at == null) table = `<div class="empty">Enter journey criteria and press Search.</div>`;
    else if (!results.length) {
      const alt = Object.values(S.vehicles).filter((v) => isAvailable(v)).sort((a, b) => DIST[f.origin][a.hub] - DIST[f.origin][b.hub]);
      table = `<div class="banner" role="status">${ICON.info}<div><b>No exact match (A1)</b><p>No ${f.type === 'Any' ? 'vehicle' : esc(f.type)} with at least ${esc(f.min)} % near ${esc(f.origin)}. Suggestions: ${alt.length ? alt.slice(0, 2).map((v) => `${v.id} at ${v.hub} (${DIST[f.origin][v.hub]} km, ${v.battery} %)`).join('. ') : 'none'}, a lower minimum, or another vehicle type.</p></div><span></span></div>`;
    } else {
      table = `<div class="table-wrap"><table><thead><tr><th>Vehicle</th><th>Type</th><th>Battery</th><th>Pickup hub</th><th>Distance</th><th>Free slots</th><th><span class="sr-only">Action</span></th></tr></thead><tbody>
        ${results.map((v, i) => `<tr><td class="mono">${v.id}</td><td>${v.type}</td><td>${battery(v.battery)}</td><td>${v.hub}</td><td>${DIST[f.origin][v.hub]} km</td><td>${S.hubCap[v.hub].free} / ${S.hubCap[v.hub].cap}</td>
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
    if (!f.dep) e.dep = 'Departure is required.';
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
    v.usage = 'Reserved'; S.pending = null;
    toast(`<b>${id2}</b> confirmed, ${id} held for ${HOLD_MIN} min`);
    setBanner('ok', `Reservation ${id2} confirmed`, `${id} is Reserved for you at ${v.hub}, slot ${v.slot}.`);
  }
  function releaseReservation(kind) {
    const r = S.reservation; if (!r) return;
    const v = S.vehicles[r.vehicle]; if (v.usage === 'Reserved') v.usage = 'Available';
    S.reservation = null;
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
    if (!v.serviceable) return setBanner('err', 'Vehicle unavailable (E3)', `${v.id} has a reported fault. It stays blocked. Find another vehicle.`);
    S.trip = { id: 'T-' + S.seq.trip++, vehicle: v.id, start: now(), from: v.hub, battery: v.battery, resId: r.id };
    S.hubCap[v.hub].free += 1;
    v.usage = 'InUse'; v.hub = null; v.slot = null;
    S.reservation = null; UI.pick.check = null; S.receipt = null;
    UI.ret = { hub: 'Campus A', holdUntil: now() + RETURN_HOLD_MIN * 60, battery: String(Math.max(0, S.trip.battery - 36)), problem: false, text: '', errors: {} };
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
    const sel = S.returnHubs.find((h) => h.hub === f.hub);
    const rows = S.returnHubs.map((h) => {
      const full = h.free === 0, chosen = h.hub === f.hub && !full;
      return `<tr class="${full ? 'dim' : 'selectable'} ${chosen ? 'selected' : ''}" ${full ? '' : `data-act="ret-hub" data-hub="${h.hub}"`}>
        <td style="width:44px;text-align:center"><input class="radio" type="radio" name="rhub" aria-label="${h.hub}" ${chosen ? 'checked' : ''} ${full || !t ? 'disabled' : ''}></td>
        <td>${chosen ? `<b>${h.hub}</b>` : h.hub}</td><td>${full ? 'Full' : h.free + ' free'}</td><td>${h.dist} km</td><td>${full ? 'Unavailable' : chosen ? 'Selected' : ''}</td></tr>`;
    }).join('');
    const holdTxt = t && sel && f.holdUntil ? (now() > f.holdUntil ? `<p class="field-err" style="font-weight:600">Hold ${sel.slot} expired. Choose a hub again.</p>` : `<p style="color:var(--text);font-weight:500;margin:10px 2px 0">Slot ${sel.slot} is held for you until ${hm(f.holdUntil)}.</p>`) : '';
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
    const sel = S.returnHubs.find((h) => h.hub === f.hub);
    if (!sel || sel.free === 0) return setBanner('warn', 'Hub full (A1)', 'Library has no free slot. Choose Campus A or Dormitory B. Your trip stays open.');
    if (!f.holdUntil || now() > f.holdUntil) { f.holdUntil = null; return setBanner('warn', 'Hold expired (E3)', `Hold ${sel.slot} expired before confirmation. The trip is still open. Choose a hub again.`); }
    const b = Number(f.battery);
    if (f.battery === '' || !Number.isInteger(b) || b < 0 || b > 100) { f.errors = { battery: 'Enter a whole number from 0 to 100.' }; return setBanner('err', 'Invalid battery (E2)', `Enter a value from 0 to 100. Your trip and hold ${sel.slot} are kept until ${hm(f.holdUntil)}.`); }
    f.errors = {};
    const v = S.vehicles[t.vehicle];
    v.hub = sel.hub; v.slot = sel.slot; v.battery = b; v.obs = now();
    let state = 'Available', reason = '';
    if (f.problem) { v.serviceable = false; v.usage = 'Available'; state = 'Unavailable, service issue reported'; reason = `Problem reported${f.text ? ': “' + f.text + '”' : ''}. An incident is opened for the operator. ${v.id} stays unavailable.`; }
    else { v.usage = 'Available'; if (b < MIN_USABLE) { state = 'Needs charging'; reason = `Charging required, A2: ${v.id} stays on slot ${sel.slot} for charging and is not shown as available until charging ends.`; } }
    sel.free -= 1; if (S.hubCap[sel.hub]) S.hubCap[sel.hub].free = Math.max(0, S.hubCap[sel.hub].free - 1);
    S.receipt = { trip: t.id, from: t.from, start: t.start, to: sel.hub, slot: sel.slot, end: now(), battery: b, state, reason };
    S.trip = null;
    toast(`Trip <b>${t.id}</b> closed at ${sel.hub}`);
    setBanner('ok', 'Return completed', `${t.id} is closed. ${v.id} occupies slot ${sel.slot} at ${sel.hub}.`);
  }

  /* ---------- WF-A05 Simulation Data Tool ---------- */
  const EVT_TYPES = [['battery', 'Battery reading'], ['failure', 'Failure'], ['recovery', 'Recovery'], ['presence', 'Presence'], ['departure', 'Departure']];
  SCREENS.demodata = () => {
    const f = UI.evt, v = S.vehicles[f.target];
    const openInc = S.simIncidents.filter((i) => i.target === f.target && i.open);
    if (f.type === 'recovery' && !openInc.find((i) => i.id === f.incident)) f.incident = openInc[0] ? openInc[0].id : '';
    let specific = '';
    if (f.type === 'battery') specific = `<div class="frow">${field('Battery (%)', `<input type="number" data-model="evt.battery" data-live value="${esc(f.battery)}">`)}${field('Observed at', `<input type="time" step="1" data-model="evt.at" data-live value="${esc(f.at)}">`)}</div>`;
    if (f.type === 'failure') specific = `<div class="frow">${field('Cause', `<select data-model="evt.cause" data-live>${opts(['BRAKE_FAULT', 'BATTERY_FAULT', 'LOCK_FAULT'].map((c) => [c, human(c)]), f.cause)}</select>`)}${field('Reason', `<input data-model="evt.reason" data-live value="${esc(f.reason)}">`)}</div>`;
    if (f.type === 'recovery') specific = `<div class="frow">${field('Incident', `<select data-model="evt.incident" data-live>${openInc.length ? opts(openInc.map((i) => [i.id, `${i.id} ${human(i.cause)}`]), f.incident) : '<option value="">No open incident</option>'}</select>`)}${field('Evidence', `<input data-model="evt.evidence" data-live value="${esc(f.evidence)}">`)}</div>`;
    if (f.type === 'presence') specific = `<div class="frow">${field('Seen at', `<select data-model="evt.hub" data-live>${opts(HUBS, f.hub)}</select>`)}${field('Observed at', `<input type="time" step="1" data-model="evt.at" data-live value="${esc(f.at)}">`)}</div>`;
    if (f.type === 'departure') specific = `<div class="frow">${field('Slot', `<input data-model="evt.slot" data-live value="${esc(f.slot)}">`)}${field('Observed at', `<input type="time" step="1" data-model="evt.at" data-live value="${esc(f.at)}">`)}</div>`;
    const r = UI.evtResult;
    const rTone = r ? (r.status === 'ACCEPTED' ? 's-green' : r.status === 'REJECTED' ? 's-red' : 's-grey') : 's-grey';
    const result = r ? `<div class="card-head"><h3>Last event</h3><span class="chip ${rTone}">${human(r.status)}</span></div>
        <p class="rec-why" style="margin-top:0">${esc(r.note)}</p><dl class="kv">${r.rows.map(([k, val]) => `<dt>${k}</dt><dd>${esc(val)}</dd>`).join('')}</dl>`
      : `<div class="card-head"><h3>Last event</h3></div><div class="empty">None</div>`;
    const st = vehicleStatus(v);
    const stTone = st === 'Available' ? 's-green' : st === 'Out of service' ? 's-red' : 's-amber';
    return `${head('Simulation data', `Demo data ${S.fixture}, state v${S.version}`)}${bannerHTML(UI.banner)}
      <div class="grid chg-main">
        <div class="card"><div class="card-head"><h3>Simulated event</h3></div>
          <form data-submit="event" class="fields" novalidate>
            <div class="seg" role="radiogroup" aria-label="Event type">${EVT_TYPES.map(([k, l]) => `<button type="button" role="radio" aria-checked="${f.type === k}" data-act="evt-type" data-v="${k}">${l}</button>`).join('')}</div>
            ${field('Vehicle', `<select data-model="evt.target" data-rerender>${opts(Object.keys(S.vehicles), f.target)}</select>`)}
            ${specific}
            <div class="est info" id="evt-preview">${previewHTML()}</div>
            <div class="btn-row" style="margin-top:2px"><button type="button" class="btn" data-act="evt-cancel">Clear</button><button class="btn primary grow" type="submit">Send event</button></div>
          </form></div>
        <div class="stack">
          <div class="card"><div class="card-head"><div><h3>Vehicle ${v.id}</h3><p class="sub">${v.hub ? `${v.hub}, slot ${v.slot}` : 'In transit'}</p></div><span class="chip ${stTone}">${st}</span></div>
            <div class="batt-bar" aria-hidden="true"><i class="batt-now" style="width:${v.battery}%;${v.battery < MIN_USABLE ? 'background:var(--rd)' : ''}"></i></div>
            <div class="batt-legend"><span>Battery <b>${v.battery}%</b></span><span>Read at <b>${hms(v.obs)}</b></span></div></div>
          <div class="card">${result}</div>
        </div></div>
      <div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Demo data</h3><p class="sub">Run ${esc(S.runId)}</p></div></div>
        <div class="demo-row">${field('Fixture', `<select id="fixture">${opts(['demo-v3', 'demo-v2'], S.fixture)}</select>`)}
          <button class="btn" data-act="seed">Seed</button><button class="btn danger" data-act="reset">Reset</button></div></div>`;
  };
  const previewHTML = () => `${ICON.info}<div>${eventPreview().replace('<b>Preview</b>', '<b>Preview</b><span>')}</span></div>`;
  function eventPreview() {
    const f = UI.evt, v = S.vehicles[f.target];
    if (f.type === 'battery') {
      const b = Number(f.battery);
      if (f.battery === '' || !Number.isFinite(b)) return '<b>Preview</b>Enter a battery reading.';
      const after = b < MIN_USABLE ? 'Needs charging. No longer reservable.' : (v.battery < MIN_USABLE ? 'Meets the minimum again. Availability is recomputed.' : 'Still meets the minimum usable level.');
      return `<b>Preview</b>${v.id} battery ${v.battery} % → ${esc(f.battery)} %.<br>${after}`;
    }
    if (f.type === 'failure') return `<b>Preview</b>Record ${human(f.cause).toLowerCase()} on ${v.id}. Block reservation and pick-up. Usage (${v.usage}) is kept.`;
    if (f.type === 'recovery') return f.incident ? `<b>Preview</b>Close ${esc(f.incident)} after safety checks. ${v.id} becomes serviceable if no other cause remains.` : `<b>Preview</b>${v.id} has no open incident. A recovery would be rejected.`;
    if (f.type === 'presence') return `<b>Preview</b>${v.id} observed at ${esc(f.hub)}. ${v.hub === f.hub ? 'Matches the recorded location.' : 'Does not match the recorded location (' + (v.hub || 'in transit') + ').'}`;
    return `<b>Preview</b>Departure of ${v.id} from slot ${esc(f.slot)}. Released only through its authorized departure workflow.`;
  }
  function submitEvent() {
    const f = UI.evt, v = S.vehicles[f.target];
    const payload = JSON.stringify([f.type, f.target, f.type === 'battery' ? [f.battery, f.at] : f.type === 'failure' ? [f.cause, f.reason] : f.type === 'recovery' ? [f.incident, f.evidence] : f.type === 'presence' ? [f.hub, f.at] : [f.slot, f.at]]);
    const reject = (code, title, note) => { UI.evtResult = { status: 'REJECTED', tone: 'err', rows: [['Reason', title], ['Applied', 'not applied'], ['Version', 'v' + S.version + ' (unchanged)']], note }; setBanner(code === 'E3' ? 'warn' : 'err', `${title}, ${code}`, note); };
    if (S.lastEvent && S.lastEvent.payload === payload) {
      UI.evtResult = { status: 'DUPLICATE', tone: '', rows: [['Event', S.lastEvent.id], ['Applied', 'once (original)'], ['Version', 'v' + S.lastEvent.version], ['Audit', S.lastEvent.audit]], note: 'The original result is shown. The event is not applied twice.' };
      return setBanner('info', 'Duplicate event (A4)', `Event ${S.lastEvent.id} was already processed. The original result is shown. It is not applied twice.`);
    }
    let effect = '';
    if (f.type === 'battery') {
      const b = Number(f.battery), t = toSec(f.at);
      if (f.battery === '' || !Number.isFinite(b) || b < 0 || b > 100) return reject('E2', 'Invalid payload or transition', 'Battery must be between 0 and 100. State / Event rejected the event. Nothing changed.');
      if (!Number.isFinite(t)) return reject('E2', 'Invalid payload or transition', 'Observation time is required.');
      if (t <= v.obs) return reject('E3', 'Stale observation', `${hms(t)} is older than the current reading (${hms(v.obs)}). The event is rejected and the current state is shown.`);
      v.battery = b; v.obs = t;
      effect = `${v.id} battery ${b} % → ${vehicleStatus(v)}`;
    } else if (f.type === 'failure') {
      if (!f.reason.trim()) return reject('E2', 'Invalid payload or transition', 'A failure needs a cause and a reason.');
      const id = 'INC-' + S.seq.inc++;
      S.simIncidents.push({ id, target: v.id, cause: f.cause, open: true });
      S.incidents.unshift({ id, target: v.id, cause: f.cause, where: `${v.hub || 'In transit'} / vehicle ${v.id}`, status: 'ACTIVE', response: 'Complete', occurred: hm(now()), affected: 'vehicle ' + v.id, last: 'OUT_OF_SERVICE', owner: 'Journey (Kim)' });
      v.serviceable = false;
      effect = `${id} recorded. ${v.id} out of service`;
    } else if (f.type === 'recovery') {
      const inc = S.simIncidents.find((i) => i.id === f.incident && i.open);
      if (!inc) return reject('E2', 'Invalid payload or transition', `${v.id} has no open incident to recover.`);
      if (!f.evidence.trim()) return reject('E2', 'Invalid payload or transition', 'Recovery needs restoration evidence.');
      inc.open = false;
      const opInc = S.incidents.find((i) => i.id === inc.id); if (opInc) opInc.status = 'RESOLVED';
      if (!S.simIncidents.some((i) => i.target === v.id && i.open)) v.serviceable = true;
      effect = `${inc.id} closed. ${v.id} ${vehicleStatus(v)}`;
    } else if (f.type === 'presence') {
      const t = toSec(f.at);
      if (!Number.isFinite(t)) return reject('E2', 'Invalid payload or transition', 'Observation time is required.');
      if (v.hub !== f.hub) return reject('E3', 'Stale or conflicting observation', `${v.id} is recorded at ${v.hub || 'no hub (in transit)'}. The observation conflicts and is rejected.`);
      effect = `${v.id} presence at ${f.hub} confirmed`;
    } else {
      if (!v.hub || v.slot !== f.slot.trim().toUpperCase()) return reject('E2', 'Invalid payload or transition', `${v.id} does not occupy slot ${f.slot}. Departure evidence does not match.`);
      effect = `Departure evidence for ${v.id} routed to its departure workflow`;
    }
    S.version += 1;
    const ev = { id: 'E-' + S.seq.evt++, audit: 'AU-' + S.seq.audit++, version: S.version, payload };
    S.lastEvent = ev; S.events.unshift(ev);
    UI.evtResult = { status: 'ACCEPTED', tone: 'ok', rows: [['Event', ev.id], ['Applied', 'once'], ['Version', 'v' + ev.version], ['Audit', ev.audit]], note: effect + '.' };
    toast(`Event <b>${ev.id}</b> accepted, state v${ev.version}`);
    UI.banner = null; render();
  }

  /* ---------- UI-B01 Parking ---------- */
  const fmtDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmtDur = (min) => { const h = Math.floor(min / 60), m = min % 60; return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`; };
  const BOLT = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2 4.5 14H11l-1 8 8.5-12H12z"/></svg>';
  function parkInterval(f = UI.park) { const s = toSec(f.start); return [s, s + Number(f.dur) * 60]; }
  // Availability for the chosen interval: fixed blocks, time-dependent bookings by others, and my own bookings.
  const OTHER_BOOKINGS = [['P02', '07:00', '10:00'], ['P07', '12:00', '15:30'], ['P11', '13:00', '18:00'], ['P05', '17:00', '21:00']];
  function slotState(id, f = UI.park) {
    const base = S.parking.slots[id];
    if (base === 'unavailable') return 'unavailable';
    const [a, b] = parkInterval(f);
    const mine = S.parking.reservations.find((r) => r.slot === id && r.dateKey === f.date && r.hub === f.hub && ['Confirmed', 'Checked in'].includes(r.status) && toSec(r.start) < b && toSec(r.end) > a);
    if (mine) return 'mine';
    if (base === 'occupied') return 'occupied';
    if (OTHER_BOOKINGS.some(([sid, s, e]) => sid === id && toSec(s) < b && toSec(e) > a)) return 'occupied';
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
        <span class="pslot-id">${id}</span><span class="pslot-st">${on ? 'Selected' : label[st]}</span>${st === 'unavailable' ? '' : `<span class="pslot-cp">${BOLT}CP-${id.slice(1)}</span>`}</button>`;
    }).join('');
    const summary = f.sel ? `<div class="sum-slot"><span>Slot</span><b>${f.sel}</b></div>
        <dl class="kv sum-kv"><dt>Hub</dt><dd>${esc(f.hub)}</dd><dt>Date</dt><dd>${fmtDate(f.date)}</dd><dt>Time</dt><dd>${hm(a)} to ${hm(b)} <span class="muted">(${fmtDur(Number(f.dur))})</span></dd><dt>Charger</dt><dd>CP-${f.sel.slice(1)} included</dd><dt>Vehicle</dt><dd>${esc(f.vehicle)}</dd></dl>
        <button class="btn primary block" data-act="park-reserve">Reserve ${f.sel}</button>
        <button class="btn block ghost" data-act="slot-clear" style="margin-top:8px">Choose another slot</button>`
      : `<div class="sum-empty">${ICON.info}<p><b>No slot selected</b>Pick a green slot on the map.</p></div>`;
    const mine = S.parking.reservations;
    const tone = { Confirmed: 's-blue', 'Checked in': 's-green', Completed: 's-grey', Canceled: 's-grey' };
    const list = mine.length ? `<div class="card" style="margin-top:16px"><div class="card-head"><h3>My bookings</h3></div><div class="blist">
      ${mine.map((r) => `<div class="bitem"><div class="bitem-slot">${r.slot}</div>
        <div class="bitem-main"><b>${esc(r.hub)}</b><span>${r.date}, ${r.start} to ${r.end}</span><span class="muted">Charger CP-${r.slot.slice(1)}, booking <span class="mono">${r.id}</span></span></div>
        <span class="chip ${tone[r.status]}">${r.status}</span>
        <div class="bitem-act">${r.status === 'Confirmed' ? `<button class="btn sm primary" data-act="park-in" data-id="${r.id}">Check in</button><button class="btn sm danger" data-act="park-cancel" data-id="${r.id}">Cancel</button>` : r.status === 'Checked in' ? `<button class="btn sm primary" data-act="park-out" data-id="${r.id}">Check out</button>` : ''}</div></div>`).join('')}
      </div></div>` : '';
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
      </div>${list}`;
  };

  /* ---------- UI-B02 Charging request ---------- */
  function chargeCalc(f = UI.chg) {
    const b = S.charging.battery, t = Number(f.target);
    const needMin = t > b ? Math.ceil(((t - b) / CHARGE_RATE) * 60) : 0;
    const winMin = (toSec(f.by) - toSec(f.from)) / 60;
    const suggest = Math.ceil((toSec(f.from) / 60 + needMin) / 30) * 30;
    return { b, t, needMin, winMin, fits: winMin > 0 && needMin <= winMin, suggest: `${pad(Math.floor(suggest / 60) % 24)}:${pad(suggest % 60)}`, suggestOk: suggest <= 23 * 60 + 30 };
  }
  function chargeRisk() { const c = chargeCalc(); return c.t > c.b && c.winMin > 0 && !c.fits ? c : null; }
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
  function updateChargeLive() {
    const c = chargeCalc(), el = (id) => document.getElementById(id);
    if (!el('chg-est')) return;
    el('chg-tval').textContent = UI.chg.target + '%';
    el('chg-fill-t').style.width = Math.max(0, Math.min(100, c.t)) + '%';
    el('chg-est').innerHTML = estimateHTML();
  }
  SCREENS.charging = () => {
    const f = UI.chg, c = S.charging, calc = chargeCalc();
    const age = Math.floor((now() - c.readAt) / 60), stale = age >= 10;
    const times = []; for (let m = 6 * 60; m <= 23 * 60 + 30; m += 30) times.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
    const est = !(calc.t > calc.b) || !(calc.winMin > 0) ? '' : calc.fits
      ? `<p class="note" style="margin:0">About ${fmtDur(calc.needMin)} to reach ${calc.t}%.</p>`
      : `<p class="note" style="margin:0">About ${fmtDur(calc.needMin)} to reach ${calc.t}%. May not finish by ${f.by}.</p>
         <label class="check"><input type="checkbox" data-model="chg.ack" ${f.ack ? 'checked' : ''}> Request anyway</label>`;
    const rows = c.requests.map((r) => `<tr><td class="mono">${r.id}</td><td><span class="pill ${r.status === 'Accepted' ? 'ok' : r.status === 'Rejected' ? 'err' : 'mute'}">${r.status}</span></td>
      <td>${r.status === 'Accepted' ? `${r.point}, ${r.window.replace('–', ' to ')}` : r.status === 'Queued' ? 'Waiting for a charger' : r.status === 'Rejected' ? esc(r.reason) : 'None'}</td>
      <td><div style="display:flex;gap:6px">${r.status === 'Queued' ? `<button class="btn sm" data-act="chg-modify" data-id="${r.id}">Edit</button>` : ''}${['Queued', 'Accepted'].includes(r.status) ? `<button class="btn sm" data-act="chg-cancel" data-id="${r.id}">Cancel</button>` : ''}</div></td></tr>`).join('');
    return `${head('Charging')}${bannerHTML(UI.banner)}
      <div class="stack">
        <div class="card" style="max-width:640px"><div class="card-head"><h3>${f.editing ? 'Edit ' + f.editing : 'Request charging'}</h3></div>
          <form data-submit="charge" class="fields" novalidate>
            <div class="frow">${field('Vehicle', `<select data-model="chg.vehicle" ${f.editing ? 'disabled' : ''}>${opts([['EV-021', 'EV-021 e-motorcycle']], f.vehicle)}</select>`, '', f.editing ? 'readonly' : '')}${field('Hub', `<select data-model="chg.hub" ${f.editing ? 'disabled' : ''}>${opts(['Central Campus Hub', 'Metro Interchange Hub'], f.hub)}</select>`, '', f.editing ? 'readonly' : '')}</div>
            <div class="inline-field">${field(`Battery now, ${f.refreshing ? 'updating' : age < 1 ? 'just now' : `${age} min ago`}`, `<input value="${c.battery}%" readonly tabindex="-1">`, stale ? 'Reading is too old. Refresh it.' : '', 'readonly')}
              <button type="button" class="btn" data-act="chg-refresh" ${f.refreshing ? 'disabled' : ''}>${f.refreshing ? '<span class="spinner"></span>' : 'Refresh'}</button></div>
            ${field('Target battery (%)', `<input type="number" min="5" max="100" step="5" data-model="chg.target" data-rerender-on-change value="${esc(f.target)}">`)}
            <div class="frow">${field('Plug in from', `<select data-model="chg.from">${opts(times, f.from)}</select>`)}${field('Ready by', `<select data-model="chg.by">${opts(times, f.by)}</select>`)}</div>
            ${est}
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
    const s = toSec(f.from), slotMin = Math.ceil(calc.needMin / 30) * 30, end = Math.min(toSec(f.by), s + slotMin * 60);
    const fits = calc.fits;
    const status = fits ? 'Accepted' : 'Queued', point = fits ? 'CP-05' : 'None', window = fits ? `${hm(s)}–${hm(end)}` : 'Pending', reason = fits ? '' : 'Waiting for a longer free interval';
    if (f.editing) {
      const r = c.requests.find((x) => x.id === f.editing);
      Object.assign(r, { status, point, window, target: calc.t, from: f.from, by: f.by, reason });
      const op = c.opQueue.find((x) => x.id === r.id); if (op) Object.assign(op, { status, point, window: fits ? window : 'Awaiting slot' });
      f.editing = null; f.ack = false;
      return setBanner(fits ? 'ok' : 'info', `${r.id} updated, ${status.toLowerCase()}`, fits ? `Charger ${point}, ${hm(s)} to ${hm(end)}.` : '');
    }
    const id = 'CR-' + S.seq.cr++;
    c.requests.unshift({ id, vehicle: f.vehicle, owner: true, status, point, window, target: calc.t, from: f.from, by: f.by, reason, ack: !fits });
    c.opQueue.push({ id, vehicle: f.vehicle, status, point, window: fits ? window : 'Awaiting slot' });
    f.ack = false;
    setBanner(fits ? 'ok' : 'info', fits ? `${id} accepted` : `${id} queued (A1)`, fits ? `Charger ${point}, ${hm(s)} to ${hm(end)}.` : 'You will get a charger when a long enough interval frees up.');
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
    const c = S.charging, q = c.opQueue, live = c.live;
    const waiting = q.filter((r) => r.status === 'Queued').length, sched = q.filter((r) => r.status === 'Accepted').length;
    const oos = c.cp04 === 'Out of Service' ? 1 : 0;
    const items = q.map((r) => `<div class="ritem"><div class="ritem-top"><span><span class="mono">${r.id}</span><span class="muted small" style="margin-left:10px">${r.vehicle}</span></span><span class="chip ${r.status === 'Accepted' ? 's-green' : 's-amber'}">${r.status === 'Accepted' ? 'Scheduled' : 'Waiting'}</span></div>
      <p class="ritem-line">${r.status === 'Accepted' ? `Charger ${r.point}, ${r.window.replace('–', ' to ')}` : r.window === 'Re-evaluating' ? 'Re-evaluating' : 'No charger yet'}</p></div>`).join('');
    const pct = Math.round((live.battery / live.target) * 100);
    return `${head('Charging schedule')}${bannerHTML(UI.banner)}
      <div class="stats">${stat('Queued', waiting)}${stat('Scheduled', sched + 4)}${stat('Charging', live.state === 'Charging' ? 2 : 1)}${stat('Out of service', oos)}</div>
      <div class="grid chg-main">
        <div class="card"><div class="card-head"><h3>Queue</h3><span class="muted small">${q.length}</span></div><div class="rlist">${items}</div></div>
        <div class="stack">
          <div class="card"><div class="card-head"><h3>Charging now</h3><span class="chip ${live.state === 'Charging' ? 's-green' : 's-blue'}">${live.state}</span></div>
            <div class="live"><div><span class="muted small">Vehicle</span><b class="mono">${live.vehicle}</b></div><div><span class="muted small">Charger</span><b class="mono">${live.point}</b></div><div><span class="muted small">Battery</span><b data-live-battery>${live.battery}%</b></div></div>
            <div class="batt-bar" style="margin-top:12px" aria-hidden="true"><i class="batt-t" style="width:${live.target}%"></i><i class="batt-now" data-live-bar data-scale="target" style="width:${live.battery}%"></i></div>
            <div class="batt-legend"><span><i class="now"></i>Now</span><span><i class="tgt"></i>Target <b>${live.target}%</b></span></div></div>
          <div class="card"><div class="card-head"><h3>Chargers</h3></div>
            <div class="vlist">${[['CP-02', 'In use', 'EV-043 from 16:30'], ['CP-04', oos ? 'Out of service' : 'Free', oos ? 'Out of service' : ''], ['CP-05', 'Free', ''], ['CP-07', 'In use', live.vehicle]].map(([id, st, who]) => `<div class="vrow"><span class="mono">${id}</span><span>${who}</span>${id === 'CP-04' && oos ? '<button class="btn sm" data-act="cp04">Mark in service</button>' : `<span class="chip ${st === 'Out of service' ? 's-red' : 's-grey'}">${st}</span>`}</div>`).join('')}</div></div>
        </div></div>`;
  };

  /* ---------- WF-C01 Network dashboard ---------- */
  SCREENS.network = () => {
    const rows = S.network.filter((r) => UI.netFilter === 'All hubs' || r.hub === UI.netFilter);
    const pending = S.incidents.filter((i) => i.status === 'ACTIVE' && i.response === 'Pending');
    const hubCard = (r) => {
      if (r.tone === 'mute') return `<div class="hubc"><div class="hubc-top"><h3>${r.hub}</h3><span class="chip s-grey">No data</span></div><div class="capbar off" aria-hidden="true"></div><p class="hubc-meta">${r.c} slots, occupancy unknown</p></div>`;
      const occ = parseInt(r.occ, 10) || 0, held = Number(r.held) || 0, free = Number(r.free) || 0, usable = Number(r.s) || 0;
      const chip = r.tone === 'warn' ? ['s-grey', '0 usable'] : ['s-grey', `${free} free`];
      const bar = usable ? `<div class="capbar" aria-hidden="true"><i class="occ" style="flex:${occ}"></i><i class="held" style="flex:${held}"></i><i class="free" style="flex:${free}"></i></div>`
        : `<div class="capbar off" aria-hidden="true"></div>`;
      return `<div class="hubc"><div class="hubc-top"><h3>${r.hub}</h3><span class="chip ${chip[0]}">${chip[1]}</span></div>${bar}
        <div class="caplegend"><span><i class="occ"></i>${occ} parked${r.occ.includes('unsafe') ? ' (unsafe bay)' : ''}</span><span><i class="held"></i>${held} held</span><span><i class="free"></i>${free} free</span></div>
        <p class="hubc-meta">${usable} of ${r.c} slots usable${Number(r.queue) ? `, ${r.queue} waiting to charge` : ''}</p></div>`;
    };
    return `${head('Network', '', `<div class="head-tools"><label class="sel-sm"><span class="sr-only">Hub</span><select data-model="netFilter" data-rerender>${opts(['All hubs', ...S.network.map((r) => r.hub)], UI.netFilter)}</select></label><button class="btn" data-act="net-refresh" ${UI.netLoading ? 'disabled' : ''}>${UI.netLoading ? '<span class="spinner"></span>' : ICON.refresh} Refresh</button></div>`)}${bannerHTML(UI.banner)}
      <div class="stats">${stat('Hubs reporting', '3 / 4')}${stat('Capacity alerts', 2)}${stat('Pending responses', pending.length)}${stat('Charging queue', 4)}</div>
      <div class="hubgrid ${UI.netLoading ? 'loading' : ''}">${rows.map(hubCard).join('')}</div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="card-head"><h3>Vehicles</h3></div><div class="vlist">
          <div class="vrow"><span class="mono">V09</span><span>Metro, 78%</span><span class="chip s-green">Available</span></div>
          <div class="vrow"><span class="mono">V12</span><span>Metro, 60%</span><span class="chip s-red">Out of service</span></div>
          <div class="vrow"><span class="mono">V18</span><span>In transit, 70%</span><span class="chip s-amber">Redistributing</span></div></div></div>
        <div class="card"><div class="card-head"><h3>Alerts</h3><span class="muted small">${pending.length + 1}</span></div><div class="vlist">
          ${pending.map((i) => `<button class="vrow link" data-act="nav" data-to="incidents"><span class="mono">${i.id}</span><span>${human(i.cause)} on ${i.target}</span><span class="chip s-grey">Pending</span></button>`).join('')}
          <div class="vrow"><span>Metro chargers</span><span>8 ready, 3 busy</span><span class="chip s-red">1 out of service</span></div></div></div>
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
        ? `<div class="est warn">${ICON.warn}<div><b>Response pending from ${esc(sel.owner.split(' (')[0])}</b><div class="est-act"><button class="btn sm" data-act="inc-retry" ${UI.incBusy ? 'disabled' : ''}>${UI.incBusy ? '<span class="spinner"></span> Retrying' : 'Retry response'}</button></div></div></div>`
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
    const ELIG = { 'eligible at this snapshot': ['s-green', 'Eligible'], OUT_OF_SERVICE: ['s-red', 'Out of service'], ACTIVE_TRIP: ['s-amber', 'On a trip'] };
    let detail = '<div class="card sum-card"><div class="empty">Select an order.</div></div>';
    if (o) {
      const step = { CREATED: 1, STARTED: 2, COMPLETED: 3, CANCELLED: 0 }[o.status];
      const stepper = o.status === 'CANCELLED' ? '' : `<ol class="stepper">${['Created', 'In transit', 'Arrived'].map((l, i) => `<li class="${i + 1 < step ? 'done' : i + 1 === step ? 'cur' : ''}"><span>${i + 1 < step ? CHECK : i + 1}</span>${l}</li>`).join('')}</ol>`;
      const act = o.status === 'CREATED' ? `<button class="btn primary block" data-act="ord-start">Start</button><button class="btn block ghost danger" style="margin-top:8px" data-act="ord-cancel">Cancel order</button>`
        : o.status === 'STARTED' ? '<button class="btn primary block" data-act="ord-complete">Confirm arrival</button>' : '';
      detail = `<div class="card sum-card"><div class="card-head"><div><h3 class="route">${o.from}${ICON.arrow}${o.to}</h3><p class="sub mono">${o.id}</p></div><span class="chip ${ORD[o.status][0]}">${ORD[o.status][1]}</span></div>
        ${stepper}
        <dl class="kv sum-kv"><dt>Vehicle</dt><dd class="mono">${o.vehicle}</dd><dt>Usage</dt><dd>${human(o.usage)}</dd><dt>Held slot</dt><dd>${o.protect === 'none yet' ? 'Not yet' : o.protect}</dd><dt>Arrival</dt><dd>${o.arrival === 'None' ? 'Not yet' : o.arrival}</dd><dt>Location</dt><dd>${o.status === 'STARTED' ? 'In transit' : o.status === 'COMPLETED' ? o.to : o.from}</dd></dl>${act}</div>`;
    }
    return `${head('Redistribution', '', '<button class="btn primary" data-act="ord-create">New order</button>')}${bannerHTML(UI.banner)}
      ${tabs('ord-filter', [['All', 'All', S.orders.length], ['CREATED', 'Created', by('CREATED').length], ['STARTED', 'In transit', by('STARTED').length], ['COMPLETED', 'Completed', by('COMPLETED').length], ['CANCELLED', 'Cancelled', by('CANCELLED').length]], cur)}
      <div class="grid park-main"><div class="stack"><div class="llist">${items || '<div class="card"><div class="empty">No orders</div></div>'}</div>
        <div class="card"><div class="card-head"><h3>Vehicles</h3></div><div class="vlist">${S.eligibility.map((e) => `<div class="vrow"><span class="mono">${e.v}</span><span>${e.where}</span><span class="chip ${ELIG[e.why][0]}">${ELIG[e.why][1]}</span></div>`).join('')}</div></div></div>
        ${detail}</div>`;
  };

  /* ---------- WF-D01 Scenario setup ---------- */
  const TEMPLATES = ['Demand surge', 'Charging-demand surge', 'Charger outage', 'Hub closure', 'Travel-time increase'];
  SCREENS.whatif = () => {
    const f = UI.sc, e = f.errors, s = S.scenarios.find((x) => x.id === S.scSel);
    const items = S.scenarios.map((x) => `<button class="litem ${x.id === S.scSel ? 'on' : ''}" data-act="sc-sel" data-id="${x.id}">
        <span class="litem-top"><span class="mono">${x.id}</span><span class="chip s-grey">${x.result ? x.result : 'Not run'}</span></span>
        <b>${x.template}</b><span class="litem-sub">${x.hub}, ${x.intensity}x demand, ${x.duration} min</span></button>`).join('');
    return `${head('What-if simulation')}${bannerHTML(UI.banner)}
      <div class="grid park-main">
        <div class="stack">
          <div class="card"><div class="card-head"><h3>Scenarios</h3><button class="btn sm" data-act="sc-new">New scenario</button></div><div class="llist">${items}</div></div>
          <div class="card"><div class="card-head"><h3>New scenario</h3></div>
            <form data-submit="scenario" class="fields" novalidate id="sc-form">
              <div class="frow">${field('Hub', `<select data-model="sc.hub">${opts(['Metro', 'Campus'], f.hub)}</select>`)}${field('Template', `<select data-model="sc.template">${opts(TEMPLATES, f.template)}</select>`)}</div>
              <div class="frow" style="--cols:3"><div>${field('Intensity (1 to 3x)', `<input type="number" step="0.1" data-model="sc.intensity" value="${esc(f.intensity)}">`, e.intensity)}</div><div>${field('Duration (min)', `<input type="number" step="10" data-model="sc.duration" value="${esc(f.duration)}">`, e.duration)}</div><div>${field('Seed', `<input inputmode="numeric" data-model="sc.seed" placeholder="Auto" value="${esc(f.seed)}">`, e.seed)}</div></div>
              <div class="btn-row" style="margin-top:2px"><button type="button" class="btn" data-act="sc-cancel">Clear</button><button class="btn primary grow" type="submit">Save scenario</button></div>
            </form></div>
        </div>
        <div class="stack">
          ${s ? `<div class="card sum-card"><div class="card-head"><div><h3>${s.template}</h3><p class="sub mono">${s.id}</p></div><span class="chip s-grey">${s.result ? s.result : 'Not run'}</span></div>
            <dl class="kv sum-kv"><dt>Hub</dt><dd>${s.hub}</dd><dt>Intensity</dt><dd>${s.intensity}x demand</dd><dt>Duration</dt><dd>${s.duration} simulated min</dd><dt>Snapshot</dt><dd>v142, 29 Oct 09:42</dd><dt>Seed</dt><dd class="mono">${s.seed}</dd></dl>
            <button class="btn primary block" data-act="sc-run">${s.result ? 'Open result' : 'Run'}</button></div>` : '<div class="card"><div class="empty">Select a scenario.</div></div>'}
          <div class="card"><div class="card-head"><div><h3>Snapshot v142</h3><p class="sub">29 Oct 2026, 09:42</p></div></div><div class="vlist">
            <div class="vrow"><span>Metro</span><span>8 parked, 2 held</span><span class="chip s-grey">10 / 12 usable</span></div>
            <div class="vrow"><span>Campus</span><span>5 parked, 1 held</span><span class="chip s-grey">10 / 10 usable</span></div>
            <div class="vrow"><span>Dormitory</span><span>2 parked</span><span class="chip s-red">0 / 8 usable</span></div>
            <div class="vrow"><span>Service area</span><span>Unknown</span><span class="chip s-grey">No data</span></div></div></div>
        </div></div>`;
  };

  /* ---------- WF-D02 Run & comparison ---------- */
  function rng(seed) { let a = Number(seed) >>> 0 || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function makeResult(sc, id) {
    const r = rng(sc.seed), k = Number(sc.intensity) || 1.5;
    if (sc.id === 'SC-D101') {
      return { id, scenario: sc.id, metrics: { baseV: [100, 80], modV: [100, 70], addV: [40, 20], parkB: 10, parkM: [15, 8], qB: [3, 8], qM: [7, 12, 5, 2], wB: [6, 3], wM: [11, 7] }, series: series(sc.seed, 1.5) };
    }
    const n = 100, bv = 78 + Math.floor(r() * 6), mv = bv - Math.round(6 * k + r() * 4), add = Math.round(26 * k), addv = Math.round(add * (0.45 + r() * 0.1));
    const qb = 2 + Math.floor(r() * 3), pb = 6 + Math.floor(r() * 5);
    return { id, scenario: sc.id, metrics: { baseV: [n, bv], modV: [n, mv], addV: [add, addv], parkB: pb, parkM: [pb + Math.round(3 * k), Math.round(5 * k)], qB: [qb, qb + 4], qM: [qb + Math.round(3 * k), qb + 4 + Math.round(3 * k), qb + 2, Math.round(k)], wB: [5 + Math.floor(r() * 3), qb], wM: [8 + Math.round(3 * k), qb + Math.round(3 * k)] }, series: series(sc.seed, k) };
  }
  function series(seed, k) {
    const r = rng(seed), b = [], m = [], ab = [], am = [];
    let qb = 2, qm = 2;
    for (let i = 0; i <= 24; i++) {
      const surge = i > 5 && i < 17 ? 1 : 0;
      qb = Math.max(0, qb + (r() - 0.5) * 2 + (i < 10 ? 0.5 : -0.4)); qm = Math.max(0, qm + (r() - 0.45) * 2 + surge * 0.9 * k - (i > 16 ? 1 : 0));
      b.push(+qb.toFixed(1)); m.push(+qm.toFixed(1));
      ab.push(Math.round(3 + r() * 2 + (i > 4 && i < 20 ? 2 : 0))); am.push(Math.round(3 + r() * 2 + surge * 3 * k));
    }
    return { queue: [b, m], alloc: [ab, am] };
  }
  function chart(pair, label) {
    const W = 520, H = 170, P = { l: 30, r: 16, t: 10, b: 22 };
    const max = Math.max(1, ...pair[0], ...pair[1]) * 1.15, n = pair[0].length;
    const x = (i) => P.l + (i / (n - 1)) * (W - P.l - P.r), y = (v) => P.t + (1 - v / max) * (H - P.t - P.b);
    const path = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const ticks = [0, 0.5, 1].map((f) => Math.round(max * f));
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}: baseline dashed, modified solid">
      ${ticks.map((t) => `<line class="grid-line" x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${P.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
      ${[0, 6, 12, 18, 24].map((i) => `<text class="axis" x="${x(i)}" y="${H - 6}" text-anchor="middle">${i * 5}m</text>`).join('')}
      <path class="base" d="${path(pair[0])}"/><path class="mod" d="${path(pair[1])}"/></svg>
      <div class="chart-legend"><span><i class="b"></i>Baseline</span><span><i></i>Modified</span></div>`;
  }
  // worse = higher for "bad" metrics; tone tells the operator at a glance whether the scenario hurts
  const metric = (name, base, mod, unit, higherIsBad, note = '', lab = ['Baseline', 'Modified']) => {
    const d = mod - base, bad = higherIsBad ? d > 0 : d < 0;
    const dTxt = d === 0 ? 'No change' : `${d > 0 ? '+' : ''}${d}${unit === '%' ? ' pts' : unit ? ' ' + unit : ''}`;
    return `<div class="metric"><span class="metric-name">${name}</span><div class="metric-vals"><span><em>${lab[0]}</em><b>${base}${unit === '%' ? '%' : ''}</b></span>${ICON.arrow}<span><em>${lab[1]}</em><b>${mod}${unit === '%' ? '%' : ''}</b></span></div>
      <span class="chip ${d === 0 ? 's-grey' : bad ? 's-red' : 's-green'}">${dTxt}</span>${note ? `<span class="metric-note">${note}</span>` : ''}</div>`;
  };
  SCREENS.run = () => {
    const sc = S.scenarios.find((x) => x.id === UI.run.scenario) || S.scenarios[0];
    const res = sc.result ? S.results[sc.result] : null, R = { ...UI.run, running: UI.run.running && UI.run.for === sc.id };
    const m = res && res.metrics;
    const chip = R.running ? ['s-grey', 'Running'] : res ? ['s-grey', 'Finished'] : ['s-grey', 'Not run'];
    const pctB = m && Math.round((m.baseV[1] / m.baseV[0]) * 100), pctM = m && Math.round((m.modV[1] / m.modV[0]) * 100);
    const metrics = m ? `<div class="metrics">
        ${metric('Trips served', pctB, pctM, '%', false, `Added demand ${Math.round((m.addV[1] / m.addV[0]) * 100)}% of ${m.addV[0]}`)}
        ${metric('Parking shortages', m.parkB, m.parkM[0] + m.parkM[1], '', true, `${m.parkM[0]} original, ${m.parkM[1]} added`)}
        ${metric('Charging queue at end', m.qB[0], m.qM[0], '', true, `Peak ${m.qB[1]} vs ${m.qM[1]}`)}
        ${metric('Average charging wait', m.wB[0], m.wM[0], 'min', true)}</div>`
      : `<div class="card"><div class="empty">${R.running ? 'Simulating' : 'No result yet.'}</div></div>`;
    return `${head(sc.template + ' at ' + sc.hub, '', `<button class="btn ghost" data-act="nav" data-to="whatif">All scenarios</button>`)}${bannerHTML(UI.banner)}
      <div class="card runbar"><div class="runbar-meta"><span class="chip ${chip[0]}">${chip[1]}</span><span><em>Scenario</em><b class="mono">${sc.id}</b></span><span><em>Snapshot</em><b>v142</b></span><span><em>Seed</em><b class="mono">${sc.seed}</b></span><span><em>Duration</em><b>${sc.duration} min</b></span></div>
        <div class="runbar-act">${R.running ? '<button class="btn danger" data-act="run-cancel">Stop</button>' : `<button class="btn ${res ? '' : 'primary'}" data-act="run-start" ${UI.run.running ? 'disabled' : ''}>${res ? 'Run again' : 'Run'}</button>`}${res && !R.running ? '<button class="btn primary" data-act="nav" data-to="recs">Recommendations</button>' : ''}</div>
        ${R.running ? `<div class="progress" style="grid-column:1/-1"><i style="width:${(R.step / R.steps) * 100}%"></i></div>` : ''}</div>
      <h3 class="sec-title">Baseline vs Modified</h3>${metrics}
      ${res ? `<div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="card-head"><h3>Charging queue over time</h3></div>${chart(res.series.queue, 'Charging queue over time')}</div>
        <div class="card"><div class="card-head"><h3>Requests served over time</h3></div>${chart(res.series.alloc, 'Allocated requests over time')}</div></div>` : ''}`;
  };
  function runSim() {
    const R = UI.run, sc = S.scenarios.find((x) => x.id === R.scenario);
    if (R.running) return;
    R.running = true; R.for = sc.id; R.step = 0; UI.banner = null; render();
    R.timer = setInterval(() => {
      R.step++;
      if (R.step >= R.steps) {
        clearInterval(R.timer); R.running = false;
        const id = sc.result || 'RES-D' + S.seq.res2++;
        S.results[id] = makeResult(sc, id); sc.result = id;
        UI.banner = banner('ok', `Result ${id} saved`);
      }
      if (UI.route === 'run') render();
    }, 110);
  }

  /* ---------- WF-D03 Recommendations ---------- */
  SCREENS.recs = () => {
    const rc = S.recs;
    const AFTER = {
      'REC-D301': [['Trips served', 70, 76, '%', false], ['Parking shortages', 23, 19, '', true], ['Charging queue at end', 7, 7, '', true], ['Average charging wait', 11, 11, 'min', true]],
      'REC-D302': [['Trips served', 70, 70, '%', false], ['Parking shortages', 23, 23, '', true], ['Charging queue at end', 7, 4, '', true], ['Average charging wait', 11, 7, 'min', true]],
      'REC-D303': [['Trips served', 70, 73, '%', false], ['Parking shortages', 23, 20, '', true], ['Charging queue at end', 7, 7, '', true], ['Average charging wait', 11, 10, 'min', true]],
    };
    const rec = (id, title, why, checks) => {
      const st = rc[id], busy = UI.recBusy === id, done = !!st.rerun;
      return `<div class="card rec"><div class="card-head"><div><h3>${title}</h3><p class="sub mono">${id}</p></div><span class="chip s-grey">${done ? 'Rerun ' + st.rerun : 'Not rerun'}</span></div>
        <p class="rec-why">${why}</p>
        <dl class="kv"><dt>Conditions</dt><dd>${checks.join(', ')}</dd></dl>
        ${done ? `<div class="metrics compact">${AFTER[id].map((a) => metric(a[0], a[1], a[2], a[3], a[4], '', ['Before', 'After'])).join('')}</div>` : ''}
        <div class="btn-row">${done ? '' : `<button class="btn" data-act="rec-rerun" data-id="${id}" ${UI.recBusy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span> Running' : 'Rerun'}</button>`}
          ${id === 'REC-D301' ? `<button class="btn primary" data-act="rec-plan">Plan in Redistribution ${ICON.arrow}</button>` : ''}</div></div>`;
    };
    return `${head('Recommendations', 'RES-D201, Demand surge at Metro', `<button class="btn ghost" data-act="rec-back">Back to result</button>`)}
      ${UI.banner ? bannerHTML(UI.banner) : `<div class="est warn" style="margin-bottom:16px">${ICON.warn}<div><b>Snapshot v142 is older than the configured age</b></div></div>`}
      <div class="stack">
        ${rec('REC-D301', 'Move a vehicle from Campus to Metro', 'Rebalance an eligible Campus vehicle toward unmet demand at Metro.', ['vehicle at Campus', 'free slot at Metro', 'travel time', 'chargers'])}
        ${rec('REC-D302', 'Adjust the charging schedule', 'Reduce queued charging demand and waiting time in the simulated schedule.', ['demand', 'capacity', 'available-from', 'chargers'])}
        ${rec('REC-D303', 'Send riders to Campus instead', 'Use Campus instead of a crowded Metro arrival for simulated journeys.', ['vehicles', 'Campus capacity', 'travel time', 'chargers'])}
      </div>`;
  };

  /* ---------- Access denied ---------- */
  function deniedHTML(route) {
    return `<div class="denied">${ICON.lock}<h2>Access denied</h2><p class="muted">/${esc(ROUTES[route].path)} needs the ${ROUTES[route].role === 'operator' ? 'Operator' : 'Student'} role. The business layer rejected the request for the current role. No protected data were loaded.</p>
      <div class="btn-row" style="justify-content:center"><button class="btn primary" data-act="nav" data-to="${HOME[UI.role]}">Back to my workspace</button></div></div>`;
  }

  /* ================= "Other states of this screen" ================= */
  // tone: err | warn | info | ok ; each card can be previewed (some actually drive the state)
  const STATES = {
    shell: [
      ['info', 'Separate portals', 'Students and operators use separate apps. Each service still checks the role on every request.'],
      ['err', 'Access denied', 'Rejected by the business layer for the current role, e.g. a Student opening an operator address.', 'denied'],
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
    'hold-expire': () => { if (!S.trip) return setBanner('info', 'No active trip', 'Pick up a vehicle first. Then this lets the destination hold expire.'); UI.ret.holdUntil = now() - 1; setBanner('warn', 'Hold expired (E3)', 'Hold C-07 expired before confirmation. The trip is still open. Choose a hub again.'); },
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
    if (!(d >= 30 && d <= 240)) e.duration = 'Duration must be 30–240 simulated minutes.';
    if (f.seed && !/^\d{1,9}$/.test(f.seed)) e.seed = 'Seed must be a whole number.';
    f.errors = e;
    if (Object.keys(e).length) return setBanner('err', 'Invalid input (E2)', 'Values outside the configured range are rejected. Nothing is stored.');
    const id = 'SC-D' + S.seq.sc++;
    const seed = f.seed || String(10000 + Math.floor(Math.random() * 89999));
    S.scenarios.push({ id, hub: f.hub, template: f.template, intensity: k.toFixed(1), duration: String(d), seed, snapshot: 'v142', status: 'Saved', result: null });
    S.scSel = id;
    toast(`<b>${id}</b> saved, seed ${seed}${f.seed ? ' (supplied)' : ' (generated)'}`);
    UI.sc.seed = '';
    setBanner('ok', `Scenario ${id} saved`, `Snapshot v142, parameters and seed ${seed} are recorded with the scenario.`);
  }

  const NAV_ICON = (() => {
    const i = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    return {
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

  const ACT = {
    'inc-filter': (el) => { UI.incFilter = el.dataset.v; const f = S.incidents.filter((i) => el.dataset.v === 'All' || i.status === el.dataset.v); if (f.length && !f.some((i) => i.id === S.incSel)) S.incSel = f[0].id; UI.banner = null; render(); },
    'ord-filter': (el) => { UI.ordFilter = el.dataset.v; UI.banner = null; render(); },
    'evt-type': (el) => { UI.evt.type = el.dataset.v; UI.evtResult = UI.evtResult; render(); },
    'rec-back': () => { UI.run.scenario = 'SC-D101'; go('run', { suffix: 'SC-D101' }); },
    home: () => go(HOME[UI.role]),
    'drawer-open': () => { const d = $('#drawer'); d.hidden = false; document.body.classList.add('drawer-on'); $('.states-fab').setAttribute('aria-expanded', 'true'); d.querySelector('button').focus(); },
    'drawer-close': () => { $('#drawer').hidden = true; document.body.classList.remove('drawer-on'); $('.states-fab').setAttribute('aria-expanded', 'false'); },
    dismiss: () => { UI.banner = null; render(); },
    overlay: (el, ev) => { if (ev.target === el) closeModal(); },
    'modal-close': () => closeModal(),
    nav: (el) => go(el.dataset.to),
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
      UI.ret.hub = el.dataset.hub; UI.ret.holdUntil = now() + RETURN_HOLD_MIN * 60; UI.banner = null; render();
    },
    'ret-change': () => { UI.ret.hub = null; UI.ret.holdUntil = null; setBanner('info', 'Destination released (A5)', 'The previous hold was released. Choose another destination hub.'); },
    /* A05 */
    'evt-cancel': () => { UI.evt = Object.assign(UI.evt, { battery: '18', at: hms(now()) }); setBanner('info', 'Preview cancelled (A3)', 'Nothing was sent. The demo state is unchanged.'); },
    seed: () => {
      const fx = $('#fixture').value;
      if (fx === S.fixture && S.version === 142 && !S.events.length) return setBanner('info', 'Repeated command (A4)', `Fixture ${fx} is already loaded. Nothing changed.`);
      loadFixture(fx); setBanner('ok', `Seeded, ${fx}`, 'The demo environment now matches the selected approved fixture version.');
    },
    reset: () => openModal({ title: 'Reset demo data?', body: `<p>All demo state is replaced by fixture <b>${esc($('#fixture') ? $('#fixture').value : S.fixture)}</b>. Requests from the previous run cannot act on the new dataset.</p>`,
      actions: `<button class="btn" data-act="modal-close" data-autofocus>Cancel</button><button class="btn danger" data-act="reset-yes">Reset</button>` }),
    'reset-yes': () => { const fx = $('#fixture') ? $('#fixture').value : S.fixture; closeModal(); loadFixture(fx); setBanner('ok', 'Demo data reset', `All demo state was replaced by ${fx} (new run ${S.runId}).`); },
    /* B01 */
    slot: (el) => { UI.park.sel = el.dataset.id; UI.banner = null; render(); },
    'slot-clear': () => { UI.park.sel = null; render(); },
    'park-reserve': () => {
      const f = UI.park;
      if (!f.sel || slotState(f.sel) !== 'free') { f.sel = null; return setBanner('err', 'Slot just got taken (E2)', 'Pick another slot. Nothing was booked.'); }
      const [a, b] = parkInterval();
      const id = 'PK-' + S.seq.pk++;
      S.parking.reservations.unshift({ id, slot: f.sel, hub: f.hub, dateKey: f.date, date: fmtDate(f.date), start: hm(a), end: hm(b), status: 'Confirmed' });
      f.sel = null;
      setBanner('ok', `Booking ${id} confirmed`);
    },
    'park-in': (el) => { const r = S.parking.reservations.find((x) => x.id === el.dataset.id); r.status = 'Checked in'; setBanner('ok', `Checked in to ${r.slot}`); },
    'park-out': (el) => { const r = S.parking.reservations.find((x) => x.id === el.dataset.id); r.status = 'Completed'; setBanner('ok', `Checked out of ${r.slot}`); },
    'park-cancel': (el) => {
      const r = S.parking.reservations.find((x) => x.id === el.dataset.id);
      openModal({ title: `Cancel booking ${r.slot}?`, body: `<p>${r.date}, ${r.start} to ${r.end} at ${esc(r.hub)}.</p>`,
        actions: `<button class="btn" data-act="modal-close" data-autofocus>Keep booking</button><button class="btn danger" data-act="park-cancel-yes" data-id="${r.id}">Cancel booking</button>` });
    },
    'park-cancel-yes': (el) => { closeModal(); const r = S.parking.reservations.find((x) => x.id === el.dataset.id); r.status = 'Canceled'; setBanner('ok', `Booking ${r.id} canceled`); },
    /* B02 */
    'chg-refresh': async () => {
      UI.chg.refreshing = true; render(); await sleep(700);
      S.charging.readAt = now(); UI.chg.refreshing = false;
      UI.banner = null; render();
    },
    'chg-suggest': (el) => { UI.chg.by = el.dataset.by; UI.chg.ack = false; render(); },
    'chg-modify': (el) => {
      const r = S.charging.requests.find((x) => x.id === el.dataset.id);
      Object.assign(UI.chg, { editing: r.id, target: String(r.target), from: r.from, by: r.by, ack: false });
      UI.banner = null; render(); window.scrollTo({ top: 0 });
    },
    'chg-edit-cancel': () => { Object.assign(UI.chg, { editing: null, target: '80', from: '13:00', by: '17:30', ack: false }); UI.banner = null; render(); },
    'chg-cancel': (el) => {
      const r = S.charging.requests.find((x) => x.id === el.dataset.id);
      openModal({ title: `Cancel ${r.id}?`, body: `<p>Target ${r.target}%, ready by ${r.by}.</p>`,
        actions: `<button class="btn" data-act="modal-close" data-autofocus>Keep request</button><button class="btn danger" data-act="chg-cancel-yes" data-id="${r.id}">Cancel request</button>` });
    },
    'chg-cancel-yes': (el) => {
      closeModal();
      const r = S.charging.requests.find((x) => x.id === el.dataset.id);
      r.status = 'Canceled'; r.window = 'Canceled'; r.point = 'None';
      S.charging.opQueue = S.charging.opQueue.filter((x) => x.id !== r.id);
      if (UI.chg.editing === r.id) ACT['chg-edit-cancel']();
      setBanner('ok', `${r.id} canceled`);
    },
    /* B03 */
    cp04: () => openModal({ title: 'Update availability, CP-04', body: `<p>Recovery of a charging point needs an incident or verified recovery reference.</p><label class="field"><span>Recovery reference</span><input id="cp04-ref" placeholder="e.g. INC-288"></label><p class="field-err" id="cp04-err" hidden>A reference is required.</p>`,
      actions: '<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="cp04-yes">Mark in service</button>' }),
    'cp04-yes': () => {
      const ref = $('#cp04-ref').value.trim();
      if (!/^INC-\d+$/i.test(ref)) { $('#cp04-err').hidden = false; $('#cp04-err').textContent = 'Enter a valid incident reference such as INC-288.'; return; }
      closeModal(); S.charging.cp04 = 'In service';
      const q = S.charging.opQueue.find((x) => x.id === 'CR-2051'); if (q) Object.assign(q, { status: 'Accepted', point: 'CP-04', window: '17:00–18:30' });
      setBanner('ok', 'CP-04 back in service', `Recovery confirmed with ${ref.toUpperCase()}. Queued demands were re-evaluated: CR-2051 allocated CP-04, 17:00–18:30.`);
    },
    /* C01 */
    'net-refresh': async () => { UI.netLoading = true; render(); await sleep(800); UI.netLoading = false; UI.banner = banner('info', 'Refreshed, consistent read', 'State version v142, observed 09:42. The view is built from one consistent state version.'); render(); },
    /* C02 */
    'inc-sel': (el) => { S.incSel = el.dataset.id; UI.banner = null; render(); },
    'inc-retry': async () => {
      const i = S.incidents.find((x) => x.id === S.incSel);
      UI.incBusy = true; render(); await sleep(900); UI.incBusy = false;
      i.response = 'Complete'; i.last = 'Stopped safely';
      setBanner('ok', `${i.id} response complete`, `${i.owner} confirmed safety handling. ${i.id} can now be resolved with recovery evidence.`);
    },
    'inc-resolve': () => {
      const i = S.incidents.find((x) => x.id === S.incSel);
      openModal({ title: `Resolve ${i.id}?`, body: `<p>Close only this cause after safety checks. Other active causes on ${esc(i.target)} still block restoration.</p><label class="field"><span>Restoration evidence</span><input id="inc-ev" placeholder="e.g. Cable replaced, insulation test passed"></label><p class="field-err" id="inc-ev-err" hidden>Evidence is required.</p>`,
        actions: '<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="inc-resolve-yes">Resolve</button>' });
    },
    'inc-resolve-yes': () => {
      if (!$('#inc-ev').value.trim()) { $('#inc-ev-err').hidden = false; return; }
      closeModal(); const i = S.incidents.find((x) => x.id === S.incSel); i.status = 'RESOLVED';
      const others = S.incidents.filter((x) => x.target === i.target && x.status === 'ACTIVE');
      const sim = S.simIncidents.find((x) => x.id === i.id); if (sim) { sim.open = false; const v = S.vehicles[sim.target]; if (v && !S.simIncidents.some((x) => x.target === v.id && x.open)) v.serviceable = true; }
      others.length ? setBanner('warn', 'Other active cause remains (A4)', `${i.id} is resolved, but ${others.map((o) => o.id).join(', ')} still blocks restoration of ${i.target}.`)
        : setBanner('ok', `${i.id} resolved`, `${i.target} is restored. No other active cause remains.`);
    },
    'inc-record': () => openModal({ title: 'Record incident', body: `<div class="fields">
        <label class="field"><span>Target</span><select id="ri-t">${opts(['M03', 'CP-04', 'V09', 'V12', 'CH-C02', 'X99 (unknown)'], 'CP-04')}</select></label>
        <label class="field"><span>Cause</span><select id="ri-c">${opts(['CABLE_FAULT', 'COOLING_FAULT', 'BRAKE_FAULT', 'INSPECTION'], 'CABLE_FAULT')}</select></label>
        <label class="field"><span>Reason</span><input id="ri-r" placeholder="What was observed"></label><p class="field-err" id="ri-err" hidden></p></div>`,
      actions: '<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="inc-record-yes">Record</button>' }),
    'inc-record-yes': () => {
      const t = $('#ri-t').value, c = $('#ri-c').value, r = $('#ri-r').value.trim(), err = $('#ri-err');
      const fail = (m) => { err.hidden = false; err.textContent = m; };
      if (t.startsWith('X99')) return fail('Invalid event or command, A1: unknown target. Nothing changes.');
      if (!r) return fail('Invalid event or command, A1: a reason is required. Nothing changes.');
      if (c === 'BRAKE_FAULT' && !t.startsWith('V')) return fail('Invalid event or command, A1: cause does not match a charger target.');
      const dup = S.incidents.find((x) => x.target === t && x.cause === c && x.status === 'ACTIVE');
      closeModal();
      if (dup) { S.incSel = dup.id; return setBanner('info', 'Repeated request (A2)', `${dup.id} already records ${c} on ${t}. Its recorded outcome is shown. No second incident.`); }
      const id = 'INC-' + S.seq.inc++;
      const isV = t.startsWith('V');
      S.incidents.unshift({ id, target: t, cause: c, where: `${isV ? 'Metro / vehicle' : 'Hub / charger'} ${t}`, status: 'ACTIVE', response: 'Pending', occurred: hm(now() + 5400), affected: isV ? 'vehicle ' + t : 'charger ' + t, last: 'Blocked', owner: isV ? 'Journey (Kim)' : 'Parking / Charging (Thạch)' });
      S.incSel = id;
      const prior = S.incidents.filter((x) => x.target === t && x.id !== id && x.status === 'ACTIVE');
      setBanner(prior.length ? 'info' : 'ok', prior.length ? 'Resource already out of service (A3)' : `${id} recorded`, prior.length ? `${id} recorded. Existing causes (${prior.map((p) => p.id).join(', ')}) are preserved.` : `${t} is blocked. The owning workflow response is Pending until confirmed.`);
    },
    /* C03 */
    'ord-sel': (el) => { S.ordSel = el.dataset.id; UI.banner = null; render(); },
    'ord-create': (el, pre) => openModal({ title: 'Create redistribution order', body: `<div class="fields">
        <label class="field"><span>Vehicle</span><select id="oc-v">${opts([['V09', 'V09, Metro, 78%'], ['V12', 'V12, Metro, OUT_OF_SERVICE'], ['V13', 'V13, ACTIVE_TRIP'], ['V21', 'V21, Campus, 22%']], (typeof pre === 'string' && pre) || (el.dataset && el.dataset.v) || 'V09')}</select></label>
        <label class="field"><span>Destination hub</span><select id="oc-d">${opts(['Campus', 'Metro', 'Dormitory'], (el.dataset && el.dataset.to) || 'Campus')}</select></label><p class="field-err" id="oc-err" hidden></p></div>`,
      actions: '<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="ord-create-yes">Create order</button>' }),
    'ord-create-yes': () => {
      const v = $('#oc-v').value, d = $('#oc-d').value, err = $('#oc-err');
      const fail = (m) => { err.hidden = false; err.textContent = m; };
      const el = S.eligibility.find((x) => x.v === v);
      const from = v === 'V21' ? 'Campus' : 'Metro';
      if (el && !el.ok) return fail(`Ineligible vehicle, A1: ${el.why}. Nothing moves.`);
      if (d === 'Dormitory') return fail('No destination capacity, A2: Dormitory has no serviceable slot. Vehicle and usage unchanged.');
      if (d === from) return fail('Destination must differ from the source hub.');
      closeModal();
      const id = 'R' + S.seq.ord++;
      S.orders.push({ id, vehicle: v, from, to: d, status: 'CREATED', protect: 'none yet', usage: 'Available', arrival: 'None' });
      S.ordSel = id;
      setBanner('ok', `Order ${id} created`, `${v} ${from} › ${d}. Start needs a validated departure event and destination protection.`);
    },
    'ord-start': () => {
      const o = S.orders.find((x) => x.id === S.ordSel);
      openModal({ title: `Start ${o.id}?`, body: `<p>Start revalidates eligibility, records the validated departure of ${o.vehicle} from ${o.from} and protects a destination slot at ${o.to}.</p>`, actions: `<button class="btn" data-act="modal-close">Cancel</button><button class="btn primary" data-act="ord-start-yes">Start</button>` });
    },
    'ord-start-yes': () => {
      closeModal(); const o = S.orders.find((x) => x.id === S.ordSel);
      const slot = o.to === 'Campus' ? 'C08' : 'M11';
      Object.assign(o, { status: 'STARTED', protect: `${o.to} ${slot}`, usage: 'REDISTRIBUTING', arrival: 'not confirmed' });
      setBanner('ok', `${o.id} started`, `${o.vehicle} departed ${o.from}. Slot ${slot} at ${o.to} is protected. The vehicle is at neither hub until arrival.`);
    },
    'ord-cancel': () => {
      const o = S.orders.find((x) => x.id === S.ordSel);
      o.status = 'CANCELLED'; o.usage = 'Available';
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
      Object.assign(o, { status: 'COMPLETED', usage: 'Available', arrival: 'confirmed ' + hm(now() + 5400) });
      setBanner('ok', `${o.id} completed`, `${o.vehicle} occupies ${o.protect}. The protection converted to occupancy without a duplicate allocation.`);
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
    'rec-rerun': async (el) => {
      const id = el.dataset.id; UI.recBusy = id; render(); await sleep(1400);
      const n = Object.values(S.recs).filter((r) => r.rerun).length + 1;
      S.recs[id].rerun = `RES-D201-R${n}`; UI.recBusy = null;
      toast(`Rerun <b>RES-D201-R${n}</b> saved`);
      UI.banner = banner('ok', `${id} confirmed by rerun`, 'Same snapshot, seed and demand inputs. Only the selected recommendation changed.'); render();
    },
    'rec-plan': () => { go('redistribution', { banner: banner('info', 'Separate authorized workflow (BR-D03-2)', 'The recommendation is not executed automatically. Create the order here. It is validated against fresh operational state.') }); ACT['ord-create']({ dataset: { v: 'V21', to: 'Metro' } }); },
  };

  function loadFixture(fx) {
    const keep = clone(fixture(fx));
    Object.keys(S).forEach((k) => delete S[k]); Object.assign(S, keep);
    S.results['RES-D201'] = makeResult(S.scenarios[0], 'RES-D201');
    UI.evtResult = null; UI.pick.check = null; UI.search.at = now();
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
      if (el.dataset.model === 'chg.target') updateChargeLive();
    }
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (!el.dataset.model) return;
    setModel(el.dataset.model, el.type === 'checkbox' ? el.checked : el.value);
    if (el.dataset.dirty === 'park') { UI.park.checked = false; UI.park.errors = {}; }
    if (el.type === 'checkbox' || el.tagName === 'SELECT' || el.dataset.dirty || el.dataset.rerender !== undefined || el.dataset.rerenderOnChange !== undefined) render();
  });
  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('form[data-submit]'); if (!f) return;
    ev.preventDefault(); SUBMIT[f.dataset.submit]();
  });
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]'); if (!el || el.disabled) return;
    const fn = ACT[el.dataset.act]; if (!fn) return;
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
    if (S.reservation && t > S.reservation.expires) { expireReservation(); }
    if (UI.route === 'search' && UI.search.at != null && t - UI.search.at === 181) render();
    const live = S.charging.live;
    if (live.state === 'Charging' && t % 6 === 0) {
      live.battery = Math.min(live.target, live.battery + 1);
      if (live.battery >= live.target) { live.state = 'Completed'; if (UI.route === 'schedule') render(); }
      const b = $('[data-live-battery]'), bar = $('[data-live-bar]');
      if (b) b.textContent = live.battery + '%';
      if (bar) bar.style.width = live.battery + '%';
    }
  }, 1000);

  /* boot */
  UI.search.at = now();
  UI.role = window.APP_ROLE === 'operator' ? 'operator' : 'student';
  const start = fromHash();
  UI.route = start.route; UI.suffix = start.suffix;
  if (!location.hash) { location.hash = '#/' + ROUTES[UI.route].path; }
  render();
})();
