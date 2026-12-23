# WashMate Dashboard

One React + TypeScript app for **shop owners, shop staff and the Super Admin** (PRD 2.1).
After login it shows only the screens the user's role may use. Customers use the mobile app.

Stack: Vite, React 19, React Router 8, TanStack Query 5, Tailwind CSS 4, Leaflet, Vitest.
Needs Node 20.19+ (Vitest 4 and jsdom 27 are pinned because newer ones need Node 22).

## Run

The backend must be running on port 8000 (`uvicorn app.main:app --reload` in `../backend`).

```bash
npm install
npm run dev          # http://localhost:5173
```

In development Vite forwards `/api` and `/uploads` to `http://127.0.0.1:8000`, so the browser sees
one site and no CORS is needed. Point it elsewhere with `WASHMATE_API=http://host:port npm run dev`.

To log in you need a dashboard account: register a shop at /register, or create a Super Admin
with `python -m scripts.create_super_admin ...` in `../backend` (see its README).

## Check

```bash
npm test             # Vitest (jsdom)
npm run typecheck    # tsc
npm run lint         # oxlint
npm run build        # production build into dist/
npm run preview      # serve dist/ on http://localhost:4173, /api and /uploads forwarded like in dev
```

## Deploy

`npm run build` makes static files in `dist/`. Any web server can serve them; two things matter.

**1. Deep links must get `index.html`.** The dashboard does its own routing, so a reload on
`/shop/orders/12` asks the server for a file that doesn't exist. Answer every unknown path with
`index.html` (nginx: `try_files $uri /index.html;`). Files in `dist/assets/` have a content hash in
their name: cache them for a long time, but don't cache `index.html`, or browsers keep an old build.

**2. The browser must reach the API.** Pick one:

- **Same site (recommended).** Serve the dashboard and forward `/api` and `/uploads` to FastAPI
  from the same domain, the way Vite does in development. No CORS, nothing to configure in the build.

  ```nginx
  location /api/     { proxy_pass http://127.0.0.1:8000; }
  location /uploads/ { proxy_pass http://127.0.0.1:8000; }
  location /         { root /var/www/washmate-dashboard; try_files $uri /index.html; }
  ```

- **API on another domain.** Build with `VITE_API_URL=https://api.example.com npm run build`
  (see `.env.example`; the value is baked into the build) and add the dashboard's origin, e.g.
  `https://dashboard.example.com`, to the backend's `CORS_ORIGINS`. Uploaded images are then loaded
  from that domain too (`fileUrl()` in `src/api/client.ts`).

### Loading and errors

- **Pages load on demand.** Each screen is its own small file (`page()` in `src/app/pages.tsx`), so
  the first load carries only React, the router and the login page; the map library (Leaflet) is
  fetched only on the two screens with a map. A spinner shows while a page arrives.
- **A crash shows an error page, not a blank screen** (`src/app/RouteError.tsx`): "Page not found",
  or "Something went wrong" with Reload and "Go to your dashboard". The menu stays usable.
- **After a new deploy**, a tab opened before it may ask for page files that no longer exist. The
  error page recognises this and says "The dashboard has been updated", with a Reload button.
- **Accessibility:** a "Skip to main content" link is the first thing Tab reaches; after moving to
  another page the focus goes to the page (so screen readers read it); the tab title names the page
  and, like the menu, counts what needs attention, e.g. `(2) Orders · WashMate`.
- **Phones:** the menu folds behind a "Menu" button below 1024 px; wide tables scroll sideways inside
  their card (`<Card scroll>`), the page itself never does.

## How it is organised

```
src/
  api/        client.ts (fetch + errors + token refresh), session.ts (where tokens live),
              endpoints.ts (one function per endpoint), queries.ts (TanStack Query hooks), types.ts
  auth/       AuthProvider (who is logged in), guards (RequireAuth, RequireRole), roles
  app/        pages.tsx (THE table of screens and their roles), routes.tsx, queryClient.ts
  layout/     AppLayout (sidebar + header), ShopStatusBanner
  pages/      one component per screen
  components/ shared UI (Button, TextField, Alert, Card...)
  test/       fake backend + render helper
```

### Login and tokens

- The **access token** (15 min) lives only in memory. The **refresh token** (30 days) is in
  localStorage so a reload keeps you logged in.
- When the API answers `401 TOKEN_EXPIRED`, the client refreshes once and repeats the request.
  Parallel requests share one refresh, and tabs take turns with a Web Lock, because the backend
  rotates refresh tokens and treats reuse as theft (it would log the user out everywhere).
- A rejected refresh token, any other 401, or `ACCOUNT_SUSPENDED` ends the session and the login
  page explains why. Network errors keep the session.
- Logging out in one tab logs out the others. The query cache is cleared whenever the user changes.
- Trade-off: a token in localStorage can be read by injected script (XSS). React escapes output and
  the app renders no raw HTML; moving the refresh token to an httpOnly cookie is the stronger
  option if the backend later supports it.

### Public pages

| Page | What it does |
|---|---|
| `/login` | Phone or email + password. Customers are refused (they use the mobile app). |
| `/register` | Shop owner sign-up (FR-07): owner, shop, map pin, photo, optional business document. Creates a PENDING shop and logs the owner in, then uploads the images. |
| `/forgot-password` | Sends a 6-digit code by email. Always the same answer, like the API. |
| `/reset-password` | Code + new password. Logs out every device; the user logs in again. |

Form errors: the browser checks first (`src/pages/register/validate.ts`); the backend's 422 details
(`loc: ["body","owner","phone"]`) and conflicts (`PHONE_TAKEN`) are shown under the matching field
(`src/api/formErrors.ts`).

The map uses Leaflet with OpenStreetMap tiles (no API key) and loads only on `/register` and `/shop/profile`.
The public OSM tile servers are for light use; for production traffic, use a tile provider account.
In development, codes are printed in the backend log (`EMAIL_BACKEND=console`).

### Shop setup (owner only)

| Page | API | Notes |
|---|---|---|
| `/shop/profile` | `PUT /my-shop` (whole form), `POST /my-shop/image`, `POST /my-shop/document`, `GET /my-shop/document`, `POST /my-shop/resubmit` | The document is private: downloaded with the token and shown as a blob, never linked. Resubmit only for REJECTED shops. |
| `/shop/hours` | `PUT /my-shop/opening-hours` | Always all 7 days; closing must be after opening (no overnight). Unset days start at 08:00–18:00. |
| `/shop/services` | `GET/POST /my-shop/services`, `PUT /…/{id}`, `PATCH /…/{id}/active` | No delete (past orders use services): switch off instead. Warns when no service is active (FR-11). |
| `/shop/staff` | `GET/POST /my-shop/staff`, `DELETE /…/{user_id}` | Removing asks first; the backend ends their sessions. |

The overview shows a setup checklist (active service, hours, photo; document optional) until done.
After a change that returns the shop, the answer is written into the query cache, so the banner,
checklist and forms all update without another request.

### Orders (owner and staff)

| Page | API | Notes |
|---|---|---|
| `/shop/orders` | `GET /my-shop/orders?status=&from=&to=&page=` | Filters live in the URL (shareable, survive reload). Refreshes every 30 s. |
| `/shop/orders/:id` | `GET /orders/{id}`, `GET /orders/{id}/history` + the actions below | Only the actions the status allows are shown (`orderStatus.ts` mirrors the backend's state machine). |

| Action | API | When |
|---|---|---|
| Confirm / reject (reason) | `PATCH /orders/{id}/status` | PENDING |
| Approve / decline cancellation | `POST /orders/{id}/cancellation-request/decision` | CANCELLATION_REQUESTED |
| Picked up, ready, out for delivery, delivered | `PATCH /orders/{id}/status` | in order; "ready" needs a delivery slot |
| Actual weight | `PATCH /orders/{id}/weight` | PICKED_UP or PRICE_APPROVAL_PENDING; > 120 % of the estimate → customer must approve |
| Customer's price answer (phone) | `POST /orders/{id}/price-approval` | PRICE_APPROVAL_PENDING; decline = only the delivery fee |
| Delivery slot (≤ 4 h, future, ≤ 14 days) | `PATCH /orders/{id}/delivery-slot` | PROCESSING or READY_FOR_DELIVERY |
| Cash collected | `PATCH /payments/{id}/status` | out for delivery / delivered, or cancelled with a fee; asks first |

- **Badge:** the menu's Orders link and the tab title count new orders + cancellation requests
  (`page_size=1`, read `total`), every 30 s, also while the tab is in the background.
- **Times** are shown and entered in Cambodia time (`src/lib/time.ts`), whatever the computer's time zone.
- **Someone else acted first (409):** the panel shows the backend's message at the top and reloads
  the order, so the buttons match its real status.

### Notifications, reviews and reports

| Page | API | Who | Notes |
|---|---|---|---|
| Bell in the top bar | `GET /notifications/unread-count` | everyone | Polled every 30 s, also in a background tab. |
| `/notifications` | `GET /notifications?unread=&page=`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all` | everyone | Opening one marks it read and goes to its order, the reviews (new review) or the overview (shop news). `?unread=1` in the URL. |
| `/shop/reviews` | `GET /my-shop/reviews?page=` + the shop's `avg_rating`/`review_count` | owner, staff | Hidden reviews are listed but marked: customers don't see them and they don't count in the average. |
| `/shop/reports` | `GET /my-shop/reports?from=&to=` | owner | Presets or any range up to 366 days (checked before sending). Orders count on the booking day; money and kg on the day the cash was collected. |

The revenue chart is plain SVG (no chart library): one colour (brand-600, which passes contrast on
white), a column per day, or per week past 62 days. Hover, or focus it and use ←/→/Home/End, to
read a value; "Show as table" lists every number.

### Super Admin

| Page | API | Notes |
|---|---|---|
| `/admin` | `GET /admin/dashboard?from=&to=` | FR-55. Same period filter as the shop's Reports. Shop counts and the customer total are all-time. |
| `/admin/shops` | `GET /admin/shops?status=&q=&page=` | Waiting shops first. The menu item and tab title count them (every 30 s). |
| `/admin/shops/:id` | `GET /admin/shops/{id}`, `GET /admin/shops/{id}/document`, `PATCH /admin/shops/{id}/status` | Approve / reactivate ask first; reject / suspend need a reason (the owner gets it). A REJECTED shop has no actions: its owner resubmits. |
| `/admin/users` | `GET /admin/users?role=&status=&q=`, `PATCH /admin/users/{id}/status` | Suspending logs the user out everywhere. Super Admins can't be suspended here. |
| `/admin/orders` | `GET /admin/orders?status=&q=&from=&to=&shop_id=` | Read-only. `/admin/orders/:id` is the shop's order page without actions. |
| `/admin/reviews` | `GET /admin/reviews?hidden=&max_rating=&shop_id=`, `PATCH /admin/reviews/{id}/hidden` | Hidden reviews leave the shop's public page and its rating. |
| `/admin/settings` | `GET /admin/settings`, `PUT /admin/settings` | The price approval threshold (PRD 5.3, default 20 %): 0–100, one decimal, checked before sending. A worked example ($10.00 estimate) follows what is typed. Applies from the next weighing. |

### Roles

`src/app/pages.tsx` lists every screen with the roles allowed to open it. The sidebar and the
router are both built from it. The guards only decide what is **shown**; the backend checks
every request again.
