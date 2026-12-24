# Deploy WashMate on an Oracle Cloud Always Free VM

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
| `SERVER_IP` | the VM's public IP, e.g. `140.238.1.2` |
| `KEY` | the private key file you download in Step 1, e.g. `C:\Users\DELL\.ssh\washmate.key` |
| `washmate.example.com` | your domain (Step 10) |

Oracle's console changes its wording from time to time. If a button has a slightly different
name, look for the nearest match.

---

## Step 0. Before you start

You need:

- **An Oracle Cloud account** (cloud.oracle.com → Sign up). A card and phone number are needed
  to verify you. Always Free resources cost nothing. Choose a **home region** close to Cambodia
  (e.g. Singapore). You can't change it later, and Always Free resources exist only there.
- **A domain name** for HTTPS. Either one you own, or a free subdomain (e.g. from DuckDNS).
  You can do Steps 1–9 without it.
- **An email account that can send by SMTP**, for password reset codes. Any provider with SMTP
  works: a mail service's free plan, or your own domain's mailbox. You can do this last.

---

## Step 1. Create the VM

1. Oracle console → **Compute → Instances → Create instance**.
2. **Image:** *Change image* → **Canonical Ubuntu 24.04**.
3. **Shape:** *Change shape* → **Ampere** → `VM.Standard.A1.Flex` with **1 OCPU, 6 GB memory**.
   This fits well inside the free allowance and is plenty for WashMate.
   - If you get **"Out of capacity"**, try another *availability domain*, or try again later.
     The fallback is `VM.Standard.E2.1.Micro` (AMD, 1 GB RAM, also free). It works, but you must
     add swap in Step 4.
4. **Networking:** keep *Create new virtual cloud network* and **Assign a public IPv4 address**.
5. **SSH keys:** *Generate a key pair for me* → **Save private key**. Keep this file safe: it is
   the only way to log in. Save it as `KEY`, e.g. `C:\Users\DELL\.ssh\washmate.key`.
6. **Boot volume:** the default (about 47 GB) is fine.
7. **Create.** When the state is *Running*, copy the **Public IP address**: that's `SERVER_IP`.

---

## Step 2. Open ports 80 and 443 (two firewalls)

Oracle blocks traffic in **two** places, and both must allow it.

**a) Oracle's network (security list)**

Instance page → the **Subnet** link → **Security Lists** → *Default Security List* →
**Add Ingress Rules**, twice:

| Source CIDR | IP protocol | Destination port |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

Port 22 (SSH) is already open.

**b) The firewall inside Ubuntu.** Do this after Step 3, once you're connected:

```bash
sudo iptables -L INPUT --line-numbers      # find the line number of the "REJECT" rule, e.g. 5
sudo iptables -I INPUT 5 -p tcp --dport 80  -m state --state NEW -j ACCEPT   # use that number
sudo iptables -I INPUT 5 -p tcp --dport 443 -m state --state NEW -j ACCEPT
sudo netfilter-persistent save             # keep the rules after a reboot
```

Oracle's Ubuntu images block everything except SSH, so the new rules must come **before** the
REJECT line. Don't use `ufw` here: it conflicts with Oracle's rules.

---

## Step 3. Connect with SSH (PC)

Windows refuses a key file that other users could read, so lock it down once:

```powershell
icacls "KEY" /inheritance:r /grant:r "$($env:USERNAME):R"
ssh -i "KEY" ubuntu@SERVER_IP
```

Answer `yes` to the fingerprint question. You're on the server when the prompt shows
`ubuntu@...`. Now do **Step 2b**.

---

## Step 4. Prepare the server

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install python3-venv python3-pip mariadb-server nginx certbot python3-certbot-nginx rsync
sudo reboot            # only if the upgrade asked for it; reconnect after ~1 minute
```

**Only on the 1 GB Micro shape**, add 2 GB of swap so MariaDB and Python fit in memory:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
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

scp -i "KEY" "$env:TEMP\washmate-backend.tgz" "$env:TEMP\washmate-dashboard.tgz" ubuntu@SERVER_IP:/tmp/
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
sudo -u washmate .venv/bin/pip install -r requirements.txt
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
  process. One process is plenty for this size.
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

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /uploads/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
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
`ssh -i "KEY" -L 8000:127.0.0.1:8000 ubuntu@SERVER_IP`, then browse to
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

The VM itself is not a backup: if the VM is lost, everything on it is lost. Make a daily copy on
the server, and download it to your PC now and then.

```bash
sudo nano /usr/local/bin/washmate-backup
```

```bash
#!/bin/sh
set -e
DIR=/var/backups/washmate
mkdir -p "$DIR"
mariadb-dump --single-transaction washmate | gzip > "$DIR/db-$(date +%F).sql.gz"   # includes photos and documents
find "$DIR" -type f -mtime +14 -delete        # keep two weeks
```

```bash
sudo chmod +x /usr/local/bin/washmate-backup
sudo /usr/local/bin/washmate-backup && ls -lh /var/backups/washmate   # test it once
echo '30 20 * * * root /usr/local/bin/washmate-backup' | sudo tee /etc/cron.d/washmate-backup
```

The cron line runs at 20:30 UTC, which is 03:30 Cambodia time. Download the backups from the
**PC** like this:

```powershell
scp -i "KEY" "ubuntu@SERVER_IP:/var/backups/washmate/*" D:\Backups\washmate\
```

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

## Keep the free VM from being reclaimed

Oracle may stop Always Free instances that look idle for a week (very low CPU, network and
memory use). A small app with little traffic can look idle. Many people avoid this by upgrading
the account to **Pay As You Go**: Always Free resources stay free, and the idle rule is reported
not to apply. Check Oracle's current Always Free documentation before relying on this, and set a
budget alert (Billing → Budgets) so that a mistake can't cost money.

---

## When something goes wrong

| Symptom | Likely cause → fix |
|---|---|
| Browser can't reach `http://SERVER_IP` at all | One of the two firewalls (Step 2). Both must allow port 80. |
| **502 Bad Gateway** | The backend isn't running: `sudo systemctl status washmate`, `journalctl -u washmate -n 100`. |
| **413 Request Entity Too Large** on a photo | `client_max_body_size` is missing in the nginx config (Step 9). |
| `Access denied for user 'washmate'` in the log | Wrong `DB_PASSWORD` in `.env`, or the user wasn't created for `127.0.0.1` (Step 5). |
| App won't start: "Set JWT_SECRET" | `.env` still has `change-me` (Step 7). |
| Reloading `/shop/orders` gives nginx 404 | The `try_files $uri /index.html` line is missing (Step 9). |
| Everyone is locked out after a few failed logins | The proxy options are missing in the service (Step 8). |
| Certbot fails | The domain doesn't point to `SERVER_IP` yet, or port 80 is closed (Steps 2, 10). |
| "Out of capacity" when creating the VM | Try another availability domain, try later, or use the Micro shape (Step 1). |
