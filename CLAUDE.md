# Pangat

QR table ordering for restaurants in India. Guests scan a table QR, order from their phone, staff approve the order with a 4-digit code, the kitchen cooks, and the guest pays.

## Stack
Next.js (App Router, TypeScript, Tailwind), Supabase (Postgres, Auth, Realtime, Storage), Razorpay, Vercel.

## Files to read first
- `supabase/schema.sql`: the real database. Read it before any data work. Do not invent columns.
- `supabase/002_bill_details.sql`: adds the restaurant name, address, GSTIN, table label and discount percent to `bills`, filled in by the database. Printed bills use these saved values.
- `design/demo.html`: the clickable demo. Match its screens, words, colours and fonts (Baloo 2, Mukta). Do not copy its JavaScript: the demo has no real data.

## New Supabase project
Run these in the SQL Editor, in this order: `supabase/schema.sql`, then `supabase/storage.sql`, then `supabase/002_bill_details.sql`, then `supabase/003_private_bills.sql`.

## Rules that must never break
1. Guests have no login and never talk to Supabase directly. Their pages call our Next.js server only.
2. The Supabase secret key and Razorpay secret are used only in server files that import `server-only`. Never use `NEXT_PUBLIC_` for them.
3. Never accept a price, total or restaurant id from the browser. Prices and totals come from `place_order` and `calc_bill` (guest pages, on our server) or `staff_bill` (staff pages).
4. Change orders, tickets, bills and tables only through the database functions: `place_order`, `approve_order`, `reject_order`, `move_kot`, `set_available`, `set_discount`, `take_payment`, `confirm_online_payment`, `clear_table`, `waiter_sent`, `guest_request`.
5. Staff pages use the signed-in user's Supabase client, so the security rules apply. The secret key may be used in only two server-only files, and nowhere else:
   - `lib/staff-admin.ts`, to manage staff: list their emails, add them, remove them, and set or clear the "must set own password" mark. Before listing, adding or removing, check on the server that the caller is the owner of that restaurant. A person may clear only their own mark, and only after our server has changed their password.
   - `lib/guest.ts`, for all guest page database work. Find the restaurant and table only from the QR token, and show a visit's orders and bill only to the phone whose cookie holds that visit.
6. Money is whole paise (integers). Format as rupees only when showing it.
7. An online payment counts only after our server checks the Razorpay webhook signature. The browser's "success" message proves nothing.

## How to work
- One step at a time. Explain the plan in simple English before writing code.
- After each step run the type check, lint and build, then tell me how to test it by hand.
- Show database errors as friendly messages. Every screen needs loading, empty and error states.
- Never commit `.env.local`.
- Commit directly to `main` and push, but only after I approve each step. No feature branches until I say otherwise.
