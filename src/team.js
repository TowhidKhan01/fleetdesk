// Team features: logins (password + Google), invitations, password reset,
// staff permissions and to-do tasks.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const { db, getSettings } = require('./db');
const { send, noticeHtml, esc } = require('./mailer');

// What an admin can switch on for each staff member. Admins can always do everything.
const PERMISSIONS = {
  bookings: 'Make, edit and cancel bookings',
  customers: 'Add and edit customers',
  fleet: 'Add and edit cars, rego and insurance',
  costs: 'See and add running costs',
  reports: 'See income, profit and reports',
  tasks: 'Create and assign tasks to others',
};
const DEFAULT_STAFF = ['bookings', 'customers'];

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const google = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}
const bad = (m) => new HttpError(400, m);

function parsePerms(json) {
  try { return (JSON.parse(json || '[]') || []).filter((p) => PERMISSIONS[p]); } catch { return []; }
}
function publicUser(u) {
  const perms = u.role === 'owner' ? Object.keys(PERMISSIONS) : parsePerms(u.permissions);
  return { id: u.id, name: u.name, email: u.email, role: u.role, permissions: perms };
}
const can = (user, perm) => !!user && (user.role === 'owner' || user.permissions.includes(perm));

// Loads the signed-in user fresh on every request, so access changes apply at once.
function auth(req, res, next) {
  const id = req.session.user?.id;
  const u = id && db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(id);
  if (!u) { req.session.user = null; return res.status(401).json({ error: 'Please log in' }); }
  req.user = publicUser(u);
  next();
}
const adminOnly = (req, res, next) => (req.user?.role === 'owner' ? next() : res.status(403).json({ error: 'Admin access required' }));
const need = (perm) => (req, res, next) =>
  can(req.user, perm) ? next() : res.status(403).json({ error: `You don't have access to this. Ask an admin to turn on "${PERMISSIONS[perm]}".` });

const baseUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
function makeToken(userId, kind, hours) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare("UPDATE auth_tokens SET used_at=datetime('now') WHERE user_id=? AND kind=? AND used_at IS NULL").run(userId, kind);
  db.prepare("INSERT INTO auth_tokens(token_hash,user_id,kind,expires_at) VALUES (?,?,?,datetime('now',?))").run(hash(token), userId, kind, `+${hours} hours`);
  return token;
}
function readToken(token) {
  return db.prepare(`SELECT t.*, u.name, u.email, u.active FROM auth_tokens t JOIN users u ON u.id=t.user_id
    WHERE t.token_hash=? AND t.used_at IS NULL AND t.expires_at > datetime('now')`).get(hash(String(token || '')));
}
function signIn(req, u) {
  db.prepare("UPDATE users SET last_login=datetime('now') WHERE id=?").run(u.id);
  req.session.user = { id: u.id };
  return publicUser(u);
}

async function sendInvite(req, u, invitedBy) {
  const s = getSettings();
  const url = `${baseUrl(req)}/#/invite/${makeToken(u.id, 'invite', 24 * 7)}`;
  const perms = publicUser(u).permissions.map((p) => esc(PERMISSIONS[p]));
  return send({
    to: u.email, kind: 'invite', subject: `You're invited to ${s.company_name}`,
    html: noticeHtml({
      title: `Join ${s.company_name}`,
      lines: [`Hi ${esc(u.name)},`, `${esc(invitedBy)} has invited you to ${esc(s.company_name)}'s booking system as ${u.role === 'owner' ? 'an <b>admin</b>' : '<b>staff</b>'}.`,
        GOOGLE_CLIENT_ID ? `Click below to set a password, or simply use <b>Sign in with Google</b> with this email address (${esc(u.email)}).` : 'Click below to set your password.'],
      list: u.role === 'owner' ? null : perms.length ? perms : ['View the fleet, bookings and schedule'],
      button: { label: 'Accept invitation', url },
    }),
  });
}

async function sendAccessChanged(u, changedBy) {
  const s = getSettings();
  const pu = publicUser(u);
  return send({
    to: u.email, kind: 'access', subject: `Your access to ${s.company_name} has changed`,
    html: noticeHtml({
      title: 'Your access has been updated',
      lines: [`Hi ${esc(u.name)},`, `${esc(changedBy)} updated what you can do in ${esc(s.company_name)}. You are now ${u.role === 'owner' ? 'an <b>admin</b> with full access' : '<b>staff</b> and can:'}`],
      list: u.role === 'owner' ? null : ['View the fleet, bookings and schedule', ...pu.permissions.map((p) => esc(PERMISSIONS[p]))],
    }),
  });
}

async function sendTaskEmail(req, task, kind) {
  const u = task.assigned_to && db.prepare('SELECT * FROM users WHERE id=?').get(task.assigned_to);
  if (!u) return;
  const s = getSettings();
  const car = task.car_id && db.prepare('SELECT make, model, rego FROM cars WHERE id=?').get(task.car_id);
  const due = task.due_date ? new Date(task.due_date + 'T00:00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }) : null;
  return send({
    to: u.email, kind: 'task', subject: `${kind === 'new' ? 'New task' : 'Task updated'}: ${task.title}`,
    html: noticeHtml({
      title: kind === 'new' ? 'You have a new task' : 'A task assigned to you was updated',
      lines: [`Hi ${esc(u.name)},`, `<b style="font-size:16px">${esc(task.title)}</b>`, task.details ? esc(task.details).replace(/\n/g, '<br>') : ''].filter(Boolean),
      list: [due && `Due: <b>${due}</b>`, `Priority: ${esc(task.priority)}`, car && `Car: ${esc(car.make)} ${esc(car.model)} (${esc(car.rego)})`, `Assigned by: ${esc(req.user.name)}`].filter(Boolean),
      button: { label: 'Open my tasks', url: `${baseUrl(req)}/#/tasks` },
    }),
  });
}

function register(app, wrap) {
  // ---------- sign in ----------
  app.post('/api/login', (req, res) => {
    const { email, password } = req.body || {};
    const u = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(String(email || ''));
    if (!u || !u.password_hash || !bcrypt.compareSync(String(password || ''), u.password_hash))
      return res.status(401).json({ error: 'Wrong email or password' });
    res.json(signIn(req, u));
  });
  app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
  app.get('/api/me', (req, res) => {
    const u = req.session.user?.id && db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(req.session.user.id);
    res.json(u ? publicUser(u) : null);
  });
  app.get('/api/public-settings', (req, res) => {
    const s = getSettings();
    res.json({ company_name: s.company_name, logo: s.logo, google_client_id: GOOGLE_CLIENT_ID || null });
  });

  // Google: the browser sends the ID token from Google's button; only invited, active emails get in.
  app.post('/api/auth/google', wrap(async (req, res) => {
    if (!google) throw bad('Google sign-in is not set up (GOOGLE_CLIENT_ID missing in .env)');
    let p;
    try { p = (await google.verifyIdToken({ idToken: String(req.body.credential || ''), audience: GOOGLE_CLIENT_ID })).getPayload(); }
    catch { throw new HttpError(401, 'Google sign-in failed. Please try again.'); }
    if (!p.email_verified) throw new HttpError(401, 'Your Google email address is not verified.');
    const u = db.prepare('SELECT * FROM users WHERE (google_sub = ? OR email = ?) AND active = 1 ORDER BY google_sub = ? DESC LIMIT 1').get(p.sub, p.email, p.sub);
    if (!u) throw new HttpError(403, `${p.email} hasn't been invited yet. Ask your admin to add you.`);
    if (!u.google_sub) db.prepare('UPDATE users SET google_sub=? WHERE id=?').run(p.sub, u.id);
    db.prepare("UPDATE auth_tokens SET used_at=datetime('now') WHERE user_id=? AND kind='invite' AND used_at IS NULL").run(u.id);
    res.json(signIn(req, u));
  }));

  // ---------- forgot / reset password, accept invitation ----------
  app.post('/api/auth/forgot', wrap(async (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(String(req.body.email || '').trim());
    if (u) {
      const s = getSettings();
      const url = `${baseUrl(req)}/#/reset/${makeToken(u.id, 'reset', 1)}`;
      await send({ to: u.email, kind: 'reset', subject: `Reset your ${s.company_name} password`,
        html: noticeHtml({ title: 'Reset your password', lines: [`Hi ${esc(u.name)},`, 'Someone (hopefully you) asked to reset your password. This link works for 1 hour.', "If you didn't ask for this, you can ignore this email."], button: { label: 'Choose a new password', url } }) });
    }
    // Same answer either way, so nobody can find out which emails have accounts.
    res.json({ ok: true, message: 'If that email has an account, a reset link is on its way. Check your inbox (and spam).' });
  }));
  app.get('/api/auth/token/:token', (req, res) => {
    const t = readToken(req.params.token);
    if (!t || !t.active) throw new HttpError(404, 'This link has expired or was already used. Ask for a new one.');
    res.json({ kind: t.kind, name: t.name, email: t.email, google: !!GOOGLE_CLIENT_ID });
  });
  app.post('/api/auth/set-password', (req, res) => {
    const t = readToken(req.body.token);
    if (!t || !t.active) throw new HttpError(404, 'This link has expired or was already used. Ask for a new one.');
    const pw = String(req.body.password || '');
    if (pw.length < 8) throw bad('Use at least 8 characters.');
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(pw, 10), t.user_id);
    db.prepare("UPDATE auth_tokens SET used_at=datetime('now') WHERE user_id=? AND used_at IS NULL").run(t.user_id);
    res.json(signIn(req, db.prepare('SELECT * FROM users WHERE id=?').get(t.user_id)));
  });

  // ---------- team (admin) ----------
  app.get('/api/permissions', auth, (req, res) => res.json({ list: PERMISSIONS, default_staff: DEFAULT_STAFF }));
  app.get('/api/users', auth, (req, res) => {
    const rows = db.prepare(`SELECT u.*, (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to=u.id AND t.status='open') open_tasks,
       EXISTS(SELECT 1 FROM auth_tokens a WHERE a.user_id=u.id AND a.kind='invite' AND a.used_at IS NULL) AND u.last_login IS NULL AS pending
       FROM users u ORDER BY u.active DESC, u.role DESC, u.name`).all();
    // Everyone can see the team list (for assigning tasks); only admins see logins and details.
    res.json(rows.map((u) => ({ ...publicUser(u), active: u.active, phone: u.phone, open_tasks: u.open_tasks,
      ...(req.user.role === 'owner' ? { last_login: u.last_login, pending: !!u.pending, google: !!u.google_sub, has_password: !!u.password_hash } : {}) })));
  });
  app.post('/api/users', auth, adminOnly, wrap(async (req, res) => {
    const { name, email, role = 'agent', permissions = DEFAULT_STAFF, password, invite = true } = req.body;
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '')) throw bad('Name and a valid email are required');
    if (!['owner', 'agent'].includes(role)) throw bad('Role must be admin or staff');
    if (password && password.length < 8) throw bad('Password must be 8+ characters');
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw bad('Someone with that email is already on the team');
    const perms = JSON.stringify((permissions || []).filter((p) => PERMISSIONS[p]));
    const r = db.prepare('INSERT INTO users(name,email,password_hash,role,permissions,phone) VALUES (?,?,?,?,?,?)')
      .run(String(name).trim(), String(email).trim(), password ? bcrypt.hashSync(password, 10) : '', role, perms, req.body.phone || null);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid);
    const email_result = invite ? await sendInvite(req, u, req.user.name) : { status: 'not requested' };
    res.json({ id: u.id, email: email_result });
  }));
  app.put('/api/users/:id', auth, adminOnly, wrap(async (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
    if (!u) throw new HttpError(404, 'User not found');
    const b = req.body;
    if (u.id === req.user.id && (b.role === 'agent' || b.active === false || b.active === 0)) throw bad("You can't remove your own admin access or disable yourself");
    if (b.email && b.email !== u.email && db.prepare('SELECT 1 FROM users WHERE email=? AND id!=?').get(b.email, u.id)) throw bad('That email is already used');
    const before = JSON.stringify([u.role, publicUser(u).permissions.sort()]);
    const perms = b.permissions ? JSON.stringify(b.permissions.filter((p) => PERMISSIONS[p])) : u.permissions;
    db.prepare('UPDATE users SET name=?, email=?, role=?, active=?, permissions=?, phone=? WHERE id=?').run(
      b.name ?? u.name, b.email ?? u.email, b.role ?? u.role, b.active == null ? u.active : b.active ? 1 : 0, perms, b.phone ?? u.phone, u.id);
    if (b.password) {
      if (b.password.length < 8) throw bad('Password must be 8+ characters');
      db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(b.password, 10), u.id);
    }
    const nu = db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
    let email = { status: 'not needed' };
    if (nu.active && nu.id !== req.user.id && JSON.stringify([nu.role, publicUser(nu).permissions.sort()]) !== before) email = await sendAccessChanged(nu, req.user.name);
    res.json({ ok: true, email });
  }));
  app.post('/api/users/:id/invite', auth, adminOnly, wrap(async (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(req.params.id);
    if (!u) throw new HttpError(404, 'User not found');
    res.json(await sendInvite(req, u, req.user.name));
  }));
  app.post('/api/users/:id/reset', auth, adminOnly, wrap(async (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(req.params.id);
    if (!u) throw new HttpError(404, 'User not found');
    const s = getSettings();
    const url = `${baseUrl(req)}/#/reset/${makeToken(u.id, 'reset', 24)}`;
    res.json(await send({ to: u.email, kind: 'reset', subject: `Reset your ${s.company_name} password`,
      html: noticeHtml({ title: 'Set a new password', lines: [`Hi ${esc(u.name)},`, `${esc(req.user.name)} sent you a link to set a new password. It works for 24 hours.`], button: { label: 'Choose a new password', url } }) }));
  }));

  // ---------- tasks ----------
  const TASK_SELECT = `SELECT t.*, a.name assigned_name, c.name created_name, car.make car_make, car.model car_model, car.rego car_rego
     FROM tasks t LEFT JOIN users a ON a.id=t.assigned_to LEFT JOIN users c ON c.id=t.created_by LEFT JOIN cars car ON car.id=t.car_id`;
  const getTask = (id) => db.prepare(`${TASK_SELECT} WHERE t.id=?`).get(id);
  const canManage = (u) => can(u, 'tasks');
  app.get('/api/tasks', auth, (req, res) => {
    const w = [], p = [];
    const mine = req.query.mine === '1' || !canManage(req.user);
    if (mine) { w.push('t.assigned_to=?'); p.push(req.user.id); }
    else if (req.query.user) { w.push('t.assigned_to=?'); p.push(req.query.user); }
    if (req.query.status) { w.push('t.status=?'); p.push(req.query.status); }
    if (req.query.car_id) { w.push('t.car_id=?'); p.push(req.query.car_id); }
    res.json(db.prepare(`${TASK_SELECT} ${w.length ? 'WHERE ' + w.join(' AND ') : ''}
      ORDER BY t.status='done', CASE WHEN t.status='done' THEN t.completed_at END DESC, t.due_date IS NULL, t.due_date, CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.id DESC LIMIT 500`).all(...p));
  });
  function taskValues(b, old = {}) {
    const v = {
      title: String(b.title ?? old.title ?? '').trim(), details: (b.details ?? old.details ?? '') || null,
      priority: b.priority ?? old.priority ?? 'normal', due_date: (b.due_date ?? old.due_date) || null,
      assigned_to: (b.assigned_to ?? old.assigned_to) ? Number(b.assigned_to ?? old.assigned_to) : null,
      car_id: (b.car_id ?? old.car_id) ? Number(b.car_id ?? old.car_id) : null,
    };
    if (!v.title) throw bad('Give the task a title');
    if (!['low', 'normal', 'high'].includes(v.priority)) throw bad('Bad priority');
    if (v.due_date && !/^\d{4}-\d{2}-\d{2}$/.test(v.due_date)) throw bad('Bad due date');
    if (v.assigned_to && !db.prepare('SELECT 1 FROM users WHERE id=? AND active=1').get(v.assigned_to)) throw bad('Choose an active team member');
    return v;
  }
  app.post('/api/tasks', auth, need('tasks'), wrap(async (req, res) => {
    const v = taskValues(req.body);
    const r = db.prepare('INSERT INTO tasks(title,details,priority,due_date,assigned_to,car_id,created_by) VALUES (?,?,?,?,?,?,?)')
      .run(v.title, v.details, v.priority, v.due_date, v.assigned_to, v.car_id, req.user.id);
    const t = getTask(r.lastInsertRowid);
    const email = t.assigned_to && t.assigned_to !== req.user.id && req.body.notify !== false ? await sendTaskEmail(req, t, 'new') : { status: 'not needed' };
    res.json({ id: t.id, email });
  }));
  app.put('/api/tasks/:id', auth, wrap(async (req, res) => {
    const old = getTask(req.params.id);
    if (!old) throw new HttpError(404, 'Task not found');
    const manage = canManage(req.user);
    if (!manage && old.assigned_to !== req.user.id) throw new HttpError(403, 'This task is not assigned to you');
    if (!manage && Object.keys(req.body).some((k) => k !== 'status')) throw new HttpError(403, 'You can tick off your own tasks, but only someone who assigns tasks can change them');
    const status = req.body.status ?? old.status;
    if (!['open', 'done'].includes(status)) throw bad('Bad status');
    const v = manage ? taskValues(req.body, old) : old;
    db.prepare(`UPDATE tasks SET title=?,details=?,priority=?,due_date=?,assigned_to=?,car_id=?,status=?,
      completed_at=CASE WHEN ?='done' THEN COALESCE(completed_at, datetime('now')) ELSE NULL END WHERE id=?`)
      .run(v.title, v.details, v.priority, v.due_date, v.assigned_to, v.car_id, status, status, old.id);
    const t = getTask(old.id);
    let email = { status: 'not needed' };
    if (manage && t.assigned_to && t.assigned_to !== req.user.id && t.status === 'open') {
      if (t.assigned_to !== old.assigned_to) email = await sendTaskEmail(req, t, 'new');
      else if (['title', 'details', 'due_date', 'priority'].some((k) => k in req.body && String(req.body[k] ?? '') !== String(old[k] ?? ''))) email = await sendTaskEmail(req, t, 'update');
    }
    res.json({ ok: true, email });
  }));
  app.delete('/api/tasks/:id', auth, need('tasks'), (req, res) => {
    db.prepare('DELETE FROM tasks WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });
}

module.exports = { register, auth, adminOnly, need, can, PERMISSIONS, HttpError };
