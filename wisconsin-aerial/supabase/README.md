# Supabase setup (one-time)

This turns on real, cross-device data storage: projects and flights now live in
your Supabase project instead of only in your own browser's storage. Until you
do this, the site keeps working exactly as it did before (admin passcode
`AMDG`, everything saved only in the browser you're using).

## 1. Run the schema

1. Open your Supabase project → **SQL Editor** → **New query**.
2. Copy the entire contents of `supabase/migrations/0001_init.sql` from this
   repo, paste it in, and click **Run**.
3. You should see "Success. No rows returned." This creates three tables
   (`sites`, `flights`, `share_links`), locks them down with Row Level
   Security so only you can read/write them directly, and adds a private
   storage bucket for future photo uploads.

4. Do the same with `supabase/migrations/0002_media_storage.sql`. This puts
   photos and videos in that private storage bucket instead of inside the
   database rows (full-size drone photos are far too big to keep there), and
   lets a client who has entered a project's access code see that project's
   photos, and no one else's.

5. Do the same with `supabase/migrations/0003_share_links_markup_reports.sql`.
   This adds client share links (a link that opens one project on any device,
   no code to type), pins and notes on the imagery with client comments,
   measuring scales, and saved report designs. It also closes a gap in 0001
   that would have let someone other than you make a share link.

You can re-run these scripts safely later if a future update adds to them.
Run them in order. If you ever re-run 0002, run 0003 again after it, because
0002 resets the photo rule that 0003 extends to share links.

## 1b. Turn on anonymous sign-ins (for client photo access)

Clients don't have accounts. When one enters an access code, their browser
gets a throwaway anonymous session so the storage rules can let it see that
project's photos.

1. In Supabase, go to **Authentication** → **Sign In / Providers**.
2. Turn on **Allow anonymous sign-ins** and save.

Share links need this too: opening a link gives the browser the same kind of
anonymous session, tied to that one project.

If you skip this, clients still see project names, dates and figures, but no
photos. Anonymous sessions can't see anything on their own: the database only
lets them read a project after its access code has been entered.

## 2. Create your operator login

This replaces the `AMDG` passcode with a real account only you know the
password to.

1. In Supabase, go to **Authentication** → **Users** → **Add user**.
2. Enter your email and a password. Leave "Auto Confirm User" checked.
3. That's your sign-in for the "Admin sign-in" screen going forward.

**Use this one account on every device.** Each account only sees the
projects it created, so signing in with the same email on your laptop,
phone, and tablet is what gives you the whole project suite everywhere. A
second account would start out with an empty project list.

## 3. Get your API keys

1. In Supabase, go to **Project Settings** → **API**.
2. Copy the **Project URL** and the **anon / public** key (NOT the
   `service_role` key — that one must never be used in a browser app).

## 4. Set the environment variables

**On Vercel** (for the live site):
1. Go to vercel.com and open the project named **benchmark-aerial-final-bz37**.
   That's the one that builds this app (its Root Directory is
   `wisconsin-aerial`). The other project, **benchmark-aerial-final**, builds
   from the top of the repository, where there is no app, so it can't serve
   the site.
2. Go to **Settings** → **Environment Variables** and add both, ticking all
   three environments (Production, Preview, Development):
   - `VITE_SUPABASE_URL` = the Project URL from step 3
   - `VITE_SUPABASE_ANON_KEY` = the anon key from step 3
3. Redeploy (Deployments → the newest one → ⋯ → **Redeploy**). The keys are
   built into the site, so they only take effect after a new build.

**For local development** (optional, only if you run the site on your own
machine):
1. Copy `.env.example` to `.env.local` inside the `wisconsin-aerial` folder.
2. Fill in the same two values.
3. `.env.local` is already git-ignored — it will never get committed or
   pushed.

## 5. Check it worked, then move your existing projects over

1. Open the site. Under the sign-in box, the small grey line should read
   **"Build xxxxxxx · Cloud sync on"**. If it says "Saved on this device
   only", the keys aren't in the build yet (re-check step 4 and redeploy).
2. Sign in with the email and password from step 2.
3. Projects you created before this setup are stored only in the browser you
   made them in. Sign in **from that same browser** and a blue bar will offer
   to **Upload to cloud**. Click it once. The projects keep their access
   codes, so codes you've already given clients keep working, now from any
   device.

## Free plan limits to know about

Supabase's free plan (checked Dec 2026 on supabase.com/pricing) is enough for
this portal, with three limits that matter here:

- **1 GB of file storage.** Photos are stored at web size, about 0.5 to 1 MB
  each, so that's roughly 1,000 to 2,000 photos across all projects. Export a
  finished project's file and delete it from the portal to free space.
- **5 GB of downloads a month**, which covers clients opening projects.
- **A free project is paused after a week with no use.** While it's paused,
  sign-in and access codes stop working and the portal says it can't reach
  cloud storage. Restore it from the Supabase dashboard; nothing is lost.

## What changes once this is on

- "Admin sign-in" becomes an email + password form (your Supabase user).
- Projects and flights are stored in Supabase, so they show up the same way
  no matter which computer or browser you sign in from.
- The client "project access code" flow keeps working the same way for your
  clients — it now looks the code up in Supabase instead of the current
  browser's storage, which is what makes it actually usable across devices.
- Photos and videos you add are uploaded to the private `site-media` bucket,
  in a folder per project. Photos are stored at web size (2048 px on the long
  edge for processed flights, 4096 px for attached media), not as the full
  48 MP originals.
- Deleting a project does not yet delete its files from the bucket. You can
  clear a project's folder by hand under **Storage** → **site-media**.
- If you don't set these variables, none of the above changes — the site
  quietly falls back to the original passcode + browser-storage behavior.
- **Share links** (needs 0003): on a project, click **Share with client** →
  **Make a link and copy it**. Links can expire after 7, 30 or 90 days, and
  you can turn any link off from the same box. Anyone who has a link can open
  that project, so send it only to your client.
- **Markup & measure** (needs 0003): pins, notes and issue tags you mark as
  visible show in the client's **Map & notes** tab, where they can comment.
  Clients only ever see the notes you share and can't change them; comments
  are limited to 60 an hour per visitor.
