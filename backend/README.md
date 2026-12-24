# WashMate Backend (FastAPI)

## Setup

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows
source .venv/Scripts/activate
pip install -r requirements.txt
copy .env.example .env          # then edit the database settings
```

## Database

Uses XAMPP's MariaDB (MySQL-compatible) on port 3306. Start MySQL in the XAMPP
Control Panel, create an empty `washmate` database (utf8mb4), then:

```bash
alembic upgrade head                                   # create / update all tables
alembic revision --autogenerate -m "describe change"   # after changing a model
alembic downgrade -1                                   # undo the last migration
```

After `--autogenerate`, open the new file in `alembic/versions/` and check it.
MariaDB refuses to drop an index a foreign key uses, so in `downgrade()` remove
`op.drop_index(...)` lines that come right before an `op.drop_table(...)` of the same table.

## Run

```bash
uvicorn app.main:app --reload --port 8000
```

- Health check: http://127.0.0.1:8000/api/health
- Database check: http://127.0.0.1:8000/api/health/db
- API docs (Swagger): http://127.0.0.1:8000/docs

## Create the Super Admin

Super Admins are never created through the API. Run once:

```bash
python -m scripts.create_super_admin --name "Admin" --phone 012345678 --email admin@example.com
```

## Auth endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /api/auth/register | name, phone, email?, password | tokens + user (201) |
| POST | /api/auth/login | identifier (phone or email), password | tokens + user |
| POST | /api/auth/refresh | refresh_token | new tokens + user |
| POST | /api/auth/logout | refresh_token | 204 |
| GET | /api/auth/me | (Bearer access token) | user |

In Swagger (`/docs`), log in, copy `access_token`, click **Authorize** and paste it.

## Shop endpoints

| Who | Endpoints |
|---|---|
| Anyone (customers) | `GET /api/shops?q=&lat=&lng=&sort=distance\|price\|rating\|name&min_rating=&max_price=&page=&page_size=`, `GET /api/shops/{id}`, `GET /api/shops/{id}/services` |
| New shop owner | `POST /api/auth/register-shop` `{owner: {...}, shop: {...}}` (shop starts PENDING) |
| Owner + staff | `GET /api/my-shop`, `GET /api/my-shop/services` |
| Owner only | `PUT /api/my-shop`, `PUT /api/my-shop/opening-hours`, `POST /api/my-shop/resubmit`, `POST /api/my-shop/image`, `POST\|GET /api/my-shop/document`, `POST\|PUT\|PATCH /api/my-shop/services...`, `GET\|POST\|DELETE /api/my-shop/staff...` |
| Super Admin | `GET /api/admin/shops?status=&q=`, `GET /api/admin/shops/{id}`, `GET /api/admin/shops/{id}/document`, `PATCH /api/admin/shops/{id}/status` `{action: approve\|reject\|suspend\|reactivate, reason}` |

## Booking endpoints

| Who | Endpoints |
|---|---|
| Customer | `GET\|POST /api/me/addresses`, `PUT\|DELETE /api/me/addresses/{id}` |
| Anyone | `GET /api/shops/{id}/pickup-slots` (today + 7 days, 2-hour windows), `POST /api/orders/quote` `{service_id, estimated_weight}` |
| Customer | `POST /api/orders` + header `Idempotency-Key: <uuid>` (201 new, 200 same key replayed), `GET /api/orders?status=` |
| Customer, its shop, Super Admin | `GET /api/orders/{id}`, `GET /api/orders/{id}/history` |
| Shop owner + staff | `GET /api/my-shop/orders?status=&from=&to=`, `PATCH /api/orders/{id}/status` `{status: CONFIRMED\|REJECTED, reason}` |

## Order lifecycle endpoints

| Who | Endpoint | When |
|---|---|---|
| Customer | `POST /api/orders/{id}/cancel` `{reason}` | PENDING |
| Customer | `POST /api/orders/{id}/cancellation-request` `{reason}` | CONFIRMED |
| Shop | `POST /api/orders/{id}/cancellation-request/decision` `{approve, note}` | CANCELLATION_REQUESTED |
| Shop | `PATCH /api/orders/{id}/status` `{status}` | CONFIRMED, REJECTED, PICKED_UP, READY_FOR_DELIVERY, OUT_FOR_DELIVERY, DELIVERED |
| Shop | `PATCH /api/orders/{id}/weight` `{actual_weight}` | PICKED_UP (or correcting during PRICE_APPROVAL_PENDING) |
| Customer, or shop for the customer | `POST /api/orders/{id}/price-approval` `{approve, note}` | PRICE_APPROVAL_PENDING |
| Shop | `PATCH /api/orders/{id}/delivery-slot` `{start, end}` | PROCESSING, READY_FOR_DELIVERY |
| Shop | `PATCH /api/payments/{payment_id}/status` `{status: "PAID"}` | OUT_FOR_DELIVERY, DELIVERED, or CANCELLED with a delivery fee due |
| Customer, its shop, Super Admin | `GET /api/orders/{id}/payment` | any |

`PROCESSING` (after weighing) and `COMPLETED` (delivered + paid) are set automatically.
The price-approval limit is the `price_approval_threshold_pct` row in `platform_settings` (default 20).

## Reviews and notifications

| Who | Endpoint |
|---|---|
| Customer | `POST /api/orders/{id}/review` `{rating 1-5, comment}`: once, COMPLETED, within 30 days (`can_review` on the order says if allowed) |
| Anyone | `GET /api/shops/{id}/reviews` (shop detail also has `recent_reviews`) |
| Shop owner + staff | `GET /api/my-shop/reviews` (includes hidden ones) |
| Super Admin | `GET /api/admin/reviews?shop_id=&hidden=&max_rating=`, `PATCH /api/admin/reviews/{id}/hidden` `{hidden}` |
| Any logged-in user | `GET /api/notifications?unread=`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/{id}/read`, `PATCH /api/notifications/read-all` |

## Reports and administration

| Who | Endpoint |
|---|---|
| Shop owner | `GET /api/my-shop/reports?from=&to=`: orders by status (by booking day); paid revenue, completed orders, kg and revenue per day (by the day cash was collected) |
| Super Admin | `GET /api/admin/dashboard?from=&to=`: shops by status, customers, orders by status, order value per day, paid revenue |
| Super Admin | `GET /api/admin/users?role=&status=&q=`, `GET /api/admin/users/{id}`, `PATCH /api/admin/users/{id}/status` `{action: suspend\|reactivate}` |
| Super Admin | `GET /api/admin/orders?shop_id=&status=&q=&from=&to=` (open one with `GET /api/orders/{id}`) |
| Super Admin | `GET /api/admin/settings`, `PUT /api/admin/settings` `{price_approval_threshold_pct}` (0–100, one decimal; default 20). Applies from the next weighing; orders already waiting for approval stay waiting. |

Report ranges are Cambodian calendar days, both ends included; default the last 30 days, max 366.
Suspending a user logs them out everywhere immediately. Super Admins can't be suspended through the API.

All datetimes are returned in Cambodia time with the offset, e.g. `2026-12-23T09:00:00+07:00`.
Send `pickup_slot_start` exactly as `pickup-slots` returned it.

Money and coordinates are returned as strings (`"1.50"`) so no precision is lost.
Uploaded shop images are served at `/uploads/...`; business documents are only
available through the owner and admin document routes.

## Uploaded files

Photos and business documents are stored **in the database** (table `stored_files`), not on
disk, so the API also runs on hosts whose disk is wiped on restart (e.g. Render's free plan).
They are checked and re-saved as JPEG (photos 1200 px wide, documents 2000 px), so each is a
few hundred KB. `/uploads/<key>` serves public photos with a one-year cache (every upload gets
a new name); documents never have a public URL.

Upgrading from a version that saved files in the `uploads/` folder: run once

```bash
python -m scripts.import_uploads
```

It copies the files into the database under the same names, so existing photo URLs keep
working. Running it again skips files already imported. Then the `uploads/` folder can go.

## Password reset and rate limits

| Endpoint | What it does |
|---|---|
| `POST /api/auth/password/forgot` `{email}` | Always `202` with the same message; if the account exists and is active, emails a 6-digit code |
| `POST /api/auth/password/reset` `{email, code, new_password}` | `204` on success; any problem gives `400 INVALID_RESET_CODE` |

- A code lasts `RESET_CODE_MINUTES` (15), works once, and is burned after 5 wrong tries.
  Asking again replaces the old code. Only an HMAC of the code is stored.
- A successful reset logs the user out on every device (all refresh tokens revoked).
- Email: `EMAIL_BACKEND=console` (default) prints the code in the server log, which is useful in
  development. Tests use `memory`. For real email, choose one:
  - `smtp`: set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_STARTTLS`, `EMAIL_FROM`.
  - `brevo`: sends through Brevo's HTTPS API, for hosts that block SMTP ports (Render's free plan
    does). Set `BREVO_API_KEY` (Brevo → SMTP & API → API keys) and `EMAIL_FROM`, whose address must
    be a verified sender in Brevo (Senders). Brevo's free plan allows 300 emails a day.
  - Sending happens after the response; a failure is logged (`journalctl` / the host's log),
    never shown to the user, so "forgot password" always gives the same answer.

Limits (sliding windows; exceeded means `429 RATE_LIMITED` plus a `Retry-After` header in seconds):

| What | Default |
|---|---|
| Login attempts per IP | 30 / minute |
| Failed logins per account (any phone/email spelling) | 5 / 15 minutes |
| Reset emails per address | 3 / 15 minutes |
| Forgot/reset requests per IP | 20 / minute |

The limiter lives in memory, so it resets when the server restarts and is per process.
That is fine for one uvicorn worker. With several workers or servers, move it to Redis.
Behind a reverse proxy, run uvicorn with `--proxy-headers` so the real client IP is used.

## Test

```bash
pytest
```

Tests use a separate database, `washmate_test`, which is created and migrated
automatically and emptied after each test. Your `washmate` data is never touched.

## Structure

```
backend/
  app/
    main.py            # creates the FastAPI app
    core/config.py     # settings from .env
    core/security.py   # password hashing, JWT and refresh-token helpers
    core/errors.py     # AppError + one JSON error format for the whole API
    core/phone.py      # phone number normalization (+855...)
    db/base.py         # SQLAlchemy Base, id and timestamp columns
    db/session.py      # engine and get_db() request dependency
    models/            # one file per table group (PRD Section 9)
    schemas/           # request/response shapes (Pydantic)
    services/          # business logic, called by routes
  scripts/             # one-off commands (create_super_admin)
    api/router.py      # collects all route modules under /api
    api/deps.py        # CurrentUser, require_roles, ShopCtx, ShopOwnerCtx
    api/routes/        # one file per feature (health, auth, shops, ...)
  alembic/versions/    # database migrations
  tests/
```
