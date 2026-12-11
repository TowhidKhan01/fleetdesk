// Fills an EMPTY database with sample cars, customers, bookings and costs so you can try FleetDesk.
// Run:  npm run demo      (does nothing if you already have cars)
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { db, tx, DATA_DIR } = require('./db');

if (db.prepare('SELECT COUNT(*) n FROM cars').get().n) {
  console.log('Database already has cars — demo data not added.');
  process.exit(0);
}
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const dt = (d, h) => `${ymd(d)}T${pad(h)}:00`;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

tx(() => {
  const set = db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  for (const [k, v] of Object.entries({ company_name: 'Hobart Car Hire', abn: '51 824 753 556', phone: '03 6200 1234', email: 'bookings@hobartcarhire.com.au', website: 'hobartcarhire.com.au', address: '12 Macquarie St, Hobart TAS 7000' })) set.run(k, v);

  // sample logo
  fs.copyFileSync(path.join(__dirname, '..', 'assets', 'hobart-car-hire-logo.svg'), path.join(DATA_DIR, 'uploads', 'hobart-car-hire-logo.svg'));
  set.run('logo', '/uploads/hobart-car-hire-logo.svg');
  if (!db.prepare("SELECT 1 FROM users WHERE role='owner'").get())
    db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES ('Muradul Haque Raj',?,?,'owner')").run(process.env.ADMIN_EMAIL || 'owner@fleetdesk.local', bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'changeme123', 10));
  const addStaff = (name, email, pw, perms) => {
    if (!db.prepare('SELECT 1 FROM users WHERE email=?').get(email))
      db.prepare("INSERT INTO users(name,email,password_hash,role,permissions) VALUES (?,?,?,'agent',?)").run(name, email, bcrypt.hashSync(pw, 10), JSON.stringify(perms));
  };
  addStaff('Sam Taylor', 'agent@fleetdesk.local', 'agent123', ['bookings', 'customers']);
  addStaff('Priya Singh', 'priya@fleetdesk.local', 'staff1234', ['fleet', 'costs']);
  db.prepare("UPDATE users SET name='Muradul Haque Raj' WHERE role='owner' AND name IN ('Owner','Admin')").run();
  const owner = db.prepare("SELECT * FROM users WHERE role='owner' ORDER BY id LIMIT 1").get();
  const agent = db.prepare("SELECT * FROM users WHERE email='agent@fleetdesk.local'").get();
  const priya = db.prepare("SELECT * FROM users WHERE email='priya@fleetdesk.local'").get();

  const cars = [
    ['Toyota', 'Corolla Ascent Sport', 2022, 'White', 'G45KT', 'TAS', 'Automatic', 'Petrol', 5, 69, 300, 10, 'RACT Insurance', 'Comprehensive', 1180, 296],
    ['Mazda', 'CX-5 Maxx', 2023, 'Soul Red', 'H12MZ', 'TAS', 'Automatic', 'Petrol', 5, 89, 400, 120, 'Allianz', 'Rental fleet policy', 1460, 296],
    ['Hyundai', 'i30 Active', 2021, 'Silver', 'F88HY', 'TAS', 'Automatic', 'Petrol', 5, 59, 300, 6, 'RACT Insurance', 'Comprehensive', 1050, 296],
    ['Toyota', 'HiAce Commuter', 2020, 'White', 'BUS12', 'TAS', 'Automatic', 'Diesel', 12, 149, 800, 200, 'QBE', 'Rental fleet policy', 2380, 520],
    ['Kia', 'Sportage S', 2024, 'Grey', 'CKS24A', 'NSW', 'Automatic', 'Petrol', 5, 95, 400, 34, 'NRMA', 'Comprehensive', 1620, 410],
    ['Mitsubishi', 'Triton GLX', 2021, 'Blue', 'E77TR', 'TAS', 'Manual', 'Diesel', 5, 109, 500, -3, 'Allianz', 'Rental fleet policy', 1710, 380],
  ];
  const insCar = db.prepare(`INSERT INTO cars(make,model,year,colour,rego,state,transmission,fuel,seats,daily_rate,bond,rego_expiry,insurer,policy_no,insurance_type,insurance_expiry,insurance_premium,rego_fee,odometer,status)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insExp = db.prepare('INSERT INTO expenses(car_id,type,amount,date,description) VALUES (?,?,?,?,?)');
  const carIds = cars.map((c, i) => {
    const id = Number(insCar.run(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9], c[10], ymd(addDays(c[11])), c[12], 'POL-' + (48210 + i * 37), c[13],
      ymd(addDays(i === 2 ? 12 : 60 + i * 40)), c[14], c[15], 20000 + Math.round(rnd() * 60000), 'available').lastInsertRowid);
    insExp.run(id, 'Registration', c[15], ymd(addDays(c[11] - 365)), 'Annual registration');
    insExp.run(id, 'Insurance', c[14], ymd(addDays(-200 + i * 20)), c[12] + ' annual premium');
    for (let k = 0; k < 2; k++) insExp.run(id, 'Service', 280 + Math.round(rnd() * 300), ymd(addDays(-170 + k * 90 + i * 5)), 'Logbook service');
    if (i % 2) insExp.run(id, 'Tyres', 640 + Math.round(rnd() * 200), ymd(addDays(-75 - i * 7)), 'Two new tyres + alignment');
    if (i === 3) insExp.run(id, 'Repairs', 1140, ymd(addDays(-40)), 'Rear bumper repair');
    insExp.run(id, 'Cleaning', 90, ymd(addDays(-15 - i)), 'Detailing');
    return id;
  });

  const custs = [['Emma Wilson', 'emma.wilson@example.com', '0412 555 101', 'TAS'], ['Liam Chen', 'liam.chen@example.com', '0423 555 202', 'VIC'],
    ['Olivia Brown', 'olivia.b@example.com', '0434 555 303', 'NSW'], ['Noah Patel', 'noah.patel@example.com', '0445 555 404', 'TAS'],
    ['Ava Thompson', 'ava.t@example.com', '0456 555 505', 'QLD'], ['Jack Nguyen', 'jack.nguyen@example.com', '0467 555 606', 'TAS'],
    ['Mia Robinson', 'mia.r@example.com', '0478 555 707', 'SA'], ['Lucas Martin', 'lucas.m@example.com', '0489 555 808', 'WA']];
  const insC = db.prepare('INSERT INTO customers(name,email,phone,licence_no,licence_state,licence_expiry,address) VALUES (?,?,?,?,?,?,?)');
  const custIds = custs.map((c, i) => Number(insC.run(c[0], c[1], c[2], String(10483920 + i * 7731), c[3], ymd(addDays(300 + i * 90)), `${10 + i} Example St, Hobart TAS`).lastInsertRowid));

  const insB = db.prepare(`INSERT INTO bookings(car_id,customer_id,start_at,end_at,days,daily_rate,extras,discount,total,bond,amount_paid,payment_status,status,pickup_location,booked_by_id,booked_by_name,booked_by_role)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  let n = 0;
  carIds.forEach((carId, ci) => {
    let day = -175 + Math.floor(rnd() * 10);
    while (day < 40) {
      const len = 1 + Math.floor(rnd() * 6);
      const s = addDays(day), e = addDays(day + len);
      const rate = cars[ci][9];
      const extras = rnd() < 0.3 ? 15 * len : 0;
      const total = rate * len + extras;
      const now = new Date();
      const status = e < now ? 'completed' : s <= now ? 'active' : 'confirmed';
      const cancelled = rnd() < 0.06;
      const paid = status === 'completed' ? total : status === 'active' ? total : rnd() < 0.5 ? Math.round(total * 0.3) : 0;
      const by = rnd() < 0.55 ? owner : agent;
      const hr = 9 + Math.floor(rnd() * 3);
      const id = Number(insB.run(carId, custIds[Math.floor(rnd() * custIds.length)], dt(s, hr), dt(e, hr), len, rate, extras, 0, total,
        cars[ci][10], paid, paid >= total ? 'paid' : paid ? 'partial' : 'unpaid', cancelled ? 'cancelled' : status, rnd() < 0.4 ? 'Hobart Airport' : 'Macquarie St depot', by.id, by.name, by.role).lastInsertRowid);
      db.prepare('UPDATE bookings SET ref=? WHERE id=?').run(`BK-${s.getFullYear()}-${String(id).padStart(4, '0')}`, id);
      n++;
      day += len + 1 + Math.floor(rnd() * 9);
    }
  });
  const insT = db.prepare('INSERT INTO tasks(title,details,priority,due_date,assigned_to,car_id,created_by,status,completed_at) VALUES (?,?,?,?,?,?,?,?,?)');
  const d = (n) => ymd(addDays(n));
  insT.run('Renew rego for the Triton', 'Rego expired — renew online with Service Tasmania and record the renewal in FleetDesk.', 'high', d(1), priya.id, carIds[5], owner.id, 'open', null);
  insT.run('Clean and refuel the HiAce', 'Full interior clean before the weekend group hire.', 'normal', d(2), agent.id, carIds[3], owner.id, 'open', null);
  insT.run('Book 60,000 km service for the CX-5', null, 'normal', d(9), priya.id, carIds[1], owner.id, 'open', null);
  insT.run('Call Emma Wilson about her return time', 'She asked to return 2 hours later — confirm and update the booking.', 'low', d(0), agent.id, null, owner.id, 'open', null);
  insT.run('Check tyre pressure on all cars', null, 'normal', d(-3), agent.id, null, owner.id, 'done', `${d(-3)} 09:30:00`);
  console.log(`Demo data added: ${carIds.length} cars, ${custIds.length} customers, ${n} bookings.`);
  console.log('Staff logins: agent@fleetdesk.local / agent123  ·  priya@fleetdesk.local / staff1234');
});
