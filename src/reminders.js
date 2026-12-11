// Daily check for registration & insurance expiring within N days (default 15).
// Each (car, rego/insurance, expiry date) is emailed once; when you enter a new
// expiry date after renewing, a fresh reminder will go out next time it's due.
const { db, getSettings } = require('./db');
const { send, reminderHtml } = require('./mailer');

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function daysBetween(from, to) {
  return Math.round((new Date(to + 'T00:00:00') - new Date(from + 'T00:00:00')) / 86400000);
}

/** Everything expiring within `days` (incl. already expired), for dashboard + emails. */
function dueItems(days) {
  const s = getSettings();
  days = Number(days ?? s.reminder_days ?? 15);
  const today = todayStr();
  const cars = db.prepare("SELECT * FROM cars WHERE status != 'retired'").all();
  const items = [];
  for (const c of cars) {
    for (const [kind, field] of [['rego', 'rego_expiry'], ['insurance', 'insurance_expiry']]) {
      if (!c[field]) continue;
      const left = daysBetween(today, c[field]);
      if (left <= days) items.push({ car_id: c.id, make: c.make, model: c.model, rego: c.rego, state: c.state, insurer: c.insurer, kind, expiry: c[field], daysLeft: left });
    }
  }
  return items.sort((a, b) => a.daysLeft - b.daysLeft);
}

async function runReminders({ force = false } = {}) {
  const s = getSettings();
  const days = Number(s.reminder_days || 15);
  const to = s.reminder_email || s.email || process.env.REMINDER_EMAIL;
  const due = dueItems(days);
  const already = db.prepare('SELECT 1 FROM reminder_log WHERE car_id=? AND kind=? AND expiry_date=?');
  const fresh = force ? due : due.filter((i) => !already.get(i.car_id, i.kind, i.expiry));
  if (!fresh.length) return { checked: due.length, sent: 0, message: 'Nothing new to remind about.' };

  const result = await send({
    to,
    subject: `Reminder: ${fresh.length} rego/insurance renewal${fresh.length > 1 ? 's' : ''} due — ${s.company_name}`,
    html: reminderHtml(fresh, s, days),
    kind: 'reminder',
  });
  // Mark as reminded only if actually delivered (so it retries once SMTP is fixed)
  if (result.status === 'sent') {
    const ins = db.prepare('INSERT OR IGNORE INTO reminder_log(car_id, kind, expiry_date) VALUES (?,?,?)');
    for (const i of fresh) ins.run(i.car_id, i.kind, i.expiry);
  }
  return { checked: due.length, sent: fresh.length, to, status: result.status, error: result.error };
}

module.exports = { runReminders, dueItems, todayStr, daysBetween };
