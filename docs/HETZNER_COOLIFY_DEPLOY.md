# Hetzner / Cloudflare Tunnel deployment runbook

Target: the shared Coolify server **`hetzner-hermes`** (`135.181.83.101`, SSH
alias `hetzner-hermes`). Seriesight is live at **`https://seriesight.aiazimara.com`**:

Cloudflare (proxied, SSL strict, Always Use HTTPS) → Cloudflare Tunnel
`seriesight` (`82633df5-f486-4c9b-bb1a-4bbebcee9404`) → `seriesight-tunnel`
(`cloudflared`) → `seriesight-app:4180` → `seriesight-db` (internal-only
PostgreSQL 16).

The legacy OVH/shared-edge deployment ([VPS_DEPLOY.md](VPS_DEPLOY.md)) is no
longer the public origin for `seriesight.aiazimara.com`.

The box also runs Coolify + Traefik and unrelated stacks (`terrafield-atlas`,
`plumbline`, `faultline`, `coolify`). Seriesight deploys as an isolated Compose
project (`seriesight-*` names, internal database, no host port publishes).
**Do not modify the other projects, the shared Traefik/Coolify proxy, or the
other projects' cloudflared tunnels.**

The Compose file is
[`../deploy/hetzner/compose.coolify.yaml`](../deploy/hetzner/compose.coolify.yaml):

| Service | Purpose |
|---|---|
| `db` | PostgreSQL 16, internal compose network only (no host port) |
| `migrate` | One-shot, profile-gated `prisma migrate deploy` against `db` |
| `app` | Next.js standalone on container port `4180`, non-root, capabilities dropped, healthcheck, JSON logs |
| `tunnel` | `cloudflare/cloudflared` connector on the compose network (`TUNNEL_TOKEN` from `.env`) |

The Cloudflare Tunnel is **remotely managed** in Cloudflare:

- Ingress: `seriesight.aiazimara.com` → `http://seriesight-app:4180`,
  fallback `http_status:404`.
- DNS: `seriesight.aiazimara.com` is a proxied CNAME to
  `82633df5-f486-4c9b-bb1a-4bbebcee9404.cfargotunnel.com`.
- No public A record, no Traefik labels, no origin certificate and no ACME
  challenge are needed for this hostname. The zone has "Always Use HTTPS" on,
  so HTTP-01 through the Cloudflare proxy would fail; the tunnel avoids that.

## Deployment state

- Checkout: `/opt/seriesight` (branch `main`), private `.env` mode `600`.
- Compose file: `deploy/hetzner/compose.coolify.yaml`.
- Required environment in `.env`:

  ```bash
  POSTGRES_PASSWORD=...              # strong unique secret
  APP_ORIGIN=https://seriesight.aiazimara.com
  CLOUDFLARE_TUNNEL_TOKEN=...        # remotely-managed tunnel token
  ```

  Optional: `AUTH_INVITE_CODE`, `REQUIRE_EMAIL_VERIFICATION` (currently
  `false` for demo), `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_REPLY_TO`,
  `ALERT_WEBHOOK_URL`, `ALERT_WEBHOOK_SECRET`, `GRID_API_KEY`.
  `TRUST_AUTH_PROXY=true`, `INTEGRATION_APIS_ENABLED=false` and
  `SERIESIGHT_DISPATCH_INTERVAL_MS=0` are already set in the Compose file.

## Update / redeploy

```bash
cd /opt/seriesight
git fetch origin main && git reset --hard origin/main
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml build app
# Only when prisma/migrations changed (run before the app rollout):
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml --profile migrate run --rm migrate
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml up -d --no-deps app
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml up -d --no-deps tunnel
```

Use `up -d` without `--no-deps` when `db` does not exist yet (fresh host).
Never use `db push` or a destructive reset on the live database; schema changes
go through versioned migrations in `prisma/migrations`. Back up PostgreSQL
before schema changes.

### Fresh host bootstrap

```bash
mkdir -p /opt && cd /opt
git clone --branch main https://github.com/BROCKUGANDA/seriesight.git seriesight
cd /opt/seriesight
umask 077
cat > .env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 24)
APP_ORIGIN=https://seriesight.aiazimara.com
CLOUDFLARE_TUNNEL_TOKEN=<tunnel token from Cloudflare>
REQUIRE_EMAIL_VERIFICATION=false
EOF
chmod 600 .env
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml up -d db
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml --profile migrate run --rm migrate
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml up -d app tunnel
```

Create the tunnel once with the Cloudflare API/Zero Trust dashboard
(`config_src: "cloudflare"`), set the ingress rule and proxied CNAME above,
and put its token in `.env` as `CLOUDFLARE_TUNNEL_TOKEN`. Do not reuse another
project's tunnel token.

## Verify

```bash
curl -fsS https://seriesight.aiazimara.com/api/health        # status healthy, database pass
node scripts/judge-smoke.mjs https://seriesight.aiazimara.com --draft
docker logs --tail 20 seriesight-tunnel                      # Registered tunnel connection
docker ps --filter name=seriesight
```

- Open `https://seriesight.aiazimara.com/#/signin` → **Enter fixture demo**
  (no account, email, or GRID key). Data Sources shows the honest
  `GRID_CREDENTIAL_MISSING` state without a key.
- If `REQUIRE_EMAIL_VERIFICATION=true` but Resend/sender is not configured,
  coach invite sign-in waits on email; fixture judge access is unaffected.
