# Before launch: rate limiting the guest pages

Not built yet. This is the plan.

## Why

Guest pages have no login. Anyone who has seen a table's QR code can call:

| Endpoint | What it does |
| --- | --- |
| `POST /t/<token>/api/order` | `place_order` |
| `POST /t/<token>/api/request` | `guest_request` (Call waiter, Pay at counter) |
| `GET /t/<token>/api/status` | reads the visit, orders and bill |
| `GET /t/<token>` | the menu page |

The database already stops a 4th **waiting** order in one table visit. That does not stop:

- a script placing 3 orders on every table, again and again after staff reject them;
- someone pressing Call waiter hundreds of times;
- a broken or hostile phone polling the status thousands of times a minute, which costs database time for every restaurant;
- someone guessing tokens. Tokens are random UUIDs, so guessing will not work, but the attempts still cost us.

Rate limits must live in a **shared store** (Upstash Redis, Vercel KV, or the Vercel Firewall), never in server memory. Vercel runs many copies of the app, and each copy forgets on restart.

## Who shares an IP address

- **All guests in one restaurant** usually share the restaurant's Wi-Fi, so they share one public IP.
- **Mobile networks** (Jio, Airtel, Vi) put thousands of phones behind a few IPs (carrier-grade NAT).

So a low limit per IP would block real guests. The main limit is **per table token**, with a much higher limit per IP only to stop floods.

## The limits

Sliding windows. All numbers are a starting point: watch the logs in the first weeks and adjust.

### Per table token (the main limit)

One table has at most about 10 guests' phones.

| Endpoint | Limit per token | Why |
| --- | --- | --- |
| `GET /api/status` | **240 / minute** | 10 phones × 12 checks a minute (every 5 s) × 2 for slack |
| `POST /api/order` | **20 / minute**, **120 / hour** | real tables place a few orders an hour; retries reuse the request_id |
| `POST /api/request` | **10 / minute** | Call waiter and Pay at counter |
| `GET /t/<token>` | **120 / minute** | page loads and refreshes |

### Per IP (only to stop floods)

High, because a whole restaurant or a mobile network can share one IP.

| Endpoint | Limit per IP |
| --- | --- |
| `GET /api/status` | **3,000 / minute** |
| `POST /api/order` | **300 / minute** |
| `POST /api/request` | **300 / minute** |
| Unknown or invalid tokens (404 answers) | **60 / minute**: guessing tokens gives only 404s, so cut it short |

### Per restaurant (protects the kitchen)

| What | Limit |
| --- | --- |
| Orders placed across all tables | **300 / hour**, with an alert at 150 |

## What the guest sees when limited

- `429 Too Many Requests` with a `Retry-After` header.
- The phone shows: "Too many tries. Please wait a moment, or ask our staff."
- **Orders:** a 429 is a *clear refusal*. The phone unlocks the cart and gets a new request_id next time. It must **not** be treated as "unknown", or the cart would stay locked.
- **Status checks:** the phone simply waits for the next 5-second tick.

## How to build it

1. **Shared store.** Add Upstash Redis through the Vercel Marketplace, with `@upstash/ratelimit`. Keys:
   - `rl:token:<token>:<endpoint>`
   - `rl:ip:<ip>:<endpoint>`
   - `rl:restaurant:<restaurantId>:orders`
2. **Where it runs.**
   - Token and IP limits: in `proxy.ts`, for `/t/*`, before any database work.
   - The per-restaurant limit: in `lib/guest.ts` (`placeGuestOrder`), because only the server knows the restaurant.
3. **The IP** comes from the `x-forwarded-for` header that Vercel sets (first entry). Never trust an IP sent in the body.
4. **Fail open on store errors.** If Redis is down, allow the request and log it. The database's 3-waiting-orders rule still protects orders.
5. **Vercel Firewall** (dashboard, no code): add a rule as a second guard, for example 6,000 requests a minute per IP on `/t/*`.
6. **Bots.** If fake orders appear, add Cloudflare Turnstile to Place order only.
7. **Alerts.** Alert when one restaurant has more than 30 waiting orders, or a token hits its limit more than 10 times an hour.

## Also before launch

- Set `SITE_URL` to the real https address, then print the table cards.
- Run the guest pages over https only. The visit cookie is `secure` on https.

# Before launch: automatic KOT printing

Not built yet. This is the plan.

## Today

Each ticket on the Kitchen screen has **Print KOT**. It opens an 80 mm page with large text and no prices, and the print window opens by itself. Someone still has to choose the printer and tap Print.

The Kitchen screen is the real record. Printing is only a helper: if the printer is out of paper or switched off, every ticket is still on the screen.

## Option 1: no print window (quick, still one tap)

Use a small Windows or Linux PC, or a mini PC, beside the pass, with a network or USB 80 mm thermal printer.

1. Make the thermal printer the computer's **default printer**, with paper width 80 mm and margins at their smallest.
2. Start Chrome with `--kiosk-printing`. Chrome then prints straight to the default printer, with no print window.
3. Open the Kitchen screen in that Chrome and sign in as a kitchen staff member.

Now **Print KOT** prints at once. It is still a tap per ticket, not automatic.

## Option 2: a print bridge (fully automatic)

A small program on a PC or Raspberry Pi on the restaurant's network:

1. It signs in as its own **kitchen** staff account (add one on the Staff screen). It must never use the Supabase secret key.
2. It listens for new tickets through Supabase Realtime, the same way the Kitchen screen does (table `kots`).
3. For each new ticket it reads the table, KOT number, station, time, note and the dishes' name, options and quantity. It never reads prices.
4. It sends the ticket to the printer as ESC/POS (most thermal printers listen on port 9100). One printer per station is easy: keep a list of station → printer address.

Ready-made tools such as PrintNode or QZ Tray can do the printing part.

## Stopping double prints (needs a database change)

The bridge must remember which tickets it printed. **Today the database has nowhere to store that.** Until there is, the bridge keeps its own list and prints only tickets created after it started, so a restart never prints old tickets again. A lost ticket can always be printed again with Print KOT.

The proper fix is a database change, to be agreed first: a `printed_at` column on `kots`, set only through a new database function that kitchen staff may call.

## Test before launch

- Two orders approved within a second: two tickets, in order.
- Printer off or out of paper: the Kitchen screen still shows every ticket, and nothing is lost.
- Internet down for a minute: when it returns, tickets from that minute print once, not twice.

# Before launch: what kitchen staff can read through the database

## Bills and payments: fixed

`supabase/003_private_bills.sql` replaced the "staff can read" rule on `bills` and `payments` with "owner and counter can read". Kitchen staff can no longer read invoices, totals, payment methods or online payments, through the app or straight through the Supabase API. Live updates for `bills` follow the same rule, so they no longer reach kitchen staff either.

The Kitchen screen and the printed KOT never read bills or payments, so they work as before.

## Still open: dish prices and order codes

**Not fixed yet. Fixing it needs another database change.**

The Kitchen screen and the printed KOT never show prices: they never even ask the database for them. But the rule "staff can read" in `supabase/schema.sql` still lets **owner, counter and kitchen** staff read every other table of their restaurant. A kitchen staff member who signs in gets their own access token. With it and the public Supabase address and key (both are in every browser), they can ask the Supabase API directly and read:

- `order_items.unit_paise`: what each guest paid for each dish;
- `orders.code`: the 4-digit codes of waiting orders. They still cannot approve an order, because `approve_order` allows only owner and counter staff.

### The fix (database change, to be agreed first)

1. Row rules cannot hide one column. Either take away direct reading of those columns from kitchen staff (column grants, with the counter reading them through a database function), or give the kitchen a view with no price or code columns.
2. Then check again that the Counter, Kitchen and Menu screens still load for each role.
