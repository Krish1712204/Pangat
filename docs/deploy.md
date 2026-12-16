# Deploying Pangat for a test launch

This puts Pangat on Vercel's free plan (Hobby) for a short test. Online payment is not part of it yet.

## Before you start

- A GitHub account with this project on it, a Vercel account, and the Supabase project.
- The Supabase project is in **Mumbai (ap-south-1)**. `vercel.json` runs our server code in Mumbai too (`bom1`), close to the database.
- The Node.js version comes from `package.json` (`"engines": { "node": "26.x" }`). Leave Vercel's Node.js setting alone.
- **Vercel's free plan is for non-commercial use only.** A test with friends is fine. A real restaurant paying you needs Vercel's Pro plan.
- **Supabase's free plan pauses a project after a week with no use.** If the site suddenly says it cannot load anything, open Supabase and press "Restore project".

### Your laptop and the test site share one database

`.env.local` on your laptop and the variables on Vercel point to **the same Supabase project**. So:

- Test orders, tables, staff and bills made on your laptop show up on the test site, and the other way round.
- Clearing a table on one clears it on the other.

That is fine for this test. **Before the first real restaurant, make a separate Supabase project for real data.** Run the SQL files on it in the order listed in `CLAUDE.md`, and give Vercel that project's address and keys. Keep the current project for testing on your laptop.

## The environment variables

| Name | What it is | Type in Vercel |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → Data API → Project URL | **Config**. Browsers see it. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys → publishable key (starts with `sb_publishable_`) | **Config**. Browsers see it. |
| `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys → secret key (starts with `sb_secret_`) | **Secret**. Never give it a `NEXT_PUBLIC_` name. |
| `SITE_URL` | This site's https address, for example `https://pangat-test.vercel.app`. A slash at the end is fine. | **Config** |

The build checks these for you and never prints their values:

- A missing or wrong Supabase variable **stops the build**, with a message saying which one and where to fix it.
- A secret key in the publishable key's place, or any secret-looking `NEXT_PUBLIC_` variable, **stops the build**. If that happens after something was already deployed, make a new secret key in Supabase.
- `SITE_URL` **missing**: the build carries on with a warning. Until it is set, table QR codes and printing are hidden, and no sign-up or password emails are sent, because their links would be wrong.
- `SITE_URL` **wrong** (not https, has a path, points to `localhost`): the build stops.

> **After you change any variable in Vercel, you must deploy again.** A deployment keeps the values it was built with. Changing a variable does nothing to deployments that already exist. Go to **Deployments**, open the newest one, press **⋯ → Redeploy**, and leave "Use existing build cache" unticked.

## Step by step on Vercel

1. Push the latest code to GitHub (`main`).
2. On vercel.com: **Add New → Project**, choose the GitHub repository, and press **Import**.
3. Framework: **Next.js** (found by itself). Leave the build settings as they are.
4. Open **Environment Variables** and add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`. Set the type of `SUPABASE_SECRET_KEY` to **Secret**, and the two `NEXT_PUBLIC_` ones to **Config**. Choose **Production** and **Preview** for each. Do not add `SITE_URL` yet: you do not know the address.
5. Press **Deploy**. The build log will show one warning: `SITE_URL is not set yet`. That is expected.
6. When it is done, copy the address Vercel gives you (for example `https://pangat-test.vercel.app`).
7. **Settings → Environment Variables**: add `SITE_URL` with that address, type **Config**, for Production and Preview.
8. **Deploy again** (Deployments → newest → ⋯ → Redeploy). The warning is gone now.
9. Check the region: **Settings → Functions** should show **Mumbai, India (bom1)**.
10. Do the Supabase steps below, then the 2-minute check.

## Supabase settings

In Supabase → **Authentication → URL Configuration**:

- **Site URL**: the same address as `SITE_URL`, for example `https://pangat-test.vercel.app`.
- **Redirect URLs**: add both of these:
  - `https://pangat-test.vercel.app/auth/confirm**` (your real address)
  - `http://localhost:3000/auth/confirm**` (so your laptop keeps working)

Supabase only sends people to addresses on this list. If a password reset email opens the wrong site, this list or `SITE_URL` is wrong.

In **Authentication → Sign In / Providers**:

- To stop new owners signing up during the test, turn off **Allow new users to sign up**. The sign-up page then says "New accounts are closed right now. Please contact us." within about a minute. Staff are still added by the owner on the Staff screen.

Supabase's built-in email sends only a few emails an hour. That is enough for this test, not for real use.

## The 2-minute check after each deployment

Open the site on a laptop with DevTools open (F12 → Console). Visit each of these. There must be **no red "Content Security Policy" errors**:

1. Sign in. Counter: turn on sound; you hear a beep.
2. Kitchen: the dot says **Live**.
3. Menu: open a dish, add a photo, save it. The photo shows.
4. Tables: QR codes show. **Print all** opens the print window.
5. A guest page (open a table's link on your phone): photos show.

## Undoing a bad deployment

**Quickest: Instant Rollback (about 1 minute).**

1. Vercel → your project → **Deployments**.
2. Find the deployment before the bad one, press **⋯ → Instant Rollback** (or use the button on the production deployment).
3. The site goes back at once. Nothing is rebuilt.

On the free plan you can only go back **one** deployment, to the one just before. After a rollback, Vercel stops putting new deployments live by themselves. When the fix is ready, push it, then open that deployment and press **⋯ → Promote**.

**Also undo the code**, so the next push does not bring the problem back:

```
git revert <the bad commit>
git push
```

**A rollback never undoes database changes.** If a bad deployment came with an SQL change you ran in Supabase, that change stays. Write the undo SQL before running any change, and test it on the laptop's project first.

## A 15-minute test for 5 people

**People and devices**

| Who | Device | Signs in as |
| --- | --- | --- |
| A, owner | laptop | owner |
| B, counter | tablet or laptop | counter staff (added by A on the Staff screen) |
| C, kitchen | tablet, sound on | kitchen staff |
| D, guest | own phone, **mobile data, not Wi-Fi** | no login |
| E, guest | own phone, on the restaurant Wi-Fi | no login |

**Before you start (owner, the day before):** add 4 tables and about 8 dishes with photos, in at least 2 stations. Add B and C as staff. Print 2 table cards, or open the cards on screen.

**Minute by minute**

| Time | What happens | Check |
| --- | --- | --- |
| 0–2 | B opens Counter, C opens Kitchen. Both press **Turn on sound**. | Both show **Live**. |
| 2–4 | D scans Table 1, E scans Table 2. Each orders 2–3 dishes, one with a note. | Each phone shows a 4-digit code. |
| 4–5 | B matches both codes and approves. | The counter chimes for each order. The kitchen chimes, and tickets appear in New. |
| 5–8 | C taps **Start cooking**, then **Mark ready**, then **Mark served** on each ticket. Once, C presses **Undo** within 5 seconds. | The guest phones show the steps change. Undo keeps the ticket in Ready. |
| 8–9 | D orders again. B rejects it once. D sends it again, and B approves. | D's phone says the order was not accepted, then shows the new code. |
| 9–10 | E presses **Call waiter**. | The counter shows "Table 2 is calling a waiter". B presses **Waiter sent**. |
| 10–12 | D presses **Pay at counter**. B gives 10% discount and takes Cash. B opens **Print bill**. | The bill on D's phone and the counter match to the paisa. |
| 12–13 | B presses **Clear table** for Table 2 while one of its tickets is still in Ready. | A warning appears first. |
| 13–15 | Everyone writes down anything slow, confusing or wrong. A checks Vercel → Logs for red errors. | |

**Write down:** how long from Approve until the ticket showed in the kitchen (should be 1–2 seconds), any message that was not clear, anything that needed a page refresh, and the phone model of anyone with a problem.

## Later, when online payment is added

The security headers in `lib/security-headers.ts` allow only our own site and Supabase. Razorpay's checkout needs its own addresses added there (scripts, frames and connections), and `payment=()` in Permissions-Policy changed. Do that together with the payment step.
