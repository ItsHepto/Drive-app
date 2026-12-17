# Turning on the DRIVE network (live map, reports, friends, VIN registration)

DRIVE's live features need a small database. Supabase's free plan is enough. Everything below works in Safari on an iPhone, about 10 minutes.

## 1. Create the project
1. Open **supabase.com** → **Start your project** → **Continue with GitHub**.
2. **New project** → name it `drive` → make up a database password (let Safari save it) → pick the region closest to you → **Create new project**. Wait about 2 minutes.

## 2. Create DRIVE's tables
1. Open `server/schema.sql` in the DRIVE repo on GitHub → tap **Raw** → long-press → **Select All** → **Copy**.
2. In Supabase: **SQL Editor** → **New query** → paste → **Run**. It should say "Success. No rows returned".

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
  - exact positions go only to friends and convoy members;
  - nobody can read the location tables directly;
  - VINs are stored only as one-way fingerprints;
  - VIN photos sit in a private bucket.
