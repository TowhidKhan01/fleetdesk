require('dotenv').config({ quiet: true });
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const cron = require('node-cron');

const { db, getSettings, tx, DATA_DIR } = require('./db');
const { receiptHtml, sendBookingConfirmation } = require('./mailer');
const { runReminders, dueItems, todayStr } = require('./reminders');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const UPLOADS = path.join(DATA_DIR, 'uploads');

// ---------- first-run owner account ----------
if (!db.prepare('SELECT COUNT(*) n FROM users').get().n) {
  const email = process.env.ADMIN_EMAIL || 'owner@fleetdesk.local';
  const pass = process.env.ADMIN_PASSWORD || 'changeme123';
  db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,'owner')").run('Owner', email, bcrypt.hashSync(pass, 10));
  console.log(`\n  Created owner login →  ${email}  /  ${pass}   (change it in Settings → Users)\n`);
}

// ---------- middleware ----------
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(
  session({
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 12 },
  })
);
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/uploads', express.static(UPLOADS));

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(8).toString('hex') + path.extname(file.originalname || '.jpg').toLowerCase()),
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.mimetype)),
});

const auth = (req, res, next) => (req.session.user ? next() : res.status(401).json({ error: 'Please log in' }));
const ownerOnly = (req, res, next) =>
  req.session.user?.role === 'owner' ? next() : res.status(403).json({ error: 'Owner access required' });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}
const bad = (msg) => new HttpError(400, msg);
const num = (v, d = 0) => (v === '' || v == null || isNaN(Number(v)) ? d : Number(v));
const str = (v) => (v == null || v === '' ? null : String(v).trim());
const dateOrNull = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const normDT = (v) => {
  if (!v || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) throw bad('Invalid date/time');
  return v.slice(0, 16);
};

// ---------- auth ----------
app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(String(email || ''));
  if (!u || !bcrypt.compareSync(String(password || ''), u.password_hash)) return res.status(401).json({ error: 'Wrong email or password' });
  req.session.user = { id: u.id, name: u.name, email: u.email, role: u.role };
  res.json(req.session.user);
});
app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/me', (req, res) => res.json(req.session.user || null));
app.get('/api/public-settings', (req, res) => {
  const s = getSettings();
  res.json({ company_name: s.company_name, logo: s.logo });
});

// ---------- settings ----------
const SETTING_KEYS = ['company_name', 'abn', 'phone', 'email', 'website', 'address', 'gst_registered', 'reminder_days', 'reminder_email', 'booking_terms'];
app.get('/api/settings', auth, (req, res) => res.json({ ...getSettings(), smtp_configured: !!process.env.SMTP_HOST }));
app.put('/api/settings', auth, ownerOnly, (req, res) => {
  const up = db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  for (const k of SETTING_KEYS) if (k in req.body) up.run(k, String(req.body[k] ?? ''));
  res.json(getSettings());
});
app.post('/api/settings/logo', auth, ownerOnly, upload.single('logo'), (req, res) => {
  if (!req.file) throw bad('Please choose an image file');
  db.prepare("INSERT INTO settings(key,value) VALUES('logo',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run('/uploads/' + req.file.filename);
  res.json(getSettings());
});

// ---------- users ----------
app.get('/api/users', auth, ownerOnly, (req, res) =>
  res.json(db.prepare('SELECT id,name,email,role,active,created_at FROM users ORDER BY role DESC, name').all())
);
app.post('/api/users', auth, ownerOnly, (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || password.length < 6) throw bad('Name, email and a password of 6+ characters are required');
  if (!['owner', 'agent'].includes(role)) throw bad('Role must be owner or agent');
  const r = db.prepare('INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,?)').run(name, email, bcrypt.hashSync(password, 10), role);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/users/:id', auth, ownerOnly, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!u) throw new HttpError(404, 'User not found');
  const { name, email, password, role, active } = req.body;
  if (u.id === req.session.user.id && (role === 'agent' || active === 0 || active === false)) throw bad("You can't demote or disable yourself");
  db.prepare('UPDATE users SET name=?, email=?, role=?, active=? WHERE id=?').run(
    name ?? u.name, email ?? u.email, role ?? u.role, active == null ? u.active : active ? 1 : 0, u.id
  );
  if (password) {
    if (password.length < 6) throw bad('Password must be 6+ characters');
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(password, 10), u.id);
  }
  res.json({ ok: true });
});

// ---------- rego check links (official free state/territory services) ----------
const REGO_LINKS = {
  TAS: 'https://www.transport.tas.gov.au/registration/renew_check_or_cancel/registration_status',
  NSW: 'https://free-rego-check.service.nsw.gov.au/',
  VIC: 'https://www.vicroads.vic.gov.au/registration/buy-sell-or-transfer-a-vehicle/check-vehicle-registration/vehicle-registration-enquiry',
  QLD: 'https://www.service.transport.qld.gov.au/checkrego/application/TermAndConditions.xhtml',
  SA: 'https://www.ezyreg.sa.gov.au/s/registration-enquiry',
  WA: 'https://online.transport.wa.gov.au/webExternal/registration/',
  ACT: 'https://rego.act.gov.au/regosoawicket/public/reg/FindRegistrationPage',
  NT: 'https://nt.gov.au/driving/registration/rego-check',
};
app.get('/api/rego-links', auth, (req, res) => res.json(REGO_LINKS));

// ---------- cars ----------
const CAR_STATS_SQL = `
  (SELECT COUNT(*) FROM bookings b WHERE b.car_id=c.id AND b.status!='cancelled') AS bookings_count,
  (SELECT COUNT(DISTINCT customer_id) FROM bookings b WHERE b.car_id=c.id AND b.status!='cancelled') AS customers_count,
  (SELECT COALESCE(SUM(total),0) FROM bookings b WHERE b.car_id=c.id AND b.status!='cancelled') AS income,
  (SELECT COALESCE(SUM(amount),0) FROM expenses e WHERE e.car_id=c.id) AS expenses,
  (SELECT b.id FROM bookings b WHERE b.car_id=c.id AND b.status NOT IN ('cancelled','completed')
     AND b.start_at <= @@NOW@@ AND b.end_at > @@NOW@@ LIMIT 1) AS on_hire_booking_id,
  (SELECT MIN(b.start_at) FROM bookings b WHERE b.car_id=c.id AND b.status!='cancelled'
     AND b.start_at > @@NOW@@) AS next_booking_at`;
const nowLocal = () => { const d = new Date(); return `${todayStr()}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const carStats = () => CAR_STATS_SQL.replaceAll('@@NOW@@', `'${nowLocal()}'`);

const CAR_FIELDS = ['make', 'model', 'year', 'colour', 'rego', 'state', 'vin', 'seats', 'transmission', 'fuel', 'odometer', 'daily_rate', 'bond', 'status',
  'rego_expiry', 'rego_fee', 'insurer', 'policy_no', 'insurance_type', 'insurance_expiry', 'insurance_premium', 'notes'];
function carValues(body) {
  const v = {
    make: str(body.make), model: str(body.model), year: body.year ? num(body.year) : null, colour: str(body.colour),
    rego: str(body.rego)?.toUpperCase().replace(/\s+/g, ''), state: (str(body.state) || 'TAS').toUpperCase(), vin: str(body.vin)?.toUpperCase(),
    seats: body.seats ? num(body.seats) : null, transmission: str(body.transmission), fuel: str(body.fuel), odometer: body.odometer ? num(body.odometer) : null,
    daily_rate: num(body.daily_rate), bond: num(body.bond), status: body.status || 'available',
    rego_expiry: dateOrNull(body.rego_expiry), rego_fee: body.rego_fee === '' || body.rego_fee == null ? null : num(body.rego_fee),
    insurer: str(body.insurer), policy_no: str(body.policy_no), insurance_type: str(body.insurance_type),
    insurance_expiry: dateOrNull(body.insurance_expiry), insurance_premium: body.insurance_premium === '' || body.insurance_premium == null ? null : num(body.insurance_premium),
    notes: str(body.notes),
  };
  if (!v.make || !v.model || !v.rego) throw bad('Make, model and rego are required');
  if (!REGO_LINKS[v.state]) throw bad('Unknown state');
  return v;
}

app.get('/api/cars', auth, (req, res) => {
  res.json(db.prepare(`SELECT c.*, ${carStats()} FROM cars c ORDER BY c.status='retired', c.make, c.model`).all());
});
app.get('/api/cars/:id', auth, (req, res) => {
  const car = db.prepare(`SELECT c.*, ${carStats()} FROM cars c WHERE c.id=?`).get(req.params.id);
  if (!car) throw new HttpError(404, 'Car not found');
  car.expense_items = db.prepare('SELECT * FROM expenses WHERE car_id=? ORDER BY date DESC, id DESC').all(car.id);
  car.expense_by_type = db.prepare('SELECT type, SUM(amount) total, COUNT(*) n FROM expenses WHERE car_id=? GROUP BY type ORDER BY total DESC').all(car.id);
  car.bookings = db.prepare(`SELECT b.*, cu.name customer_name, cu.email customer_email, cu.phone customer_phone
     FROM bookings b JOIN customers cu ON cu.id=b.customer_id WHERE b.car_id=? ORDER BY b.start_at DESC`).all(car.id);
  car.top_customers = db.prepare(`SELECT cu.id, cu.name, COUNT(*) n, SUM(b.total) spent FROM bookings b JOIN customers cu ON cu.id=b.customer_id
     WHERE b.car_id=? AND b.status!='cancelled' GROUP BY cu.id ORDER BY n DESC, spent DESC LIMIT 10`).all(car.id);
  car.rego_link = REGO_LINKS[car.state];
  res.json(car);
});
app.post('/api/cars', auth, ownerOnly, (req, res) => {
  const v = carValues(req.body);
  try {
    const r = db.prepare(`INSERT INTO cars(${CAR_FIELDS.join(',')}) VALUES (${CAR_FIELDS.map(() => '?').join(',')})`).run(...CAR_FIELDS.map((k) => v[k]));
    res.json({ id: Number(r.lastInsertRowid) });
  } catch (e) {
    if (/UNIQUE/.test(e.message)) throw bad(`A car with rego ${v.rego} (${v.state}) already exists`);
    throw e;
  }
});
app.put('/api/cars/:id', auth, ownerOnly, (req, res) => {
  const v = carValues(req.body);
  try {
    db.prepare(`UPDATE cars SET ${CAR_FIELDS.map((k) => k + '=?').join(',')} WHERE id=?`).run(...CAR_FIELDS.map((k) => v[k]), req.params.id);
  } catch (e) {
    if (/UNIQUE/.test(e.message)) throw bad(`A car with rego ${v.rego} (${v.state}) already exists`);
    throw e;
  }
  res.json({ ok: true });
});
app.delete('/api/cars/:id', auth, ownerOnly, (req, res) => {
  const n = db.prepare("SELECT COUNT(*) n FROM bookings WHERE car_id=?").get(req.params.id).n;
  if (n) throw bad(`This car has ${n} booking(s) in its history. Set its status to "Retired" instead so the income history is kept.`);
  const car = db.prepare('SELECT photo FROM cars WHERE id=?').get(req.params.id);
  db.prepare('DELETE FROM cars WHERE id=?').run(req.params.id);
  if (car?.photo) fs.rm(path.join(UPLOADS, path.basename(car.photo)), () => {});
  res.json({ ok: true });
});
app.post('/api/cars/:id/photo', auth, ownerOnly, upload.single('photo'), (req, res) => {
  if (!req.file) throw bad('Please choose an image (JPG, PNG or WEBP, max 8 MB)');
  const old = db.prepare('SELECT photo FROM cars WHERE id=?').get(req.params.id);
  if (!old) throw new HttpError(404, 'Car not found');
  db.prepare('UPDATE cars SET photo=? WHERE id=?').run('/uploads/' + req.file.filename, req.params.id);
  if (old.photo) fs.rm(path.join(UPLOADS, path.basename(old.photo)), () => {});
  res.json({ photo: '/uploads/' + req.file.filename });
});

// Renew rego/insurance: sets the new expiry AND records the cost as an expense, in one step.
app.post('/api/cars/:id/renew', auth, ownerOnly, (req, res) => {
  const { kind, new_expiry, amount, insurer, policy_no, paid_on } = req.body;
  if (!['rego', 'insurance'].includes(kind)) throw bad('kind must be rego or insurance');
  if (!dateOrNull(new_expiry)) throw bad('New expiry date is required');
  const car = db.prepare('SELECT * FROM cars WHERE id=?').get(req.params.id);
  if (!car) throw new HttpError(404, 'Car not found');
  tx(() => {
    if (kind === 'rego') db.prepare('UPDATE cars SET rego_expiry=?, rego_fee=COALESCE(?,rego_fee) WHERE id=?').run(new_expiry, amount ? num(amount) : null, car.id);
    else
      db.prepare('UPDATE cars SET insurance_expiry=?, insurance_premium=COALESCE(?,insurance_premium), insurer=COALESCE(?,insurer), policy_no=COALESCE(?,policy_no) WHERE id=?')
        .run(new_expiry, amount ? num(amount) : null, str(insurer), str(policy_no), car.id);
    if (num(amount) > 0)
      db.prepare('INSERT INTO expenses(car_id,type,amount,date,description) VALUES (?,?,?,?,?)').run(
        car.id, kind === 'rego' ? 'Registration' : 'Insurance', num(amount), dateOrNull(paid_on) || todayStr(),
        `${kind === 'rego' ? 'Rego' : 'Insurance'} renewal — new expiry ${new_expiry}${kind === 'insurance' && insurer ? ' (' + insurer + ')' : ''}`
      );
  });
  res.json({ ok: true });
});

// ---------- expenses (cost to run each car) ----------
app.post('/api/cars/:id/expenses', auth, ownerOnly, (req, res) => {
  const { type, amount, date, description } = req.body;
  if (!type || !(num(amount) > 0) || !dateOrNull(date)) throw bad('Type, amount and date are required');
  const r = db.prepare('INSERT INTO expenses(car_id,type,amount,date,description) VALUES (?,?,?,?,?)').run(req.params.id, type, num(amount), date, str(description));
  res.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/expenses/:id', auth, ownerOnly, (req, res) => {
  const { type, amount, date, description } = req.body;
  if (!type || !(num(amount) > 0) || !dateOrNull(date)) throw bad('Type, amount and date are required');
  db.prepare('UPDATE expenses SET type=?, amount=?, date=?, description=? WHERE id=?').run(type, num(amount), date, str(description), req.params.id);
  res.json({ ok: true });
});
app.delete('/api/expenses/:id', auth, ownerOnly, (req, res) => {
  db.prepare('DELETE FROM expenses WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- customers ----------
const CUST_FIELDS = ['name', 'email', 'phone', 'licence_no', 'licence_state', 'licence_expiry', 'address', 'notes'];
function custValues(b) {
  const v = Object.fromEntries(CUST_FIELDS.map((k) => [k, str(b[k])]));
  v.licence_expiry = dateOrNull(b.licence_expiry);
  if (!v.name) throw bad('Customer name is required');
  if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) throw bad('Customer email looks invalid');
  return v;
}
function createCustomer(b) {
  const v = custValues(b);
  return Number(db.prepare(`INSERT INTO customers(${CUST_FIELDS.join(',')}) VALUES (${CUST_FIELDS.map(() => '?').join(',')})`).run(...CUST_FIELDS.map((k) => v[k])).lastInsertRowid);
}
app.get('/api/customers', auth, (req, res) => {
  const q = `%${req.query.q || ''}%`;
  res.json(
    db.prepare(`SELECT cu.*, (SELECT COUNT(*) FROM bookings b WHERE b.customer_id=cu.id AND b.status!='cancelled') bookings_count,
       (SELECT COALESCE(SUM(total),0) FROM bookings b WHERE b.customer_id=cu.id AND b.status!='cancelled') spent,
       (SELECT MAX(start_at) FROM bookings b WHERE b.customer_id=cu.id) last_booking
     FROM customers cu WHERE cu.name LIKE ? OR cu.email LIKE ? OR cu.phone LIKE ? OR cu.licence_no LIKE ? ORDER BY cu.name`).all(q, q, q, q)
  );
});
app.get('/api/customers/:id', auth, (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(req.params.id);
  if (!c) throw new HttpError(404, 'Customer not found');
  c.bookings = db.prepare(`SELECT b.*, c.make, c.model, c.rego FROM bookings b JOIN cars c ON c.id=b.car_id WHERE b.customer_id=? ORDER BY b.start_at DESC`).all(c.id);
  res.json(c);
});
app.post('/api/customers', auth, (req, res) => res.json({ id: createCustomer(req.body) }));
app.put('/api/customers/:id', auth, (req, res) => {
  const v = custValues(req.body);
  db.prepare(`UPDATE customers SET ${CUST_FIELDS.map((k) => k + '=?').join(',')} WHERE id=?`).run(...CUST_FIELDS.map((k) => v[k]), req.params.id);
  res.json({ ok: true });
});
app.delete('/api/customers/:id', auth, ownerOnly, (req, res) => {
  const n = db.prepare('SELECT COUNT(*) n FROM bookings WHERE customer_id=?').get(req.params.id).n;
  if (n) throw bad(`This customer has ${n} booking(s) and can't be deleted (it would remove income history).`);
  db.prepare('DELETE FROM customers WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- bookings ----------
const BOOKING_SELECT = `SELECT b.*, c.make, c.model, c.year, c.colour, c.rego, c.state, c.photo,
   cu.name customer_name, cu.email customer_email, cu.phone customer_phone, cu.licence_no, cu.licence_state
   FROM bookings b JOIN cars c ON c.id=b.car_id JOIN customers cu ON cu.id=b.customer_id`;
const getBooking = (id) => db.prepare(`${BOOKING_SELECT} WHERE b.id=?`).get(id);

function findClash(carId, start, end, excludeId = 0) {
  return db.prepare(`SELECT b.id, b.ref, b.start_at, b.end_at, cu.name customer_name FROM bookings b JOIN customers cu ON cu.id=b.customer_id
     WHERE b.car_id=? AND b.status!='cancelled' AND b.id!=? AND b.start_at < ? AND b.end_at > ? ORDER BY b.start_at LIMIT 1`).get(carId, excludeId, end, start);
}
const calcDays = (s, e) => Math.max(1, Math.ceil((new Date(e) - new Date(s)) / 86400000));
const fmt = (s) => new Date(s).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function bookingValues(b, existing) {
  const start = normDT(b.start_at ?? existing?.start_at);
  const end = normDT(b.end_at ?? existing?.end_at);
  if (end <= start) throw bad('Return must be after pick-up');
  const carId = num(b.car_id ?? existing?.car_id);
  const car = db.prepare('SELECT * FROM cars WHERE id=?').get(carId);
  if (!car) throw bad('Choose a car');
  if (car.status !== 'available' && (!existing || existing.car_id !== carId)) throw bad(`${car.make} ${car.model} (${car.rego}) is marked "${car.status}" and can't be booked`);
  const days = calcDays(start, end);
  const daily_rate = b.daily_rate !== undefined && b.daily_rate !== '' ? num(b.daily_rate) : existing?.car_id === carId ? existing.daily_rate : car.daily_rate;
  const extras = num(b.extras ?? existing?.extras);
  const discount = num(b.discount ?? existing?.discount);
  const total = Math.max(0, Math.round((days * daily_rate + extras - discount) * 100) / 100);
  const amount_paid = num(b.amount_paid ?? existing?.amount_paid);
  const payment_status = amount_paid <= 0 ? 'unpaid' : amount_paid + 0.005 >= total ? 'paid' : 'partial';
  const bond = b.bond !== undefined && b.bond !== '' ? num(b.bond) : existing ? existing.bond : car.bond;
  return { car, car_id: carId, start_at: start, end_at: end, days, daily_rate, extras, discount, total, amount_paid, payment_status, bond,
    pickup_location: str(b.pickup_location ?? existing?.pickup_location), notes: str(b.notes ?? existing?.notes) };
}

app.get('/api/bookings', auth, (req, res) => {
  const w = [], p = [];
  if (req.query.status) { w.push('b.status=?'); p.push(req.query.status); }
  if (req.query.car_id) { w.push('b.car_id=?'); p.push(req.query.car_id); }
  if (req.query.customer_id) { w.push('b.customer_id=?'); p.push(req.query.customer_id); }
  if (req.query.from) { w.push('b.end_at >= ?'); p.push(req.query.from); }
  if (req.query.to) { w.push('b.start_at <= ?'); p.push(req.query.to + 'T23:59'); }
  if (req.query.q) { w.push('(cu.name LIKE ? OR b.ref LIKE ? OR c.rego LIKE ?)'); p.push(...Array(3).fill(`%${req.query.q}%`)); }
  res.json(db.prepare(`${BOOKING_SELECT} ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY b.start_at DESC LIMIT 1000`).all(...p));
});
app.get('/api/bookings/:id', auth, (req, res) => {
  const b = getBooking(req.params.id);
  if (!b) throw new HttpError(404, 'Booking not found');
  res.json(b);
});

// Which cars are free for a period (used by the booking form)
app.get('/api/availability', auth, (req, res) => {
  const start = normDT(req.query.start), end = normDT(req.query.end);
  const exclude = num(req.query.exclude);
  const cars = db.prepare("SELECT id, make, model, year, rego, state, daily_rate, bond, photo, seats, transmission FROM cars WHERE status='available' ORDER BY make, model").all();
  res.json(cars.map((c) => ({ ...c, clash: findClash(c.id, start, end, exclude) || null })));
});

app.post('/api/bookings', auth, wrap(async (req, res) => {
  const u = req.session.user;
  const id = tx(() => {
    let customerId = num(req.body.customer_id);
    if (!customerId) {
      if (!req.body.customer) throw bad('Choose a customer or add a new one');
      customerId = createCustomer(req.body.customer);
    }
    const v = bookingValues(req.body);
    const clash = findClash(v.car_id, v.start_at, v.end_at);
    if (clash) throw new HttpError(409, `Double booking: ${v.car.rego} is already booked by ${clash.customer_name} (${clash.ref}) from ${fmt(clash.start_at)} to ${fmt(clash.end_at)}`);
    const r = db.prepare(`INSERT INTO bookings(car_id,customer_id,start_at,end_at,days,daily_rate,extras,discount,total,bond,amount_paid,payment_status,pickup_location,notes,booked_by_id,booked_by_name,booked_by_role)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(v.car_id, customerId, v.start_at, v.end_at, v.days, v.daily_rate, v.extras, v.discount, v.total, v.bond,
      v.amount_paid, v.payment_status, v.pickup_location, v.notes, u.id, u.name, u.role);
    const id = Number(r.lastInsertRowid);
    db.prepare('UPDATE bookings SET ref=? WHERE id=?').run(`BK-${new Date().getFullYear()}-${String(id).padStart(4, '0')}`, id);
    return id;
  });
  const b = getBooking(id);
  let email = { status: 'not requested' };
  if (req.body.send_email !== false) email = await sendBookingConfirmation(b);
  res.json({ id, ref: b.ref, email });
}));

app.put('/api/bookings/:id', auth, (req, res) => {
  const existing = db.prepare('SELECT * FROM bookings WHERE id=?').get(req.params.id);
  if (!existing) throw new HttpError(404, 'Booking not found');
  tx(() => {
    const v = bookingValues(req.body, existing);
    const status = req.body.status || existing.status;
    if (!['confirmed', 'active', 'completed', 'cancelled'].includes(status)) throw bad('Bad status');
    if (status !== 'cancelled') {
      const clash = findClash(v.car_id, v.start_at, v.end_at, existing.id);
      if (clash) throw new HttpError(409, `Double booking: already booked by ${clash.customer_name} (${clash.ref}) ${fmt(clash.start_at)} – ${fmt(clash.end_at)}`);
    }
    const customerId = num(req.body.customer_id) || existing.customer_id;
    db.prepare(`UPDATE bookings SET car_id=?,customer_id=?,start_at=?,end_at=?,days=?,daily_rate=?,extras=?,discount=?,total=?,bond=?,amount_paid=?,payment_status=?,pickup_location=?,notes=?,status=? WHERE id=?`)
      .run(v.car_id, customerId, v.start_at, v.end_at, v.days, v.daily_rate, v.extras, v.discount, v.total, v.bond, v.amount_paid, v.payment_status, v.pickup_location, v.notes, status, existing.id);
  });
  res.json({ ok: true });
});
app.post('/api/bookings/:id/email', auth, wrap(async (req, res) => {
  const b = getBooking(req.params.id);
  if (!b) throw new HttpError(404, 'Booking not found');
  res.json(await sendBookingConfirmation(b));
}));
app.delete('/api/bookings/:id', auth, ownerOnly, (req, res) => {
  db.prepare('DELETE FROM bookings WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// Printable receipt (open in browser → Print / Save as PDF)
app.get('/receipt/:id', (req, res) => {
  if (!req.session.user) return res.redirect('/');
  const b = getBooking(req.params.id);
  if (!b) return res.status(404).send('Booking not found');
  const s = getSettings();
  const html = receiptHtml(b, s, { logoSrc: s.logo || '' }).replace('</body>', `<div class="np" style="text-align:center;margin:0 0 30px"><button onclick="print()" style="padding:10px 20px;font-size:15px;border-radius:8px;border:1px solid #ccc;cursor:pointer">Print / Save as PDF</button></div><style>@media print{.np{display:none}body{background:#fff!important}}</style></body>`);
  res.type('html').send(html);
});

// ---------- dashboard ----------
app.get('/api/dashboard', auth, (req, res) => {
  const now = new Date();
  const nowStr = `${todayStr()}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const monthStart = todayStr().slice(0, 8) + '01';
  const in7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) + 'T23:59';
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const isOwner = req.session.user.role === 'owner';
  res.json({
    cars_total: one("SELECT COUNT(*) n FROM cars WHERE status!='retired'").n,
    cars_maintenance: one("SELECT COUNT(*) n FROM cars WHERE status='maintenance'").n,
    on_hire: one("SELECT COUNT(DISTINCT car_id) n FROM bookings WHERE status NOT IN ('cancelled','completed') AND start_at<=? AND end_at>?", nowStr, nowStr).n,
    customers: one('SELECT COUNT(*) n FROM customers').n,
    month_income: isOwner ? one("SELECT COALESCE(SUM(total),0) n FROM bookings WHERE status!='cancelled' AND start_at>=?", monthStart).n : null,
    month_bookings: one("SELECT COUNT(*) n FROM bookings WHERE status!='cancelled' AND start_at>=?", monthStart).n,
    total_income: isOwner ? one("SELECT COALESCE(SUM(total),0) n FROM bookings WHERE status!='cancelled'").n : null,
    total_expenses: isOwner ? one('SELECT COALESCE(SUM(amount),0) n FROM expenses').n : null,
    outstanding: isOwner ? one("SELECT COALESCE(SUM(total-amount_paid),0) n FROM bookings WHERE status!='cancelled' AND amount_paid<total").n : null,
    due: dueItems(),
    pickups: db.prepare(`${BOOKING_SELECT} WHERE b.status='confirmed' AND b.start_at>=? AND b.start_at<=? ORDER BY b.start_at`).all(todayStr(), in7),
    returns: db.prepare(`${BOOKING_SELECT} WHERE b.status IN ('confirmed','active') AND b.end_at>=? AND b.end_at<=? ORDER BY b.end_at`).all(todayStr(), in7),
  });
});

// ---------- reports ----------
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function periodKey(dateStr, period) {
  const d = new Date(dateStr.slice(0, 10) + 'T00:00:00');
  if (period === 'month') return dateStr.slice(0, 7);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return ymd(d);
}
function periodLabel(key, period) {
  if (period === 'month') return new Date(key + '-01T00:00:00').toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
  const s = new Date(key + 'T00:00:00'), e = new Date(s); e.setDate(e.getDate() + 6);
  const f = (x) => x.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  return `${f(s)} – ${f(e)} ${e.getFullYear()}`;
}
function buildReport(q) {
  const period = q.period === 'week' ? 'week' : 'month';
  const today = new Date();
  let from = dateOrNull(q.from), to = dateOrNull(q.to) || todayStr();
  if (!from) {
    const d = new Date(today);
    if (period === 'month') { d.setMonth(d.getMonth() - 11); d.setDate(1); } else { d.setDate(d.getDate() - 7 * 11 - ((d.getDay() + 6) % 7)); }
    from = ymd(d);
  }
  const carFilter = q.car_id ? ' AND b.car_id=' + num(q.car_id) : '';
  const bookings = db.prepare(`SELECT b.id, b.ref, b.car_id, b.start_at, b.days, b.total, b.amount_paid, c.make, c.model, c.rego, cu.name customer_name
     FROM bookings b JOIN cars c ON c.id=b.car_id JOIN customers cu ON cu.id=b.customer_id
     WHERE b.status!='cancelled' AND substr(b.start_at,1,10) BETWEEN ? AND ? ${carFilter} ORDER BY b.start_at`).all(from, to);
  const expenses = db.prepare(`SELECT e.*, c.make, c.model, c.rego FROM expenses e JOIN cars c ON c.id=e.car_id
     WHERE e.date BETWEEN ? AND ? ${q.car_id ? ' AND e.car_id=' + num(q.car_id) : ''}`).all(from, to);

  // every period in range, even empty ones
  const periods = new Map();
  for (let d = new Date(periodKey(from, period) + (period === 'month' ? '-01' : '') + 'T00:00:00'); ymd(d) <= to; ) {
    const k = period === 'month' ? ymd(d).slice(0, 7) : ymd(d);
    periods.set(k, { key: k, label: periodLabel(k, period), bookings: 0, days: 0, income: 0, collected: 0, expenses: 0 });
    if (period === 'month') d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + 7);
  }
  const cars = new Map();
  const carRow = (x) => {
    if (!cars.has(x.car_id)) cars.set(x.car_id, { car_id: x.car_id, car: `${x.make} ${x.model}`, rego: x.rego, bookings: 0, days: 0, income: 0, expenses: 0 });
    return cars.get(x.car_id);
  };
  for (const b of bookings) {
    const p = periods.get(periodKey(b.start_at, period));
    if (p) { p.bookings++; p.days += b.days; p.income += b.total; p.collected += b.amount_paid; }
    const c = carRow(b); c.bookings++; c.days += b.days; c.income += b.total;
  }
  for (const e of expenses) {
    const p = periods.get(periodKey(e.date, period));
    if (p) p.expenses += e.amount;
    carRow(e).expenses += e.amount;
  }
  const rows = [...periods.values()].map((p) => ({ ...p, net: p.income - p.expenses }));
  const byCar = [...cars.values()].map((c) => ({ ...c, net: c.income - c.expenses })).sort((a, b) => b.income - a.income);
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  return { period, from, to, rows, byCar, bookings,
    totals: { bookings: sum('bookings'), days: sum('days'), income: sum('income'), collected: sum('collected'), expenses: sum('expenses'), net: sum('income') - sum('expenses') } };
}
app.get('/api/reports', auth, ownerOnly, (req, res) => res.json(buildReport(req.query)));
app.get('/api/reports.csv', auth, ownerOnly, (req, res) => {
  const r = buildReport(req.query);
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [[r.period === 'week' ? 'Week' : 'Month', 'Bookings', 'Hire days', 'Income', 'Collected', 'Expenses', 'Net'].join(',')];
  for (const x of r.rows) lines.push([q(x.label), x.bookings, x.days, x.income.toFixed(2), x.collected.toFixed(2), x.expenses.toFixed(2), x.net.toFixed(2)].join(','));
  lines.push(['TOTAL', r.totals.bookings, r.totals.days, r.totals.income.toFixed(2), r.totals.collected.toFixed(2), r.totals.expenses.toFixed(2), r.totals.net.toFixed(2)].join(','));
  lines.push('', 'Car,Rego,Bookings,Hire days,Income,Expenses,Net');
  for (const c of r.byCar) lines.push([q(c.car), q(c.rego), c.bookings, c.days, c.income.toFixed(2), c.expenses.toFixed(2), c.net.toFixed(2)].join(','));
  res.setHeader('Content-Disposition', `attachment; filename="income-report-${r.period}ly-${r.from}-to-${r.to}.csv"`);
  res.type('text/csv').send(lines.join('\n'));
});

// ---------- email log & reminders ----------
app.get('/api/email-log', auth, ownerOnly, (req, res) =>
  res.json(db.prepare('SELECT id,to_addr,subject,kind,status,error,created_at FROM email_log ORDER BY id DESC LIMIT 200').all())
);
app.get('/api/email-log/:id', auth, ownerOnly, (req, res) => {
  const r = db.prepare('SELECT html FROM email_log WHERE id=?').get(req.params.id);
  if (!r) return res.status(404).send('Not found');
  const s = getSettings();
  res.type('html').send(r.html.replace(/cid:company-logo/g, s.logo || ''));
});
app.post('/api/reminders/run', auth, ownerOnly, wrap(async (req, res) => res.json(await runReminders({ force: !!req.body.force }))));

// ---------- errors ----------
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  const status = err.status || (err instanceof multer.MulterError ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong: ' + err.message : err.message });
});

// ---------- daily reminder job ----------
const CRON = process.env.REMINDER_CRON || '0 8 * * *'; // every day 8:00am
cron.schedule(CRON, () => runReminders().then((r) => console.log('[reminders]', r)).catch((e) => console.error('[reminders]', e)), {
  timezone: process.env.TZ || 'Australia/Hobart',
});
setTimeout(() => runReminders().then((r) => console.log('[reminders] startup check:', r)).catch(() => {}), 3000);

app.listen(PORT, () => console.log(`FleetDesk running → http://localhost:${PORT}`));
