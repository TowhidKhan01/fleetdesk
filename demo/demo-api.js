/* In-browser stand-in for the FleetDesk server, so the real UI runs as a live demo.
   Data lives in memory and resets when the page reloads. */
(() => {
'use strict';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const nowLocal = () => { const d = new Date(); return `${todayStr()}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const addDaysD = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
const utcStamp = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const num = (v, d = 0) => (v === '' || v == null || isNaN(Number(v)) ? d : Number(v));
const str = (v) => (v == null || v === '' ? null : String(v).trim());
const dateOrNull = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
class HttpError extends Error { constructor(s, m) { super(m); this.status = s; } }
const bad = (m) => new HttpError(400, m);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + Number(n || 0).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDT = (s) => (s ? new Date(s).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const fmtD = (s) => (s ? new Date(s + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// ---------- sample car pictures (drawn, no photos) ----------
function carPic(body, colour, kind) {
  const W = 640, H = 360;
  const shapes = {
    hatch: 'M90 250 L110 190 Q130 150 190 140 L260 100 Q300 88 380 90 L450 95 Q500 110 520 160 L560 180 Q580 190 580 220 L580 250 Z',
    suv: 'M80 255 L85 180 Q95 140 160 130 L230 85 Q260 72 400 72 L470 78 Q510 90 530 140 L565 160 Q585 172 585 210 L585 255 Z',
    van: 'M70 258 L70 120 Q72 80 120 78 L470 78 Q500 80 520 110 L570 170 Q590 185 590 215 L590 258 Z',
    ute: 'M70 255 L70 160 L300 160 L310 100 Q320 80 360 80 L440 82 Q480 90 500 140 L560 160 Q585 170 585 210 L585 255 Z',
  };
  const win = {
    hatch: '<path d="M215 145 L270 110 Q300 100 340 100 L345 145 Z M360 145 L358 100 L440 104 Q478 116 492 145 Z" fill="#cfe3ef" opacity=".9"/>',
    suv: '<path d="M190 135 L240 95 Q262 86 320 86 L322 135 Z M338 135 L338 86 L455 88 Q490 96 505 135 Z" fill="#cfe3ef" opacity=".9"/>',
    van: '<path d="M95 95 h90 v55 h-90z M200 95 h90 v55 h-90z M305 95 h90 v55 h-90z M410 95 h55 q30 0 50 35 l15 20 h-120z" fill="#cfe3ef" opacity=".9"/>',
    ute: '<path d="M325 150 L332 102 Q338 92 360 92 L370 150 Z M384 150 L382 92 L438 94 Q470 104 484 150 Z" fill="#cfe3ef" opacity=".9"/>',
  };
  const wheel = (x) => `<g><circle cx="${x}" cy="258" r="42" fill="#1b1f22"/><circle cx="${x}" cy="258" r="22" fill="#c9cfd3"/><circle cx="${x}" cy="258" r="7" fill="#7b858b"/></g>`;
  const [wx1, wx2] = body === 'van' ? [160, 490] : [170, 480];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${kind[0]}"/><stop offset="1" stop-color="${kind[1]}"/></linearGradient>
  <linearGradient id="sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/><rect y="285" width="${W}" height="75" fill="#00000014"/>
  <ellipse cx="330" cy="300" rx="270" ry="14" fill="#0000002a"/>
  <path d="${shapes[body]}" fill="${colour}"/><path d="${shapes[body]}" fill="url(#sh)"/>${win[body]}
  <rect x="${body === 'van' ? 560 : 550}" y="190" width="26" height="12" rx="4" fill="#fff6c8"/><rect x="72" y="200" width="16" height="12" rx="3" fill="#d33"/>
  ${wheel(wx1)}${wheel(wx2)}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// Hobart Car Hire logo (same as assets/hobart-car-hire-logo.svg)
const LOGO = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNDAgMjQwIiByb2xlPSJpbWciIGFyaWEtbGFiZWw9IkhvYmFydCBDYXIgSGlyZSI+CiAgPGRlZnM+CiAgICA8cGF0aCBpZD0iYXJjVG9wIiBkPSJNNDIgMTIwIEE3OCA3OCAwIDAgMSAxOTggMTIwIi8+CiAgICA8cGF0aCBpZD0iYXJjQm90dG9tIiBkPSJNMzQgMTIwIEE4NiA4NiAwIDAgMCAyMDYgMTIwIi8+CiAgPC9kZWZzPgogIDwhLS0gYmxhY2sgYmFkZ2Ugd2l0aCBmaW5lIHdoaXRlIHJpbmdzIC0tPgogIDxjaXJjbGUgY3g9IjEyMCIgY3k9IjEyMCIgcj0iMTE4IiBmaWxsPSIjMGEwYTBiIi8+CiAgPGNpcmNsZSBjeD0iMTIwIiBjeT0iMTIwIiByPSIxMTEiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZmZmZiIgc3Ryb2tlLXdpZHRoPSIyLjUiLz4KICA8Y2lyY2xlIGN4PSIxMjAiIGN5PSIxMjAiIHI9IjEwNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmZmZmIiBzdHJva2Utb3BhY2l0eT0iLjM1IiBzdHJva2Utd2lkdGg9IjEiLz4KICA8IS0tIGxldHRlcmluZyAtLT4KICA8dGV4dCBmb250LWZhbWlseT0iQXJpYWwsIEhlbHZldGljYSwgc2Fucy1zZXJpZiIgZm9udC13ZWlnaHQ9IjcwMCIgZm9udC1zaXplPSIyMSIgbGV0dGVyLXNwYWNpbmc9IjYiIGZpbGw9IiNmZmZmZmYiIHRleHQtYW5jaG9yPSJtaWRkbGUiPgogICAgPHRleHRQYXRoIGhyZWY9IiNhcmNUb3AiIHN0YXJ0T2Zmc2V0PSI1MCUiPkhPQkFSVDwvdGV4dFBhdGg+CiAgPC90ZXh0PgogIDx0ZXh0IGZvbnQtZmFtaWx5PSJBcmlhbCwgSGVsdmV0aWNhLCBzYW5zLXNlcmlmIiBmb250LXdlaWdodD0iNzAwIiBmb250LXNpemU9IjE3IiBsZXR0ZXItc3BhY2luZz0iNSIgZmlsbD0iI2ZmZmZmZiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZG9taW5hbnQtYmFzZWxpbmU9ImhhbmdpbmciPgogICAgPHRleHRQYXRoIGhyZWY9IiNhcmNCb3R0b20iIHN0YXJ0T2Zmc2V0PSI1MCUiPkNBUiBISVJFPC90ZXh0UGF0aD4KICA8L3RleHQ+CiAgPGNpcmNsZSBjeD0iMzQiIGN5PSIxMjIiIHI9IjMiIGZpbGw9IiNmZmZmZmYiLz4KICA8Y2lyY2xlIGN4PSIyMDYiIGN5PSIxMjIiIHI9IjMiIGZpbGw9IiNmZmZmZmYiLz4KICA8IS0tIGRpYW1vbmQgLS0+CiAgPHBhdGggZD0iTTEyMCA1OCBMMTgyIDEyMCBMMTIwIDE4MiBMNTggMTIwIFoiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZmZmZiIgc3Ryb2tlLXdpZHRoPSI0IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+CiAgPHBhdGggZD0iTTEyMCA3MCBMMTcwIDEyMCBMMTIwIDE3MCBMNzAgMTIwIFoiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZmZmZiIgc3Ryb2tlLW9wYWNpdHk9Ii4zNSIgc3Ryb2tlLXdpZHRoPSIxLjIiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz4KICA8IS0tIHdoaXRlIGNhciAtLT4KICA8ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgxMjAgMTIzKSBzY2FsZSgxLjEpIj4KICAgIDxwYXRoIGZpbGw9IiNmZmZmZmYiIGQ9Ik0tNDYgOCBDLTQ2IDEgLTQzIC0zIC0zNiAtNSBMLTI0IC03IEwtMTIgLTE3IEMtOSAtMTkuNSAtNiAtMjEgLTEgLTIxIEwxNCAtMjEgQzE5IC0yMSAyMiAtMTkuNSAyNSAtMTYuNSBMMzMgLTggTDQwIC02LjUgQzQ1IC01LjUgNDcgLTIgNDcgMyBMNDcgOCBDNDcgMTAgNDUuNSAxMSA0My41IDExIEwtNDMgMTEgQy00NSAxMSAtNDYgMTAgLTQ2IDggWiIvPgogICAgPHBhdGggZmlsbD0iIzBhMGEwYiIgZD0iTS0xOSAtOCBMLTkgLTE2LjUgQy03LjUgLTE3LjYgLTYgLTE4IC00IC0xOCBMMiAtMTggTDIgLTggWiBNNSAtMTggTDEzIC0xOCBDMTYuNSAtMTggMTguNSAtMTcgMjAuNSAtMTUgTDI3IC04IEw1IC04IFoiLz4KICAgIDxyZWN0IHg9Ii0yOSIgeT0iLTEiIHdpZHRoPSI3IiBoZWlnaHQ9IjIiIHJ4PSIxIiBmaWxsPSIjMGEwYTBiIi8+CiAgICA8Y2lyY2xlIGN4PSItMjciIGN5PSIxMSIgcj0iOS41IiBmaWxsPSIjMGEwYTBiIi8+CiAgICA8Y2lyY2xlIGN4PSItMjciIGN5PSIxMSIgcj0iNi41IiBmaWxsPSIjZmZmZmZmIi8+CiAgICA8Y2lyY2xlIGN4PSItMjciIGN5PSIxMSIgcj0iMi40IiBmaWxsPSIjMGEwYTBiIi8+CiAgICA8Y2lyY2xlIGN4PSIyOSIgY3k9IjExIiByPSI5LjUiIGZpbGw9IiMwYTBhMGIiLz4KICAgIDxjaXJjbGUgY3g9IjI5IiBjeT0iMTEiIHI9IjYuNSIgZmlsbD0iI2ZmZmZmZiIvPgogICAgPGNpcmNsZSBjeD0iMjkiIGN5PSIxMSIgcj0iMi40IiBmaWxsPSIjMGEwYTBiIi8+CiAgPC9nPgo8L3N2Zz4K';

// ---------- in-memory database ----------
const DB = { settings: {}, users: [], cars: [], expenses: [], customers: [], bookings: [], tasks: [], tokens: {}, email_log: [], reminder_log: new Set(), ids: {} };
const nextId = (t) => (DB.ids[t] = (DB.ids[t] || 0) + 1);
let me = null;

function seed() {
  Object.assign(DB.settings, { company_name: 'Hobart Car Hire', abn: '51 824 753 556', phone: '03 6200 1234', email: 'bookings@hobartcarhire.com.au', website: 'hobartcarhire.com.au',
    address: '12 Macquarie St, Hobart TAS 7000', logo: LOGO, currency: 'AUD', gst_registered: '1', reminder_days: '15', reminder_email: '',
    booking_terms: 'Driver must hold a valid licence. Fuel to be returned at the same level. Bond refunded after inspection. Late returns charged at the daily rate.' });
  DB.users.push({ id: nextId('users'), name: 'Muradul Haque Raj', email: 'owner@fleetdesk.local', pw: 'changeme123', role: 'owner', permissions: [], active: 1, last_login: utcStamp(), created_at: utcStamp() });
  DB.users.push({ id: nextId('users'), name: 'Sam Taylor', email: 'agent@fleetdesk.local', pw: 'agent123', role: 'agent', permissions: ['bookings', 'customers'], active: 1, created_at: utcStamp(), last_login: utcStamp() });
  DB.users.push({ id: nextId('users'), name: 'Priya Singh', email: 'priya.singh@gmail.com', pw: 'staff1234', role: 'agent', permissions: ['fleet', 'costs'], active: 1, google: true, created_at: utcStamp(), last_login: utcStamp() });
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const skies = [['#efeee9', '#dedbd3'], ['#ecebe5', '#d9d5cb'], ['#eeede8', '#dcd9d1'], ['#edece6', '#dad7ce'], ['#efeee8', '#dddad2'], ['#ecebe6', '#d8d5cc']];
  const cars = [
    ['Toyota', 'Corolla Ascent Sport', 2022, 'White', 'G45KT', 'TAS', 'Automatic', 'Petrol', 5, 69, 300, 10, 'RACT Insurance', 'Comprehensive', 1180, 296, 'hatch', '#f4f5f6'],
    ['Mazda', 'CX-5 Maxx', 2023, 'Soul Red', 'H12MZ', 'TAS', 'Automatic', 'Petrol', 5, 89, 400, 120, 'Allianz', 'Rental fleet policy', 1460, 296, 'suv', '#a3162a'],
    ['Hyundai', 'i30 Active', 2021, 'Silver', 'F88HY', 'TAS', 'Automatic', 'Petrol', 5, 59, 300, 6, 'RACT Insurance', 'Comprehensive', 1050, 296, 'hatch', '#b9c0c6'],
    ['Toyota', 'HiAce Commuter', 2020, 'White', 'BUS12', 'TAS', 'Automatic', 'Diesel', 12, 149, 800, 200, 'QBE', 'Rental fleet policy', 2380, 520, 'van', '#eef0f1'],
    ['Kia', 'Sportage S', 2024, 'Grey', 'CKS24A', 'NSW', 'Automatic', 'Petrol', 5, 95, 400, 34, 'NRMA', 'Comprehensive', 1620, 410, 'suv', '#5b6268'],
    ['Mitsubishi', 'Triton GLX', 2021, 'Blue', 'E77TR', 'TAS', 'Manual', 'Diesel', 5, 109, 500, -3, 'Allianz', 'Rental fleet policy', 1710, 380, 'ute', '#24508f'],
  ];
  const carIds = cars.map((c, i) => {
    const id = nextId('cars');
    DB.cars.push({ id, make: c[0], model: c[1], year: c[2], colour: c[3], rego: c[4], state: c[5], vin: null, seats: c[8], transmission: c[6], fuel: c[7],
      odometer: 20000 + Math.round(rnd() * 60000), daily_rate: c[9], bond: c[10], status: 'available', rego_expiry: ymd(addDaysD(c[11])), rego_fee: c[15],
      insurer: c[12], policy_no: 'POL-' + (48210 + i * 37), insurance_type: c[13], insurance_expiry: ymd(addDaysD(i === 2 ? 12 : 60 + i * 40)), insurance_premium: c[14],
      photo: carPic(c[16], c[17], skies[i]), notes: null, created_at: utcStamp() });
    const ex = (type, amount, date, description) => DB.expenses.push({ id: nextId('expenses'), car_id: id, type, amount, date, description, created_at: utcStamp() });
    ex('Registration', c[15], ymd(addDaysD(c[11] - 365)), 'Annual registration');
    ex('Insurance', c[14], ymd(addDaysD(-200 + i * 20)), c[12] + ' annual premium');
    for (let k = 0; k < 2; k++) ex('Service', 280 + Math.round(rnd() * 300), ymd(addDaysD(-170 + k * 90 + i * 5)), 'Logbook service');
    if (i % 2) ex('Tyres', 640 + Math.round(rnd() * 200), ymd(addDaysD(-75 - i * 7)), 'Two new tyres + alignment');
    if (i === 3) ex('Repairs', 1140, ymd(addDaysD(-40)), 'Rear bumper repair');
    ex('Cleaning', 90, ymd(addDaysD(-15 - i)), 'Detailing');
    return id;
  });
  const custs = [['Emma Wilson', 'emma.wilson@example.com', '0412 555 101', 'TAS'], ['Liam Chen', 'liam.chen@example.com', '0423 555 202', 'VIC'],
    ['Olivia Brown', 'olivia.b@example.com', '0434 555 303', 'NSW'], ['Noah Patel', 'noah.patel@example.com', '0445 555 404', 'TAS'],
    ['Ava Thompson', 'ava.t@example.com', '0456 555 505', 'QLD'], ['Jack Nguyen', 'jack.nguyen@example.com', '0467 555 606', 'TAS'],
    ['Mia Robinson', 'mia.r@example.com', '0478 555 707', 'SA'], ['Lucas Martin', 'lucas.m@example.com', '0489 555 808', 'WA']];
  const custIds = custs.map((c, i) => { const id = nextId('customers'); DB.customers.push({ id, name: c[0], email: c[1], phone: c[2], licence_no: String(10483920 + i * 7731), licence_state: c[3], licence_expiry: ymd(addDaysD(300 + i * 90)), address: `${10 + i} Example St, Hobart TAS`, notes: null, created_at: utcStamp() }); return id; });
  const [owner, agent] = DB.users;
  carIds.forEach((carId, ci) => {
    let day = -175 + Math.floor(rnd() * 10);
    while (day < 40) {
      const len = 1 + Math.floor(rnd() * 6);
      const sd = addDaysD(day), ed = addDaysD(day + len);
      const rate = cars[ci][9], extras = rnd() < 0.3 ? 15 * len : 0, total = rate * len + extras;
      const hr = 9 + Math.floor(rnd() * 3);
      const st = `${ymd(sd)}T${pad(hr)}:00`, en = `${ymd(ed)}T${pad(hr)}:00`;
      const n = nowLocal();
      const status = en < n ? 'completed' : st <= n ? 'active' : 'confirmed';
      const cancelled = rnd() < 0.06;
      const paid = status !== 'confirmed' ? total : rnd() < 0.5 ? Math.round(total * 0.3) : 0;
      const by = rnd() < 0.55 ? owner : agent;
      const id = nextId('bookings');
      DB.bookings.push({ id, ref: `BK-${sd.getFullYear()}-${pad(id).padStart(4, '0')}`, car_id: carId, customer_id: custIds[Math.floor(rnd() * custIds.length)], start_at: st, end_at: en,
        days: len, daily_rate: rate, extras, discount: 0, total, bond: cars[ci][10], amount_paid: paid, payment_status: paid >= total ? 'paid' : paid ? 'partial' : 'unpaid',
        status: cancelled ? 'cancelled' : status, pickup_location: rnd() < 0.4 ? 'Hobart Airport' : 'Macquarie St depot', notes: null,
        booked_by_id: by.id, booked_by_name: by.name, booked_by_role: by.role, created_at: utcStamp() });
      day += len + 1 + Math.floor(rnd() * 9);
    }
  });
  const [, sam, priya] = DB.users;
  const T = (title, details, priority, due, who, car, status = 'open') => DB.tasks.push({ id: nextId('tasks'), title, details, priority, due_date: due == null ? null : ymd(addDaysD(due)),
    status, assigned_to: who.id, car_id: car, created_by: owner.id, created_at: utcStamp(), completed_at: status === 'done' ? `${ymd(addDaysD(-3))} 09:30:00` : null });
  T('Renew rego for the Triton', 'Rego expired — renew online with Service Tasmania and record the renewal in FleetDesk.', 'high', 1, priya, carIds[5]);
  T('Clean and refuel the HiAce', 'Full interior clean before the weekend group hire.', 'normal', 2, sam, carIds[3]);
  T('Book 60,000 km service for the CX-5', null, 'normal', 9, priya, carIds[1]);
  T('Call Emma Wilson about her return time', 'She asked to return 2 hours later — confirm and update the booking.', 'low', 0, sam, null);
  T('Order new floor mats for the Corolla', null, 'normal', 5, owner, carIds[0]);
  T('Check tyre pressure on all cars', null, 'normal', -3, sam, null, 'done');
  me = publicUser(owner);
}

// ---------- team & permissions (mirrors src/team.js) ----------
const PERMISSIONS = { bookings: 'Make, edit and cancel bookings', customers: 'Add and edit customers', fleet: 'Add and edit cars, rego and insurance',
  costs: 'See and add running costs', reports: 'See income, profit and reports', tasks: 'Create and assign tasks to others' };
const DEFAULT_STAFF = ['bookings', 'customers'];
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, permissions: u.role === 'owner' ? Object.keys(PERMISSIONS) : [...(u.permissions || [])] });
const can = (u, perm) => !!u && (u.role === 'owner' || u.permissions.includes(perm));
const userById = (id) => DB.users.find((u) => u.id == id);
function noticeHtml({ title, lines = [], button, list }) {
  const s = DB.settings;
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1d2430;padding:24px"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;border:1px solid #e3e6ea">
  <div style="font-size:13px;color:#888;margin-bottom:6px">${esc(s.company_name)}</div><h2 style="margin:0 0 14px;font-size:20px">${esc(title)}</h2>
  ${lines.map((l) => `<p style="margin:0 0 12px;line-height:1.55">${l}</p>`).join('')}
  ${list && list.length ? `<ul style="margin:0 0 14px;padding-left:20px;line-height:1.7">${list.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
  ${button ? `<p style="margin:20px 0 8px"><span style="display:inline-block;background:#1a1f25;color:#fff;padding:11px 20px;border-radius:8px;font-weight:600">${esc(button.label)}</span></p>` : ''}</div></body></html>`;
}
function makeToken(userId, kind) {
  const t = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  DB.tokens[t] = { user_id: userId, kind, used: false };
  return t;
}
const taskFull = (t) => {
  const a = userById(t.assigned_to), c = userById(t.created_by), car = t.car_id && carById(t.car_id);
  return { ...t, assigned_name: a?.name || null, created_name: c?.name || null, car_make: car?.make, car_model: car?.model, car_rego: car?.rego };
};
function taskEmail(t, kind) {
  const u = userById(t.assigned_to); if (!u) return { status: 'not needed' };
  const car = t.car_id && carById(t.car_id);
  return logEmail(u.email, `${kind === 'new' ? 'New task' : 'Task updated'}: ${t.title}`, 'task', noticeHtml({
    title: kind === 'new' ? 'You have a new task' : 'A task assigned to you was updated',
    lines: [`Hi ${esc(u.name)},`, `<b style="font-size:16px">${esc(t.title)}</b>`, t.details ? esc(t.details) : ''].filter(Boolean),
    list: [t.due_date && `Due: <b>${fmtD(t.due_date)}</b>`, `Priority: ${esc(t.priority)}`, car && `Car: ${esc(car.make)} ${esc(car.model)} (${esc(car.rego)})`, `Assigned by: ${esc(me.name)}`].filter(Boolean),
    button: { label: 'Open my tasks' } }));
}

// ---------- shared logic (mirrors the real server) ----------
const REGO_LINKS = {
  TAS: 'https://www.transport.tas.gov.au/registration/renew_check_or_cancel/registration_status', NSW: 'https://free-rego-check.service.nsw.gov.au/',
  VIC: 'https://www.vicroads.vic.gov.au/registration/buy-sell-or-transfer-a-vehicle/check-vehicle-registration/vehicle-registration-enquiry',
  QLD: 'https://www.service.transport.qld.gov.au/checkrego/application/TermAndConditions.xhtml', SA: 'https://www.ezyreg.sa.gov.au/s/registration-enquiry',
  WA: 'https://online.transport.wa.gov.au/webExternal/registration/', ACT: 'https://rego.act.gov.au/regosoawicket/public/reg/FindRegistrationPage', NT: 'https://nt.gov.au/driving/registration/rego-check',
};
const live = (b) => b.status !== 'cancelled';
const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
const carById = (id) => DB.cars.find((c) => c.id == id);
const custById = (id) => DB.customers.find((c) => c.id == id);
function carStats(c) {
  const bs = DB.bookings.filter((b) => b.car_id === c.id && live(b)), n = nowLocal();
  const cur = DB.bookings.find((b) => b.car_id === c.id && !['cancelled', 'completed'].includes(b.status) && b.start_at <= n && b.end_at > n);
  const nexts = bs.filter((b) => b.start_at > n).map((b) => b.start_at).sort();
  return { ...c, bookings_count: bs.length, customers_count: new Set(bs.map((b) => b.customer_id)).size, income: sum(bs, (b) => b.total),
    expenses: sum(DB.expenses.filter((e) => e.car_id === c.id), (e) => e.amount), on_hire_booking_id: cur?.id || null, next_booking_at: nexts[0] || null };
}
function bookingFull(b) {
  const c = carById(b.car_id), cu = custById(b.customer_id);
  return { ...b, make: c.make, model: c.model, year: c.year, colour: c.colour, rego: c.rego, state: c.state, photo: c.photo,
    customer_name: cu.name, customer_email: cu.email, customer_phone: cu.phone, licence_no: cu.licence_no, licence_state: cu.licence_state };
}
function findClash(carId, start, end, exclude = 0) {
  const b = DB.bookings.filter((b) => b.car_id == carId && live(b) && b.id != exclude && b.start_at < end && b.end_at > start).sort((a, b) => (a.start_at < b.start_at ? -1 : 1))[0];
  return b ? { id: b.id, ref: b.ref, start_at: b.start_at, end_at: b.end_at, customer_name: custById(b.customer_id).name } : null;
}
const fmtShort = (s) => new Date(s).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const normDT = (v) => { if (!v || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) throw bad('Invalid date/time'); return v.slice(0, 16); };
function dueItems() {
  const days = Number(DB.settings.reminder_days || 15), t = todayStr(), items = [];
  for (const c of DB.cars.filter((c) => c.status !== 'retired'))
    for (const [kind, f] of [['rego', 'rego_expiry'], ['insurance', 'insurance_expiry']]) {
      if (!c[f]) continue;
      const left = daysBetween(t, c[f]);
      if (left <= days) items.push({ car_id: c.id, make: c.make, model: c.model, rego: c.rego, state: c.state, insurer: c.insurer, kind, expiry: c[f], daysLeft: left });
    }
  return items.sort((a, b) => a.daysLeft - b.daysLeft);
}

// receipt + reminder email (same layout as the real app's emails)
function receiptHtml(b, s) {
  const gst = s.gst_registered === '1' ? b.total / 11 : 0, rental = b.days * b.daily_rate, balance = Math.max(0, b.total - (b.amount_paid || 0));
  const logo = s.logo ? `<img src="${s.logo}" alt="" style="max-height:64px;max-width:200px;display:block;margin-bottom:8px">` : '';
  const contact = [s.phone && `Ph: ${esc(s.phone)}`, s.email && esc(s.email), s.website && esc(s.website)].filter(Boolean).join(' &middot; ');
  const row = (l, v, bold) => `<tr><td style="padding:6px 0;color:#555">${l}</td><td style="padding:6px 0;text-align:right;${bold ? 'font-weight:700' : ''}">${v}</td></tr>`;
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1d2430"><div style="max-width:640px;margin:0 auto;padding:24px">
 <div style="background:#fff;border-radius:10px;padding:28px;border:1px solid #e3e6ea">
  <table width="100%" style="border-collapse:collapse"><tr><td style="vertical-align:top">${logo}<div style="font-size:20px;font-weight:700">${esc(s.company_name)}</div>
   ${s.abn ? `<div style="font-size:13px;color:#555">ABN ${esc(s.abn)}</div>` : ''}${s.address ? `<div style="font-size:13px;color:#555">${esc(s.address)}</div>` : ''}${contact ? `<div style="font-size:13px;color:#555">${contact}</div>` : ''}</td>
   <td style="vertical-align:top;text-align:right"><div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#888">${s.gst_registered === '1' ? 'Tax invoice / ' : ''}Booking confirmation</div>
   <div style="font-size:18px;font-weight:700;margin-top:4px">${esc(b.ref)}</div><div style="font-size:13px;color:#555">Issued ${fmtD(String(b.created_at).slice(0, 10))}</div>
   <div style="display:inline-block;margin-top:6px;padding:2px 10px;border-radius:12px;font-size:12px;background:${b.status === 'cancelled' ? '#fde2e1;color:#9b1c1c' : '#def7e7;color:#146c2e'}">${esc(b.status)}</div></td></tr></table>
  <hr style="border:none;border-top:1px solid #e3e6ea;margin:20px 0">
  <table width="100%" style="border-collapse:collapse;font-size:14px"><tr><td style="vertical-align:top;width:50%;padding-right:12px"><div style="font-size:12px;text-transform:uppercase;color:#888;margin-bottom:4px">Customer</div>
   <div style="font-weight:600">${esc(b.customer_name)}</div>${b.customer_email ? `<div>${esc(b.customer_email)}</div>` : ''}${b.customer_phone ? `<div>${esc(b.customer_phone)}</div>` : ''}${b.licence_no ? `<div style="color:#555">Licence: ${esc(b.licence_no)} ${esc(b.licence_state || '')}</div>` : ''}</td>
   <td style="vertical-align:top;width:50%"><div style="font-size:12px;text-transform:uppercase;color:#888;margin-bottom:4px">Vehicle</div><div style="font-weight:600">${esc(b.year || '')} ${esc(b.make)} ${esc(b.model)}</div><div>Rego ${esc(b.rego)} (${esc(b.state)})${b.colour ? ' &middot; ' + esc(b.colour) : ''}</div></td></tr></table>
  <table width="100%" style="border-collapse:collapse;font-size:14px;margin-top:16px;background:#f8f9fb;border-radius:8px"><tr>
   <td style="padding:12px"><div style="font-size:12px;text-transform:uppercase;color:#888">Pick-up</div><div style="font-weight:600">${fmtDT(b.start_at)}</div>${b.pickup_location ? `<div style="color:#555">${esc(b.pickup_location)}</div>` : ''}</td>
   <td style="padding:12px"><div style="font-size:12px;text-transform:uppercase;color:#888">Return</div><div style="font-weight:600">${fmtDT(b.end_at)}</div></td>
   <td style="padding:12px"><div style="font-size:12px;text-transform:uppercase;color:#888">Duration</div><div style="font-weight:600">${b.days} day${b.days === 1 ? '' : 's'}</div></td></tr></table>
  <table width="100%" style="border-collapse:collapse;font-size:14px;margin-top:16px">${row(`Rental (${b.days} &times; ${money(b.daily_rate)})`, money(rental))}${b.extras ? row('Extras', money(b.extras)) : ''}${b.discount ? row('Discount', '&minus;' + money(b.discount)) : ''}
   <tr><td colspan="2" style="border-top:1px solid #e3e6ea"></td></tr>${row('Total' + (s.gst_registered === '1' ? ' (incl. GST)' : ''), money(b.total), true)}${s.gst_registered === '1' ? row('GST included', money(gst)) : ''}
   ${row('Paid', money(b.amount_paid))}${row('Balance due', money(balance), true)}${b.bond ? row('Refundable bond (not included above)', money(b.bond)) : ''}</table>
  ${b.notes ? `<div style="margin-top:16px;font-size:13px"><b>Notes:</b> ${esc(b.notes)}</div>` : ''}
  ${s.booking_terms ? `<div style="margin-top:20px;font-size:12px;color:#666;border-top:1px solid #e3e6ea;padding-top:12px"><b>Terms:</b> ${esc(s.booking_terms)}</div>` : ''}
  <div style="margin-top:12px;font-size:12px;color:#888">Booked by ${esc(b.booked_by_name || '')} (${esc(b.booked_by_role || '')})</div></div>
 <div style="text-align:center;font-size:12px;color:#888;margin-top:12px">Thank you for choosing ${esc(s.company_name)}.</div></div></body></html>`;
}
function reminderHtml(items, s, days) {
  const rows = items.map((i) => `<tr><td style="padding:8px;border-bottom:1px solid #eee"><b>${esc(i.make)} ${esc(i.model)}</b><br><span style="color:#666">${esc(i.rego)} (${esc(i.state)})</span></td>
   <td style="padding:8px;border-bottom:1px solid #eee">${i.kind === 'rego' ? 'Registration' : 'Insurance' + (i.insurer ? ' — ' + esc(i.insurer) : '')}</td><td style="padding:8px;border-bottom:1px solid #eee">${fmtD(i.expiry)}</td>
   <td style="padding:8px;border-bottom:1px solid #eee;font-weight:700;color:${i.daysLeft < 0 ? '#b91c1c' : i.daysLeft <= 7 ? '#c2410c' : '#a16207'}">${i.daysLeft < 0 ? `EXPIRED ${-i.daysLeft}d ago` : i.daysLeft === 0 ? 'Today' : `${i.daysLeft} days`}</td></tr>`).join('');
  return `<!doctype html><html><body style="font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1d2430;background:#f4f5f7;padding:24px"><div style="max-width:640px;margin:0 auto;background:#fff;border-radius:10px;padding:24px;border:1px solid #e3e6ea">
  <h2 style="margin:0 0 6px">Renewals due — ${esc(s.company_name)}</h2><p style="color:#555;margin:0 0 16px">The following ${items.length === 1 ? 'item is' : 'items are'} expiring within ${days} days (or already expired).</p>
  <table width="100%" style="border-collapse:collapse;font-size:14px"><tr style="text-align:left;color:#888;font-size:12px;text-transform:uppercase"><th style="padding:8px">Vehicle</th><th style="padding:8px">What</th><th style="padding:8px">Expires</th><th style="padding:8px">Left</th></tr>${rows}</table>
  <p style="font-size:12px;color:#888;margin-top:16px">Once renewed, update the new expiry date on the car in FleetDesk and the reminder will reset automatically.</p></div></body></html>`;
}
function logEmail(to, subject, kind, html) {
  const status = to ? 'sent' : 'skipped', error = to ? 'Demo — simulated, not really delivered' : 'No recipient email address';
  DB.email_log.unshift({ id: nextId('email'), to_addr: to || '', subject, kind, status, error, html, created_at: utcStamp() });
  return { status, error };
}
function sendConfirmation(b) { return logEmail(b.customer_email, `Booking confirmed ${b.ref} — ${b.make} ${b.model} (${b.rego})`, 'booking', receiptHtml(b, DB.settings)); }

// ---------- reports ----------
function periodKey(dateStr, period) {
  if (period === 'month') return dateStr.slice(0, 7);
  const d = new Date(dateStr.slice(0, 10) + 'T00:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d);
}
function periodLabel(key, period) {
  if (period === 'month') return new Date(key + '-01T00:00:00').toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
  const s = new Date(key + 'T00:00:00'), e = new Date(s); e.setDate(e.getDate() + 6);
  const f = (x) => x.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  return `${f(s)} – ${f(e)} ${e.getFullYear()}`;
}
function buildReport(q) {
  const period = q.period === 'week' ? 'week' : 'month';
  let from = dateOrNull(q.from), to = dateOrNull(q.to) || todayStr();
  if (!from) { const d = new Date(); if (period === 'month') { d.setMonth(d.getMonth() - 11); d.setDate(1); } else d.setDate(d.getDate() - 77 - ((d.getDay() + 6) % 7)); from = ymd(d); }
  const carOk = (id) => !q.car_id || id == q.car_id;
  const bookings = DB.bookings.filter((b) => live(b) && carOk(b.car_id) && b.start_at.slice(0, 10) >= from && b.start_at.slice(0, 10) <= to);
  const expenses = DB.expenses.filter((e) => carOk(e.car_id) && e.date >= from && e.date <= to);
  const periods = new Map();
  for (let d = new Date(periodKey(from, period) + (period === 'month' ? '-01' : '') + 'T00:00:00'); ymd(d) <= to;) {
    const k = period === 'month' ? ymd(d).slice(0, 7) : ymd(d);
    periods.set(k, { key: k, label: periodLabel(k, period), bookings: 0, days: 0, income: 0, collected: 0, expenses: 0 });
    if (period === 'month') d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + 7);
  }
  const cars = new Map();
  const carRow = (id) => { if (!cars.has(id)) { const c = carById(id); cars.set(id, { car_id: id, car: `${c.make} ${c.model}`, rego: c.rego, bookings: 0, days: 0, income: 0, expenses: 0 }); } return cars.get(id); };
  for (const b of bookings) { const p = periods.get(periodKey(b.start_at, period)); if (p) { p.bookings++; p.days += b.days; p.income += b.total; p.collected += b.amount_paid; } const c = carRow(b.car_id); c.bookings++; c.days += b.days; c.income += b.total; }
  for (const e of expenses) { const p = periods.get(periodKey(e.date, period)); if (p) p.expenses += e.amount; carRow(e.car_id).expenses += e.amount; }
  const rows = [...periods.values()].map((p) => ({ ...p, net: p.income - p.expenses }));
  const byCar = [...cars.values()].map((c) => ({ ...c, net: c.income - c.expenses })).sort((a, b) => b.income - a.income);
  const t = (k) => sum(rows, (r) => r[k]);
  return { period, from, to, rows, byCar, totals: { bookings: t('bookings'), days: t('days'), income: t('income'), collected: t('collected'), expenses: t('expenses'), net: t('income') - t('expenses') } };
}
function reportCsv(r) {
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [[r.period === 'week' ? 'Week' : 'Month', 'Bookings', 'Hire days', 'Income', 'Collected', 'Expenses', 'Net'].join(',')];
  for (const x of r.rows) lines.push([q(x.label), x.bookings, x.days, x.income.toFixed(2), x.collected.toFixed(2), x.expenses.toFixed(2), x.net.toFixed(2)].join(','));
  lines.push(['TOTAL', r.totals.bookings, r.totals.days, r.totals.income.toFixed(2), r.totals.collected.toFixed(2), r.totals.expenses.toFixed(2), r.totals.net.toFixed(2)].join(','));
  lines.push('', 'Car,Rego,Bookings,Hire days,Income,Expenses,Net');
  for (const c of r.byCar) lines.push([q(c.car), q(c.rego), c.bookings, c.days, c.income.toFixed(2), c.expenses.toFixed(2), c.net.toFixed(2)].join(','));
  return lines.join('\n');
}

// ---------- routes ----------
const CAR_FIELDS = ['make', 'model', 'year', 'colour', 'rego', 'state', 'vin', 'seats', 'transmission', 'fuel', 'odometer', 'daily_rate', 'bond', 'status', 'rego_expiry', 'rego_fee', 'insurer', 'policy_no', 'insurance_type', 'insurance_expiry', 'insurance_premium', 'notes'];
function carValues(b) {
  const nn = (v) => (v === '' || v == null ? null : num(v));
  const v = { make: str(b.make), model: str(b.model), year: nn(b.year), colour: str(b.colour), rego: str(b.rego)?.toUpperCase().replace(/\s+/g, ''), state: (str(b.state) || 'TAS').toUpperCase(),
    vin: str(b.vin)?.toUpperCase(), seats: nn(b.seats), transmission: str(b.transmission), fuel: str(b.fuel), odometer: nn(b.odometer), daily_rate: num(b.daily_rate), bond: num(b.bond),
    status: b.status || 'available', rego_expiry: dateOrNull(b.rego_expiry), rego_fee: nn(b.rego_fee), insurer: str(b.insurer), policy_no: str(b.policy_no), insurance_type: str(b.insurance_type),
    insurance_expiry: dateOrNull(b.insurance_expiry), insurance_premium: nn(b.insurance_premium), notes: str(b.notes) };
  if (!v.make || !v.model || !v.rego) throw bad('Make, model and rego are required');
  return v;
}
const CUST_FIELDS = ['name', 'email', 'phone', 'licence_no', 'licence_state', 'licence_expiry', 'address', 'notes'];
function custValues(b) {
  const v = Object.fromEntries(CUST_FIELDS.map((k) => [k, str(b[k])])); v.licence_expiry = dateOrNull(b.licence_expiry);
  if (!v.name) throw bad('Customer name is required');
  if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) throw bad('Customer email looks invalid');
  return v;
}
function createCustomer(b) { const id = nextId('customers'); DB.customers.push({ id, ...custValues(b), created_at: utcStamp() }); return id; }
function bookingValues(b, ex) {
  const start = normDT(b.start_at ?? ex?.start_at), end = normDT(b.end_at ?? ex?.end_at);
  if (end <= start) throw bad('Return must be after pick-up');
  const carId = num(b.car_id ?? ex?.car_id), car = carById(carId);
  if (!car) throw bad('Choose a car');
  if (car.status !== 'available' && (!ex || ex.car_id !== carId)) throw bad(`${car.make} ${car.model} (${car.rego}) is marked "${car.status}" and can't be booked`);
  const days = Math.max(1, Math.ceil((new Date(end) - new Date(start)) / 86400000));
  const daily_rate = b.daily_rate !== undefined && b.daily_rate !== '' ? num(b.daily_rate) : ex?.car_id === carId ? ex.daily_rate : car.daily_rate;
  const extras = num(b.extras ?? ex?.extras), discount = num(b.discount ?? ex?.discount);
  const total = Math.max(0, Math.round((days * daily_rate + extras - discount) * 100) / 100), amount_paid = num(b.amount_paid ?? ex?.amount_paid);
  return { car, car_id: carId, start_at: start, end_at: end, days, daily_rate, extras, discount, total, amount_paid,
    payment_status: amount_paid <= 0 ? 'unpaid' : amount_paid + 0.005 >= total ? 'paid' : 'partial',
    bond: b.bond !== undefined && b.bond !== '' ? num(b.bond) : ex ? ex.bond : car.bond, pickup_location: str(b.pickup_location ?? ex?.pickup_location), notes: str(b.notes ?? ex?.notes) };
}
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

const R = [];
const on = (method, path, fn, opt = {}) => R.push({ method, re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn, ...opt });
const owner = { owner: true };
const pub = { pub: true };

on('POST', '/api/login', ({ body }) => {
  const u = DB.users.find((u) => u.email.toLowerCase() === String(body.email || '').toLowerCase() && u.active);
  if (!u || !u.pw || u.pw !== body.password) throw new HttpError(401, 'Wrong email or password');
  u.last_login = utcStamp();
  return (me = publicUser(u));
}, pub);
on('POST', '/api/logout', () => { me = null; return { ok: true }; }, pub);
on('GET', '/api/me', () => (me ? publicUser(userById(me.id)) : null), pub);
on('GET', '/api/public-settings', () => ({ ...pick(DB.settings, ['company_name', 'logo']), google_client_id: 'demo' }), pub);
// Demo stand-in for Google: signs in as the staff member who uses Google (Priya)
on('POST', '/api/auth/google', () => { const u = DB.users.find((u) => u.google && u.active); u.last_login = utcStamp(); return (me = publicUser(u)); }, pub);
on('POST', '/api/auth/forgot', ({ body }) => {
  const u = DB.users.find((u) => u.email.toLowerCase() === String(body.email || '').trim().toLowerCase() && u.active);
  const res = { ok: true, message: 'If that email has an account, a reset link is on its way. Check your inbox (and spam).' };
  if (u) {
    const t = makeToken(u.id, 'reset');
    logEmail(u.email, `Reset your ${DB.settings.company_name} password`, 'reset', noticeHtml({ title: 'Reset your password', lines: [`Hi ${esc(u.name)},`, 'Someone (hopefully you) asked to reset your password. This link works for 1 hour.'], button: { label: 'Choose a new password' } }));
    res.demo_link = '#/reset/' + t;
  }
  return res;
}, pub);
on('GET', '/api/auth/token/:token', ({ p }) => {
  const t = DB.tokens[p.token], u = t && userById(t.user_id);
  if (!t || t.used || !u?.active) throw new HttpError(404, 'This link has expired or was already used. Ask for a new one.');
  return { kind: t.kind, name: u.name, email: u.email, google: true };
}, pub);
on('POST', '/api/auth/set-password', ({ body }) => {
  const t = DB.tokens[body.token], u = t && userById(t.user_id);
  if (!t || t.used || !u?.active) throw new HttpError(404, 'This link has expired or was already used. Ask for a new one.');
  if (String(body.password || '').length < 8) throw bad('Use at least 8 characters.');
  u.pw = body.password; t.used = true; u.last_login = utcStamp();
  return (me = publicUser(u));
}, pub);
on('GET', '/api/settings', () => ({ ...DB.settings, smtp_configured: true }));
on('PUT', '/api/settings', ({ body }) => { for (const k of ['company_name', 'abn', 'phone', 'email', 'website', 'address', 'gst_registered', 'reminder_days', 'reminder_email', 'booking_terms']) if (k in body) DB.settings[k] = String(body[k] ?? ''); return DB.settings; }, owner);
on('POST', '/api/settings/logo', ({ files }) => { if (!files.logo) throw bad('Please choose an image file'); DB.settings.logo = files.logo; return DB.settings; }, owner);

on('GET', '/api/permissions', () => ({ list: PERMISSIONS, default_staff: DEFAULT_STAFF }));
on('GET', '/api/users', () => DB.users.slice().sort((a, b) => b.active - a.active || (a.role === 'owner' ? -1 : 0) - (b.role === 'owner' ? -1 : 0) || a.name.localeCompare(b.name)).map((u) => ({
  ...publicUser(u), active: u.active, open_tasks: DB.tasks.filter((t) => t.assigned_to === u.id && t.status === 'open').length,
  ...(me.role === 'owner' ? { last_login: u.last_login || null, pending: !u.last_login, google: !!u.google, has_password: !!u.pw } : {}) })));
function inviteEmail(u) {
  const t = makeToken(u.id, 'invite');
  return { ...logEmail(u.email, `You're invited to ${DB.settings.company_name}`, 'invite', noticeHtml({ title: `Join ${DB.settings.company_name}`,
    lines: [`Hi ${esc(u.name)},`, `${esc(me.name)} has invited you to ${esc(DB.settings.company_name)}'s booking system as ${u.role === 'owner' ? 'an <b>admin</b>' : '<b>staff</b>'}.`, `Click below to set a password, or simply use <b>Sign in with Google</b> with this email address (${esc(u.email)}).`],
    list: u.role === 'owner' ? null : publicUser(u).permissions.map((p) => esc(PERMISSIONS[p])), button: { label: 'Accept invitation' } })), demo_link: '#/invite/' + t };
}
on('POST', '/api/users', ({ body }) => {
  if (!body.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email || '')) throw bad('Name and a valid email are required');
  if (DB.users.some((u) => u.email.toLowerCase() === body.email.toLowerCase())) throw bad('Someone with that email is already on the team');
  const u = { id: nextId('users'), name: body.name.trim(), email: body.email.trim(), pw: '', role: body.role || 'agent', permissions: (body.permissions || DEFAULT_STAFF).filter((k) => PERMISSIONS[k]), active: 1, created_at: utcStamp() };
  DB.users.push(u);
  return { id: u.id, email: body.invite === false ? { status: 'not requested' } : inviteEmail(u) };
}, owner);
on('PUT', '/api/users/:id', ({ p, body }) => {
  const u = userById(p.id); if (!u) throw new HttpError(404, 'User not found');
  if (u.id === me.id && (body.role === 'agent' || body.active === false)) throw bad("You can't remove your own admin access or disable yourself");
  const before = JSON.stringify([u.role, publicUser(u).permissions.sort()]);
  Object.assign(u, { name: body.name ?? u.name, email: body.email ?? u.email, role: body.role ?? u.role, active: body.active == null ? u.active : body.active ? 1 : 0 });
  if (body.permissions) u.permissions = body.permissions.filter((k) => PERMISSIONS[k]);
  let email = { status: 'not needed' };
  if (u.active && u.id !== me.id && JSON.stringify([u.role, publicUser(u).permissions.sort()]) !== before)
    email = logEmail(u.email, `Your access to ${DB.settings.company_name} has changed`, 'access', noticeHtml({ title: 'Your access has been updated',
      lines: [`Hi ${esc(u.name)},`, `${esc(me.name)} updated what you can do. You are now ${u.role === 'owner' ? 'an <b>admin</b> with full access' : '<b>staff</b> and can:'}`],
      list: u.role === 'owner' ? null : ['View the fleet, bookings and schedule', ...publicUser(u).permissions.map((k) => esc(PERMISSIONS[k]))] }));
  return { ok: true, email };
}, owner);
on('POST', '/api/users/:id/invite', ({ p }) => inviteEmail(userById(p.id)), owner);
on('POST', '/api/users/:id/reset', ({ p }) => { const u = userById(p.id); makeToken(u.id, 'reset');
  return logEmail(u.email, `Reset your ${DB.settings.company_name} password`, 'reset', noticeHtml({ title: 'Set a new password', lines: [`Hi ${esc(u.name)},`, `${esc(me.name)} sent you a link to set a new password.`], button: { label: 'Choose a new password' } })); }, owner);

on('GET', '/api/tasks', ({ q }) => {
  let rows = DB.tasks.slice();
  if (q.get('mine') === '1' || !can(me, 'tasks')) rows = rows.filter((t) => t.assigned_to === me.id);
  else if (q.get('user')) rows = rows.filter((t) => t.assigned_to == q.get('user'));
  if (q.get('status')) rows = rows.filter((t) => t.status === q.get('status'));
  const pr = { high: 0, normal: 1, low: 2 };
  return rows.sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.status === 'done' ? String(b.completed_at).localeCompare(String(a.completed_at)) : 0)
    || (!a.due_date) - (!b.due_date) || String(a.due_date).localeCompare(String(b.due_date)) || pr[a.priority] - pr[b.priority] || b.id - a.id).map(taskFull);
});
function taskValues(b, old = {}) {
  const v = { title: String(b.title ?? old.title ?? '').trim(), details: (b.details ?? old.details) || null, priority: b.priority ?? old.priority ?? 'normal',
    due_date: (b.due_date ?? old.due_date) || null, assigned_to: Number(b.assigned_to ?? old.assigned_to) || null, car_id: Number(b.car_id ?? old.car_id) || null };
  if (!v.title) throw bad('Give the task a title');
  return v;
}
on('POST', '/api/tasks', ({ body }) => {
  const t = { id: nextId('tasks'), ...taskValues(body), status: 'open', created_by: me.id, created_at: utcStamp(), completed_at: null };
  DB.tasks.push(t);
  return { id: t.id, email: t.assigned_to && t.assigned_to !== me.id && body.notify !== false ? taskEmail(t, 'new') : { status: 'not needed' } };
}, { need: 'tasks' });
on('PUT', '/api/tasks/:id', ({ p, body }) => {
  const t = DB.tasks.find((x) => x.id == p.id); if (!t) throw new HttpError(404, 'Task not found');
  const manage = can(me, 'tasks');
  if (!manage && t.assigned_to !== me.id) throw new HttpError(403, 'This task is not assigned to you');
  if (!manage && Object.keys(body).some((k) => k !== 'status')) throw new HttpError(403, 'You can tick off your own tasks, but only someone who assigns tasks can change them');
  const old = { ...t };
  if (manage) Object.assign(t, taskValues(body, t));
  if (body.status) { t.status = body.status; t.completed_at = body.status === 'done' ? (t.completed_at || utcStamp()) : null; }
  let email = { status: 'not needed' };
  if (manage && t.assigned_to && t.assigned_to !== me.id && t.status === 'open' && body.notify !== false) {
    if (t.assigned_to !== old.assigned_to) email = taskEmail(t, 'new');
    else if (['title', 'details', 'due_date', 'priority'].some((k) => k in body && String(body[k] ?? '') !== String(old[k] ?? ''))) email = taskEmail(t, 'update');
  }
  return { ok: true, email };
});
on('DELETE', '/api/tasks/:id', ({ p }) => { DB.tasks = DB.tasks.filter((t) => t.id != p.id); return { ok: true }; }, { need: 'tasks' });
on('GET', '/api/rego-links', () => REGO_LINKS);

on('GET', '/api/cars', () => DB.cars.map(carStats).sort((a, b) => (a.status === 'retired') - (b.status === 'retired') || `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`)));
on('GET', '/api/cars/:id', ({ p }) => {
  const c0 = carById(p.id); if (!c0) throw new HttpError(404, 'Car not found');
  const c = carStats(c0);
  c.expense_items = !can(me, 'costs') ? [] : DB.expenses.filter((e) => e.car_id === c.id).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  const byType = {}; for (const e of c.expense_items) { byType[e.type] ??= { type: e.type, total: 0, n: 0 }; byType[e.type].total += e.amount; byType[e.type].n++; }
  c.expense_by_type = Object.values(byType).sort((a, b) => b.total - a.total);
  c.bookings = DB.bookings.filter((b) => b.car_id === c.id).map(bookingFull).sort((a, b) => (a.start_at < b.start_at ? 1 : -1));
  const tc = {}; for (const b of c.bookings.filter(live)) { tc[b.customer_id] ??= { id: b.customer_id, name: b.customer_name, n: 0, spent: 0 }; tc[b.customer_id].n++; tc[b.customer_id].spent += b.total; }
  c.top_customers = Object.values(tc).sort((a, b) => b.n - a.n || b.spent - a.spent).slice(0, 10);
  if (!can(me, 'costs')) c.expenses = null;
  c.rego_link = REGO_LINKS[c.state]; return c;
});
on('POST', '/api/cars', ({ body }) => {
  const v = carValues(body);
  if (DB.cars.some((c) => c.rego === v.rego && c.state === v.state)) throw bad(`A car with rego ${v.rego} (${v.state}) already exists`);
  const id = nextId('cars'); DB.cars.push({ id, ...v, photo: null, created_at: utcStamp() }); return { id };
}, { need: 'fleet' });
on('PUT', '/api/cars/:id', ({ p, body }) => {
  const v = carValues(body), c = carById(p.id);
  if (DB.cars.some((x) => x.id !== c.id && x.rego === v.rego && x.state === v.state)) throw bad(`A car with rego ${v.rego} (${v.state}) already exists`);
  Object.assign(c, pick(v, CAR_FIELDS)); return { ok: true };
}, { need: 'fleet' });
on('DELETE', '/api/cars/:id', ({ p }) => {
  const n = DB.bookings.filter((b) => b.car_id == p.id).length;
  if (n) throw bad(`This car has ${n} booking(s) in its history. Set its status to "Retired" instead so the income history is kept.`);
  DB.cars = DB.cars.filter((c) => c.id != p.id); DB.expenses = DB.expenses.filter((e) => e.car_id != p.id); return { ok: true };
}, owner);
on('POST', '/api/cars/:id/photo', ({ p, files }) => { if (!files.photo) throw bad('Please choose an image'); carById(p.id).photo = files.photo; return { photo: files.photo }; }, { need: 'fleet' });
on('POST', '/api/cars/:id/renew', ({ p, body }) => {
  const c = carById(p.id); if (!dateOrNull(body.new_expiry)) throw bad('New expiry date is required');
  const rego = body.kind === 'rego';
  if (rego) { c.rego_expiry = body.new_expiry; if (body.amount) c.rego_fee = num(body.amount); }
  else { c.insurance_expiry = body.new_expiry; if (body.amount) c.insurance_premium = num(body.amount); c.insurer = str(body.insurer) || c.insurer; c.policy_no = str(body.policy_no) || c.policy_no; }
  if (num(body.amount) > 0) DB.expenses.push({ id: nextId('expenses'), car_id: c.id, type: rego ? 'Registration' : 'Insurance', amount: num(body.amount), date: dateOrNull(body.paid_on) || todayStr(),
    description: `${rego ? 'Rego' : 'Insurance'} renewal — new expiry ${body.new_expiry}${!rego && body.insurer ? ' (' + body.insurer + ')' : ''}`, created_at: utcStamp() });
  return { ok: true };
}, { need: 'fleet' });
const expCheck = (b) => { if (!b.type || !(num(b.amount) > 0) || !dateOrNull(b.date)) throw bad('Type, amount and date are required'); };
on('POST', '/api/cars/:id/expenses', ({ p, body }) => { expCheck(body); const id = nextId('expenses'); DB.expenses.push({ id, car_id: Number(p.id), type: body.type, amount: num(body.amount), date: body.date, description: str(body.description), created_at: utcStamp() }); return { id }; }, { need: 'costs' });
on('PUT', '/api/expenses/:id', ({ p, body }) => { expCheck(body); Object.assign(DB.expenses.find((e) => e.id == p.id), { type: body.type, amount: num(body.amount), date: body.date, description: str(body.description) }); return { ok: true }; }, { need: 'costs' });
on('DELETE', '/api/expenses/:id', ({ p }) => { DB.expenses = DB.expenses.filter((e) => e.id != p.id); return { ok: true }; }, { need: 'costs' });

on('GET', '/api/customers', ({ q }) => {
  const s = (q.get('q') || '').toLowerCase();
  return DB.customers.filter((c) => [c.name, c.email, c.phone, c.licence_no].some((x) => (x || '').toLowerCase().includes(s))).map((c) => {
    const bs = DB.bookings.filter((b) => b.customer_id === c.id);
    return { ...c, bookings_count: bs.filter(live).length, spent: sum(bs.filter(live), (b) => b.total), last_booking: bs.map((b) => b.start_at).sort().pop() || null };
  }).sort((a, b) => a.name.localeCompare(b.name));
});
on('GET', '/api/customers/:id', ({ p }) => { const c = custById(p.id); if (!c) throw new HttpError(404, 'Customer not found'); return { ...c, bookings: DB.bookings.filter((b) => b.customer_id === c.id).map(bookingFull).sort((a, b) => (a.start_at < b.start_at ? 1 : -1)) }; });
on('POST', '/api/customers', ({ body }) => ({ id: createCustomer(body) }), { need: 'customers' });
on('PUT', '/api/customers/:id', ({ p, body }) => { Object.assign(custById(p.id), custValues(body)); return { ok: true }; }, { need: 'customers' });
on('DELETE', '/api/customers/:id', ({ p }) => {
  const n = DB.bookings.filter((b) => b.customer_id == p.id).length;
  if (n) throw bad(`This customer has ${n} booking(s) and can't be deleted (it would remove income history).`);
  DB.customers = DB.customers.filter((c) => c.id != p.id); return { ok: true };
}, owner);

on('GET', '/api/bookings', ({ q }) => {
  let rows = DB.bookings.map(bookingFull);
  if (q.get('status')) rows = rows.filter((b) => b.status === q.get('status'));
  if (q.get('car_id')) rows = rows.filter((b) => b.car_id == q.get('car_id'));
  if (q.get('customer_id')) rows = rows.filter((b) => b.customer_id == q.get('customer_id'));
  if (q.get('from')) rows = rows.filter((b) => b.end_at >= q.get('from'));
  if (q.get('to')) rows = rows.filter((b) => b.start_at <= q.get('to') + 'T23:59');
  if (q.get('q')) { const s = q.get('q').toLowerCase(); rows = rows.filter((b) => [b.customer_name, b.ref, b.rego].some((x) => x.toLowerCase().includes(s))); }
  return rows.sort((a, b) => (a.start_at < b.start_at ? 1 : -1));
});
on('GET', '/api/bookings/:id', ({ p }) => { const b = DB.bookings.find((b) => b.id == p.id); if (!b) throw new HttpError(404, 'Booking not found'); return bookingFull(b); });
on('GET', '/api/availability', ({ q }) => {
  const s = normDT(q.get('start')), e = normDT(q.get('end')), ex = num(q.get('exclude'));
  return DB.cars.filter((c) => c.status === 'available').sort((a, b) => `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`))
    .map((c) => ({ ...pick(c, ['id', 'make', 'model', 'year', 'rego', 'state', 'daily_rate', 'bond', 'photo', 'seats', 'transmission']), clash: findClash(c.id, s, e, ex) }));
});
on('POST', '/api/bookings', ({ body }) => {
  const v = bookingValues(body);
  const clash = findClash(v.car_id, v.start_at, v.end_at);
  if (clash) throw new HttpError(409, `Double booking: ${v.car.rego} is already booked by ${clash.customer_name} (${clash.ref}) from ${fmtShort(clash.start_at)} to ${fmtShort(clash.end_at)}`);
  let customerId = num(body.customer_id);
  if (!customerId) { if (!body.customer) throw bad('Choose a customer or add a new one'); customerId = createCustomer(body.customer); }
  const id = nextId('bookings');
  const { car, ...rest } = v;
  DB.bookings.push({ id, ref: `BK-${new Date().getFullYear()}-${String(id).padStart(4, '0')}`, ...rest, customer_id: customerId, status: 'confirmed',
    booked_by_id: me.id, booked_by_name: me.name, booked_by_role: me.role, created_at: utcStamp() });
  const b = bookingFull(DB.bookings.at(-1));
  return { id, ref: b.ref, email: body.send_email !== false ? sendConfirmation(b) : { status: 'not requested' } };
}, { need: 'bookings' });
on('PUT', '/api/bookings/:id', ({ p, body }) => {
  const ex = DB.bookings.find((b) => b.id == p.id); if (!ex) throw new HttpError(404, 'Booking not found');
  const v = bookingValues(body, ex), status = body.status || ex.status;
  if (status !== 'cancelled') { const c = findClash(v.car_id, v.start_at, v.end_at, ex.id); if (c) throw new HttpError(409, `Double booking: already booked by ${c.customer_name} (${c.ref}) ${fmtShort(c.start_at)} – ${fmtShort(c.end_at)}`); }
  const { car, ...rest } = v;
  Object.assign(ex, rest, { status, customer_id: num(body.customer_id) || ex.customer_id }); return { ok: true };
}, { need: 'bookings' });
on('POST', '/api/bookings/:id/email', ({ p }) => sendConfirmation(bookingFull(DB.bookings.find((b) => b.id == p.id))), { need: 'bookings' });
on('DELETE', '/api/bookings/:id', ({ p }) => { DB.bookings = DB.bookings.filter((b) => b.id != p.id); return { ok: true }; }, owner);

on('GET', '/api/dashboard', () => {
  const n = nowLocal(), t = todayStr(), ms = t.slice(0, 8) + '01', in7 = ymd(addDaysD(7)) + 'T23:59', own = can(me, 'reports');
  const lv = DB.bookings.filter(live);
  const full = (arr, k) => arr.map(bookingFull).sort((a, b) => (a[k] < b[k] ? -1 : 1));
  return {
    cars_total: DB.cars.filter((c) => c.status !== 'retired').length, cars_maintenance: DB.cars.filter((c) => c.status === 'maintenance').length,
    on_hire: new Set(DB.bookings.filter((b) => !['cancelled', 'completed'].includes(b.status) && b.start_at <= n && b.end_at > n).map((b) => b.car_id)).size,
    customers: DB.customers.length, month_bookings: lv.filter((b) => b.start_at >= ms).length,
    month_income: own ? sum(lv.filter((b) => b.start_at >= ms), (b) => b.total) : null, total_income: own ? sum(lv, (b) => b.total) : null,
    total_expenses: own ? sum(DB.expenses, (e) => e.amount) : null, outstanding: own ? sum(lv.filter((b) => b.amount_paid < b.total), (b) => b.total - b.amount_paid) : null,
    due: dueItems(),
    pickups: full(DB.bookings.filter((b) => b.status === 'confirmed' && b.start_at >= t && b.start_at <= in7), 'start_at'),
    returns: full(DB.bookings.filter((b) => ['confirmed', 'active'].includes(b.status) && b.end_at >= t && b.end_at <= in7), 'end_at'),
  };
});
on('GET', '/api/reports', ({ q }) => buildReport(Object.fromEntries(q)), { need: 'reports' });
on('GET', '/api/email-log', () => DB.email_log.map((l) => pick(l, ['id', 'to_addr', 'subject', 'kind', 'status', 'error', 'created_at'])), owner);
on('POST', '/api/reminders/run', ({ body }) => {
  const days = Number(DB.settings.reminder_days || 15), to = DB.settings.reminder_email || DB.settings.email;
  const due = dueItems(), fresh = body.force ? due : due.filter((i) => !DB.reminder_log.has(`${i.car_id}|${i.kind}|${i.expiry}`));
  if (!fresh.length) return { checked: due.length, sent: 0, message: 'Nothing new to remind about.' };
  const r = logEmail(to, `Reminder: ${fresh.length} rego/insurance renewal${fresh.length > 1 ? 's' : ''} due — ${DB.settings.company_name}`, 'reminder', reminderHtml(fresh, DB.settings, days));
  fresh.forEach((i) => DB.reminder_log.add(`${i.car_id}|${i.kind}|${i.expiry}`));
  return { checked: due.length, sent: fresh.length, to, status: r.status, error: r.error };
}, owner);

async function handle(method, url, init) {
  let body = {}, files = {};
  if (init?.body instanceof FormData) { for (const [k, v] of init.body) { if (v instanceof File) files[k] = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(v); }); else body[k] = v; } }
  else if (init?.body) body = JSON.parse(init.body);
  for (const r of R) {
    if (r.method !== method) continue;
    const m = url.pathname.match(r.re); if (!m) continue;
    if (!r.pub && !me) throw new HttpError(401, 'Please log in');
    if (r.owner && me.role !== 'owner') throw new HttpError(403, 'Admin access required');
    if (r.need && !can(publicUser(userById(me.id)), r.need)) throw new HttpError(403, `You don't have access to this. Ask an admin to turn on "${PERMISSIONS[r.need]}".`);
    return r.fn({ p: m.groups || {}, q: url.searchParams, body, files });
  }
  throw new HttpError(404, 'Not found');
}
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  if (!url.pathname.startsWith('/api/')) return realFetch(input, init);
  await new Promise((r) => setTimeout(r, 60));
  try {
    const data = await handle((init.method || 'GET').toUpperCase(), url, init);
    return new Response(JSON.stringify(data ?? null), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    return new Response(JSON.stringify({ error: e.message }), { status: e.status || 500, headers: { 'Content-Type': 'application/json' } });
  }
};

// ---------- receipts, email previews and CSV open in an in-page viewer ----------
function viewer(title, html, extra = '') {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal wide"><div class="modal-head"><h2>${esc(title)}</h2><button class="x">&times;</button></div>
    <div class="modal-body" style="padding:0">${extra}<iframe style="width:100%;height:70vh;border:0;display:block;border-radius:0 0 14px 14px;background:#f4f5f7"></iframe></div></div>`;
  bg.querySelector('iframe').srcdoc = html;
  const close = () => bg.remove();
  bg.querySelector('.x').onclick = close;
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  document.getElementById('modal-root').append(bg);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]'); if (!a) return;
  const h = a.getAttribute('href');
  let m;
  if ((m = h.match(/^\/receipt\/(\d+)/))) {
    e.preventDefault();
    const b = DB.bookings.find((b) => b.id == m[1]);
    viewer(`Receipt ${b.ref}`, receiptHtml(bookingFull(b), DB.settings), '<div class="alert info" style="margin:12px 16px">In the real app this opens on its own page with a Print / Save as PDF button.</div>');
  } else if ((m = h.match(/^\/api\/email-log\/(\d+)/))) {
    e.preventDefault();
    const l = DB.email_log.find((l) => l.id == m[1]);
    viewer(`Email to ${l.to_addr}`, l.html, `<div class="small muted" style="padding:10px 16px"><b>Subject:</b> ${esc(l.subject)}</div>`);
  } else if (h.startsWith('/api/reports.csv')) {
    e.preventDefault();
    const csv = reportCsv(buildReport(Object.fromEntries(new URL(h, location.href).searchParams)));
    viewer('Income report (CSV)', `<pre style="font:13px/1.5 ui-monospace,Menlo,monospace;padding:16px;margin:0;white-space:pre">${esc(csv)}</pre>`,
      '<div class="row" style="padding:12px 16px"><span class="small muted">The real app downloads this as a .csv file that opens in Excel.</span><span class="spacer"></span><button class="sm primary" id="cpcsv">Copy CSV</button></div>');
    document.getElementById('cpcsv').onclick = async () => { try { await navigator.clipboard.writeText(csv); document.getElementById('cpcsv').textContent = 'Copied'; } catch { document.getElementById('cpcsv').textContent = 'Copy not allowed here'; } };
  }
}, true);

window.__demoLogin = (role) => { const u = DB.users.find((u) => u.role === role && u.active); me = publicUser(u); };
seed();
})();
