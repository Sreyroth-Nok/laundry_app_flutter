# Deploy WashMate on Render (free, no card)

```
Browser / mobile app
   ├─▶ https://washmate-dashboard.onrender.com   dashboard (Render static site, always on)
   └─▶ https://washmate-api.onrender.com         API (Render free web service, Singapore)
                                         └─▶ TiDB Cloud Starter (MySQL-compatible, Singapore)
                                         └─▶ Brevo HTTPS API (password reset emails)
```

Everything is free: Render (free web service + static site), TiDB Cloud Starter (spending limit
$0), Brevo (300 emails a day). Photos and documents are stored in the database, because a free
Render service loses its disk on every restart.

**What to expect from the free plan:**

- **The API sleeps** after 15 minutes without requests. The next request wakes it, which takes
  about a minute. While someone has the dashboard open, it checks for new orders every 30 seconds,
  which keeps the API awake.
- **One login takes a moment.** The free service has 0.1 of a CPU, and checking a password is
  deliberately slow work. `BCRYPT_ROUNDS=10` keeps it to about a second.

The configuration is in [`render.yaml`](../render.yaml) at the top of the repository. Render reads
it and creates both services. No secrets are in that file: you type them into Render's dashboard.

---

## Step 5.1. Brevo: verified sender and API key

1. Log in at brevo.com. Open **Senders, Domains & Dedicated IPs → Senders → Add a sender**.
   Enter the name `WashMate` and the email address the codes should come from, e.g. your Gmail.
   Brevo sends that address a code: enter it to verify the sender.
2. **SMTP & API → API keys → Generate a new API key**, name it `washmate-render`. Copy the key
   (it starts with `xkeysib-`) and keep it for Step 5.3. It's shown only once.

Emails from a free address (Gmail, Outlook) sent through Brevo may land in **spam**. That's normal
without your own domain. Tell testers to check their spam folder.

---

## Step 5.2. Push the code to GitHub

Render deploys from your GitHub repository (`Sreyroth-Nok/laundry_app_flutter`). Commit the
current work, including `render.yaml`, and push:

```bash
cd D:/Beltie-IU/MyProject/laundry_shop
git status                      # check: no .env files listed (they are ignored)
git add -A
git commit -m "Deploy to Render: uploads in database, Brevo email, TiDB TLS, render.yaml"
git push
```

The repository is **public**, so anyone can read the code. That's fine, because secrets never go
in it. To make it private: GitHub → repository → **Settings → Danger Zone → Change visibility**.
Render works with private repositories too.

---

## Step 5.3. Create both services on Render

1. Sign up at **render.com → Get Started**, choosing **GitHub** (no card needed for the free plan;
   if Render asks for one for verification, stop and tell me).
2. **New + → Blueprint**. Connect GitHub when asked, and allow access to
   `laundry_app_flutter`. Select that repository, branch `main`.
3. Render reads `render.yaml` and lists two services, **washmate-api** and **washmate-dashboard**.
   It asks for the values marked *sync: false*:

   | Key | Value |
   |---|---|
   | `DB_HOST` | TiDB host from Step 4, e.g. `gateway01.ap-southeast-1.prod.aws.tidbcloud.com` |
   | `DB_USER` | TiDB user, e.g. `xxxxxxxx.root` |
   | `DB_PASSWORD` | TiDB password |
   | `CORS_ORIGINS` | `https://washmate-dashboard.onrender.com` |
   | `EMAIL_FROM` | `WashMate <the address you verified in 5.1>` |
   | `BREVO_API_KEY` | the key from 5.1 |
   | `VITE_API_URL` | `https://washmate-api.onrender.com` |

4. **Apply** (or *Deploy Blueprint*). The first deploy takes a few minutes. Watch each service's
   **Logs** tab.

**If a name is taken:** Render addresses are shared by everyone, so it may give your service a
different address, e.g. `washmate-api-x1y2.onrender.com`. Each service's address is at the top of
its page. If either differs from the table:

- **washmate-api → Environment:** set `CORS_ORIGINS` to the dashboard's real address. Save:
  it redeploys by itself.
- **washmate-dashboard → Environment:** set `VITE_API_URL` to the API's real address. Save,
  then **Manual Deploy → Clear build cache & deploy**. The address is built into the dashboard's
  files, so it needs a new build.

---

## Step 5.4. Check that it runs

1. **The API:** open `https://washmate-api.onrender.com/api/health/db`. Expect
   `{"status":"ok","database":"8.0.11-TiDB-…"}`. The first request may take a minute: it was asleep.
2. **The dashboard:** open `https://washmate-dashboard.onrender.com`. You should see the login page.
   Reload `https://washmate-dashboard.onrender.com/shop/orders`: it should show the login page too,
   not a "Not Found" page.

---

## Step 5.5. Create the Super Admin

Free Render services have no shell, so create the admin **from your PC**, connected to TiDB the
same way as in Step 4. In a **bash** terminal:

```bash
cd D:/Beltie-IU/MyProject/laundry_shop/backend
export DB_HOST="your TiDB host" DB_PORT=4000 DB_USER="your TiDB user" DB_PASSWORD='your TiDB password' DB_SSL=true DB_NAME=washmate BCRYPT_ROUNDS=10
.venv/Scripts/python -m scripts.create_super_admin --name "Admin" --phone 0XXXXXXXX --email you@example.com
```

It asks for the password without showing it. Close this terminal afterwards: it holds the TiDB
password.

(PowerShell instead: `$env:DB_HOST = "…"` for each setting, and
`.venv\Scripts\python -m scripts.create_super_admin …`.)

---

## Step 5.6. Try it for real

On the dashboard:

1. **Log in** as the Super Admin. Dashboard, Shops, Users, Orders, Reviews and Settings should open.
2. **Email:** log out → **Forgot password** with the admin's email. The code should arrive within
   a minute (check spam). If it doesn't: **washmate-api → Logs**, look for `Brevo refused the email`.
   The reason follows, e.g. an unverified sender or a wrong key.
3. **Photo:** register a test shop at `/register` with a photo. Log in as the admin, open the shop:
   the photo should show. On the API service, **Manual Deploy → Restart service**, then reload the
   page: the photo is still there, because it's in the database.

---

## Updating later

Commit and `git push`. Render deploys both services by itself (`autoDeployTrigger: commit`).
Migrations run when the API starts. People with the dashboard open see **"The dashboard has been
updated"** when they open a page whose file changed.

---

## When something goes wrong

| Symptom | Likely cause → fix |
|---|---|
| Blueprint shows an error about `render.yaml` | Send me the message. |
| API deploy fails at `pip install` | Look at the build log; send me the last lines. |
| API log: `Can't connect to MySQL server` or `Access denied` | `DB_HOST` / `DB_USER` / `DB_PASSWORD` in the API's Environment (Step 5.3). |
| API log: `certificate verify failed` | Send me the message. |
| Dashboard login shows "Cannot reach the server" | `VITE_API_URL` is wrong, or the dashboard wasn't rebuilt after changing it (Step 5.3). |
| Browser console: `blocked by CORS policy` | `CORS_ORIGINS` isn't exactly the dashboard's address: `https://`, no `/` at the end. |
| Reloading `/shop/orders` shows Not Found | The rewrite rule in `render.yaml` didn't apply: dashboard → **Redirects/Rewrites** should list `/*` → `/index.html` (Rewrite). |
| No reset email | API Logs: `Brevo refused …` shows why. Check spam. |
| First request takes a minute | Normal: the free API was asleep. |
