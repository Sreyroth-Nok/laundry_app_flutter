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
```

For a production build served from a different domain than the API, set `VITE_API_URL`
(see `.env.example`) and add the dashboard's origin to the backend's `CORS_ORIGINS`.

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

The map uses Leaflet with OpenStreetMap tiles (no API key) and loads only on `/register`.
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

### Roles

`src/app/pages.tsx` lists every screen with the roles allowed to open it. The sidebar and the
router are both built from it. The guards only decide what is **shown**; the backend checks
every request again.
