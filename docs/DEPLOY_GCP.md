# Deploy WashMate on a Google Cloud free-tier VM (e2-micro)

One small Linux server runs everything, the same way as on your PC:

```
Browser / mobile app ──HTTPS──▶ nginx (port 443)
                                  ├─ /            → dashboard files (dist/)
                                  ├─ /api/        → FastAPI (uvicorn, 127.0.0.1:8000)
                                  └─ /uploads/    → FastAPI (shop photos)
                                FastAPI ──▶ MariaDB (127.0.0.1:3306): all data, incl. photos and documents
```

Only nginx is reachable from the internet. The API and the database listen on 127.0.0.1 only.

Commands marked **PC** run in PowerShell on your Windows PC. Everything else runs on the server
after you connect with SSH (Step 3). Replace these placeholders everywhere:

| Placeholder | Example |
|---|---|
| `SERVER_IP` | the VM's external IP, e.g. `34.82.1.2` |
| `washmate.example.com` | your domain (Step 10) |

The Google Cloud console changes its wording from time to time. If a button has a slightly
different name, look for the nearest match.

---

## What is free, and what it costs

From Google's free tier page (docs.cloud.google.com/free) and network pricing page
(cloud.google.com/vpc/network-pricing), checked December 2026. Google may change them with 30
days' notice.

| Item | Free tier | How this guide stays inside it |
|---|---|---|
| Server | 1 `e2-micro` all month, only in **us-west1** (Oregon), **us-central1** (Iowa) or **us-east1** (South Carolina) | Step 1 uses `e2-micro` in us-west1, the closest to Asia |
| Disk | 30 GB of **standard persistent disk** | Step 1 changes the disk type from *Balanced* (the default, which is billed) to *Standard* |
| Outgoing traffic | Premium tier: 1 GB a month. **Standard tier: 200 GB a month** | Step 1 picks the **Standard** network tier |
| Public IPv4 address | **Not free**: $0.005/hour, about **$3.65 a month** (the free allowance is 1 hour a month) | Unavoidable: the server must be reachable |
| Disk snapshots | Not in the free tier | The guide backs up with files instead (Step 12) |

So expect **about $3.65 a month**, for the IP address. During the 90-day Free Trial, the $300
credit pays for it. Anything above the free limits is billed at normal prices, so set a budget
alert in Step 0.

Other limits of this server:

- **1 GB of memory and a shared CPU.** WashMate fits, with swap (Step 4). A login takes a little
  longer because password checking is deliberately slow.
- **US location.** Each request from Cambodia takes roughly 0.2 s longer than from a server in
  Singapore. That's fine for the dashboard.

---

## Step 0. Account, billing and a budget alert

1. Go to cloud.google.com → **Get started for free**, and sign in with a Google account.
2. Add a card. This creates a **Free Trial billing account** with $300 credit for 90 days. The
   card gets a temporary hold, not a charge.
   - The Free Trial is only for people who have never paid for Google Cloud, Maps or Firebase.
3. Create a **project**, e.g. `washmate`, and select it at the top of the console.
4. **Billing → Budgets & alerts → Create budget:** amount **$5 a month**, with alerts at 50 %,
   90 % and 100 %. You'll get an email if anything starts costing more than expected.
5. **Compute Engine → VM instances.** The first visit asks to *Enable* the Compute Engine API:
   click it and wait a minute.

**After the 90 days:** the trial ends, and the VM stops unless you **upgrade to a paid billing
account** (Billing → Upgrade). The free tier keeps working after the upgrade; you then pay only
for what's above it, which here is the IP address.

You also need, later:

- **A domain name** for HTTPS. Either one you own, or a free subdomain (e.g. from DuckDNS).
  You can do Steps 1–9 without it.
- **An email account that can send by SMTP**, for password reset codes. You can do this last.

---

## Step 1. Create the VM

**Compute Engine → VM instances → Create instance**:

| Setting | Choose | Why |
|---|---|---|
| Name | `washmate` | |
| Region | **us-west1 (Oregon)** | free-tier region, closest to Asia |
| Zone | any, e.g. `us-west1-b` | |
| Machine series / type | **E2** → **e2-micro** | the only free machine type |
| Boot disk → **Change** | OS **Ubuntu**, version **Ubuntu 24.04 LTS (x86/64)**; disk type **Standard persistent disk**; size **30 GB** | *Balanced* (the default) is NOT free |
| Firewall | tick **Allow HTTP traffic** and **Allow HTTPS traffic** | opens ports 80 and 443 |
| Networking → network interface → **Network Service Tier** | **Standard** | 200 GB of free traffic instead of 1 GB |

Before you click **Create**, look at the monthly estimate on the right. It should show the
free-tier discount for the e2-micro and the disk. If it shows a large amount, check the region,
machine type and disk type again.

When the VM shows a green tick, make its IP address permanent, so it doesn't change after a
restart:

**VPC network → IP addresses** → find the VM's external address (type *Ephemeral*) → the
**⋮** menu → **Promote to static IP address**, and name it `washmate-ip`. A static address costs
the same as an ephemeral one while it's attached to a VM. Copy it: that's `SERVER_IP`.

If you ever delete the VM, **release the static IP too**. An address that is reserved but not
attached costs twice as much.

---

## Step 2. Check the firewall

The two tick boxes in Step 1 opened ports 80 and 443. To confirm: **VPC network → Firewall**.
You should see `default-allow-http` (tcp:80) and `default-allow-https` (tcp:443), with the
source `0.0.0.0/0`. Port 22 (SSH) is open by default (`default-allow-ssh`).

Unlike Oracle, Google's Ubuntu image has no firewall rules of its own, so there's nothing to
change inside the server.

---

## Step 3. Connect with SSH

**Quickest way:** the **SSH** button next to the VM in the console opens a terminal in your
browser. That's fine for typing commands, but Step 6 copies files from your PC, which needs a
normal SSH key. Set one up once:

**PC**, make a key pair:

```powershell
ssh-keygen -t ed25519 -f "$HOME\.ssh\washmate" -C deploy
Get-Content "$HOME\.ssh\washmate.pub"
```

Press Enter twice for no passphrase, or set one. The last command shows a line like
`ssh-ed25519 AAAA… deploy`: copy the **whole line**.

In the console: **Compute Engine → Metadata → SSH keys → Edit → Add item**, paste the line,
then **Save**. Google creates a Linux user named after the end of the line (`deploy`), with
`sudo` rights. Don't name it `washmate`: Step 4 creates a separate `washmate` user to run the app.

**PC**, connect:

```powershell
ssh -i "$HOME\.ssh\washmate" deploy@SERVER_IP
```

Answer `yes` to the fingerprint question. You're on the server when the prompt shows
`deploy@washmate`.

---

## Step 4. Prepare the server

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install python3-venv python3-pip mariadb-server nginx certbot python3-certbot-nginx rsync
sudo reboot            # only if the upgrade asked for it; reconnect after ~1 minute
```

**Add 2 GB of swap.** With 1 GB of memory, MariaDB, Python and package installs can run out of
memory without it:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h                # "Swap: 2.0Gi" means it worked
```

Create a user that runs the app, and the folders:

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin washmate
sudo mkdir -p /opt/washmate /var/www/washmate
sudo chown -R washmate:washmate /opt/washmate
```

Why a separate user: if the app were ever broken into, it could touch only its own files.
Leave the server clock on UTC. The app stores UTC and converts to Cambodia time itself.

---

## Step 5. Database (MariaDB)

Make two random passwords and **note them down**. The first is for the database, the second is
the JWT secret for Step 7:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```

Use generated passwords like these, made only of letters, digits, `-` and `_`. The backend puts
the database password in a connection URL, where characters like `@`, `/` or `:` would break it.

```bash
sudo mariadb
```

```sql
CREATE DATABASE washmate CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'washmate'@'localhost' IDENTIFIED BY 'DB_PASSWORD';
CREATE USER 'washmate'@'127.0.0.1' IDENTIFIED BY 'DB_PASSWORD';
GRANT ALL PRIVILEGES ON washmate.* TO 'washmate'@'localhost';
GRANT ALL PRIVILEGES ON washmate.* TO 'washmate'@'127.0.0.1';
FLUSH PRIVILEGES;
EXIT;
```

The user is created twice because the app connects through `127.0.0.1`, which MariaDB may treat
differently from `localhost`. On Ubuntu, MariaDB listens only on the server itself, so it is not
reachable from the internet.

---

## Step 6. Copy the code to the server (PC)

No git needed. Pack the backend without the virtualenv, caches, local uploads and your local
`.env`, and build the dashboard:

```powershell
cd D:\Beltie-IU\MyProject\laundry_shop
tar -czf "$env:TEMP\washmate-backend.tgz" --exclude=.venv --exclude=__pycache__ --exclude=.pytest_cache --exclude=uploads --exclude=.env backend

cd dashboard
npm run build
tar -czf "$env:TEMP\washmate-dashboard.tgz" -C dist .

scp -i "$HOME\.ssh\washmate" "$env:TEMP\washmate-backend.tgz" "$env:TEMP\washmate-dashboard.tgz" deploy@SERVER_IP:/tmp/
```

The dashboard is built on your PC, so the server doesn't need Node.js. It needs no `VITE_API_URL`
either, because the dashboard and the API are on the same site.

On the server, unpack both:

```bash
sudo tar -xzf /tmp/washmate-backend.tgz -C /opt/washmate          # → /opt/washmate/backend
sudo chown -R washmate:washmate /opt/washmate
sudo tar -xzf /tmp/washmate-dashboard.tgz -C /var/www/washmate     # index.html + assets/
```

---

## Step 7. Backend: install, configure, create the tables

```bash
cd /opt/washmate/backend
sudo -u washmate python3 -m venv .venv
sudo -u washmate .venv/bin/pip install -r requirements.txt       # takes a few minutes on e2-micro
sudo -u washmate nano .env
```

Put this in `.env`, with your own values:

```ini
ENVIRONMENT=production

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=washmate
DB_PASSWORD=DB_PASSWORD
DB_NAME=washmate

CORS_ORIGINS=https://washmate.example.com
JWT_SECRET=THE_48_CHARACTER_SECRET_FROM_STEP_5


# Password reset emails. Until you have SMTP details, use EMAIL_BACKEND=console:
# codes are then written to the log (Step 8: journalctl).
EMAIL_BACKEND=smtp
EMAIL_FROM=WashMate <no-reply@washmate.example.com>
SMTP_HOST=smtp.your-provider.com
SMTP_PORT=587
SMTP_USER=...
SMTP_PASSWORD=...
SMTP_STARTTLS=true
```

Save with Ctrl+O, Enter, Ctrl+X. Then:

```bash
sudo chmod 600 .env                                    # only the washmate user can read the secrets
sudo -u washmate .venv/bin/alembic upgrade head        # create all tables
sudo -u washmate .venv/bin/uvicorn app.main:app --port 8000
```

In a **second** SSH window, check it:

```bash
curl http://127.0.0.1:8000/api/health/db
```

You should get an OK answer. Stop the test server with Ctrl+C in the first window.

`ENVIRONMENT=production` makes the app refuse to start with the default `change-me` secret.

**SMTP port note:** Google Cloud blocks outgoing port **25**. Use port **587** (as above) or 465,
which email providers support.

---

## Step 8. Run the backend as a service

The service starts the backend when the server boots and restarts it if it crashes.

```bash
sudo nano /etc/systemd/system/washmate.service
```

```ini
[Unit]
Description=WashMate API
After=network.target mariadb.service
Requires=mariadb.service

[Service]
User=washmate
Group=washmate
WorkingDirectory=/opt/washmate/backend
ExecStart=/opt/washmate/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips=127.0.0.1
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now washmate
sudo systemctl status washmate          # should say "active (running)"
journalctl -u washmate -f               # live log (Ctrl+C to leave)
```

Why these options:

- **`--workers 1`:** the login rate limits are kept in memory, which is only correct with one
  process. It also suits the 1 GB of memory.
- **`--proxy-headers --forwarded-allow-ips=127.0.0.1`:** behind nginx, every request would
  otherwise come from 127.0.0.1. All users would then share one login rate limit, so one person's
  failed logins could lock out everyone. These options make the app trust nginx's
  `X-Forwarded-For` header, and only from nginx.

---

## Step 9. nginx: the dashboard, `/api` and `/uploads`

```bash
sudo nano /etc/nginx/sites-available/washmate
```

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name washmate.example.com;      # or SERVER_IP until you have a domain

    root /var/www/washmate;
    index index.html;

    # The backend accepts images up to 5 MB; nginx's own default limit is only 1 MB.
    client_max_body_size 6m;

    # Smaller responses = less of the free traffic used.
    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /uploads/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        expires 7d;                        # photos rarely change: browsers reuse them
    }

    # Built files have a hash in their name: they never change, so browsers may keep them.
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    # Every other path is a dashboard page (/shop/orders/12...): answer with index.html,
    # and never cache it, so a new deploy is picked up.
    location / {
        try_files $uri /index.html;
        add_header Cache-Control "no-cache";
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/washmate /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Open `http://SERVER_IP/` on your PC: you should see the login page. Don't log in for real yet:
without HTTPS, passwords travel unencrypted.

Swagger (`/docs`) is deliberately not published. To use it, open a tunnel from the **PC** with
`ssh -i "$HOME\.ssh\washmate" -L 8000:127.0.0.1:8000 deploy@SERVER_IP`, then browse to
`http://localhost:8000/docs`.

---

## Step 10. Domain and HTTPS

1. Point the domain at the server: an **A record** `washmate.example.com → SERVER_IP` at your DNS
   provider. With DuckDNS, set the subdomain's IP to `SERVER_IP`.
2. Wait until `nslookup washmate.example.com` on your PC shows `SERVER_IP`.
3. Make sure `server_name` in Step 9 is the domain, then:

```bash
sudo certbot --nginx -d washmate.example.com
```

Choose to **redirect HTTP to HTTPS**. Certbot edits the nginx config for you and renews the
certificate automatically (check with `sudo certbot renew --dry-run`).

Then open `https://washmate.example.com`. The mobile app will later use
`https://washmate.example.com/api`.

---

## Step 11. Super Admin and a first check

```bash
cd /opt/washmate/backend
sudo -u washmate .venv/bin/python -m scripts.create_super_admin --name "Admin" --phone 0XXXXXXXX --email you@example.com
```

It asks for the password without showing it. Then, on `https://washmate.example.com`:

1. Log in as the Super Admin. Dashboard, Shops, Users, Orders, Reviews and Settings should all open.
2. Log out → **Forgot password** with the admin email. The code should arrive by email. If it
   doesn't, look at `journalctl -u washmate -n 50` for the SMTP error.
3. Register a test shop with a photo. The photo should still be there after
   `sudo systemctl restart washmate`: photos are stored in the database.

---

## Step 12. Backups

The VM itself is not a backup: if the VM is lost, everything on it is lost. Disk snapshots
aren't free, so make a daily copy as files, and download it to your PC now and then.

```bash
sudo nano /usr/local/bin/washmate-backup
```

```bash
#!/bin/sh
set -e
DIR=/var/backups/washmate
mkdir -p "$DIR"
mariadb-dump --single-transaction washmate | gzip > "$DIR/db-$(date +%F).sql.gz"   # includes photos and documents
find "$DIR" -type f -mtime +7 -delete         # keep one week (the disk is only 30 GB)
```

```bash
sudo chmod +x /usr/local/bin/washmate-backup
sudo /usr/local/bin/washmate-backup && ls -lh /var/backups/washmate   # test it once
echo '30 20 * * * root /usr/local/bin/washmate-backup' | sudo tee /etc/cron.d/washmate-backup
```

The cron line runs at 20:30 UTC, which is 03:30 Cambodia time. Download the backups from the
**PC** like this:

```powershell
scp -i "$HOME\.ssh\washmate" "deploy@SERVER_IP:/var/backups/washmate/*" D:\Backups\washmate\
```

Downloads count as outgoing traffic. With 200 GB free a month that's fine, but download the
newest files rather than everything every time.

To restore the database: `gunzip -c db-DATE.sql.gz | sudo mariadb washmate`.

---

## Step 13. Updating to a new version

On the **PC**, repeat the two `tar` commands and the `scp` from Step 6. On the server:

```bash
# backend: replace the code, keep .venv and .env
rm -rf /tmp/new && mkdir /tmp/new && tar -xzf /tmp/washmate-backend.tgz -C /tmp/new
sudo rsync -a --delete --exclude .venv --exclude .env /tmp/new/backend/ /opt/washmate/backend/
sudo chown -R washmate:washmate /opt/washmate
cd /opt/washmate/backend
sudo -u washmate .venv/bin/pip install -r requirements.txt
sudo -u washmate .venv/bin/alembic upgrade head        # run a backup first (Step 12)
sudo systemctl restart washmate

# dashboard
rm -rf /tmp/dash && mkdir /tmp/dash
tar -xzf /tmp/washmate-dashboard.tgz -C /tmp/dash
sudo rsync -a --delete /tmp/dash/ /var/www/washmate/
```

People with the dashboard already open may still be on the old version. When they open a page
whose file was removed, the dashboard shows **"The dashboard has been updated"** with a Reload
button.

---

## When something goes wrong

| Symptom | Likely cause → fix |
|---|---|
| Browser can't reach `http://SERVER_IP` | *Allow HTTP traffic* wasn't ticked: VM → Edit → Firewalls (Step 2). |
| `Permission denied (publickey)` on SSH | The key line wasn't saved in Metadata, or you used a different user name than the end of the key line (Step 3). |
| Bill estimate isn't near $0 + IP | Wrong region, a machine type other than e2-micro, or a *Balanced* disk (Step 1). |
| **502 Bad Gateway** | The backend isn't running: `sudo systemctl status washmate`, `journalctl -u washmate -n 100`. |
| Server very slow, or the backend killed | Out of memory: check `free -h`. Swap is missing (Step 4). |
| **413 Request Entity Too Large** on a photo | `client_max_body_size` is missing in the nginx config (Step 9). |
| `Access denied for user 'washmate'` in the log | Wrong `DB_PASSWORD` in `.env`, or the user wasn't created for `127.0.0.1` (Step 5). |
| App won't start: "Set JWT_SECRET" | `.env` still has `change-me` (Step 7). |
| Reloading `/shop/orders` gives nginx 404 | The `try_files $uri /index.html` line is missing (Step 9). |
| Everyone is locked out after a few failed logins | The proxy options are missing in the service (Step 8). |
| Reset emails never arrive, timeout in the log | SMTP on port 25, which Google blocks. Use 587 (Step 7). |
| Certbot fails | The domain doesn't point to `SERVER_IP` yet, or port 80 is closed (Steps 2, 10). |
| VM stopped after 90 days | The Free Trial ended: upgrade the billing account (Step 0). |
