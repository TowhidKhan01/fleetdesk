/* FleetDesk — car rental management front end (vanilla JS, no build step) */
'use strict';

// ---------------- helpers ----------------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, dp = 2) => (n < 0 ? '-$' : '$') + Math.abs(Number(n || 0)).toLocaleString('en-AU', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const money0 = (n) => money(n, 0);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localDT = (d) => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const today = () => ymd(new Date());
const fmtD = (s) => (s ? new Date(s.length === 10 ? s + 'T00:00:00' : s).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtDT = (s) => (s ? new Date(s).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
const daysUntil = (s) => Math.round((new Date(s + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
const addYears = (s, n) => { const d = new Date((s || today()) + 'T00:00:00'); d.setFullYear(d.getFullYear() + n); return ymd(d); };

const S = { me: null, settings: {}, regoLinks: {} };
const isAdmin = () => S.me?.role === 'owner';
const can = (p) => isAdmin() || !!S.me?.permissions?.includes(p);
const roleLabel = (r) => (r === 'owner' ? 'Admin' : r === 'agent' ? 'Staff' : r || '');
// ---- light / dark theme (remembered on this device) ----
const SUN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>';
function curTheme() {
  let t = null;
  try { t = localStorage.getItem('fd-theme'); } catch {}
  return t || document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('fd-theme', t); } catch {}
  $$('.theme-btn').forEach((b) => (b.innerHTML = (t === 'dark' ? SUN : MOON) + (b.id === 'theme' ? `<span>${t === 'dark' ? 'Light' : 'Dark'} mode</span>` : '')));
}
document.documentElement.dataset.theme = curTheme();
const STATES = ['TAS', 'NSW', 'VIC', 'QLD', 'SA', 'WA', 'ACT', 'NT'];
const EXPENSE_TYPES = ['Service', 'Repairs', 'Tyres', 'Registration', 'Insurance', 'Cleaning', 'Parts', 'Roadside assist', 'Fuel', 'Other'];

async function api(url, opts = {}) {
  const o = { headers: {}, ...opts };
  if (o.body && !(o.body instanceof FormData)) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
  const r = await fetch(url, o);
  if (r.status === 401 && url !== '/api/login') { S.me = null; renderLogin(); throw new Error('Please log in'); }
  const data = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text();
  if (!r.ok) { const e = new Error(data?.error || 'Request failed'); e.status = r.status; throw e; }
  return data;
}
function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  $('#toasts').append(t); setTimeout(() => t.remove(), kind === 'bad' ? 6000 : 3500);
}
function formObj(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || el.type === 'file') continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
}
function modal({ title, body, foot = '', size = '' }) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${size}" role="dialog"><div class="modal-head"><h2>${title}</h2><button class="x" data-close>&times;</button></div>
    <div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => e.key === 'Escape' && close();
  document.addEventListener('keydown', onKey);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  $$('[data-close]', bg).forEach((b) => (b.onclick = close));
  $('#modal-root').append(bg);
  setTimeout(() => $('input:not([type=hidden]):not([readonly]),select', bg)?.focus(), 30);
  return { el: bg, close };
}
function confirmBox(msg, okLabel = 'Confirm', danger = true) {
  return new Promise((res) => {
    const m = modal({ title: 'Please confirm', size: 'narrow', body: `<p style="margin:0">${msg}</p>`,
      foot: `<button data-close>Keep</button><button class="${danger ? 'danger solid' : 'primary'}" id="okc">${okLabel}</button>` });
    $$('[data-close]', m.el).forEach((b) => b.addEventListener('click', () => res(false)));
    $('#okc', m.el).onclick = () => { m.close(); res(true); };
  });
}
function expBadge(date, short = false) {
  if (!date) return `<span class="pill grey">No date</span>`;
  const d = daysUntil(date), lim = Number(S.settings.reminder_days || 15);
  if (d < 0) return `<span class="pill bad">Expired ${short ? '' : fmtD(date)}</span>`;
  if (d <= lim) return `<span class="pill warn">${d === 0 ? 'Due today' : `Due in ${d}d`}</span>`;
  if (d <= 45) return `<span class="pill info">${d} days left</span>`;
  return `<span class="pill ok">Valid${short ? '' : ' to ' + fmtD(date)}</span>`;
}
const expClass = (date) => { if (!date) return ''; const d = daysUntil(date); return d < 0 ? 'bad' : d <= Number(S.settings.reminder_days || 15) ? 'warn' : 'ok'; };
const statusPill = (s) => `<span class="pill ${{ confirmed: 'info', active: 'warn', completed: 'grey', cancelled: 'bad', available: 'ok', maintenance: 'warn', retired: 'grey' }[s] || 'grey'}">${{ active: 'on hire' }[s] || s}</span>`;
const payPill = (s) => `<span class="pill ${{ paid: 'ok', partial: 'warn', unpaid: 'bad' }[s]}">${s}</span>`;
const plate = (c) => `<span class="plate">${esc(c.rego)}<small>${esc(c.state)}</small></span>`;
const carPhoto = (c, st = '') => `<div class="car-photo">${c.photo ? `<img src="${esc(c.photo)}" alt="">` : `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 13l2-5a3 3 0 0 1 2.8-2h8.4A3 3 0 0 1 19 8l2 5v4a1 1 0 0 1-1 1h-1a2 2 0 0 1-4 0H9a2 2 0 0 1-4 0H4a1 1 0 0 1-1-1z"/><path d="M5 13h14"/></svg>`}${st}</div>`;

// ---------------- shell ----------------
const ICONS = {
  dash: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  cars: '<path d="M3 13l2-5a3 3 0 0 1 2.8-2h8.4A3 3 0 0 1 19 8l2 5v4a1 1 0 0 1-1 1h-1a2 2 0 0 1-4 0H9a2 2 0 0 1-4 0H4a1 1 0 0 1-1-1z"/>',
  book: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  sched: '<path d="M3 6h18M3 12h18M3 18h18"/><rect x="6" y="4" width="7" height="4" rx="1"/><rect x="10" y="10" width="9" height="4" rx="1"/>',
  cust: '<circle cx="9" cy="8" r="4"/><path d="M1 21a8 8 0 0 1 16 0M17 4a4 4 0 0 1 0 8M23 21a8 8 0 0 0-5-7.4"/>',
  rep: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  task: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.3a3.5 3.5 0 0 1 0 7.4M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  set: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

function renderShell() {
  const s = S.settings;
  const links = [['', 'dash', 'Dashboard'], ['cars', 'cars', 'Fleet'], ['bookings', 'book', 'Bookings'], ['schedule', 'sched', 'Schedule'], ['customers', 'cust', 'Customers'],
    ['tasks', 'task', 'Tasks'],
    ...(can('reports') ? [['reports', 'rep', 'Income reports']] : []),
    ...(isAdmin() ? [['team', 'team', 'Team'], ['settings', 'set', 'Settings']] : [])];
  $('#app').innerHTML = `
  <div class="mobile-top"><button id="menu">☰</button><b>${esc(s.company_name)}</b><span class="spacer"></span><button class="theme-btn" id="theme-m" title="Switch light / dark mode"></button></div>
  <div class="shell">
    <aside class="side" id="side">
      <div class="brand">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : `<div class="mark">${esc((s.company_name || 'F')[0])}</div>`}<div><b>${esc(s.company_name)}</b><span>FleetDesk</span></div></div>
      <nav class="nav">${links.map(([h, i, l]) => `<a href="#/${h}" data-h="${h}">${icon(i)}${l}${h === 'tasks' ? '<span class="nav-badge" id="taskbadge"></span>' : ''}</a>`).join('')}</nav>
      <div class="me"><b>${esc(S.me.name)}</b><span class="role">${roleLabel(S.me.role)}</span><br><div class="me-actions"><button class="sm" id="logout">Log out</button><button class="sm theme-btn" id="theme" title="Switch light / dark mode"></button></div></div>
    </aside>
    <main class="main"><div id="view"></div><footer class="credit">Created by <a href="https://github.com/TowhidKhan01" target="_blank" rel="noopener">Towhid Khan</a></footer></main>
  </div>`;
  $('#logout').onclick = async () => { await api('/api/logout', { method: 'POST' }); location.hash = ''; boot(); };
  $('#menu').onclick = () => $('#side').classList.toggle('open');
  $$('.theme-btn').forEach((b) => (b.onclick = () => setTheme(curTheme() === 'dark' ? 'light' : 'dark')));
  setTheme(curTheme());
}
// ---------------- sign in: password, Google, forgot password ----------------
const CREDIT = '<footer class="credit on-dark">Created by <a href="https://github.com/TowhidKhan01" target="_blank" rel="noopener">Towhid Khan</a></footer>';
let PUB = {};
async function loadPublic() {
  try { PUB = await (await fetch('/api/public-settings')).json(); } catch { PUB = {}; }
  return PUB;
}
function authCard(inner) {
  $$('.modal-bg').forEach((m) => m.remove());
  $('#app').innerHTML = `<div class="login"><div class="card" id="authcard">
    <div class="logo">${PUB.logo ? `<img src="${esc(PUB.logo)}" alt="">` : esc((PUB.company_name || 'F')[0])}</div>
    ${inner}</div>${CREDIT}</div>`;
}
const GOOGLE_G = '<svg width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
async function googleSignedIn(credential, errBox) {
  try { await api('/api/auth/google', { method: 'POST', body: { credential } }); location.hash = ''; boot(); }
  catch (err) { $(errBox).innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
}
// Shows Google's own button when GOOGLE_CLIENT_ID is set (the demo shows a stand-in).
function mountGoogle(el, errBox) {
  const id = PUB.google_client_id;
  if (!id) return;
  el.innerHTML = `<div class="or"><span>or</span></div><div class="gbtn-wrap"></div>`;
  const wrap = $('.gbtn-wrap', el);
  if (id === 'demo') {
    wrap.innerHTML = `<button type="button" class="gbtn">${GOOGLE_G}<span>Sign in with Google</span></button>`;
    $('.gbtn', wrap).onclick = () => googleSignedIn('demo', errBox);
    return;
  }
  const start = () => {
    google.accounts.id.initialize({ client_id: id, callback: (r) => googleSignedIn(r.credential, errBox) });
    google.accounts.id.renderButton(wrap, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', width: Math.min(326, el.clientWidth || 326) });
  };
  if (window.google?.accounts?.id) return start();
  const sc = document.createElement('script');
  sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = start;
  sc.onerror = () => (wrap.innerHTML = '<p class="small muted">Google sign-in could not load.</p>');
  document.head.append(sc);
}
async function renderLogin() {
  await loadPublic();
  authCard(`<h1>${esc(PUB.company_name || 'FleetDesk')}</h1><p class="muted" style="margin:4px 0 20px">Sign in to manage your fleet and bookings</p>
    <div id="lerr"></div>
    <form id="lf">
      <div class="field"><label>Email</label><input name="email" type="email" required autocomplete="username"></div>
      <div class="field"><div class="row" style="justify-content:space-between"><label>Password</label><a href="#/forgot" class="small" id="fg">Forgot password?</a></div>
        <input name="password" type="password" required autocomplete="current-password"></div>
      <button class="primary" style="width:100%;justify-content:center;padding:10px">Sign in</button>
    </form>
    <div id="gbox"></div>
    <p class="small muted" style="margin:18px 0 0;text-align:center">New staff? Use the invitation link from your email.</p>`);
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/login', { method: 'POST', body: formObj(e.target) }); location.hash = ''; boot(); }
    catch (err) { $('#lerr').innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
  };
  mountGoogle($('#gbox'), '#lerr');
}
async function renderForgot() {
  await loadPublic();
  authCard(`<h1>Reset your password</h1><p class="muted" style="margin:4px 0 20px">Enter your email and we'll send you a link to choose a new password.</p>
    <div id="ferr"></div>
    <form id="ff"><div class="field"><label>Email</label><input name="email" type="email" required autocomplete="username"></div>
      <button class="primary" style="width:100%;justify-content:center;padding:10px">Email me a reset link</button></form>
    <p style="margin:16px 0 0;text-align:center"><a href="#/" class="small">← Back to sign in</a></p>`);
  $('#ff').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('button', e.target); btn.disabled = true;
    try {
      const r = await api('/api/auth/forgot', { method: 'POST', body: formObj(e.target) });
      $('#ff').outerHTML = `<div class="alert info">${esc(r.message)}</div>${r.demo_link ? `<a class="btn primary" style="width:100%;justify-content:center" href="${esc(r.demo_link)}">Demo: open the link from the email</a>` : ''}`;
    } catch (err) { btn.disabled = false; $('#ferr').innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
  };
}
// The link in invitation and reset emails lands here: #/invite/TOKEN or #/reset/TOKEN
async function renderSetPassword(token) {
  await loadPublic();
  let t;
  try { t = await api('/api/auth/token/' + encodeURIComponent(token)); }
  catch (err) {
    return authCard(`<h1>Link not valid</h1><div class="alert bad" style="margin-top:14px">${esc(err.message)}</div>
      <p style="text-align:center;margin:14px 0 0"><a href="#/forgot">Send a new reset link</a> · <a href="#/">Sign in</a></p>`);
  }
  const invite = t.kind === 'invite';
  authCard(`<h1>${invite ? `Welcome, ${esc(t.name.split(' ')[0])}` : 'Choose a new password'}</h1>
    <p class="muted" style="margin:4px 0 20px">${invite ? `Set a password for <b>${esc(t.email)}</b>${t.google ? ', or sign in with Google using that address' : ''}.` : `For <b>${esc(t.email)}</b>`}</p>
    <div id="serr"></div>
    <form id="sf">
      <div class="field"><label>New password</label><input name="password" type="password" minlength="8" required autocomplete="new-password" placeholder="At least 8 characters"></div>
      <div class="field"><label>Repeat password</label><input name="again" type="password" minlength="8" required autocomplete="new-password"></div>
      <button class="primary" style="width:100%;justify-content:center;padding:10px">${invite ? 'Set password and sign in' : 'Save new password'}</button>
    </form><div id="gbox2"></div>`);
  $('#sf').onsubmit = async (e) => {
    e.preventDefault();
    const o = formObj(e.target);
    if (o.password !== o.again) return ($('#serr').innerHTML = '<div class="alert bad">The two passwords don\'t match.</div>');
    try { await api('/api/auth/set-password', { method: 'POST', body: { token, password: o.password } }); location.hash = ''; toast(invite ? 'Welcome aboard!' : 'Password updated', 'ok'); boot(); }
    catch (err) { $('#serr').innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
  };
  if (invite) mountGoogle($('#gbox2'), '#serr');
}

// ---------------- router ----------------
const routes = {
  '': viewDashboard, cars: viewCars, car: viewCar, bookings: viewBookings, schedule: viewSchedule,
  customers: viewCustomers, customer: viewCustomer, reports: viewReports, settings: viewSettings,
  tasks: viewTasks, team: viewTeam,
};
async function route() {
  const [name = '', id] = location.hash.replace(/^#\/?/, '').split('/');
  if (name === 'reset' || name === 'invite') return renderSetPassword(id || '');
  if (name === 'forgot') return S.me ? (location.hash = '') : renderForgot();
  if (!S.me) return renderLogin();
  if (!$('#view')) renderShell();
  $$('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.h === name || (name === 'car' && a.dataset.h === 'cars') || (name === 'customer' && a.dataset.h === 'customers')));
  $('#side')?.classList.remove('open');
  const v = $('#view');
  v.innerHTML = '<div class="muted" style="padding:30px">Loading…</div>';
  try { await (routes[name] || viewDashboard)(v, id); }
  catch (e) { if (e.message !== 'Please log in') v.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
  window.scrollTo(0, 0);
  updateTaskBadge();
}
const refresh = () => route();
window.addEventListener('hashchange', () => { $$('.modal-bg').forEach((m) => m.remove()); route(); });

async function boot() {
  const name = location.hash.replace(/^#\/?/, '').split('/')[0];
  if (['reset', 'invite', 'forgot'].includes(name)) { S.me = await api('/api/me').catch(() => null); return route(); }
  S.me = await api('/api/me').catch(() => null);
  if (!S.me) return renderLogin();
  [S.settings, S.regoLinks] = await Promise.all([api('/api/settings'), api('/api/rego-links')]);
  renderShell();
  route();
}
async function updateTaskBadge() {
  const b = $('#taskbadge'); if (!b || !S.me) return;
  try { const n = (await api('/api/tasks?mine=1&status=open')).length; b.textContent = n || ''; b.style.display = n ? '' : 'none'; } catch {}
}

// ---------------- tasks ----------------
const PRIORITY = { high: 'bad', normal: 'grey', low: 'info' };
function dueBadge(t) {
  if (t.status === 'done') return `<span class="pill ok">Done${t.completed_at ? ' ' + fmtD(t.completed_at.slice(0, 10)) : ''}</span>`;
  if (!t.due_date) return '';
  const d = daysUntil(t.due_date);
  return `<span class="pill ${d < 0 ? 'bad' : d === 0 ? 'warn' : d <= 2 ? 'info' : 'grey'}">${d < 0 ? `Overdue ${-d}d` : d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : 'Due ' + fmtD(t.due_date)}</span>`;
}
const initials = (n) => (n || '?').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
function taskRow(t, { manage, showWho = true } = {}) {
  const mine = t.assigned_to === S.me.id;
  const tick = manage || mine;
  return `<div class="task ${t.status === 'done' ? 'done' : ''}" data-task="${t.id}">
    <button class="tick" ${tick ? '' : 'disabled'} data-tick="${t.id}" title="${t.status === 'done' ? 'Mark as not done' : 'Mark as done'}" aria-label="Toggle done">${t.status === 'done' ? '✓' : ''}</button>
    <div class="tbody"><div class="ttitle">${esc(t.title)}</div>
      ${t.details ? `<div class="small muted tdet">${esc(t.details)}</div>` : ''}
      <div class="tmeta">${dueBadge(t)}${t.priority !== 'normal' ? `<span class="pill ${PRIORITY[t.priority]}">${t.priority} priority</span>` : ''}
        ${t.car_id ? `<a href="#/car/${t.car_id}" class="small">${esc(t.car_make)} ${esc(t.car_model)} · ${esc(t.car_rego)}</a>` : ''}
        ${t.created_name ? `<span class="small muted">from ${esc(t.created_name)}</span>` : ''}</div></div>
    ${showWho ? `<div class="who" title="${esc(t.assigned_name || 'Unassigned')}"><span class="av">${t.assigned_name ? esc(initials(t.assigned_name)) : '—'}</span><span class="small">${esc(t.assigned_name || 'Unassigned')}</span></div>` : ''}
  </div>`;
}
function bindTaskRows(root, list, after) {
  $$('[data-tick]', root).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    const t = list.find((x) => x.id == b.dataset.tick);
    try { await api('/api/tasks/' + t.id, { method: 'PUT', body: { status: t.status === 'done' ? 'open' : 'done' } }); toast(t.status === 'done' ? 'Task reopened' : 'Nice — task done', 'ok'); after(); }
    catch (err) { toast(err.message, 'bad'); }
  }));
  $$('[data-task]', root).forEach((r) => (r.onclick = (e) => {
    if (e.target.closest('a,button')) return;
    const t = list.find((x) => x.id == r.dataset.task);
    if (can('tasks')) openTaskForm({ task: t, after });
  }));
}
async function openTaskForm({ task = null, car_id = null, after = refresh } = {}) {
  const [team, cars] = await Promise.all([api('/api/users'), api('/api/cars')]);
  const t = task || { priority: 'normal', car_id };
  const m = modal({ title: task ? 'Edit task' : 'New task', body: `<form id="tf"><div id="terr"></div>
    <div class="field"><label>What needs doing? *</label><input name="title" required maxlength="140" value="${esc(t.title || '')}" placeholder="e.g. Clean and refuel the HiAce"></div>
    <div class="field"><label>Details</label><textarea name="details" placeholder="Anything they need to know">${esc(t.details || '')}</textarea></div>
    <div class="form-grid">
      <div class="field"><label>Assign to</label><select name="assigned_to"><option value="">— Unassigned —</option>
        ${team.filter((u) => u.active).map((u) => `<option value="${u.id}" ${t.assigned_to == u.id ? 'selected' : ''}>${esc(u.name)}${u.id === S.me.id ? ' (me)' : ''} · ${roleLabel(u.role)}</option>`).join('')}</select></div>
      <div class="field"><label>Due date</label><input type="date" name="due_date" value="${esc(t.due_date || '')}"></div>
      <div class="field"><label>Priority</label><select name="priority">${['low', 'normal', 'high'].map((p) => `<option value="${p}" ${t.priority === p ? 'selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}</select></div>
      <div class="field"><label>Car (optional)</label><select name="car_id"><option value="">—</option>${cars.filter((c) => c.status !== 'retired').map((c) => `<option value="${c.id}" ${t.car_id == c.id ? 'selected' : ''}>${esc(c.make)} ${esc(c.model)} · ${esc(c.rego)}</option>`).join('')}</select></div>
    </div>
    <label class="check"><input type="checkbox" name="notify" checked> Email the person when it's assigned or changed</label>
    ${task ? `<p class="small muted" style="margin:12px 0 0">Created by ${esc(task.created_name || '—')} · ${fmtDT(task.created_at.replace(' ', 'T') + 'Z')}</p>` : ''}</form>`,
    foot: `${task ? '<button class="danger ghost" id="del" style="margin-right:auto">Delete</button>' : ''}<button data-close>Cancel</button><button class="primary" id="ok">${task ? 'Save' : 'Create task'}</button>` });
  $('#ok', m.el).onclick = async () => {
    const f = $('#tf', m.el); if (!f.reportValidity()) return;
    const o = formObj(f);
    try {
      const r = await api(task ? '/api/tasks/' + task.id : '/api/tasks', { method: task ? 'PUT' : 'POST', body: o });
      m.close();
      const who = team.find((u) => u.id == o.assigned_to);
      toast((task ? 'Task saved' : 'Task created') + (r.email?.status === 'sent' ? ` · emailed ${who?.name}` : r.email?.status && !['not needed', 'not requested'].includes(r.email.status) ? ` · email ${r.email.status}` : ''), 'ok');
      after();
    } catch (err) { $('#terr', m.el).innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
  };
  $('#del', m.el)?.addEventListener('click', async () => {
    if (!(await confirmBox(`Delete the task “${esc(task.title)}”?`, 'Delete'))) return;
    await api('/api/tasks/' + task.id, { method: 'DELETE' }); m.close(); toast('Task deleted'); after();
  });
}
let TF = { status: 'open', who: '' };
async function viewTasks(v) {
  const manage = can('tasks');
  const team = manage ? await api('/api/users') : [];
  if (!manage) TF.who = 'me';
  v.innerHTML = `<div class="page-head"><div><h1>${manage ? 'Tasks' : 'My tasks'}</h1><div class="sub">${manage ? 'Assign jobs to the team and see what\'s still to do' : 'Jobs assigned to you — tick them off when they\'re done'}</div></div>
    <span class="spacer"></span>${manage ? '<button class="primary" id="nt">+ New task</button>' : ''}</div>
    <div class="row" style="margin-bottom:14px"><div class="seg" id="tst">${[['open', 'To do'], ['done', 'Done'], ['', 'All']].map(([k, l]) => `<button data-s="${k}" class="${TF.status === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${manage ? `<select id="twho" style="width:auto"><option value="">Everyone</option><option value="me" ${TF.who === 'me' ? 'selected' : ''}>Assigned to me</option>
        ${team.filter((u) => u.id !== S.me.id).map((u) => `<option value="${u.id}" ${TF.who == u.id ? 'selected' : ''}>${esc(u.name)}${u.open_tasks ? ` (${u.open_tasks})` : ''}</option>`).join('')}</select>` : ''}</div>
    <div class="card" id="tlist"></div>`;
  const load = async () => {
    const q = new URLSearchParams();
    if (TF.status) q.set('status', TF.status);
    if (TF.who === 'me') q.set('mine', '1'); else if (TF.who) q.set('user', TF.who);
    const list = await api('/api/tasks?' + q);
    $('#tlist').innerHTML = list.length ? list.map((t) => taskRow(t, { manage, showWho: manage })).join('')
      : `<div class="empty">${TF.status === 'open' ? 'Nothing to do — all caught up. ✓' : 'No tasks here.'}</div>`;
    bindTaskRows($('#tlist'), list, () => { load(); updateTaskBadge(); });
  };
  $$('#tst button').forEach((b) => (b.onclick = () => { TF.status = b.dataset.s; $$('#tst button').forEach((x) => x.classList.toggle('on', x === b)); load(); }));
  $('#twho')?.addEventListener('change', (e) => { TF.who = e.target.value; load(); });
  $('#nt')?.addEventListener('click', () => openTaskForm({ after: () => { load(); updateTaskBadge(); } }));
  load();
}
async function dashboardTasks(el) {
  const manage = can('tasks');
  const [mine, all] = await Promise.all([api('/api/tasks?mine=1&status=open'), manage ? api('/api/tasks?status=open') : Promise.resolve([])]);
  const overdue = all.filter((t) => t.due_date && daysUntil(t.due_date) < 0).length;
  if (!mine.length && !manage) { el.remove(); return; }
  el.innerHTML = `<div class="card-head"><h2>My tasks</h2><span class="muted small">${mine.length} to do</span><span class="spacer"></span>
      ${manage ? `<span class="small muted">Team: ${all.length} open${overdue ? ` · <b style="color:var(--bad)">${overdue} overdue</b>` : ''}</span><button class="sm" id="dnt">+ Task</button>` : ''}<a class="btn sm" href="#/tasks">All tasks</a></div>
    ${mine.length ? mine.slice(0, 5).map((t) => taskRow(t, { manage, showWho: false })).join('') : '<div class="empty">Nothing assigned to you. ✓</div>'}`;
  bindTaskRows(el, mine, () => { refresh(); });
  $('#dnt', el)?.addEventListener('click', () => openTaskForm({}));
}

// ---------------- team (admin) ----------------
async function viewTeam(v) {
  if (!isAdmin()) { v.innerHTML = '<div class="alert bad">Only admins can manage the team.</div>'; return; }
  const [users, P] = await Promise.all([api('/api/users'), api('/api/permissions')]);
  const status = (u) => (!u.active ? '<span class="pill grey">Disabled</span>' : u.pending ? '<span class="pill warn">Invite sent</span>' : '<span class="pill ok">Active</span>');
  v.innerHTML = `<div class="page-head"><div><h1>Team</h1><div class="sub">Invite staff, choose what each person can do, and see their tasks</div></div><span class="spacer"></span><button class="primary" id="inv">+ Invite staff</button></div>
    <div class="team">${users.map((u) => `<div class="card member ${u.active ? '' : 'off'}">
      <div class="row" style="flex-wrap:nowrap;align-items:flex-start"><span class="av lg">${esc(initials(u.name))}</span>
        <div style="flex:1;min-width:0"><div class="mname">${esc(u.name)}${u.id === S.me.id ? ' <span class="muted small">(you)</span>' : ''}</div>
          <div class="small muted" style="overflow:hidden;text-overflow:ellipsis">${esc(u.email)}</div>
          <div class="row" style="gap:6px;margin-top:8px"><span class="pill ${u.role === 'owner' ? 'info' : 'grey'}">${roleLabel(u.role)}</span>${status(u)}${u.google ? '<span class="pill grey">Google</span>' : ''}</div></div>
        <button class="sm" data-edit="${u.id}">Edit</button></div>
      <div class="perms">${u.role === 'owner' ? '<span class="perm on">Full access — everything, including team &amp; settings</span>'
        : Object.entries(P.list).map(([k, l]) => `<span class="perm ${u.permissions.includes(k) ? 'on' : ''}">${u.permissions.includes(k) ? '✓' : '–'} ${esc(l)}</span>`).join('')}</div>
      <div class="row small muted" style="margin-top:12px;border-top:1px solid var(--line);padding-top:10px">
        <span>${u.open_tasks ? `<a href="#/tasks" data-who="${u.id}">${u.open_tasks} open task${u.open_tasks > 1 ? 's' : ''}</a>` : 'No open tasks'}</span><span class="spacer"></span>
        <span>${u.last_login ? 'Last signed in ' + fmtD(u.last_login.slice(0, 10)) : 'Never signed in'}</span></div>
      ${u.active && u.id !== S.me.id ? `<div class="row" style="margin-top:10px;gap:6px">${u.pending ? `<button class="sm" data-invite="${u.id}">Resend invite</button>` : ''}<button class="sm ghost" data-reset="${u.id}">Send password reset</button><button class="sm ghost" data-task-for="${u.id}">+ Assign task</button></div>` : ''}
    </div>`).join('')}</div>`;
  $('#inv').onclick = () => openMemberForm(null, P);
  $$('[data-edit]', v).forEach((b) => (b.onclick = () => openMemberForm(users.find((u) => u.id == b.dataset.edit), P)));
  $$('[data-who]', v).forEach((a) => (a.onclick = () => { TF = { status: 'open', who: a.dataset.who }; }));
  $$('[data-invite]', v).forEach((b) => (b.onclick = async () => { const r = await api(`/api/users/${b.dataset.invite}/invite`, { method: 'POST' }); toast(r.status === 'sent' ? 'Invitation emailed' : `Invite not sent: ${r.error}`, r.status === 'sent' ? 'ok' : 'bad'); }));
  $$('[data-reset]', v).forEach((b) => (b.onclick = async () => { const r = await api(`/api/users/${b.dataset.reset}/reset`, { method: 'POST' }); toast(r.status === 'sent' ? 'Reset link emailed' : `Not sent: ${r.error}`, r.status === 'sent' ? 'ok' : 'bad'); }));
  $$('[data-task-for]', v).forEach((b) => (b.onclick = () => openTaskForm({ task: null, after: refresh }).then(() => { const s = $('select[name=assigned_to]'); if (s) s.value = b.dataset.taskFor; })));
}
function openMemberForm(u, P) {
  const isNew = !u;
  const perms = u ? u.permissions : P.default_staff;
  const m = modal({ title: isNew ? 'Invite a staff member' : `Edit ${esc(u.name)}`, body: `<form id="mf"><div id="merr"></div>
    <div class="form-grid"><div class="field"><label>Full name *</label><input name="name" required value="${esc(u?.name || '')}"></div>
      <div class="field"><label>Email *</label><input name="email" type="email" required value="${esc(u?.email || '')}" placeholder="their Gmail or work email"></div></div>
    <div class="field"><label>Role</label><div class="seg" id="role">
      <button type="button" data-r="agent" class="${u?.role !== 'owner' ? 'on' : ''}">Staff</button><button type="button" data-r="owner" class="${u?.role === 'owner' ? 'on' : ''}">Admin</button></div>
      <div class="small muted" style="margin-top:6px" id="rolehelp"></div></div>
    <fieldset id="pbox"><legend>What can they do?</legend>
      <p class="small muted" style="margin:0 0 10px">Everyone can view the fleet, bookings, schedule and their own tasks.</p>
      ${Object.entries(P.list).map(([k, l]) => `<label class="check" style="margin-bottom:10px"><input type="checkbox" name="perm_${k}" ${perms.includes(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}
    </fieldset>
    ${isNew ? `<label class="check"><input type="checkbox" name="invite" checked> Email them an invitation to set a password${PUB.google_client_id ? ' or sign in with Google' : ''}</label>`
      : `<label class="check"><input type="checkbox" name="active" ${u.active ? 'checked' : ''} ${u.id === S.me.id ? 'disabled' : ''}> Active — can sign in</label>
         <p class="small muted" style="margin:10px 0 0">If you change their role or access, they'll get an email listing what they can now do.</p>`}
  </form>`, foot: `<button data-close>Cancel</button><button class="primary" id="ok">${isNew ? 'Send invitation' : 'Save'}</button>` });
  let role = u?.role || 'agent';
  const sync = () => {
    $('#pbox', m.el).style.display = role === 'owner' ? 'none' : '';
    $('#rolehelp', m.el).textContent = role === 'owner' ? 'Admins can do everything, including managing the team and settings.' : 'Staff can only do what you tick below.';
    $$('#role button', m.el).forEach((b) => b.classList.toggle('on', b.dataset.r === role));
  };
  $$('#role button', m.el).forEach((b) => (b.onclick = () => { if (u?.id === S.me.id) return toast("You can't change your own role", 'bad'); role = b.dataset.r; sync(); }));
  sync();
  $('#ok', m.el).onclick = async () => {
    const f = $('#mf', m.el); if (!f.reportValidity()) return;
    const o = formObj(f);
    const body = { name: o.name, email: o.email, role, permissions: Object.keys(P.list).filter((k) => o['perm_' + k]) };
    if (isNew) body.invite = o.invite; else if (u.id !== S.me.id) body.active = o.active;
    try {
      const r = await api(isNew ? '/api/users' : '/api/users/' + u.id, { method: isNew ? 'POST' : 'PUT', body });
      m.close();
      const st = r.email?.status;
      toast(isNew ? (st === 'sent' ? `Invitation emailed to ${o.email}` : st === 'not requested' ? 'Staff member added' : `Added — invite email ${st}: ${r.email.error || ''}`)
        : st === 'sent' ? `Saved · ${o.name} was emailed about the change` : 'Saved', st && !['sent', 'not requested', 'not needed'].includes(st) ? '' : 'ok');
      refresh();
    } catch (err) { $('#merr', m.el).innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
  };
}

// ---------------- dashboard ----------------
async function viewDashboard(v) {
  const d = await api('/api/dashboard');
  const own = can('reports');
  const bkRow = (b, when) => `<tr class="click" data-bk="${b.id}"><td><b>${fmtDT(b[when])}</b></td><td>${esc(b.customer_name)}<div class="small muted">${esc(b.customer_phone || '')}</div></td><td>${esc(b.make)} ${esc(b.model)} ${plate(b)}</td></tr>`;
  v.innerHTML = `
  <div class="page-head"><div><h1>Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${esc(S.me.name.split(' ')[0])}</h1>
    <div class="sub">${new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
    <span class="spacer"></span>${can('fleet') ? `<button id="addcar">+ Add car</button>` : ''}${can('bookings') ? `<button class="primary" id="newbk">+ New booking</button>` : ''}</div>
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card kpi"><div class="l">Fleet</div><div class="v">${d.cars_total}</div><div class="s">${d.on_hire} on hire now · ${d.cars_maintenance} in maintenance</div></div>
    <div class="card kpi"><div class="l">Bookings this month</div><div class="v">${d.month_bookings}</div><div class="s">${d.customers} customers on file</div></div>
    ${own ? `<div class="card kpi"><div class="l">Income this month</div><div class="v">${money0(d.month_income)}</div><div class="s">${money0(d.outstanding)} still owing (all bookings)</div></div>
    <div class="card kpi ${d.total_income - d.total_expenses < 0 ? 'neg' : ''}"><div class="l">All-time net</div><div class="v">${money0(d.total_income - d.total_expenses)}</div><div class="s">${money0(d.total_income)} income − ${money0(d.total_expenses)} costs</div></div>`
    : `<div class="card kpi"><div class="l">Pick-ups next 7 days</div><div class="v">${d.pickups.length}</div></div><div class="card kpi"><div class="l">Returns next 7 days</div><div class="v">${d.returns.length}</div></div>`}
  </div>
  <div class="card" style="margin-bottom:16px">
    <div class="card-head"><h2>Rego &amp; insurance due (next ${esc(S.settings.reminder_days)} days)</h2><span class="spacer"></span>
      ${isAdmin() ? `<button class="sm" id="runrem">Send reminder email now</button>` : ''}</div>
    ${d.due.length ? `<table class="t"><tr><th>Vehicle</th><th>What</th><th>Expiry</th><th>Status</th><th></th></tr>
      ${d.due.map((i) => `<tr><td><a href="#/car/${i.car_id}">${esc(i.make)} ${esc(i.model)}</a> ${plate(i)}</td><td>${i.kind === 'rego' ? 'Registration' : 'Insurance' + (i.insurer ? ` · ${esc(i.insurer)}` : '')}</td>
        <td>${fmtD(i.expiry)}</td><td>${expBadge(i.expiry, true)}</td><td class="right">${i.kind === 'rego' ? `<a class="btn sm" target="_blank" rel="noopener" href="${S.regoLinks[i.state]}">Check ${esc(i.state)} rego ↗</a>` : ''}
        ${can('fleet') ? `<button class="sm" data-renew="${i.car_id}" data-kind="${i.kind}">Record renewal</button>` : ''}</td></tr>`).join('')}</table>`
      : `<div class="empty">All registrations and insurance policies are current. 👍</div>`}
  </div>
  <div class="card" id="dtasks" style="margin-bottom:16px"></div>
  <div class="grid g2">
    <div class="card"><div class="card-head"><h2>Pick-ups · next 7 days</h2></div>${d.pickups.length ? `<table class="t">${d.pickups.map((b) => bkRow(b, 'start_at')).join('')}</table>` : '<div class="empty">No pick-ups scheduled</div>'}</div>
    <div class="card"><div class="card-head"><h2>Returns · next 7 days</h2></div>${d.returns.length ? `<table class="t">${d.returns.map((b) => bkRow(b, 'end_at')).join('')}</table>` : '<div class="empty">No returns scheduled</div>'}</div>
  </div>`;
  $('#newbk')?.addEventListener('click', () => openBookingForm({}));
  dashboardTasks($('#dtasks'));
  $('#addcar')?.addEventListener('click', () => openCarForm());
  $('#runrem')?.addEventListener('click', runReminderNow);
  $$('[data-bk]', v).forEach((r) => (r.onclick = () => openBookingDetail(r.dataset.bk)));
  $$('[data-renew]', v).forEach((b) => (b.onclick = async () => openRenew(await api('/api/cars/' + b.dataset.renew), b.dataset.kind)));
}
async function runReminderNow() {
  const r = await api('/api/reminders/run', { method: 'POST', body: { force: true } });
  if (!r.sent) toast(r.message || 'Nothing due');
  else if (r.status === 'sent') toast(`Reminder for ${r.sent} item(s) emailed to ${r.to}`, 'ok');
  else toast(`Reminder not sent: ${r.error}. It's saved in Settings → Email log.`, 'bad');
}

// ---------------- fleet ----------------
async function viewCars(v) {
  const cars = await api('/api/cars');
  const own = can('reports'), costs = can('costs');
  v.innerHTML = `<div class="page-head"><div><h1>Fleet</h1><div class="sub">${cars.filter((c) => c.status !== 'retired').length} active vehicles</div></div><span class="spacer"></span>
    <input class="search" id="q" placeholder="Search make, model or rego…">${can('fleet') ? `<button class="primary" id="add">+ Add car</button>` : ''}</div>
    <div class="fleet" id="list"></div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    const list = cars.filter((c) => `${c.make} ${c.model} ${c.rego} ${c.colour}`.toLowerCase().includes(q));
    $('#list').innerHTML = list.length ? list.map((c) => `
      <div class="card car-card" data-id="${c.id}">
        ${carPhoto(c, `<span class="st">${c.on_hire_booking_id ? '<span class="pill warn">On hire</span>' : statusPill(c.status)}</span>`)}
        <div class="body">
          <div class="row"><div class="title">${esc(c.year || '')} ${esc(c.make)} ${esc(c.model)}</div><span class="spacer"></span>${plate(c)}</div>
          <div class="small muted">${[c.colour, c.transmission, c.seats && c.seats + ' seats'].filter(Boolean).map(esc).join(' · ')} · <b style="color:var(--ink)">${money0(c.daily_rate)}</b>/day</div>
          <div class="badges"><span class="small muted">Rego</span>${expBadge(c.rego_expiry, true)}<span class="small muted" style="margin-left:4px">Insurance</span>${expBadge(c.insurance_expiry, true)}</div>
          <div class="stats3"><div><b>${c.bookings_count}</b>bookings</div><div><b>${own ? money0(c.income) : c.customers_count}</b>${own ? 'income' : 'customers'}</div><div><b>${costs ? money0(c.expenses) : c.next_booking_at ? fmtD(c.next_booking_at.slice(0, 10)) : '—'}</b>${costs ? 'running costs' : 'next booking'}</div></div>
        </div></div>`).join('') : `<div class="card empty" style="grid-column:1/-1">${cars.length ? 'No cars match your search.' : 'No cars yet. Click <b>+ Add car</b> to add your first vehicle.'}</div>`;
    $$('.car-card').forEach((c) => (c.onclick = () => (location.hash = '#/car/' + c.dataset.id)));
  };
  $('#q').oninput = draw; draw();
  $('#add')?.addEventListener('click', () => openCarForm());
}

function openCarForm(car = null) {
  const c = car || { state: 'TAS', status: 'available' };
  const opt = (arr, val) => arr.map((x) => `<option ${x === val ? 'selected' : ''}>${x}</option>`).join('');
  const f = (name, label, type = 'text', extra = '') => `<div class="field"><label>${label}</label><input name="${name}" type="${type}" value="${esc(c[name] ?? '')}" ${extra}></div>`;
  const m = modal({ title: car ? `Edit ${esc(c.make)} ${esc(c.model)}` : 'Add car', size: 'wide', body: `<form id="cf"><div id="cerr"></div>
    <fieldset><legend>Vehicle</legend><div class="form-grid three">
      ${f('make', 'Make *', 'text', 'required placeholder="Toyota"')}${f('model', 'Model *', 'text', 'required placeholder="Corolla Ascent"')}${f('year', 'Year', 'number', 'min="1950" max="2100"')}
      ${f('rego', 'Rego / plate *', 'text', 'required style="text-transform:uppercase"')}
      <div class="field"><label>State registered *</label><select name="state">${opt(STATES, c.state)}</select></div>
      ${f('colour', 'Colour')}${f('vin', 'VIN')}
      <div class="field"><label>Transmission</label><select name="transmission"><option value=""></option>${opt(['Automatic', 'Manual'], c.transmission)}</select></div>
      <div class="field"><label>Fuel</label><select name="fuel"><option value=""></option>${opt(['Petrol', 'Diesel', 'Hybrid', 'Electric', 'LPG'], c.fuel)}</select></div>
      ${f('seats', 'Seats', 'number', 'min="1" max="20"')}${f('odometer', 'Odometer (km)', 'number', 'min="0"')}
      <div class="field"><label>Status</label><select name="status">${['available', 'maintenance', 'retired'].map((s) => `<option value="${s}" ${s === c.status ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></div>
    </div></fieldset>
    <div class="grid g2" style="gap:14px">
      <fieldset style="margin:0"><legend>Registration</legend><div class="form-grid">${f('rego_expiry', 'Rego expiry date', 'date')}${f('rego_fee', 'Rego fee ($ per renewal)', 'number', 'step="0.01" min="0"')}</div></fieldset>
      <fieldset style="margin:0"><legend>Rental pricing</legend><div class="form-grid">${f('daily_rate', 'Daily rate ($) *', 'number', 'step="0.01" min="0" required')}${f('bond', 'Bond ($)', 'number', 'step="0.01" min="0"')}</div></fieldset>
    </div>
    <fieldset style="margin-top:14px"><legend>Insurance</legend><div class="form-grid three">
      ${f('insurer', 'Insurer', 'text', 'placeholder="e.g. RACT, NRMA, Allianz"')}${f('policy_no', 'Policy number')}
      <div class="field"><label>Cover type</label><select name="insurance_type"><option value=""></option>${opt(['Comprehensive', 'Third party fire & theft', 'Third party property', 'Rental fleet policy'], c.insurance_type)}</select></div>
      ${f('insurance_expiry', 'Insurance due / expiry', 'date')}${f('insurance_premium', 'Premium ($ per year)', 'number', 'step="0.01" min="0"')}
    </div></fieldset>
    <div class="form-grid">
      <div class="field"><label>Photo</label><input type="file" name="photo" accept="image/*" id="pf"><div id="pprev" style="margin-top:8px">${c.photo ? `<img src="${esc(c.photo)}" style="max-height:90px;border-radius:8px">` : ''}</div></div>
      <div class="field"><label>Notes</label><textarea name="notes">${esc(c.notes || '')}</textarea></div>
    </div>
    ${!car ? `<label class="check"><input type="checkbox" name="log_costs" checked> Also record the rego fee and insurance premium as running costs for this car</label>` : ''}
  </form>`, foot: `<button data-close>Cancel</button><button class="primary" id="save">${car ? 'Save changes' : 'Add car'}</button>` });
  $('#pf', m.el).onchange = (e) => { const fl = e.target.files[0]; if (fl) $('#pprev', m.el).innerHTML = `<img src="${URL.createObjectURL(fl)}" style="max-height:90px;border-radius:8px">`; };
  $('#save', m.el).onclick = async () => {
    const form = $('#cf', m.el);
    if (!form.reportValidity()) return;
    const data = formObj(form);
    try {
      let id = car?.id;
      if (car) await api('/api/cars/' + id, { method: 'PUT', body: data });
      else id = (await api('/api/cars', { method: 'POST', body: data })).id;
      const file = $('#pf', m.el).files[0];
      if (file) { const fd = new FormData(); fd.append('photo', file); await api(`/api/cars/${id}/photo`, { method: 'POST', body: fd }); }
      if (!car && data.log_costs) {
        if (Number(data.rego_fee) > 0) await api(`/api/cars/${id}/expenses`, { method: 'POST', body: { type: 'Registration', amount: data.rego_fee, date: today(), description: 'Registration' + (data.rego_expiry ? ' to ' + data.rego_expiry : '') } });
        if (Number(data.insurance_premium) > 0) await api(`/api/cars/${id}/expenses`, { method: 'POST', body: { type: 'Insurance', amount: data.insurance_premium, date: today(), description: [data.insurer, data.policy_no].filter(Boolean).join(' · ') || 'Insurance premium' } });
      }
      m.close(); toast(car ? 'Car updated' : 'Car added', 'ok');
      if (car) refresh(); else location.hash = '#/car/' + id;
    } catch (e) { $('#cerr', m.el).innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; m.el.scrollTo(0, 0); }
  };
}

async function viewCar(v, id) {
  const c = await api('/api/cars/' + id);
  const own = can('reports'), costs = can('costs'), fleet = can('fleet');
  const net = c.income - (c.expenses || 0);
  const maxType = Math.max(1, ...c.expense_by_type.map((x) => x.total));
  v.innerHTML = `
  <div class="page-head"><div><a href="#/cars" class="small">← Fleet</a><h1 style="margin-top:4px">${esc(c.year || '')} ${esc(c.make)} ${esc(c.model)} ${plate(c)}</h1>
    <div class="sub">${c.on_hire_booking_id ? '<span class="pill warn">On hire now</span>' : statusPill(c.status)} ${c.next_booking_at ? `· Next booking ${fmtDT(c.next_booking_at)}` : ''}</div></div>
    <span class="spacer"></span>${can('tasks') ? `<button id="addtask">+ Task</button>` : ''}${fleet ? `<button id="edit">Edit</button>` : ''}${isAdmin() ? `<button class="danger" id="del">Delete</button>` : ''}
    ${c.status === 'available' && can('bookings') ? `<button class="primary" id="book">+ Book this car</button>` : ''}</div>
  <div class="hero">${carPhoto(c)}
    <div class="card pad"><div class="facts">
      ${[['Rego', `${c.rego} (${c.state})`], ['VIN', c.vin], ['Colour', c.colour], ['Transmission', c.transmission], ['Fuel', c.fuel], ['Seats', c.seats],
        ['Odometer', c.odometer ? Number(c.odometer).toLocaleString() + ' km' : ''], ['Daily rate', money(c.daily_rate)], ['Bond', money(c.bond)]]
        .map(([l, x]) => `<div><span>${l}</span><b>${esc(x || '—')}</b></div>`).join('')}
      </div>${c.notes ? `<p class="small" style="margin:14px 0 0;white-space:pre-wrap">${esc(c.notes)}</p>` : ''}</div>
  </div>
  <div class="grid g2" style="margin-bottom:16px">
    <div class="exp-box ${expClass(c.rego_expiry)}"><h3>Registration · ${esc(c.state)}</h3>
      <div class="big">${c.rego_expiry ? 'Expires ' + fmtD(c.rego_expiry) : 'No expiry date set'}</div><div>${expBadge(c.rego_expiry)} ${c.rego_fee ? `<span class="small muted">· Fee ${money(c.rego_fee)}</span>` : ''}</div>
      <div class="row" style="margin-top:12px"><a class="btn sm" target="_blank" rel="noopener" href="${esc(c.rego_link)}">Check rego on ${esc(c.state)} government site ↗</a>
        <button class="sm ghost" id="cp">Copy plate</button>${fleet ? `<span class="spacer"></span><button class="sm" data-renew="rego">Record renewal</button>` : ''}</div></div>
    <div class="exp-box ${expClass(c.insurance_expiry)}"><h3>Insurance</h3>
      <div class="big">${esc(c.insurer || 'No insurer recorded')}</div>
      <div class="small">${[c.insurance_type, c.policy_no && 'Policy ' + c.policy_no, c.insurance_premium && money(c.insurance_premium) + '/yr'].filter(Boolean).map(esc).join(' · ') || '&nbsp;'}</div>
      <div style="margin-top:6px">${c.insurance_expiry ? `Due ${fmtD(c.insurance_expiry)} ` : ''}${expBadge(c.insurance_expiry, true)}</div>
      ${fleet ? `<div class="row" style="margin-top:12px"><span class="spacer"></span><button class="sm" data-renew="insurance">Record renewal</button></div>` : ''}</div>
  </div>
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card kpi"><div class="l">Times booked</div><div class="v">${c.bookings_count}</div><div class="s">by ${c.customers_count} different customer${c.customers_count === 1 ? '' : 's'}</div></div>
    ${own ? `<div class="card kpi"><div class="l">Total income</div><div class="v">${money0(c.income)}</div><div class="s">excl. cancelled bookings</div></div>` : ''}
    ${costs ? `<div class="card kpi"><div class="l">Cost to run</div><div class="v">${money0(c.expenses)}</div><div class="s">service, rego, insurance…</div></div>` : ''}
    ${own && costs ? `<div class="card kpi ${net < 0 ? 'neg' : ''}"><div class="l">Net profit</div><div class="v">${money0(net)}</div><div class="s">income − running costs</div></div>` : ''}
  </div>
  ${costs ? `<div class="card" style="margin-bottom:16px"><div class="card-head"><h2>Running costs</h2><span class="muted">${money(c.expenses)} total</span><span class="spacer"></span><button class="sm primary" id="addexp">+ Add cost</button></div>
    <div class="card-body" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:24px">
      <div class="bar-list">${c.expense_by_type.length ? c.expense_by_type.map((x) => `<div><span>${esc(x.type)}</span><span class="b"><i style="width:${(x.total / maxType) * 100}%"></i></span><b class="right num">${money0(x.total)}</b></div>`).join('') : '<p class="muted">No costs recorded yet.</p>'}</div>
      <div style="max-height:300px;overflow:auto">${c.expense_items.length ? `<table class="t"><tr><th>Date</th><th>Type</th><th>Details</th><th class="right">Amount</th><th></th></tr>
        ${c.expense_items.map((e) => `<tr><td>${fmtD(e.date)}</td><td>${esc(e.type)}</td><td class="small">${esc(e.description || '')}</td><td class="right num">${money(e.amount)}</td>
          <td class="right"><button class="sm ghost" data-ee="${e.id}">Edit</button></td></tr>`).join('')}</table>` : ''}</div>
    </div></div>` : ''}
  <div class="grid" style="grid-template-columns:minmax(0,2.2fr) minmax(0,1fr)">
    <div class="card"><div class="card-head"><h2>Booking history</h2></div>
      ${c.bookings.length ? `<div style="overflow-x:auto"><table class="t"><tr><th>Ref</th><th>Customer</th><th>Dates</th><th class="right">Days</th>${own ? '<th class="right">Total</th>' : ''}<th>Status</th><th class="hide-m">Booked by</th></tr>
        ${c.bookings.map((b) => `<tr class="click" data-bk="${b.id}"><td style="white-space:nowrap">${esc(b.ref)}</td><td>${esc(b.customer_name)}</td><td class="small">${fmtDT(b.start_at)}<br>→ ${fmtDT(b.end_at)}</td>
        <td class="right">${b.days}</td>${own ? `<td class="right num">${money(b.total)}</td>` : ''}<td>${statusPill(b.status)}</td><td class="small hide-m">${esc(b.booked_by_name || '')}<div class="muted">${roleLabel(b.booked_by_role)}</div></td></tr>`).join('')}</table></div>`
      : '<div class="empty">This car has not been booked yet.</div>'}</div>
    <div class="card"><div class="card-head"><h2>Repeat customers</h2></div>
      ${c.top_customers.length ? `<table class="t">${c.top_customers.map((x) => `<tr><td><a href="#/customer/${x.id}">${esc(x.name)}</a></td><td class="right">${x.n}×</td>${own ? `<td class="right num">${money0(x.spent)}</td>` : ''}</tr>`).join('')}</table>` : '<div class="empty">—</div>'}</div>
  </div>`;
  $('#cp').onclick = () => { navigator.clipboard?.writeText(c.rego); toast('Plate ' + c.rego + ' copied — paste it on the rego check site'); };
  $('#book')?.addEventListener('click', () => openBookingForm({ car_id: c.id }));
  $('#addtask')?.addEventListener('click', () => openTaskForm({ car_id: c.id }));
  $('#edit')?.addEventListener('click', () => openCarForm(c));
  $('#del')?.addEventListener('click', async () => {
    if (!(await confirmBox(`Delete <b>${esc(c.make)} ${esc(c.model)} (${esc(c.rego)})</b> and all its cost records? This can't be undone.`, 'Delete car'))) return;
    try { await api('/api/cars/' + c.id, { method: 'DELETE' }); toast('Car deleted', 'ok'); location.hash = '#/cars'; } catch (e) { toast(e.message, 'bad'); }
  });
  $$('[data-renew]', v).forEach((b) => (b.onclick = () => openRenew(c, b.dataset.renew)));
  $('#addexp')?.addEventListener('click', () => openExpense(c));
  $$('[data-ee]', v).forEach((b) => (b.onclick = () => openExpense(c, c.expense_items.find((e) => e.id == b.dataset.ee))));
  $$('[data-bk]', v).forEach((r) => (r.onclick = () => openBookingDetail(r.dataset.bk)));
}

function openRenew(c, kind) {
  const isRego = kind === 'rego';
  const cur = isRego ? c.rego_expiry : c.insurance_expiry;
  const m = modal({ title: `Record ${isRego ? 'registration' : 'insurance'} renewal — ${esc(c.rego)}`, size: 'narrow', body: `<form id="rf"><div id="rerr"></div>
    <p class="small muted" style="margin-top:0">Current expiry: <b>${fmtD(cur)}</b>. Saving updates the expiry date and adds the cost to this car's running costs.</p>
    <div class="field"><label>New expiry date *</label><input type="date" name="new_expiry" required value="${addYears(cur && daysUntil(cur) > -90 ? cur : today(), 1)}"></div>
    <div class="field"><label>Amount paid ($)</label><input type="number" step="0.01" min="0" name="amount" value="${(isRego ? c.rego_fee : c.insurance_premium) ?? ''}"></div>
    <div class="field"><label>Paid on</label><input type="date" name="paid_on" value="${today()}"></div>
    ${!isRego ? `<div class="form-grid"><div class="field"><label>Insurer</label><input name="insurer" value="${esc(c.insurer || '')}"></div><div class="field"><label>Policy no.</label><input name="policy_no" value="${esc(c.policy_no || '')}"></div></div>` : ''}
  </form>`, foot: `<button data-close>Cancel</button><button class="primary" id="ok">Save renewal</button>` });
  $('#ok', m.el).onclick = async () => {
    const f = $('#rf', m.el); if (!f.reportValidity()) return;
    try { await api(`/api/cars/${c.id}/renew`, { method: 'POST', body: { ...formObj(f), kind } }); m.close(); toast('Renewal saved', 'ok'); refresh(); }
    catch (e) { $('#rerr', m.el).innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
  };
}
function openExpense(c, e = null) {
  const m = modal({ title: e ? 'Edit cost' : `Add running cost — ${esc(c.make)} ${esc(c.model)}`, size: 'narrow', body: `<form id="ef"><div id="eerr"></div>
    <div class="form-grid"><div class="field"><label>Type *</label><select name="type">${EXPENSE_TYPES.map((t) => `<option ${e?.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="field"><label>Amount ($) *</label><input type="number" step="0.01" min="0.01" name="amount" required value="${e?.amount ?? ''}"></div></div>
    <div class="field"><label>Date *</label><input type="date" name="date" required value="${e?.date || today()}"></div>
    <div class="field"><label>Details</label><input name="description" placeholder="e.g. 60,000 km logbook service" value="${esc(e?.description || '')}"></div></form>`,
    foot: `${e ? '<button class="danger" id="del" style="margin-right:auto">Delete</button>' : ''}<button data-close>Cancel</button><button class="primary" id="ok">Save</button>` });
  $('#ok', m.el).onclick = async () => {
    const f = $('#ef', m.el); if (!f.reportValidity()) return;
    try {
      if (e) await api('/api/expenses/' + e.id, { method: 'PUT', body: formObj(f) });
      else await api(`/api/cars/${c.id}/expenses`, { method: 'POST', body: formObj(f) });
      m.close(); toast('Saved', 'ok'); refresh();
    } catch (err) { $('#eerr', m.el).innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
  };
  $('#del', m.el)?.addEventListener('click', async () => { await api('/api/expenses/' + e.id, { method: 'DELETE' }); m.close(); toast('Cost deleted'); refresh(); });
}

// ---------------- bookings ----------------
async function viewBookings(v) {
  v.innerHTML = `<div class="page-head"><div><h1>Bookings</h1><div class="sub">Every booking shows who made it — admin or staff</div></div><span class="spacer"></span>${can('bookings') ? '<button class="primary" id="nb">+ New booking</button>' : ''}</div>
    <div class="row" style="margin-bottom:14px"><div class="seg" id="when"><button data-w="upcoming" class="on">Upcoming &amp; current</button><button data-w="past">Past</button><button data-w="all">All</button></div>
    <select id="st" style="width:auto"><option value="">Any status</option><option value="confirmed">Confirmed</option><option value="active">On hire</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
    <input id="q" class="search" placeholder="Search customer, ref or rego…"></div>
    <div class="card" id="list"></div>`;
  let when = 'upcoming';
  const load = async () => {
    const p = new URLSearchParams();
    if ($('#st').value) p.set('status', $('#st').value);
    if ($('#q').value) p.set('q', $('#q').value);
    if (when === 'upcoming') p.set('from', localDT(new Date()));
    if (when === 'past') p.set('to', addDays(today(), -1));
    let rows = await api('/api/bookings?' + p);
    if (when === 'upcoming') rows = rows.reverse();
    if (when === 'past') rows = rows.filter((b) => b.end_at < localDT(new Date()));
    $('#list').innerHTML = rows.length ? `<div style="overflow-x:auto"><table class="t"><tr><th>Ref</th><th>Car</th><th>Customer</th><th>Pick-up</th><th>Return</th><th class="right">Days</th><th class="right">Total</th><th>Payment</th><th>Status</th><th class="hide-m">Booked by</th></tr>
      ${rows.map((b) => `<tr class="click" data-bk="${b.id}"><td><b>${esc(b.ref)}</b></td><td>${esc(b.make)} ${esc(b.model)}<br>${plate(b)}</td><td>${esc(b.customer_name)}<div class="small muted">${esc(b.customer_phone || '')}</div></td>
        <td class="small">${fmtDT(b.start_at)}</td><td class="small">${fmtDT(b.end_at)}</td><td class="right">${b.days}</td><td class="right num">${money(b.total)}</td><td>${payPill(b.payment_status)}</td><td>${statusPill(b.status)}</td>
        <td class="small hide-m">${esc(b.booked_by_name || '')}<div class="muted">${roleLabel(b.booked_by_role)}</div></td></tr>`).join('')}</table></div>`
      : '<div class="empty">No bookings found.</div>';
    $$('[data-bk]', v).forEach((r) => (r.onclick = () => openBookingDetail(r.dataset.bk)));
  };
  $$('#when button').forEach((b) => (b.onclick = () => { when = b.dataset.w; $$('#when button').forEach((x) => x.classList.toggle('on', x === b)); load(); }));
  $('#st').onchange = load;
  let t; $('#q').oninput = () => { clearTimeout(t); t = setTimeout(load, 250); };
  $('#nb')?.addEventListener('click', () => openBookingForm({}));
  load();
}

async function openBookingForm({ booking = null, car_id = null, start = null, customer_id = null }) {
  const b = booking;
  const customers = await api('/api/customers');
  const tm = new Date(); tm.setDate(tm.getDate() + 1); tm.setHours(10, 0, 0, 0);
  let st = b?.start_at || start || localDT(tm);
  const e0 = new Date(st); e0.setDate(e0.getDate() + 3);
  let en = b?.end_at || localDT(e0);
  let selCar = b?.car_id || car_id || null;
  let rateTouched = !!b;
  const m = modal({ title: b ? `Edit booking ${esc(b.ref)}` : 'New booking', size: 'wide', body: `<form id="bf" autocomplete="off"><div id="berr"></div>
    <div class="form-grid"><div class="field"><label>Pick-up date &amp; time *</label><input type="datetime-local" name="start_at" value="${st}" required></div>
    <div class="field"><label>Return date &amp; time *</label><input type="datetime-local" name="end_at" value="${en}" required></div></div>
    <label>Car * <span class="muted" style="font-weight:400">— cars already booked for these dates are blocked</span></label><div class="car-pick" id="cars"><div class="muted">Checking availability…</div></div>
    <div class="grid" style="grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:18px;margin-top:16px">
      <div>
        <fieldset><legend>Customer</legend>
          <div class="field"><select name="customer_id" id="csel"><option value="">— Select customer —</option><option value="new">+ New customer…</option>
            ${customers.map((c) => `<option value="${c.id}" ${(b?.customer_id || customer_id) == c.id ? 'selected' : ''}>${esc(c.name)}${c.phone ? ' · ' + esc(c.phone) : ''}${c.bookings_count ? ` (${c.bookings_count} prev.)` : ''}</option>`).join('')}</select></div>
          <div id="newc" class="hidden"><div class="form-grid">
            <div class="field"><label>Full name *</label><input data-c="name"></div><div class="field"><label>Email (for confirmation)</label><input data-c="email" type="email"></div>
            <div class="field"><label>Phone</label><input data-c="phone"></div><div class="field"><label>Driver licence no.</label><input data-c="licence_no"></div>
            <div class="field"><label>Licence state</label><select data-c="licence_state">${STATES.map((s) => `<option>${s}</option>`).join('')}</select></div><div class="field"><label>Licence expiry</label><input data-c="licence_expiry" type="date"></div>
            <div class="field full"><label>Address</label><input data-c="address"></div></div></div>
        </fieldset>
        <div class="form-grid"><div class="field"><label>Pick-up location</label><input name="pickup_location" value="${esc(b?.pickup_location || '')}" placeholder="e.g. Hobart Airport"></div>
          <div class="field"><label>Notes</label><input name="notes" value="${esc(b?.notes || '')}"></div></div>
        ${b ? `<div class="field"><label>Status</label><select name="status">${['confirmed', 'active', 'completed', 'cancelled'].map((s) => `<option value="${s}" ${s === b.status ? 'selected' : ''}>${s === 'active' ? 'On hire' : s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></div>` : ''}
      </div>
      <div>
        <div class="form-grid"><div class="field"><label>Daily rate ($)</label><input type="number" step="0.01" min="0" name="daily_rate" id="rate" value="${b?.daily_rate ?? ''}"></div>
          <div class="field"><label>Extras ($)</label><input type="number" step="0.01" min="0" name="extras" value="${b?.extras || ''}" placeholder="GPS, child seat…"></div>
          <div class="field"><label>Discount ($)</label><input type="number" step="0.01" min="0" name="discount" value="${b?.discount || ''}"></div>
          <div class="field"><label>Amount paid ($)</label><input type="number" step="0.01" min="0" name="amount_paid" value="${b?.amount_paid || ''}"></div>
          <div class="field full"><label>Bond ($, refundable)</label><input type="number" step="0.01" min="0" name="bond" id="bond" value="${b?.bond ?? ''}"></div></div>
        <div class="summary" id="sum"></div>
        <p class="small muted" style="margin:10px 0 0">Booked by <b>${esc(b?.booked_by_name || S.me.name)}</b> (${roleLabel(b?.booked_by_role || S.me.role)})</p>
        ${!b ? `<label class="check" style="margin-top:10px"><input type="checkbox" name="send_email" checked> Email booking confirmation to customer</label>` : ''}
      </div></div></form>`,
    foot: `<button data-close>Cancel</button><button class="primary" id="save">${b ? 'Save changes' : 'Confirm booking'}</button>` });
  const el = m.el, form = $('#bf', el);
  let avail = [];
  const sumDraw = () => {
    const o = formObj(form);
    const days = Math.max(1, Math.ceil((new Date(o.end_at) - new Date(o.start_at)) / 86400000)) || 0;
    const rate = Number(o.daily_rate || 0), ex = Number(o.extras || 0), di = Number(o.discount || 0), paid = Number(o.amount_paid || 0);
    const tot = Math.max(0, days * rate + ex - di);
    $('#sum', el).innerHTML = `<div class="line"><span>${days} day${days === 1 ? '' : 's'} × ${money(rate)}</span><span>${money(days * rate)}</span></div>
      ${ex ? `<div class="line"><span>Extras</span><span>${money(ex)}</span></div>` : ''}${di ? `<div class="line"><span>Discount</span><span>−${money(di)}</span></div>` : ''}
      <div class="line tot"><span>Total</span><span>${money(tot)}</span></div><div class="line"><span>Paid</span><span>${money(paid)}</span></div><div class="line"><b>Balance</b><b>${money(Math.max(0, tot - paid))}</b></div>`;
  };
  const drawCars = () => {
    $('#cars', el).innerHTML = avail.length ? avail.map((c) => `<div class="car-opt ${c.id == selCar ? 'sel' : ''} ${c.clash ? 'busy' : ''}" data-id="${c.id}">
      <b>${esc(c.make)} ${esc(c.model)}</b> ${plate(c)}<div class="small muted">${money0(c.daily_rate)}/day${c.seats ? ' · ' + c.seats + ' seats' : ''}</div>
      ${c.clash ? `<div class="c">Booked: ${esc(c.clash.customer_name)} ${fmtDT(c.clash.start_at)} – ${fmtDT(c.clash.end_at)}</div>` : ''}</div>`).join('') : '<div class="muted">No available cars in the fleet.</div>';
    $$('.car-opt', el).forEach((o) => (o.onclick = () => {
      if (o.classList.contains('busy')) return toast('That car is already booked for these dates', 'bad');
      selCar = Number(o.dataset.id);
      const c = avail.find((x) => x.id === selCar);
      if (!rateTouched) { $('#rate', el).value = c.daily_rate; $('#bond', el).value = c.bond || ''; }
      drawCars(); sumDraw();
    }));
  };
  const loadAvail = async () => {
    const o = formObj(form);
    if (!o.start_at || !o.end_at || o.end_at <= o.start_at) { $('#cars', el).innerHTML = '<div class="alert warn">Return must be after pick-up.</div>'; return; }
    avail = await api(`/api/availability?start=${o.start_at}&end=${o.end_at}&exclude=${b?.id || 0}`);
    if (b && !avail.find((c) => c.id === b.car_id)) avail.unshift({ id: b.car_id, make: b.make, model: b.model, rego: b.rego, state: b.state, daily_rate: b.daily_rate, clash: null });
    if (selCar && !rateTouched && !$('#rate', el).value) { const c = avail.find((x) => x.id == selCar); if (c) { $('#rate', el).value = c.daily_rate; $('#bond', el).value = c.bond || ''; } }
    drawCars(); sumDraw();
  };
  $$('input[type=datetime-local]', el).forEach((i) => (i.onchange = loadAvail));
  $('#rate', el).oninput = () => { rateTouched = true; };
  form.addEventListener('input', sumDraw);
  $('#csel', el).onchange = (e) => $('#newc', el).classList.toggle('hidden', e.target.value !== 'new');
  loadAvail();
  $('#save', el).onclick = async () => {
    if (!form.reportValidity()) return;
    const o = formObj(form);
    const err = (msg) => { $('#berr', el).innerHTML = `<div class="alert bad">${esc(msg)}</div>`; el.scrollTo(0, 0); };
    if (!selCar) return err('Please choose a car.');
    o.car_id = selCar;
    if (o.customer_id === 'new') {
      o.customer = Object.fromEntries($$('[data-c]', el).map((i) => [i.dataset.c, i.value]));
      if (!o.customer.name) return err('Enter the new customer’s name.');
      delete o.customer_id;
    } else if (!o.customer_id) return err('Please choose a customer.');
    const btn = $('#save', el); btn.disabled = true;
    try {
      if (b) { await api('/api/bookings/' + b.id, { method: 'PUT', body: o }); m.close(); toast('Booking updated', 'ok'); }
      else {
        const r = await api('/api/bookings', { method: 'POST', body: o });
        m.close();
        const em = r.email?.status;
        toast(`Booking ${r.ref} confirmed` + (em === 'sent' ? ' · confirmation emailed' : em && em !== 'not requested' ? ` · email ${em}: ${r.email.error || ''}` : ''), em === 'sent' || em === 'not requested' ? 'ok' : '');
        openBookingDetail(r.id);
      }
      refresh();
    } catch (e) { btn.disabled = false; err(e.message); if (e.status === 409) loadAvail(); }
  };
}

async function openBookingDetail(id) {
  const b = await api('/api/bookings/' + id);
  const bk = can('bookings');
  const m = modal({ title: `Booking ${esc(b.ref)} ${statusPill(b.status)}`, body: `
    <div class="grid g2" style="gap:14px;margin-bottom:14px">
      <div class="card pad"><h3>Customer</h3><div style="margin-top:6px"><a href="#/customer/${b.customer_id}" data-close><b>${esc(b.customer_name)}</b></a></div>
        <div class="small">${esc(b.customer_email || 'no email')}<br>${esc(b.customer_phone || '')}${b.licence_no ? `<br>Licence ${esc(b.licence_no)} ${esc(b.licence_state || '')}` : ''}</div></div>
      <div class="card pad"><h3>Vehicle</h3><div style="margin-top:6px"><a href="#/car/${b.car_id}" data-close><b>${esc(b.year || '')} ${esc(b.make)} ${esc(b.model)}</b></a></div><div style="margin-top:4px">${plate(b)}</div></div>
    </div>
    <div class="summary">
      <div class="line"><span>Pick-up</span><b>${fmtDT(b.start_at)}${b.pickup_location ? ' · ' + esc(b.pickup_location) : ''}</b></div>
      <div class="line"><span>Return</span><b>${fmtDT(b.end_at)}</b></div>
      <div class="line"><span>${b.days} day${b.days === 1 ? '' : 's'} × ${money(b.daily_rate)}</span><span>${money(b.days * b.daily_rate)}</span></div>
      ${b.extras ? `<div class="line"><span>Extras</span><span>${money(b.extras)}</span></div>` : ''}${b.discount ? `<div class="line"><span>Discount</span><span>−${money(b.discount)}</span></div>` : ''}
      <div class="line tot"><span>Total</span><span>${money(b.total)}</span></div>
      <div class="line"><span>Paid ${payPill(b.payment_status)}</span><span>${money(b.amount_paid)}</span></div>
      ${b.bond ? `<div class="line"><span>Bond (refundable)</span><span>${money(b.bond)}</span></div>` : ''}
    </div>
    ${b.notes ? `<p class="small"><b>Notes:</b> ${esc(b.notes)}</p>` : ''}
    <p class="small muted">Booked by <b>${esc(b.booked_by_name)}</b> (${roleLabel(b.booked_by_role)}) on ${fmtDT(b.created_at.replace(' ', 'T') + 'Z')}</p>`,
    foot: `${isAdmin() ? '<button class="danger ghost" id="del" style="margin-right:auto">Delete</button>' : ''}
      ${bk && b.status === 'confirmed' ? '<button id="pick">Mark picked up</button>' : ''}${bk && ['confirmed', 'active'].includes(b.status) ? '<button id="ret">Mark returned</button>' : ''}
      ${bk && b.status !== 'cancelled' ? '<button class="danger" id="can">Cancel booking</button>' : ''}
      ${bk ? '<button id="em">Email confirmation</button>' : ''}<a class="btn" target="_blank" href="/receipt/${b.id}">Receipt / print</a>${bk ? '<button class="primary" id="ed">Edit</button>' : ''}` });
  const setStatus = async (status, extra = {}) => {
    try { await api('/api/bookings/' + b.id, { method: 'PUT', body: { status, ...extra } }); m.close(); toast('Booking updated', 'ok'); refresh(); } catch (e) { toast(e.message, 'bad'); }
  };
  $('#pick', m.el)?.addEventListener('click', () => setStatus('active'));
  $('#ret', m.el)?.addEventListener('click', () => setStatus('completed'));
  $('#can', m.el)?.addEventListener('click', async () => { if (await confirmBox(`Cancel booking ${esc(b.ref)} for ${esc(b.customer_name)}? The car becomes free for these dates.`, 'Cancel booking')) setStatus('cancelled'); });
  if (bk) $('#em', m.el).onclick = async () => { const r = await api(`/api/bookings/${b.id}/email`, { method: 'POST' }); toast(r.status === 'sent' ? 'Confirmation emailed to ' + b.customer_email : `Not sent: ${r.error}`, r.status === 'sent' ? 'ok' : 'bad'); };
  $('#ed', m.el)?.addEventListener('click', () => { m.close(); openBookingForm({ booking: b }); });
  $('#del', m.el)?.addEventListener('click', async () => { if (await confirmBox(`Permanently delete ${esc(b.ref)}? It will disappear from income reports. (Use Cancel instead to keep a record.)`, 'Delete')) { await api('/api/bookings/' + b.id, { method: 'DELETE' }); m.close(); toast('Deleted'); refresh(); } });
}

// ---------------- schedule ----------------
let schedStart = addDays(today(), -2);
async function viewSchedule(v) {
  const N = window.innerWidth < 900 ? 14 : 21, CW = 44;
  const end = addDays(schedStart, N);
  const [cars, bookings] = await Promise.all([api('/api/cars'), api(`/api/bookings?from=${schedStart}T00:00&to=${end}`)]);
  const active = cars.filter((c) => c.status !== 'retired');
  const days = [...Array(N)].map((_, i) => addDays(schedStart, i));
  const d0 = new Date(schedStart + 'T00:00:00');
  v.innerHTML = `<div class="page-head"><div><h1>Schedule</h1><div class="sub">Click an empty day to book that car. Bookings can never overlap.</div></div><span class="spacer"></span>
    <button id="prev">←</button><button id="tdy">Today</button><button id="next">→</button>${can('bookings') ? '<button class="primary" id="nb">+ New booking</button>' : ''}</div>
    <div class="card sched"><table><tr><th class="carcol">Car</th>${days.map((d) => { const dt = new Date(d + 'T00:00:00'); const we = [0, 6].includes(dt.getDay());
      return `<th class="${d === today() ? 'today' : we ? 'we' : ''}" style="width:${CW}px">${dt.toLocaleDateString('en-AU', { weekday: 'narrow' })}<br>${dt.getDate()}${dt.getDate() === 1 || d === schedStart ? '<br>' + dt.toLocaleDateString('en-AU', { month: 'short' }) : ''}</th>`; }).join('')}</tr>
    ${active.map((c) => {
      const bars = bookings.filter((b) => b.car_id === c.id && b.status !== 'cancelled').map((b) => {
        const x0 = Math.max(0, (new Date(b.start_at) - d0) / 86400000), x1 = Math.min(N, (new Date(b.end_at) - d0) / 86400000);
        if (x1 <= 0 || x0 >= N) return '';
        return `<div class="bk ${b.status}" data-bk="${b.id}" title="${esc(b.ref)} · ${esc(b.customer_name)} · ${fmtDT(b.start_at)} → ${fmtDT(b.end_at)}" style="left:${x0 * CW + 1}px;width:${Math.max(8, (x1 - x0) * CW - 2)}px">${esc(b.customer_name)}</div>`;
      }).join('');
      return `<tr><td class="carcol"><a href="#/car/${c.id}"><b>${esc(c.make)} ${esc(c.model)}</b></a><br>${plate(c)} ${c.status === 'maintenance' ? '<span class="pill warn">maint.</span>' : ''}</td>
        ${days.map((d, i) => `<td class="cell ${[0, 6].includes(new Date(d + 'T00:00:00').getDay()) ? 'we' : ''}" data-car="${c.id}" data-day="${d}" ${c.status !== 'available' ? 'style="cursor:not-allowed"' : ''}>${i === 0 ? bars : ''}</td>`).join('')}</tr>`;
    }).join('') || `<tr><td class="carcol empty" colspan="${N + 1}">Add cars to see the schedule.</td></tr>`}</table></div>
    <div class="legend" style="margin-top:10px"><span><i style="background:var(--brand-2)"></i>Confirmed</span><span><i style="background:var(--accent)"></i>On hire</span><span><i style="background:var(--c-done)"></i>Completed</span></div>`;
  $('#prev').onclick = () => { schedStart = addDays(schedStart, -7); refresh(); };
  $('#next').onclick = () => { schedStart = addDays(schedStart, 7); refresh(); };
  $('#tdy').onclick = () => { schedStart = addDays(today(), -2); refresh(); };
  $('#nb')?.addEventListener('click', () => openBookingForm({}));
  $$('.bk', v).forEach((x) => (x.onclick = (e) => { e.stopPropagation(); openBookingDetail(x.dataset.bk); }));
  $$('td.cell', v).forEach((td) => (td.onclick = (e) => {
    if (e.target.closest('.bk')) return;
    if (!can('bookings')) return;
    const car = active.find((c) => c.id == td.dataset.car);
    if (car.status !== 'available') return toast('This car is in maintenance', 'bad');
    openBookingForm({ car_id: car.id, start: td.dataset.day + 'T10:00' });
  }));
}

// ---------------- customers ----------------
function openCustomerForm(c = null) {
  const f = (n, l, t = 'text', x = '') => `<div class="field"><label>${l}</label><input name="${n}" type="${t}" value="${esc(c?.[n] ?? '')}" ${x}></div>`;
  const m = modal({ title: c ? 'Edit customer' : 'New customer', body: `<form id="cuf"><div id="cuerr"></div><div class="form-grid">
    ${f('name', 'Full name *', 'text', 'required')}${f('email', 'Email', 'email')}${f('phone', 'Phone')}${f('licence_no', 'Driver licence no.')}
    <div class="field"><label>Licence state</label><select name="licence_state">${STATES.map((s) => `<option ${c?.licence_state === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    ${f('licence_expiry', 'Licence expiry', 'date')}<div class="field full">${'<label>Address</label>'}<input name="address" value="${esc(c?.address || '')}"></div>
    <div class="field full"><label>Notes</label><textarea name="notes">${esc(c?.notes || '')}</textarea></div></div></form>`,
    foot: `<button data-close>Cancel</button><button class="primary" id="ok">Save</button>` });
  $('#ok', m.el).onclick = async () => {
    const fm = $('#cuf', m.el); if (!fm.reportValidity()) return;
    try {
      if (c) await api('/api/customers/' + c.id, { method: 'PUT', body: formObj(fm) });
      else await api('/api/customers', { method: 'POST', body: formObj(fm) });
      m.close(); toast('Customer saved', 'ok'); refresh();
    } catch (e) { $('#cuerr', m.el).innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
  };
}
async function viewCustomers(v) {
  v.innerHTML = `<div class="page-head"><div><h1>Customers</h1></div><span class="spacer"></span><input id="q" class="search" placeholder="Search name, phone, email, licence…">${can('customers') ? '<button class="primary" id="add">+ New customer</button>' : ''}</div><div class="card" id="list"></div>`;
  const own = can('reports');
  const load = async () => {
    const rows = await api('/api/customers?q=' + encodeURIComponent($('#q').value));
    $('#list').innerHTML = rows.length ? `<div style="overflow-x:auto"><table class="t"><tr><th>Name</th><th>Phone</th><th class="hide-m">Email</th><th class="hide-m">Licence</th><th class="right">Bookings</th>${own ? '<th class="right">Spent</th>' : ''}<th>Last booking</th></tr>
      ${rows.map((c) => `<tr class="click" data-id="${c.id}"><td><b>${esc(c.name)}</b></td><td>${esc(c.phone || '')}</td><td class="hide-m">${esc(c.email || '')}</td><td class="hide-m">${esc(c.licence_no || '')} ${esc(c.licence_no ? c.licence_state || '' : '')}</td>
      <td class="right">${c.bookings_count}</td>${own ? `<td class="right num">${money0(c.spent)}</td>` : ''}<td class="small">${c.last_booking ? fmtD(c.last_booking.slice(0, 10)) : '—'}</td></tr>`).join('')}</table></div>` : '<div class="empty">No customers yet.</div>';
    $$('[data-id]', v).forEach((r) => (r.onclick = () => (location.hash = '#/customer/' + r.dataset.id)));
  };
  let t; $('#q').oninput = () => { clearTimeout(t); t = setTimeout(load, 250); };
  $('#add')?.addEventListener('click', () => openCustomerForm());
  load();
}
async function viewCustomer(v, id) {
  const c = await api('/api/customers/' + id);
  const own = can('reports');
  const live = c.bookings.filter((b) => b.status !== 'cancelled');
  v.innerHTML = `<div class="page-head"><div><a href="#/customers" class="small">← Customers</a><h1 style="margin-top:4px">${esc(c.name)}</h1>
    <div class="sub">${[c.phone, c.email].filter(Boolean).map(esc).join(' · ')}</div></div><span class="spacer"></span>
    ${isAdmin() ? '<button class="danger" id="del">Delete</button>' : ''}${can('customers') ? '<button id="ed">Edit</button>' : ''}${can('bookings') ? '<button class="primary" id="bk">+ New booking</button>' : ''}</div>
    <div class="grid g4" style="margin-bottom:16px"><div class="card kpi"><div class="l">Bookings</div><div class="v">${live.length}</div></div>
    ${own ? `<div class="card kpi"><div class="l">Total spent</div><div class="v">${money0(live.reduce((a, b) => a + b.total, 0))}</div></div>` : ''}
    <div class="card kpi"><div class="l">Licence</div><div class="v" style="font-size:17px">${esc(c.licence_no || '—')} ${esc(c.licence_no ? c.licence_state || '' : '')}</div><div class="s">${c.licence_expiry ? 'Expires ' + fmtD(c.licence_expiry) : ''}</div></div>
    <div class="card kpi"><div class="l">Address</div><div class="s" style="font-size:14px;color:var(--ink)">${esc(c.address || '—')}</div></div></div>
    <div class="card"><div class="card-head"><h2>Booking history</h2></div>${c.bookings.length ? `<table class="t"><tr><th>Ref</th><th>Car</th><th>Dates</th><th class="right">Total</th><th>Status</th></tr>
      ${c.bookings.map((b) => `<tr class="click" data-bk="${b.id}"><td>${esc(b.ref)}</td><td>${esc(b.make)} ${esc(b.model)} <span class="muted">${esc(b.rego)}</span></td><td class="small">${fmtDT(b.start_at)} → ${fmtDT(b.end_at)}</td><td class="right num">${money(b.total)}</td><td>${statusPill(b.status)}</td></tr>`).join('')}</table>` : '<div class="empty">No bookings yet.</div>'}</div>`;
  $('#ed')?.addEventListener('click', () => openCustomerForm(c));
  $('#bk')?.addEventListener('click', () => openBookingForm({ customer_id: c.id }));
  $('#del')?.addEventListener('click', async () => { if (await confirmBox(`Delete customer ${esc(c.name)}?`, 'Delete')) { try { await api('/api/customers/' + c.id, { method: 'DELETE' }); location.hash = '#/customers'; } catch (e) { toast(e.message, 'bad'); } } });
  $$('[data-bk]', v).forEach((r) => (r.onclick = () => openBookingDetail(r.dataset.bk)));
}

// ---------------- reports ----------------
const R = { period: 'month', from: '', to: '', car_id: '' };
async function viewReports(v) {
  const cars = await api('/api/cars');
  const qs = () => new URLSearchParams(Object.entries(R).filter(([, x]) => x)).toString();
  const r = await api('/api/reports?' + qs());
  R.from = r.from; R.to = r.to;
  const T = r.totals;
  const maxV = Math.max(1, ...r.rows.map((x) => Math.max(x.income, x.expenses)));
  const W = 900, H = 240, P = 36, bw = (W - P - 10) / r.rows.length;
  const chart = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    ${[0, 0.25, 0.5, 0.75, 1].map((f) => `<line x1="${P}" x2="${W}" y1="${H - 24 - f * (H - 40)}" y2="${H - 24 - f * (H - 40)}" style="stroke:var(--grid)"/><text x="${P - 4}" y="${H - 20 - f * (H - 40)}" font-size="10" text-anchor="end" style="fill:var(--ink-3)">${f ? '$' + Math.round((maxV * f) / 100) / 10 + 'k' : '0'}</text>`).join('')}
    ${r.rows.map((x, i) => { const gx = P + i * bw, w = Math.min(22, bw * 0.34), hI = (x.income / maxV) * (H - 40), hE = (x.expenses / maxV) * (H - 40);
      return `<g><title>${x.label}: income ${money(x.income)}, costs ${money(x.expenses)}</title><rect x="${gx + bw / 2 - w - 1}" y="${H - 24 - hI}" width="${w}" height="${hI}" rx="3" style="fill:var(--c-income)"/>
      <rect x="${gx + bw / 2 + 1}" y="${H - 24 - hE}" width="${w}" height="${hE}" rx="3" style="fill:var(--c-cost)"/>
      ${r.rows.length <= 16 || i % 2 === 0 ? `<text x="${gx + bw / 2}" y="${H - 8}" font-size="10" text-anchor="middle" style="fill:var(--ink-3)">${r.period === 'month' ? x.label.slice(0, 3) + ' ' + x.key.slice(2, 4) : x.key.slice(8) + '/' + x.key.slice(5, 7)}</text>` : ''}</g>`; }).join('')}</svg>`;
  v.innerHTML = `<div class="page-head"><div><h1>Income reports</h1><div class="sub">${fmtD(r.from)} – ${fmtD(r.to)}${R.car_id ? ' · ' + esc(cars.find((c) => c.id == R.car_id)?.rego || '') : ' · all cars'}</div></div><span class="spacer"></span>
    <a class="btn" href="/api/reports.csv?${qs()}">Export CSV</a><button onclick="print()">Print / PDF</button></div>
    <div class="card pad no-print" style="margin-bottom:16px"><div class="row">
      <div class="seg" id="per"><button data-p="week" class="${R.period === 'week' ? 'on' : ''}">Weekly</button><button data-p="month" class="${R.period === 'month' ? 'on' : ''}">Monthly</button></div>
      <label style="margin:0">From</label><input type="date" id="from" value="${r.from}" style="width:auto"><label style="margin:0">To</label><input type="date" id="to" value="${r.to}" style="width:auto">
      <select id="car" style="width:auto"><option value="">All cars</option>${cars.map((c) => `<option value="${c.id}" ${R.car_id == c.id ? 'selected' : ''}>${esc(c.make)} ${esc(c.model)} · ${esc(c.rego)}</option>`).join('')}</select>
      <span class="spacer"></span><div class="seg" id="quick"><button data-q="tw">This week</button><button data-q="tm">This month</button><button data-q="ly">Last 12 months</button><button data-q="fy">This FY</button></div></div></div>
    <div class="grid g4" style="margin-bottom:16px">
      <div class="card kpi"><div class="l">Income</div><div class="v">${money0(T.income)}</div><div class="s">${T.bookings} bookings · ${T.days} hire days</div></div>
      <div class="card kpi"><div class="l">Collected</div><div class="v">${money0(T.collected)}</div><div class="s">${money0(T.income - T.collected)} outstanding</div></div>
      <div class="card kpi"><div class="l">Running costs</div><div class="v">${money0(T.expenses)}</div><div class="s">service, rego, insurance…</div></div>
      <div class="card kpi ${T.net < 0 ? 'neg' : ''}"><div class="l">Net</div><div class="v">${money0(T.net)}</div><div class="s">${T.income ? Math.round((T.net / T.income) * 100) + '% margin' : ''}</div></div></div>
    <div class="card pad chart" style="margin-bottom:16px"><div class="row" style="margin-bottom:8px"><h2>${R.period === 'week' ? 'Weekly' : 'Monthly'} income vs costs</h2><span class="spacer"></span>
      <div class="legend"><span><i style="background:var(--c-income)"></i>Income</span><span><i style="background:var(--c-cost)"></i>Running costs</span></div></div>${chart}</div>
    <div class="grid g2">
      <div class="card"><div class="card-head"><h2>By ${R.period}</h2></div><div style="overflow-x:auto"><table class="t"><tr><th>${R.period === 'week' ? 'Week' : 'Month'}</th><th class="right">Bookings</th><th class="right">Income</th><th class="right">Costs</th><th class="right">Net</th></tr>
        ${r.rows.slice().reverse().map((x) => `<tr><td>${x.label}</td><td class="right">${x.bookings}</td><td class="right num">${money(x.income)}</td><td class="right num">${money(x.expenses)}</td><td class="right num" style="${x.net < 0 ? 'color:var(--bad)' : ''}">${money(x.net)}</td></tr>`).join('')}
        <tfoot><tr><td>Total</td><td class="right">${T.bookings}</td><td class="right num">${money(T.income)}</td><td class="right num">${money(T.expenses)}</td><td class="right num">${money(T.net)}</td></tr></tfoot></table></div></div>
      <div class="card"><div class="card-head"><h2>By car</h2></div>${r.byCar.length ? `<div style="overflow-x:auto"><table class="t"><tr><th>Car</th><th class="right">Bookings</th><th class="right">Days</th><th class="right">Income</th><th class="right">Costs</th><th class="right">Net</th></tr>
        ${r.byCar.map((c) => `<tr class="click" onclick="location.hash='#/car/${c.car_id}'"><td><b>${esc(c.car)}</b><div class="small muted">${esc(c.rego)}</div></td><td class="right">${c.bookings}</td><td class="right">${c.days}</td><td class="right num">${money0(c.income)}</td><td class="right num">${money0(c.expenses)}</td><td class="right num" style="${c.net < 0 ? 'color:var(--bad)' : ''}">${money0(c.net)}</td></tr>`).join('')}</table></div>` : '<div class="empty">No activity in this range.</div>'}</div>
    </div>
    <p class="small muted">Income is counted on the booking's pick-up date. Cancelled bookings are excluded. Costs are counted on the date they were paid.</p>`;
  $$('#per button').forEach((b) => (b.onclick = () => { R.period = b.dataset.p; R.from = ''; R.to = ''; refresh(); }));
  $('#from').onchange = (e) => { R.from = e.target.value; refresh(); };
  $('#to').onchange = (e) => { R.to = e.target.value; refresh(); };
  $('#car').onchange = (e) => { R.car_id = e.target.value; refresh(); };
  $$('#quick button').forEach((b) => (b.onclick = () => {
    const d = new Date(), t = today();
    if (b.dataset.q === 'tw') { R.period = 'week'; R.from = addDays(t, -((d.getDay() + 6) % 7)); R.to = addDays(R.from, 6); }
    if (b.dataset.q === 'tm') { R.period = 'week'; R.from = t.slice(0, 8) + '01'; R.to = ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
    if (b.dataset.q === 'ly') { R.period = 'month'; R.from = ''; R.to = ''; }
    if (b.dataset.q === 'fy') { R.period = 'month'; const y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; R.from = `${y}-07-01`; R.to = `${y + 1}-06-30`; }
    refresh();
  }));
}

// ---------------- settings ----------------
let setTab = 'company';
async function viewSettings(v) {
  if (!isAdmin()) { v.innerHTML = '<div class="alert bad">Only admins can change settings.</div>'; return; }
  const s = await api('/api/settings');
  S.settings = s;
  v.innerHTML = `<div class="page-head"><h1>Settings</h1></div>
    <div class="tabs">${[['company', 'Company & receipts'], ['reminders', 'Reminders & email'], ['log', 'Email log']].map(([k, l]) => `<a data-t="${k}" class="${setTab === k ? 'on' : ''}">${l}</a>`).join('')}</div><div id="tab"></div>`;
  $$('.tabs a').forEach((a) => (a.onclick = () => { setTab = a.dataset.t; viewSettings(v); }));
  const T = $('#tab');
  if (setTab === 'company') {
    T.innerHTML = `<div class="grid" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr)"><form class="card pad" id="sf"><p class="small muted" style="margin-top:0">These details appear on every booking confirmation email and printed receipt.</p><div class="form-grid">
      <div class="field"><label>Company / trading name</label><input name="company_name" value="${esc(s.company_name)}" required></div>
      <div class="field"><label>ABN</label><input name="abn" value="${esc(s.abn)}" placeholder="12 345 678 901"></div>
      <div class="field"><label>Phone</label><input name="phone" value="${esc(s.phone)}"></div><div class="field"><label>Email</label><input name="email" type="email" value="${esc(s.email)}"></div>
      <div class="field"><label>Website</label><input name="website" value="${esc(s.website)}"></div><div class="field"><label>Address</label><input name="address" value="${esc(s.address)}"></div>
      <div class="field full"><label class="check"><input type="checkbox" name="gst_registered" ${s.gst_registered === '1' ? 'checked' : ''}> Registered for GST (prices include GST; receipt shows GST amount and “Tax invoice”)</label></div>
      <div class="field full"><label>Terms printed on receipts</label><textarea name="booking_terms">${esc(s.booking_terms)}</textarea></div></div>
      <button class="primary">Save company details</button></form>
      <div class="card pad"><h3>Logo</h3><div style="margin:12px 0;min-height:80px;display:grid;place-items:center;background:var(--sunk);border-radius:10px;padding:12px">${s.logo ? `<img src="${esc(s.logo)}" style="max-height:90px;max-width:100%">` : '<span class="muted">No logo yet</span>'}</div>
      <input type="file" id="logo" accept="image/*"><p class="small muted">PNG with a transparent background looks best.</p></div></div>`;
    $('#sf').onsubmit = async (e) => { e.preventDefault(); const o = formObj(e.target); o.gst_registered = o.gst_registered ? '1' : '0'; S.settings = await api('/api/settings', { method: 'PUT', body: o }); toast('Saved', 'ok'); renderShell(); route(); };
    $('#logo').onchange = async (e) => { const fd = new FormData(); fd.append('logo', e.target.files[0]); try { S.settings = await api('/api/settings/logo', { method: 'POST', body: fd }); toast('Logo updated', 'ok'); renderShell(); route(); } catch (err) { toast(err.message, 'bad'); } };
  }
  if (setTab === 'reminders') {
    T.innerHTML = `<form class="card pad" id="rf" style="max-width:640px">
      ${s.smtp_configured ? '<div class="alert info">✓ Email sending is configured.</div>' : '<div class="alert warn"><b>Email sending is not set up yet.</b> Add your SMTP details to the <code>.env</code> file and restart. Until then, emails are saved in the Email log but not delivered.</div>'}
      <div class="form-grid"><div class="field"><label>Send rego / insurance reminders this many days before expiry</label><input type="number" min="1" max="120" name="reminder_days" value="${esc(s.reminder_days)}"></div>
      <div class="field"><label>Send reminders to (email)</label><input type="email" name="reminder_email" value="${esc(s.reminder_email)}" placeholder="${esc(s.email || 'you@company.com.au')}"></div></div>
      <p class="small muted">The check runs automatically every morning at 8am. Each expiry is emailed once; when you record a renewal the reminder resets for the new date.</p>
      <div class="row"><button class="primary">Save</button><button type="button" id="run">Send reminder email now</button></div></form>`;
    $('#rf').onsubmit = async (e) => { e.preventDefault(); S.settings = await api('/api/settings', { method: 'PUT', body: formObj(e.target) }); toast('Saved', 'ok'); };
    $('#run').onclick = runReminderNow;
  }
  if (setTab === 'log') {
    const log = await api('/api/email-log');
    T.innerHTML = `<div class="card">${log.length ? `<table class="t"><tr><th>When</th><th>Type</th><th>To</th><th>Subject</th><th>Status</th><th></th></tr>
      ${log.map((l) => `<tr><td class="small">${fmtDT(l.created_at.replace(' ', 'T') + 'Z')}</td><td>${esc(l.kind)}</td><td>${esc(l.to_addr)}</td><td>${esc(l.subject)}</td>
      <td><span class="pill ${l.status === 'sent' ? 'ok' : l.status === 'failed' ? 'bad' : 'warn'}" title="${esc(l.error || '')}">${esc(l.status)}</span>${l.error ? `<div class="small muted">${esc(l.error)}</div>` : ''}</td>
      <td><a class="btn sm" target="_blank" href="/api/email-log/${l.id}">View</a></td></tr>`).join('')}</table>` : '<div class="empty">No emails yet.</div>'}</div>`;
  }
}

boot();
