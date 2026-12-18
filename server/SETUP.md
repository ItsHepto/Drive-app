# Turning on the DRIVE network (live map, reports, friends, VIN registration)

DRIVE's live features need a small database. Supabase's free plan is enough. Everything below works in Safari on an iPhone, about 10 minutes.

## 1. Create the project
1. Open **supabase.com** → **Start your project** → **Continue with GitHub**.
2. **New project** → name it `drive` → make up a database password (let Safari save it) → pick the region closest to you → **Create new project**. Wait about 2 minutes.

## 2. Create DRIVE's tables
0. First turn on the web-request extension the VIN check uses: **Database** → **Extensions** → search **http** → switch it on (schema `extensions`).
1. Open `server/schema.sql` in the DRIVE repo on GitHub → tap **Raw** → long-press → **Select All** → **Copy**.
2. In Supabase: **SQL Editor** → **New query** → paste → **Run**. It should say "Success. No rows returned".
   Already set up an earlier version? Run the whole file again: it's safe to re-run and upgrades in place.
   **Update (live speed, drive time, streaks, profile banners, account deletion):** if your project was set up before this, run the whole file again once. It is safe to re-run.

## 3. Allow sign-in without email
**Authentication** → **Sign In / Providers** → turn on **Allow anonymous sign-ins** → **Save**.

## 4. Connect the app
**Project Settings** → **API Keys** (or **Data API**). Copy:
- the **Project URL** (looks like `https://abcd1234.supabase.co`)
- the **anon** / **publishable** key

Send those two to Claude, or put them in `js/config.js`. Both are public by design: the database rules in `schema.sql` protect the data.
**Never share the `service_role` / secret key.**

## 5. Make yourself an admin (to review owner verifications)
Open DRIVE, then **Profile → Live map & friends → Join**. Note your username, then in Supabase **SQL Editor** run:

```sql
update profiles set is_admin = true where handle = 'your_username';
```

Then **Profile → Live map & friends → Review owner verifications** shows the queue.

## Good to know
- Free Supabase projects pause after a week with no activity. Open the Supabase dashboard and tap **Restore** if that happens.
- Positions older than 2 minutes are never shown. To also delete old rows, run `select cleanup();` now and then, or schedule it with Supabase's **Cron** integration.
- Privacy rules are enforced by the database, not just the app:
  - nearby positions are rounded to about 250 m;
  - speed is stored only if the driver turns on "My speed, to friends"; it goes only to friends and convoy members, is hidden once it's 30 seconds old, and the app rounds it to 5 mph. There are no speed rankings;
  - how long someone has been driving is shown only to friends and convoy members;
  - daily streaks (days in a row with a recorded drive) are reported by each person's app and shown on their profile card;
  - exact positions go only to friends and convoy members;
  - nobody can read the location tables directly;
  - VINs are checked on the server: DRIVE's database decodes the VIN with NHTSA itself and compares it with the car. The app can't grant a badge;
  - VINs are stored only as keyed fingerprints (with a secret generated inside your database) plus the last 4 characters;
  - verification photos and registration documents sit in a private bucket and are deleted when the review is decided.
- VIN badges, what they mean:
  - **VIN Verified** (blue): the server decoded the VIN and it matches the car's make, model and year; the VIN is held by one account (or shared by that account with up to 6 family members). It is not proof of ownership.
  - **Owner Verified** (gold): a reviewer also saw the car, its VIN plate and the one-time code (and a registration document, if provided).
  - The badge follows the car: if someone switches their profile car to a different one, the badge drops until that car is verified too.
- Admin tools (SQL Editor): `select vin_revoke('<fingerprint>', 'reason');` removes a VIN verification; disputed transfers can be decided with `select vin_transfer_answer('<request id>', true);`.
- Vehicle catalog reports (missing cars, corrections) go to `catalog_submissions`. Nothing is published automatically; list new ones with `select * from catalog_queue();`.
- Earlier versions checked VINs on the phone only. After the upgrade those registrations stop counting until the owner taps **Verify on DRIVE's server** once.
