<p align="center">
  <img src="assets/hobart-car-hire-logo.svg" alt="Hobart Car Hire logo" width="140">
</p>

<h1 align="center">FleetDesk — Car Rental Management</h1>

<p align="center">
  A full-stack web app for running a small car rental business: fleet, rego &amp; insurance reminders, running costs, bookings, receipts and income reports.<br>
  Shown here set up for <b>Hobart Car Hire</b> (owner: Muradul Haque Raj).
</p>

<p align="center">
  <a href="https://towhidkhan01.github.io/fleetdesk/demo/"><b>▶ Try the live demo</b></a> ·
  Created by <a href="https://github.com/TowhidKhan01"><b>Towhid Khan</b></a> ·
  Free and open source (<a href="LICENSE">MIT licence</a>)
</p>

![Dashboard](screenshots/dashboard.png)

## Video tutorial

[![Watch the FleetDesk tutorial](video/tutorial-thumbnail.jpg)](video/FleetDesk-tutorial.mp4)

**[▶ Watch the 4½-minute tutorial](video/FleetDesk-tutorial.mp4)**: signing in, creating staff profiles, Google sign-in and password reset, adding cars, rego renewals, bookings and receipts, tasks and income reports.

## Screenshots

| Fleet | Car detail — rego, insurance &amp; running costs |
|---|---|
| ![Fleet](screenshots/fleet.png) | ![Car detail](screenshots/car-detail.png) |
| **New booking — clashing cars are blocked** | **Booking receipt / tax invoice** |
| ![New booking](screenshots/new-booking.png) | ![Receipt](screenshots/receipt.png) |
| **Schedule** | **Income reports (dark mode)** |
| ![Schedule](screenshots/schedule.png) | ![Reports](screenshots/reports-dark.png) |
| **Team — choose what each staff member can do** | **Tasks — assign jobs to staff** |
| ![Team](screenshots/team.png) | ![Tasks](screenshots/tasks.png) |

The live demo runs entirely in the browser with sample data (no server needed). Switch between the admin and staff views, try **Sign in with Google** and **Forgot password?** after logging out, and try light and dark mode.

**Tech:** Node.js 22+, Express, built-in SQLite (`node:sqlite`), Nodemailer, node-cron, vanilla JS front end with no build step.

## What it does

**Fleet & compliance**
- Add, edit and delete cars, with a photo upload for each one.
- For each car, record the rego and the state it's registered in. A **Check rego** button opens that state's free government rego check site (TAS, NSW, VIC, QLD, SA, WA, ACT, NT), and the plate number copies with one click.
- Record the insurer, policy number, cover type, due date and premium.
- **Email reminders**: a check runs every morning at 8am and emails you when a car's rego or insurance expires within 15 days (you can change the number of days in Settings). Each expiry triggers one email. Once you click **Record renewal**, the reminder resets for the new date.
- **Cost to run each car**: services, repairs, tyres, rego fees, insurance and more. A renewal is also added to the car's costs automatically.

**Rentals**
- **Bookings can't overlap.** The server checks every booking against the car's existing bookings and rejects any that clash, even if two people book at the same moment. The booking form marks a busy car as unavailable and shows who has it booked.
- Pick a customer from your list, or add a new one inside the booking form.
- Each booking records who made it, with their name and role (**Owner** or **Agent**).
- The customer gets a **booking confirmation email** showing your company name, logo, ABN, address, phone, email and website, plus the dates, price, the GST amount, what's been paid and the bond.
- Each booking has a printable **receipt/tax invoice**. Use Print → Save as PDF to keep a copy.
- The **Schedule** view shows every car across 3 weeks. Click an empty day to book that car.
- Each car's history shows how many times it was booked, by how many different customers, its total income, running costs, net profit and repeat customers.

**Reports**
- Weekly or monthly income for every car together or for one car, compared with costs. Shows net profit and how much is still owing.
- Quick filters for this week, this month, the last 12 months and this financial year (July–June). Reports export to CSV (opens in Excel) or print to PDF.

**Team, sign-in and tasks**
- **Admins** can do everything. For each **staff** member, the admin ticks what they can do: make bookings, edit customers, edit cars, see running costs, see income and reports, and assign tasks.
- **Invite staff by email.** They get a link to set a password, or they can **Sign in with Google** using the same email address. Only invited people can get in.
- **Forgot password?** sends a reset link by email (it works for 1 hour and only once).
- **Tasks**: assign jobs like "Clean the HiAce before Friday" to a staff member, with a due date, priority and car. They get an email, see it on their dashboard, and tick it off when done.
- Staff get an **email** when a task is assigned to them or when their access changes.

---

## Use it for your own business

FleetDesk is free for anyone to use, change and share under the [MIT licence](LICENSE). Keep the copyright notice and licence file when you share it.

Each business runs **its own copy**, so its data is completely separate from everyone else's:

1. **Get your own copy**: click **Fork** on GitHub (or download the ZIP).
2. **Host it**: on your computer, a small server or a cloud host (see *Put it online*). Whoever runs the server controls the website, the database and the backups.
3. **Create your admin login**: put your name, email and a password in `.env` (`ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) before the first start. That first account is the business's admin.
4. **Make it yours**: in **Settings**, set your company name, ABN, contact details, logo and receipt terms.
5. **Add your team**: in **Team**, invite staff and tick what each person can do.

### Who controls what

| Who | What they control |
|---|---|
| **Whoever hosts it** (the business owner or their IT person) | The server, the `.env` file (email and Google settings), the database and backups |
| **Admin** (in the app) | Everything in the app: cars, bookings, income, settings, and the team — inviting people, making someone an admin, removing access |
| **Staff** (in the app) | Only what an admin ticks for them, e.g. bookings and customers. Everyone can see the fleet, schedule and their own tasks |

## Run it on your computer

1. Install **Node.js 22 LTS or newer** from https://nodejs.org.
2. Open a terminal in this folder and run:
   ```
   npm install
   cp .env.example .env        (Windows: copy .env.example .env)
   npm start
   ```
3. Open http://localhost:3000 and log in with `owner@fleetdesk.local` / `changeme123`.
   **Change this password** using *Forgot password?* or Team → Edit.

To load sample data first, run `npm run demo` before `npm start`. This adds 6 cars, 8 customers, about 150 bookings, sample tasks and two staff logins (`agent@fleetdesk.local` / `agent123` and `priya@fleetdesk.local` / `staff1234`). It only works while the database has no cars. To start fresh again, delete the `data` folder.

## Set up sign in with Google

1. Go to https://console.cloud.google.com, create a project (e.g. "Hobart Car Hire").
2. **APIs & Services → OAuth consent screen**: choose *External*, fill in the app name and your email, and save.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → *Web application*.
4. Under **Authorised JavaScript origins** add the address you open the app at, e.g. `http://localhost:3000` and later `https://your-domain.com`.
5. Copy the **Client ID** into `.env` as `GOOGLE_CLIENT_ID=...` and restart. A **Sign in with Google** button appears on the sign-in page.

Staff can only sign in with Google if an admin has added their email under **Team**.

## Set up email

Emails are used for booking confirmations, rego/insurance reminders, staff invitations, password resets and task alerts. To send them from Gmail:

1. Turn on **2-Step Verification** for the Gmail account (myaccount.google.com → Security).
2. Create an **App password** (myaccount.google.com → Security → App passwords).
3. In `.env` set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=your@gmail.com`, `SMTP_PASS=` the 16-letter app password. Restart with `npm start`.
Until email is set up, every email is still saved under **Settings → Email log**, where you can preview it.

Set your company details and logo in **Settings → Company & receipts**. They appear on every receipt and email.

## Put it online

The app is one Node.js process, and everything it saves goes into the `data/` folder (the database and uploaded photos). You can host it on any service that runs Node and keeps files on a **persistent disk**: Render, Railway, Fly.io, DigitalOcean, or a small VPS.
- Start command: `npm start`
- Keep `data/` on the persistent disk (or set `DATA_DIR` to the disk's path)
- Set `SESSION_SECRET` and your SMTP values as environment variables
- Use HTTPS (most hosts give you this automatically)

**Backups**: copy the `data/` folder regularly. It holds everything.

## About automatic rego lookups

The state rego check sites are free for a person to use, but they don't offer a public API. That means the app can't fetch expiry dates by itself, so you enter each expiry date once and the app handles the reminders. If you later want fully automatic lookups, paid vehicle-data services (NEVDIS-based providers) offer APIs that could be connected.

## Files

```
src/server.js     web server + all API routes
src/db.js         database tables (SQLite, built into Node)
src/mailer.js     emails + receipt layout
src/reminders.js  daily rego/insurance expiry check
src/team.js       sign-in (password + Google), invitations, password reset, permissions, tasks
src/seed-demo.js  optional sample data
public/           the web interface (HTML/CSS/JS)
demo/             browser-only demo (GitHub Pages) using a mock API
assets/           Hobart Car Hire logo
screenshots/      images used in this README
video/            tutorial video
data/             your database + uploaded photos (created on first run)
```

## Licence

[MIT](LICENSE) © 2026 Towhid Khan. Free to use, change and share, provided as-is without warranty.

---

<p align="center">Created by <a href="https://github.com/TowhidKhan01">Towhid Khan</a></p>
