# Deployment

Two ways to deploy: **Render** (free, managed, quickest) or **one Linux VM** (for example 2 vCPU / 4 GB on Hetzner, DigitalOcean, AWS Lightsail or Azure) running
Docker Compose behind nginx with Let's Encrypt certificates. Images are built by GitHub Actions and
pulled from GitHub Container Registry.

> **Status in this submission:** the deployment configuration, scripts and pipeline are complete and
> validated (`docker compose config`, nginx config, backup and restore exercised against PostgreSQL).
> A live URL needs your own VM, domain and GitHub secrets. Follow the steps below and then record the URL
> and evidence in `evidence/deployment/`.

## Option A: Render (free plan, quickest)

`render.yaml` in the repository root is a Render Blueprint that creates everything at once:

| Render resource | What runs there | Plan |
|---|---|---|
| Web service `worksphere-web` | Next.js app (public URL you share) | Free |
| Web service `worksphere-api` | Express API **and** the job runner (`RUN_JOBS_IN_API=true`) | Free |
| Web service `worksphere-analytics` | FastAPI analytics | Free |
| Postgres `worksphere-db` | Database (private network only) | Free |
| Key Value `worksphere-redis` | Queues, pub/sub, rate limits (`noeviction`) | Free |

Steps: Render dashboard → **New → Blueprint** → connect GitHub and pick this repository → **Apply**.
Render generates the shared secrets (`JWT_ACCESS_SECRET`, `SERVICE_TOKEN_SECRET`, `GITHUB_WEBHOOK_SECRET`)
and wires the database, Key Value and service URLs. The API applies migrations at startup
(`MIGRATE_ON_START`) and loads the synthetic demo accounts (`SEED_DEMO_DATA`; set it to `false` for real use).

Free-plan trade-offs, stated honestly:

- **No background workers on the free plan**, so the API process also runs the job runner. Same code as `npm run start:worker`; on a paid plan, add a `worker` service with `node dist/worker.js` and set `RUN_JOBS_IN_API=false`.
- Free services **sleep after 15 minutes** without traffic; the first request then takes about a minute. The web app waits up to 60 s for the API, so the first sign-in after a pause is slow but works.
- The free Postgres database **expires after 30 days**; upgrade or recreate it before then.
- The free plan has **no persistent disk**, so uploaded attachments are lost when a service restarts or redeploys.
- Render terminates HTTPS for every service, so nginx is not needed there.

## Option B: your own VM

### 1. Server

```bash
# Ubuntu 24.04, as a sudo user
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git ufw
sudo usermod -aG docker $USER && newgrp docker
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable   # nothing else is reachable
git clone https://github.com/<you>/worksphere.git /opt/worksphere && cd /opt/worksphere
cp .env.example .env && nano .env    # strong secrets; DOMAIN, GHCR_OWNER; SHOW_DEMO_ACCOUNTS=false
chmod 600 .env
```

### 2. DNS and HTTPS

1. Create an `A` record `worksphere.example.com → <VM IP>` (and `AAAA` for IPv6).
2. Replace `worksphere.example.com` in `infra/nginx/nginx.conf` with your domain.
3. Get the first certificate (nginx not yet running):
   ```bash
   sudo apt install -y certbot
   sudo certbot certonly --standalone -d worksphere.example.com --agree-tos -m you@example.com
   ```
4. Renewal: `sudo crontab -e` → `0 3 * * * certbot renew --webroot -w /opt/worksphere/infra/nginx/acme --quiet && docker compose -f /opt/worksphere/docker-compose.yml -f /opt/worksphere/docker-compose.prod.yml exec nginx nginx -s reload`

### 3. First start

```bash
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
echo $GITHUB_TOKEN | docker login ghcr.io -u <you> --password-stdin   # if the packages are private
$COMPOSE pull
$COMPOSE run --rm migrate
$COMPOSE up -d
$COMPOSE ps                         # every service healthy
curl -I https://worksphere.example.com/login
```

Create the first tenant: sign in as a platform admin (create one with `docker compose exec db psql …` or
run the seed once on a staging copy), then **Organizations → New organization**.

### 4. Continuous deployment

`.github/workflows/deploy.yml` runs after CI succeeds on `main`: it builds three images tagged
`sha-<commit>`, pushes them to GHCR, then over SSH runs migrations, `up -d`, waits for `/ready`, and rolls
back to the previous tag if the health check fails. Configure in GitHub → Settings:

| Secret / variable | Value |
|---|---|
| `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_PATH` | VM address, user, private deploy key, `/opt/worksphere` |
| `PUBLIC_URL` (variable) | `https://worksphere.example.com` |
| Environment `production` | Optional required reviewer for manual approval |

### 5. Backups and restore

- The `backup` service runs `infra/scripts/backup.sh` at start and every 24 h: `pg_dump` custom format,
  SHA-256 checksum, 14-day retention in `./backups`. Copy them off the server too (for example
  `rclone copy backups remote:worksphere-backups` in cron, or the provider's volume snapshots).
- **Restore test** (do it monthly; this is the evidence the brief asks for):
  ```bash
  docker compose -f docker-compose.yml -f docker-compose.prod.yml exec backup \
    sh /scripts/restore.sh /backups/<file>.dump worksphere_restore_check
  ```
  It checks the checksum, restores into a separate database and prints row counts. Real output from this
  project: [`evidence/backup-restore-check.txt`](../evidence/backup-restore-check.txt).
- Attachments live in the `attachments` volume; include it in volume snapshots.

### 6. Monitoring

| What | How |
|---|---|
| Uptime | External check (UptimeRobot, Better Uptime) on `https://…/login` and `https://…/api/v1/openapi.json` every minute |
| Health | `GET /health` (liveness) and `GET /ready` (database + Redis) on the API; `/health` and `/ready` on analytics; Docker `HEALTHCHECK` restarts unhealthy containers |
| Metrics | `GET /metrics` (Prometheus format) on the API and analytics: request duration by route and status, job outcomes, Node.js process metrics. Scrape with Prometheus/Grafana Agent; do not expose publicly (nginx does not route `/metrics`) |
| Logs | JSON lines with `requestId` from nginx, API, worker and analytics: `docker compose logs -f api worker`; ship to Loki or Better Stack for search |
| Alerts | 5xx rate > 1% for 5 min; p95 latency > 1 s; `/ready` failing; outbox backlog (undispatched `activity_events`) > 500; new rows in `failed_jobs`; backup job missing for 26 h; certificate expiry < 14 days |

### 7. Security checklist

- [ ] `.env` has strong unique secrets, `NODE_ENV=production`, `SHOW_DEMO_ACCOUNTS=false`, and `chmod 600`
- [ ] Only ports 22, 80 and 443 open; PostgreSQL and Redis have no published ports (`docker-compose.prod.yml`)
- [ ] HTTPS with HSTS; SSH keys only (no password login)
- [ ] Database backups are copied off the server and a restore is tested
- [ ] Demo seed is not loaded in production
