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
