// Email sending. Uses SMTP settings from .env. If SMTP isn't configured,
// emails are still rendered and saved to the Email Log (status "not sent") so nothing is lost.
const path = require('path');
const fs = require('fs');
const nodemailer = require('nodemailer');
const { db, getSettings, DATA_DIR } = require('./db');

let transport = null;
function getTransport() {
  if (transport) return transport;
  if (!process.env.SMTP_HOST) return null;
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transport;
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + Number(n || 0).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDT = (s) => {
  if (!s) return '';
  const d = new Date(s);
  return d.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};
const roleLabel = (r) => (r === 'owner' ? 'Admin' : r === 'agent' ? 'Staff' : esc(r || ''));
const fmtD = (s) => (s ? new Date(s + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

async function send({ to, subject, html, kind, attachments }) {
  const s = getSettings();
  const t = getTransport();
  let status = 'sent';
  let error = null;
  if (!to) {
    status = 'skipped';
    error = 'No recipient email address';
  } else if (!t) {
    status = 'not sent';
    error = 'SMTP not configured (see .env)';
  } else {
    try {
      await t.sendMail({
        from: process.env.MAIL_FROM || `"${s.company_name}" <${s.email || process.env.SMTP_USER}>`,
        replyTo: s.email || undefined,
        to,
        subject,
        html,
        attachments,
      });
    } catch (e) {
      status = 'failed';
      error = e.message;
    }
  }
  db.prepare('INSERT INTO email_log(to_addr, subject, kind, status, error, html) VALUES (?,?,?,?,?,?)').run(
    to || '', subject, kind, status, error, html
  );
  return { status, error };
}

function logoAttachment(s) {
  if (!s.logo) return [];
  const p = path.join(DATA_DIR, 'uploads', path.basename(s.logo));
  return fs.existsSync(p) ? [{ filename: path.basename(p), path: p, cid: 'company-logo' }] : [];
}

/** Receipt HTML — used for the confirmation email AND the printable receipt page. */
function receiptHtml(b, s, { logoSrc } = {}) {
  const gst = s.gst_registered === '1' ? b.total / 11 : 0;
  const rental = b.days * b.daily_rate;
  const balance = Math.max(0, b.total - (b.amount_paid || 0));
  const logo = logoSrc ? `<img src="${logoSrc}" alt="" style="max-height:64px;max-width:200px;display:block;margin-bottom:8px">` : '';
  const contact = [s.phone && `Ph: ${esc(s.phone)}`, s.email && esc(s.email), s.website && esc(s.website)].filter(Boolean).join(' &middot; ');
  const row = (l, v, bold) =>
    `<tr><td style="padding:6px 0;color:#555">${l}</td><td style="padding:6px 0;text-align:right;${bold ? 'font-weight:700' : ''}">${v}</td></tr>`;
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1d2430">
<div style="max-width:640px;margin:0 auto;padding:24px">
 <div style="background:#fff;border-radius:10px;padding:28px;border:1px solid #e3e6ea">
  <table width="100%" style="border-collapse:collapse"><tr>
   <td style="vertical-align:top">${logo}
     <div style="font-size:20px;font-weight:700">${esc(s.company_name)}</div>
     ${s.abn ? `<div style="font-size:13px;color:#555">ABN ${esc(s.abn)}</div>` : ''}
     ${s.address ? `<div style="font-size:13px;color:#555">${esc(s.address)}</div>` : ''}
     ${contact ? `<div style="font-size:13px;color:#555">${contact}</div>` : ''}
   </td>
   <td style="vertical-align:top;text-align:right">
     <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#888">${s.gst_registered === '1' ? 'Tax invoice / ' : ''}Booking confirmation</div>
     <div style="font-size:18px;font-weight:700;margin-top:4px">${esc(b.ref)}</div>
     <div style="font-size:13px;color:#555">Issued ${fmtD(String(b.created_at).slice(0, 10))}</div>
     <div style="display:inline-block;margin-top:6px;padding:2px 10px;border-radius:12px;font-size:12px;background:${b.status === 'cancelled' ? '#fde2e1;color:#9b1c1c' : '#def7e7;color:#146c2e'}">${esc(b.status)}</div>
   </td></tr></table>
  <hr style="border:none;border-top:1px solid #e3e6ea;margin:20px 0">
  <table width="100%" style="border-collapse:collapse;font-size:14px"><tr>
   <td style="vertical-align:top;width:50%;padding-right:12px">
     <div style="font-size:12px;text-transform:uppercase;color:#888;margin-bottom:4px">Customer</div>
     <div style="font-weight:600">${esc(b.customer_name)}</div>
     ${b.customer_email ? `<div>${esc(b.customer_email)}</div>` : ''}${b.customer_phone ? `<div>${esc(b.customer_phone)}</div>` : ''}
     ${b.licence_no ? `<div style="color:#555">Licence: ${esc(b.licence_no)} ${esc(b.licence_state || '')}</div>` : ''}
   </td>
   <td style="vertical-align:top;width:50%">
     <div style="font-size:12px;text-transform:uppercase;color:#888;margin-bottom:4px">Vehicle</div>
     <div style="font-weight:600">${esc(b.year || '')} ${esc(b.make)} ${esc(b.model)}</div>
     <div>Rego ${esc(b.rego)} (${esc(b.state)})${b.colour ? ' &middot; ' + esc(b.colour) : ''}</div>
   </td></tr></table>
  <table width="100%" style="border-collapse:collapse;font-size:14px;margin-top:16px;background:#f8f9fb;border-radius:8px">
   <tr><td style="padding:12px"><div style="font-size:12px;text-transform:uppercase;color:#888">Pick-up</div><div style="font-weight:600">${fmtDT(b.start_at)}</div>${b.pickup_location ? `<div style="color:#555">${esc(b.pickup_location)}</div>` : ''}</td>
       <td style="padding:12px"><div style="font-size:12px;text-transform:uppercase;color:#888">Return</div><div style="font-weight:600">${fmtDT(b.end_at)}</div></td>
       <td style="padding:12px"><div style="font-size:12px;text-transform:uppercase;color:#888">Duration</div><div style="font-weight:600">${b.days} day${b.days === 1 ? '' : 's'}</div></td></tr>
  </table>
  <table width="100%" style="border-collapse:collapse;font-size:14px;margin-top:16px">
   ${row(`Rental (${b.days} &times; ${money(b.daily_rate)})`, money(rental))}
   ${b.extras ? row('Extras', money(b.extras)) : ''}
   ${b.discount ? row('Discount', '&minus;' + money(b.discount)) : ''}
   <tr><td colspan="2" style="border-top:1px solid #e3e6ea"></td></tr>
   ${row('Total' + (s.gst_registered === '1' ? ' (incl. GST)' : ''), money(b.total), true)}
   ${s.gst_registered === '1' ? row('GST included', money(gst)) : ''}
   ${row('Paid', money(b.amount_paid))}
   ${row('Balance due', money(balance), true)}
   ${b.bond ? row('Refundable bond (not included above)', money(b.bond)) : ''}
  </table>
  ${b.notes ? `<div style="margin-top:16px;font-size:13px"><b>Notes:</b> ${esc(b.notes)}</div>` : ''}
  ${s.booking_terms ? `<div style="margin-top:20px;font-size:12px;color:#666;border-top:1px solid #e3e6ea;padding-top:12px"><b>Terms:</b> ${esc(s.booking_terms)}</div>` : ''}
  <div style="margin-top:12px;font-size:12px;color:#888">Booked by ${esc(b.booked_by_name || '')} (${roleLabel(b.booked_by_role)})</div>
 </div>
 <div style="text-align:center;font-size:12px;color:#888;margin-top:12px">Thank you for choosing ${esc(s.company_name)}.</div>
</div></body></html>`;
}

async function sendBookingConfirmation(b) {
  const s = getSettings();
  const att = logoAttachment(s);
  const html = receiptHtml(b, s, { logoSrc: att.length ? 'cid:company-logo' : '' });
  return send({
    to: b.customer_email,
    subject: `Booking confirmed ${b.ref} — ${b.make} ${b.model} (${b.rego})`,
    html,
    kind: 'booking',
    attachments: att,
  });
}

function reminderHtml(items, s, days) {
  const rows = items
    .map(
      (i) => `<tr>
   <td style="padding:8px;border-bottom:1px solid #eee"><b>${esc(i.make)} ${esc(i.model)}</b><br><span style="color:#666">${esc(i.rego)} (${esc(i.state)})</span></td>
   <td style="padding:8px;border-bottom:1px solid #eee">${i.kind === 'rego' ? 'Registration' : 'Insurance' + (i.insurer ? ' — ' + esc(i.insurer) : '')}</td>
   <td style="padding:8px;border-bottom:1px solid #eee">${fmtD(i.expiry)}</td>
   <td style="padding:8px;border-bottom:1px solid #eee;font-weight:700;color:${i.daysLeft < 0 ? '#b91c1c' : i.daysLeft <= 7 ? '#c2410c' : '#a16207'}">${
        i.daysLeft < 0 ? `EXPIRED ${-i.daysLeft}d ago` : i.daysLeft === 0 ? 'Today' : `${i.daysLeft} days`
      }</td></tr>`
    )
    .join('');
  return `<!doctype html><html><body style="font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1d2430;background:#f4f5f7;padding:24px">
 <div style="max-width:640px;margin:0 auto;background:#fff;border-radius:10px;padding:24px;border:1px solid #e3e6ea">
  <h2 style="margin:0 0 6px">Renewals due — ${esc(s.company_name)}</h2>
  <p style="color:#555;margin:0 0 16px">The following ${items.length === 1 ? 'item is' : 'items are'} expiring within ${days} days (or already expired).</p>
  <table width="100%" style="border-collapse:collapse;font-size:14px">
   <tr style="text-align:left;color:#888;font-size:12px;text-transform:uppercase"><th style="padding:8px">Vehicle</th><th style="padding:8px">What</th><th style="padding:8px">Expires</th><th style="padding:8px">Left</th></tr>
   ${rows}
  </table>
  <p style="font-size:12px;color:#888;margin-top:16px">Once renewed, update the new expiry date on the car in FleetDesk and the reminder will reset automatically.</p>
 </div></body></html>`;
}

/** Simple branded email: title, paragraphs, optional button and list. */
function noticeHtml({ title, lines = [], button, list }) {
  const s = getSettings();
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1d2430;padding:24px">
 <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;border:1px solid #e3e6ea">
  <div style="font-size:13px;color:#888;margin-bottom:6px">${esc(s.company_name)}</div>
  <h2 style="margin:0 0 14px;font-size:20px">${esc(title)}</h2>
  ${lines.map((l) => `<p style="margin:0 0 12px;line-height:1.55">${l}</p>`).join('')}
  ${list && list.length ? `<ul style="margin:0 0 14px;padding-left:20px;line-height:1.7">${list.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
  ${button ? `<p style="margin:20px 0 8px"><a href="${esc(button.url)}" style="display:inline-block;background:#1a1f25;color:#fff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600">${esc(button.label)}</a></p>
  <p style="font-size:12px;color:#888;margin:10px 0 0;word-break:break-all">Or open this link: ${esc(button.url)}</p>` : ''}
 </div></body></html>`;
}

module.exports = { send, receiptHtml, sendBookingConfirmation, reminderHtml, noticeHtml, esc, money, roleLabel };
